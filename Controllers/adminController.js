const User = require('../Models/Users');

function load(name) {
  try {
    const model = require('../Models/' + name);
    return typeof model?.countDocuments === 'function' ? model : null;
  } catch (error) {
    console.log(`Dashboard: Models/${name} load nahi hua:`, error.message);
    return null;
  }
}

const Event = load('Events');
const Booth = load('Booths');
const { OWNER, TAKEN, numberOf, norm } = require('../Utils/boothSchema');
const Application = load('ExhibitorApplications');
const Registration = load('AttendeeRegistrations');
const ExpoSession = load('Session');
const Feedback = load('Feedback');
const Message = load('Message');
const Conversation = load('Conversation');
const CompanyProfile = load('CompanyProfile');
const ExhibitorView = load('ExhibitorView');
const BoothPayment = load('BoothPayment');

const count = (model) => (model ? model.countDocuments() : null);

async function byStatus(model) {
  if (!model) return [];
  const rows = await model.aggregate([{ $group: { _id: '$status', total: { $sum: 1 } } }, { $sort: { total: -1 } }]);
  return rows.map((row) => ({ label: String(row._id || 'no status'), total: row.total }));
}

const latest = (model, limit = 5) => (model ? model.find().sort({ _id: -1 }).limit(limit).lean() : []);

function dailySignups(users, days = 14) {
  const list = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    list.push({
      key: date.toDateString(),
      label: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      total: 0
    });
  }
  users.forEach((item) => {
    const day = list.find((d) => d.key === new Date(item.createdAt).toDateString());
    if (day) day.total += 1;
  });
  return list;
}



async function sessionPopularity(limit, all) {
  if (!Registration || !ExpoSession) return [];
  const pipe = [
    { $match: { sessionId: { $ne: null }, status: { $ne: 'cancelled' } } },
    { $group: { _id: '$sessionId',
        registered: { $sum: { $cond: [{ $eq: ['$type', 'registered'] }, 1, 0] } },
        saved: { $sum: { $cond: [{ $eq: ['$type', 'bookmarked'] }, 1, 0] } } } },
    { $addFields: { score: { $add: [{ $multiply: ['$registered', 2] }, '$saved'] } } },
    { $sort: { score: -1, _id: 1 } }
  ];
  if (limit) pipe.push({ $limit: limit });
  let rows = await Registration.aggregate(pipe);
  if (all) {
    const have = new Set(rows.map((r) => String(r._id)));
    const rest = await ExpoSession.find({ _id: { $nin: rows.map((r) => r._id) } }).select('_id').lean();
    rest.forEach((x) => { if (!have.has(String(x._id))) rows.push({ _id: x._id, registered: 0, saved: 0, score: 0 }); });
  }
  if (!rows.length) return [];
  const sessions = await ExpoSession.find({ _id: { $in: rows.map((r) => r._id) } }).lean();
  const bySid = {}; sessions.forEach((x) => { bySid[String(x._id)] = x; });
  const events = Event ? await Event.find({ _id: { $in: [...new Set(sessions.map((x) => String(x.eventId)))] } }).select('title').lean() : [];
  const evName = {}; events.forEach((e) => { evName[String(e._id)] = e.title; });
  return rows.filter((r) => bySid[String(r._id)]).map((r) => {
    const x = bySid[String(r._id)];
    const cap = Number(x.capacity) || 0;
    return {
      title: x.title, event: evName[String(x.eventId)] || '', type: x.type || '', speaker: x.speaker || '',
      hall: x.hall || '', date: x.date, start: x.startTime, end: x.endTime, status: x.status,
      registered: r.registered, saved: r.saved, capacity: cap,
      fill: cap ? Math.min(100, Math.round(r.registered / cap * 100)) : null
    };
  });
}

async function boothTraffic(limit) {
  if (!Booth) return [];
  const booked = await Booth.find({ status: { $in: TAKEN }, [OWNER]: { $ne: null } }).lean();
  if (!booked.length) return [];
  const groups = new Map();
  booked.forEach((b) => {
    const owner = b[OWNER];
    const k = String(owner);
    if (!groups.has(k)) groups.set(k, { id: owner, booths: [], company: b.companyName || '' });
    groups.get(k).booths.push(numberOf(b));
  });
  const ids = [...groups.values()].map((g) => g.id);

  const [users, profiles, views, inq] = await Promise.all([
    User.find({ _id: { $in: ids } }).select('fullName').lean(),
    CompanyProfile ? CompanyProfile.find({ user: { $in: ids } }).select('user companyName').lean() : [],
    ExhibitorView ? ExhibitorView.aggregate([
      { $match: { exhibitor: { $in: ids } } },
      { $group: { _id: '$exhibitor', visits: { $sum: 1 }, visitors: { $addToSet: '$viewer' } } }]) : [],
    (Message && Conversation) ? Message.aggregate([
      { $lookup: { from: Conversation.collection.name, localField: 'conversation', foreignField: '_id', as: 'c' } },
      { $unwind: '$c' }, { $unwind: '$c.participants' },
      { $match: { 'c.participants': { $in: ids } } },
      { $match: { $expr: { $ne: ['$c.participants', '$sender'] } } },
      { $group: { _id: '$c.participants', inquiries: { $sum: 1 }, people: { $addToSet: '$sender' } } }]) : []
  ]);
  const nm = {}; users.forEach((u) => { nm[String(u._id)] = u.fullName; });
  const co = {}; profiles.forEach((p) => { co[String(p.user)] = p.companyName; });
  const vw = {}; views.forEach((v) => { vw[String(v._id)] = v; });
  const iq = {}; inq.forEach((v) => { iq[String(v._id)] = v; });

  const rows = [...groups.entries()].map(([k, g]) => {
    const v = vw[k] || {}, q = iq[k] || {};
    return {
      name: co[k] || g.company || nm[k] || 'Exhibitor',
      booths: g.booths.sort().join(', '),
      visitors: (v.visitors || []).length,
      views: v.visits || 0,
      inquiries: q.inquiries || 0,
      inquirers: (q.people || []).length
    };
  });
  rows.sort((a, b) => (b.views + b.inquiries * 3) - (a.views + a.inquiries * 3) || a.name.localeCompare(b.name));
  return limit ? rows.slice(0, limit) : rows;
}

async function engagement() {
  if (!Registration) return null;
  const live = { status: { $ne: 'cancelled' } };
  const [expo, sessionRegs, saves] = await Promise.all([
    Registration.countDocuments({ ...live, type: 'registered', sessionId: null }),
    Registration.countDocuments({ ...live, type: 'registered', sessionId: { $ne: null } }),
    Registration.countDocuments({ ...live, type: 'bookmarked' })
  ]);
  const visits = ExhibitorView ? await ExhibitorView.countDocuments() : 0;
  return { expo, sessionRegs, saves, visits };
}

const csvCell = (v) => {
  let t = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
};
const toCsv = (head, rows) => '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');


const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

async function floorPlan(query) {
  if (!Event || !Booth) return null;
  const events = await Event.find().sort({ startDate: -1, _id: -1 }).limit(30).select('title startDate location').lean();
  if (!events.length) return null;
  const chosen = events.find((e) => String(e._id) === String(query.event)) || events[0];
  const raw = await Booth.find({ eventId: chosen._id }).lean();
  const list = raw.map(norm).sort((a, b) => natural(a.boothNumber, b.boothNumber));
  const ownerIds = [...new Set(list.map((b) => b.bookedBy).filter(Boolean).map(String))];
  const users = ownerIds.length ? await User.find({ _id: { $in: ownerIds } }).select('fullName').lean() : [];
  const nameOf = {};
  users.forEach((u) => { nameOf[String(u._id)] = u.fullName; });
  const paid = new Set();
  if (BoothPayment && list.length) {
    const pays = await BoothPayment.find({ booth: { $in: list.map((b) => b._id) }, status: 'paid' }).select('booth').lean();
    pays.forEach((p) => paid.add(String(p.booth)));
  }
  const booths = list.map((b) => ({
    id: String(b._id),
    number: b.boothNumber,
    size: b.size,
    price: b.price,
    zone: b.zone || 'Standard',
    status: b.status,
    row: b.floorLocation || 'Hall',
    company: b.companyName || nameOf[String(b.bookedBy)] || '',
    pay: paid.has(String(b._id)) ? 'paid' : 'unpaid'
  }));
  return { events, chosen, booths };
}

exports.report = async (req, res) => {
  try {
    const kind = req.params.kind;
    let file, csv;
    if (kind === 'sessions') {
      const rows = await sessionPopularity(0, true);
      file = 'session-popularity';
      csv = toCsv(['Session', 'Expo', 'Type', 'Speaker', 'Hall', 'Date', 'Start', 'End', 'Status', 'Registered', 'Saved', 'Capacity', 'Fill %'],
        rows.map((r) => [r.title, r.event, r.type, r.speaker, r.hall, isoDay(r.date), r.start, r.end, r.status, r.registered, r.saved, r.capacity || 'Unlimited', r.fill === null ? '' : r.fill]));
    } else if (kind === 'booths') {
      const rows = await boothTraffic(0);
      file = 'booth-traffic';
      csv = toCsv(['Exhibitor', 'Booths', 'Unique visitors', 'Profile views', 'Inquiries (messages)', 'People who messaged'],
        rows.map((r) => [r.name, r.booths, r.visitors, r.views, r.inquiries, r.inquirers]));
    } else {
      return res.status(404).send('Unknown report.');
    }
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="eventsphere-' + file + '-' + new Date().toISOString().slice(0, 10) + '.csv"'
    });
    res.send(csv);
  } catch (error) {
    console.log('Report Error:', error);
    res.status(500).send('Could not build the report.');
  }
};

exports.getDashboard = async (req, res) => {
  try {
    const since = (days) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (days - 1));
      return date;
    };

    const [
      totalUsers, admins, exhibitors, attendees, active, pending, blocked, unverified,
      newThisWeek, recentUsers, signupUsers,
      events, booths, applications, registrations, sessions, feedback, messages,
      applicationStatus, boothStatus, recentEvents, recentFeedback,
      topSessions, boothRows, engage, floor
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'admin' }),
      User.countDocuments({ role: 'exhibitor' }),
      User.countDocuments({ role: 'attendee' }),
      User.countDocuments({ status: 'active' }),
      User.countDocuments({ status: 'pending' }),
      User.countDocuments({ status: 'blocked' }),
      User.countDocuments({ isVerified: { $ne: true } }),
      User.countDocuments({ createdAt: { $gte: since(7) } }),
      User.find().select('fullName email role status profileImage createdAt').sort({ createdAt: -1 }).limit(5).lean(),
      User.find({ createdAt: { $gte: since(14) } }).select('createdAt').lean(),
      count(Event), count(Booth), count(Application), count(Registration), count(ExpoSession), count(Feedback), count(Message),
      byStatus(Application), byStatus(Booth), latest(Event), latest(Feedback),
      sessionPopularity(5).catch(() => []), boothTraffic(5).catch(() => []), engagement().catch(() => null), floorPlan(req.query).catch(() => null)
    ]);

    res.render('admin/dashboard', {
      stats: { totalUsers, newThisWeek, events, booths, applications, registrations, sessions, feedback, messages },
      roles: { admins, exhibitors, attendees },
      accounts: [
        { label: 'Active', total: active },
        { label: 'Pending', total: pending },
        { label: 'Blocked', total: blocked },
        { label: 'Email not verified', total: unverified }
      ],
      signups: dailySignups(signupUsers),
      recentUsers,
      applicationStatus,
      boothStatus,
      recentEvents,
      recentFeedback,
      analytics: { topSessions, boothRows, engage },
      floor
    });
  } catch (error) {
    console.log('Dashboard Error:', error);
    res.status(500).send('Could not load the dashboard.');
  }
};