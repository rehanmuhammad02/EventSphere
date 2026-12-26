let Notification = null;
try { Notification = require('../Models/Notification'); } catch (e) { /* model nahi to bell khali */ }

module.exports = async function notificationsLocals(req, res, next) {
  try {
    const u = req.session && req.session.user;
    if (!Notification || !u || req.method !== 'GET' || /^\/(assets|uploads|favicon)/.test(req.path)) return next();
    const [list, unread] = await Promise.all([
      Notification.find({ user: u._id }).sort({ createdAt: -1 }).limit(8).lean(),
      Notification.countDocuments({ user: u._id, isRead: false })
    ]);
    res.locals.notifications = list;
    res.locals.unreadCount = unread;
  } catch (e) { console.log('notifications locals skipped:', e.message); }
  next();
};