const mongoose = require('mongoose');

const TYPES = ['keynote', 'talk', 'workshop', 'panel', 'networking'];

const sessionSchema = new mongoose.Schema({
  eventId: { type: mongoose.Schema.Types.ObjectId, ref: 'Expo', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, enum: TYPES, default: 'talk' },
  speaker: { type: String, trim: true, maxlength: 80, default: '' },
  hall: { type: String, required: true, trim: true, maxlength: 60 },
  date: { type: Date, required: true },
  startTime: { type: String, required: true }, 
  endTime: { type: String, required: true },   
  description: { type: String, trim: true, maxlength: 600, default: '' },
  capacity: { type: Number, min: 0, default: 0 }, 
  status: { type: String, enum: ['scheduled', 'cancelled'], default: 'scheduled' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true, collection: 'expo_sessions' });

sessionSchema.index({ eventId: 1, date: 1, startTime: 1 });

const ExpoSession = mongoose.models.ExpoSession || mongoose.model('ExpoSession', sessionSchema);
ExpoSession.TYPES = TYPES;
module.exports = ExpoSession;