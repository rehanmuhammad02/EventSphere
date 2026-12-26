const mongoose = require('mongoose');

const boothSchema = new mongoose.Schema({
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Expo',
    required: true
  },
  number: {
    type: String,
    required: true,
    trim: true
  },
  size: {
    type: String,
    default: '10x10 ft'
  },
  price: {
    type: Number,
    default: 300
  },
  zone: {
    type: String,
    default: 'Standard'
  },
  status: {
    type: String,
    enum: ['available', 'reserved', 'allocated'],
    default: 'available'
  },
  exhibitor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  company: {
    type: String,
    default: ''
  },
  showcasedProducts: {
    type: String,
    default: ''
  },
  staffInfo: {
    type: String,
    default: ''
  },
  exhibitorPassCode: {
    type: String,
    default: () => 'EXH-' + Math.floor(100000 + Math.random() * 900000)
  }
}, { timestamps: true });

module.exports = mongoose.model('Booth', boothSchema);