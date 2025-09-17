const axios = require('axios');

class SMSService {
    constructor() {
        this.apiUrl = process.env.SMS_API_URL || 'https://api.twilio.com/2010-04-01/Accounts';
        this.accountSid = process.env.TWILIO_ACCOUNT_SID;
        this.authToken = process.env.TWILIO_AUTH_TOKEN;
        this.fromNumber = process.env.TWILIO_FROM_NUMBER;
    }

    // Send SMS message
    async sendSMS(to, message) {
        try {
            const response = await axios.post(
                `${this.apiUrl}/${this.accountSid}/Messages.json`,
                {
                    From: this.fromNumber,
                    To: to,
                    Body: message
                },
                {
                    auth: {
                        username: this.accountSid,
                        password: this.authToken
                    }
                }
            );

            return {
                success: true,
                messageId: response.data.sid,
                status: response.data.status
            };
        } catch (error) {
            console.error('SMS send error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    // Send complaint confirmation SMS
    async sendComplaintConfirmation(phoneNumber, complaint) {
        const message = 
            `FixMyCity: Complaint registered successfully!\n\n` +
            `ID: ${complaint.complaintId}\n` +
            `Category: ${complaint.category}\n` +
            `Status: ${complaint.status}\n\n` +
            `Track status: Reply STATUS ${complaint.complaintId}\n` +
            `New complaint: Reply NEW`;

        return await this.sendSMS(phoneNumber, message);
    }

    // Send status update SMS
    async sendStatusUpdate(phoneNumber, complaint) {
        const message = 
            `FixMyCity Update:\n\n` +
            `Complaint: ${complaint.complaintId}\n` +
            `Status: ${complaint.status.toUpperCase()}\n` +
            `Department: ${complaint.assignedTo.department?.name || 'Not assigned'}\n\n` +
            `Updated: ${new Date(complaint.updatedAt).toLocaleDateString()}\n\n` +
            `Reply STATUS ${complaint.complaintId} for details`;

        return await this.sendSMS(phoneNumber, message);
    }

    // Send feedback request SMS
    async sendFeedbackRequest(phoneNumber, complaint) {
        const message = 
            `FixMyCity: Your complaint ${complaint.complaintId} has been resolved!\n\n` +
            `Please rate your experience:\n` +
            `Reply RATE 5 (Excellent)\n` +
            `Reply RATE 4 (Good)\n` +
            `Reply RATE 3 (Average)\n` +
            `Reply RATE 2 (Poor)\n` +
            `Reply RATE 1 (Very Poor)`;

        return await this.sendSMS(phoneNumber, message);
    }

    // Send SLA reminder SMS
    async sendSLAReminder(phoneNumber, complaint, hoursRemaining) {
        const message = 
            `FixMyCity Reminder:\n\n` +
            `Complaint ${complaint.complaintId} has ${hoursRemaining} hours remaining before SLA deadline.\n\n` +
            `Please take necessary action.\n\n` +
            `Reply STATUS ${complaint.complaintId} for details`;

        return await this.sendSMS(phoneNumber, message);
    }

    // Send escalation notification SMS
    async sendEscalationNotification(phoneNumber, complaint, escalationLevel) {
        const message = 
            `FixMyCity Escalation:\n\n` +
            `Complaint ${complaint.complaintId} has been escalated to level ${escalationLevel}.\n\n` +
            `Immediate attention required.\n\n` +
            `Reply STATUS ${complaint.complaintId} for details`;

        return await this.sendSMS(phoneNumber, message);
    }

    // Process incoming SMS
    async processIncomingSMS(messageData) {
        try {
            const from = messageData.From;
            const body = messageData.Body.trim();
            const messageId = messageData.MessageSid;

            // Handle different SMS commands
            if (body.toUpperCase().startsWith('STATUS ')) {
                return await this.handleStatusRequest(from, body);
            } else if (body.toUpperCase().startsWith('NEW')) {
                return await this.handleNewComplaintRequest(from);
            } else if (body.toUpperCase().startsWith('RATE ')) {
                return await this.handleRatingSubmission(from, body);
            } else if (body.toUpperCase().startsWith('HELP')) {
                return await this.sendHelpSMS(from);
            } else {
                return await this.sendHelpSMS(from);
            }
        } catch (error) {
            console.error('Error processing SMS:', error);
            return { success: false, error: error.message };
        }
    }

    // Handle status request
    async handleStatusRequest(phoneNumber, messageBody) {
        try {
            const complaintId = messageBody.replace(/STATUS\s+/i, '').trim();
            
            // In a real implementation, you would fetch from database
            const statusMessage = 
                `FixMyCity Status:\n\n` +
                `Complaint: ${complaintId}\n` +
                `Status: In Progress\n` +
                `Department: Public Works\n` +
                `Assigned: John Doe\n` +
                `Last Update: ${new Date().toLocaleDateString()}\n\n` +
                `Your complaint is being processed.`;

            return await this.sendSMS(phoneNumber, statusMessage);
        } catch (error) {
            return await this.sendSMS(phoneNumber, 
                'Sorry, could not find complaint. Please check ID and try again.'
            );
        }
    }

    // Handle new complaint request
    async handleNewComplaintRequest(phoneNumber) {
        const message = 
            `FixMyCity: New Complaint\n\n` +
            `To report an issue, please send:\n\n` +
            `COMPLAINT [Description] [Location] [Category]\n\n` +
            `Categories:\n` +
            `- ROAD (potholes, traffic)\n` +
            `- WATER (supply, leaks)\n` +
            `- ELECTRICITY (outages, wires)\n` +
            `- SANITATION (garbage, drainage)\n` +
            `- SAFETY (parks, lighting)\n` +
            `- HEALTH (pollution, environment)\n\n` +
            `Example: COMPLAINT Pothole on Main Street near Hospital ROAD`;

        return await this.sendSMS(phoneNumber, message);
    }

    // Handle rating submission
    async handleRatingSubmission(phoneNumber, messageBody) {
        try {
            const rating = parseInt(messageBody.replace(/RATE\s+/i, '').trim());
            
            if (rating >= 1 && rating <= 5) {
                const ratingText = ['Very Poor', 'Poor', 'Average', 'Good', 'Excellent'][rating - 1];
                
                return await this.sendSMS(phoneNumber, 
                    `Thank you for your feedback!\n\n` +
                    `Rating: ${rating}/5 (${ratingText})\n\n` +
                    `Your feedback helps us improve our services.`
                );
            } else {
                return await this.sendSMS(phoneNumber, 
                    'Invalid rating. Please send RATE followed by a number 1-5.'
                );
            }
        } catch (error) {
            return await this.sendSMS(phoneNumber, 
                'Invalid rating format. Please send RATE followed by a number 1-5.'
            );
        }
    }

    // Send help SMS
    async sendHelpSMS(phoneNumber) {
        const message = 
            `FixMyCity Help:\n\n` +
            `Available Commands:\n` +
            `• STATUS [ID] - Check complaint status\n` +
            `• NEW - Report new complaint\n` +
            `• RATE [1-5] - Rate resolved complaint\n` +
            `• HELP - Show this help\n\n` +
            `For detailed complaint submission, visit our website or use the mobile app.`;

        return await this.sendSMS(phoneNumber, message);
    }

    // Send bulk SMS
    async sendBulkSMS(recipients, message) {
        const results = [];
        
        for (const recipient of recipients) {
            try {
                const result = await this.sendSMS(recipient, message);
                results.push({ recipient, ...result });
                
                // Add delay to avoid rate limiting
                await new Promise(resolve => setTimeout(resolve, 500));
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

    // Send emergency alert SMS
    async sendEmergencyAlert(recipients, alertMessage) {
        const message = 
            `🚨 EMERGENCY ALERT 🚨\n\n` +
            `${alertMessage}\n\n` +
            `FixMyCity - Municipal Services\n` +
            `Stay safe and follow official instructions.`;

        return await this.sendBulkSMS(recipients, message);
    }

    // Send maintenance notification SMS
    async sendMaintenanceNotification(recipients, maintenanceInfo) {
        const message = 
            `🔧 Maintenance Notice\n\n` +
            `Service: ${maintenanceInfo.service}\n` +
            `Date: ${maintenanceInfo.date}\n` +
            `Time: ${maintenanceInfo.time}\n` +
            `Affected Area: ${maintenanceInfo.area}\n\n` +
            `We apologize for any inconvenience.\n\n` +
            `FixMyCity - Municipal Services`;

        return await this.sendBulkSMS(recipients, message);
    }

    // Send weather alert SMS
    async sendWeatherAlert(recipients, weatherInfo) {
        const message = 
            `🌦️ Weather Alert\n\n` +
            `Condition: ${weatherInfo.condition}\n` +
            `Severity: ${weatherInfo.severity}\n` +
            `Duration: ${weatherInfo.duration}\n\n` +
            `Safety Tips:\n${weatherInfo.safetyTips}\n\n` +
            `FixMyCity - Municipal Services`;

        return await this.sendBulkSMS(recipients, message);
    }

    // Validate phone number
    validatePhoneNumber(phoneNumber) {
        // Basic phone number validation
        const phoneRegex = /^\+?[1-9]\d{1,14}$/;
        return phoneRegex.test(phoneNumber.replace(/\s/g, ''));
    }

    // Format phone number
    formatPhoneNumber(phoneNumber) {
        // Remove all non-digit characters
        const cleaned = phoneNumber.replace(/\D/g, '');
        
        // Add country code if not present (assuming India +91)
        if (cleaned.length === 10) {
            return `+91${cleaned}`;
        } else if (cleaned.length === 12 && cleaned.startsWith('91')) {
            return `+${cleaned}`;
        }
        
        return phoneNumber;
    }
}

module.exports = new SMSService();
