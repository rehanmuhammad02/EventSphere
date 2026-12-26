const express = require('express');
const router = express.Router();
const csrfProtect = require('../Middleware/csrfProtect');
const c = require('../Controllers/attendeeExploreController');

router.use(["/expos", "/exhibitors"], csrfProtect); 

router.get('/expos', c.expos);
router.post('/expos/:id/register', c.registerExpo);
router.get('/expos/:id', c.hub);
router.post('/expos/:id/sessions/:sid/register', c.sessionRegister);
router.post('/expos/:id/sessions/:sid/bookmark', c.sessionBookmark);

router.get('/exhibitors/:id', c.exhibitor);
router.post('/exhibitors/:id/appointment', c.appointment);

module.exports = router;