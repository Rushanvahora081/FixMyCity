const express = require('express');
const { body, validationResult } = require('express-validator');
const whatsappService = require('../services/whatsappService');
const smsService = require('../services/smsService');
const ivrService = require('../services/ivrService');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// WhatsApp Webhook - Verify
router.get('/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const verified = whatsappService.verifyWebhook(mode, token, challenge);
    
    if (verified) {
        res.status(200).send(challenge);
    } else {
        res.status(403).send('Forbidden');
    }
});

// WhatsApp Webhook - Receive messages
router.post('/whatsapp', async (req, res) => {
    try {
        const result = await whatsappService.processIncomingMessage(req.body);
        res.status(200).json({ success: true, result });
    } catch (error) {
        console.error('WhatsApp webhook error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// SMS Webhook - Twilio
router.post('/sms', async (req, res) => {
    try {
        const result = await smsService.processIncomingSMS(req.body);
        res.status(200).json({ success: true, result });
    } catch (error) {
        console.error('SMS webhook error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// IVR Webhook - Main menu
router.post('/ivr/main-menu', (req, res) => {
    try {
        const twiml = ivrService.handleMainMenu();
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR main menu error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Menu response
router.post('/ivr/menu-response', (req, res) => {
    try {
        const digits = req.body.Digits;
        const callSid = req.body.CallSid;
        const twiml = ivrService.handleMenuResponse(digits, callSid);
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR menu response error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - New complaint
router.post('/ivr/new-complaint', (req, res) => {
    try {
        const twiml = ivrService.handleNewComplaint();
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR new complaint error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Category response
router.post('/ivr/category-response', (req, res) => {
    try {
        const digits = req.body.Digits;
        const callSid = req.body.CallSid;
        const twiml = ivrService.handleCategoryResponse(digits, callSid);
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR category response error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Complaint description
router.post('/ivr/complaint-description', (req, res) => {
    try {
        const speechResult = req.body.SpeechResult;
        const callSid = req.body.CallSid;
        const twiml = ivrService.handleComplaintDescription(speechResult, callSid);
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR complaint description error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Location input
router.post('/ivr/location-input', (req, res) => {
    try {
        const speechResult = req.body.SpeechResult;
        const callSid = req.body.CallSid;
        const twiml = ivrService.handleLocationInput(speechResult, callSid);
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR location input error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Status check
router.post('/ivr/status-check', (req, res) => {
    try {
        const twiml = ivrService.handleStatusCheck();
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR status check error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Status check response
router.post('/ivr/status-check-response', (req, res) => {
    try {
        const digits = req.body.Digits;
        const callSid = req.body.CallSid;
        const twiml = ivrService.handleStatusCheckResponse(digits, callSid);
        res.type('text/xml');
        res.send(twiml);
    } catch (error) {
        console.error('IVR status check response error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Status menu response
router.post('/ivr/status-menu-response', (req, res) => {
    try {
        const digits = req.body.Digits;
        const twiml = new (require('twilio').twiml.VoiceResponse)();
        
        if (digits === '1') {
            twiml.redirect('/api/webhooks/ivr/status-check');
        } else if (digits === '0') {
            twiml.redirect('/api/webhooks/ivr/main-menu');
        } else {
            twiml.say('Invalid option. Returning to main menu.');
            twiml.redirect('/api/webhooks/ivr/main-menu');
        }
        
        res.type('text/xml');
        res.send(twiml.toString());
    } catch (error) {
        console.error('IVR status menu response error:', error);
        res.status(500).send('Error');
    }
});

// IVR Webhook - Call status updates
router.post('/ivr/call-status', (req, res) => {
    try {
        const callSid = req.body.CallSid;
        const callStatus = req.body.CallStatus;
        ivrService.handleCallStatusUpdate(callSid, callStatus);
        res.status(200).send('OK');
    } catch (error) {
        console.error('IVR call status error:', error);
        res.status(500).send('Error');
    }
});

// Create complaint from multi-channel input
router.post('/complaint', [
    body('source').isIn(['whatsapp', 'sms', 'ivr']).withMessage('Invalid source'),
    body('phoneNumber').isMobilePhone().withMessage('Invalid phone number'),
    body('description').trim().isLength({ min: 10 }).withMessage('Description must be at least 10 characters'),
    body('category').optional().isIn([
        'Public Works',
        'Sanitation & Waste Management', 
        'Water Supply & Sewerage',
        'Electricity Board',
        'Public Safety & Parks',
        'Health & Environment'
    ]).withMessage('Invalid category'),
    body('location').optional().isObject().withMessage('Location must be an object')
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

        const { source, phoneNumber, description, category, location, images } = req.body;

        // Find or create user based on phone number
        let user = await User.findOne({ phone: phoneNumber });
        if (!user) {
            // Create a basic user record for multi-channel complaints
            user = new User({
                name: 'Multi-Channel User',
                email: `${phoneNumber}@multichannel.local`,
                phone: phoneNumber,
                role: 'citizen',
                ward: location?.ward || 'Unknown',
                address: location?.address || 'Not provided'
            });
            await user.save();
        }

        // Create complaint
        const complaint = new Complaint({
            citizen: user._id,
            title: `Multi-channel complaint from ${source}`,
            description,
            category: category || 'Public Works', // Default category
            subcategory: 'Multi-channel submission',
            priority: 'medium',
            location: location || {
                address: 'Not provided',
                ward: 'Unknown',
                coordinates: { lat: 0, lng: 0 }
            },
            source,
            images: images || []
        });

        await complaint.save();

        // Send confirmation based on source
        switch (source) {
            case 'whatsapp':
                await whatsappService.sendComplaintConfirmation(phoneNumber, complaint);
                break;
            case 'sms':
                await smsService.sendComplaintConfirmation(phoneNumber, complaint);
                break;
            case 'ivr':
                // IVR confirmation is handled in the call flow
                break;
        }

        res.status(201).json({
            success: true,
            message: 'Complaint created successfully',
            data: { complaint }
        });
    } catch (error) {
        console.error('Multi-channel complaint creation error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create complaint',
            error: error.message
        });
    }
});

// Get multi-channel statistics
router.get('/statistics', authenticateToken, async (req, res) => {
    try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

        // Get complaint statistics by source
        const sourceStats = await Complaint.aggregate([
            {
                $match: {
                    createdAt: { $gte: thirtyDaysAgo }
                }
            },
            {
                $group: {
                    _id: '$source',
                    count: { $sum: 1 },
                    resolved: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['resolved', 'verified']] }, 1, 0]
                        }
                    }
                }
            }
        ]);

        // Get daily statistics
        const dailyStats = await Complaint.aggregate([
            {
                $match: {
                    createdAt: { $gte: thirtyDaysAgo }
                }
            },
            {
                $group: {
                    _id: {
                        date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                        source: '$source'
                    },
                    count: { $sum: 1 }
                }
            },
            {
                $sort: { '_id.date': 1 }
            }
        ]);

        res.json({
            success: true,
            data: {
                sourceStats,
                dailyStats
            }
        });
    } catch (error) {
        console.error('Multi-channel statistics error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch statistics',
            error: error.message
        });
    }
});

// Send bulk notifications via multiple channels
router.post('/bulk-notify', authenticateToken, [
    body('message').trim().isLength({ min: 10 }).withMessage('Message must be at least 10 characters'),
    body('channels').isArray().withMessage('Channels must be an array'),
    body('recipients').isArray().withMessage('Recipients must be an array')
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

        const { message, channels, recipients } = req.body;
        const results = [];

        for (const channel of channels) {
            switch (channel) {
                case 'whatsapp':
                    const whatsappResults = await whatsappService.sendBulkMessages(recipients, message);
                    results.push({ channel: 'whatsapp', results: whatsappResults });
                    break;
                case 'sms':
                    const smsResults = await smsService.sendBulkSMS(recipients, message);
                    results.push({ channel: 'sms', results: smsResults });
                    break;
                default:
                    results.push({ 
                        channel, 
                        error: 'Unsupported channel' 
                    });
            }
        }

        res.json({
            success: true,
            message: 'Bulk notifications sent',
            data: { results }
        });
    } catch (error) {
        console.error('Bulk notification error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send bulk notifications',
            error: error.message
        });
    }
});

module.exports = router;
