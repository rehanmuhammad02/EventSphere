const EVENT_FIELDS = 'title theme location startDate endDate startTime endTime status bannerImage';

const shapeEvent = (e) => ({
  id: String(e._id), title: e.title, theme: e.theme || '', location: e.location,
  startDate: e.startDate, endDate: e.endDate, startTime: e.startTime || '', endTime: e.endTime || '',
  status: e.status, image: e.bannerImage || ''
});

const toPass = (reg, name) => ({
  id: String(reg._id), code: reg.ticketCode, status: reg.status,
  event: shapeEvent(reg.eventId), attendee: { name: name || 'Attendee' }
});

module.exports = { EVENT_FIELDS, shapeEvent, toPass };