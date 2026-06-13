const Complaint = require('../models/Complaint');
const Department = require('../models/Department');
const User = require('../models/User');
const moment = require('moment');

class AnalyticsService {
    constructor() {
        this._started = false;
    }

    // Start predictive analysis cron job (runs daily)
    startPredictiveAnalysis() {
        const cron = require('node-cron');
        cron.schedule('0 6 * * *', async () => {
            try {
                await this.generatePredictiveAlerts();
            } catch (error) {
                console.error('Predictive analysis error:', error);
            }
        });
        console.log('✅ Predictive analysis started');
    }

    start() {
        if (this._started) return;
        this.startPredictiveAnalysis();
        this._started = true;
    }

    // Generate ward-level heatmap data
    async generateWardHeatmap(period = '30d', category = null) {
        try {
            let startDate;
            switch (period) {
                case '7d':
                    startDate = moment().subtract(7, 'days').toDate();
                    break;
                case '30d':
                    startDate = moment().subtract(30, 'days').toDate();
                    break;
                case '90d':
                    startDate = moment().subtract(90, 'days').toDate();
                    break;
                default:
                    startDate = moment().subtract(30, 'days').toDate();
            }

            const matchFilter = {
                createdAt: { $gte: startDate },
                isPublic: true
            };

            if (category) {
                matchFilter.category = category;
            }

            const wardData = await Complaint.aggregate([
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
                        pending: {
                            $sum: {
                                $cond: [{ $in: ['$status', ['new', 'assigned', 'in_progress']] }, 1, 0]
                            }
                        },
                        highPriority: {
                            $sum: {
                                $cond: [{ $eq: ['$priority', 'high'] }, 1, 0]
                            }
                        },
                        categories: {
                            $push: '$category'
                        },
                        avgResolutionTime: {
                            $avg: {
                                $cond: [
                                    { $in: ['$status', ['resolved', 'verified']] },
                                    {
                                        $divide: [
                                            { $subtract: ['$resolution.resolvedAt', '$createdAt'] },
                                            1000 * 60 * 60 // Convert to hours
                                        ]
                                    },
                                    null
                                ]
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
                        highPriority: 1,
                        resolutionRate: {
                            $cond: [
                                { $gt: ['$total', 0] },
                                { $multiply: [{ $divide: ['$resolved', '$total'] }, 100] },
                                0
                            ]
                        },
                        avgResolutionTime: { $round: ['$avgResolutionTime', 2] },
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
                        },
                        severityScore: {
                            $add: [
                                { $multiply: ['$total', 0.3] },
                                { $multiply: ['$highPriority', 0.5] },
                                { $multiply: [{ $subtract: [100, '$resolutionRate'] }, 0.2] }
                            ]
                        }
                    }
                },
                { $sort: { severityScore: -1 } }
            ]);

            return {
                period,
                category: category || 'all',
                wardData,
                generatedAt: new Date()
            };
        } catch (error) {
            console.error('Error generating ward heatmap:', error);
            throw error;
        }
    }

    // Generate predictive alerts
    async generatePredictiveAlerts() {
        try {
            const alerts = [];

            // Analyze ward trends
            const wardTrends = await this.analyzeWardTrends();
            alerts.push(...wardTrends);

            // Analyze category patterns
            const categoryPatterns = await this.analyzeCategoryPatterns();
            alerts.push(...categoryPatterns);

            // Analyze seasonal patterns
            const seasonalAlerts = await this.analyzeSeasonalPatterns();
            alerts.push(...seasonalAlerts);

            // Analyze resource allocation
            const resourceAlerts = await this.analyzeResourceAllocation();
            alerts.push(...resourceAlerts);

            // Store alerts in database (you might want to create an Alerts model)
            console.log(`Generated ${alerts.length} predictive alerts`);

            return alerts;
        } catch (error) {
            console.error('Error generating predictive alerts:', error);
            throw error;
        }
    }

    // Analyze ward trends
    async analyzeWardTrends() {
        const alerts = [];
        const thirtyDaysAgo = moment().subtract(30, 'days').toDate();
        const sevenDaysAgo = moment().subtract(7, 'days').toDate();

        // Get ward statistics for last 30 days and last 7 days
        const wardStats = await Complaint.aggregate([
            {
                $match: {
                    createdAt: { $gte: thirtyDaysAgo },
                    isPublic: true
                }
            },
            {
                $group: {
                    _id: {
                        ward: '$location.ward',
                        period: {
                            $cond: [
                                { $gte: ['$createdAt', sevenDaysAgo] },
                                'recent',
                                'historical'
                            ]
                        }
                    },
                    count: { $sum: 1 },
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
            {
                $group: {
                    _id: '$_id.ward',
                    recent: {
                        $sum: {
                            $cond: [{ $eq: ['$_id.period', 'recent'] }, '$count', 0]
                        }
                    },
                    historical: {
                        $sum: {
                            $cond: [{ $eq: ['$_id.period', 'historical'] }, '$count', 0]
                        }
                    },
                    recentAvgTime: {
                        $avg: {
                            $cond: [{ $eq: ['$_id.period', 'recent'] }, '$avgResolutionTime', null]
                        }
                    }
                }
            }
        ]);

        // Identify wards with increasing complaint trends
        wardStats.forEach(ward => {
            const historicalAvg = ward.historical / 23; // 23 days
            const recentAvg = ward.recent / 7; // 7 days
            const increasePercentage = ((recentAvg - historicalAvg) / historicalAvg) * 100;

            if (increasePercentage > 50) {
                alerts.push({
                    type: 'ward_trend',
                    severity: 'high',
                    title: `Complaint Spike in Ward ${ward._id}`,
                    message: `Ward ${ward._id} has seen a ${Math.round(increasePercentage)}% increase in complaints over the last 7 days.`,
                    ward: ward._id,
                    data: {
                        recentComplaints: ward.recent,
                        historicalComplaints: ward.historical,
                        increasePercentage: Math.round(increasePercentage)
                    },
                    recommendedActions: [
                        'Increase staff allocation to this ward',
                        'Investigate root causes of increased complaints',
                        'Implement preventive measures'
                    ]
                });
            }
        });

        return alerts;
    }

    // Analyze category patterns
    async analyzeCategoryPatterns() {
        const alerts = [];
        const thirtyDaysAgo = moment().subtract(30, 'days').toDate();

        // Get category statistics
        const categoryStats = await Complaint.aggregate([
            {
                $match: {
                    createdAt: { $gte: thirtyDaysAgo },
                    isPublic: true
                }
            },
            {
                $group: {
                    _id: '$category',
                    total: { $sum: 1 },
                    pending: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['new', 'assigned', 'in_progress']] }, 1, 0]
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
            }
        ]);

        // Identify categories with high pending complaints
        categoryStats.forEach(category => {
            const pendingPercentage = (category.pending / category.total) * 100;
            
            if (pendingPercentage > 40) {
                alerts.push({
                    type: 'category_backlog',
                    severity: 'medium',
                    title: `High Backlog in ${category._id}`,
                    message: `${category._id} has ${category.pending} pending complaints (${Math.round(pendingPercentage)}% of total).`,
                    category: category._id,
                    data: {
                        totalComplaints: category.total,
                        pendingComplaints: category.pending,
                        pendingPercentage: Math.round(pendingPercentage),
                        avgResolutionTime: Math.round(category.avgResolutionTime)
                    },
                    recommendedActions: [
                        'Increase department capacity',
                        'Review and optimize processes',
                        'Consider temporary staff allocation'
                    ]
                });
            }
        });

        return alerts;
    }

    // Analyze seasonal patterns
    async analyzeSeasonalPatterns() {
        const alerts = [];
        const currentMonth = moment().month();
        const currentYear = moment().year();

        // Get historical data for the same month in previous years
        const historicalData = await Complaint.aggregate([
            {
                $match: {
                    createdAt: {
                        $gte: moment().subtract(3, 'years').startOf('year').toDate(),
                        $lt: moment().startOf('year').toDate()
                    },
                    $expr: {
                        $eq: [{ $month: '$createdAt' }, currentMonth + 1]
                    }
                }
            },
            {
                $group: {
                    _id: {
                        category: '$category',
                        year: { $year: '$createdAt' }
                    },
                    count: { $sum: 1 }
                }
            },
            {
                $group: {
                    _id: '$_id.category',
                    avgCount: { $avg: '$count' },
                    years: { $sum: 1 }
                }
            }
        ]);

        // Get current month data
        const currentData = await Complaint.aggregate([
            {
                $match: {
                    createdAt: {
                        $gte: moment().startOf('month').toDate(),
                        $lt: moment().endOf('month').toDate()
                    }
                }
            },
            {
                $group: {
                    _id: '$category',
                    count: { $sum: 1 }
                }
            }
        ]);

        // Compare current vs historical averages
        currentData.forEach(current => {
            const historical = historicalData.find(h => h._id === current._id);
            if (historical && historical.years >= 2) {
                const increasePercentage = ((current.count - historical.avgCount) / historical.avgCount) * 100;
                
                if (increasePercentage > 30) {
                    alerts.push({
                        type: 'seasonal_pattern',
                        severity: 'low',
                        title: `Seasonal Increase in ${current._id}`,
                        message: `${current._id} complaints are ${Math.round(increasePercentage)}% higher than historical average for this month.`,
                        category: current._id,
                        data: {
                            currentCount: current.count,
                            historicalAverage: Math.round(historical.avgCount),
                            increasePercentage: Math.round(increasePercentage)
                        },
                        recommendedActions: [
                            'Prepare for seasonal increase',
                            'Allocate additional resources',
                            'Implement preventive measures'
                        ]
                    });
                }
            }
        });

        return alerts;
    }

    // Analyze resource allocation
    async analyzeResourceAllocation() {
        const alerts = [];
        
        // Get department performance data
        const departmentStats = await Department.aggregate([
            {
                $lookup: {
                    from: 'complaints',
                    localField: '_id',
                    foreignField: 'assignedTo.department',
                    as: 'complaints'
                }
            },
            {
                $lookup: {
                    from: 'users',
                    localField: '_id',
                    foreignField: 'department',
                    as: 'staff'
                }
            },
            {
                $project: {
                    name: 1,
                    category: 1,
                    totalComplaints: { $size: '$complaints' },
                    pendingComplaints: {
                        $size: {
                            $filter: {
                                input: '$complaints',
                                cond: { $in: ['$$this.status', ['new', 'assigned', 'in_progress']] }
                            }
                        }
                    },
                    staffCount: { $size: '$staff' },
                    avgResolutionTime: {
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
                                        1000 * 60 * 60
                                    ]
                                }
                            }
                        }
                    }
                }
            }
        ]);

        // Identify departments with resource allocation issues
        departmentStats.forEach(dept => {
            if (dept.staffCount > 0) {
                const complaintsPerStaff = dept.totalComplaints / dept.staffCount;
                const pendingPerStaff = dept.pendingComplaints / dept.staffCount;

                if (pendingPerStaff > 10) {
                    alerts.push({
                        type: 'resource_allocation',
                        severity: 'high',
                        title: `Resource Shortage in ${dept.name}`,
                        message: `${dept.name} has ${dept.pendingComplaints} pending complaints with only ${dept.staffCount} staff members.`,
                        department: dept.name,
                        data: {
                            pendingComplaints: dept.pendingComplaints,
                            staffCount: dept.staffCount,
                            complaintsPerStaff: Math.round(complaintsPerStaff),
                            pendingPerStaff: Math.round(pendingPerStaff),
                            avgResolutionTime: Math.round(dept.avgResolutionTime)
                        },
                        recommendedActions: [
                            'Hire additional staff',
                            'Reallocate staff from other departments',
                            'Implement process improvements',
                            'Consider outsourcing for non-critical tasks'
                        ]
                    });
                }
            }
        });

        return alerts;
    }

    // Get comprehensive analytics dashboard
    async getAnalyticsDashboard(period = '30d') {
        try {
            const [
                wardHeatmap,
                categoryTrends,
                departmentPerformance,
                timeSeriesData,
                predictiveAlerts
            ] = await Promise.all([
                this.generateWardHeatmap(period),
                this.getCategoryTrends(period),
                this.getDepartmentPerformance(period),
                this.getTimeSeriesData(period),
                this.generatePredictiveAlerts()
            ]);

            return {
                period,
                wardHeatmap,
                categoryTrends,
                departmentPerformance,
                timeSeriesData,
                predictiveAlerts,
                generatedAt: new Date()
            };
        } catch (error) {
            console.error('Error generating analytics dashboard:', error);
            throw error;
        }
    }

    // Get category trends
    async getCategoryTrends(period = '30d') {
        let startDate;
        switch (period) {
            case '7d':
                startDate = moment().subtract(7, 'days').toDate();
                break;
            case '30d':
                startDate = moment().subtract(30, 'days').toDate();
                break;
            case '90d':
                startDate = moment().subtract(90, 'days').toDate();
                break;
            default:
                startDate = moment().subtract(30, 'days').toDate();
        }

        return await Complaint.aggregate([
            {
                $match: {
                    createdAt: { $gte: startDate },
                    isPublic: true
                }
            },
            {
                $group: {
                    _id: {
                        category: '$category',
                        month: { $month: '$createdAt' },
                        year: { $year: '$createdAt' }
                    },
                    count: { $sum: 1 },
                    resolved: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
                        }
                    }
                }
            },
            {
                $group: {
                    _id: '$_id.category',
                    monthlyData: {
                        $push: {
                            month: '$_id.month',
                            year: '$_id.year',
                            count: '$count',
                            resolved: '$resolved'
                        }
                    },
                    total: { $sum: '$count' },
                    totalResolved: { $sum: '$resolved' }
                }
            },
            {
                $project: {
                    category: '$_id',
                    monthlyData: 1,
                    total: 1,
                    totalResolved: 1,
                    resolutionRate: {
                        $multiply: [{ $divide: ['$totalResolved', '$total'] }, 100]
                    }
                }
            },
            { $sort: { total: -1 } }
        ]);
    }

    // Get department performance
    async getDepartmentPerformance(period = '30d') {
        let startDate;
        switch (period) {
            case '7d':
                startDate = moment().subtract(7, 'days').toDate();
                break;
            case '30d':
                startDate = moment().subtract(30, 'days').toDate();
                break;
            case '90d':
                startDate = moment().subtract(90, 'days').toDate();
                break;
            default:
                startDate = moment().subtract(30, 'days').toDate();
        }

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
                                cond: { $gte: ['$$this.createdAt', startDate] }
                            }
                        }
                    },
                    resolvedComplaints: {
                        $size: {
                            $filter: {
                                input: '$complaints',
                                cond: {
                                    $and: [
                                        { $gte: ['$$this.createdAt', startDate] },
                                        { $in: ['$$this.status', ['resolved', 'verified']] }
                                    ]
                                }
                            }
                        }
                    },
                    pendingComplaints: {
                        $size: {
                            $filter: {
                                input: '$complaints',
                                cond: {
                                    $and: [
                                        { $gte: ['$$this.createdAt', startDate] },
                                        { $in: ['$$this.status', ['new', 'assigned', 'in_progress']] }
                                    ]
                                }
                            }
                        }
                    },
                    avgResolutionTime: {
                        $avg: {
                            $map: {
                                input: {
                                    $filter: {
                                        input: '$complaints',
                                        cond: {
                                            $and: [
                                                { $gte: ['$$this.createdAt', startDate] },
                                                { $in: ['$$this.status', ['resolved', 'verified']] }
                                            ]
                                        }
                                    }
                                },
                                as: 'complaint',
                                in: {
                                    $divide: [
                                        { $subtract: ['$$complaint.resolution.resolvedAt', '$$complaint.createdAt'] },
                                        1000 * 60 * 60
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
                    pendingComplaints: 1,
                    resolutionRate: {
                        $cond: [
                            { $gt: ['$totalComplaints', 0] },
                            { $multiply: [{ $divide: ['$resolvedComplaints', '$totalComplaints'] }, 100] },
                            0
                        ]
                    },
                    avgResolutionTime: { $round: ['$avgResolutionTime', 2] }
                }
            },
            { $sort: { resolutionRate: -1 } }
        ]);
    }

    // Get time series data
    async getTimeSeriesData(period = '30d') {
        let startDate, groupBy;
        switch (period) {
            case '7d':
                startDate = moment().subtract(7, 'days').toDate();
                groupBy = { $dayOfMonth: '$createdAt' };
                break;
            case '30d':
                startDate = moment().subtract(30, 'days').toDate();
                groupBy = { $dayOfMonth: '$createdAt' };
                break;
            case '90d':
                startDate = moment().subtract(90, 'days').toDate();
                groupBy = { $week: '$createdAt' };
                break;
            default:
                startDate = moment().subtract(30, 'days').toDate();
                groupBy = { $dayOfMonth: '$createdAt' };
        }

        return await Complaint.aggregate([
            {
                $match: {
                    createdAt: { $gte: startDate },
                    isPublic: true
                }
            },
            {
                $group: {
                    _id: groupBy,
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
                    period: '$_id',
                    total: 1,
                    resolved: 1,
                    pending: { $subtract: ['$total', '$resolved'] },
                    resolutionRate: {
                        $multiply: [{ $divide: ['$resolved', '$total'] }, 100]
                    }
                }
            },
            { $sort: { period: 1 } }
        ]);
    }
    // Get ward-specific analytics
    async getWardAnalytics(wardId, period = '30d') {
        let startDate;
        switch (period) {
            case '7d':  startDate = moment().subtract(7, 'days').toDate(); break;
            case '90d': startDate = moment().subtract(90, 'days').toDate(); break;
            default:    startDate = moment().subtract(30, 'days').toDate();
        }

        const complaints = await Complaint.aggregate([
            {
                $match: {
                    'location.ward': parseInt(wardId) || wardId,
                    createdAt: { $gte: startDate },
                    isPublic: true
                }
            },
            {
                $group: {
                    _id: '$category',
                    total: { $sum: 1 },
                    resolved: {
                        $sum: { $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0] }
                    },
                    pending: {
                        $sum: { $cond: [{ $in: ['$status', ['new', 'assigned', 'in_progress']] }, 1, 0] }
                    },
                    avgResolutionTime: {
                        $avg: {
                            $cond: [
                                { $in: ['$status', ['resolved', 'verified']] },
                                { $divide: [{ $subtract: ['$resolution.resolvedAt', '$createdAt'] }, 1000 * 60 * 60] },
                                null
                            ]
                        }
                    }
                }
            }
        ]);

        const totals = complaints.reduce((acc, c) => {
            acc.total += c.total;
            acc.resolved += c.resolved;
            acc.pending += c.pending;
            return acc;
        }, { total: 0, resolved: 0, pending: 0 });

        return {
            ward: wardId,
            period,
            summary: {
                ...totals,
                resolutionRate: totals.total > 0 ? (totals.resolved / totals.total) * 100 : 0
            },
            categories: complaints,
            generatedAt: new Date()
        };
    }

    // Get category-specific analytics
    async getCategoryAnalytics(category, period = '30d') {
        let startDate;
        switch (period) {
            case '7d':  startDate = moment().subtract(7, 'days').toDate(); break;
            case '90d': startDate = moment().subtract(90, 'days').toDate(); break;
            default:    startDate = moment().subtract(30, 'days').toDate();
        }

        const wardBreakdown = await Complaint.aggregate([
            {
                $match: {
                    category,
                    createdAt: { $gte: startDate },
                    isPublic: true
                }
            },
            {
                $group: {
                    _id: '$location.ward',
                    total: { $sum: 1 },
                    resolved: {
                        $sum: { $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0] }
                    },
                    avgResolutionTime: {
                        $avg: {
                            $cond: [
                                { $in: ['$status', ['resolved', 'verified']] },
                                { $divide: [{ $subtract: ['$resolution.resolvedAt', '$createdAt'] }, 1000 * 60 * 60] },
                                null
                            ]
                        }
                    }
                }
            },
            { $sort: { total: -1 } }
        ]);

        const totals = wardBreakdown.reduce((acc, w) => {
            acc.total += w.total;
            acc.resolved += w.resolved;
            return acc;
        }, { total: 0, resolved: 0 });

        return {
            category,
            period,
            summary: {
                ...totals,
                resolutionRate: totals.total > 0 ? (totals.resolved / totals.total) * 100 : 0
            },
            wardBreakdown,
            generatedAt: new Date()
        };
    }
}

module.exports = new AnalyticsService();
