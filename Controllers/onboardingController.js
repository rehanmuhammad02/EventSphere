const mongoose = require('mongoose');
const User = require('../Models/Users');
const Expo = require('../Models/Events');
const AttendeeProfile = require('../Models/AttendeeProfile');
const { AttendeeRegistration, activeFilter, issue } = require('../Utils/eventPass');
const { EVENT_FIELDS, toPass } = require('../Utils/passView');

const clean = (v) => String(v || '').trim();
const MESSAGES = {
  profile: { success: 'Profile saved. Now choose an expo to get your pass.' },
  pass: { success: 'You are registered. Your entry pass is ready below.' },
  needprofile: { error: 'Please complete your profile first.' },
  ended: { error: 'This expo is not open for registration.' },
  failed: { error: 'Something went wrong! Try again.' }
};

async function render(req, res, { form = null, error = null } = {}) {
  const me = req.session.user;
  const [account, profile, regs, open] = await Promise.all([
    User.findById(me._id).select('fullName email').lean(),
    AttendeeProfile.findOne({ user: me._id }).lean(),
    AttendeeRegistration.find(activeFilter(me._id)).sort({ createdAt: -1 })
      .populate('eventId', EVENT_FIELDS).lean(),
    Expo.find({ status: { $in: ['upcoming', 'ongoing'] } }).sort({ startDate: 1 })
      .select('title location startDate endDate startTime endTime status').lean()
  ]);
  const profileDone = !!(profile && profile.completedAt);
  const passes = regs.filter((r) => r.eventId).map((r) => toPass(r, account && account.fullName));
  const have = new Set(passes.map((p) => p.event.id));
  const m = MESSAGES[req.query.msg] || {};

  res.render('attendee/onboarding', {
    account, profile: form || profile || {}, profileDone, editing: !!req.query.edit || (!!form && !profileDone),
    passes, events: open.filter((e) => !have.has(String(e._id))),
    step: !profileDone ? 1 : !passes.length ? 2 : 3,
    error: error || m.error || null, success: m.success || null
  });
}

exports.page = async (req, res) => {
  try { await render(req, res); }
  catch (e) { console.log('Onboarding Error:', e); res.status(500).send('Could not load this page.'); }
};

exports.saveProfile = async (req, res) => {
  try {
    const v = {
      phone: clean(req.body.phone), city: clean(req.body.city), organization: clean(req.body.organization),
      jobTitle: clean(req.body.jobTitle), interests: clean(req.body.interests)
    };
    let problem = null;
    if (!/^[0-9+()\-\s]{7,30}$/.test(v.phone)) problem = 'Enter a valid phone number.';
    else if (v.city.length < 2 || v.city.length > 60) problem = 'Enter your city.';
    else if (v.organization.length > 80 || v.jobTitle.length > 60 || v.interests.length > 200) problem = 'One of the fields is too long.';
    if (problem) return render(req, res, { form: v, error: problem });

    await AttendeeProfile.findOneAndUpdate(
      { user: req.session.user._id },
      { $set: { ...v, completedAt: new Date() }, $setOnInsert: { user: req.session.user._id } },
      { upsert: true, new: true, runValidators: true }
    );
    res.redirect('/attendee/onboarding?msg=profile');
  } catch (e) {
    console.log('Onboarding Profile Error:', e);
    res.redirect('/attendee/onboarding?msg=failed');
  }
};

exports.register = async (req, res) => {
  try {
    const me = req.session.user;
    const done = await AttendeeProfile.exists({ user: me._id, completedAt: { $ne: null } });
    if (!done) return res.redirect('/attendee/onboarding?msg=needprofile');
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect('/attendee/onboarding?msg=failed');
    const expo = await Expo.findById(req.params.id).select('status');
    if (!expo || !['upcoming', 'ongoing'].includes(expo.status)) return res.redirect('/attendee/onboarding?msg=ended');
    const reg = await issue(expo._id, me._id);
    res.redirect('/attendee/pass/' + reg._id + '?msg=pass');   // seedha pass page (download button ke saath)
  } catch (e) {
    console.log('Onboarding Register Error:', e);
    res.redirect('/attendee/onboarding?msg=failed');
  }
};