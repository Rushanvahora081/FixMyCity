const express = require('express');
const { query, validationResult } = require('express-validator');
const analyticsService = require('../services/analyticsService');
const { authenticateToken, authorize, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/analytics/heatmap
// @desc    Get ward-level heatmap data
// @access  Public
router.get('/heatmap', [
    query('period').optional().isIn(['7d', '30d', '90d']).withMessage('Invalid period'),
    query('category').optional().isIn([
        'Public Works',
        'Sanitation & Waste Management', 
        'Water Supply & Sewerage',
        'Electricity Board',
        'Public Safety & Parks',
        'Health & Environment'
    ]).withMessage('Invalid category')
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
        const category = req.query.category || null;

        const heatmapData = await analyticsService.generateWardHeatmap(period, category);

        res.json({
            success: true,
            data: heatmapData
        });
    } catch (error) {
        console.error('Heatmap error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to generate heatmap data',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/dashboard
// @desc    Get comprehensive analytics dashboard
// @access  Private (Admin, Department Head)
router.get('/dashboard', authenticateToken, authorize('admin', 'department_head'), [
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
        const dashboardData = await analyticsService.getAnalyticsDashboard(period);

        res.json({
            success: true,
            data: dashboardData
        });
    } catch (error) {
        console.error('Analytics dashboard error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to generate analytics dashboard',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/trends
// @desc    Get category trends
// @access  Public
router.get('/trends', [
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
        const trends = await analyticsService.getCategoryTrends(period);

        res.json({
            success: true,
            data: { trends }
        });
    } catch (error) {
        console.error('Trends error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch trends data',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/performance
// @desc    Get department performance analytics
// @access  Private (Admin, Department Head)
router.get('/performance', authenticateToken, authorize('admin', 'department_head'), [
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
        const performance = await analyticsService.getDepartmentPerformance(period);

        res.json({
            success: true,
            data: { performance }
        });
    } catch (error) {
        console.error('Performance analytics error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch performance data',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/timeseries
// @desc    Get time series data
// @access  Public
router.get('/timeseries', [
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
        const timeSeriesData = await analyticsService.getTimeSeriesData(period);

        res.json({
            success: true,
            data: { timeSeriesData }
        });
    } catch (error) {
        console.error('Time series error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch time series data',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/predictive
// @desc    Get predictive alerts
// @access  Private (Admin only)
router.get('/predictive', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const alerts = await analyticsService.generatePredictiveAlerts();

        res.json({
            success: true,
            data: { alerts }
        });
    } catch (error) {
        console.error('Predictive analytics error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to generate predictive alerts',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/ward/:wardId
// @desc    Get detailed ward analytics
// @access  Public
router.get('/ward/:wardId', [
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

        const wardId = req.params.wardId;
        const period = req.query.period || '30d';

        // Get ward-specific analytics
        const wardAnalytics = await analyticsService.getWardAnalytics(wardId, period);

        res.json({
            success: true,
            data: wardAnalytics
        });
    } catch (error) {
        console.error('Ward analytics error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch ward analytics',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/category/:category
// @desc    Get category-specific analytics
// @access  Public
router.get('/category/:category', [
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

        const category = req.params.category;
        const period = req.query.period || '30d';

        // Validate category
        const validCategories = [
            'Public Works',
            'Sanitation & Waste Management', 
            'Water Supply & Sewerage',
            'Electricity Board',
            'Public Safety & Parks',
            'Health & Environment'
        ];

        if (!validCategories.includes(category)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid category'
            });
        }

        // Get category-specific analytics
        const categoryAnalytics = await analyticsService.getCategoryAnalytics(category, period);

        res.json({
            success: true,
            data: categoryAnalytics
        });
    } catch (error) {
        console.error('Category analytics error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch category analytics',
            error: error.message
        });
    }
});

// @route   POST /api/analytics/export
// @desc    Export analytics data
// @access  Private (Admin only)
router.post('/export', authenticateToken, requireAdmin, [
    query('type').isIn(['heatmap', 'trends', 'performance', 'dashboard']).withMessage('Invalid export type'),
    query('period').optional().isIn(['7d', '30d', '90d']).withMessage('Invalid period'),
    query('format').optional().isIn(['json', 'csv']).withMessage('Invalid format')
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

        const { type, period = '30d', format = 'json' } = req.query;

        let data;
        switch (type) {
            case 'heatmap':
                data = await analyticsService.generateWardHeatmap(period);
                break;
            case 'trends':
                data = await analyticsService.getCategoryTrends(period);
                break;
            case 'performance':
                data = await analyticsService.getDepartmentPerformance(period);
                break;
            case 'dashboard':
                data = await analyticsService.getAnalyticsDashboard(period);
                break;
        }

        if (format === 'csv') {
            // Convert to CSV format
            const csv = convertToCSV(data);
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="${type}_${period}_${new Date().toISOString().split('T')[0]}.csv"`);
            res.send(csv);
        } else {
            res.json({
                success: true,
                data,
                exportedAt: new Date(),
                type,
                period,
                format
            });
        }
    } catch (error) {
        console.error('Export error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to export analytics data',
            error: error.message
        });
    }
});

// Helper function to convert data to CSV
function convertToCSV(data) {
    if (!data || typeof data !== 'object') {
        return '';
    }

    // Simple CSV conversion - in a real implementation, you'd use a proper CSV library
    if (Array.isArray(data)) {
        if (data.length === 0) return '';
        
        const headers = Object.keys(data[0]);
        const csvRows = [headers.join(',')];
        
        for (const row of data) {
            const values = headers.map(header => {
                const value = row[header];
                return typeof value === 'string' ? `"${value.replace(/"/g, '""')}"` : value;
            });
            csvRows.push(values.join(','));
        }
        
        return csvRows.join('\n');
    }
    
    return JSON.stringify(data);
}

module.exports = router;
