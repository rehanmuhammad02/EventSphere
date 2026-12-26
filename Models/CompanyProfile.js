const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  companyName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  tagline: { type: String, trim: true, maxlength: 120, default: '' },
  category: { type: String, trim: true, maxlength: 60, default: '' },
  description: { type: String, trim: true, maxlength: 1500, default: '' },
  products: { type: String, trim: true, maxlength: 500, default: '' },
  logo: { type: String, default: '' },
  contactEmail: { type: String, trim: true, lowercase: true, maxlength: 120, default: '' },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  city: { type: String, trim: true, maxlength: 60, default: '' },
  address: { type: String, trim: true, maxlength: 200, default: '' },
  website: { type: String, trim: true, maxlength: 200, default: '' },
  linkedin: { type: String, trim: true, maxlength: 200, default: '' }
}, { timestamps: true });

module.exports = mongoose.models.CompanyProfile || mongoose.model('CompanyProfile', schema);