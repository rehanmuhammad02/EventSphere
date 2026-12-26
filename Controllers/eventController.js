const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const multer = require('multer');
const Event = require('../Models/Events');
const Booth = require('../Models/Booths');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const MESSAGES = {
  created: { success: 'Event created successfully.' },
  updated: { success: 'Event updated successfully.' },
  deleted: { success: 'Event and its booths deleted.' },
  banner: { error: 'Banner must be a JPG, PNG or WEBP image under 3 MB.' },
  notfound: { error: 'Event not found.' },
  failed: { error: 'Something went wrong! Try again.' }
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => fs.mkdir(UPLOAD_DIR, { recursive: true }, (err) => cb(err, UPLOAD_DIR)),
    filename: (req, file, cb) => cb(null, 'event-' + crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[file.mimetype])
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new Error('Invalid file type')))
}).single('bannerImage');

exports.uploadBanner = (req, res, next) => {
  upload(req, res, (error) => {
    if (error) return res.redirect('/admin/events?msg=banner');
    next();
  });
};

const dropUpload = (req) => { if (req.file) fs.unlink(req.file.path, () => {}); };
const dropBanner = (url) => {
  if (url && url.startsWith('/uploads/')) fs.unlink(path.join(UPLOAD_DIR, path.basename(url)), () => {});
};

const toDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const date = new Date(value + 'T00:00:00.000Z');
  return isNaN(date) ? null : date;
};
const inputDate = (date) => (date ? new Date(date).toISOString().slice(0, 10) : '');

function readForm(body) {
  const values = {
    title: String(body.title || '').trim(),
    theme: String(body.theme || '').trim(),
    location: String(body.location || '').trim(),
    startDate: String(body.startDate || ''),
    endDate: String(body.endDate || ''),
    description: String(body.description || '').trim()
  };
  let problem = null;
  const start = toDate(values.startDate);
  const end = toDate(values.endDate);
  if (values.title.length < 3 || values.title.length > 120) problem = 'Event title must be 3 to 120 characters.';
  else if (values.theme.length > 80) problem = 'Theme must be 80 characters or less.';
  else if (values.location.length < 2 || values.location.length > 160) problem = 'Please enter the location / venue.';
  else if (!start || !end) problem = 'Please choose a valid start and end date.';
  else if (end < start) problem = 'End date cannot be before the start date.';
  else if (values.description.length > 1000) problem = 'Description must be 1000 characters or less.';
  return { values, start, end, problem };
}

async function renderEvents(req, res, { form = null, success = null, error = null } = {}) {
  const [events, rows] = await Promise.all([
    Event.find().sort({ startDate: -1 }).lean(),
    Booth.aggregate([{ $group: { _id: { event: '$event', status: '$status' }, total: { $sum: 1 } } }])
  ]);

  const booths = {};
  rows.forEach((row) => {
    const key = String(row._id.event);
    booths[key] = booths[key] || { total: 0, available: 0, reserved: 0, allocated: 0 };
    booths[key][row._id.status] += row.total;
    booths[key].total += row.total;
  });

  res.render('admin/events', { events, booths, form, success, error, inputDate });
}

exports.list = async (req, res) => {
  try {
    await renderEvents(req, res, MESSAGES[req.query.msg]);
  } catch (error) {
    console.log('Event List Error:', error);
    res.status(500).send('Could not load events.');
  }
};

exports.create = async (req, res) => {
  const { values, start, end, problem } = readForm(req.body);
  try {
    if (problem) {
      dropUpload(req);
      return await renderEvents(req, res, { form: { id: '', values, error: problem } });
    }
    await Event.create({
      ...values,
      startDate: start,
      endDate: end,
      bannerImage: req.file ? '/uploads/' + req.file.filename : '',
      createdBy: req.session.user._id
    });
    res.redirect('/admin/events?msg=created');
  } catch (error) {
    dropUpload(req);
    console.log('Create Event Error:', error);
    res.redirect('/admin/events?msg=failed');
  }
};

exports.update = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) { dropUpload(req); return res.redirect('/admin/events?msg=notfound'); }
    const event = await Event.findById(req.params.id);
    if (!event) { dropUpload(req); return res.redirect('/admin/events?msg=notfound'); }

    const { values, start, end, problem } = readForm(req.body);
    if (problem) {
      dropUpload(req);
      return await renderEvents(req, res, { form: { id: String(event._id), values, error: problem } });
    }

    const oldBanner = event.bannerImage;
    event.set({ ...values, startDate: start, endDate: end });
    if (req.file) event.bannerImage = '/uploads/' + req.file.filename;
    else if (req.body.removeBanner === '1') event.bannerImage = '';
    await event.save();

    if (oldBanner && oldBanner !== event.bannerImage) dropBanner(oldBanner);
    res.redirect('/admin/events?msg=updated');
  } catch (error) {
    dropUpload(req);
    console.log('Update Event Error:', error);
    res.redirect('/admin/events?msg=failed');
  }
};

exports.remove = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.redirect('/admin/events?msg=notfound');
    const event = await Event.findByIdAndDelete(req.params.id);
    if (!event) return res.redirect('/admin/events?msg=notfound');

    await Booth.deleteMany({ event: event._id }); // is event ke sab booths bhi
    dropBanner(event.bannerImage);
    res.redirect('/admin/events?msg=deleted');
  } catch (error) {
    console.log('Delete Event Error:', error);
    res.redirect('/admin/events?msg=failed');
  }
};