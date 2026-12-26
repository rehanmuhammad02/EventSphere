const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
  key: { type: String, required: true, unique: true }, // "idA_idB" (sorted)
  lastMessage: { type: String, default: '' },
  lastSender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  lastAt: { type: Date, default: Date.now }
}, { timestamps: true });

conversationSchema.index({ participants: 1, lastAt: -1 });

module.exports = mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);