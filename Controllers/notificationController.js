const mongoose = require('mongoose');
const Notification = require('../Models/Notification');

const PAGE = 20;
const me = (req) => req.session.user._id;
const isId = (v) => mongoose.isValidObjectId(v);

exports.page = async (req, res) => {
  try {
    const only = req.query.show === 'unread';
    const filter = { user: me(req) };
    if (only) filter.isRead = false;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const [items, total, unread] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ user: me(req), isRead: false })
    ]);
    res.render('shared/notifications', {
      title: 'Notifications', crumb: 'Notifications',
      items, only, page, pages: Math.max(1, Math.ceil(total / PAGE)), total, unread
    });
  } catch (e) {
    console.log('Notifications page error:', e);
    res.status(500).send('Could not load notifications.');
  }
};

exports.go = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.redirect('/notifications');
    const n = await Notification.findOneAndUpdate({ _id: req.params.id, user: me(req) }, { $set: { isRead: true } }, { new: true }).lean();
    const to = n && /^\/(?!\/)/.test(n.link || '') ? n.link : '/notifications';
    res.redirect(to);
  } catch (e) { res.redirect('/notifications'); }
};

exports.readAll = async (req, res) => {
  try {
    await Notification.updateMany({ user: me(req), isRead: false }, { $set: { isRead: true } });
    if (req.query.redirect) return res.redirect('/notifications');
    res.json({ ok: true });   // header ka fetch JSON mangta hai
  } catch (e) { res.status(500).json({ ok: false }); }
};

exports.readOne = async (req, res) => {
  try {
    if (isId(req.params.id)) await Notification.updateOne({ _id: req.params.id, user: me(req) }, { $set: { isRead: true } });
    res.redirect(req.get('referer') || '/notifications');
  } catch (e) { res.redirect('/notifications'); }
};

exports.remove = async (req, res) => {
  try {
    if (isId(req.params.id)) await Notification.deleteOne({ _id: req.params.id, user: me(req) });
    res.redirect(req.get('referer') || '/notifications');
  } catch (e) { res.redirect('/notifications'); }
};

exports.clearRead = async (req, res) => {
  try { await Notification.deleteMany({ user: me(req), isRead: true }); } catch (e) { /* ignore */ }
  res.redirect('/notifications');
};