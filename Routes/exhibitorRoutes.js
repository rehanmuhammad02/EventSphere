const express = require('express');
const router = express.Router();
const userController = require('../Controllers/userController');
const exhibitorController = require('../Controllers/exhibitorController');
const boothsController = require('../Controllers/exhibitorBoothsController');
const exhibitorCompanyController = require('../Controllers/exhibitorCompanyController');
const feedbackController = require('../Controllers/feedbackController');
const { requireRole } = require('../Middleware/authMiddleware');
const payRoutes = require('./paymentRoutes');
const pay = require('../Middleware/attachPayments');

router.use(requireRole('exhibitor'));

router.use('/payments', payRoutes.authed);

router.get('/', (req, res) => res.redirect('/exhibitor/dashboard'));

// Dashboard & Applications
router.get('/dashboard', exhibitorController.getDashboard);
router.get('/apply', exhibitorController.getApplyForm);
router.post('/apply', exhibitorController.upload, exhibitorController.postApply);

// Booths (floor plan, my booth details)
router.get('/booths', pay.exhibitor, boothsController.getBooths);
router.post('/booths/:id/cancel', pay.blockPaidCancel, boothsController.cancel);
router.post('/booths/:id/details', boothsController.saveDetails);

// Company Profile Update
router.get('/company', userController.csrfProtect, exhibitorCompanyController.getCompany);
router.post('/company', exhibitorController.upload, userController.csrfProtect, exhibitorCompanyController.postCompany);

// Messages (Exhibitor Inbox & Chat)
router.use('/messages', require('./messageRoutes'));

// Feedback (Exhibitor)
router.get('/feedback', userController.csrfProtect, feedbackController.getForm);
router.post('/feedback', userController.csrfProtect, feedbackController.postForm);

// Settings / Profile
router.get('/settings', userController.csrfProtect, userController.getProfile);
router.post('/settings', userController.uploadPhoto, userController.csrfProtect, userController.postProfile);
router.post('/settings/password', userController.csrfProtect, userController.changePassword);
router.post('/settings/photo/remove', userController.csrfProtect, userController.removePhoto);

module.exports = router;