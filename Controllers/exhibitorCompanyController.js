const path = require('path');
const fs = require('fs');
const ExhibitorApplication = require('../Models/ExhibitorApplications');
const exhibitorController = require('./exhibitorController');
const { notifyRole } = require('../Utils/notify');

const myId = (req) => req.session.user._id || req.session.user.id;

const removeFile = (url) => {
  if (!url || !url.startsWith('/uploads/applications/')) return;
  fs.unlink(path.join(__dirname, '..', url), () => {});
};

const latest = (req) => ExhibitorApplication.findOne({ exhibitorId: myId(req) }).sort({ createdAt: -1 });

function render(req, res, app, extra) {
  extra = extra || {};
  res.render('exhibitor/company', {
    title: 'Company profile · EventSphere',
    crumb: 'Settings',
    app,
    form: extra.form || app,
    error: extra.error || '',
    saved: !!extra.saved
  });
}

exports.getCompany = async (req, res) => {
  try {
    const app = await latest(req).lean();
    if (!app || app.status === 'rejected') return res.redirect('/exhibitor/apply');
    render(req, res, app, { saved: req.query.saved === '1' });
  } catch (err) {
    console.log('Company page error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

exports.postCompany = async (req, res) => {
  try {
    const app = await latest(req);
    if (!app || app.status === 'rejected') return res.redirect('/exhibitor/apply');

    if (exhibitorController.hasMissing(req.body)) {
      return render(req, res, app.toObject(), {
        form: Object.assign({}, app.toObject(), req.body),
        error: 'Please fill in all the required fields.'
      });
    }

    const data = exhibitorController.buildData(req.body, req.files);
    if (data.companyLogo) removeFile(app.companyLogo);
    if (data.documentUrl) removeFile(app.documentUrl);

    Object.assign(app, data);
    await app.save();

    try {
      await notifyRole('admin', 'Exhibitor profile updated', `${app.companyName} updated its company profile.`);
    } catch (e) { console.log('Notify error:', e.message); }

    res.redirect('/exhibitor/company?saved=1');
  } catch (err) {
    console.log('Company update error:', err.message);
    res.status(500).send('Something went wrong');
  }
};