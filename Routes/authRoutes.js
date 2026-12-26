const express = require('express');
const router = express.Router();
const multer = require('multer');
const passport = require('../Config/passport');
const authController = require('../Controllers/authController');
const legalController = require('../Controllers/legalController');

const upload = multer({ dest: 'uploads/' });

router.get('/register', authController.getRegister);
router.post('/register', upload.single('profileImage'), authController.postRegister);

router.get('/verify-code', authController.getVerifyCode);
router.post('/verify-code', authController.postVerifyCode);
router.post('/resend-code', authController.postResendCode);

router.get('/login', authController.getLogin);
router.post('/login', authController.postLogin);
router.get('/logout', authController.logout);

router.get('/google', (req, res, next) => {
  if (!passport.googleEnabled) return res.redirect('/auth/login?error=google_setup');
  const role = ['attendee', 'exhibitor'].includes(req.query.role) ? req.query.role : 'attendee';
  passport.authenticate('google', { scope: ['profile', 'email'], state: role, session: false, prompt: 'select_account' })(req, res, next);
});
router.get('/google/callback',
  (req, res, next) => {
    if (!passport.googleEnabled) return res.redirect('/auth/login?error=google_setup');
    passport.authenticate('google', { session: false, failureRedirect: '/auth/login?error=google' })(req, res, next);
  },
  authController.googleCallback
);

router.get('/forgot-password', authController.getForgotPassword);
router.post('/forgot-password', authController.postForgotPassword);
router.get('/reset-password/:token', authController.getResetPassword);
router.post('/reset-password/:token', authController.postResetPassword);

router.get('/terms', legalController.getTerms);
router.get('/privacy', legalController.getPrivacy);

module.exports = router;