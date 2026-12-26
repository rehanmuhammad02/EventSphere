const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  message: { type: String, default: '', trim: true, maxlength: 400 },
  link: { type: String, default: '', trim: true, maxlength: 300 },  
  type: { type: String, default: 'info', trim: true, maxlength: 30 },
  isRead: { type: Boolean, default: false, index: true }
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.models.Notification || mongoose.model('Notification', schema);