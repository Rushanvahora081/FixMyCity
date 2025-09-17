<<<<<<< HEAD
# FixMyCity - Municipal Complaint Management System

A comprehensive municipal complaint management system with AI-powered features, multi-channel support, and real-time analytics.

## 🚀 Features

### Core Features
- **Complaint Management**: Submit, track, and manage municipal complaints
- **User Authentication**: Secure JWT-based authentication system
- **Role-based Access**: Citizens, Staff, Department Heads, Admins, Commissioners
- **Real-time Updates**: Socket.io for live notifications and updates

### Advanced Features
- **AI-Powered Severity Detection**: Automatically detects complaint severity from text and images
- **SLA Tracking**: Automatic escalation system with time-based deadlines
- **Multi-Channel Support**: Web, WhatsApp, SMS, and IVR complaint submission
- **Public Dashboard**: Transparent complaint tracking and department performance
- **Ward-level Heatmaps**: Geographic visualization of complaint patterns
- **Predictive Analytics**: AI-driven insights and alerts for proactive governance

### Pressure Features for Municipal Accountability
- **SLA Timers**: 24h/48h/72h deadlines with automatic escalation
- **Escalation Matrix**: Department Staff → Department Head → Commissioner/Mayor
- **Public Transparency**: Real-time leaderboards and performance metrics
- **Citizen Feedback**: Rating system with complaint reopening capability
- **Priority System**: High-priority issues get immediate attention
- **Citizen Push**: "Remind Municipality" button and upvoting system
- **Gamification**: Staff rewards and department performance badges

## 🛠️ Technology Stack

### Backend
- **Node.js** with Express.js
- **MongoDB** with Mongoose ODM
- **JWT** for authentication
- **Socket.io** for real-time communication
- **Multer** for file uploads
- **Sharp** for image processing
- **Nodemailer** for email notifications
- **Node-cron** for scheduled tasks

### Frontend
- **HTML5** with modern CSS3
- **Vanilla JavaScript** with ES6+
- **Chart.js** for data visualization
- **Font Awesome** for icons
- **Google Fonts** (Inter) for typography

### External Services
- **Twilio** for SMS and IVR
- **WhatsApp Business API** for WhatsApp integration
- **Email Services** (Gmail, SendGrid, etc.)

## 📋 Prerequisites

- Node.js (v14 or higher)
- MongoDB (v4.4 or higher)
- npm or yarn
- Twilio account (for SMS/IVR)
- WhatsApp Business API access (optional)
- Email service credentials

## 🚀 Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd fixmycity
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp config.env.example config.env
   ```
   
   Edit `config.env` with your configuration:
   ```env
   PORT=3000
   MONGODB_URI=mongodb://localhost:27017/fixmycity
   JWT_SECRET=your_super_secret_jwt_key_here
   JWT_EXPIRE=7d
   NODE_ENV=development
   
   # Email Configuration
   EMAIL_HOST=smtp.gmail.com
   EMAIL_PORT=587
   EMAIL_USER=your_email@gmail.com
   EMAIL_PASS=your_app_password
   
   # Twilio Configuration (for SMS/IVR)
   TWILIO_ACCOUNT_SID=your_twilio_account_sid
   TWILIO_AUTH_TOKEN=your_twilio_auth_token
   TWILIO_FROM_NUMBER=your_twilio_phone_number
   
   # WhatsApp Configuration (optional)
   WHATSAPP_API_URL=https://graph.facebook.com/v17.0
   WHATSAPP_ACCESS_TOKEN=your_whatsapp_access_token
   WHATSAPP_PHONE_NUMBER_ID=your_whatsapp_phone_number_id
   WHATSAPP_WEBHOOK_VERIFY_TOKEN=your_webhook_verify_token
   ```

4. **Start MongoDB**
   ```bash
   # On macOS with Homebrew
   brew services start mongodb-community
   
   # On Ubuntu/Debian
   sudo systemctl start mongod
   
   # On Windows
   net start MongoDB
   ```

5. **Run the application**
   ```bash
   # Development mode
   npm run dev
   
   # Production mode
   npm start
   ```

6. **Access the application**
   - Web Interface: http://localhost:3000
   - API Documentation: http://localhost:3000/api/health

## 📱 Multi-Channel Setup

### WhatsApp Integration
1. Set up WhatsApp Business API account
2. Configure webhook URL: `https://yourdomain.com/api/webhooks/whatsapp`
3. Update environment variables with your credentials

### SMS Integration
1. Create Twilio account
2. Get phone number and credentials
3. Configure webhook URL: `https://yourdomain.com/api/webhooks/sms`

### IVR Integration
1. Configure Twilio phone number for voice calls
2. Set webhook URLs for call handling
3. Test the IVR flow

## 🗄️ Database Schema

### Users
- Citizens, Staff, Department Heads, Admins, Commissioners
- Role-based permissions and department assignments
- Performance tracking and scoring

### Complaints
- Multi-category complaint classification
- AI-powered severity detection
- SLA tracking and escalation
- Citizen feedback and rating system

### Departments
- Performance metrics and SLA compliance
- Staff allocation and management
- Contact information and service areas

### Analytics
- Real-time performance dashboards
- Predictive alerts and insights
- Ward-level heatmaps and trends

## 🔧 API Endpoints

### Authentication
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get current user
- `PUT /api/auth/profile` - Update profile

### Complaints
- `POST /api/complaints` - Create complaint
- `GET /api/complaints` - Get complaints (with filters)
- `GET /api/complaints/:id` - Get single complaint
- `PUT /api/complaints/:id/assign` - Assign complaint
- `PUT /api/complaints/:id/status` - Update status
- `POST /api/complaints/:id/upvote` - Upvote complaint
- `POST /api/complaints/:id/feedback` - Submit feedback

### Public API
- `GET /api/public/dashboard` - Public dashboard data
- `GET /api/public/complaints` - Public complaints list
- `GET /api/public/heatmap` - Ward heatmap data
- `GET /api/public/departments` - Department information

### Analytics
- `GET /api/analytics/heatmap` - Ward-level heatmap
- `GET /api/analytics/trends` - Category trends
- `GET /api/analytics/performance` - Department performance
- `GET /api/analytics/predictive` - Predictive alerts

### Webhooks
- `POST /api/webhooks/whatsapp` - WhatsApp message handling
- `POST /api/webhooks/sms` - SMS message handling
- `POST /api/webhooks/ivr/*` - IVR call handling

## 🎯 Key Features for Municipal Pressure

### 1. SLA (Service Level Agreement) Timers
- Every complaint has time limits (24h/48h/72h)
- Red alert countdown timers on admin dashboard
- Automatic escalation if deadlines are missed

### 2. Escalation Matrix
- Complaint → Department Staff → Department Head → Commissioner/Mayor
- Automatic notifications and email alerts
- Public visibility of escalation levels

### 3. Public Transparency
- Real-time dashboard showing resolved vs pending complaints
- Ward-wise performance comparison
- Department leaderboards with resolution rates

### 4. Citizen Feedback & Rating
- Post-resolution feedback system (👍/👎)
- Complaint reopening if marked "Not Resolved"
- Public rating display for accountability

### 5. Priority & Penalty System
- High-priority issues get red flags
- Department penalty points for delays
- Monthly performance reports to higher authorities

### 6. Citizen Push Features
- "Remind Municipality" button
- Upvoting system for popular issues
- Social pressure through public visibility

### 7. Gamification & Rewards
- Staff performance badges and rewards
- Monthly "Best Department" reports
- Healthy competition between departments

## 🔒 Security Features

- JWT-based authentication
- Role-based access control
- Input validation and sanitization
- Rate limiting on API endpoints
- Helmet.js for security headers
- File upload restrictions and validation

## 📊 Analytics & Reporting

- Real-time performance dashboards
- Ward-level heatmaps
- Category-wise trend analysis
- Predictive alerts for proactive governance
- Export functionality for reports
- Historical data analysis

## 🚀 Deployment

### Production Setup
1. Set up MongoDB Atlas or production MongoDB instance
2. Configure production environment variables
3. Set up reverse proxy (Nginx)
4. Configure SSL certificates
5. Set up monitoring and logging
6. Configure backup strategies

### Docker Deployment
```bash
# Build Docker image
docker build -t fixmycity .

# Run with Docker Compose
docker-compose up -d
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

For support and questions:
- Create an issue in the repository
- Contact the development team
- Check the documentation

## 🎯 Impact for Municipal Governance

This system transforms municipal complaint management from reactive to proactive:

- **Accountability**: Public transparency forces faster resolution
- **Efficiency**: AI-powered categorization and priority detection
- **Accessibility**: Multi-channel support ensures no citizen is left behind
- **Data-Driven**: Analytics enable evidence-based decision making
- **Citizen Engagement**: Gamification and feedback loops improve satisfaction
- **Proactive Governance**: Predictive alerts prevent issues before they escalate

The system creates a powerful accountability mechanism that ensures municipal services are delivered efficiently and transparently, ultimately leading to better governance and citizen satisfaction.
=======
# project-
>>>>>>> 73ab290e51dae0e58580b950accc24b6c2f1cdd5
