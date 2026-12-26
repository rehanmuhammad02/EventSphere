const Booth = require('../Models/Booths');
const Events = require('../Models/Events');
const ExhibitorApplication = require('../Models/ExhibitorApplications');

const ACTIVE = ['reserved', 'allocated'];
const myId = (req) => req.session.user._id || req.session.user.id;

const rowOf = (n) => { const m = String(n).match(/^[A-Za-z]+/); return m ? m[0].toUpperCase() : 'Other'; };
const natural = (a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true });

const approvedApps = (uid) => ExhibitorApplication.find({ exhibitorId: uid, status: 'approved' }).lean();
const appFor = (apps, eventId) => apps.find((a) => !a.eventId || String(a.eventId) === String(eventId));

const back = (res, eventId, key, val) =>
  res.redirect('/exhibitor/booths' + (eventId ? '?event=' + eventId + '&' : '?') + key + '=' + val);

exports.getBooths = async (req, res) => {
  try {
    const uid = String(myId(req));
    const [events, mine, apps] = await Promise.all([
      Events.find().sort({ startDate: -1 }).lean(),
      Booth.find({ exhibitor: uid, status: { $in: ACTIVE } }).sort({ updatedAt: -1 }).lean(),
      approvedApps(uid)
    ]);

    const eventById = {};
    events.forEach((e) => { eventById[String(e._id)] = e; });

    let chosen = events.find((e) => String(e._id) === String(req.query.event));
    if (!chosen && mine[0]) chosen = eventById[String(mine[0].event)];
    if (!chosen) chosen = events[0] || null;

    const myBooths = mine.map((b) => Object.assign({}, b, {
      eventTitle: eventById[String(b.event)] ? eventById[String(b.event)].title : 'Event'
    }));

    const rows = {};
    let hasActiveHere = false;
    if (chosen) {
      const list = await Booth.find({ event: chosen._id }).lean();
      list.sort(natural).forEach((b) => {
        b.mine = !!b.exhibitor && String(b.exhibitor) === uid && ACTIVE.includes(b.status);
        if (b.mine) hasActiveHere = true;
        (rows[rowOf(b.number)] = rows[rowOf(b.number)] || []).push(b);
      });
    }
    const sortedRows = {};
    Object.keys(rows).sort().forEach((k) => { sortedRows[k] = rows[k]; });

    let blockReason = '';
    if (chosen) {
      if (!appFor(apps, chosen._id)) blockReason = 'Your application must be approved before you can reserve a booth.';
      else if (hasActiveHere) blockReason = 'You already have a booth in this event.';
    }

    res.render('exhibitor/booths', {
      title: 'Booths · EventSphere',
      crumb: 'Booths',
      events, chosen, myBooths,
      rows: sortedRows,
      canReserve: !!chosen && !blockReason,
      blockReason,
      done: req.query.done || '',
      error: req.query.error || ''
    });
  } catch (err) {
    console.log('Exhibitor booths error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

exports.reserve = async (req, res) => {
  let eventId = '';
  try {
    const uid = myId(req);
    const booth = await Booth.findById(req.params.id).lean();
    if (!booth) return back(res, '', 'error', 'failed');
    eventId = String(booth.event);

    const app = appFor(await approvedApps(uid), eventId);
    if (!app) return back(res, eventId, 'error', 'notapproved');

    const already = await Booth.findOne({ event: booth.event, exhibitor: uid, status: { $in: ACTIVE } });
    if (already) return back(res, eventId, 'error', 'hasbooth');

    const got = await Booth.findOneAndUpdate(
      { _id: booth._id, status: 'available' },
      { status: 'reserved', exhibitor: uid, company: app.companyName },
      { new: true }
    );
    if (!got) return back(res, eventId, 'error', 'unavailable');

    back(res, eventId, 'done', 'reserved');
  } catch (err) {
    console.log('Reserve error:', err.message);
    back(res, eventId, 'error', 'failed');
  }
};

exports.cancel = async (req, res) => {
  let eventId = '';
  try {
    const booth = await Booth.findOneAndUpdate(
      { _id: req.params.id, exhibitor: myId(req), status: 'reserved' },
      { status: 'available', exhibitor: null, company: '', showcasedProducts: '', staffInfo: '' }
    );
    if (booth) eventId = String(booth.event);
    back(res, eventId, 'done', 'cancelled');
  } catch (err) {
    console.log('Cancel error:', err.message);
    back(res, eventId, 'error', 'failed');
  }
};

exports.saveDetails = async (req, res) => {
  let eventId = '';
  try {
    const clip = (v) => String(v || '').trim().slice(0, 500);
    const booth = await Booth.findOneAndUpdate(
      { _id: req.params.id, exhibitor: myId(req), status: { $in: ACTIVE } },
      { showcasedProducts: clip(req.body.showcasedProducts), staffInfo: clip(req.body.staffInfo) }
    );
    if (booth) eventId = String(booth.event);
    back(res, eventId, booth ? 'done' : 'error', booth ? 'saved' : 'failed');
  } catch (err) {
    console.log('Booth details error:', err.message);
    back(res, eventId, 'error', 'failed');
  }
};