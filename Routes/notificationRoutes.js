const express = require('express');
const router = express.Router();
const c = require('../Controllers/notificationController');

router.use((req, res, next) => {
  if (!req.session || !req.session.user) return res.redirect('/auth/login');
  next();
});

router.get('/', c.page);
router.get('/go/:id', c.go);
router.post('/read-all', c.readAll);          
router.post('/:id/read', c.readOne);
router.post('/:id/delete', c.remove);
router.post('/clear-read', c.clearRead);

module.exports = router;