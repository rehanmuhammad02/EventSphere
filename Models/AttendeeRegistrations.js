const mongoose = require('mongoose');

const attendeeRegistrationSchema = new mongoose.Schema({
  attendeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  eventId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Expo',
    required: true
  },
  sessionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Session',
    default: null
  },
  type: {
    type: String,
    enum: ['registered', 'bookmarked'],
    default: 'registered'
  },
  status: {
    type: String,
    enum: ['confirmed', 'attended', 'cancelled'],
    default: 'confirmed'
  },
ticketCode: {
  type: String,
  unique: true,
  default: () => 'ATT-' + Math.floor(100000 + Math.random() * 900000) 
}
}, { timestamps: true });

module.exports = mongoose.model('AttendeeRegistration', attendeeRegistrationSchema);
