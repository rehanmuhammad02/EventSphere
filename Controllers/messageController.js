const mongoose = require('mongoose');
const User = require('../Models/Users');
const Conversation = require('../Models/Conversation');
const Message = require('../Models/Message');

const ROLES = ['admin', 'exhibitor', 'attendee'];
const PUBLIC = 'fullName role profileImage'; 
const MAX_TEXT = 2000;
const PAGE = 100;

const isId = (v) => mongoose.isValidObjectId(v) && String(v).length === 24;
const keyOf = (a, b) => [String(a), String(b)].sort().join('_');
const personOf = (u) => (u
  ? { id: String(u._id), name: u.fullName || 'User', role: u.role, img: u.profileImage || '' }
  : { id: '', name: 'Deleted user', role: '', img: '' });
const fmt = (m, meId) => ({ id: String(m._id), mine: String(m.sender) === String(meId), text: m.text, at: m.createdAt, read: !!m.readAt });

const sendLog = new Map();
function tooFast(id) {
  const now = Date.now();
  const list = (sendLog.get(id) || []).filter((t) => now - t < 60000);
  const blocked = list.length >= 20;
  if (!blocked) list.push(now);
  sendLog.set(id, list);
  return blocked;
}

/* ---------- Helpers ---------- */
async function listConversations(meId) {
  const convs = await Conversation.find({ participants: meId }).sort({ lastAt: -1 }).limit(100)
    .populate('participants', PUBLIC).lean();
  const ids = convs.map((c) => c._id);
  const rows = ids.length
    ? await Message.aggregate([
        { $match: { conversation: { $in: ids }, sender: { $ne: new mongoose.Types.ObjectId(String(meId)) }, readAt: null } },
        { $group: { _id: '$conversation', n: { $sum: 1 } } }
      ])
    : [];
  const unread = {};
  rows.forEach((r) => { unread[String(r._id)] = r.n; });

  return convs.map((c) => ({
    id: String(c._id),
    other: personOf((c.participants || []).find((p) => p && String(p._id) !== String(meId))),
    last: c.lastMessage || '',
    lastMine: c.lastSender ? String(c.lastSender) === String(meId) : false,
    at: c.lastAt,
    unread: unread[String(c._id)] || 0
  }));
}

async function seenUpTo(convId, meId) {
  const last = await Message.findOne({ conversation: convId, sender: meId, readAt: { $ne: null } }).sort({ _id: -1 }).select('_id').lean();
  return last ? String(last._id) : '';
}

async function markRead(convId, meId) {
  await Message.updateMany({ conversation: convId, sender: { $ne: meId }, readAt: null }, { $set: { readAt: new Date() } });
}

async function openConversation(conv, meId) {
  await markRead(conv._id, meId);
  const rows = await Message.find({ conversation: conv._id }).sort({ _id: -1 }).limit(PAGE).lean();
  const other = (conv.participants || []).find((p) => p && String(p._id) !== String(meId));
  return {
    id: String(conv._id),
    other: personOf(other),
    messages: rows.reverse().map((m) => fmt(m, meId)),
    seenUpTo: await seenUpTo(conv._id, meId)
  };
}

async function openFromQuery(query, meId) {
  if (isId(query.c)) {
    const conv = await Conversation.findOne({ _id: query.c, participants: meId }).populate('participants', PUBLIC);
    return conv ? openConversation(conv, meId) : null;
  }
  if (isId(query.to) && String(query.to) !== String(meId)) {
    const target = await User.findOne({ _id: query.to, status: { $ne: 'blocked' }, $or: [{ isVerified: true }, { role: 'admin' }] }).select(PUBLIC);
    if (!target) return null;
    const conv = await Conversation.findOne({ key: keyOf(meId, target._id) }).populate('participants', PUBLIC);
    if (conv) return openConversation(conv, meId);
    return { id: '', other: personOf(target), messages: [], seenUpTo: '' }; // pehla message bhejne par ban jati hai
  }
  return null;
}

/* ---------- Pages / JSON ---------- */
exports.index = async (req, res) => {
  try {
    const me = req.session.user;
    const [conversations, active] = await Promise.all([listConversations(me._id), openFromQuery(req.query, me._id)]);
    if (active && active.id) conversations.forEach((c) => { if (c.id === active.id) c.unread = 0; });

    const data = {
      base: req.baseUrl,
      csrf: res.locals.csrf,
      me: { id: String(me._id), name: me.fullName, role: me.role },
      conversations,
      active
    };
    res.render('admin/messages', { data });
  } catch (error) {
    console.log('Messages Page Error:', error);
    res.status(500).send('Could not load messages.');
  }
};

exports.thread = async (req, res) => {
  try {
    const active = await openFromQuery(req.query, req.session.user._id);
    if (!active) return res.status(404).json({ ok: false });
    res.json({ ok: true, active });
  } catch (error) {
    console.log('Thread Error:', error);
    res.status(500).json({ ok: false });
  }
};

exports.people = async (req, res) => {
  try {
    const me = req.session.user;
    const q = String(req.query.q || '').trim().slice(0, 40);
    const filter = { _id: { $ne: me._id }, status: { $ne: 'blocked' }, $and: [{ $or: [{ isVerified: true }, { role: 'admin' }] }] };
    if (ROLES.includes(req.query.role)) filter.role = req.query.role;
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and.push({ $or: me.role === 'admin' ? [{ fullName: rx }, { email: rx }] : [{ fullName: rx }] });
    }
    const users = await User.find(filter).select(PUBLIC).sort({ fullName: 1 }).limit(20).lean();
    res.json({ ok: true, people: users.map(personOf) });
  } catch (error) {
    console.log('People Error:', error);
    res.status(500).json({ ok: false, people: [] });
  }
};

exports.poll = async (req, res) => {
  try {
    const meId = req.session.user._id;
    let messages = [];
    let seen = '';
    if (isId(req.query.c)) {
      const conv = await Conversation.findOne({ _id: req.query.c, participants: meId }).select('_id');
      if (conv) {
        await markRead(conv._id, meId);
        const filter = { conversation: conv._id };
        if (isId(req.query.after)) filter._id = { $gt: req.query.after };
        const rows = await Message.find(filter).sort({ _id: 1 }).limit(PAGE).lean();
        messages = rows.map((m) => fmt(m, meId));
        seen = await seenUpTo(conv._id, meId);
      }
    }
    res.json({ ok: true, messages, seenUpTo: seen, conversations: await listConversations(meId) });
  } catch (error) {
    console.log('Poll Error:', error);
    res.status(500).json({ ok: false });
  }
};

exports.send = async (req, res) => {
  try {
    const meId = req.session.user._id;
    const text = String(req.body.text || '').trim();
    if (!text) return res.status(400).json({ ok: false, error: 'Write a message first.' });
    if (text.length > MAX_TEXT) return res.status(400).json({ ok: false, error: 'Message is too long (max 2000 characters).' });
    if (tooFast(String(meId))) return res.status(429).json({ ok: false, error: 'You are sending too fast. Wait a moment.' });

    let conv = null;
    if (isId(req.body.conversationId)) {
      conv = await Conversation.findOne({ _id: req.body.conversationId, participants: meId });
    } else if (isId(req.body.to) && String(req.body.to) !== String(meId)) {
      const target = await User.findOne({ _id: req.body.to, status: { $ne: 'blocked' }, $or: [{ isVerified: true }, { role: 'admin' }] }).select('_id');
      if (target) {
        conv = await Conversation.findOneAndUpdate(
          { key: keyOf(meId, target._id) },
          { $setOnInsert: { participants: [meId, target._id] } },
          { upsert: true, new: true }
        );
      }
    }
    if (!conv) return res.status(404).json({ ok: false, error: 'Conversation not found.' });

    const msg = await Message.create({ conversation: conv._id, sender: meId, text });
    await Conversation.updateOne({ _id: conv._id }, { $set: { lastMessage: text.slice(0, 120), lastSender: meId, lastAt: msg.createdAt } });
    res.json({ ok: true, conversationId: String(conv._id), message: fmt(msg, meId) });
  } catch (error) {
    console.log('Send Message Error:', error);
    res.status(500).json({ ok: false, error: 'Could not send. Try again.' });
  }
};