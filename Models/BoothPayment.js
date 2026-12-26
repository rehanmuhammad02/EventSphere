const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  booth:       { type: mongoose.Schema.Types.ObjectId, ref: 'Booth', required: true, index: true },
  exhibitor:   { type: mongoose.Schema.Types.ObjectId, ref: 'User',  required: true, index: true },
  event:       { type: mongoose.Schema.Types.ObjectId, ref: 'Event' },
  boothLabel:  { type: String, default: '' },
  amount:      { type: Number, required: true },
  currency:    { type: String, default: 'USD' },
  orderId:     { type: String, required: true, unique: true },
  token:       { type: String, default: '' },        
  checkoutUrl: { type: String, default: '' },
  status:      { type: String, enum: ['pending', 'paid', 'failed', 'cancelled', 'expired'], default: 'pending', index: true },
  receiptNo:   { type: String, default: '' },
  paidAt:      { type: Date },
  expiresAt:   { type: Date, index: true },
  needsRefund: { type: Boolean, default: false }      
}, { timestamps: true });

module.exports = mongoose.models.BoothPayment || mongoose.model('BoothPayment', schema);