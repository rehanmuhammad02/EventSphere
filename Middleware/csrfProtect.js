const crypto = require('crypto');
const fs = require('fs');

module.exports = function csrfProtect(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;

  if (req.method === 'POST' && req.body?._csrf !== req.session.csrf) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(403).send('Form expired. Go back, refresh the page and try again.');
  }
  next();
};