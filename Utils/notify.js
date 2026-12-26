const mongoose = require('mongoose');

let cache = null;
function schemaInfo() {
  if (cache) return cache;
  let M = null;
  for (const n of ['Notification', 'Notifications']) {
    try { const m = require('../Models/' + n); if (m && m.schema && typeof m.create === 'function') { M = m; break; } } catch (e) { /* agla */ }
  }
  if (!M) { const name = mongoose.modelNames().find((n) => /notif/i.test(n)); if (name) M = mongoose.model(name); }
  if (!M) return null;
  const pick = (list) => list.find((k) => M.schema.path(k));
  cache = {
    M,
    user: pick(['user', 'userId', 'recipient', 'receiver', 'to', 'owner']),
    role: pick(['role', 'forRole', 'recipientRole', 'audience', 'targetRole', 'userRole', 'for']),
    read: pick(['isRead', 'read', 'seen', 'isSeen']),
    text: pick(['message', 'body', 'text', 'description']),
    link: pick(['link', 'url', 'href', 'path']),
    type: pick(['type', 'category', 'kind'])
  };
  return cache;
}

const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const safeLink = (l) => (typeof l === 'string' && /^\/(?!\/)/.test(l) ? l.slice(0, 300) : '');

function enumValue(M, path, want) {
  const en = (M.schema.path(path) && M.schema.path(path).enumValues) || [];
  if (!en.length) return want;
  if (en.includes(want)) return want;
  const alt = ['info', 'general', 'system'].find((v) => en.includes(v));
  return alt || (M.schema.path(path).isRequired ? en[0] : undefined);
}

function build(I, p, target) {
  const doc = {};
  const M = I.M;
  if (M.schema.path('title')) doc.title = clip(p.title, 140);
  if (I.text) doc[I.text] = clip(p.message, 400);
  if (I.link && safeLink(p.link)) doc[I.link] = safeLink(p.link);
  if (I.type) { const v = enumValue(M, I.type, p.type || 'info'); if (v !== undefined) doc[I.type] = v; }
  if (I.read) doc[I.read] = false;
  if (target.userId && I.user) doc[I.user] = target.userId;
  if (target.role && I.role) { const v = enumValue(M, I.role, target.role); if (v !== undefined) doc[I.role] = v; }
  return doc;
}

async function notify(userId, p, opts) {
  try {
    const I = schemaInfo();
    if (!I || !I.user || !userId || !p || !p.title) return false;
    const doc = build(I, p, { userId, role: null });
    if (opts && opts.dedupe && I.link && doc[I.link]) {
      const q = { [I.user]: userId, [I.link]: doc[I.link] };
      if (I.read) q[I.read] = false;
      const set = { title: doc.title };
      if (I.text) set[I.text] = doc[I.text];
      if (I.M.schema.path('createdAt')) set.createdAt = new Date();
      const r = await I.M.updateOne(q, { $set: set });
      if (r.matchedCount) return true;
    }
    await I.M.create(doc);
    return true;
  } catch (e) { console.log('notify skipped:', e.message); return false; }
}

async function notifyMany(userIds, p) {
  try {
    const I = schemaInfo();
    const ids = [...new Set((userIds || []).map(String))].slice(0, 2000);
    if (!I || !I.user || !ids.length || !p || !p.title) return 0;
    await I.M.insertMany(ids.map((id) => build(I, p, { userId: id, role: null })), { ordered: false });
    return ids.length;
  } catch (e) { console.log('notifyMany skipped:', e.message); return 0; }
}

async function notifyRole(roles, p) {
  try {
    const I = schemaInfo();
    if (!I || !p || !p.title) return 0;
    const list = Array.isArray(roles) ? roles : [roles];
    if (I.user) {
      const User = mongoose.models.User || require('../Models/Users');
      const users = await User.find({ role: { $in: list }, status: { $ne: 'blocked' } }).select('_id role').lean();
      if (!users.length) return 0;
      await I.M.insertMany(users.map((u) => build(I, p, { userId: u._id, role: u.role })), { ordered: false });
      return users.length;
    }
    if (I.role) {
      await I.M.insertMany(list.map((r) => build(I, p, { userId: null, role: r })), { ordered: false });
      return list.length;
    }
    return 0;
  } catch (e) { console.log('notifyRole skipped:', e.message); return 0; }
}

/* ---------- Bookmark reminders (attendee) ---------- */
async function alreadySent(userId, title) {
  try {
    const I = schemaInfo();
    if (!I || !I.user) return true;
    return !!(await I.M.exists({ [I.user]: userId, title }));
  } catch (e) { return true; }
}
const lastRun = new Map();
const startOf = (s) => new Date(String(new Date(s.date).toISOString()).slice(0, 10) + 'T' + (s.startTime || '09:00') + ':00');

async function remindDue(userId) {
  try {
    const Reg = require('./eventPass').AttendeeRegistration;
    const ExpoSession = require('../Models/Session');
    const marks = await Reg.find({ attendeeId: userId, type: 'bookmarked', status: { $ne: 'cancelled' }, sessionId: { $ne: null } }).select('sessionId').lean();
    if (!marks.length) return;
    const sessions = await ExpoSession.find({ _id: { $in: marks.map((m) => m.sessionId) }, status: 'scheduled' }).lean();
    const now = Date.now();
    for (const s of sessions) {
      const t = startOf(s).getTime();
      if (isNaN(t) || t < now || t - now > 24 * 3600 * 1000) continue;
      const title = 'Reminder: ' + s.title;
      if (await alreadySent(userId, title)) continue;
      await notify(userId, { title, message: 'Starts today at ' + s.startTime + ' in ' + s.hall + '.', link: '/attendee/expos/' + s.eventId + '?tab=schedule', type: 'reminder' });
    }
  } catch (e) { console.log('remindDue skipped:', e.message); }
}

function reminders(req, res, next) {
  try {
    const u = req.session && req.session.user;
    const uid = u && u.role === 'attendee' && String(u._id);
    if (uid && Date.now() - (lastRun.get(uid) || 0) > 10 * 60 * 1000) {
      lastRun.set(uid, Date.now());
      remindDue(uid).catch(() => {});
    }
  } catch (e) { /* ignore */ }
  next();
}

module.exports = { notify, notifyMany, notifyRole, remindDue, reminders, schemaInfo };