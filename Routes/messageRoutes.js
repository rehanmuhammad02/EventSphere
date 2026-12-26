const express = require('express');
const router = express.Router();
const csrfProtect = require('../Middleware/csrfProtect');
const messageController = require('../Controllers/messageController');

router.use(csrfProtect);

router.get('/', messageController.index);
router.get('/thread', messageController.thread);
router.get('/people', messageController.people);
router.get('/poll', messageController.poll);
router.post('/send', messageController.send);

module.exports = router;