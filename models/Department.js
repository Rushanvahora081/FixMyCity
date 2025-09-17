const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Department name is required'],
    unique: true,
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Department description is required']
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
  head: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  staff: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  contactInfo: {
    phone: String,
    email: String,
    address: String
  },
  slaHours: {
    high: { type: Number, default: 24 },
    medium: { type: Number, default: 48 },
    low: { type: Number, default: 72 }
  },
  performance: {
    totalComplaints: { type: Number, default: 0 },
    resolvedComplaints: { type: Number, default: 0 },
    pendingComplaints: { type: Number, default: 0 },
    averageResolutionTime: { type: Number, default: 0 },
    slaCompliance: { type: Number, default: 0 },
    penaltyPoints: { type: Number, default: 0 }
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

// Update department performance
departmentSchema.methods.updatePerformance = function() {
  const total = this.performance.totalComplaints;
  const resolved = this.performance.resolvedComplaints;
  
  if (total > 0) {
    this.performance.slaCompliance = Math.round((resolved / total) * 100);
  }
  
  return this.performance;
};

module.exports = mongoose.model('Department', departmentSchema);
