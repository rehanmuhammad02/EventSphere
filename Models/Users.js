const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: function () { return !this.googleId; } 
  },
  googleId: String,
  role: {
    type: String,
    enum: ['admin', 'exhibitor', 'attendee'],
    default: 'attendee'
  },
  status: {
    type: String,
    enum: ['active', 'pending', 'blocked'],
    default: 'active'
  },
  profileImage: {
    type: String,
    default: ''
  },

  isVerified: { type: Boolean, default: false },
  verifyCode: String,
  verifyCodeExpire: Date,
  verifyResendCount: { type: Number, default: 0 },
  verifyResendResetAt: Date,

  resetPasswordToken: String,        
  resetPasswordExpire: Date,
  resetRequests: [Date]             
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);