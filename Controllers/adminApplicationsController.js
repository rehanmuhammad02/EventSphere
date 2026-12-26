const path = require('path');
const fs = require('fs');
const ExhibitorApplication = require('../Models/ExhibitorApplications');
const Events = require('../Models/Events');
const exhibitorController = require('./exhibitorController');
const { notifyUser } = require('../Utils/notify');
const STATUSES = ['pending', 'approved', 'rejected'];

const removeFile = (url) => {
  if (!url || !url.startsWith('/uploads/applications/')) return;
  fs.unlink(path.join(__dirname, '..', url), () => {});
};

async function renderPage(req, res, extra) {
  extra = extra || {};
  const status = STATUSES.includes(req.query.status) ? req.query.status : 'all';
  const filter = status === 'all' ? {} : { status: status };

  const [apps, events, pending, approved, rejected] = await Promise.all([
    ExhibitorApplication.find(filter).sort({ createdAt: -1 }).lean(),
    Events.find().lean(),
    ExhibitorApplication.countDocuments({ status: 'pending' }),
    ExhibitorApplication.countDocuments({ status: 'approved' }),
    ExhibitorApplication.countDocuments({ status: 'rejected' })
  ]);

  const byId = {};
  events.forEach((e) => { byId[String(e._id)] = e; });
  const applications = apps.map((a) => {
    const e = a.eventId ? byId[String(a.eventId)] : null;
    return Object.assign({}, a, {
      eventTitle: a.eventId ? (e ? (e.title || e.name || e.eventName || 'Untitled') : 'Event removed') : 'General profile'
    });
  });

  res.render('admin/applications', {
    title: 'Applications · EventSphere',
    crumb: 'Applications',
    applications,
    status,
    counts: { all: pending + approved + rejected, pending, approved, rejected },
    done: req.query.done || '',
    error: req.query.error || '',
    editing: extra.editing || null,     // edit chal raha ho to application
    form: extra.form || {},
    formError: extra.formError || ''
  });
}

exports.list = async (req, res) => {
  try {
    await renderPage(req, res);
  } catch (err) {
    console.log('Applications list error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

exports.approve = async (req, res) => {
  try {
    await ExhibitorApplication.findByIdAndUpdate(req.params.id, { status: 'approved', rejectionReason: '' });
    res.redirect('/admin/applications?done=approved');
  } catch (err) {
    console.log('Approve error:', err.message);
    res.redirect('/admin/applications?error=failed');
  }
};

exports.reject = async (req, res) => {
  try {
    const reason = String(req.body.reason || '').trim();
    if (!reason) return res.redirect('/admin/applications?error=reason');
    await ExhibitorApplication.findByIdAndUpdate(req.params.id, { status: 'rejected', rejectionReason: reason });
    res.redirect('/admin/applications?done=rejected');
  } catch (err) {
    console.log('Reject error:', err.message);
    res.redirect('/admin/applications?error=failed');
  }
};

exports.editForm = async (req, res) => {
  try {
    const app = await ExhibitorApplication.findById(req.params.id).lean();
    if (!app) return res.redirect('/admin/applications?error=failed');
    await renderPage(req, res, { editing: app, form: app });
  } catch (err) {
    console.log('Edit form error:', err.message);
    res.redirect('/admin/applications?error=failed');
  }
};

exports.update = async (req, res) => {
  try {
    const app = await ExhibitorApplication.findById(req.params.id);
    if (!app) return res.redirect('/admin/applications?error=failed');

    if (exhibitorController.hasMissing(req.body)) {
      return renderPage(req, res, {
        editing: app.toObject(),
        form: Object.assign({}, app.toObject(), req.body),
        formError: 'Please fill in all the required fields.'
      });
    }

    const data = exhibitorController.buildData(req.body, req.files);
    if (data.companyLogo) removeFile(app.companyLogo);
    if (data.documentUrl) removeFile(app.documentUrl);

    Object.assign(app, data);
    await app.save();
    res.redirect('/admin/applications?done=updated');
  } catch (err) {
    console.log('Update error:', err.message);
    res.redirect('/admin/applications?error=failed');
  }
};

exports.remove = async (req, res) => {
  try {
    const app = await ExhibitorApplication.findByIdAndDelete(req.params.id);
    if (app) { removeFile(app.companyLogo); removeFile(app.documentUrl); }
    res.redirect('/admin/applications?done=deleted');
  } catch (err) {
    console.log('Delete error:', err.message);
    res.redirect('/admin/applications?error=failed');
  }
};


exports.approve = async (req, res) => {
  try {
    const app = await ExhibitorApplication.findByIdAndUpdate(
      req.params.id,
      { status: 'approved', rejectionReason: '' },
      { new: true }
    );
    if (app && app.exhibitorId) {
      await notifyUser(app.exhibitorId, 'Application Approved', `Your application for ${app.companyName} has been approved!`);
    }
    res.redirect('/admin/applications?done=approved');
  } catch (err) {
    console.log('Approve error:', err.message);
    res.redirect('/admin/applications?error=failed');
  }
};

exports.reject = async (req, res) => {
  try {
    const reason = String(req.body.reason || '').trim();
    if (!reason) return res.redirect('/admin/applications?error=reason');
    const app = await ExhibitorApplication.findByIdAndUpdate(
      req.params.id,
      { status: 'rejected', rejectionReason: reason },
      { new: true }
    );
    if (app && app.exhibitorId) {
      await notifyUser(app.exhibitorId, 'Application Rejected', `Your application for ${app.companyName} was rejected: ${reason}`);
    }
    res.redirect('/admin/applications?done=rejected');
  } catch (err) {
    console.log('Reject error:', err.message);
    res.redirect('/admin/applications?error=failed');
  }
};
