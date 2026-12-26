const express = require('express');
const router = express.Router();
const userController = require('../Controllers/userController');
const onboardingController = require('../Controllers/onboardingController');
const attendeeDashboard = require('../Controllers/attendeeDashboardController');
const passController = require('../Controllers/passController');
const feedbackController = require('../Controllers/feedbackController');
const attendeeGate = require('../Middleware/attendeeGate');
const csrfProtect = require('../Middleware/csrfProtect');
const { requireRole } = require('../Middleware/authMiddleware');
const { reminders } = require('../Utils/notify');

router.use(requireRole('attendee'));

router.get('/onboarding', csrfProtect, onboardingController.page);
router.post('/onboarding/profile', csrfProtect, onboardingController.saveProfile);
router.post('/onboarding/register/:id', csrfProtect, onboardingController.register);

router.get('/settings', userController.csrfProtect, userController.getProfile);
router.post('/settings', userController.uploadPhoto, userController.csrfProtect, userController.postProfile);
router.post('/settings/password', userController.csrfProtect, userController.changePassword);
router.post('/settings/photo/remove', userController.csrfProtect, userController.removePhoto);

router.use(attendeeGate);

router.use(reminders);

// Root redirect
router.get('/', (req, res) => res.redirect('/attendee/dashboard'));

router.get('/dashboard', csrfProtect, attendeeDashboard.dashboard);

router.get('/pass', csrfProtect, passController.show);
router.get('/pass/:id', csrfProtect, passController.show);

router.use('/', require('./attendeeExploreRoutes'));

// Feedback
router.get('/feedback', userController.csrfProtect, feedbackController.getForm);
router.post('/feedback', userController.csrfProtect, feedbackController.postForm);

// Messages
router.use('/messages', require('./messageRoutes'));

module.exports = router;