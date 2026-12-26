const mongoose = require('mongoose');
const { notify, notifyRole, notifyMany } = require('./notify');

const ON = { adminNewUser: false, adminNewFeedback: false };

const OWNER_KEYS = ['exhibitor', 'exhibitorId', 'user', 'userId', 'applicant', 'createdBy', 'bookedBy', 'allocatedTo', 'assignedTo', 'owner'];
const ownerKey = (schema) => OWNER_KEYS.find((k) => schema.path(k));
const enumOf = (schema, p) => (schema.path(p) && schema.path(p).enumValues) || [];
const homeOf = (role) => ({ admin: '/admin/dashboard', exhibitor: '/exhibitor/dashboard', attendee: '/attendee/dashboard' }[role] || '/');
const nice = (s) => String(s || '').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const idOf = (v) => (v && v._id ? v._id : v);
const run = (fn) => setImmediate(() => { Promise.resolve().then(fn).catch((e) => console.log('notify hook skipped:', e.message)); });

// schema ki pehchan (model ka naam nahi, uske fields se)
function kindOf(schema) {
  const has = (p) => !!schema.path(p);
  if (has('title') && has('message') && (has('isRead') || has('read') || has('seen'))) return null;   // Notification khud
  if (has('fullName') && has('email') && has('role') && has('password')) return 'user';
  if (has('conversation') && has('sender') && has('text')) return 'message';
  if (has('booth') && has('exhibitor') && has('amount') && has('orderId')) return 'payment';
  if (has('subject') && has('message') && has('rating') && has('category')) return 'feedback';
  if (has('attendeeId') && has('type') && has('sessionId') && has('ticketCode')) return 'registration';
  if ((has('boothNumber') || has('number')) && has('status') && enumOf(schema, 'status').some((v) => /allocated|available/.test(v))) return 'booth';
  if (has('title') && has('startDate') && has('endDate') && has('location')) return 'event';
  if (has('status') && ownerKey(schema) && !has('boothNumber') && !has('booth') && !has('conversation') && !has('role')
      && enumOf(schema, 'status').some((v) => /approved/i.test(v))) return 'application';
  return null;
}

/* ---------- handlers ---------- */
const H = {
  async user(doc, f) {
    if (f.isNew) {
      await notify(doc._id, { title: 'Welcome to EventSphere', message: 'Your account is ready. Complete your profile to get started.', link: homeOf(doc.role), type: 'welcome' });
      if (ON.adminNewUser && doc.role !== 'admin') await notifyRole('admin', { title: 'New ' + doc.role + ' registered', message: (doc.fullName || 'A user') + ' (' + (doc.email || '') + ') just joined.', link: '/admin/users', type: 'user' });
    } else if (f.statusChanged && doc.status) {
      const msg = { active: 'Your account is now active.', blocked: 'Your account has been blocked. Please contact the admin.', pending: 'Your account is pending review.' }[doc.status];
      if (msg) await notify(doc._id, { title: 'Account ' + doc.status, message: msg, link: homeOf(doc.role), type: 'account' });
    }
  },

  async message(doc) {
    const Conv = mongoose.models.Conversation, User = mongoose.models.User;
    if (!Conv || !User) return;
    const conv = await Conv.findById(doc.conversation).select('participants').lean();
    if (!conv) return;
    const sender = await User.findById(doc.sender).select('fullName').lean();
    const others = conv.participants.filter((p) => String(p) !== String(doc.sender));
    const users = await User.find({ _id: { $in: others } }).select('role').lean();
    for (const u of users) {
      await notify(u._id, {
        title: 'New message from ' + ((sender && sender.fullName) || 'someone'),
        message: String(doc.text || '').slice(0, 120),
        link: '/' + u.role + '/messages?c=' + conv._id, type: 'message'
      }, { dedupe: true });
    }
  },

  async payment(doc, f) {
    if (!(doc.status === 'paid' && (f.statusChanged || f.isNew))) return;
    const amt = doc.amount != null ? ' (' + doc.amount + ' ' + (doc.currency || '') + ')' : '';
    await notify(idOf(doc.exhibitor), { title: 'Payment received', message: 'Your booth payment' + amt + ' was successful. Receipt ' + (doc.receiptNo || doc.orderId) + '.', link: '/exhibitor/payments/receipt/' + doc.orderId, type: 'payment' });
    await notifyRole('admin', { title: 'Booth payment received', message: 'Order ' + doc.orderId + amt + ' has been paid.', link: '/admin/booths', type: 'payment' });
  },

  async feedback(doc, f) {
    if (f.isNew) {
      if (ON.adminNewFeedback) await notifyRole('admin', { title: 'New feedback: ' + String(doc.subject || '').slice(0, 60), message: (doc.rating || '') + '/5 from a ' + (doc.role || 'user') + '.', link: '/admin/feedback', type: 'feedback' });
    } else if (f.replyChanged && doc.adminReply) {
      await notify(idOf(doc.user), { title: 'Admin replied to your feedback', message: String(doc.adminReply).slice(0, 120), link: '/' + (doc.role || 'attendee') + '/feedback', type: 'feedback' });
    }
  },

  async registration(doc, f) {
    if (f.isNew && doc.type === 'registered' && !doc.sessionId) {
      await notify(idOf(doc.attendeeId), { title: 'Entry pass ready', message: 'You are registered. Show your QR pass at the gate.', link: '/attendee/pass', type: 'pass' });
    }
  },

  async booth(doc, f, schema) {
    const ok = f.statusChanged && /allocated|booked/i.test(doc.status || '');
    const ok2 = f.statusChanged && /available/i.test(doc.status || '') && f.prevOwner;
    const key = ownerKey(schema);
    const owner = key && doc[key];
    const num = doc.boothNumber || doc.number || '';
    if (ok && owner) await notify(idOf(owner), { title: 'Booth allocated: ' + num, message: 'Booth ' + num + ' is now yours. Add your products and staff details.', link: '/exhibitor/booths', type: 'booth' });
    else if (ok2) await notify(idOf(f.prevOwner), { title: 'Booth released: ' + num, message: 'Booth ' + num + ' was released.', link: '/exhibitor/booths', type: 'booth' });
  },

  async application(doc, f, schema) {
    const key = ownerKey(schema);
    const owner = key && doc[key];
    if (f.isNew) {
      await notifyRole('admin', { title: 'New exhibitor application', message: (doc.companyName || doc.company || 'An exhibitor') + ' applied for a booth.', link: '/admin/applications', type: 'application' });
      if (owner) await notify(idOf(owner), { title: 'Application submitted', message: 'We received your application. You will be notified once it is reviewed.', link: '/exhibitor/dashboard', type: 'application' });
    } else if (f.statusChanged && owner) {
      const st = String(doc.status || '');
      const good = /approv/i.test(st), bad = /reject|declin/i.test(st);
      await notify(idOf(owner), {
        title: 'Application ' + st.toLowerCase(),
        message: good ? 'Congratulations! Your application was approved. You can now choose and pay for a booth.' : (bad ? 'Your application was not approved.' + (doc.adminNote ? ' ' + doc.adminNote : '') : 'Status: ' + nice(st) + '.'),
        link: good ? '/exhibitor/booths' : '/exhibitor/dashboard', type: 'application'
      });
    }
  },

  async event(doc, f) {
    if (f.isNew && doc.status !== 'cancelled') {
      await notifyRole(['attendee', 'exhibitor'], { title: 'New expo: ' + String(doc.title || '').slice(0, 80), message: (doc.location || '') + (doc.startDate ? ' · ' + new Date(doc.startDate).toISOString().slice(0, 10) : ''), link: '/attendee/expos', type: 'event' });
    }
  }
};

/* ---------- plugin ---------- */
mongoose.plugin(function notifyPlugin(schema) {
  const kind = kindOf(schema);
  if (!kind) return;
  const key = ownerKey(schema);

  // async/no-arg hooks (Mongoose 9 mein next nahi hota)
  schema.pre('save', function () {
    this.$locals = this.$locals || {};
    this.$locals.__nf = {
      isNew: this.isNew,
      statusChanged: !this.isNew && this.isModified('status'),
      replyChanged: !this.isNew && this.isModified('adminReply')
    };
  });
  schema.post('save', function (doc) {
    const f = (doc.$locals && doc.$locals.__nf) || { isNew: false };
    run(() => H[kind](doc, f, schema));
  });

  // findOneAndUpdate / findByIdAndUpdate / updateOne: sirf wahan jahan status (ya adminReply) set hua
  const fromUpdate = (doc, query) => {
    if (!doc) return;
    const upd = (query.getUpdate && query.getUpdate()) || {};
    const set = Object.assign({}, upd, upd.$set || {});
    if (!('status' in set) && !('adminReply' in set)) return;
    const plain = Object.assign({}, doc.toObject ? doc.toObject() : doc);
    const merged = Object.assign(plain, { status: set.status !== undefined ? set.status : plain.status, adminReply: set.adminReply !== undefined ? set.adminReply : plain.adminReply });
    const f = { isNew: false, statusChanged: 'status' in set, replyChanged: 'adminReply' in set, prevOwner: null };
    run(() => H[kind](merged, f, schema));
  };
  schema.post('findOneAndUpdate', function (doc) { fromUpdate(doc, this); });
  schema.post('updateOne', function () {
    const q = this;
    const upd = (q.getUpdate && q.getUpdate()) || {};
    if (!('status' in upd) && !(upd.$set && 'status' in upd.$set)) return;
    run(async () => { const doc = await q.model.findOne(q.getFilter()).lean(); fromUpdate(doc, q); });
  });
});

module.exports = { kindOf };