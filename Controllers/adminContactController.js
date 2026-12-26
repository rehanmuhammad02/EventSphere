const ContactMessage = require('../Models/ContactMessage');
const { sendContactReply } = require('../Utils/contactMail');

const ISSUE_TOPICS = ['Technical support', 'Booth or payment'];

const asCard = (m) => ({
  _id: m._id,
  subject: m.topic || 'General question',
  type: ISSUE_TOPICS.indexOf(m.topic) > -1 ? 'issue' : 'suggestion',
  role: m.user ? 'registered user' : 'visitor',
  message: m.message,
  status: m.status === 'closed' ? 'resolved' : 'open',
  adminNote: m.adminReply || '',
  userName: m.name,
  userEmail: m.email,
  createdAt: m.createdAt
});

exports.list = async (req, res) => {
  try {
    const status = ['all', 'open', 'resolved'].indexOf(req.query.status) > -1 ? req.query.status : 'all';
    const filter = {};
    if (status === 'open') filter.status = { $in: ['new', 'read'] };
    if (status === 'resolved') filter.status = 'closed';
    const [rows, all, open, resolved] = await Promise.all([
      ContactMessage.find(filter).sort({ createdAt: -1 }).limit(200).lean(),
      ContactMessage.countDocuments(),
      ContactMessage.countDocuments({ status: { $in: ['new', 'read'] } }),
      ContactMessage.countDocuments({ status: 'closed' })
    ]);
    res.render('admin/contact', {
      title: 'Contact · EventSphere',
      user: req.session.user,
      items: rows.map(asCard),
      status,
      counts: { all, open, resolved },
      done: String(req.query.done || ''),
      error: String(req.query.error || '')
    });
  } catch (e) {
    console.log('Admin contact list failed:', e.message);
    res.status(500).send('Could not load contact messages.');
  }
};

exports.reply = async (req, res) => {
  try {
    const reply = String(req.body.adminNote || '').trim().slice(0, 2000);
    const m = await ContactMessage.findById(req.params.id);
    if (!m) return res.redirect('/admin/contact?error=failed');
    if (!reply) return res.redirect('/admin/contact?error=empty');
    m.adminReply = reply;
    m.repliedAt = new Date();
    m.status = req.body.mode === 'resolve' ? 'closed' : 'read';
    let sent = false;
    try { sent = await sendContactReply(m.email, m.name, m.topic, m.message, reply); } catch (e) { console.log('Contact reply email failed:', e.message); }
    m.emailed = sent;
    await m.save();
    return res.redirect('/admin/contact?done=' + (sent ? 'replied' : 'saved'));
  } catch (e) {
    console.log('Contact reply failed:', e.message);
    return res.redirect('/admin/contact?error=failed');
  }
};

exports.setStatus = async (req, res) => {
  try {
    const resolve = req.body.status === 'resolved';
    await ContactMessage.findByIdAndUpdate(req.params.id, { status: resolve ? 'closed' : 'new' });
    return res.redirect('/admin/contact?done=' + (resolve ? 'resolved' : 'reopened'));
  } catch (e) {
    return res.redirect('/admin/contact?error=failed');
  }
};

exports.remove = async (req, res) => {
  try {
    await ContactMessage.findByIdAndDelete(req.params.id);
    return res.redirect('/admin/contact?done=deleted');
  } catch (e) {
    return res.redirect('/admin/contact?error=failed');
  }
};