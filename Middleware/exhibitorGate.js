const ExhibitorApplication = require('../Models/ExhibitorApplications');

const OPEN = ['/dashboard', '/apply'];

module.exports = async function exhibitorGate(req, res, next) {
  try {
    const u = req.session && req.session.user;
    if (!u || u.role !== 'exhibitor') return next();

    const id = u._id || u.id;
    const approved = (await ExhibitorApplication.countDocuments({ exhibitorId: id, status: 'approved' })) > 0;
    res.locals.exhibitorApproved = approved;
    if (approved) return next();

    const open = OPEN.some((p) => req.path === p || req.path.startsWith(p + '/'));
    if (open) return next();

    if (req.method === 'GET') return res.redirect('/exhibitor/dashboard?locked=1');
    return res.status(403).send('Complete your profile and get it approved first.');
  } catch (err) {
    return next();
  }
};