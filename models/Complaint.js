const mongoose = require('mongoose');

const complaintSchema = new mongoose.Schema({
  complaintId: {
    type: String,
    unique: true,
    required: true,
    default: function() {
      const rand = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
      return `FMC${Date.now()}${rand}`;
    }
  },
  citizen: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    required: [true, 'Complaint title is required'],
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Complaint description is required'],
    trim: true
  },
  category: {
    type: String,
    enum: [
      'Public Works',
      'Sanitation & Waste Management', 
      'Water Supply & Sewerage',
      'Electricity Board',
      'Public Safety & Parks',
      'Health & Environment'
    ],
    required: true
  },
  subcategory: {
    type: String,
    required: true
  },
  priority: {
    type: String,
    enum: ['high', 'medium', 'low'],
    default: 'medium'
  },
  aiSeverityScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 50
  },
  location: {
    address: {
      type: String,
      required: true
    },
    ward: {
      type: String,
      required: true
    },
    coordinates: {
      lat: Number,
      lng: Number
    }
  },
  images: [{
    url: String,
    filename: String,
    uploadedAt: { type: Date, default: Date.now }
  }],
  status: {
    type: String,
    enum: ['new', 'assigned', 'in_progress', 'resolved', 'verified', 'reopened'],
    default: 'new'
  },
  assignedTo: {
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department'
    },
    staff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    assignedAt: Date
  },
  sla: {
    deadline: Date,
    hours: Number,
    isOverdue: { type: Boolean, default: false }
  },
  escalation: {
    level: { type: Number, default: 0 },
    escalatedAt: Date,
    escalatedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    escalationReason: String
  },
  resolution: {
    description: String,
    resolvedAt: Date,
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    resolutionImages: [String]
  },
  feedback: {
    rating: {
      type: Number,
      min: 1,
      max: 5
    },
    comment: String,
    isResolved: Boolean,
    submittedAt: Date
  },
  upvotes: {
    count: { type: Number, default: 0 },
    users: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }]
  },
  reminders: [{
    sentAt: Date,
    sentTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    type: {
      type: String,
      enum: ['citizen', 'staff', 'escalation']
    }
  }],
  source: {
    type: String,
    enum: ['web', 'mobile', 'whatsapp', 'sms', 'ivr'],
    default: 'web'
  },
  tags: [String],
  isPublic: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

// Ensure complaintId exists before validation
complaintSchema.pre('validate', function(next) {
  if (!this.complaintId) {
    const rand = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    this.complaintId = `FMC${Date.now()}${rand}`;
  }
  next();
});

// Set SLA deadline based on priority
complaintSchema.pre('save', function(next) {
  if (this.isModified('priority') || this.isModified('assignedTo.department')) {
    const priorityHours = {
      high: 24,
      medium: 48,
      low: 72
    };
    
    this.sla.hours = priorityHours[this.priority];
    this.sla.deadline = new Date(Date.now() + (this.sla.hours * 60 * 60 * 1000));
  }
  next();
});

// Check if SLA is overdue
complaintSchema.methods.checkSLA = function() {
  if (this.status !== 'resolved' && this.status !== 'verified') {
    this.sla.isOverdue = new Date() > this.sla.deadline;
  }
  return this.sla.isOverdue;
};

// Add upvote
complaintSchema.methods.addUpvote = function(userId) {
  if (!this.upvotes.users.includes(userId)) {
    this.upvotes.users.push(userId);
    this.upvotes.count += 1;
  }
  return this.upvotes.count;
};

// Remove upvote
complaintSchema.methods.removeUpvote = function(userId) {
  const index = this.upvotes.users.indexOf(userId);
  if (index > -1) {
    this.upvotes.users.splice(index, 1);
    this.upvotes.count -= 1;
  }
  return this.upvotes.count;
};

module.exports = mongoose.model('Complaint', complaintSchema);
