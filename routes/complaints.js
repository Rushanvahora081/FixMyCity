const express = require('express');
const { body, validationResult, query } = require('express-validator');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const Department = require('../models/Department');
const Notification = require('../models/Notification');
const Escalation = require('../models/Escalation');
const { authenticateToken, authorize, requireStaff } = require('../middleware/auth');
const { upload, processImages } = require('../middleware/upload');
const moment = require('moment');

const router = express.Router();

// Normalize multipart/form-data body (e.g., location[address] -> location.address)
function normalizeComplaintBody(req) {
  // Only normalize for multipart or when bracketed keys are present
  const b = req.body || {};
  if (b['location[address]'] || b['location.ward'] || b['location[coordinates][lat]']) {
    const latRaw = b['location[coordinates][lat]'] ?? b['location.coordinates.lat'];
    const lngRaw = b['location[coordinates][lng]'] ?? b['location.coordinates.lng'];
    req.body.location = {
      address: b['location[address]'] ?? b['location.address'] ?? (b.location?.address || ''),
      ward: b['location[ward]'] ?? b['location.ward'] ?? (b.location?.ward || ''),
      coordinates: {
        lat: latRaw !== undefined ? parseFloat(latRaw) : (b.location?.coordinates?.lat ?? undefined),
        lng: lngRaw !== undefined ? parseFloat(lngRaw) : (b.location?.coordinates?.lng ?? undefined)
      }
    };
  }
  // Coerce numbers if sent as strings
  if (req.body?.location?.coordinates) {
    const c = req.body.location.coordinates;
    if (typeof c.lat === 'string') req.body.location.coordinates.lat = parseFloat(c.lat);
    if (typeof c.lng === 'string') req.body.location.coordinates.lng = parseFloat(c.lng);
  }
}

const normalizeComplaintBodyMiddleware = (req, res, next) => {
  try {
    normalizeComplaintBody(req);
    next();
  } catch (e) {
    next(e);
  }
};

// @route   POST /api/complaints
// @desc    Create a new complaint
// @access  Private (Citizens)
router.post('/', authenticateToken, upload.array('images', 5), processImages, normalizeComplaintBodyMiddleware, [
  body('title').trim().isLength({ min: 5, max: 200 }).withMessage('Title must be 5-200 characters'),
  body('description').trim().isLength({ min: 10, max: 1000 }).withMessage('Description must be 10-1000 characters'),
  body('category').isIn([
    'Public Works',
    'Sanitation & Waste Management', 
    'Water Supply & Sewerage',
    'Electricity Board',
    'Public Safety & Parks',
    'Health & Environment'
  ]).withMessage('Invalid category'),
  body('subcategory').trim().notEmpty().withMessage('Subcategory is required'),
  // The next validators assume normalizeComplaintBody populated nested fields
  body('location.address').exists().bail().isString().bail().trim().isLength({ min: 3 }).withMessage('Valid address is required'),
  body('location.ward').exists().bail().trim().notEmpty().withMessage('Ward is required'),
  body('location.coordinates.lat').exists().bail().isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('location.coordinates.lng').exists().bail().isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude')
], async (req, res) => {
  try {
    // Body already normalized by middleware above
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const {
      title,
      description,
      category,
      subcategory,
      location,
      priority = 'medium',
      source = 'web'
    } = req.body;

    // AI-based severity detection (simplified version)
    const aiSeverityScore = await detectSeverity(description, subcategory);

    // Create complaint
    const complaint = new Complaint({
      citizen: req.user._id,
      title,
      description,
      category,
      subcategory,
      priority,
      aiSeverityScore,
      location,
      source,
      images: req.files ? req.files.map(file => ({
        url: file.url,
        filename: file.filename
      })) : []
    });

    await complaint.save();

    // Auto-assign to department
    await autoAssignComplaint(complaint);

    // Create notification
    await createNotification({
      user: req.user._id,
      type: 'complaint_created',
      title: 'Complaint Submitted',
      message: `Your complaint ${complaint.complaintId} has been submitted successfully.`,
      complaint: complaint._id
    });

    // Emit real-time update
    req.io.emit('new_complaint', {
      complaintId: complaint.complaintId,
      category: complaint.category,
      ward: complaint.location.ward,
      priority: complaint.priority
    });

    res.status(201).json({
      success: true,
      message: 'Complaint submitted successfully',
      data: { complaint }
    });
  } catch (error) {
    console.error('Create complaint error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create complaint',
      error: error.message
    });
  }
});

// @route   GET /api/complaints
// @desc    Get complaints with filtering and pagination
// @access  Private
router.get('/', authenticateToken, [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('status').optional().isIn(['new', 'assigned', 'in_progress', 'resolved', 'verified', 'reopened']),
  query('category').optional().isIn([
    'Public Works',
    'Sanitation & Waste Management', 
    'Water Supply & Sewerage',
    'Electricity Board',
    'Public Safety & Parks',
    'Health & Environment'
  ]),
  query('priority').optional().isIn(['high', 'medium', 'low']),
  query('ward').optional().trim().notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Build filter based on user role
    let filter = {};
    
    if (req.user.role === 'citizen') {
      filter.citizen = req.user._id;
    } else if (req.user.role === 'staff') {
      filter['assignedTo.staff'] = req.user._id;
    } else if (req.user.role === 'department_head') {
      filter['assignedTo.department'] = req.user.department;
    }

    // Apply additional filters
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.priority) filter.priority = req.query.priority;
    if (req.query.ward) filter['location.ward'] = req.query.ward;

    const complaints = await Complaint.find(filter)
      .populate('citizen', 'name email phone')
      .populate('assignedTo.department', 'name category')
      .populate('assignedTo.staff', 'name email')
      .populate('resolution.resolvedBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Complaint.countDocuments(filter);

    res.json({
      success: true,
      data: {
        complaints,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total,
          limit
        }
      }
    });
  } catch (error) {
    console.error('Get complaints error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch complaints',
      error: error.message
    });
  }
});

// @route   GET /api/complaints/:id
// @desc    Get single complaint
// @access  Private
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const complaint = await Complaint.findById(req.params.id)
      .populate('citizen', 'name email phone ward')
      .populate('assignedTo.department', 'name category contactInfo')
      .populate('assignedTo.staff', 'name email phone')
      .populate('resolution.resolvedBy', 'name')
      .populate('upvotes.users', 'name');

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: 'Complaint not found'
      });
    }

    // Check access permissions
    if (req.user.role === 'citizen' && complaint.citizen._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    res.json({
      success: true,
      data: { complaint }
    });
  } catch (error) {
    console.error('Get complaint error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch complaint',
      error: error.message
    });
  }
});

// @route   PUT /api/complaints/:id/assign
// @desc    Assign complaint to staff
// @access  Private (Department Head, Admin)
router.put('/:id/assign', authenticateToken, authorize('department_head', 'admin'), [
  body('staffId').isMongoId().withMessage('Valid staff ID is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { staffId } = req.body;
    const complaint = await Complaint.findById(req.params.id);

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: 'Complaint not found'
      });
    }

    // Verify staff exists and belongs to same department
    const staff = await User.findById(staffId);
    if (!staff || staff.role !== 'staff' || staff.department.toString() !== req.user.department.toString()) {
      return res.status(400).json({
        success: false,
        message: 'Invalid staff member'
      });
    }

    // Update complaint
    complaint.assignedTo.staff = staffId;
    complaint.assignedTo.assignedAt = new Date();
    complaint.status = 'assigned';
    await complaint.save();

    // Create notifications
    await createNotification({
      user: staffId,
      type: 'complaint_assigned',
      title: 'New Complaint Assigned',
      message: `Complaint ${complaint.complaintId} has been assigned to you.`,
      complaint: complaint._id
    });

    await createNotification({
      user: complaint.citizen,
      type: 'complaint_updated',
      title: 'Complaint Assigned',
      message: `Your complaint ${complaint.complaintId} has been assigned to a staff member.`,
      complaint: complaint._id
    });

    res.json({
      success: true,
      message: 'Complaint assigned successfully',
      data: { complaint }
    });
  } catch (error) {
    console.error('Assign complaint error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to assign complaint',
      error: error.message
    });
  }
});

// @route   PUT /api/complaints/:id/status
// @desc    Update complaint status
// @access  Private (Staff, Department Head, Admin)
router.put('/:id/status', authenticateToken, requireStaff, [
  body('status').isIn(['assigned', 'in_progress', 'resolved']).withMessage('Invalid status'),
  body('notes').optional().trim().isLength({ max: 500 }).withMessage('Notes must be less than 500 characters')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { status, notes } = req.body;
    const complaint = await Complaint.findById(req.params.id);

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: 'Complaint not found'
      });
    }

    // Check permissions
    if (req.user.role === 'staff' && complaint.assignedTo.staff.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    // Update status
    complaint.status = status;
    
    if (status === 'resolved') {
      complaint.resolution.resolvedAt = new Date();
      complaint.resolution.resolvedBy = req.user._id;
      if (notes) complaint.resolution.description = notes;
    }

    await complaint.save();

    // Create notification for citizen
    await createNotification({
      user: complaint.citizen,
      type: 'complaint_updated',
      title: 'Complaint Status Updated',
      message: `Your complaint ${complaint.complaintId} status has been updated to ${status}.`,
      complaint: complaint._id
    });

    res.json({
      success: true,
      message: 'Status updated successfully',
      data: { complaint }
    });
  } catch (error) {
    console.error('Update status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update status',
      error: error.message
    });
  }
});

// @route   POST /api/complaints/:id/upvote
// @desc    Upvote a complaint
// @access  Private
router.post('/:id/upvote', authenticateToken, async (req, res) => {
  try {
    const complaint = await Complaint.findById(req.params.id);

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: 'Complaint not found'
      });
    }

    const upvoteCount = complaint.addUpvote(req.user._id);
    await complaint.save();

    res.json({
      success: true,
      message: 'Upvoted successfully',
      data: { upvoteCount }
    });
  } catch (error) {
    console.error('Upvote error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upvote',
      error: error.message
    });
  }
});

// @route   POST /api/complaints/:id/feedback
// @desc    Submit feedback for resolved complaint
// @access  Private (Citizen only)
router.post('/:id/feedback', authenticateToken, [
  body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'),
  body('comment').optional().trim().isLength({ max: 500 }).withMessage('Comment must be less than 500 characters'),
  body('isResolved').isBoolean().withMessage('isResolved must be a boolean')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { rating, comment, isResolved } = req.body;
    const complaint = await Complaint.findById(req.params.id);

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: 'Complaint not found'
      });
    }

    // Check if user is the complaint owner
    if (complaint.citizen.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    // Check if complaint is resolved
    if (complaint.status !== 'resolved') {
      return res.status(400).json({
        success: false,
        message: 'Complaint must be resolved before feedback'
      });
    }

    // Update feedback
    complaint.feedback = {
      rating,
      comment,
      isResolved,
      submittedAt: new Date()
    };

    // If not resolved, reopen complaint
    if (!isResolved) {
      complaint.status = 'reopened';
      complaint.escalation.level += 1;
      complaint.escalation.escalatedAt = new Date();
    } else {
      complaint.status = 'verified';
    }

    await complaint.save();

    res.json({
      success: true,
      message: 'Feedback submitted successfully',
      data: { complaint }
    });
  } catch (error) {
    console.error('Feedback error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit feedback',
      error: error.message
    });
  }
});

// Helper function: AI-based severity detection
async function detectSeverity(description, subcategory) {
  // Simplified AI severity detection
  const highPriorityKeywords = [
    'accident', 'emergency', 'dangerous', 'urgent', 'critical',
    'fire', 'flood', 'collapsed', 'broken wire', 'gas leak'
  ];
  
  const mediumPriorityKeywords = [
    'not working', 'damaged', 'blocked', 'overflow', 'leak'
  ];

  const text = (description + ' ' + subcategory).toLowerCase();
  
  if (highPriorityKeywords.some(keyword => text.includes(keyword))) {
    return 85; // High severity
  } else if (mediumPriorityKeywords.some(keyword => text.includes(keyword))) {
    return 60; // Medium severity
  } else {
    return 40; // Low severity
  }
}

// Helper function: Auto-assign complaint to department
async function autoAssignComplaint(complaint) {
  try {
    const department = await Department.findOne({ category: complaint.category });
    if (department) {
      complaint.assignedTo.department = department._id;
      complaint.assignedTo.assignedAt = new Date();
      complaint.status = 'assigned';
      await complaint.save();

      // Notify department head
      if (department.head) {
        await createNotification({
          user: department.head,
          type: 'complaint_assigned',
          title: 'New Complaint Assigned',
          message: `New complaint ${complaint.complaintId} has been assigned to your department.`,
          complaint: complaint._id
        });
      }
    }
  } catch (error) {
    console.error('Auto-assign error:', error);
  }
}

// Helper function: Create notification
async function createNotification(notificationData) {
  try {
    const notification = new Notification(notificationData);
    await notification.save();
  } catch (error) {
    console.error('Create notification error:', error);
  }
}

module.exports = router;
