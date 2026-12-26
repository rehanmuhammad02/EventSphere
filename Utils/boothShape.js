const mongoose = require('mongoose');

const OWNER = ['bookedBy', 'exhibitor', 'exhibitorId', 'reservedBy', 'owner'];
const EVENT = ['eventId', 'event'];
const NUM   = ['boothNumber', 'number', 'boothNo', 'label'];

function getBooth() {
  return mongoose.models.Booth || mongoose.models.Booths || require('../Models/Booths');
}
function first(M, list) { return list.find(function (p) { return !!M.schema.path(p); }) || null; }

function shape(M) {
  M = M || getBooth();
  return { owner: first(M, OWNER), event: first(M, EVENT), number: first(M, NUM) };
}

module.exports = { getBooth: getBooth, shape: shape };