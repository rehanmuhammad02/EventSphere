const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const User = require('../Models/Users');

const ROLES = ['admin', 'exhibitor', 'attendee'];
const STATUSES = ['active', 'pending', 'blocked'];
const MESSAGES = {
  created: { success: 'User added successfully.' },
  updated: { success: 'User updated successfully.' },
  deleted: { success: 'User deleted successfully.' },
  self: { error: 'You cannot delete your own account.' },
  notfound: { error: 'User not found.' },
  failed: { error: 'Something went wrong! Try again.' }
};

const FIELDS = 'fullName email role status profileImage isVerified createdAt';

function findAccount(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return User.findById(id).select(FIELDS);
}

async function renderUsers(req, res, { editing = null, addForm = null, success = null, error = null } = {}) {
  const users = await User.find().select(FIELDS).sort({ createdAt: -1 }).lean();
  res.render('admin/users', {
    users,
    editing,
    addForm,
    currentId: String(req.session.user._id),
    success,
    error
  });
}

exports.list = async (req, res) => {
  try {
    await renderUsers(req, res, MESSAGES[req.query.msg]);
  } catch (error) {
    console.log('User List Error:', error);
    res.status(500).send('Could not load users.');
  }
};

exports.postCreate = async (req, res) => {
  const fullName = String(req.body.fullName || '').trim();
  const email = String(req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  const role = String(req.body.role || '');
  const status = String(req.body.status || '');

  const fail = (error) => renderUsers(req, res, { addForm: { fullName, email, role, status, error } });

  try {
    if (!fullName || !email) return await fail('Name and email are required.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return await fail('Please enter a valid email.');
    if (password.length < 8) return await fail('Password must be at least 8 characters.');
    if (!ROLES.includes(role) || !STATUSES.includes(status)) return await fail('Invalid role or status.');
    if (await User.exists({ email })) return await fail('This email is already used by another user.');

    await User.create({
      fullName,
      email,
      password: await bcrypt.hash(password, 10),
      role,
      status,
      isVerified: true 
    });
    res.redirect('/admin/users?msg=created');
  } catch (error) {
    if (error.code === 11000) {
      return fail('This email is already used by another user.')
        .catch(() => res.redirect('/admin/users?msg=failed'));
    }
    console.log('Create User Error:', error);
    res.redirect('/admin/users?msg=failed');
  }
};

exports.getEdit = async (req, res) => {
  try {
    const account = await findAccount(req.params.id);
    if (!account) return res.redirect('/admin/users?msg=notfound');
    await renderUsers(req, res, { editing: account });
  } catch (error) {
    console.log('Edit User Error:', error);
    res.redirect('/admin/users?msg=failed');
  }
};

exports.postEdit = async (req, res) => {
  let account;
  try {
    account = await findAccount(req.params.id);
    if (!account) return res.redirect('/admin/users?msg=notfound');

    const fullName = String(req.body.fullName || '').trim();
    const email = String(req.body.email || '').toLowerCase().trim();
    if (!fullName || !email) return await renderUsers(req, res, { editing: account, error: 'Name and email are required.' });

    const isSelf = String(account._id) === String(req.session.user._id);
    if (!isSelf) {
      const { role, status } = req.body;
      if (!ROLES.includes(role) || !STATUSES.includes(status)) {
        return await renderUsers(req, res, { editing: account, error: 'Invalid role or status.' });
      }
      account.role = role;
      account.status = status;
    }

    const emailChanged = account.email !== email;
    account.fullName = fullName;
    account.email = email;
    if (emailChanged) {
      account.set({ resetPasswordToken: undefined, resetPasswordExpire: undefined });
    }
    await account.save({ validateModifiedOnly: true });

    if (isSelf) {
      req.session.user.fullName = fullName;
      req.session.user.email = email;
    }
    res.redirect('/admin/users?msg=updated');
  } catch (error) {
    if (error.code === 11000 && account) {
      return renderUsers(req, res, { editing: account, error: 'This email is already used by another user.' })
        .catch(() => res.redirect('/admin/users?msg=failed'));
    }
    console.log('Update User Error:', error);
    res.redirect('/admin/users?msg=failed');
  }
};

exports.remove = async (req, res) => {
  try {
    const { id } = req.params;
    if (id === String(req.session.user._id)) return res.redirect('/admin/users?msg=self');
    if (!mongoose.isValidObjectId(id)) return res.redirect('/admin/users?msg=notfound');

    const deleted = await User.findByIdAndDelete(id);
    res.redirect('/admin/users?msg=' + (deleted ? 'deleted' : 'notfound'));
  } catch (error) {
    console.log('Delete User Error:', error);
    res.redirect('/admin/users?msg=failed');
  }
};

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const PROFILE_FIELDS = 'fullName email role profileImage createdAt';
const PROFILE_MESSAGES = {
  password: { success: 'Password changed successfully.' },
  removed: { success: 'Profile photo removed.' },
  updated: { success: 'Profile updated successfully.' },
  photo: { error: 'Photo must be a JPG, PNG or WEBP image under 2 MB.' },
  failed: { error: 'Something went wrong! Try again.' }
};

exports.csrfProtect = (req, res, next) => {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;
  if (req.method === 'POST' && req.body?._csrf !== req.session.csrf) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(403).send('Form expired. Go back, refresh the page and try again.');
  }
  next();
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => fs.mkdir(UPLOAD_DIR, { recursive: true }, (err) => cb(err, UPLOAD_DIR)),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + IMAGE_TYPES[file.mimetype])
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new Error('Invalid file type')))
}).single('profileImage');

exports.uploadPhoto = (req, res, next) => {
  upload(req, res, (error) => {
    if (error) return res.redirect(req.baseUrl + '/settings?msg=photo');
    next();
  });
};

function removeUpload(req) {
  if (req.file) fs.unlink(req.file.path, () => {});
}

function renderProfile(req, res, account, { success = null, error = null, pwError = null } = {}) {
  res.render('admin/settings', { account, success, error, pwError, base: req.baseUrl + '/settings' });
}

exports.getProfile = async (req, res) => {
  try {
    const account = await User.findById(req.session.user._id).select(PROFILE_FIELDS);
    if (!account) return res.redirect('/auth/logout');
    renderProfile(req, res, account, PROFILE_MESSAGES[req.query.msg]);
  } catch (error) {
    console.log('Profile Page Error:', error);
    res.status(500).send('Could not load your profile.');
  }
};

exports.postProfile = async (req, res) => {
  try {
    const account = await User.findById(req.session.user._id).select(PROFILE_FIELDS);
    if (!account) {
      removeUpload(req);
      return res.redirect('/auth/logout');
    }

    const fullName = String(req.body.fullName || '').trim();
    account.fullName = fullName;

    let problem = null;
    if (fullName.length < 2 || fullName.length > 60) problem = 'Name must be 2 to 60 characters.';

    if (problem) {
      removeUpload(req);
      return renderProfile(req, res, account, { error: problem });
    }

    if (req.file) account.profileImage = '/uploads/' + req.file.filename;
    await account.save({ validateModifiedOnly: true });

    req.session.user.fullName = account.fullName;
    req.session.user.profileImage = account.profileImage;

    res.redirect(req.baseUrl + '/settings?msg=updated');
  } catch (error) {
    removeUpload(req);
    console.log('Profile Update Error:', error);
    res.redirect(req.baseUrl + '/settings?msg=failed');
  }
};

exports.changePassword = async (req, res) => {
  try {
    const id = req.session.user._id;
    const account = await User.findById(id).select(PROFILE_FIELDS);
    const secret = await User.findById(id).select('password');
    if (!account || !secret) return res.redirect('/auth/logout');

    const current = String(req.body.currentPassword || '');
    const next = String(req.body.newPassword || '');
    const confirm = String(req.body.confirmPassword || '');

    let problem = null;
    if (!secret.password || !(await bcrypt.compare(current, secret.password))) problem = 'Current password is incorrect.';
    else if (next.length < 8) problem = 'New password must be at least 8 characters.';
    else if (next !== confirm) problem = 'New passwords do not match.';
    else if (next === current) problem = 'New password must be different from the current one.';

    if (problem) return renderProfile(req, res, account, { pwError: problem });

    secret.password = await bcrypt.hash(next, 10);
    secret.set({ resetPasswordToken: undefined, resetPasswordExpire: undefined });
    await secret.save({ validateModifiedOnly: true });

    res.redirect(req.baseUrl + '/settings?msg=password');
  } catch (error) {
    console.log('Change Password Error:', error);
    res.redirect(req.baseUrl + '/settings?msg=failed');
  }
};

exports.removePhoto = async (req, res) => {
  try {
    const account = await User.findById(req.session.user._id).select(PROFILE_FIELDS);
    if (!account) return res.redirect('/auth/logout');

    const oldImage = account.profileImage || '';
    account.profileImage = '';
    await account.save({ validateModifiedOnly: true });
    req.session.user.profileImage = '';

    if (oldImage.startsWith('/uploads/')) {
      fs.unlink(path.join(UPLOAD_DIR, path.basename(oldImage)), () => {});
    }
    res.redirect(req.baseUrl + '/settings?msg=removed');
  } catch (error) {
    console.log('Remove Photo Error:', error);
    res.redirect(req.baseUrl + '/settings?msg=failed');
  }
};