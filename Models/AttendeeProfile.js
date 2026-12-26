const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  city: { type: String, required: true, trim: true, maxlength: 60 },
  organization: { type: String, trim: true, maxlength: 80, default: '' },
  jobTitle: { type: String, trim: true, maxlength: 60, default: '' },
  interests: { type: String, trim: true, maxlength: 200, default: '' },
  completedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.models.AttendeeProfile || mongoose.model('AttendeeProfile', schema);