const Feedback = require('../Models/Feedback');

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

exports.list = async (req, res) => {
  try {
    const status = ['open', 'resolved'].includes(req.query.status) ? req.query.status : 'all';
    const type = ['suggestion', 'issue'].includes(req.query.type) ? req.query.type : 'all';
    const role = ['exhibitor', 'attendee'].includes(req.query.role) ? req.query.role : 'all';

    const filter = {};
    if (status === 'open') filter.status = { $ne: 'resolved' };
    if (status === 'resolved') filter.status = 'resolved';
    if (type !== 'all') filter.type = type;
    if (role !== 'all') filter.role = role;

    const [items, resolved, total] = await Promise.all([
      Feedback.find(filter).sort({ createdAt: -1 }).lean(),
      Feedback.countDocuments({ status: 'resolved' }),
      Feedback.countDocuments({})
    ]);

    res.render('admin/feedback', {
      title: 'Feedback · EventSphere',
      crumb: 'Feedback',
      items,
      status,
      type,
      role,
      counts: { all: total, open: total - resolved, resolved },
      done: req.query.done || '',
      error: req.query.error || ''
    });
  } catch (err) {
    console.log('Feedback list error:', err.message);
    res.status(500).send('Something went wrong');
  }
};

exports.reply = async (req, res) => {
  try {
    const update = { adminNote: clean(req.body.adminNote).slice(0, 1000) };
    if (req.body.mode === 'resolve') update.status = 'resolved';
    await Feedback.findByIdAndUpdate(req.params.id, update);
    res.redirect('/admin/feedback?done=' + (update.status ? 'resolved' : 'replied'));
  } catch (err) {
    console.log('Feedback reply error:', err.message);
    res.redirect('/admin/feedback?error=failed');
  }
};

exports.setStatus = async (req, res) => {
  try {
    const status = req.body.status === 'resolved' ? 'resolved' : 'open';
    await Feedback.findByIdAndUpdate(req.params.id, { status });
    res.redirect('/admin/feedback?done=' + (status === 'resolved' ? 'resolved' : 'reopened'));
  } catch (err) {
    console.log('Feedback status error:', err.message);
    res.redirect('/admin/feedback?error=failed');
  }
};

exports.remove = async (req, res) => {
  try {
    await Feedback.findByIdAndDelete(req.params.id);
    res.redirect('/admin/feedback?done=deleted');
  } catch (err) {
    console.log('Feedback delete error:', err.message);
    res.redirect('/admin/feedback?error=failed');
  }
};