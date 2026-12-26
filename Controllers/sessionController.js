const mongoose = require('mongoose');
const Event = require('../Models/Events');
const Session = require('../Models/Session');
const { notify } = require('../Utils/notify');
let AttendeeRegistration = null;
try { AttendeeRegistration = require('../Utils/eventPass').AttendeeRegistration; } catch (e) { /* optional */ }

const TYPES = Session.TYPES;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MESSAGES = {
  created: { success: 'Session added.' },
  updated: { success: 'Session updated.' },
  deleted: { success: 'Session deleted.' },
  cancelled: { success: 'Session cancelled.' },
  restored: { success: 'Session restored.' },
  noevent: { error: 'Create an event first, then add its sessions.' },
  notfound: { error: 'Session not found.' },
  failed: { error: 'Something went wrong! Try again.' }
};

const clean = (v) => String(v || '').trim();
const toDate = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return null;
  const d = new Date(v + 'T00:00:00.000Z');
  return isNaN(d) ? null : d;
};
const inputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
async function notifyAttendees(session, message) {
  try {
    if (!AttendeeRegistration || !session) return;
    const rows = await AttendeeRegistration.find({ sessionId: session._id, status: { $ne: 'cancelled' } }).select('attendeeId').lean();
    const ids = [...new Set(rows.map((r) => String(r.attendeeId)))];
    await Promise.all(ids.map((id) => notify(id, { title: 'Session update', message, link: '/attendee/expos/' + session.eventId + '?tab=schedule#s-' + session._id, type: 'session' })));
  } catch (e) { console.log('Session notify skipped:', e.message); }
}
const back = (res, eventId, msg) => res.redirect('/admin/sessions?event=' + eventId + '&msg=' + msg);

/* ---------- Page ---------- */
async function renderPage(req, res, { eventId = req.query.event, form = null, success = null, error = null } = {}) {
  const events = await Event.find().select('title location startDate endDate').sort({ startDate: -1 }).lean();
  const chosen = events.find((e) => String(e._id) === String(eventId)) || events[0] || null;

  let all = [];
  if (chosen) all = await Session.find({ eventId: chosen._id }).sort({ date: 1, startTime: 1 }).lean();

  const type = TYPES.includes(req.query.type) ? req.query.type : 'all';
  const shown = type === 'all' ? all : all.filter((s) => s.type === type);

  const days = [];
  shown.forEach((s) => {
    const key = inputDate(s.date);
    let day = days.find((d) => d.key === key);
    if (!day) days.push((day = { key, date: s.date, items: [] }));
    day.items.push(s);
  });

  const typeCounts = { all: all.length };
  TYPES.forEach((t) => { typeCounts[t] = all.filter((s) => s.type === t).length; });

  const stats = {
    total: all.length,
    days: new Set(all.map((s) => inputDate(s.date))).size,
    speakers: new Set(all.filter((s) => s.speaker).map((s) => s.speaker.toLowerCase())).size,
    halls: new Set(all.map((s) => s.hall.toLowerCase())).size,
    cancelled: all.filter((s) => s.status === 'cancelled').length
  };
  const halls = [...new Set(all.map((s) => s.hall))].sort();

  res.render('admin/sessions', {
    events, chosen, days, type, typeCounts, stats, halls, types: TYPES, form, inputDate,
    success: success || (MESSAGES[req.query.msg] || {}).success || null,
    error: error || (MESSAGES[req.query.msg] || {}).error || null
  });
}

exports.index = async (req, res) => {
  try {
    await renderPage(req, res);
  } catch (error) {
    console.log('Sessions Page Error:', error);
    res.status(500).send('Could not load sessions.');
  }
};

/* ---------- Validation ---------- */
function readForm(body, event) {
  const v = {
    title: clean(body.title),
    type: clean(body.type) || 'talk',
    speaker: clean(body.speaker),
    hall: clean(body.hall),
    date: clean(body.date),
    startTime: clean(body.startTime),
    endTime: clean(body.endTime),
    capacity: clean(body.capacity) || '0',
    description: clean(body.description),
    cancelled: body.cancelled === '1'
  };
  const date = toDate(v.date);
  let problem = null;
  if (v.title.length < 3 || v.title.length > 120) problem = 'Session title must be 3 to 120 characters.';
  else if (!TYPES.includes(v.type)) problem = 'Please choose a session type.';
  else if (v.speaker.length > 80) problem = 'Speaker name must be 80 characters or less.';
  else if (!v.hall || v.hall.length > 60) problem = 'Please enter the hall / room.';
  else if (!date) problem = 'Please choose a valid date.';
  else if (date < new Date(event.startDate) || date > new Date(event.endDate)) problem = 'Date must be within the event days.';
  else if (!TIME_RE.test(v.startTime) || !TIME_RE.test(v.endTime)) problem = 'Please choose a start and end time.';
  else if (v.endTime <= v.startTime) problem = 'End time must be after the start time.';
  else if (!/^\d+$/.test(v.capacity) || Number(v.capacity) > 100000) problem = 'Capacity must be a number (0 means unlimited).';
  else if (v.description.length > 600) problem = 'Description must be 600 characters or less.';
  return { v, date, problem };
}

async function clash(event, v, date, ignoreId) {
  const query = {
    eventId: event._id, date, status: 'scheduled',
    startTime: { $lt: v.endTime }, endTime: { $gt: v.startTime }
  };
  if (ignoreId) query._id = { $ne: ignoreId };
  const others = await Session.find(query).select('title hall startTime endTime').lean();
  return others.find((s) => s.hall.toLowerCase() === v.hall.toLowerCase()) || null;
}

const toDoc = (v, date) => ({
  title: v.title, type: v.type, speaker: v.speaker, hall: v.hall, date,
  startTime: v.startTime, endTime: v.endTime, description: v.description,
  capacity: Number(v.capacity), status: v.cancelled ? 'cancelled' : 'scheduled'
});

async function eventFrom(req, res) {
  const id = req.body.eventId || req.body.event;
  if (mongoose.isValidObjectId(id)) {
    const event = await Event.findById(id).select('title startDate endDate');
    if (event) return event;
  }
  const fallback = await Event.findOne().sort({ startDate: -1 }).select('title startDate endDate');
  if (!fallback) {
    res.redirect('/admin/sessions?msg=noevent');
    return null;
  }
  return fallback;
}

/* ---------- Create ---------- */
exports.create = async (req, res) => {
  try {
    const event = await eventFrom(req, res);
    if (!event) return;
    const { v, date, problem } = readForm(req.body, event);
    const fail = (error) => renderPage(req, res, { eventId: event._id, form: { id: '', values: v, error } });
    if (problem) return await fail(problem);

    if (!v.cancelled) {
      const other = await clash(event, v, date);
      if (other) return await fail(`${other.hall} is already booked ${other.startTime} to ${other.endTime} ("${other.title}").`);
    }
    await Session.create({
      eventId: event._id,
      ...toDoc(v, date),
      createdBy: req.session?.user?._id
    });
    back(res, event._id, 'created');
  } catch (error) {
    console.log('Create Session Error:', error);
    res.redirect('/admin/sessions?msg=failed');
  }
};

/* ---------- Update ---------- */
exports.update = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.redirect('/admin/sessions?msg=notfound');
    const session = await Session.findById(req.params.id);
    if (!session) return res.redirect('/admin/sessions?msg=notfound');

    const event = await Event.findById(session.eventId).select('title startDate endDate');
    if (!event) return res.redirect('/admin/sessions?msg=noevent');

    const { v, date, problem } = readForm(req.body, event);
    const fail = (error) => renderPage(req, res, { eventId: event._id, form: { id: String(session._id), values: v, error } });
    if (problem) return await fail(problem);

    if (!v.cancelled) {
      const other = await clash(event, v, date, session._id);
      if (other) return await fail(`${other.hall} is already booked ${other.startTime} to ${other.endTime} ("${other.title}").`);
    }
    session.set(toDoc(v, date));
    await session.save();
    await notifyAttendees(session, `Session "${session.title}" has been updated. Please check the new schedule.`);
    back(res, event._id, 'updated');
  } catch (error) {
    console.log('Update Session Error:', error);
    res.redirect('/admin/sessions?msg=failed');
  }
};

/* ---------- Delete ---------- */
exports.remove = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.redirect('/admin/sessions?msg=notfound');
    const session = await Session.findByIdAndDelete(req.params.id);
    if (!session) return res.redirect('/admin/sessions?msg=notfound');
    await notifyAttendees(session, `Session "${session.title}" has been removed.`);
    back(res, session.eventId, 'deleted');
  } catch (error) {
    console.log('Delete Session Error:', error);
    res.redirect('/admin/sessions?msg=failed');
  }
};

/* ---------- Cancel / restore (toggle) ---------- */
exports.cancel = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.redirect('/admin/sessions?msg=notfound');
    const session = await Session.findById(req.params.id);
    if (!session) return res.redirect('/admin/sessions?msg=notfound');
    const was = session.status;
    session.status = was === 'cancelled' ? 'scheduled' : 'cancelled';
    await session.save();
    if (session.status === 'cancelled') await notifyAttendees(session, `Session "${session.title}" has been cancelled.`);
    back(res, session.eventId, was === 'cancelled' ? 'restored' : 'cancelled');
  } catch (error) {
    console.log('Cancel Session Error:', error);
    res.redirect('/admin/sessions?msg=failed');
  }
};

exports.adminList = exports.index;