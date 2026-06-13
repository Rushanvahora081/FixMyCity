const twilio = require('twilio');

class IVRService {
    constructor() {
        this.accountSid = process.env.TWILIO_ACCOUNT_SID;
        this.authToken = process.env.TWILIO_AUTH_TOKEN;
        this.twilioClient = null;
        // Lazy-init: only create client if credentials are present
        if (this.accountSid && this.authToken) {
            try {
                this.twilioClient = twilio(this.accountSid, this.authToken);
            } catch (err) {
                console.warn('IVR: Twilio client not initialised –', err.message);
            }
        } else {
            console.warn('IVR: TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN not set – IVR features disabled');
        }
    }

    // Handle incoming call
    async handleIncomingCall(callSid, from, to) {
        try {
            const twiml = new twilio.twiml.VoiceResponse();
            
            // Welcome message
            twiml.say({
                voice: 'alice',
                language: 'en-IN'
            }, 'Welcome to Fix My City. Your municipal complaint management system.');
            
            // Main menu
            twiml.say('Please select an option:');
            twiml.say('Press 1 to report a new complaint.');
            twiml.say('Press 2 to check complaint status.');
            twiml.say('Press 3 to speak with a representative.');
            twiml.say('Press 0 to repeat this menu.');
            
            // Gather user input
            const gather = twiml.gather({
                numDigits: 1,
                timeout: 10,
                action: '/api/ivr/menu-response'
            });
            
            // If no input, redirect to main menu
            twiml.redirect('/api/ivr/main-menu');
            
            return twiml.toString();
        } catch (error) {
            console.error('Error handling incoming call:', error);
            return this.createErrorResponse();
        }
    }

    // Handle menu response
    async handleMenuResponse(digits, callSid) {
        try {
            const twiml = new twilio.twiml.VoiceResponse();
            
            switch (digits) {
                case '1':
                    return this.handleNewComplaint(twiml);
                case '2':
                    return this.handleStatusCheck(twiml);
                case '3':
                    return this.handleRepresentative(twiml);
                case '0':
                    return this.handleMainMenu(twiml);
                default:
                    twiml.say('Invalid option. Please try again.');
                    twiml.redirect('/api/ivr/main-menu');
                    return twiml.toString();
            }
        } catch (error) {
            console.error('Error handling menu response:', error);
            return this.createErrorResponse();
        }
    }

    // Handle new complaint
    handleNewComplaint(twiml) {
        twiml.say('You have selected to report a new complaint.');
        twiml.say('Please select the category of your complaint:');
        twiml.say('Press 1 for road and traffic issues.');
        twiml.say('Press 2 for water supply problems.');
        twiml.say('Press 3 for electricity issues.');
        twiml.say('Press 4 for sanitation and waste management.');
        twiml.say('Press 5 for public safety and parks.');
        twiml.say('Press 6 for health and environment issues.');
        twiml.say('Press 0 to return to main menu.');
        
        const gather = twiml.gather({
            numDigits: 1,
            timeout: 15,
            action: '/api/ivr/category-response'
        });
        
        twiml.redirect('/api/ivr/main-menu');
        return twiml.toString();
    }

    // Handle category response
    async handleCategoryResponse(digits, callSid) {
        try {
            const twiml = new twilio.twiml.VoiceResponse();
            const categories = {
                '1': 'Road and Traffic',
                '2': 'Water Supply',
                '3': 'Electricity',
                '4': 'Sanitation and Waste Management',
                '5': 'Public Safety and Parks',
                '6': 'Health and Environment'
            };
            
            if (digits === '0') {
                return this.handleMainMenu(twiml);
            }
            
            const category = categories[digits];
            if (category) {
                twiml.say(`You have selected ${category}.`);
                twiml.say('Please describe your complaint in detail. You have 60 seconds to speak.');
                
                const gather = twiml.gather({
                    input: 'speech',
                    timeout: 60,
                    action: '/api/ivr/complaint-description',
                    speechTimeout: 'auto'
                });
                
                twiml.say('I did not hear anything. Please try again.');
                twiml.redirect('/api/ivr/main-menu');
            } else {
                twiml.say('Invalid category. Please try again.');
                twiml.redirect('/api/ivr/new-complaint');
            }
            
            return twiml.toString();
        } catch (error) {
            console.error('Error handling category response:', error);
            return this.createErrorResponse();
        }
    }

    // Handle complaint description
    async handleComplaintDescription(speechResult, callSid) {
        try {
            const twiml = new twilio.twiml.VoiceResponse();
            
            if (speechResult) {
                twiml.say('Thank you for your complaint description.');
                twiml.say('Please provide your location or address. You have 30 seconds to speak.');
                
                const gather = twiml.gather({
                    input: 'speech',
                    timeout: 30,
                    action: '/api/ivr/location-input',
                    speechTimeout: 'auto'
                });
                
                twiml.say('I did not hear your location. Please try again.');
                twiml.redirect('/api/ivr/main-menu');
            } else {
                twiml.say('I did not understand your complaint. Please try again.');
                twiml.redirect('/api/ivr/new-complaint');
            }
            
            return twiml.toString();
        } catch (error) {
            console.error('Error handling complaint description:', error);
            return this.createErrorResponse();
        }
    }

    // Handle location input
    async handleLocationInput(speechResult, callSid) {
        try {
            const twiml = new twilio.twiml.VoiceResponse();
            
            if (speechResult) {
                // In a real implementation, you would:
                // 1. Process the speech to text
                // 2. Create a complaint record
                // 3. Generate a complaint ID
                
                const complaintId = 'FMC' + Math.random().toString(36).substr(2, 6).toUpperCase();
                
                twiml.say('Thank you for providing your location.');
                twiml.say(`Your complaint has been registered successfully.`);
                twiml.say(`Your complaint ID is ${complaintId.split('').join(' ')}.`);
                twiml.say('Please note this number for future reference.');
                twiml.say('You will receive updates via SMS on your registered phone number.');
                twiml.say('Thank you for using Fix My City. Goodbye.');
                
                // Send SMS confirmation
                await this.sendSMSConfirmation(callSid, complaintId);
            } else {
                twiml.say('I did not understand your location. Please try again.');
                twiml.redirect('/api/ivr/main-menu');
            }
            
            return twiml.toString();
        } catch (error) {
            console.error('Error handling location input:', error);
            return this.createErrorResponse();
        }
    }

    // Handle status check
    handleStatusCheck(twiml) {
        twiml.say('You have selected to check complaint status.');
        twiml.say('Please enter your complaint ID using the keypad.');
        twiml.say('Enter the complaint ID and press the hash key when done.');
        
        const gather = twiml.gather({
            numDigits: 10,
            timeout: 30,
            action: '/api/ivr/status-check',
            finishOnKey: '#'
        });
        
        twiml.say('I did not receive your complaint ID. Please try again.');
        twiml.redirect('/api/ivr/main-menu');
        return twiml.toString();
    }

    // Handle status check response
    async handleStatusCheckResponse(digits, callSid) {
        try {
            const twiml = new twilio.twiml.VoiceResponse();
            
            if (digits) {
                // In a real implementation, you would fetch from database
                const complaintId = digits;
                
                twiml.say(`Checking status for complaint ID ${complaintId.split('').join(' ')}.`);
                twiml.say('Please wait while I retrieve the information.');
                
                // Simulate database lookup
                twiml.say('Complaint status: In Progress.');
                twiml.say('Department: Public Works.');
                twiml.say('Assigned to: John Doe.');
                twiml.say('Last updated: Today.');
                twiml.say('Your complaint is being processed and you will be notified when resolved.');
            } else {
                twiml.say('Invalid complaint ID. Please try again.');
                twiml.redirect('/api/ivr/status-check');
            }
            
            twiml.say('Press 1 to check another complaint, or press 0 to return to main menu.');
            
            const gather = twiml.gather({
                numDigits: 1,
                timeout: 10,
                action: '/api/ivr/status-menu-response'
            });
            
            twiml.redirect('/api/ivr/main-menu');
            return twiml.toString();
        } catch (error) {
            console.error('Error handling status check:', error);
            return this.createErrorResponse();
        }
    }

    // Handle representative
    handleRepresentative(twiml) {
        twiml.say('You have selected to speak with a representative.');
        twiml.say('Please hold while I transfer your call.');
        twiml.say('Our representatives are available Monday to Friday, 9 AM to 5 PM.');
        
        // In a real implementation, you would transfer to a queue or specific number
        twiml.say('All representatives are currently busy. Please try again later or use our online services.');
        twiml.say('Thank you for calling Fix My City. Goodbye.');
        
        return twiml.toString();
    }

    // Handle main menu
    handleMainMenu(twiml) {
        twiml.say('Please select an option:');
        twiml.say('Press 1 to report a new complaint.');
        twiml.say('Press 2 to check complaint status.');
        twiml.say('Press 3 to speak with a representative.');
        twiml.say('Press 0 to repeat this menu.');
        
        const gather = twiml.gather({
            numDigits: 1,
            timeout: 10,
            action: '/api/ivr/menu-response'
        });
        
        twiml.say('Thank you for calling Fix My City. Goodbye.');
        return twiml.toString();
    }

    // Send SMS confirmation
    async sendSMSConfirmation(callSid, complaintId) {
        if (!this.twilioClient) {
            console.warn('IVR: Cannot send SMS confirmation – Twilio client not initialised');
            return;
        }
        try {
            // Get caller's phone number from call details
            const call = await this.twilioClient.calls(callSid).fetch();
            const callerNumber = call.from;
            
            // Send SMS confirmation
            const smsService = require('./smsService');
            await smsService.sendComplaintConfirmation(callerNumber, {
                complaintId,
                category: 'IVR Complaint',
                status: 'new'
            });
        } catch (error) {
            console.error('Error sending SMS confirmation:', error);
        }
    }

    // Create error response
    createErrorResponse() {
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.say('We are experiencing technical difficulties. Please try again later.');
        twiml.say('Thank you for calling Fix My City. Goodbye.');
        return twiml.toString();
    }

    // Handle call status updates
    async handleCallStatusUpdate(callSid, callStatus) {
        if (!this.twilioClient) return;
        try {
            console.log(`Call ${callSid} status: ${callStatus}`);
            
            // Log call completion
            if (callStatus === 'completed') {
                const call = await this.twilioClient.calls(callSid).fetch();
                console.log(`Call completed - Duration: ${call.duration} seconds`);
            }
        } catch (error) {
            console.error('Error handling call status update:', error);
        }
    }

    // Get call statistics
    async getCallStatistics(startDate, endDate) {
        if (!this.twilioClient) {
            return { totalCalls: 0, completedCalls: 0, failedCalls: 0, averageDuration: 0 };
        }
        try {
            const calls = await this.twilioClient.calls.list({
                startTimeAfter: startDate,
                startTimeBefore: endDate
            });
            
            const stats = {
                totalCalls: calls.length,
                completedCalls: calls.filter(call => call.status === 'completed').length,
                failedCalls: calls.filter(call => call.status === 'failed').length,
                averageDuration: 0
            };
            
            if (stats.completedCalls > 0) {
                const totalDuration = calls
                    .filter(call => call.status === 'completed')
                    .reduce((sum, call) => sum + parseInt(call.duration), 0);
                stats.averageDuration = totalDuration / stats.completedCalls;
            }
            
            return stats;
        } catch (error) {
            console.error('Error getting call statistics:', error);
            throw error;
        }
    }
}

module.exports = new IVRService();
