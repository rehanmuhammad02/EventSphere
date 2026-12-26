const Feedback = require('../Models/Feedback');
const { notifyRole } = require('../Utils/notify');

const uid = (req) => req.session.user._id || req.session.user.id;
const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

async function renderPage(req, res, extra) {
  extra = extra || {};
  const mine = await Feedback.find({ user: uid(req) }).sort({ createdAt: -1 }).lean();
  res.render('exhibitor/form', { 
    title: 'Feedback · EventSphere',
    crumb: 'Feedback',
    basePath: req.baseUrl,
    mine,
    form: extra.form || {},
    error: extra.error || '',
    sent: !!extra.sent
  });
}

exports.getForm = async (req, res) => {
  try {
    await renderPage(req, res, { sent: req.query.sent === '1' });
  } catch (err) {
    console.log('Feedback page error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

exports.postForm = async (req, res) => {
  try {
    const b = req.body;
    const type = b.type === 'issue' ? 'issue' : 'suggestion';
    const subject = clean(b.subject).slice(0, 120);
    const message = clean(b.message).slice(0, 1500);

    if (!subject || !message) {
      return renderPage(req, res, { form: b, error: 'Please write a subject and a message.' });
    }

    const u = req.session.user;
    await Feedback.create({
      user: uid(req),
      role: u.role || '',
      userName: u.fullName || '',
      userEmail: u.email || '',
      type, subject, message
    });

    try {
      await notifyRole('admin', 'New Feedback', `${u.fullName || 'A user'} sent ${type === 'issue' ? 'an issue report' : 'a suggestion'}: ${subject}`);
    } catch (e) { console.log('Notify error:', e.message); }

    res.redirect(req.baseUrl + '/feedback?sent=1');
  } catch (err) {
    console.log('Feedback submit error:', err.message);
    renderPage(req, res, { form: req.body, error: 'Could not send your feedback. Please try again.' })
      .catch(() => res.status(500).send('Something went wrong'));
  }
};