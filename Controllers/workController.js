const mongoose = require('mongoose');
const Expo = require('../Models/Events');
const { AttendeeRegistration, activeFilter, issue } = require('../Utils/eventPass');
const AttendeeProfile = require('../Models/AttendeeProfile');

const ORDER = { ongoing: 0, upcoming: 1, completed: 2 };
const fmt = (d, o) => new Date(d).toLocaleDateString('en-GB', Object.assign({ timeZone: 'UTC' }, o));

exports.work = async (req, res) => {
  try {
    const me = req.session && req.session.user ? req.session.user : null;
    const [events, counts, mine] = await Promise.all([
      Expo.find({ status: { $ne: 'cancelled' } }).lean(),
      AttendeeRegistration.aggregate([{ $match: { type: 'registered', sessionId: null, status: { $ne: 'cancelled' } } }, { $group: { _id: '$eventId', n: { $sum: 1 } } }]),
      me && me.role === 'attendee' ? AttendeeRegistration.find(activeFilter(me._id)).select('eventId').lean() : []
    ]);
    const count = {};
    counts.forEach((c) => { count[String(c._id)] = c.n; });
    const joined = new Set(mine.map((r) => String(r.eventId)));

    const rows = events
      .sort((a, b) => (ORDER[a.status] - ORDER[b.status]) || (new Date(a.startDate) - new Date(b.startDate)))
      .map((e) => ({
        id: String(e._id),
        title: e.title, theme: e.theme, location: e.location,
        image: e.bannerImage || '',
        status: e.status,
        range: fmt(e.startDate, { day: '2-digit', month: 'short' }) + ' - ' + fmt(e.endDate, { day: '2-digit', month: 'short', year: 'numeric' }),
        time: (e.startTime || '') + (e.endTime ? ' - ' + e.endTime : ''),
        days: Math.max(1, Math.round((new Date(e.endDate) - new Date(e.startDate)) / 86400000) + 1),
        registered: count[String(e._id)] || 0,
        joined: joined.has(String(e._id))
      }));

    const msgs = {
      done: 'You are registered for this expo.',
      already: 'You are already registered for this expo.',
      ended: 'This expo has already ended.',
      failed: 'Something went wrong. Please try again.'
    };
    res.render('website/work', {
      events: rows,
      viewer: me ? { role: me.role } : null,
      flash: msgs[req.query.msg] || null,
      flashOk: req.query.msg === 'done' || req.query.msg === 'already'
    });
  } catch (err) {
    console.log('Work Page Error:', err);
    res.status(500).send('Could not load expos.');
  }
};

exports.register = async (req, res) => {
  const me = req.session && req.session.user;
  if (!me) return res.redirect('/auth/login');
  if (me.role !== 'attendee') return res.redirect('/work');
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect('/work?msg=failed');
    const expo = await Expo.findById(req.params.id).select('status');
    if (!expo || expo.status === 'cancelled') return res.redirect('/work?msg=failed');
    if (expo.status === 'completed') return res.redirect('/work?msg=ended');

    const done = await AttendeeProfile.exists({ user: me._id, completedAt: { $ne: null } });
    if (!done) return res.redirect('/attendee/onboarding?msg=needprofile');

    const reg = await issue(expo._id, me._id);
    res.redirect('/attendee/pass/' + reg._id + '?msg=pass');
  } catch (err) {
    console.log('Expo Register Error:', err);
    res.redirect('/work?msg=failed');
  }
};