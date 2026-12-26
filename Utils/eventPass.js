const loaded = require('../Models/AttendeeRegistrations');
const AttendeeRegistration = loaded && typeof loaded.findOne === 'function'
  ? loaded
  : (loaded && (loaded.AttendeeRegistration || loaded.AttendeeRegistrations || loaded.default));

if (!AttendeeRegistration || typeof AttendeeRegistration.findOne !== 'function') {
  throw new Error('Models/AttendeeRegistrations.js must export the Mongoose model (module.exports = mongoose.model(...))');
}

const activeFilter = (userId) => ({ attendeeId: userId, type: 'registered', sessionId: null, status: { $ne: 'cancelled' } });

async function issue(eventId, userId) {
  const base = { attendeeId: userId, eventId, sessionId: null, type: 'registered' };
  const found = await AttendeeRegistration.findOne(base);
  if (found) {
    if (found.status === 'cancelled') { found.status = 'confirmed'; await found.save(); }
    return found;
  }
  for (let i = 0; i < 5; i++) {
    try {
      return await AttendeeRegistration.create(base);       
    } catch (e) {
      if (e.code !== 11000) throw e;                         
      const again = await AttendeeRegistration.findOne(base);
      if (again) return again;
    }
  }
  throw new Error('Could not issue pass');
}

module.exports = { AttendeeRegistration, activeFilter, issue };