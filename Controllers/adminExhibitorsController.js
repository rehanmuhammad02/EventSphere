const ExhibitorApplication = require('../Models/ExhibitorApplications');
const Events = require('../Models/Events');

exports.list = async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();

    const [apps, events] = await Promise.all([
      ExhibitorApplication.find({ status: 'approved' }).sort({ updatedAt: -1 }).lean(),
      Events.find().lean()
    ]);

    const byId = {};
    events.forEach((e) => { byId[String(e._id)] = e; });

    let exhibitors = apps.map((a) => {
      const e = a.eventId ? byId[String(a.eventId)] : null;
      return Object.assign({}, a, {
        eventTitle: a.eventId ? (e ? (e.title || e.name || e.eventName || 'Untitled') : 'Event removed') : 'General profile'
      });
    });

    if (q) {
      exhibitors = exhibitors.filter((ex) =>
        [ex.companyName, ex.category, ex.city, ex.contactEmail, ex.eventTitle]
          .some((v) => String(v || '').toLowerCase().includes(q))
      );
    }

    res.render('admin/exhibitors', {
      title: 'Exhibitors · EventSphere',
      crumb: 'Exhibitors',
      exhibitors,
      q: req.query.q || '',
      done: req.query.done || '',
      error: req.query.error || ''
    });
  } catch (err) {
    console.log('Exhibitors list error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

exports.revoke = async (req, res) => {
  try {
    await ExhibitorApplication.findByIdAndUpdate(req.params.id, { status: 'pending' });
    res.redirect('/admin/exhibitors?done=revoked');
  } catch (err) {
    console.log('Revoke exhibitor error:', err.message);
    res.redirect('/admin/exhibitors?error=failed');
  }
};