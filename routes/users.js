const express = require('express');
const { body, validationResult, query } = require('express-validator');
const User = require('../models/User');
const Department = require('../models/Department');
const Complaint = require('../models/Complaint');
const { authenticateToken, authorize, requireAdmin, requireStaff } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/users
// @desc    Get users with filtering
// @access  Private (Admin, Department Head)
router.get('/', authenticateToken, authorize('admin', 'department_head'), [
  query('role').optional().isIn(['citizen', 'staff', 'department_head', 'admin']),
  query('department').optional().isMongoId(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 })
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

    // Build filter
    let filter = { isActive: true };
    
    if (req.query.role) filter.role = req.query.role;
    if (req.query.department) filter.department = req.query.department;
    
    // Department heads can only see users in their department
    if (req.user.role === 'department_head') {
      filter.department = req.user.department;
    }

    const users = await User.find(filter)
      .populate('department', 'name category')
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await User.countDocuments(filter);

    res.json({
      success: true,
      data: {
        users,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total,
          limit
        }
      }
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users',
      error: error.message
    });
  }
});

// @route   GET /api/users/:id
// @desc    Get single user
// @access  Private
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .populate('department', 'name category')
      .select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Check permissions
    if (req.user.role === 'citizen' && req.user._id.toString() !== req.params.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    // Get user's complaints if citizen
    let complaints = [];
    if (user.role === 'citizen') {
      complaints = await Complaint.find({ citizen: user._id })
        .select('complaintId title status priority createdAt')
        .sort({ createdAt: -1 })
        .limit(10);
    }

    res.json({
      success: true,
      data: {
        user,
        complaints
      }
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user',
      error: error.message
    });
  }
});

// @route   PUT /api/users/:id
// @desc    Update user
// @access  Private (Admin, Self)
router.put('/:id', authenticateToken, [
  body('name').optional().trim().isLength({ min: 2 }).withMessage('Name must be at least 2 characters'),
  body('phone').optional().isMobilePhone().withMessage('Invalid phone number'),
  body('address').optional().trim().isLength({ min: 5 }).withMessage('Address must be at least 5 characters'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean')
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

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Check permissions
    if (req.user.role !== 'admin' && req.user._id.toString() !== req.params.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    // Only admin can change isActive status
    const updateData = { ...req.body };
    if (req.user.role !== 'admin' && 'isActive' in updateData) {
      delete updateData.isActive;
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password');

    res.json({
      success: true,
      message: 'User updated successfully',
      data: { user: updatedUser }
    });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user',
      error: error.message
    });
  }
});

// @route   PUT /api/users/:id/role
// @desc    Update user role
// @access  Private (Admin only)
router.put('/:id/role', authenticateToken, requireAdmin, [
  body('role').isIn(['citizen', 'staff', 'department_head', 'admin']).withMessage('Invalid role'),
  body('department').optional().isMongoId().withMessage('Invalid department ID')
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

    const { role, department } = req.body;
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Validate department assignment
    if (['staff', 'department_head'].includes(role) && !department) {
      return res.status(400).json({
        success: false,
        message: 'Department is required for staff and department head roles'
      });
    }

    if (department) {
      const dept = await Department.findById(department);
      if (!dept) {
        return res.status(400).json({
          success: false,
          message: 'Department not found'
        });
      }
    }

    // Update user
    user.role = role;
    user.department = ['staff', 'department_head'].includes(role) ? department : undefined;
    await user.save();

    res.json({
      success: true,
      message: 'User role updated successfully',
      data: { user }
    });
  } catch (error) {
    console.error('Update role error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user role',
      error: error.message
    });
  }
});

// @route   GET /api/users/:id/performance
// @desc    Get user performance metrics
// @access  Private (Admin, Department Head, Self)
router.get('/:id/performance', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Check permissions
    if (req.user.role === 'citizen' && req.user._id.toString() !== req.params.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    if (req.user.role === 'department_head' && user.department.toString() !== req.user.department.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    let performance = {};

    if (user.role === 'staff') {
      // Get staff performance metrics
      const totalAssigned = await Complaint.countDocuments({ 'assignedTo.staff': user._id });
      const resolved = await Complaint.countDocuments({ 
        'assignedTo.staff': user._id,
        status: { $in: ['resolved', 'verified'] }
      });
      const pending = await Complaint.countDocuments({ 
        'assignedTo.staff': user._id,
        status: { $in: ['assigned', 'in_progress'] }
      });

      // Calculate average resolution time
      const resolvedComplaints = await Complaint.find({
        'assignedTo.staff': user._id,
        status: { $in: ['resolved', 'verified'] },
        'resolution.resolvedAt': { $exists: true }
      }).select('createdAt resolution.resolvedAt');

      let totalResolutionTime = 0;
      let count = 0;

      resolvedComplaints.forEach(complaint => {
        if (complaint.resolution.resolvedAt) {
          const resolutionTime = complaint.resolution.resolvedAt - complaint.createdAt;
          totalResolutionTime += resolutionTime;
          count++;
        }
      });

      const averageResolutionTime = count > 0 ? totalResolutionTime / count / (1000 * 60 * 60) : 0;

      // Calculate SLA compliance
      const slaCompliant = await Complaint.countDocuments({
        'assignedTo.staff': user._id,
        status: { $in: ['resolved', 'verified'] },
        'sla.isOverdue': false
      });

      const slaCompliance = resolved > 0 ? (slaCompliant / resolved) * 100 : 0;

      performance = {
        totalAssigned,
        resolved,
        pending,
        averageResolutionTime: Math.round(averageResolutionTime * 100) / 100,
        slaCompliance: Math.round(slaCompliance * 100) / 100,
        performanceScore: user.performanceScore
      };
    } else if (user.role === 'citizen') {
      // Get citizen metrics
      const totalComplaints = await Complaint.countDocuments({ citizen: user._id });
      const resolvedComplaints = await Complaint.countDocuments({ 
        citizen: user._id,
        status: { $in: ['resolved', 'verified'] }
      });
      const pendingComplaints = await Complaint.countDocuments({ 
        citizen: user._id,
        status: { $in: ['new', 'assigned', 'in_progress'] }
      });

      performance = {
        totalComplaints,
        resolvedComplaints,
        pendingComplaints
      };
    }

    res.json({
      success: true,
      data: { performance }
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

// @route   DELETE /api/users/:id
// @desc    Deactivate user
// @access  Private (Admin only)
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Don't allow deactivating admin users
    if (user.role === 'admin') {
      return res.status(400).json({
        success: false,
        message: 'Cannot deactivate admin users'
      });
    }

    user.isActive = false;
    await user.save();

    res.json({
      success: true,
      message: 'User deactivated successfully'
    });
  } catch (error) {
    console.error('Deactivate user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to deactivate user',
      error: error.message
    });
  }
});

module.exports = router;
