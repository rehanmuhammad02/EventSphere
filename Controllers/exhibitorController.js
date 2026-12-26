const path = require('path');
const fs = require('fs');
const multer = require('multer');
const ExhibitorApplication = require('../Models/ExhibitorApplications');
const Expo = require('../Models/Events');
const Booth = require('../Models/Booths');
let BoothPayment = null;
try { BoothPayment = require('../Models/BoothPayment'); } catch (e) { BoothPayment = null; }
const { notifyRole } = require('../Utils/notify');

const uploadDir = path.join(__dirname, '..', 'uploads', 'applications');
fs.mkdirSync(uploadDir, { recursive: true });

const allowed = {
  companyLogo: ['.png', '.jpg', '.jpeg', '.webp'],
  document: ['.pdf', '.doc', '.docx']
};

exports.upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) =>
      cb(null, Date.now() + '-' + Math.round(Math.random() * 1e6) + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: 5 * 1024 * 1024 }, 
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, (allowed[file.fieldname] || []).includes(ext));
  }
}).fields([{ name: 'companyLogo', maxCount: 1 }, { name: 'document', maxCount: 1 }]);

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());
const myId = (req) => req.session.user._id || req.session.user.id;

const REQUIRED = ['companyName', 'category', 'products', 'description',
                  'contactEmail', 'phone', 'city'];

const nameKey = (v) => clean(v).toLowerCase().replace(/[^a-z0-9]+/g, '');

async function companyTaken(req, name) {
  const key = nameKey(name);
  if (!key) return false;
  const others = await ExhibitorApplication.find({ exhibitorId: { $ne: myId(req) }, status: { $in: ['pending', 'approved'] } }).select('companyName').lean();
  return others.some((o) => nameKey(o.companyName) === key);
}

exports.companyTaken = companyTaken;
exports.nameKey = nameKey;

exports.hasMissing = (b) => REQUIRED.some((k) => !clean(b[k]));

exports.buildData = (b, files) => {
  files = files || {};
  let website = clean(b.website);
  if (website && !/^https?:\/\//i.test(website)) website = 'https://' + website;

  const data = {
    companyName: clean(b.companyName),
    category: clean(b.category),
    products: clean(b.products),
    description: clean(b.description),
    website: website,
    contactEmail: clean(b.contactEmail),
    phone: clean(b.phone),
    city: clean(b.city)
  };

  if (files.companyLogo) data.companyLogo = '/uploads/applications/' + files.companyLogo[0].filename;
  if (files.document) data.documentUrl = '/uploads/applications/' + files.document[0].filename;
  return data;
};

async function renderDashboard(req, res, extra) {
  extra = extra || {};
  const [events, apps, booths] = await Promise.all([
    Expo.find().lean(),
    ExhibitorApplication.find({ exhibitorId: myId(req) }).sort({ createdAt: -1 }).lean(),
    Booth.find({ exhibitor: myId(req), status: { $in: ['reserved', 'allocated'] } }).sort({ updatedAt: -1 }).lean()
  ]);

  const byId = {};
  events.forEach((e) => { byId[String(e._id)] = e; });
  const titleOf = (e) => (e ? (e.title || e.name || e.eventName || 'Untitled') : 'Event removed');

  const applications = apps.map((a) =>
    Object.assign({}, a, { eventTitle: a.eventId ? titleOf(byId[String(a.eventId)]) : 'General profile' })
  );
  const payMap = {};
  if (BoothPayment) {
    try {
      const pays = await BoothPayment.find({ exhibitor: myId(req), status: { $in: ['pending', 'paid'] } }).sort({ createdAt: 1 }).lean();
      pays.forEach((p) => {
        const k = String(p.booth);
        if (payMap[k] && payMap[k].status === 'paid' && p.status !== 'paid') return;
        payMap[k] = { status: p.status, orderId: p.orderId, receiptNo: p.receiptNo || '' };
      });
    } catch (err) {
      console.log('Exhibitor payments skipped:', err.message);
    }
  }
  const myBooths = booths.map((b) =>
    Object.assign({}, b, {
      eventTitle: byId[String(b.event)] ? titleOf(byId[String(b.event)]) : 'Event',
      pay: payMap[String(b._id)] ? payMap[String(b._id)].status : '',
      orderId: payMap[String(b._id)] ? payMap[String(b._id)].orderId : '',
      receiptNo: payMap[String(b._id)] ? payMap[String(b._id)].receiptNo : ''
    })
  );

  let floor = null;
  try {
    const approved = applications.find((a) => a.status === 'approved' && a.eventId);
    const wanted = String(req.query.event || (approved && approved.eventId) || (booths[0] && (booths[0].event || booths[0].eventId)) || '');
    const chosen = events.find((e) => String(e._id) === wanted) || events.slice().sort((a, b) => new Date(b.startDate || 0) - new Date(a.startDate || 0))[0];
    if (chosen) {
      const list = await Booth.find({ $or: [{ event: chosen._id }, { eventId: chosen._id }] }).lean();
      const me = String(myId(req));
      const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
      const numOf = (b) => b.number || b.boothNumber || b.boothNo || b.label || '';
      const ownerOf = (b) => String(b.exhibitor || b.bookedBy || b.reservedBy || '');
      list.sort((a, b) => natural(numOf(a), numOf(b)));
      floor = {
        events: events.map((e) => ({ _id: String(e._id), title: titleOf(e) })),
        chosen: { _id: String(chosen._id), title: titleOf(chosen) },
        booths: list.map((b) => {
          const num = String(numOf(b));
          const prefix = (num.match(/^[A-Za-z]+/) || [''])[0];
          return {
            id: String(b._id),
            number: num,
            size: b.size,
            price: b.price,
            zone: b.zone || 'Standard',
            status: b.status,
            row: b.floorLocation || (prefix ? 'Row ' + prefix : 'Hall'),
            company: b.company || b.companyName || '',
            mine: !!ownerOf(b) && ownerOf(b) === me,
            pay: payMap[String(b._id)] ? payMap[String(b._id)].status : '',
            resume: payMap[String(b._id)] && payMap[String(b._id)].status === 'pending' ? payMap[String(b._id)].orderId : ''
          };
        })
      };
    }
  } catch (err) {
    console.log('Exhibitor floor plan skipped:', err.message);
  }

  res.render('exhibitor/dashboard', {
    title: 'Overview · EventSphere',
    crumb: 'Overview',
    applications,
    myBooths,
    floor,
    locked: req.query.locked === '1',
    sent: !!extra.sent
  });
}

exports.getDashboard = async (req, res) => {
  try {
    await renderDashboard(req, res, { sent: req.query.sent === '1' });
  } catch (err) {
    console.log('Exhibitor dashboard error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

async function renderApply(req, res, extra) {
  extra = extra || {};
  const [events, apps] = await Promise.all([
    Expo.find().sort({ createdAt: -1 }).lean(),
    ExhibitorApplication.find({ exhibitorId: myId(req) }).sort({ createdAt: -1 }).lean()
  ]);

  const applied = {};
  apps.forEach((a) => { if (a.eventId) applied[String(a.eventId)] = a.status; });

  let form = extra.form && Object.keys(extra.form).length ? extra.form : {};
  if (!Object.keys(form).length && apps[0] && apps[0].status === 'rejected') form = apps[0];

  res.render('exhibitor/apply', {
    title: 'Complete your profile · EventSphere',
    crumb: 'Overview',
    events, applied, form,
    error: extra.error || ''
  });
}

exports.getApplyForm = async (req, res) => {
  try {
    await renderApply(req, res);
  } catch (err) {
    console.log('Apply page error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

exports.postApply = async (req, res) => {
  try {
    const b = req.body;
    if (exports.hasMissing(b)) {
      return renderApply(req, res, { form: b, error: 'Please fill in all the required fields.' });
    }

    const eventId = clean(b.eventId) || null;
    if (eventId) {
      const event = await Expo.findById(eventId);
      if (!event) return renderApply(req, res, { form: b, error: 'Selected event was not found.' });
    }

    if (await companyTaken(req, b.companyName)) {
      return renderApply(req, res, { form: b, error: 'A company with this name is already registered. Each company can register only once.' });
    }

    const data = exports.buildData(b, req.files);
    const existing = await ExhibitorApplication.findOne({ exhibitorId: myId(req), eventId: eventId });

    if (existing && existing.status !== 'rejected') {
      return renderApply(req, res, { form: b, error: 'You have already submitted this application.' });
    }

    if (existing) {
      Object.assign(existing, data, { status: 'pending', rejectionReason: '' });
      await existing.save();
    } else {
      const doc = Object.assign(data, { exhibitorId: myId(req) });
      if (eventId) doc.eventId = eventId;
      await ExhibitorApplication.create(doc);
    }

    await notifyRole('admin', 'New Exhibitor Application', `${data.companyName} submitted an exhibitor application.`);
    res.redirect('/exhibitor/dashboard?sent=1');
  } catch (err) {
    console.log('Apply error:', err.message);
    renderApply(req, res, { form: req.body, error: 'Could not submit your application. Please try again.' })
      .catch(() => res.status(500).send('Something went wrong'));
  }
};