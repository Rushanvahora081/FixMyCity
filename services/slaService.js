const Complaint = require('../models/Complaint');
const Notification = require('../models/Notification');
const Escalation = require('../models/Escalation');
const User = require('../models/User');
const Department = require('../models/Department');
const cron = require('node-cron');

class SLAService {
    constructor() {
        this._started = false;
    }

    start() {
        if (this._started) return;
        this.startSLAWatcher();
        this.startEscalationProcessor();
        this._started = true;
    }

    // Start SLA monitoring cron job (runs every 5 minutes)
    startSLAWatcher() {
        cron.schedule('*/5 * * * *', async () => {
            try {
                await this.checkSLAViolations();
            } catch (error) {
                console.error('SLA watcher error:', error);
            }
        });
        console.log('✅ SLA watcher started');
    }

    // Start escalation processor (runs every 10 minutes)
    startEscalationProcessor() {
        cron.schedule('*/10 * * * *', async () => {
            try {
                await this.processEscalations();
            } catch (error) {
                console.error('Escalation processor error:', error);
            }
        });
        console.log('✅ Escalation processor started');
    }

    // Check for SLA violations
    async checkSLAViolations() {
        const now = new Date();
        
        // Find complaints that are overdue
        const overdueComplaints = await Complaint.find({
            status: { $in: ['new', 'assigned', 'in_progress'] },
            'sla.deadline': { $lt: now },
            'sla.isOverdue': false
        }).populate('assignedTo.department assignedTo.staff citizen');

        for (const complaint of overdueComplaints) {
            await this.handleSLAViolation(complaint);
        }

        console.log(`SLA check completed. Found ${overdueComplaints.length} overdue complaints.`);
    }

    // Handle SLA violation
    async handleSLAViolation(complaint) {
        try {
            // Mark as overdue
            complaint.sla.isOverdue = true;
            await complaint.save();

            // Create escalation
            await this.createEscalation(complaint, 'SLA violation - complaint is overdue');

            // Send notifications
            await this.sendSLAViolationNotifications(complaint);

            console.log(`SLA violation handled for complaint ${complaint.complaintId}`);
        } catch (error) {
            console.error(`Error handling SLA violation for complaint ${complaint.complaintId}:`, error);
        }
    }

    // Create escalation
    async createEscalation(complaint, reason) {
        try {
            const escalationLevel = complaint.escalation.level + 1;
            let escalatedTo = null;

            // Determine who to escalate to based on level
            if (escalationLevel === 1) {
                // Escalate to department head
                if (complaint.assignedTo.department && complaint.assignedTo.department.head) {
                    escalatedTo = complaint.assignedTo.department.head;
                }
            } else if (escalationLevel === 2) {
                // Escalate to commissioner/admin
                const admin = await User.findOne({ role: 'commissioner' });
                if (admin) {
                    escalatedTo = admin._id;
                }
            } else if (escalationLevel === 3) {
                // Final escalation - notify all admins
                const admins = await User.find({ role: { $in: ['admin', 'commissioner'] } });
                for (const admin of admins) {
                    await this.createEscalationRecord(complaint, admin._id, escalationLevel, reason);
                }
                return;
            }

            if (escalatedTo) {
                await this.createEscalationRecord(complaint, escalatedTo, escalationLevel, reason);
            }
        } catch (error) {
            console.error('Error creating escalation:', error);
        }
    }

    // Create escalation record
    async createEscalationRecord(complaint, escalatedTo, level, reason) {
        const escalation = new Escalation({
            complaint: complaint._id,
            level: level,
            from: complaint.assignedTo.staff || complaint.assignedTo.department?.head,
            to: escalatedTo,
            reason: reason
        });

        await escalation.save();

        // Update complaint escalation info
        complaint.escalation.level = level;
        complaint.escalation.escalatedAt = new Date();
        complaint.escalation.escalatedTo = escalatedTo;
        complaint.escalation.escalationReason = reason;
        await complaint.save();

        return escalation;
    }

    // Send SLA violation notifications
    async sendSLAViolationNotifications(complaint) {
        const notifications = [];

        // Notify citizen
        notifications.push({
            user: complaint.citizen._id,
            type: 'sla_reminder',
            title: 'Complaint Overdue',
            message: `Your complaint ${complaint.complaintId} has exceeded the SLA deadline and has been escalated.`,
            complaint: complaint._id,
            priority: 'high'
        });

        // Notify assigned staff
        if (complaint.assignedTo.staff) {
            notifications.push({
                user: complaint.assignedTo.staff._id,
                type: 'sla_reminder',
                title: 'SLA Violation',
                message: `Complaint ${complaint.complaintId} has exceeded the SLA deadline.`,
                complaint: complaint._id,
                priority: 'high'
            });
        }

        // Notify department head
        if (complaint.assignedTo.department && complaint.assignedTo.department.head) {
            notifications.push({
                user: complaint.assignedTo.department.head._id,
                type: 'escalation',
                title: 'Complaint Escalated',
                message: `Complaint ${complaint.complaintId} has been escalated due to SLA violation.`,
                complaint: complaint._id,
                priority: 'high'
            });
        }

        // Create notifications
        for (const notificationData of notifications) {
            await Notification.create(notificationData);
        }
    }

    // Process escalations
    async processEscalations() {
        const pendingEscalations = await Escalation.find({
            status: 'pending',
            escalatedAt: { $lt: new Date(Date.now() - 30 * 60 * 1000) } // 30 minutes ago
        }).populate('complaint to');

        for (const escalation of pendingEscalations) {
            await this.processEscalation(escalation);
        }

        console.log(`Escalation processing completed. Processed ${pendingEscalations.length} escalations.`);
    }

    // Process individual escalation
    async processEscalation(escalation) {
        try {
            // Check if escalation has been acknowledged
            const acknowledged = await this.checkEscalationAcknowledged(escalation);
            
            if (!acknowledged) {
                // Send reminder notification
                await Notification.create({
                    user: escalation.to._id,
                    type: 'escalation',
                    title: 'Escalation Reminder',
                    message: `Complaint ${escalation.complaint.complaintId} escalation requires your attention.`,
                    complaint: escalation.complaint._id,
                    priority: 'high'
                });

                console.log(`Escalation reminder sent for complaint ${escalation.complaint.complaintId}`);
            }
        } catch (error) {
            console.error(`Error processing escalation ${escalation._id}:`, error);
        }
    }

    // Check if escalation has been acknowledged
    async checkEscalationAcknowledged(escalation) {
        // Check if the escalated user has taken any action on the complaint
        const complaint = await Complaint.findById(escalation.complaint._id);
        
        if (escalation.level === 1) {
            // Department head acknowledgment
            return complaint.assignedTo.staff && complaint.status !== 'new';
        } else if (escalation.level === 2) {
            // Commissioner acknowledgment
            return complaint.status === 'in_progress' || complaint.status === 'resolved';
        }
        
        return false;
    }

    // Calculate SLA deadline based on priority and department
    calculateSLADeadline(priority, department) {
        const priorityHours = department?.slaHours || {
            high: 24,
            medium: 48,
            low: 72
        };

        const hours = priorityHours[priority] || priorityHours.medium;
        return new Date(Date.now() + (hours * 60 * 60 * 1000));
    }

    // Update SLA for a complaint
    async updateSLA(complaintId, priority, departmentId) {
        try {
            const complaint = await Complaint.findById(complaintId);
            if (!complaint) {
                throw new Error('Complaint not found');
            }

            const department = await Department.findById(departmentId);
            const deadline = this.calculateSLADeadline(priority, department);

            complaint.sla.deadline = deadline;
            complaint.sla.hours = department?.slaHours?.[priority] || 48;
            complaint.sla.isOverdue = false;

            await complaint.save();
            return complaint;
        } catch (error) {
            console.error('Error updating SLA:', error);
            throw error;
        }
    }

    // Get SLA statistics
    async getSLAStatistics(departmentId = null, startDate = null, endDate = null) {
        try {
            const matchFilter = {};
            
            if (departmentId) {
                matchFilter['assignedTo.department'] = departmentId;
            }
            
            if (startDate && endDate) {
                matchFilter.createdAt = { $gte: startDate, $lte: endDate };
            }

            const stats = await Complaint.aggregate([
                { $match: matchFilter },
                {
                    $group: {
                        _id: null,
                        totalComplaints: { $sum: 1 },
                        slaViolations: {
                            $sum: {
                                $cond: ['$sla.isOverdue', 1, 0]
                            }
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
                }
            ]);

            const result = stats[0] || {
                totalComplaints: 0,
                slaViolations: 0,
                avgResolutionTime: 0
            };

            result.slaCompliance = result.totalComplaints > 0 
                ? ((result.totalComplaints - result.slaViolations) / result.totalComplaints) * 100 
                : 0;

            return result;
        } catch (error) {
            console.error('Error getting SLA statistics:', error);
            throw error;
        }
    }

    // Send reminder notifications
    async sendReminderNotifications() {
        const now = new Date();
        const reminderThreshold = new Date(now.getTime() - (24 * 60 * 60 * 1000)); // 24 hours ago

        // Find complaints that need reminders
        const complaintsNeedingReminders = await Complaint.find({
            status: { $in: ['assigned', 'in_progress'] },
            createdAt: { $lt: reminderThreshold },
            'reminders.sentAt': { $not: { $gte: reminderThreshold } }
        }).populate('assignedTo.staff citizen assignedTo.department');

        for (const complaint of complaintsNeedingReminders) {
            await this.sendComplaintReminder(complaint);
        }

        console.log(`Reminder notifications sent for ${complaintsNeedingReminders.length} complaints.`);
    }

    // Send complaint reminder
    async sendComplaintReminder(complaint) {
        try {
            const notifications = [];

            // Remind assigned staff
            if (complaint.assignedTo.staff) {
                notifications.push({
                    user: complaint.assignedTo.staff._id,
                    type: 'sla_reminder',
                    title: 'Complaint Reminder',
                    message: `Complaint ${complaint.complaintId} has been pending for over 24 hours.`,
                    complaint: complaint._id,
                    priority: 'medium'
                });
            }

            // Remind department head
            if (complaint.assignedTo.department && complaint.assignedTo.department.head) {
                notifications.push({
                    user: complaint.assignedTo.department.head._id,
                    type: 'sla_reminder',
                    title: 'Department Reminder',
                    message: `Complaint ${complaint.complaintId} in your department needs attention.`,
                    complaint: complaint._id,
                    priority: 'medium'
                });
            }

            // Create notifications
            for (const notificationData of notifications) {
                await Notification.create(notificationData);
            }

            // Record reminder
            complaint.reminders.push({
                sentAt: new Date(),
                sentTo: complaint.assignedTo.staff || complaint.assignedTo.department?.head,
                type: 'staff'
            });

            await complaint.save();
        } catch (error) {
            console.error(`Error sending reminder for complaint ${complaint.complaintId}:`, error);
        }
    }
}

module.exports = new SLAService();
