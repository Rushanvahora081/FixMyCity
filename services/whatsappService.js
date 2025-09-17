const axios = require('axios');

class WhatsAppService {
    constructor() {
        this.apiUrl = process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v17.0';
        this.accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
        this.phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
        this.webhookVerifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    }

    // Send WhatsApp message
    async sendMessage(to, message, type = 'text') {
        try {
            const payload = {
                messaging_product: 'whatsapp',
                to: to,
                type: type,
                [type]: this.getMessageContent(message, type)
            };

            const response = await axios.post(
                `${this.apiUrl}/${this.phoneNumberId}/messages`,
                payload,
                {
                    headers: {
                        'Authorization': `Bearer ${this.accessToken}`,
                        'Content-Type': 'application/json'
                    }
                }
            );

            return {
                success: true,
                messageId: response.data.messages[0].id
            };
        } catch (error) {
            console.error('WhatsApp send message error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    // Get message content based on type
    getMessageContent(message, type) {
        switch (type) {
            case 'text':
                return { body: message };
            case 'template':
                return {
                    name: message.templateName,
                    language: { code: message.language || 'en' },
                    components: message.components || []
                };
            case 'interactive':
                return {
                    type: 'button',
                    header: { type: 'text', text: message.header },
                    body: { text: message.body },
                    footer: { text: message.footer },
                    action: {
                        buttons: message.buttons.map((btn, index) => ({
                            type: 'reply',
                            reply: {
                                id: btn.id,
                                title: btn.title
                            }
                        }))
                    }
                };
            default:
                return { body: message };
        }
    }

    // Send complaint confirmation
    async sendComplaintConfirmation(phoneNumber, complaint) {
        const message = {
            header: 'Complaint Received',
            body: `Your complaint has been registered successfully!\n\nComplaint ID: ${complaint.complaintId}\nCategory: ${complaint.category}\nStatus: ${complaint.status}\n\nYou can track your complaint status by replying with "STATUS ${complaint.complaintId}"`,
            footer: 'FixMyCity - Municipal Services',
            buttons: [
                { id: 'track_status', title: 'Track Status' },
                { id: 'new_complaint', title: 'New Complaint' }
            ]
        };

        return await this.sendMessage(phoneNumber, message, 'interactive');
    }

    // Send status update
    async sendStatusUpdate(phoneNumber, complaint) {
        const message = `📋 *Complaint Status Update*\n\n` +
            `Complaint ID: ${complaint.complaintId}\n` +
            `Title: ${complaint.title}\n` +
            `Status: ${complaint.status.toUpperCase()}\n` +
            `Department: ${complaint.assignedTo.department?.name || 'Not assigned'}\n\n` +
            `Last Updated: ${new Date(complaint.updatedAt).toLocaleString()}\n\n` +
            `Reply with "STATUS ${complaint.complaintId}" for more details.`;

        return await this.sendMessage(phoneNumber, message);
    }

    // Send feedback request
    async sendFeedbackRequest(phoneNumber, complaint) {
        const message = {
            header: 'Feedback Request',
            body: `Your complaint ${complaint.complaintId} has been resolved!\n\nPlease rate your experience and provide feedback.`,
            footer: 'FixMyCity - Municipal Services',
            buttons: [
                { id: 'feedback_excellent', title: 'Excellent ⭐⭐⭐⭐⭐' },
                { id: 'feedback_good', title: 'Good ⭐⭐⭐⭐' },
                { id: 'feedback_average', title: 'Average ⭐⭐⭐' },
                { id: 'feedback_poor', title: 'Poor ⭐⭐' },
                { id: 'feedback_very_poor', title: 'Very Poor ⭐' }
            ]
        };

        return await this.sendMessage(phoneNumber, message, 'interactive');
    }

    // Process incoming WhatsApp message
    async processIncomingMessage(messageData) {
        try {
            const message = messageData.entry[0].changes[0].value.messages[0];
            const contact = messageData.entry[0].changes[0].value.contacts[0];
            
            const phoneNumber = message.from;
            const messageText = message.text?.body || '';
            const messageType = message.type;

            // Handle different message types
            switch (messageType) {
                case 'text':
                    return await this.handleTextMessage(phoneNumber, messageText, contact);
                case 'image':
                    return await this.handleImageMessage(phoneNumber, message, contact);
                case 'button':
                    return await this.handleButtonMessage(phoneNumber, message, contact);
                default:
                    return await this.sendMessage(phoneNumber, 'Sorry, I can only process text and image messages.');
            }
        } catch (error) {
            console.error('Error processing WhatsApp message:', error);
            return { success: false, error: error.message };
        }
    }

    // Handle text messages
    async handleTextMessage(phoneNumber, messageText, contact) {
        const text = messageText.toLowerCase().trim();

        // Check for status request
        if (text.startsWith('status ')) {
            const complaintId = text.replace('status ', '').trim();
            return await this.handleStatusRequest(phoneNumber, complaintId);
        }

        // Check for new complaint
        if (text.includes('new complaint') || text.includes('report')) {
            return await this.handleNewComplaintRequest(phoneNumber, contact);
        }

        // Check for help
        if (text.includes('help') || text.includes('menu')) {
            return await this.sendHelpMessage(phoneNumber);
        }

        // Default response
        return await this.sendMessage(phoneNumber, 
            'Welcome to FixMyCity! 🏛️\n\n' +
            'I can help you with:\n' +
            '• Report new complaints\n' +
            '• Check complaint status\n' +
            '• Get help\n\n' +
            'Type "HELP" for more options or "NEW COMPLAINT" to report an issue.'
        );
    }

    // Handle image messages
    async handleImageMessage(phoneNumber, message, contact) {
        // In a real implementation, you would:
        // 1. Download the image from WhatsApp
        // 2. Process it for complaint submission
        // 3. Ask for additional details
        
        return await this.sendMessage(phoneNumber, 
            '📸 Image received! To submit a complaint with this image, please provide:\n\n' +
            '1. Issue description\n' +
            '2. Location/address\n' +
            '3. Category (Road, Water, Electricity, etc.)\n\n' +
            'Type "NEW COMPLAINT" to start the process.'
        );
    }

    // Handle button messages
    async handleButtonMessage(phoneNumber, message, contact) {
        const buttonId = message.button?.payload;
        
        switch (buttonId) {
            case 'track_status':
                return await this.sendMessage(phoneNumber, 
                    'To check your complaint status, please send:\n\n' +
                    'STATUS [Complaint ID]\n\n' +
                    'Example: STATUS FMC000123'
                );
            case 'new_complaint':
                return await this.handleNewComplaintRequest(phoneNumber, contact);
            case 'feedback_excellent':
            case 'feedback_good':
            case 'feedback_average':
            case 'feedback_poor':
            case 'feedback_very_poor':
                return await this.handleFeedbackSubmission(phoneNumber, buttonId);
            default:
                return await this.sendMessage(phoneNumber, 'Please select a valid option.');
        }
    }

    // Handle status request
    async handleStatusRequest(phoneNumber, complaintId) {
        try {
            // In a real implementation, you would fetch from database
            // For now, we'll return a mock response
            return await this.sendMessage(phoneNumber, 
                `📋 *Complaint Status*\n\n` +
                `Complaint ID: ${complaintId}\n` +
                `Status: In Progress\n` +
                `Department: Public Works\n` +
                `Assigned: John Doe\n` +
                `Last Updated: ${new Date().toLocaleString()}\n\n` +
                `Your complaint is being processed. We'll notify you when it's resolved.`
            );
        } catch (error) {
            return await this.sendMessage(phoneNumber, 
                'Sorry, I couldn\'t find a complaint with that ID. Please check and try again.'
            );
        }
    }

    // Handle new complaint request
    async handleNewComplaintRequest(phoneNumber, contact) {
        const message = {
            header: 'New Complaint',
            body: 'Let\'s report your issue! Please provide the following information:\n\n1. Issue description\n2. Location/address\n3. Category\n\nOr send a photo with location details.',
            footer: 'FixMyCity - Municipal Services',
            buttons: [
                { id: 'road_issue', title: 'Road Issue' },
                { id: 'water_issue', title: 'Water Issue' },
                { id: 'electricity_issue', title: 'Electricity Issue' },
                { id: 'other_issue', title: 'Other Issue' }
            ]
        };

        return await this.sendMessage(phoneNumber, message, 'interactive');
    }

    // Send help message
    async sendHelpMessage(phoneNumber) {
        const message = 
            '🏛️ *FixMyCity Help*\n\n' +
            '*Available Commands:*\n' +
            '• NEW COMPLAINT - Report a new issue\n' +
            '• STATUS [ID] - Check complaint status\n' +
            '• HELP - Show this help message\n\n' +
            '*Categories:*\n' +
            '• Road Issues (potholes, traffic signals)\n' +
            '• Water Supply (leaks, quality)\n' +
            '• Electricity (outages, faulty wires)\n' +
            '• Sanitation (garbage, drainage)\n' +
            '• Public Safety (parks, lighting)\n' +
            '• Health & Environment\n\n' +
            'You can also send photos with your complaint for better understanding.';

        return await this.sendMessage(phoneNumber, message);
    }

    // Handle feedback submission
    async handleFeedbackSubmission(phoneNumber, feedbackType) {
        const ratingMap = {
            'feedback_excellent': 5,
            'feedback_good': 4,
            'feedback_average': 3,
            'feedback_poor': 2,
            'feedback_very_poor': 1
        };

        const rating = ratingMap[feedbackType];
        
        return await this.sendMessage(phoneNumber, 
            `Thank you for your feedback! ⭐\n\n` +
            `Rating: ${rating}/5\n\n` +
            `Your feedback helps us improve our services. Is there anything else we can help you with?`
        );
    }

    // Verify webhook
    verifyWebhook(mode, token, challenge) {
        if (mode === 'subscribe' && token === this.webhookVerifyToken) {
            return challenge;
        }
        return null;
    }

    // Send template message
    async sendTemplateMessage(to, templateName, language = 'en', components = []) {
        const message = {
            templateName,
            language,
            components
        };

        return await this.sendMessage(to, message, 'template');
    }

    // Send bulk messages
    async sendBulkMessages(recipients, message) {
        const results = [];
        
        for (const recipient of recipients) {
            try {
                const result = await this.sendMessage(recipient, message);
                results.push({ recipient, ...result });
                
                // Add delay to avoid rate limiting
                await new Promise(resolve => setTimeout(resolve, 1000));
            } catch (error) {
                results.push({ 
                    recipient, 
                    success: false, 
                    error: error.message 
                });
            }
        }
        
        return results;
    }
}

module.exports = new WhatsAppService();
