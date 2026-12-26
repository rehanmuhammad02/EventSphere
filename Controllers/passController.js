const User = require('../Models/Users');
const { AttendeeRegistration, activeFilter } = require('../Utils/eventPass');
const { EVENT_FIELDS, toPass } = require('../Utils/passView');

exports.show = async (req, res) => {
  try {
    const me = req.session.user;
    const [account, regs] = await Promise.all([
      User.findById(me._id).select('fullName email').lean(),
      AttendeeRegistration.find(activeFilter(me._id)).sort({ createdAt: -1 }).populate('eventId', EVENT_FIELDS).lean()
    ]);
    const passes = regs.filter((r) => r.eventId).map((r) => toPass(r, account && account.fullName));
    if (!passes.length) return res.redirect('/attendee/onboarding');

    const current = req.params.id ? passes.find((p) => p.id === req.params.id) : passes[0];
    if (!current) return res.redirect('/attendee/pass');

    res.render('attendee/pass', {
      passes, current, autoDownload: req.query.download === '1',
      success: req.query.msg === 'pass' ? 'You are registered. Here is your entry pass.' : null
    });
  } catch (e) {
    console.log('Pass Page Error:', e);
    res.status(500).send('Could not load your pass.');
  }
};