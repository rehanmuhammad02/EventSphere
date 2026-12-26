const mongoose = require('mongoose');
const Expo = require('../Models/Events');
const ExpoSession = require('../Models/Session');
const { Booth, TAKEN, OWNER, norm: normBooth } = require('../Utils/boothSchema');
const CompanyProfile = require('../Models/CompanyProfile');
const User = require('../Models/Users');
const Conversation = require('../Models/Conversation');
const Message = require('../Models/Message');
const { AttendeeRegistration, activeFilter, issue } = require('../Utils/eventPass');
const { notify } = require('../Utils/notify');
const ExhibitorView = require('../Models/ExhibitorView');

const isId = (v) => mongoose.isValidObjectId(v) && String(v).length === 24;
const keyOf = (a, b) => [String(a), String(b)].sort().join('_');
const TABS = ['schedule', 'exhibitors', 'floor'];
const regFilter = (uid, eid) => Object.assign({}, activeFilter(uid), { eventId: eid });
const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

const FLASH = {
  registered: ['ok', 'You are registered for this expo. Your entry pass is ready.'],
  already: ['ok', 'You are already registered for this expo.'],
  ended: ['bad', 'This expo has ended.'],
  needreg: ['bad', 'Register for this expo first to book sessions.'],
  sess_on: ['ok', 'You are registered for the session.'],
  sess_off: ['ok', 'Your session registration was cancelled.'],
  mark_on: ['ok', 'Session saved. You will get a reminder in the bell before it starts.'],
  mark_off: ['ok', 'Session removed from your saved list.'],
  full: ['bad', 'This session is full.'],
  past: ['bad', 'This session has already ended or was cancelled.'],
  appt: ['ok', 'Appointment request sent.'],
  failed: ['bad', 'Something went wrong. Please try again.']
};
const flash = (k) => (FLASH[k] ? { kind: FLASH[k][0], text: FLASH[k][1] } : null);

const eventStatusOk = (e) => e && e.status !== 'cancelled';
const isOver = (e) => e.status === 'completed' || new Date(e.endDate) < new Date(new Date().toISOString().slice(0, 10));

/* ---------------- 1) Browse expos ---------------- */
exports.expos = async (req, res) => {
  try {
    const me = req.session.user;
    const [events, regs, sessAgg, boothAgg, saved] = await Promise.all([
      Expo.find({ status: { $ne: 'cancelled' } }).lean(),
      AttendeeRegistration.find(activeFilter(me._id)).select('eventId').lean(),
      ExpoSession.aggregate([{ $match: { status: 'scheduled' } }, { $group: { _id: '$eventId', n: { $sum: 1 } } }]),
      Booth.aggregate([{ $group: { _id: '$eventId', total: { $sum: 1 }, booked: { $sum: { $cond: [{ $in: ['$status', TAKEN] }, 1, 0] } } } }]),
      AttendeeRegistration.countDocuments({ attendeeId: me._id, type: 'bookmarked', status: { $ne: 'cancelled' } })
    ]);
    const joined = new Set(regs.map((r) => String(r.eventId)));
    const sess = {}; sessAgg.forEach((r) => { sess[String(r._id)] = r.n; });
    const bt = {}; boothAgg.forEach((r) => { bt[String(r._id)] = r; });
    const order = { ongoing: 0, upcoming: 1, completed: 2 };

    const rows = events
      .sort((a, b) => ((order[a.status] ?? 3) - (order[b.status] ?? 3)) || (new Date(a.startDate) - new Date(b.startDate)))
      .map((e) => ({
        id: String(e._id), title: e.title, theme: e.theme || '', location: e.location, image: e.bannerImage || '',
        status: e.status, startDate: e.startDate, endDate: e.endDate, startTime: e.startTime || '', endTime: e.endTime || '',
        over: isOver(e), joined: joined.has(String(e._id)),
        sessions: sess[String(e._id)] || 0,
        exhibitors: (bt[String(e._id)] || {}).booked || 0
      }));

    res.render('attendee/expos', {
      title: 'Expos · EventSphere', crumb: 'Expos',
      expos: rows, stats: { open: rows.filter((r) => !r.over).length, mine: joined.size, saved },
      flash: flash(req.query.msg), csrf: res.locals.csrf
    });
  } catch (e) {
    console.log('Expos Error:', e);
    res.status(500).send('Could not load expos.');
  }
};

exports.registerExpo = async (req, res) => {
  const back = (m) => res.redirect('/attendee/expos/' + req.params.id + '?tab=schedule&msg=' + m);
  try {
    if (!isId(req.params.id)) return res.redirect('/attendee/expos?msg=failed');
    const ev = await Expo.findById(req.params.id).lean();
    if (!eventStatusOk(ev)) return res.redirect('/attendee/expos?msg=failed');
    if (isOver(ev)) return res.redirect('/attendee/expos?msg=ended');
    const had = await AttendeeRegistration.exists(regFilter(req.session.user._id, ev._id));
    await issue(ev._id, req.session.user._id);
    return back(had ? 'already' : 'registered');
  } catch (e) {
    console.log('Register Expo Error:', e);
    res.redirect('/attendee/expos?msg=failed');
  }
};

/* ---------------- 2) Expo hub ---------------- */
async function exhibitorData(eventId) {
  const booths = (await Booth.find({ eventId }).lean()).map(normBooth).sort((a, b) => nat(a.boothNumber, b.boothNumber));
  const ids = [...new Set(booths.filter((b) => b.status === 'booked' && b.bookedBy).map((b) => String(b.bookedBy)))];
  const [profiles, users] = ids.length
    ? await Promise.all([
        CompanyProfile.find({ user: { $in: ids } }).lean(),
        User.find({ _id: { $in: ids } }).select('fullName profileImage').lean()
      ])
    : [[], []];
  const prof = {}; profiles.forEach((p) => { prof[String(p.user)] = p; });
  const usr = {}; users.forEach((u) => { usr[String(u._id)] = u; });

  const map = {};
  booths.forEach((b) => {
    if (b.status !== 'booked' || !b.bookedBy) return;
    const id = String(b.bookedBy), p = prof[id] || {}, u = usr[id] || {};
    const ex = map[id] || (map[id] = {
      id, name: p.companyName || b.companyName || u.fullName || 'Exhibitor', tagline: p.tagline || '',
      category: p.category || '', logo: p.logo || u.profileImage || '', city: p.city || '',
      products: [p.products, ''].filter(Boolean).join(' '), booths: []
    });
    ex.booths.push(b.boothNumber);
    if (b.showcasedProducts) ex.products = (ex.products + ' ' + b.showcasedProducts).trim();
  });
  const exhibitors = Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
  const byId = {}; exhibitors.forEach((x) => { byId[x.id] = x; });
  const tiles = booths.map((b) => ({
    number: b.boothNumber, zone: b.zone || 'Standard', size: b.size || '', floor: b.floorLocation || '',
    status: b.status === 'booked' && b.bookedBy ? 'booked' : (b.status === 'reserved' ? 'reserved' : 'available'),
    exId: b.bookedBy && byId[String(b.bookedBy)] ? String(b.bookedBy) : '',
    company: b.bookedBy && byId[String(b.bookedBy)] ? byId[String(b.bookedBy)].name : (b.companyName || '')
  }));
  return { exhibitors, tiles };
}

exports.hub = async (req, res) => {
  try {
    const me = req.session.user;
    if (!isId(req.params.id)) return res.status(404).send('Expo not found.');
    const ev = await Expo.findById(req.params.id).lean();
    if (!eventStatusOk(ev)) return res.status(404).send('Expo not found.');

    const [reg, sessions, myRegs, counts, ex] = await Promise.all([
      AttendeeRegistration.findOne(regFilter(me._id, ev._id)).lean(),
      ExpoSession.find({ eventId: ev._id, status: 'scheduled' }).sort({ date: 1, startTime: 1 }).lean(),
      AttendeeRegistration.find({ attendeeId: me._id, eventId: ev._id, sessionId: { $ne: null }, status: { $ne: 'cancelled' } }).select('sessionId type').lean(),
      AttendeeRegistration.aggregate([{ $match: { eventId: ev._id, sessionId: { $ne: null }, type: 'registered', status: { $ne: 'cancelled' } } }, { $group: { _id: '$sessionId', n: { $sum: 1 } } }]),
      exhibitorData(ev._id)
    ]);

    const mine = {};
    myRegs.forEach((r) => { const k = String(r.sessionId); (mine[k] = mine[k] || {})[r.type] = true; });
    const taken = {}; counts.forEach((c) => { taken[String(c._id)] = c.n; });
    const nowMs = Date.now();
    const rows = sessions.map((s) => {
      const id = String(s._id), n = taken[id] || 0;
      const endMs = new Date(dayKey(s.date) + 'T' + (s.endTime || '23:59') + ':00').getTime();
      return {
        id, title: s.title, type: s.type, speaker: s.speaker, hall: s.hall, description: s.description,
        day: dayKey(s.date), startTime: s.startTime, endTime: s.endTime,
        capacity: s.capacity || 0, left: s.capacity ? Math.max(0, s.capacity - n) : null,
        registered: !!(mine[id] && mine[id].registered), saved: !!(mine[id] && mine[id].bookmarked),
        past: endMs < nowMs
      };
    });
    const days = [];
    rows.forEach((r) => { let g = days.find((d) => d.day === r.day); if (!g) { g = { day: r.day, items: [] }; days.push(g); } g.items.push(r); });

    const tab = TABS.includes(req.query.tab) ? req.query.tab : 'schedule';
    res.render('attendee/expo-hub', {
      title: ev.title + ' · EventSphere', crumb: 'Expos',
      ev: {
        id: String(ev._id), title: ev.title, theme: ev.theme || '', location: ev.location, description: ev.description || '',
        status: ev.status, startDate: ev.startDate, endDate: ev.endDate, startTime: ev.startTime || '', endTime: ev.endTime || '',
        image: ev.bannerImage || '', over: isOver(ev)
      },
      registered: !!reg, days, sessionCount: rows.length,
      exhibitors: ex.exhibitors, tiles: ex.tiles,
      categories: [...new Set(ex.exhibitors.map((x) => x.category).filter(Boolean))].sort(),
      types: [...new Set(rows.map((r) => r.type))],
      zones: [...new Set(ex.tiles.map((t) => t.zone))],
      tab, flash: flash(req.query.msg), csrf: res.locals.csrf
    });
  } catch (e) {
    console.log('Expo Hub Error:', e);
    res.status(500).send('Could not load this expo.');
  }
};

// Session register / bookmark (toggle)
async function toggle(req, res, type) {
  const eid = req.params.id, sid = req.params.sid, me = req.session.user._id;
  const back = (m) => res.redirect('/attendee/expos/' + eid + '?tab=schedule&msg=' + m + '#s-' + sid);
  try {
    if (!isId(eid) || !isId(sid)) return res.redirect('/attendee/expos?msg=failed');
    const [ev, s] = await Promise.all([Expo.findById(eid).lean(), ExpoSession.findOne({ _id: sid, eventId: eid }).lean()]);
    if (!eventStatusOk(ev) || !s) return res.redirect('/attendee/expos?msg=failed');
    if (!(await AttendeeRegistration.exists(regFilter(me, ev._id)))) return back('needreg');

    const base = { attendeeId: me, eventId: ev._id, sessionId: s._id, type };
    const found = await AttendeeRegistration.findOne(base);
    const active = found && found.status !== 'cancelled';

    if (active) {
      found.status = 'cancelled'; await found.save();
      return back(type === 'registered' ? 'sess_off' : 'mark_off');
    }
    const ended = new Date(dayKey(s.date) + 'T' + (s.endTime || '23:59') + ':00') < new Date();
    if (s.status !== 'scheduled' || ended) return back('past');

    if (type === 'registered' && s.capacity > 0) {
      const n = await AttendeeRegistration.countDocuments({ eventId: ev._id, sessionId: s._id, type: 'registered', status: { $ne: 'cancelled' } });
      if (n >= s.capacity) return back('full');
    }
    if (found) { found.status = 'confirmed'; await found.save(); }
    else {
      let saved = false;
      for (let i = 0; i < 5 && !saved; i++) {
        try { await AttendeeRegistration.create(base); saved = true; }
        catch (e) {
          if (e.code !== 11000) throw e;
          if (await AttendeeRegistration.exists(base)) { saved = true; break; }
          if (!e.keyPattern || !e.keyPattern.ticketCode) {
            console.log('Session row save blocked by unique index:', JSON.stringify(e.keyPattern || e.message));
            return back('failed');
          }
        }
      }
      if (!saved) return back('failed');
    }
    const when = new Date(s.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }) + ' at ' + s.startTime;
    await notify(me, type === 'registered'
      ? { title: 'Registered: ' + s.title, message: 'You are registered for this session on ' + when + ' in ' + s.hall + '.', link: '/attendee/expos/' + eid + '?tab=schedule', type: 'session' }
      : { title: 'Saved: ' + s.title, message: 'We will remind you before it starts (' + when + ', ' + s.hall + ').', link: '/attendee/expos/' + eid + '?tab=schedule', type: 'session' });
    return back(type === 'registered' ? 'sess_on' : 'mark_on');
  } catch (e) {
    console.log('Session toggle error:', e);
    return back('failed');
  }
}
exports.sessionRegister = (req, res) => toggle(req, res, 'registered');
exports.sessionBookmark = (req, res) => toggle(req, res, 'bookmarked');

/* ---------------- 3) Exhibitor public profile ---------------- */
exports.exhibitor = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).send('Exhibitor not found.');
    const user = await User.findOne({ _id: req.params.id, role: 'exhibitor', status: { $ne: 'blocked' } }).select('fullName profileImage').lean();
    if (!user) return res.status(404).send('Exhibitor not found.');
    const [p, booths] = await Promise.all([
      CompanyProfile.findOne({ user: user._id }).lean(),
      Booth.find({ [OWNER]: user._id, status: { $in: TAKEN } }).lean().then((r) => r.map(normBooth))
    ]);
    if (!p && !booths.length) return res.status(404).send('Exhibitor not found.');
    const events = booths.length ? await Expo.find({ _id: { $in: booths.map((b) => b.eventId) } }).select('title startDate endDate location status').lean() : [];
    const ev = {}; events.forEach((e) => { ev[String(e._id)] = e; });
    const stands = booths.filter((b) => ev[String(b.eventId)] && ev[String(b.eventId)].status !== 'cancelled')
      .map((b) => ({ number: b.boothNumber, zone: b.zone || 'Standard', size: b.size || '', floor: b.floorLocation || '',
        products: b.showcasedProducts || '', staff: b.staffInfo || '',
        event: { id: String(b.eventId), title: ev[String(b.eventId)].title, startDate: ev[String(b.eventId)].startDate, endDate: ev[String(b.eventId)].endDate, location: ev[String(b.eventId)].location } }))
      .sort((a, b) => nat(a.event.title + a.number, b.event.title + b.number));

    try {
      if (req.session && req.session.user && String(req.session.user._id) !== String(user._id)) {
        await ExhibitorView.updateOne(
          { exhibitor: user._id, viewer: req.session.user._id, day: new Date().toISOString().slice(0, 10) },
          { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
      }
    } catch (e) { /* duplicate / DB issue: ignore */ }

    const pr = p || {};
    res.render('attendee/exhibitor-profile', {
      title: (pr.companyName || user.fullName) + ' · EventSphere', crumb: 'Expos',
      ex: {
        id: String(user._id), name: pr.companyName || user.fullName, tagline: pr.tagline || '', category: pr.category || '',
        description: pr.description || '', products: pr.products || '', logo: pr.logo || user.profileImage || '',
        email: pr.contactEmail || '', phone: pr.phone || '', city: pr.city || '', address: pr.address || '',
        website: /^https?:\/\//i.test(pr.website || '') ? pr.website : '', linkedin: /^https?:\/\//i.test(pr.linkedin || '') ? pr.linkedin : ''
      },
      stands, backEvent: isId(req.query.event) ? String(req.query.event) : (stands[0] ? stands[0].event.id : ''),
      flash: flash(req.query.msg), csrf: res.locals.csrf
    });
  } catch (e) {
    console.log('Exhibitor Profile Error:', e);
    res.status(500).send('Could not load this exhibitor.');
  }
};

exports.appointment = async (req, res) => {
  const me = req.session.user._id, id = req.params.id;
  const back = (m) => res.redirect('/attendee/exhibitors/' + id + '?msg=' + m);
  try {
    if (!isId(id) || String(id) === String(me)) return back('failed');
    const target = await User.findOne({ _id: id, role: 'exhibitor', status: { $ne: 'blocked' }, isVerified: true }).select('_id').lean();
    if (!target) return back('failed');

    const date = String(req.body.date || ''), time = String(req.body.time || ''), note = String(req.body.note || '').trim().slice(0, 500);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return back('failed');
    const nice = new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const text = ('Appointment request: ' + nice + ' at ' + time + '.' + (note ? ' ' + note : '')).slice(0, 2000);

    const conv = await Conversation.findOneAndUpdate(
      { key: keyOf(me, target._id) },
      { $setOnInsert: { participants: [me, target._id] } },
      { upsert: true, new: true }
    );
    const msg = await Message.create({ conversation: conv._id, sender: me, text });
    await Conversation.updateOne({ _id: conv._id }, { $set: { lastMessage: text.slice(0, 120), lastSender: me, lastAt: msg.createdAt } });
    await notify(target._id, { title: 'New appointment request', message: (req.session.user.fullName || 'An attendee') + ' asked to meet on ' + nice + ' at ' + time + '.', link: '/exhibitor/messages?c=' + conv._id, type: 'message' }, { dedupe: true });
    return res.redirect('/attendee/messages?c=' + conv._id);
  } catch (e) {
    console.log('Appointment Error:', e);
    return back('failed');
  }
};