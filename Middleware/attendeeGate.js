const AttendeeProfile = require('../Models/AttendeeProfile');
const eventPass = require('../Utils/eventPass');
const AttendeeRegistration = eventPass.AttendeeRegistration;
const activeFilter = eventPass.activeFilter;

const OPEN = ['/onboarding', '/settings'];  
async function status(userId) {
  const [profile, pass] = await Promise.all([
    AttendeeProfile.findOne({ user: userId }).select('completedAt').lean(),
    AttendeeRegistration.exists(activeFilter(userId))
  ]);
  return { profileDone: !!(profile && profile.completedAt), hasPass: !!pass };
}

module.exports = async function attendeeGate(req, res, next) {
  try {
    if (OPEN.some((p) => req.path === p || req.path.startsWith(p + '/'))) return next();
    const s = await status(req.session.user._id);
    if (s.profileDone && s.hasPass) return next();
    res.redirect('/attendee/onboarding');
  } catch (e) {
    console.log('Attendee Gate Error:', e);
    res.status(500).send('Something went wrong. Please try again.');
  }
};
module.exports.status = status;