const mongoose = require('mongoose');
const Event = require('../Models/Events');
const Booth = require('../Models/Booths');
const User = require('../Models/Users');

const ZONES = ['Standard', 'Premium', 'Corner', 'VIP'];
const NUMBER_RE = /^[A-Z0-9][A-Z0-9-]{0,15}$/;
const MESSAGES = {
  added: { success: 'Booth added.' },
  generated: { success: 'Booths generated.' },
  updated: { success: 'Booth updated.' },
  allocated: { success: 'Booth allocated.' },
  reserved: { success: 'Booth reserved.' },
  released: { success: 'Booth is available again.' },
  deleted: { success: 'Booth deleted.' },
  duplicate: { error: 'That booth number already exists in this event.' },
  invalid: { error: 'Please check the booth details and try again.' },
  noexhibitor: { error: 'Choose an exhibitor or type a company name.' },
  noevent: { error: 'Create an event first.' },
  notfound: { error: 'Booth not found.' },
  failed: { error: 'Something went wrong! Try again.' }
};

const back = (res, eventId, msg) => res.redirect('/admin/booths?event=' + eventId + '&msg=' + msg);
const clean = (value) => String(value || '').trim();

const byNumber = (a, b) => a.number.localeCompare(b.number, undefined, { numeric: true });

function readBooth(body) {
  const number = clean(body.number).toUpperCase().replace(/\s+/g, '-');
  const price = Number(body.price);
  const zone = ZONES.includes(body.zone) ? body.zone : 'Standard';
  const size = clean(body.size).slice(0, 30) || '10x10 ft';
  const valid = NUMBER_RE.test(number) && Number.isFinite(price) && price >= 0 && price <= 100000000;
  return { valid, number, price, zone, size };
}

exports.index = async (req, res) => {
  try {
    const events = await Event.find().select('title location startDate endDate').sort({ startDate: -1 }).lean();
    const chosen = events.find((e) => String(e._id) === req.query.event) || events[0] || null;

    let booths = [];
    let exhibitors = [];
    if (chosen) {
      [booths, exhibitors] = await Promise.all([
        Booth.find({ event: chosen._id }).lean(),
        User.find({ role: 'exhibitor', status: 'active' }).select('fullName email').sort({ fullName: 1 }).lean()
      ]);
      booths.sort(byNumber);
    }

    const rows = {};
    booths.forEach((b) => {
      const key = b.number.includes('-') ? b.number.split('-')[0] : 'Other';
      (rows[key] = rows[key] || []).push(b);
    });

    const counts = { total: booths.length, available: 0, reserved: 0, allocated: 0, revenue: 0 };
    booths.forEach((b) => {
      counts[b.status] += 1;
      if (b.status === 'allocated') counts.revenue += b.price || 0;
    });

    res.render('admin/booths', {
      events, chosen, rows, booths, exhibitors, counts, zones: ZONES,
      success: (MESSAGES[req.query.msg] || {}).success || null,
      error: (MESSAGES[req.query.msg] || {}).error || null
    });
  } catch (error) {
    console.log('Booth Page Error:', error);
    res.status(500).send('Could not load booths.');
  }
};

async function eventFrom(req, res) {
  const id = req.body.event;
  if (!mongoose.isValidObjectId(id)) { res.redirect('/admin/booths?msg=noevent'); return null; }
  const event = await Event.findById(id).select('_id');
  if (!event) { res.redirect('/admin/booths?msg=noevent'); return null; }
  return event;
}

async function boothFrom(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) { res.redirect('/admin/booths?msg=notfound'); return null; }
  const booth = await Booth.findById(req.params.id);
  if (!booth) { res.redirect('/admin/booths?msg=notfound'); return null; }
  return booth;
}

exports.create = async (req, res) => {
  try {
    const event = await eventFrom(req, res);
    if (!event) return;
    const data = readBooth(req.body);
    if (!data.valid) return back(res, event._id, 'invalid');
    if (await Booth.exists({ event: event._id, number: data.number })) return back(res, event._id, 'duplicate');

    await Booth.create({ event: event._id, number: data.number, size: data.size, price: data.price, zone: data.zone });
    back(res, event._id, 'added');
  } catch (error) {
    console.log('Create Booth Error:', error);
    res.redirect('/admin/booths?msg=' + (error.code === 11000 ? 'duplicate' : 'failed'));
  }
};

exports.generate = async (req, res) => {
  try {
    const event = await eventFrom(req, res);
    if (!event) return;

    const prefix = clean(req.body.prefix).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const total = parseInt(req.body.count, 10);
    const data = readBooth({ ...req.body, number: prefix + '-1' });
    if (!prefix || !(total >= 1 && total <= 50) || !data.valid) return back(res, event._id, 'invalid');

    const docs = [];
    for (let i = 1; i <= total; i++) {
      docs.push({ event: event._id, number: `${prefix}-${i}`, size: data.size, price: data.price, zone: data.zone });
    }
    await Booth.insertMany(docs, { ordered: false }).catch((error) => {
      if (error.code !== 11000 && !error.writeErrors) throw error;
    });
    back(res, event._id, 'generated');
  } catch (error) {
    console.log('Generate Booths Error:', error);
    res.redirect('/admin/booths?msg=failed');
  }
};

exports.update = async (req, res) => {
  try {
    const booth = await boothFrom(req, res);
    if (!booth) return;
    const data = readBooth(req.body);
    if (!data.valid) return back(res, booth.event, 'invalid');

    if (data.number !== booth.number &&
        (await Booth.exists({ event: booth.event, number: data.number, _id: { $ne: booth._id } }))) {
      return back(res, booth.event, 'duplicate');
    }
    booth.set({ number: data.number, size: data.size, price: data.price, zone: data.zone });
    await booth.save();
    back(res, booth.event, 'updated');
  } catch (error) {
    console.log('Update Booth Error:', error);
    res.redirect('/admin/booths?msg=' + (error.code === 11000 ? 'duplicate' : 'failed'));
  }
};

exports.assign = async (req, res) => {
  try {
    const booth = await boothFrom(req, res);
    if (!booth) return;

    const mode = req.body.mode === 'reserve' ? 'reserved' : 'allocated';
    let exhibitor = null;
    let company = clean(req.body.company).slice(0, 80);

    if (mongoose.isValidObjectId(req.body.exhibitorId)) {
      exhibitor = await User.findOne({ _id: req.body.exhibitorId, role: 'exhibitor' }).select('fullName');
      if (!exhibitor) return back(res, booth.event, 'noexhibitor');
      company = company || exhibitor.fullName;
    }
    if (!exhibitor && !company) return back(res, booth.event, 'noexhibitor');

    booth.set({ status: mode, exhibitor: exhibitor ? exhibitor._id : null, company });
    await booth.save();
    back(res, booth.event, mode === 'reserved' ? 'reserved' : 'allocated');
  } catch (error) {
    console.log('Assign Booth Error:', error);
    res.redirect('/admin/booths?msg=failed');
  }
};

exports.release = async (req, res) => {
  try {
    const booth = await boothFrom(req, res);
    if (!booth) return;
    booth.set({ status: 'available', exhibitor: null, company: '' });
    await booth.save();
    back(res, booth.event, 'released');
  } catch (error) {
    console.log('Release Booth Error:', error);
    res.redirect('/admin/booths?msg=failed');
  }
};

exports.remove = async (req, res) => {
  try {
    const booth = await boothFrom(req, res);
    if (!booth) return;
    await booth.deleteOne();
    back(res, booth.event, 'deleted');
  } catch (error) {
    console.log('Delete Booth Error:', error);
    res.redirect('/admin/booths?msg=failed');
  }
};