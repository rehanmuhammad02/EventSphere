const User = require('../Models/Users');
const Expo = require('../Models/Events');
const Conversation = require('../Models/Conversation');
const Message = require('../Models/Message');
const { AttendeeRegistration, activeFilter } = require('../Utils/eventPass');
const { EVENT_FIELDS, shapeEvent, toPass } = require('../Utils/passView');

const startOf = (e) => new Date(String(new Date(e.startDate).toISOString()).slice(0, 10) + 'T' + (e.startTime || '09:00') + ':00');

async function unreadCount(userId) {
  try {
    const ids = await Conversation.find({ participants: userId }).distinct('_id');
    if (!ids.length) return 0;
    return await Message.countDocuments({ conversation: { $in: ids }, sender: { $ne: userId }, readAt: null });
  } catch (e) { return 0; }
}

exports.dashboard = async (req, res) => {
  try {
    const me = req.session.user;
    const [account, regs, openEvents, saved, unread] = await Promise.all([
      User.findById(me._id).select('fullName email profileImage').lean(),
      AttendeeRegistration.find(activeFilter(me._id)).sort({ createdAt: -1 }).populate('eventId', EVENT_FIELDS).lean(),
      Expo.find({ status: { $in: ['upcoming', 'ongoing'] } }).sort({ startDate: 1 }).select(EVENT_FIELDS).lean(),
      AttendeeRegistration.countDocuments({ attendeeId: me._id, type: 'bookmarked', status: { $ne: 'cancelled' } }),
      unreadCount(me._id)
    ]);

    const passes = regs.filter((r) => r.eventId).map((r) => toPass(r, account && account.fullName));
    const have = new Set(passes.map((p) => p.event.id));
    const live = passes.filter((p) => ['upcoming', 'ongoing'].includes(p.event.status))
      .sort((a, b) => (a.event.status === 'ongoing' ? -1 : 0) - (b.event.status === 'ongoing' ? -1 : 0) || new Date(a.event.startDate) - new Date(b.event.startDate));
    const next = live[0] || null;

    res.render('attendee/dashboard', {
      title: 'Attendee Dashboard · EventSphere',
      account, passes, next,
      nextStart: next ? startOf(next.event).toISOString().slice(0, 19) : '',   // browser local time mein countdown
      open: openEvents.filter((e) => !have.has(String(e._id))).map(shapeEvent),
      stats: { expos: passes.length, saved, unread }
    });
  } catch (e) {
    console.log('Attendee Dashboard Error:', e);
    res.status(500).send('Could not load your dashboard.');
  }
};