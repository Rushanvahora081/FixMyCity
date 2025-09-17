const express = require('express');
const { body, validationResult, query } = require('express-validator');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const Department = require('../models/Department');
const Notification = require('../models/Notification');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const moment = require('moment');

const router = express.Router();

// @route   GET /api/admin/dashboard
// @desc    Get admin dashboard statistics
// @access  Private (Admin only)
router.get('/dashboard', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));
    const sevenDaysAgo = new Date(now.getTime() - (7 * 24 * 60 * 60 * 1000));

    // Overall statistics
    const totalComplaints = await Complaint.countDocuments();
    const totalUsers = await User.countDocuments({ isActive: true });
    const totalDepartments = await Department.countDocuments({ isActive: true });

    // Recent statistics (last 30 days)
    const recentComplaints = await Complaint.countDocuments({
      createdAt: { $gte: thirtyDaysAgo }
    });

    // Status breakdown
    const statusBreakdown = await Complaint.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);

    // Category breakdown
    const categoryBreakdown = await Complaint.aggregate([
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } }
    ]);

    // Priority breakdown
    const priorityBreakdown = await Complaint.aggregate([
      {
        $group: {
          _id: '$priority',
          count: { $sum: 1 }
        }
      }
    ]);

    // Ward-wise statistics
    const wardStats = await Complaint.aggregate([
      {
        $group: {
          _id: '$location.ward',
          total: { $sum: 1 },
          resolved: {
            $sum: {
              $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
            }
          },
          pending: {
            $sum: {
              $cond: [{ $in: ['$status', ['new', 'assigned', 'in_progress']] }, 1, 0]
            }
          }
        }
      },
      { $sort: { total: -1 } },
      { $limit: 10 }
    ]);

    // Department performance
    const departmentPerformance = await Department.aggregate([
      {
        $lookup: {
          from: 'complaints',
          localField: '_id',
          foreignField: 'assignedTo.department',
          as: 'complaints'
        }
      },
      {
        $project: {
          name: 1,
          category: 1,
          totalComplaints: { $size: '$complaints' },
          resolvedComplaints: {
            $size: {
              $filter: {
                input: '$complaints',
                cond: { $in: ['$$this.status', ['resolved', 'verified']] }
              }
            }
          },
          pendingComplaints: {
            $size: {
              $filter: {
                input: '$complaints',
                cond: { $in: ['$$this.status', ['new', 'assigned', 'in_progress']] }
              }
            }
          }
        }
      },
      { $sort: { totalComplaints: -1 } }
    ]);

    // SLA violations
    const slaViolations = await Complaint.countDocuments({
      'sla.isOverdue': true,
      status: { $in: ['new', 'assigned', 'in_progress'] }
    });

    // Recent activity
    const recentActivity = await Complaint.find()
      .populate('citizen', 'name')
      .populate('assignedTo.department', 'name')
      .sort({ createdAt: -1 })
      .limit(10)
      .select('complaintId title status priority createdAt citizen assignedTo.department');

    res.json({
      success: true,
      data: {
        overview: {
          totalComplaints,
          totalUsers,
          totalDepartments,
          recentComplaints,
          slaViolations
        },
        breakdowns: {
          status: statusBreakdown,
          category: categoryBreakdown,
          priority: priorityBreakdown
        },
        wardStats,
        departmentPerformance,
        recentActivity
      }
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard data',
      error: error.message
    });
  }
});

// @route   GET /api/admin/analytics
// @desc    Get detailed analytics
// @access  Private (Admin only)
router.get('/analytics', authenticateToken, requireAdmin, [
  query('period').optional().isIn(['7d', '30d', '90d', '1y']).withMessage('Invalid period'),
  query('type').optional().isIn(['trends', 'performance', 'geographic']).withMessage('Invalid type')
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

    const period = req.query.period || '30d';
    const type = req.query.type || 'trends';

    let startDate;
    switch (period) {
      case '7d':
        startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30d':
        startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        break;
      case '90d':
        startDate = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
        break;
      case '1y':
        startDate = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
        break;
    }

    let analytics = {};

    if (type === 'trends') {
      // Daily trends
      const dailyTrends = await Complaint.aggregate([
        {
          $match: {
            createdAt: { $gte: startDate }
          }
        },
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' },
              day: { $dayOfMonth: '$createdAt' }
            },
            total: { $sum: 1 },
            resolved: {
              $sum: {
                $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
              }
            }
          }
        },
        { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
      ]);

      // Category trends
      const categoryTrends = await Complaint.aggregate([
        {
          $match: {
            createdAt: { $gte: startDate }
          }
        },
        {
          $group: {
            _id: {
              category: '$category',
              month: { $month: '$createdAt' },
              year: { $year: '$createdAt' }
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } }
      ]);

      analytics = {
        dailyTrends,
        categoryTrends
      };
    } else if (type === 'performance') {
      // Department performance over time
      const departmentPerformance = await Department.aggregate([
        {
          $lookup: {
            from: 'complaints',
            localField: '_id',
            foreignField: 'assignedTo.department',
            as: 'complaints'
          }
        },
        {
          $project: {
            name: 1,
            category: 1,
            totalComplaints: { $size: '$complaints' },
            resolvedComplaints: {
              $size: {
                $filter: {
                  input: '$complaints',
                  cond: { $in: ['$$this.status', ['resolved', 'verified']] }
                }
              }
            },
            averageResolutionTime: {
              $avg: {
                $map: {
                  input: {
                    $filter: {
                      input: '$complaints',
                      cond: { $in: ['$$this.status', ['resolved', 'verified']] }
                    }
                  },
                  as: 'complaint',
                  in: {
                    $divide: [
                      { $subtract: ['$$complaint.resolution.resolvedAt', '$$complaint.createdAt'] },
                      1000 * 60 * 60 // Convert to hours
                    ]
                  }
                }
              }
            }
          }
        },
        { $sort: { totalComplaints: -1 } }
      ]);

      // Staff performance
      const staffPerformance = await User.aggregate([
        {
          $match: {
            role: 'staff',
            isActive: true
          }
        },
        {
          $lookup: {
            from: 'complaints',
            localField: '_id',
            foreignField: 'assignedTo.staff',
            as: 'complaints'
          }
        },
        {
          $project: {
            name: 1,
            email: 1,
            department: 1,
            totalAssigned: { $size: '$complaints' },
            resolved: {
              $size: {
                $filter: {
                  input: '$complaints',
                  cond: { $in: ['$$this.status', ['resolved', 'verified']] }
                }
              }
            },
            performanceScore: 1
          }
        },
        { $sort: { performanceScore: -1 } },
        { $limit: 20 }
      ]);

      analytics = {
        departmentPerformance,
        staffPerformance
      };
    } else if (type === 'geographic') {
      // Ward-wise heatmap data
      const wardHeatmap = await Complaint.aggregate([
        {
          $match: {
            createdAt: { $gte: startDate }
          }
        },
        {
          $group: {
            _id: '$location.ward',
            total: { $sum: 1 },
            resolved: {
              $sum: {
                $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
              }
            },
            highPriority: {
              $sum: {
                $cond: [{ $eq: ['$priority', 'high'] }, 1, 0]
              }
            },
            avgResolutionTime: {
              $avg: {
                $cond: [
                  { $in: ['$status', ['resolved', 'verified']] },
                  {
                    $divide: [
                      { $subtract: ['$resolution.resolvedAt', '$createdAt'] },
                      1000 * 60 * 60
                    ]
                  },
                  null
                ]
              }
            }
          }
        },
        { $sort: { total: -1 } }
      ]);

      // Category distribution by ward
      const categoryByWard = await Complaint.aggregate([
        {
          $match: {
            createdAt: { $gte: startDate }
          }
        },
        {
          $group: {
            _id: {
              ward: '$location.ward',
              category: '$category'
            },
            count: { $sum: 1 }
          }
        },
        {
          $group: {
            _id: '$_id.ward',
            categories: {
              $push: {
                category: '$_id.category',
                count: '$count'
              }
            },
            total: { $sum: '$count' }
          }
        },
        { $sort: { total: -1 } }
      ]);

      analytics = {
        wardHeatmap,
        categoryByWard
      };
    }

    res.json({
      success: true,
      data: analytics
    });
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch analytics',
      error: error.message
    });
  }
});

// @route   GET /api/admin/reports
// @desc    Generate reports
// @access  Private (Admin only)
router.get('/reports', authenticateToken, requireAdmin, [
  query('type').isIn(['performance', 'sla', 'department', 'monthly']).withMessage('Invalid report type'),
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date')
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

    const { type, startDate, endDate } = req.query;
    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    let report = {};

    switch (type) {
      case 'performance':
        report = await generatePerformanceReport(start, end);
        break;
      case 'sla':
        report = await generateSLAReport(start, end);
        break;
      case 'department':
        report = await generateDepartmentReport(start, end);
        break;
      case 'monthly':
        report = await generateMonthlyReport(start, end);
        break;
    }

    res.json({
      success: true,
      data: {
        type,
        period: { start, end },
        report
      }
    });
  } catch (error) {
    console.error('Reports error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate report',
      error: error.message
    });
  }
});

// @route   POST /api/admin/escalate
// @desc    Manually escalate complaint
// @access  Private (Admin only)
router.post('/escalate', authenticateToken, requireAdmin, [
  body('complaintId').isMongoId().withMessage('Valid complaint ID is required'),
  body('reason').trim().isLength({ min: 10 }).withMessage('Reason must be at least 10 characters'),
  body('escalateTo').isMongoId().withMessage('Valid user ID is required')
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

    const { complaintId, reason, escalateTo } = req.body;

    const complaint = await Complaint.findById(complaintId);
    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: 'Complaint not found'
      });
    }

    // Update escalation
    complaint.escalation.level += 1;
    complaint.escalation.escalatedAt = new Date();
    complaint.escalation.escalatedTo = escalateTo;
    complaint.escalation.escalationReason = reason;

    await complaint.save();

    // Create notification
    await Notification.create({
      user: escalateTo,
      type: 'escalation',
      title: 'Complaint Escalated',
      message: `Complaint ${complaint.complaintId} has been escalated to you. Reason: ${reason}`,
      complaint: complaint._id,
      priority: 'high'
    });

    res.json({
      success: true,
      message: 'Complaint escalated successfully',
      data: { complaint }
    });
  } catch (error) {
    console.error('Escalate error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to escalate complaint',
      error: error.message
    });
  }
});

// Helper functions for reports
async function generatePerformanceReport(start, end) {
  const totalComplaints = await Complaint.countDocuments({
    createdAt: { $gte: start, $lte: end }
  });

  const resolvedComplaints = await Complaint.countDocuments({
    createdAt: { $gte: start, $lte: end },
    status: { $in: ['resolved', 'verified'] }
  });

  const avgResolutionTime = await Complaint.aggregate([
    {
      $match: {
        createdAt: { $gte: start, $lte: end },
        status: { $in: ['resolved', 'verified'] },
        'resolution.resolvedAt': { $exists: true }
      }
    },
    {
      $group: {
        _id: null,
        avgTime: {
          $avg: {
            $divide: [
              { $subtract: ['$resolution.resolvedAt', '$createdAt'] },
              1000 * 60 * 60 // Convert to hours
            ]
          }
        }
      }
    }
  ]);

  return {
    totalComplaints,
    resolvedComplaints,
    resolutionRate: totalComplaints > 0 ? (resolvedComplaints / totalComplaints) * 100 : 0,
    averageResolutionTime: avgResolutionTime[0]?.avgTime || 0
  };
}

async function generateSLAReport(start, end) {
  const slaViolations = await Complaint.countDocuments({
    createdAt: { $gte: start, $lte: end },
    'sla.isOverdue': true
  });

  const totalComplaints = await Complaint.countDocuments({
    createdAt: { $gte: start, $lte: end }
  });

  const slaCompliance = totalComplaints > 0 ? ((totalComplaints - slaViolations) / totalComplaints) * 100 : 0;

  return {
    totalComplaints,
    slaViolations,
    slaCompliance
  };
}

async function generateDepartmentReport(start, end) {
  return await Department.aggregate([
    {
      $lookup: {
        from: 'complaints',
        localField: '_id',
        foreignField: 'assignedTo.department',
        as: 'complaints'
      }
    },
    {
      $project: {
        name: 1,
        category: 1,
        totalComplaints: {
          $size: {
            $filter: {
              input: '$complaints',
              cond: {
                $and: [
                  { $gte: ['$$this.createdAt', start] },
                  { $lte: ['$$this.createdAt', end] }
                ]
              }
            }
          }
        },
        resolvedComplaints: {
          $size: {
            $filter: {
              input: '$complaints',
              cond: {
                $and: [
                  { $gte: ['$$this.createdAt', start] },
                  { $lte: ['$$this.createdAt', end] },
                  { $in: ['$$this.status', ['resolved', 'verified']] }
                ]
              }
            }
          }
        }
      }
    },
    { $sort: { totalComplaints: -1 } }
  ]);
}

async function generateMonthlyReport(start, end) {
  return await Complaint.aggregate([
    {
      $match: {
        createdAt: { $gte: start, $lte: end }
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
        },
        categories: {
          $push: '$category'
        }
      }
    },
    {
      $project: {
        month: '$_id.month',
        year: '$_id.year',
        total: 1,
        resolved: 1,
        resolutionRate: {
          $multiply: [
            { $divide: ['$resolved', '$total'] },
            100
          ]
        }
      }
    },
    { $sort: { '_id.year': 1, '_id.month': 1 } }
  ]);
}

module.exports = router;
