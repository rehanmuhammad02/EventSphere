const mongoose = require('mongoose');

const keyOf = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

mongoose.plugin(function uniqueCompany(schema) {
  if (!schema.path('companyName') || !schema.path('exhibitorId') || !schema.path('status')) return;

  schema.pre('save', async function () {
    if (this.status === 'rejected') return;
    if (!this.isNew && !this.isModified('companyName') && !this.isModified('status')) return;

    const key = keyOf(this.companyName);
    if (!key) return;

    const check = this.status === 'approved' ? ['approved'] : ['pending', 'approved'];
    const others = await this.constructor
      .find({ _id: { $ne: this._id }, exhibitorId: { $ne: this.exhibitorId }, status: { $in: check } })
      .select('companyName')
      .lean();

    if (others.some((o) => keyOf(o.companyName) === key)) {
      const err = new Error('A company with this name is already registered. Each company can register only once.');
      err.code = 'DUPLICATE_COMPANY';
      throw err;
    }
  });
});