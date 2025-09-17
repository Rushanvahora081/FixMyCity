const express = require('express');
const { body, validationResult } = require('express-validator');
const Department = require('../models/Department');
const User = require('../models/User');
const Complaint = require('../models/Complaint');
const { authenticateToken, authorize, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/departments
// @desc    Get all departments with performance data
// @access  Public
router.get('/', async (req, res) => {
  try {
    const departments = await Department.find({ isActive: true })
      .populate('head', 'name email phone')
      .populate('staff', 'name email phone performanceScore')
      .sort({ name: 1 });

    // Calculate real-time performance metrics
    for (let dept of departments) {
      const stats = await calculateDepartmentStats(dept._id);
      dept.performance = { ...dept.performance, ...stats };
    }

    res.json({
      success: true,
      data: { departments }
    });
  } catch (error) {
    console.error('Get departments error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch departments',
      error: error.message
    });
  }
});

// @route   GET /api/departments/:id
// @desc    Get single department with detailed stats
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const department = await Department.findById(req.params.id)
      .populate('head', 'name email phone')
      .populate('staff', 'name email phone performanceScore totalComplaintsResolved averageResolutionTime');

    if (!department) {
      return res.status(404).json({
        success: false,
        message: 'Department not found'
      });
    }

    // Get detailed statistics
    const stats = await calculateDepartmentStats(department._id);
    department.performance = { ...department.performance, ...stats };

    // Get recent complaints
    const recentComplaints = await Complaint.find({ 'assignedTo.department': department._id })
      .populate('citizen', 'name')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      success: true,
      data: {
        department,
        recentComplaints
      }
    });
  } catch (error) {
    console.error('Get department error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch department',
      error: error.message
    });
  }
});

// @route   POST /api/departments
// @desc    Create new department
// @access  Private (Admin only)
router.post('/', authenticateToken, requireAdmin, [
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
  body('description').trim().isLength({ min: 10, max: 500 }).withMessage('Description must be 10-500 characters'),
  body('category').isIn([
    'Public Works',
    'Sanitation & Waste Management', 
    'Water Supply & Sewerage',
    'Electricity Board',
    'Public Safety & Parks',
    'Health & Environment'
  ]).withMessage('Invalid category'),
  body('contactInfo.phone').optional().isMobilePhone().withMessage('Invalid phone number'),
  body('contactInfo.email').optional().isEmail().withMessage('Invalid email'),
  body('slaHours.high').optional().isInt({ min: 1, max: 168 }).withMessage('High priority SLA must be 1-168 hours'),
  body('slaHours.medium').optional().isInt({ min: 1, max: 168 }).withMessage('Medium priority SLA must be 1-168 hours'),
  body('slaHours.low').optional().isInt({ min: 1, max: 168 }).withMessage('Low priority SLA must be 1-168 hours')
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

    const department = new Department(req.body);
    await department.save();

    res.status(201).json({
      success: true,
      message: 'Department created successfully',
      data: { department }
    });
  } catch (error) {
    console.error('Create department error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create department',
      error: error.message
    });
  }
});

// @route   PUT /api/departments/:id
// @desc    Update department
// @access  Private (Admin, Department Head)
router.put('/:id', authenticateToken, authorize('admin', 'department_head'), [
  body('name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
  body('description').optional().trim().isLength({ min: 10, max: 500 }).withMessage('Description must be 10-500 characters'),
  body('contactInfo.phone').optional().isMobilePhone().withMessage('Invalid phone number'),
  body('contactInfo.email').optional().isEmail().withMessage('Invalid email')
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

    const department = await Department.findById(req.params.id);
    if (!department) {
      return res.status(404).json({
        success: false,
        message: 'Department not found'
      });
    }

    // Check if user is department head of this department
    if (req.user.role === 'department_head' && req.user.department.toString() !== department._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    const updatedDepartment = await Department.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    res.json({
      success: true,
      message: 'Department updated successfully',
      data: { department: updatedDepartment }
    });
  } catch (error) {
    console.error('Update department error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update department',
      error: error.message
    });
  }
});

// @route   PUT /api/departments/:id/head
// @desc    Assign department head
// @access  Private (Admin only)
router.put('/:id/head', authenticateToken, requireAdmin, [
  body('userId').isMongoId().withMessage('Valid user ID is required')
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

    const { userId } = req.body;
    const department = await Department.findById(req.params.id);
    const user = await User.findById(userId);

    if (!department) {
      return res.status(404).json({
        success: false,
        message: 'Department not found'
      });
    }

    if (!user || user.role !== 'department_head') {
      return res.status(400).json({
        success: false,
        message: 'Invalid user or user is not a department head'
      });
    }

    // Update user's department
    user.department = department._id;
    await user.save();

    // Update department head
    department.head = userId;
    await department.save();

    res.json({
      success: true,
      message: 'Department head assigned successfully',
      data: { department }
    });
  } catch (error) {
    console.error('Assign head error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to assign department head',
      error: error.message
    });
  }
});

// @route   GET /api/departments/:id/performance
// @desc    Get department performance analytics
// @access  Private (Admin, Department Head)
router.get('/:id/performance', authenticateToken, authorize('admin', 'department_head'), async (req, res) => {
  try {
    const department = await Department.findById(req.params.id);
    if (!department) {
      return res.status(404).json({
        success: false,
        message: 'Department not found'
      });
    }

    // Check permissions
    if (req.user.role === 'department_head' && req.user.department.toString() !== department._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    const stats = await calculateDepartmentStats(department._id);
    
    // Get monthly trends
    const monthlyTrends = await getMonthlyTrends(department._id);
    
    // Get staff performance
    const staffPerformance = await getStaffPerformance(department._id);

    res.json({
      success: true,
      data: {
        performance: stats,
        monthlyTrends,
        staffPerformance
      }
    });
  } catch (error) {
    console.error('Get performance error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch performance data',
      error: error.message
    });
  }
});

// Helper function: Calculate department statistics
async function calculateDepartmentStats(departmentId) {
  const totalComplaints = await Complaint.countDocuments({ 'assignedTo.department': departmentId });
  const resolvedComplaints = await Complaint.countDocuments({ 
    'assignedTo.department': departmentId,
    status: { $in: ['resolved', 'verified'] }
  });
  const pendingComplaints = await Complaint.countDocuments({ 
    'assignedTo.department': departmentId,
    status: { $in: ['new', 'assigned', 'in_progress'] }
  });

  // Calculate average resolution time
  const resolvedComplaintsWithTime = await Complaint.find({
    'assignedTo.department': departmentId,
    status: { $in: ['resolved', 'verified'] },
    'resolution.resolvedAt': { $exists: true }
  }).select('createdAt resolution.resolvedAt');

  let totalResolutionTime = 0;
  let count = 0;

  resolvedComplaintsWithTime.forEach(complaint => {
    if (complaint.resolution.resolvedAt) {
      const resolutionTime = complaint.resolution.resolvedAt - complaint.createdAt;
      totalResolutionTime += resolutionTime;
      count++;
    }
  });

  const averageResolutionTime = count > 0 ? totalResolutionTime / count / (1000 * 60 * 60) : 0; // in hours

  // Calculate SLA compliance
  const slaCompliantComplaints = await Complaint.countDocuments({
    'assignedTo.department': departmentId,
    status: { $in: ['resolved', 'verified'] },
    'sla.isOverdue': false
  });

  const slaCompliance = resolvedComplaints > 0 ? (slaCompliantComplaints / resolvedComplaints) * 100 : 0;

  return {
    totalComplaints,
    resolvedComplaints,
    pendingComplaints,
    averageResolutionTime: Math.round(averageResolutionTime * 100) / 100,
    slaCompliance: Math.round(slaCompliance * 100) / 100
  };
}

// Helper function: Get monthly trends
async function getMonthlyTrends(departmentId) {
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  const trends = await Complaint.aggregate([
    {
      $match: {
        'assignedTo.department': departmentId,
        createdAt: { $gte: sixMonthsAgo }
      }
    },
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' }
        },
        total: { $sum: 1 },
        resolved: {
          $sum: {
            $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
          }
        }
      }
    },
    {
      $sort: { '_id.year': 1, '_id.month': 1 }
    }
  ]);

  return trends;
}

// Helper function: Get staff performance
async function getStaffPerformance(departmentId) {
  const staff = await User.find({ 
    department: departmentId, 
    role: 'staff' 
  }).select('name email performanceScore totalComplaintsResolved averageResolutionTime');

  return staff;
}

module.exports = router;
