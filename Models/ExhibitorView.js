const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  exhibitor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  viewer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  day: { type: String, required: true } 
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.index({ exhibitor: 1, viewer: 1, day: 1 }, { unique: true });

module.exports = mongoose.models.ExhibitorView || mongoose.model('ExhibitorView', schema);