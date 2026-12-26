const User = require('../Models/Users');
const Expo = require('../Models/Events');
const AttendeeProfile = require('../Models/AttendeeProfile');
const { AttendeeRegistration } = require('../Utils/eventPass');

const clean = (v) => String(v || '').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isId = (v) => /^[a-f\d]{24}$/i.test(String(v || ''));
const PER_PAGE = 12;
const ACTIVE = { type: 'registered', sessionId: null, status: { $ne: 'cancelled' } };

exports.list = async (req, res) => {
  try {
    const q = clean(req.query.q).slice(0, 60);
    const pass = ['with', 'without', 'incomplete'].includes(req.query.pass) ? req.query.pass : '';
    const expo = isId(req.query.expo) ? req.query.expo : '';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    const and = [{ role: 'attendee' }];
    if (q) { const rx = new RegExp(esc(q), 'i'); and.push({ $or: [{ fullName: rx }, { email: rx }] }); }
    if (pass === 'with') and.push({ _id: { $in: await AttendeeRegistration.distinct('attendeeId', ACTIVE) } });
    if (pass === 'without') and.push({ _id: { $nin: await AttendeeRegistration.distinct('attendeeId', ACTIVE) } });
    if (pass === 'incomplete') and.push({ _id: { $nin: await AttendeeProfile.distinct('user', { completedAt: { $ne: null } }) } });
    if (expo) and.push({ _id: { $in: await AttendeeRegistration.distinct('attendeeId', { ...ACTIVE, eventId: expo }) } });
    const filter = { $and: and };

    const [total, users, totalAll, withPass, completeProfiles, passesCount, checkedIn, expos] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PER_PAGE).limit(PER_PAGE)
        .select('fullName email status profileImage createdAt').lean(),
      User.countDocuments({ role: 'attendee' }),
      AttendeeRegistration.distinct('attendeeId', ACTIVE).then((a) => a.length),
      AttendeeProfile.countDocuments({ completedAt: { $ne: null } }),
      AttendeeRegistration.countDocuments(ACTIVE),
      AttendeeRegistration.countDocuments({ ...ACTIVE, status: 'attended' }),
      Expo.find({ status: { $ne: 'cancelled' } }).sort({ startDate: -1 }).select('title').lean()
    ]);

    const ids = users.map((u) => u._id);
    const [profiles, regs] = await Promise.all([
      AttendeeProfile.find({ user: { $in: ids } }).lean(),
      AttendeeRegistration.find({ ...ACTIVE, attendeeId: { $in: ids } }).sort({ createdAt: -1 })
        .populate('eventId', 'title startDate endDate location').lean()
    ]);
    const prof = {}; profiles.forEach((p) => { prof[String(p.user)] = p; });
    const byUser = {}; regs.filter((r) => r.eventId).forEach((r) => { (byUser[String(r.attendeeId)] = byUser[String(r.attendeeId)] || []).push(r); });

    const rows = users.map((u) => {
      const p = prof[String(u._id)] || {};
      return {
        id: String(u._id), name: u.fullName, email: u.email, status: u.status, img: u.profileImage || '', joined: u.createdAt,
        phone: p.phone || '', city: p.city || '', organization: p.organization || '', jobTitle: p.jobTitle || '', interests: p.interests || '',
        profileDone: !!p.completedAt,
        passes: (byUser[String(u._id)] || []).map((r) => ({ code: r.ticketCode, status: r.status, title: r.eventId.title, start: r.eventId.startDate, end: r.eventId.endDate, location: r.eventId.location }))
      };
    });

    const msgs = {
      failed: { error: 'Something went wrong! Try again.' }
    };
    const m = msgs[req.query.msg] || {};
    res.render('admin/attendees', {
      rows, total, page, pages: Math.max(1, Math.ceil(total / PER_PAGE)), expos,
      filters: { q, pass, expo },
      stats: { all: totalAll, withPass, noPass: Math.max(0, totalAll - withPass), complete: completeProfiles, passes: passesCount, checkedIn },
      checkin: req.session.checkin || null, error: m.error || null
    });
    delete req.session.checkin;                      // sirf aik baar dikhao
  } catch (e) {
    console.log('Admin Attendees Error:', e);
    res.status(500).send('Could not load attendees.');
  }
};

// Gate par pass ID likho -> attendee verify + "attended" mark
exports.checkin = async (req, res) => {
  try {
    const code = clean(req.body.code).toUpperCase().replace(/^EVENTSPHERE\|/, '').slice(0, 30);
    let result;
    if (!code) result = { ok: false, text: 'Enter a pass ID.' };
    else {
      const reg = await AttendeeRegistration.findOne({ ticketCode: code, type: 'registered' })
        .populate('attendeeId', 'fullName email').populate('eventId', 'title');
      if (!reg || !reg.attendeeId || !reg.eventId) result = { ok: false, text: 'No pass found with ID ' + code + '.' };
      else if (reg.status === 'cancelled') result = { ok: false, text: 'This pass was cancelled (' + code + ').' };
      else if (reg.status === 'attended') result = { ok: true, warn: true, text: reg.attendeeId.fullName + ' is already checked in for ' + reg.eventId.title + '.' };
      else {
        reg.status = 'attended'; await reg.save();
        result = { ok: true, text: 'Checked in: ' + reg.attendeeId.fullName + ' · ' + reg.eventId.title + ' (' + code + ')' };
      }
    }
    req.session.checkin = result;
    res.redirect('/admin/attendees');
  } catch (e) {
    console.log('Check-in Error:', e);
    res.redirect('/admin/attendees?msg=failed');
  }
};