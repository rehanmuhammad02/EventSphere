const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const csrfProtect = require('../Middleware/csrfProtect');

const load = (name) => { try { return mongoose.models[name] || require('../Models/' + name); } catch (e) { return null; } };

const safeImg = (p) => (typeof p === 'string' && /^(\/|https?:\/\/)/.test(p) ? encodeURI(p).replace(/'/g, '%27') : '');

const SAMPLE_EVENTS = [
  { title: 'Pakistan Tech & AI Expo 2027', startDate: '2027-01-17', location: 'Expo Centre Karachi', theme: 'Technology & AI', bannerImage: '/assets/img/expo1.jpg' },
  { title: 'Healthcare & Bio Summit', startDate: '2027-02-12', location: 'Lahore Expo Centre', theme: 'Healthcare', bannerImage: '/assets/img/expo2.jpg' },
  { title: 'Clean Energy Fair', startDate: '2027-03-05', location: 'Islamabad', theme: 'Clean Energy', bannerImage: '/assets/img/expo3.jpg' },
  { title: 'FinNext Fintech Week', startDate: '2027-03-26', location: 'Karachi', theme: 'Fintech', bannerImage: '/assets/img/expo4.jpg' },
  { title: 'Retail World Expo', startDate: '2027-04-16', location: 'Lahore', theme: 'Retail', bannerImage: '/assets/img/expo5.jpg' }
];

const me = (req) => (req.session && req.session.user) || null;
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let _colNames = null, _colAt = 0;
async function rawCols(re) {
  try {
    const db = mongoose.connection && mongoose.connection.db;
    if (!db) return [];
    if (!_colNames || Date.now() - _colAt > 60000) { _colNames = (await db.listCollections().toArray()).map((c) => c.name); _colAt = Date.now(); }
    return _colNames.filter((n) => re.test(n)).map((n) => db.collection(n));
  } catch (e) { return []; }
}

const TAKEN_ST = ['allocated', 'booked', 'confirmed', 'paid', 'sold'];
const OWNER_KEYS = ['bookedBy', 'exhibitor', 'exhibitorId', 'allocatedTo', 'assignedTo', 'reservedBy', 'owner', 'user', 'userId'];
const EVENT_KEYS = ['eventId', 'event', 'expoId', 'expo', 'eventID'];
const normBooth = (b) => {
  const st = String(b.status || '').toLowerCase().trim();
  const ev = EVENT_KEYS.map((k) => b[k]).find(Boolean);
  return Object.assign({}, b, {
    status: TAKEN_ST.includes(st) ? 'booked' : st,
    bookedBy: OWNER_KEYS.map((k) => b[k]).find(Boolean) || null,
    eventId: ev && ev._id ? ev._id : ev,
    boothNumber: b.boothNumber || b.number || b.boothNo || b.boothNum || b.code || b.name || b.label || ''
  });
};

async function allBooths() {
  let rows = [];
  try { const M = load('Booths') || load('Booth'); if (M) rows = await M.find({}).lean(); } catch (e) {  }
  if (!rows.length) { for (const c of await rawCols(/^booths?$/i)) { try { rows = rows.concat(await c.find({}).toArray()); } catch (e) {  } } }
  return rows.map(normBooth);
}
const boothsOf = (all, idSet) => all.filter((b) => b.eventId && idSet.has(String(b.eventId)));

const SHOW_ISSUES = false;
async function homeFeedback() {
  try {
    const cols = await rawCols(/feedback|suggestion/i);
    let rows = [];
    for (const c of cols) { try { rows = rows.concat(await c.find({}).sort({ createdAt: -1 }).limit(60).toArray()); } catch (e) {  } }
    if (!rows.length) { console.log('Home feedback: collections', cols.length, '— koi document nahi mila'); return []; }
    rows.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const out = [], seen = new Set();
    for (const f of rows) {
      const type = String(f.type || f.category || f.kind || '');
      if (!SHOW_ISSUES && /^(issue|complaint|bug|problem)/i.test(type)) continue;
      if (f.featured === false) continue;
      const role = String(f.role || '').toLowerCase();
      if (role === 'admin') continue;
      const msg = String(f.message || f.comment || f.description || f.text || '').trim();
      if (msg.length < 10 || seen.has(msg)) continue; seen.add(msg);
      const rating = Number(f.rating || f.stars || 0) || 0;
      if (rating && rating < 4) continue;
      const parts = String(f.userName || f.name || '').trim().split(/\s+/).filter(Boolean);
      const name = parts.length ? parts[0] + (parts[1] ? ' ' + parts[1][0].toUpperCase() + '.' : '') : (role === 'exhibitor' ? 'Exhibitor' : 'Attendee');
      const ini = parts.length ? parts.slice(0, 2).map((w) => w[0]).join('').toUpperCase() : (role === 'exhibitor' ? 'EX' : 'AT');
      const title = f.subject || f.title || (/suggest/i.test(type) ? 'A suggestion' : 'Feedback');
      out.push({ subject: String(title).slice(0, 80), message: msg.length > 220 ? msg.slice(0, 217).trim() + '...' : msg, rating, role: role === 'exhibitor' ? 'exhibitor' : 'attendee', cat: type, name, ini });
      if (out.length >= 8) break;
    }
    return out;
  } catch (e) { console.log('Home feedback skipped:', e.message); return []; }
}

async function homeExtras() {
  const out = { companies: [], zones: [], boothsAvailable: 0, byEvent: {} };
  try {
    const Event = load('Events');
    if (!Event) return out;
    const evs = await Event.find({ status: { $ne: 'cancelled' } }).sort({ startDate: 1 }).select('title startDate endDate status location bannerImage').lean();
    const all = boothsOf(await allBooths(), new Set(evs.map((e) => String(e._id))));
    const live = new Set(evs.filter((e) => stateOf(e) !== 'ended').map((e) => String(e._id)));
    const zs = {};
    all.forEach((b) => {
      const k = String(b.eventId), e = out.byEvent[k] || (out.byEvent[k] = { available: 0, total: 0 });
      e.total++;
      if (b.status === 'available') e.available++;
      if (!live.has(k)) return;
      const z = b.zone || 'Standard', o = zs[z] || (zs[z] = { zone: z, total: 0, available: 0, min: 0 });
      o.total++;
      if (b.status === 'available') {
        o.available++; out.boothsAvailable++;
        if (b.price > 0 && (!o.min || b.price < o.min)) o.min = b.price;
      }
    });
    out.zones = ['Standard', 'Premium', 'Corner', 'VIP'].map((z) => zs[z]).filter(Boolean);
    const list = await directoryData(evs, all);
    out.companies = list.sort((a, b) => b.booths.length - a.booths.length || a.name.localeCompare(b.name)).slice(0, 16)
      .map((c) => ({ id: c.id, name: c.name, logo: c.logo, initials: c.initials, category: c.category, city: c.city, booths: c.booths.length }));
    out.companyTotal = list.length;
  } catch (e) { console.log('Home extras skipped:', e.message); }
  return out;
}

async function homeData() {
  const Event = load('Events'), User = load('Users'), Session = load('Session');
  const extras = await homeExtras();
  let upcomingEvents = [], stats = { events: 0, exhibitors: extras.companyTotal || 0, attendees: 0, sessions: 0, booths: extras.boothsAvailable };
  try {
    if (Event) {
      const rows = await Event.find({ status: { $in: ['upcoming', 'ongoing'] } })
        .sort({ startDate: 1 }).limit(8).select('title startDate location theme bannerImage').lean();
      upcomingEvents = rows.map((e) => {
        const bt = extras.byEvent[String(e._id)];
        return { id: String(e._id), title: e.title, startDate: e.startDate, location: e.location, theme: e.theme, bannerImage: safeImg(e.bannerImage), boothsLeft: bt ? bt.available : null };
      });
      stats.events = await Event.countDocuments({ status: { $ne: 'cancelled' } });
    }
  } catch (e) { console.log('Home events skipped:', e.message); }
  try {
    if (User) stats.attendees = await User.countDocuments({ role: 'attendee' });
    if (Session) stats.sessions = await Session.countDocuments({ status: 'scheduled' });
  } catch (e) { console.log('Home stats skipped:', e.message); }
  const list = upcomingEvents.length ? upcomingEvents : SAMPLE_EVENTS;
  return { upcomingEvents: list, sample: !upcomingEvents.length, stats, feedbacks: await homeFeedback(), homeCompanies: extras.companies, homeZones: extras.zones };
}

router.get('/', async (req, res) => {
  const data = await homeData();
  res.render('website/index', Object.assign({
    title: 'EventSphere | Find the right expo, book the perfect booth',
    user: (req.session && req.session.user) || null
  }, data));
});

router.get('/home', (req, res) => res.redirect(301, '/'));

router.get('/services', async (req, res) => {
  const svStats = { expos: 0, exhibitors: 0, booths: 0, sessions: 0 };
  try {
    const Event = load('Events'), Sess = load('Session');
    if (Event) svStats.expos = await Event.countDocuments({ status: { $ne: 'cancelled' } });
    if (Sess) svStats.sessions = await Sess.countDocuments({ status: { $ne: 'cancelled' } });
    svStats.booths = (await allBooths()).length;
    for (const c of await rawCols(/application/i)) { try { svStats.exhibitors += await c.countDocuments({ status: 'approved' }); } catch (e) {  } }
  } catch (e) { console.log('Services stats skipped:', e.message); }
  res.render('website/services', {
    title: 'Services | EventSphere', desc: 'Expo and booth management, exhibitor applications, floor plan, sessions, QR entry pass, messaging and analytics.', user: me(req), svStats
  });
});

const stateOf = (e) => {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const s = e.startDate ? new Date(e.startDate) : null, en = e.endDate ? new Date(e.endDate) : s;
  if (e.status === 'completed' || (en && en < now)) return 'ended';
  if (e.status === 'ongoing' || (s && s <= now && en && en >= now)) return 'live';
  return 'upcoming';
};

router.get('/work', async (req, res) => {
  const PER = 12;
  const q = String(req.query.q || '').trim().slice(0, 60);
  const status = ['upcoming', 'live', 'ended'].includes(req.query.status) ? req.query.status : 'all';
  let page = Math.max(1, parseInt(req.query.page, 10) || 1);
  let rows = [];
  try {
    const Event = load('Events');
    if (Event) {
      const f = { status: { $ne: 'cancelled' } };
      if (q) { const r = new RegExp(esc(q), 'i'); f.$or = [{ title: r }, { theme: r }, { location: r }]; }
      rows = (await Event.find(f).sort({ startDate: 1 }).select('title theme location startDate endDate bannerImage status').lean())
        .map((e) => Object.assign({}, e, { bannerImage: safeImg(e.bannerImage), state: stateOf(e) }));
    }
  } catch (e) { console.log('Work page skipped:', e.message); }
  const counts = { all: rows.length, upcoming: 0, live: 0, ended: 0 };
  rows.forEach((e) => { if (counts[e.state] !== undefined) counts[e.state] += 1; });
  if (status !== 'all') rows = rows.filter((e) => e.state === status);
  const total = rows.length, pages = Math.max(1, Math.ceil(total / PER));
  if (page > pages) page = pages;
  res.render('website/work', {
    title: 'Expos | EventSphere', desc: 'Search upcoming and live expos and trade shows.', user: me(req),
    q, status, page, pages, total, counts, events: rows.slice((page - 1) * PER, page * PER)
  });
});

router.get('/about', async (req, res) => {
  const { stats } = await homeData();
  res.render('website/about', { title: 'About | EventSphere', desc: 'EventSphere connects organizers, exhibitors and attendees on one secure expo platform.', user: me(req), stats });
});

const hits = new Map();
const limited = (ip) => {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > 5;
};
const contactView = (req, res, extra) => res.render('website/contact', Object.assign({
  title: 'Contact | EventSphere', desc: 'Contact the EventSphere team for support or feedback.', user: me(req),
  supportEmail: process.env.SUPPORT_EMAIL || '', supportPhone: process.env.SUPPORT_PHONE || '', supportAddress: process.env.SUPPORT_ADDRESS || '', sent: req.query.sent === '1', error: '', form: {}
}, extra));

router.get('/contact', csrfProtect, (req, res) => contactView(req, res));

router.post('/contact', csrfProtect, async (req, res) => {
  const b = req.body || {};
  const form = { name: String(b.name || '').trim().slice(0, 80), email: String(b.email || '').trim().slice(0, 120), topic: String(b.topic || '').slice(0, 60), message: String(b.message || '').trim().slice(0, 2000) };
  if (b.website) return res.redirect('/contact?sent=1');
  if (!form.name || !/^\S+@\S+\.\S+$/.test(form.email) || form.message.length < 10)
    { res.status(400); return contactView(req, res, { error: 'Please enter your name, a valid email and a message of at least 10 characters.', form }); }
  if (limited(req.ip)) return contactView(req, res, { error: 'Too many messages. Please try again in a few minutes.', form });
  try {
    const M = load('ContactMessage');
    await M.create(Object.assign({}, form, { ip: req.ip, user: (me(req) && (me(req).id || me(req)._id)) || null }));
    try { await require('../Utils/notify').notifyRole('admin', { title: 'New contact message', message: form.name + ': ' + form.topic, link: '/admin/dashboard', type: 'feedback' }); } catch (e) {  }
    res.redirect('/contact?sent=1');
  } catch (e) {
    console.log('Contact save failed:', e.message);
    contactView(req, res, { error: 'Sorry, we could not send your message. Please try again.', form });
  }
});

const isId = (s) => mongoose.Types.ObjectId.isValid(String(s || ''));
const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : '');
const initialsOf = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const splitTags = (s) => String(s || '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 4);

async function companiesFromBooths(booths, eventsById) {
  const ids = [...new Set(booths.filter((b) => b.status === 'booked' && b.bookedBy).map((b) => String(b.bookedBy)))];
  const CP = load('CompanyProfile'), U = load('Users');
  const prof = {}, usr = {};
  if (ids.length) {
    try { if (CP) (await CP.find({ user: { $in: ids } }).lean()).forEach((p) => { prof[String(p.user)] = p; }); } catch (e) {  }
    try { if (U) (await U.find({ _id: { $in: ids } }).select('fullName profileImage status').lean()).forEach((u) => { usr[String(u._id)] = u; }); } catch (e) {  }
  }
  const map = {};
  booths.forEach((b) => {
    if (b.status !== 'booked' || !b.bookedBy) return;
    const id = String(b.bookedBy), p = prof[id] || {}, u = usr[id] || {};
    if (u.status === 'blocked') return;
    const ev = (eventsById && eventsById[String(b.eventId)]) || {};
    const c = map[id] || (map[id] = {
      id, name: p.companyName || b.companyName || u.fullName || 'Exhibitor',
      logo: safeImg(p.logo || u.profileImage || ''), category: p.category || '', tagline: p.tagline || '',
      about: p.description || '', city: p.city || '', website: safeUrl(p.website), tags: splitTags(p.products), booths: [], expos: []
    });
    if (b.showcasedProducts) splitTags(b.showcasedProducts).forEach((t) => { if (c.tags.length < 4 && !c.tags.includes(t)) c.tags.push(t); });
    c.booths.push({ no: b.boothNumber, zone: b.zone || 'Standard', expo: ev.title || '', expoId: ev._id ? String(ev._id) : '' });
    if (ev.title && !c.expos.some((x) => x.id === String(ev._id))) c.expos.push({ id: String(ev._id), title: ev.title });
  });
  return Object.values(map).map((c) => Object.assign(c, { initials: initialsOf(c.name) })).sort((a, b) => a.name.localeCompare(b.name));
}

router.get('/expos/:id', async (req, res) => {
  try {
    const Event = load('Events'), Booth = load('Booths'), Session = load('Session');
    if (!Event || !isId(req.params.id)) return res.redirect('/work');
    const ev = await Event.findById(req.params.id).lean();
    if (!ev || ev.status === 'cancelled') return res.redirect('/work');
    ev.bannerImage = safeImg(ev.bannerImage); ev.state = stateOf(ev);

    let sessions = [], booths = [];
    try { if (Session) sessions = await Session.find({ eventId: ev._id, status: 'scheduled' }).sort({ date: 1, startTime: 1 }).limit(60).lean(); } catch (e) { console.log('Expo sessions skipped:', e.message); }
    try { booths = boothsOf(await allBooths(), new Set([String(ev._id)])).sort((a, b) => nat(a.boothNumber, b.boothNumber)); } catch (e) { console.log('Expo booths skipped:', e.message); }

    const companies = (await directoryData([ev], booths)).filter((c) => c.booths.some((b) => b.status === 'booked'));
    const byUser = {}; companies.forEach((c) => { byUser[c.id] = c; });
    const isBooked = (b) => b.status === 'booked' && b.bookedBy;
    const tiles = booths.slice(0, 200).map((b) => ({
      id: String(b._id || ''), row: b.floorLocation || 'Hall', no: b.boothNumber, zone: b.zone || 'Standard', size: b.size || '', price: b.price || 0,
      status: isBooked(b) ? 'booked' : (b.status === 'reserved' ? 'reserved' : 'available'),
      company: isBooked(b) ? ((byUser[String(b.bookedBy)] || {}).name || b.companyName || 'Exhibitor') : ''
    }));
    const available = booths.filter((b) => b.status === 'available').length;
    const prices = booths.filter((b) => b.status === 'available' && b.price > 0).map((b) => b.price);
    res.render('website/expo', {
      title: ev.title + ' | EventSphere', desc: (ev.description || '').slice(0, 150) || 'Expo details, schedule and booths.',
      user: me(req), ev, sessions, tiles, companies: companies.slice(0, 12),
      stats: { sessions: sessions.length, exhibitors: companies.length, booths: booths.length || ev.totalBooths || 0, available, from: prices.length ? Math.min.apply(null, prices) : 0 }
    });
  } catch (e) { console.log('Expo page error:', e.message); res.redirect('/work'); }
});

const cap = (x) => String(x || '').trim().replace(/\b\w/g, (m) => m.toUpperCase());

async function directoryData(evs, booths) {
  const byId = {}; evs.forEach((e) => { byId[String(e._id)] = e; });
  const apps = [];
  for (const c of await rawCols(/application/i)) {
    try { apps.push(...(await c.find({ status: 'approved' }).toArray())); } catch (e) {  }
  }
  const ids = [...new Set([].concat(apps.map((a) => a.exhibitorId || a.user || a.userId).filter(Boolean).map(String), booths.filter((b) => (b.status === 'booked' || b.status === 'reserved') && b.bookedBy).map((b) => String(b.bookedBy))))];
  const CP = load('CompanyProfile'), U = load('Users');
  const prof = {}, usr = {};
  if (ids.length) {
    try { if (CP) (await CP.find({ user: { $in: ids } }).lean()).forEach((p) => { prof[String(p.user)] = p; }); } catch (e) {  }
    try { if (U) (await U.find({ _id: { $in: ids } }).select('fullName profileImage status').lean()).forEach((u) => { usr[String(u._id)] = u; }); } catch (e) {  }
  }
  const appBy = {}; apps.forEach((a) => { const k = String(a.exhibitorId || a.user || a.userId || ''); if (k && !appBy[k]) appBy[k] = a; });
  let list = [];
  ids.forEach((id) => {
    const a = appBy[id] || {}, p = prof[id] || {}, u = usr[id] || {};
    if (u.status === 'blocked') return;
    const mine = booths.filter((b) => (b.status === 'booked' || b.status === 'reserved') && b.bookedBy && String(b.bookedBy) === id);
    const tags = String(a.products || p.products || '').split(/[,;\n]+/).map((x) => x.trim().replace(/^and\s+/i, '')).filter(Boolean).slice(0, 4);
    const all = String(a.products || p.products || '').split(/[,;\n]+/).map((x) => x.trim().replace(/^and\s+/i, '')).filter(Boolean).slice(0, 8);
    list.push({
      id, name: a.companyName || p.companyName || (mine[0] && mine[0].companyName) || u.fullName || 'Exhibitor',
      logo: safeImg(a.companyLogo || p.logo || u.profileImage || ''), category: a.category || p.category || '',
      tagline: p.tagline || '', about: a.description || p.description || '', products: all, tags,
      city: cap(a.city || p.city), website: safeUrl(a.website || p.website),
      email: String(a.contactEmail || p.contactEmail || '').trim(), phone: String(a.phone || p.phone || '').trim(),
      since: a.updatedAt || a.createdAt || null, approved: !!appBy[id],
      booths: mine.map((b) => { const ev = byId[String(b.eventId)] || {}; return { no: b.boothNumber, zone: b.zone || 'Standard', size: b.size || '', floor: b.floorLocation || '', status: b.status, expo: ev.title || '', expoId: ev._id ? String(ev._id) : '' }; }).sort((x, y) => nat(x.no, y.no)),
      initials: initialsOf(a.companyName || p.companyName || u.fullName)
    });
  });
  const seenCo = {}, uniq = [];
  list.forEach((c) => {
    const k = String(c.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!k || !seenCo[k]) { if (k) seenCo[k] = c; uniq.push(c); return; }
    const f = seenCo[k];
    c.booths.forEach((b) => { if (!f.booths.some((x) => x.no === b.no && x.expoId === b.expoId)) f.booths.push(b); });
    ['logo', 'category', 'tagline', 'about', 'city', 'website', 'email', 'phone'].forEach((key) => { if (!f[key] && c[key]) f[key] = c[key]; });
    if (!f.products.length) { f.products = c.products; f.tags = c.tags; }
  });
  list = uniq;
  list.forEach((c) => {
    c.expos = [];
    c.booths.forEach((b) => {
      if (!b.expoId) return;
      let x = c.expos.find((y) => y.id === b.expoId);
      if (!x) { const ev = byId[b.expoId] || {}; x = { id: b.expoId, title: b.expo, location: ev.location || '', startDate: ev.startDate || null, endDate: ev.endDate || null, banner: safeImg(ev.bannerImage), state: stateOf(ev), booths: [] }; c.expos.push(x); }
      x.booths.push({ no: b.no, zone: b.zone, size: b.size, floor: b.floor, status: b.status });
    });
  });
  return list;
}

router.get('/exhibitors', async (req, res) => {
  const s = (k, n) => String(req.query[k] || '').trim().slice(0, n || 60);
  const q = s('q'), cat = s('cat'), expo = s('expo'), zone = s('zone'), city = s('city'), has = s('has'), sort = s('sort');
  let list = [], expoOpts = [], zoneOpts = [], stats = { total: 0, available: 0, booked: 0, reserved: 0 };
  try {
    const Event = load('Events'), Booth = load('Booths');
    if (Event && Booth) {
      const evs = (await Event.find({ status: { $ne: 'cancelled' } }).sort({ startDate: 1 }).select('title startDate endDate status').lean());
      const booths = boothsOf(await allBooths(), new Set(evs.map((e) => String(e._id))));
      list = await directoryData(evs, booths);
      const live = new Set(evs.filter((e) => stateOf(e) !== 'ended').map((e) => String(e._id)));
      const per = {}, zs = {};
      booths.forEach((b) => {
        const k = String(b.eventId), p = per[k] || (per[k] = { total: 0, available: 0, booked: 0 });
        p.total++; if (b.status === 'booked') p.booked++; else if (b.status === 'available') p.available++;
        zs[b.zone || 'Standard'] = true;
        if (!live.has(k)) return;
        stats.total++; if (b.status === 'booked') stats.booked++; else if (b.status === 'reserved') stats.reserved++; else if (b.status === 'available') stats.available++;
      });
      expoOpts = evs.filter((e) => per[String(e._id)]).map((e) => Object.assign({ id: String(e._id), title: e.title, state: stateOf(e) }, per[String(e._id)]));
      zoneOpts = ['Standard', 'Premium', 'Corner', 'VIP'];
    }
  } catch (e) { console.log('Exhibitors page skipped:', e.message); }
  const counts = {}; list.forEach((c) => { if (c.category) counts[c.category] = (counts[c.category] || 0) + 1; });
  const cats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 8);
  const cityOpts = [...new Set(list.map((c) => c.city).filter(Boolean))].sort();
  const total = list.length;
  if (cat) list = list.filter((c) => c.category === cat);
  if (city) list = list.filter((c) => c.city === city);
  if (expo) list = list.filter((c) => c.booths.some((b) => b.expoId === expo));
  if (zone) list = list.filter((c) => c.booths.some((b) => b.zone === zone));
  if (has === 'booked') list = list.filter((c) => c.booths.some((b) => b.status === 'booked'));
  if (has === 'none') list = list.filter((c) => !c.booths.length);
  if (q) { const r = new RegExp(esc(q), 'i'); list = list.filter((c) => r.test(c.name) || r.test(c.category) || r.test(c.tagline) || r.test(c.about) || r.test(c.city) || c.products.some((t) => r.test(t))); }
  if (sort === 'booths') list.sort((a, b) => b.booths.length - a.booths.length || a.name.localeCompare(b.name));
  else if (sort === 'new') list.sort((a, b) => new Date(b.since || 0) - new Date(a.since || 0));
  else list.sort((a, b) => a.name.localeCompare(b.name));
  res.render('website/exhibitors', {
    title: 'Exhibitors | EventSphere', desc: 'Browse approved exhibitors, their products and booths.', user: me(req),
    q, cat, expo, zone, city, has, sort, cats, cityOpts, expoOpts, zoneOpts, stats, total, companies: list
  });
});

router.get('/pricing', async (req, res) => {
  const ZONES = ['Standard', 'Premium', 'Corner', 'VIP'];
  let zones = ZONES.map((z) => ({ zone: z, total: 0, available: 0, booked: 0, min: 0, max: 0, sizes: [] }));
  let expos = [];
  try {
    const Event = load('Events'), Booth = load('Booths');
    if (Event && Booth) {
      const evs = (await Event.find({ status: { $ne: 'cancelled' } }).sort({ startDate: 1 }).select('title startDate endDate status location').lean())
        .filter((e) => stateOf(e) !== 'ended');
      const booths = boothsOf(await allBooths(), new Set(evs.map((e) => String(e._id))));
      const per = {};
      booths.forEach((b) => {
        const z = zones.find((x) => x.zone === (b.zone || 'Standard')) || zones[0];
        z.total++; if (b.status === 'available') z.available++; if (b.status === 'booked') z.booked++;
        if (b.price > 0) { z.min = z.min ? Math.min(z.min, b.price) : b.price; z.max = Math.max(z.max, b.price); }
        if (b.size && !z.sizes.includes(b.size) && z.sizes.length < 3) z.sizes.push(b.size);
        const k = String(b.eventId), p = per[k] || (per[k] = { total: 0, available: 0, booked: 0, from: 0 });
        p.total++; if (b.status === 'available') p.available++; if (b.status === 'booked') p.booked++;
        if (b.price > 0 && b.status === 'available') p.from = p.from ? Math.min(p.from, b.price) : b.price;
      });
      expos = evs.map((e) => Object.assign({ id: String(e._id), title: e.title, location: e.location, startDate: e.startDate, state: stateOf(e) }, per[String(e._id)] || { total: 0, available: 0, booked: 0, from: 0 }));
    }
  } catch (e) { console.log('Pricing page skipped:', e.message); }
  res.render('website/pricing', {
    title: 'Booth pricing | EventSphere', desc: 'Booth zones, prices and live availability for every upcoming expo.', user: me(req),
    zones, expos, hasData: zones.some((z) => z.total > 0)
  });
});

router.get('/guide', (req, res) => res.render('website/guide', {
  title: 'User guide | EventSphere', desc: 'Step-by-step guides for attendees, exhibitors and organizers.', user: me(req), tab: ['attendee', 'exhibitor', 'organizer'].includes(req.query.role) ? req.query.role : 'attendee'
}));

module.exports = router;