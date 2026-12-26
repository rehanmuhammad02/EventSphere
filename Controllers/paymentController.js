const crypto = require('crypto');
const mongoose = require('mongoose');
const BoothPayment = require('../Models/BoothPayment');
const { getBooth, shape } = require('../Utils/boothShape');
const { createCheckoutSession, fetchTracker } = require('../Utils/safepay');

const HOLD_MS  = 20 * 60 * 1000;                                  // checkout ke liye 20 minute
const MAX_BOOTHS = Math.max(1, parseInt(process.env.MAX_BOOTHS_PER_EVENT || '4', 10));   // ek event mein kitni booths
const CURRENCY = (process.env.SAFEPAY_CURRENCY || 'USD').toUpperCase();   // USD ya PKR
const APP_URL  = (process.env.APP_URL || 'http://localhost:' + (process.env.PORT || 5000)).replace(/\/+$/, '');

const uidOf = function (req) {
  const u = req.user || (req.session && req.session.user) || null;
  return u ? String(u._id || u.id) : null;
};
const back = function (res, code) { return res.redirect('/exhibitor/booths?pay=' + code); };

/* ---------- helpers ---------- */
async function approvedApplication(uid) {
  // Application model ka naam/fields pehchan kar approved check; na mile to skip (UI canReserve par chalta hai)
  const names = Object.keys(mongoose.models).filter(function (n) { return /application/i.test(n); });
  for (const n of names) {
    const M = mongoose.models[n];
    const uf = ['exhibitor', 'exhibitorId', 'user', 'userId', 'applicant', 'createdBy'].find(function (p) { return M.schema.path(p); });
    if (!uf || !M.schema.path('status')) continue;
    return !!(await M.exists({ [uf]: uid, status: /^approved$/i }));
  }
  console.warn('[payments] Application model nahi mila - approved check skip hua');
  return true;
}

async function releaseHold(boothId, exhibitorId) {
  const Booth = getBooth(), s = shape(Booth);
  if (!s.owner) return;
  const other = await BoothPayment.exists({ booth: boothId, status: { $in: ['pending', 'paid'] } });
  if (other) return;
  await Booth.updateOne({ _id: boothId, status: 'reserved', [s.owner]: exhibitorId },
                        { $set: { status: 'available', [s.owner]: null } });
}

async function sweep() {
  try {
    const stale = await BoothPayment.find({ status: 'pending', expiresAt: { $lt: new Date() } }).limit(50);
    for (const p of stale) {
      const done = await BoothPayment.findOneAndUpdate({ _id: p._id, status: 'pending' }, { status: 'expired' });
      if (done) await releaseHold(p.booth, p.exhibitor);
    }
  } catch (e) { console.error('[payments] sweep', e.message); }
}

const receiptNo = function () {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return 'RCT-' + d + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
};

async function markPaid(pay) {
  const upd = await BoothPayment.findOneAndUpdate(
    { _id: pay._id, status: { $ne: 'paid' } },
    { status: 'paid', paidAt: new Date(), receiptNo: receiptNo() }, { returnDocument: 'after' });
  if (!upd) return BoothPayment.findById(pay._id);                // pehle se paid
  // Agar muddat guzar kar booth chhoot gayi thi to dobara pakarne ki koshish
  const Booth = getBooth(), s = shape(Booth);
  if (s.owner) {
    const mine = await Booth.exists({ _id: upd.booth, [s.owner]: upd.exhibitor, status: { $in: ['reserved', 'allocated', 'booked'] } });
    if (!mine) {
      const re = await Booth.findOneAndUpdate({ _id: upd.booth, status: 'available' }, { $set: { status: 'reserved', [s.owner]: upd.exhibitor } });
      if (!re) { upd.needsRefund = true; await upd.save(); }
    }
  }
  return upd;
}

/* ---------- 1) Pay & reserve ---------- */
exports.start = async function (req, res) {
  const uid = uidOf(req);
  if (!uid) return res.redirect('/login');
  let held = null;
  try {
    await sweep();
    const Booth = getBooth(), s = shape(Booth);
    if (!s.owner) throw new Error('Booth schema mein owner field nahi mila (bookedBy/exhibitor/...)');
    if (!mongoose.isValidObjectId(req.params.id)) return back(res, 'taken');

    const booth = await Booth.findById(req.params.id);
    if (!booth) return back(res, 'taken');
    if (!(await approvedApplication(uid))) return back(res, 'notapproved');

    const evId = s.event ? booth[s.event] : null;
    if (evId && s.event) {
      const count = await Booth.countDocuments({ [s.event]: evId, [s.owner]: uid, status: { $in: ['reserved', 'allocated', 'booked'] } });
      if (count >= MAX_BOOTHS) return back(res, 'limit');
    }
    const amount = Number(booth.price);
    if (!(amount > 0)) return back(res, 'failed');

    held = await Booth.findOneAndUpdate({ _id: booth._id, status: 'available' },
                                        { $set: { status: 'reserved', [s.owner]: uid } }, { returnDocument: 'after' });
    if (!held) return back(res, 'taken');

    const orderId = 'EVS-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    const { token, checkoutUrl } = await createCheckoutSession({
      amount: amount, currency: CURRENCY, orderId: orderId,
      cancelUrl: APP_URL + '/payments/safepay/cancel/' + orderId,
      redirectUrl: APP_URL + '/payments/safepay/return/' + orderId
    });

    await BoothPayment.create({
      booth: booth._id, exhibitor: uid, event: evId || undefined,
      boothLabel: String(booth[s.number] || ''), amount: amount, currency: CURRENCY,
      orderId: orderId, token: token, checkoutUrl: checkoutUrl,
      expiresAt: new Date(Date.now() + HOLD_MS)
    });
    return res.redirect(checkoutUrl);
  } catch (err) {
    console.error('[payments] start:', err.message);
    if (held) {                                                   // gateway fail: booth wapas
      try { await releaseHold(held._id, uid); const Booth = getBooth(), s = shape(Booth);
            await Booth.updateOne({ _id: held._id, status: 'reserved', [s.owner]: uid }, { $set: { status: 'available', [s.owner]: null } }); } catch (e) {}
    }
    return back(res, 'gateway');
  }
};

/* ---------- 2) Safepay return (session ke baghair; cross-site POST/GET) ---------- */
exports.safepayReturn = async function (req, res) {
  try {
    const orderId = String((req.params && req.params.order) || (req.query && req.query.order) || (req.body && req.body.order) || '');
    const pay = await BoothPayment.findOne({ orderId: orderId });
    if (!pay) return res.redirect('/exhibitor/booths?pay=failed');
    if (pay.status === 'paid') return res.redirect('/exhibitor/payments/receipt/' + pay.orderId);

    const t = await fetchTracker(pay.token);
    console.log('[payments] return state =', t.state);
    if (t.state === 'TRACKER_ENDED') {
      await markPaid(pay);
      return res.redirect('/exhibitor/payments/receipt/' + pay.orderId);
    }
    return res.redirect('/exhibitor/booths?pay=pending');
  } catch (err) {
    console.error('[payments] return:', err.message);
    return res.redirect('/exhibitor/booths?pay=gateway');
  }
};

async function reconcile(pay) {
  const t = await fetchTracker(pay.token);
  console.log('[payments] tracker', pay.orderId, 'state =', t.state);
  if (t.state === 'TRACKER_ENDED') { await markPaid(pay); return 'paid'; }
  return t.state;
}

exports.safepayCancel = async function (req, res) {
  try {
    const pay = await BoothPayment.findOne({ orderId: String((req.params && req.params.order) || req.query.order || '') });
    if (!pay) return res.redirect('/exhibitor/booths?pay=cancelled');
    if (pay.status === 'paid') return res.redirect('/exhibitor/payments/receipt/' + pay.orderId);
    let state = '';
    try { state = await reconcile(pay); } catch (e) { console.error('[payments] cancel verify:', e.message); return res.redirect('/exhibitor/booths?pay=pending'); }
    if (state === 'paid') return res.redirect('/exhibitor/payments/receipt/' + pay.orderId);
    const upd = await BoothPayment.findOneAndUpdate({ _id: pay._id, status: 'pending' }, { status: 'cancelled' });
    if (upd) await releaseHold(pay.booth, pay.exhibitor);
  } catch (err) { console.error('[payments] cancel:', err.message); }
  return res.redirect('/exhibitor/booths?pay=cancelled');
};

exports.reconcilePending = async function (filter) {
  try {
    const list = await BoothPayment.find(Object.assign({ status: 'pending' }, filter || {}));
    for (const p of list) { try { await reconcile(p); } catch (e) { console.error('[payments] reconcile:', e.message); } }
  } catch (e) { console.error('[payments] reconcilePending:', e.message); }
};

exports.webhook = async function (req, res) {
  try {
    const d = (req.body && req.body.data) || {};
    const token = d.token || d.tracker || (d.notification && d.notification.tracker) || '';
    const pay = token && await BoothPayment.findOne({ token: String(token) });
    if (pay && pay.status !== 'paid') {
      const t = await fetchTracker(pay.token);
      if (t.state === 'TRACKER_ENDED') await markPaid(pay);
    }
  } catch (err) { console.error('[payments] webhook:', err.message); }
  res.sendStatus(200);
};

/* ---------- 3) Receipt / resume ---------- */
async function findEvent(id) {
  if (!id) return null;
  const names = ['Event', 'Events', 'Expo'].concat(Object.keys(mongoose.models).filter(function (n) {
    return /event|expo/i.test(n) && !/booth|session|attendee|pass|application|payment|message|feedback/i.test(n);
  }));
  for (const n of names) {
    const M = mongoose.models[n];
    if (!M) continue;
    try { const e = await M.findById(id).lean(); if (e) return e; } catch (e) {}
  }
  return null;
}

exports.receipt = async function (req, res) {
  const uid = uidOf(req);
  const pay = await BoothPayment.findOne({ orderId: req.params.orderId, exhibitor: uid });
  if (!pay) return res.redirect('/exhibitor/booths');
  const Booth = getBooth(), s = shape(Booth);
  const booth = (await Booth.findById(pay.booth).lean()) || {};
  const event = (await findEvent(pay.event || (s.event && booth[s.event]))) || {};
  res.render('exhibitor/payment-receipt', {
    title: 'Receipt · EventSphere', crumb: 'Booths',
    pay: pay.toObject(), booth: booth, event: event, payer: req.user || (req.session && req.session.user) || {}
  });
};

exports.resume = async function (req, res) {
  const pay = await BoothPayment.findOne({ orderId: req.params.orderId, exhibitor: uidOf(req), status: 'pending' });
  if (!pay || pay.expiresAt < new Date()) return back(res, 'cancelled');
  return res.redirect(pay.checkoutUrl);
};

exports.sweep = sweep;
exports.MAX_BOOTHS = MAX_BOOTHS;