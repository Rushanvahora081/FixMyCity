const express = require('express');
const { query, validationResult } = require('express-validator');
const Complaint = require('../models/Complaint');
const Department = require('../models/Department');
const { optionalAuth } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/public/dashboard
// @desc    Get public dashboard data
// @access  Public
router.get('/dashboard', async (req, res) => {
  try {
    // Overall statistics
    const totalComplaints = await Complaint.countDocuments({ isPublic: true });
    const resolvedComplaints = await Complaint.countDocuments({ 
      isPublic: true,
      status: { $in: ['resolved', 'verified'] }
    });
    const pendingComplaints = await Complaint.countDocuments({ 
      isPublic: true,
      status: { $in: ['new', 'assigned', 'in_progress'] }
    });

    // Recent complaints (last 30 days)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentComplaints = await Complaint.countDocuments({
      isPublic: true,
      createdAt: { $gte: thirtyDaysAgo }
    });

    // Ward-wise statistics
    const wardStats = await Complaint.aggregate([
      {
        $match: { isPublic: true }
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
          pending: {
            $sum: {
              $cond: [{ $in: ['$status', ['new', 'assigned', 'in_progress']] }, 1, 0]
            }
          }
        }
      },
      {
        $project: {
          ward: '$_id',
          total: 1,
          resolved: 1,
          pending: 1,
          resolutionRate: {
            $multiply: [
              { $divide: ['$resolved', '$total'] },
              100
            ]
          }
        }
      },
      { $sort: { total: -1 } }
    ]);

    // Department performance leaderboard
    const departmentLeaderboard = await Department.aggregate([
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
      {
        $project: {
          name: 1,
          category: 1,
          totalComplaints: 1,
          resolvedComplaints: 1,
          resolutionRate: {
            $cond: [
              { $gt: ['$totalComplaints', 0] },
              {
                $multiply: [
                  { $divide: ['$resolvedComplaints', '$totalComplaints'] },
                  100
                ]
              },
              0
            ]
          },
          averageResolutionTime: { $round: ['$averageResolutionTime', 2] }
        }
      },
      { $sort: { resolutionRate: -1, averageResolutionTime: 1 } },
      { $limit: 10 }
    ]);

    // Category breakdown
    const categoryBreakdown = await Complaint.aggregate([
      {
        $match: { isPublic: true }
      },
      {
        $group: {
          _id: '$category',
          total: { $sum: 1 },
          resolved: {
            $sum: {
              $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
            }
          }
        }
      },
      {
        $project: {
          category: '$_id',
          total: 1,
          resolved: 1,
          pending: { $subtract: ['$total', '$resolved'] },
          resolutionRate: {
            $multiply: [
              { $divide: ['$resolved', '$total'] },
              100
            ]
          }
        }
      },
      { $sort: { total: -1 } }
    ]);

    // Recent public complaints
    const recentPublicComplaints = await Complaint.find({ isPublic: true })
      .populate('citizen', 'name ward')
      .populate('assignedTo.department', 'name')
      .select('complaintId title category status priority createdAt location.ward upvotes.count')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      success: true,
      data: {
        overview: {
          totalComplaints,
          resolvedComplaints,
          pendingComplaints,
          recentComplaints,
          overallResolutionRate: totalComplaints > 0 ? (resolvedComplaints / totalComplaints) * 100 : 0
        },
        wardStats,
        departmentLeaderboard,
        categoryBreakdown,
        recentComplaints: recentPublicComplaints
      }
    });
  } catch (error) {
    console.error('Public dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch public dashboard data',
      error: error.message
    });
  }
});

// @route   GET /api/public/complaints
// @desc    Get public complaints with filtering
// @access  Public
router.get('/complaints', [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limit must be between 1 and 50'),
  query('category').optional().isIn([
    'Public Works',
    'Sanitation & Waste Management', 
    'Water Supply & Sewerage',
    'Electricity Board',
    'Public Safety & Parks',
    'Health & Environment'
  ]),
  query('ward').optional().trim().notEmpty(),
  query('status').optional().isIn(['new', 'assigned', 'in_progress', 'resolved', 'verified']),
  query('sortBy').optional().isIn(['newest', 'oldest', 'most_upvoted', 'priority']).withMessage('Invalid sort option')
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
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Build filter
    let filter = { isPublic: true };
    
    if (req.query.category) filter.category = req.query.category;
    if (req.query.ward) filter['location.ward'] = req.query.ward;
    if (req.query.status) filter.status = req.query.status;

    // Build sort
    let sort = {};
    switch (req.query.sortBy) {
      case 'oldest':
        sort = { createdAt: 1 };
        break;
      case 'most_upvoted':
        sort = { 'upvotes.count': -1, createdAt: -1 };
        break;
      case 'priority':
        sort = { priority: -1, createdAt: -1 };
        break;
      default: // newest
        sort = { createdAt: -1 };
    }

    const complaints = await Complaint.find(filter)
      .populate('citizen', 'name ward')
      .populate('assignedTo.department', 'name')
      .select('complaintId title description category subcategory status priority createdAt location.ward upvotes.count images')
      .sort(sort)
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
    console.error('Get public complaints error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch complaints',
      error: error.message
    });
  }
});

// @route   GET /api/public/complaints/:id
// @desc    Get single public complaint
// @access  Public
router.get('/complaints/:id', async (req, res) => {
  try {
    const complaint = await Complaint.findOne({
      _id: req.params.id,
      isPublic: true
    })
      .populate('citizen', 'name ward')
      .populate('assignedTo.department', 'name category')
      .populate('assignedTo.staff', 'name')
      .select('-citizen.phone -citizen.email');

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: 'Complaint not found or not public'
      });
    }

    res.json({
      success: true,
      data: { complaint }
    });
  } catch (error) {
    console.error('Get public complaint error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch complaint',
      error: error.message
    });
  }
});

// @route   GET /api/public/heatmap
// @desc    Get ward-wise heatmap data
// @access  Public
router.get('/heatmap', [
  query('category').optional().isIn([
    'Public Works',
    'Sanitation & Waste Management', 
    'Water Supply & Sewerage',
    'Electricity Board',
    'Public Safety & Parks',
    'Health & Environment'
  ]),
  query('period').optional().isIn(['7d', '30d', '90d']).withMessage('Invalid period')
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
    }

    // Build match filter
    let matchFilter = {
      isPublic: true,
      createdAt: { $gte: startDate }
    };
    
    if (req.query.category) {
      matchFilter.category = req.query.category;
    }

    const heatmapData = await Complaint.aggregate([
      { $match: matchFilter },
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
          categories: {
            $push: '$category'
          }
        }
      },
      {
        $project: {
          ward: '$_id',
          total: 1,
          resolved: 1,
          pending: { $subtract: ['$total', '$resolved'] },
          highPriority: 1,
          resolutionRate: {
            $cond: [
              { $gt: ['$total', 0] },
              {
                $multiply: [
                  { $divide: ['$resolved', '$total'] },
                  100
                ]
              },
              0
            ]
          },
          categoryDistribution: {
            $reduce: {
              input: '$categories',
              initialValue: {},
              in: {
                $mergeObjects: [
                  '$$value',
                  {
                    $arrayToObject: [
                      [{
                        k: '$$this',
                        v: {
                          $add: [
                            { $ifNull: [{ $getField: { field: '$$this', input: '$$value' } }, 0] },
                            1
                          ]
                        }
                      }]
                    ]
                  }
                ]
              }
            }
          }
        }
      },
      { $sort: { total: -1 } }
    ]);

    res.json({
      success: true,
      data: {
        period,
        category: req.query.category || 'all',
        heatmapData
      }
    });
  } catch (error) {
    console.error('Heatmap error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch heatmap data',
      error: error.message
    });
  }
});

// @route   GET /api/public/departments
// @desc    Get public department information
// @access  Public
router.get('/departments', async (req, res) => {
  try {
    const departments = await Department.find({ isActive: true })
      .populate('head', 'name')
      .select('name description category contactInfo performance slaHours')
      .sort({ name: 1 });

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

// @route   GET /api/public/stats
// @desc    Get public statistics
// @access  Public
router.get('/stats', async (req, res) => {
  try {
    const now = new Date();
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);

    // Current month stats
    const thisMonthStats = await Complaint.aggregate([
      {
        $match: {
          isPublic: true,
          createdAt: { $gte: thisMonth }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          resolved: {
            $sum: {
              $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
            }
          }
        }
      }
    ]);

    // Last month stats
    const lastMonthStats = await Complaint.aggregate([
      {
        $match: {
          isPublic: true,
          createdAt: { $gte: lastMonth, $lte: lastMonthEnd }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          resolved: {
            $sum: {
              $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
            }
          }
        }
      }
    ]);

    // Top performing wards
    const topWards = await Complaint.aggregate([
      {
        $match: { isPublic: true }
      },
      {
        $group: {
          _id: '$location.ward',
          total: { $sum: 1 },
          resolved: {
            $sum: {
              $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
            }
          }
        }
      },
      {
        $project: {
          ward: '$_id',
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
      { $sort: { resolutionRate: -1 } },
      { $limit: 5 }
    ]);

    res.json({
      success: true,
      data: {
        thisMonth: thisMonthStats[0] || { total: 0, resolved: 0 },
        lastMonth: lastMonthStats[0] || { total: 0, resolved: 0 },
        topWards
      }
    });
  } catch (error) {
    console.error('Public stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch statistics',
      error: error.message
    });
  }
});

module.exports = router;
