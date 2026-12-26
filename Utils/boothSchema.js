const Booth = require('../Models/Booths');

const TAKEN = ['allocated', 'booked'];
const OWNER_KEYS = ['bookedBy', 'exhibitor', 'exhibitorId', 'allocatedTo', 'assignedTo', 'owner', 'user', 'userId'];
const OWNER = OWNER_KEYS.find((k) => Booth.schema.path(k)) || 'bookedBy';
const isTaken = (status) => TAKEN.includes(String(status || '').toLowerCase());

const numberOf = (b) => b.boothNumber || b.number || b.boothNo || b.boothNum || b.code || b.name || b.label || '';
const norm = (b) => Object.assign({}, b, { boothNumber: numberOf(b), status: isTaken(b.status) ? 'booked' : b.status, bookedBy: b[OWNER] || null });

module.exports = { Booth, TAKEN, OWNER, isTaken, norm, numberOf };