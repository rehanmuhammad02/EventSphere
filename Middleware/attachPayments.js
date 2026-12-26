const BoothPayment = require('../Models/BoothPayment');
const { sweep, reconcilePending, MAX_BOOTHS } = require('../Controllers/paymentController');

const NOTICES = {
  cancelled: ['bad',  'Payment was cancelled. The booth has been released.'],
  failed:    ['bad',  'We could not find that payment. Please try again.'],
  pending:   ['warn', 'Your payment is not confirmed yet. If you already paid, refresh in a moment.'],
  gateway:   ['bad',  'The payment gateway is not reachable right now. Please try again shortly.'],
  taken:     ['bad',  'Sorry, this booth was just taken. Please choose another one.'],
  notapproved: ['bad', 'Your application must be approved before you can reserve a booth.'],
  limit:     ['warn', 'You have reached the maximum number of booths for this event.'],
  hasbooth:  ['bad',  'You already have a booth in this event.'],
  paidlocked: ['warn', 'This booth is paid. Please contact the organizer to cancel or refund it.']
};

function build(list) {
  const m = {};
  list.forEach(function (p) {
    const k = String(p.booth);
    if (m[k] && m[k].status === 'paid' && p.status !== 'paid') return;
    m[k] = { status: p.status, receiptNo: p.receiptNo, orderId: p.orderId, amount: p.amount, currency: p.currency,
             paidAt: p.paidAt, needsRefund: !!p.needsRefund };
  });
  return m;
}

exports.exhibitor = async function (req, res, next) {
  try {
    await sweep();
    const u = req.user || (req.session && req.session.user);
    if (u) await reconcilePending({ exhibitor: u._id || u.id });
    const list = u ? await BoothPayment.find({ exhibitor: u._id || u.id, status: { $in: ['pending', 'paid'] } }).sort({ createdAt: 1 }).lean() : [];
    res.locals.payByBooth = build(list);
    res.locals.maxBooths = MAX_BOOTHS;
    const n = NOTICES[req.query.pay];
    res.locals.payNotice = n ? { kind: n[0], text: n[1] } : null;
  } catch (e) { res.locals.payByBooth = {}; }
  next();
};

exports.admin = async function (req, res, next) {
  try {
    await sweep();
    await reconcilePending();
    res.locals.payByBooth = build(await BoothPayment.find({ status: { $in: ['pending', 'paid'] } }).sort({ createdAt: 1 }).lean());
  } catch (e) { res.locals.payByBooth = {}; }
  next();
};

exports.blockPaidCancel = async function (req, res, next) {
  try {
    const paid = await BoothPayment.exists({ booth: req.params.id, status: 'paid' });
    if (paid) return res.redirect('/exhibitor/booths?pay=paidlocked');
    await BoothPayment.updateMany({ booth: req.params.id, status: 'pending' }, { status: 'cancelled' });
  } catch (e) {}
  next();
};