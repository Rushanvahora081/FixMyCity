const nodemailer = require('nodemailer');
const Notification = require('../models/Notification');
const User = require('../models/User');
const Complaint = require('../models/Complaint');

class NotificationService {
    constructor() {
        this.setupEmailnpTransporter();
    }

    // Setup email transporter
    setupEmailTransporter() {
        this.transporter = nodemailer.createTransport({
            host: process.env.EMAIL_HOST,
            port: process.env.EMAIL_PORT,
            secure: false,
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS,
            },
        });
    }

    // Send notification
    async sendNotification(notificationData) {
        try {
            // Create notification in database
            const notification = new Notification(notificationData);
            await notification.save();

            // Send email if user has email notifications enabled
            const user = await User.findById(notificationData.user);
            if (user && user.email) {
                await this.sendEmailNotification(user, notification);
            }

            // Send push notification (if implemented)
            await this.sendPushNotification(user, notification);

            return notification;
        } catch (error) {
            console.error('Error sending notification:', error);
            throw error;
        }
    }

    // Send email notification
    async sendEmailNotification(user, notification) {
        try {
            const complaint = await Complaint.findById(notification.complaint)
                .populate('assignedTo.department');

            const mailOptions = {
                from: process.env.EMAIL_USER,
                to: user.email,
                subject: `FixMyCity: ${notification.title}`,
                html: this.generateEmailTemplate(notification, complaint, user),
            };

            await this.transporter.sendMail(mailOptions);
            console.log(`Email notification sent to ${user.email}`);
        } catch (error) {
            console.error('Error sending email notification:', error);
        }
    }

    // Generate email template
    generateEmailTemplate(notification, complaint, user) {
        const baseUrl = process.env.NODE_ENV === 'production' 
            ? 'https://yourdomain.com' 
            : 'http://localhost:3000';

        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>FixMyCity Notification</title>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                    .header { background: #3b82f6; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                    .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
                    .complaint-info { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #3b82f6; }
                    .button { display: inline-block; background: #3b82f6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 20px 0; }
                    .footer { text-align: center; margin-top: 30px; color: #6b7280; font-size: 14px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>🏛️ FixMyCity</h1>
                        <p>Municipal Complaint Management System</p>
                    </div>
                    <div class="content">
                        <h2>${notification.title}</h2>
                        <p>Hello ${user.name},</p>
                        <p>${notification.message}</p>
                        
                        ${complaint ? `
                            <div class="complaint-info">
                                <h3>Complaint Details</h3>
                                <p><strong>Complaint ID:</strong> ${complaint.complaintId}</p>
                                <p><strong>Title:</strong> ${complaint.title}</p>
                                <p><strong>Category:</strong> ${complaint.category}</p>
                                <p><strong>Status:</strong> ${complaint.status}</p>
                                <p><strong>Priority:</strong> ${complaint.priority}</p>
                                ${complaint.assignedTo.department ? `<p><strong>Department:</strong> ${complaint.assignedTo.department.name}</p>` : ''}
                            </div>
                        ` : ''}
                        
                        <a href="${baseUrl}/complaints/${complaint?._id || ''}" class="button">View Complaint</a>
                        
                        <p>Thank you for using FixMyCity!</p>
                    </div>
                    <div class="footer">
                        <p>This is an automated notification from FixMyCity.</p>
                        <p>If you have any questions, please contact our support team.</p>
                    </div>
                </div>
            </body>
            </html>
        `;
    }

    // Send push notification (placeholder for future implementation)
    async sendPushNotification(user, notification) {
        // This would integrate with services like Firebase Cloud Messaging
        // For now, we'll just log it
        console.log(`Push notification would be sent to user ${user._id}: ${notification.title}`);
    }

    // Send bulk notifications
    async sendBulkNotifications(notifications) {
        const results = [];
        
        for (const notificationData of notifications) {
            try {
                const notification = await this.sendNotification(notificationData);
                results.push({ success: true, notification });
            } catch (error) {
                results.push({ success: false, error: error.message });
            }
        }
        
        return results;
    }

    // Get user notifications
    async getUserNotifications(userId, page = 1, limit = 20) {
        const skip = (page - 1) * limit;
        
        const notifications = await Notification.find({ user: userId })
            .populate('complaint', 'complaintId title status')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        const total = await Notification.countDocuments({ user: userId });
        const unreadCount = await Notification.countDocuments({ 
            user: userId, 
            isRead: false 
        });

        return {
            notifications,
            pagination: {
                current: page,
                pages: Math.ceil(total / limit),
                total,
                limit
            },
            unreadCount
        };
    }

    // Mark notification as read
    async markAsRead(notificationId, userId) {
        const notification = await Notification.findOne({
            _id: notificationId,
            user: userId
        });

        if (notification) {
            notification.isRead = true;
            notification.readAt = new Date();
            await notification.save();
        }

        return notification;
    }

    // Mark all notifications as read
    async markAllAsRead(userId) {
        await Notification.updateMany(
            { user: userId, isRead: false },
            { 
                isRead: true, 
                readAt: new Date() 
            }
        );
    }

    // Send complaint status update notification
    async sendComplaintStatusUpdate(complaint, oldStatus, newStatus) {
        const notifications = [];

        // Notify citizen
        notifications.push({
            user: complaint.citizen,
            type: 'complaint_updated',
            title: 'Complaint Status Updated',
            message: `Your complaint ${complaint.complaintId} status has been updated from ${oldStatus} to ${newStatus}.`,
            complaint: complaint._id,
            priority: 'medium'
        });

        // Notify assigned staff if status changed to resolved
        if (newStatus === 'resolved' && complaint.assignedTo.staff) {
            notifications.push({
                user: complaint.assignedTo.staff,
                type: 'complaint_resolved',
                title: 'Complaint Resolved',
                message: `Complaint ${complaint.complaintId} has been marked as resolved.`,
                complaint: complaint._id,
                priority: 'medium'
            });
        }

        // Send notifications
        await this.sendBulkNotifications(notifications);
    }

    // Send feedback request notification
    async sendFeedbackRequest(complaint) {
        const notification = await this.sendNotification({
            user: complaint.citizen,
            type: 'feedback_request',
            title: 'Feedback Request',
            message: `Your complaint ${complaint.complaintId} has been resolved. Please provide your feedback.`,
            complaint: complaint._id,
            priority: 'medium'
        });

        return notification;
    }

    // Send escalation notification
    async sendEscalationNotification(complaint, escalationLevel) {
        const notifications = [];

        // Notify citizen
        notifications.push({
            user: complaint.citizen,
            type: 'escalation',
            title: 'Complaint Escalated',
            message: `Your complaint ${complaint.complaintId} has been escalated to level ${escalationLevel} for faster resolution.`,
            complaint: complaint._id,
            priority: 'high'
        });

        // Notify department head
        if (complaint.assignedTo.department && complaint.assignedTo.department.head) {
            notifications.push({
                user: complaint.assignedTo.department.head,
                type: 'escalation',
                title: 'Complaint Escalated',
                message: `Complaint ${complaint.complaintId} has been escalated and requires your attention.`,
                complaint: complaint._id,
                priority: 'high'
            });
        }

        await this.sendBulkNotifications(notifications);
    }

    // Send SLA reminder
    async sendSLAReminder(complaint, hoursRemaining) {
        const notifications = [];

        // Notify assigned staff
        if (complaint.assignedTo.staff) {
            notifications.push({
                user: complaint.assignedTo.staff,
                type: 'sla_reminder',
                title: 'SLA Reminder',
                message: `Complaint ${complaint.complaintId} has ${hoursRemaining} hours remaining before SLA deadline.`,
                complaint: complaint._id,
                priority: 'medium'
            });
        }

        // Notify department head if less than 4 hours remaining
        if (hoursRemaining <= 4 && complaint.assignedTo.department && complaint.assignedTo.department.head) {
            notifications.push({
                user: complaint.assignedTo.department.head,
                type: 'sla_reminder',
                title: 'Urgent SLA Reminder',
                message: `Complaint ${complaint.complaintId} has only ${hoursRemaining} hours remaining before SLA deadline.`,
                complaint: complaint._id,
                priority: 'high'
            });
        }

        await this.sendBulkNotifications(notifications);
    }

    // Send system alert
    async sendSystemAlert(users, title, message, priority = 'medium') {
        const notifications = users.map(userId => ({
            user: userId,
            type: 'system_alert',
            title,
            message,
            priority
        }));

        await this.sendBulkNotifications(notifications);
    }

    // Clean up old notifications
    async cleanupOldNotifications(daysOld = 30) {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - daysOld);

        const result = await Notification.deleteMany({
            createdAt: { $lt: cutoffDate },
            isRead: true
        });

        console.log(`Cleaned up ${result.deletedCount} old notifications`);
        return result;
    }
}

module.exports = new NotificationService();
