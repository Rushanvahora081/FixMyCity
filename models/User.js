const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true
  },
  phone: {
    type: String,
    required: [true, 'Phone number is required'],
    unique: true
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: 6
  },
  role: {
    type: String,
    enum: ['citizen', 'staff', 'department_head', 'admin', 'commissioner'],
    default: 'citizen'
  },
  department: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Department',
    required: function() {
      return ['staff', 'department_head'].includes(this.role);
    }
  },
  ward: {
    type: String,
    required: function() {
      return this.role === 'citizen';
    }
  },
  address: {
    type: String,
    required: function() {
      return this.role === 'citizen';
    }
  },
  isActive: {
    type: Boolean,
    default: true
  },
  performanceScore: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },
  totalComplaintsResolved: {
    type: Number,
    default: 0
  },
  averageResolutionTime: {
    type: Number,
    default: 0 // in hours
  },
  lastLogin: {
    type: Date
  },
  profilePicture: {
    type: String
  }
}, {
  timestamps: true
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Update performance score
userSchema.methods.updatePerformanceScore = function() {
  const resolved = this.totalComplaintsResolved;
  const avgTime = this.averageResolutionTime;
  
  // Calculate score based on resolution count and time
  let score = 0;
  if (resolved > 0) {
    score = Math.min(100, (resolved * 10) - (avgTime * 2));
  }
  
  this.performanceScore = Math.max(0, score);
  return this.performanceScore;
};

module.exports = mongoose.model('User', userSchema);
