const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const User = require('../Models/Users');
const { dashboardFor } = require('../Middleware/authMiddleware');
const { notifyRole } = require('../Utils/notify');
const CODE_TTL_SECONDS = 60;            
const MAX_RESENDS = 5;                  
const RESEND_WINDOW_MS = 60 * 60 * 1000;

const RESET_LINK_TTL_MS = 60 * 60 * 1000;          
const MAX_RESETS = 3;                             
const RESET_WINDOW_MS = 24 * 60 * 60 * 1000;
const APP_URL = () => (process.env.APP_URL || 'http://localhost:5000').replace(/\/$/, '');

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: Number(process.env.EMAIL_PORT) || 587,
  secure: Number(process.env.EMAIL_PORT) === 465,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  },
  tls: { rejectUnauthorized: false }
});

function secondsLeftFor(user) {
  if (!user.verifyCodeExpire) return 0;
  const ms = new Date(user.verifyCodeExpire).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 1000));
}

function renderVerify(res, user, opts = {}) {
  return res.render('auth/emailverification', {
    email: user.email,
    secondsLeft: secondsLeftFor(user),
    resendCount: user.verifyResendCount || 0,
    error: opts.error || null,
    success: opts.success || null
  });
}

async function issueCode(user, { countResend = false } = {}) {
  const otp = crypto.randomInt(100000, 1000000).toString();

  await transporter.sendMail({
    from: `"EventSphere Support" <${process.env.EMAIL_USER}>`,
    to: user.email,
    subject: 'Your EventSphere verification code',
    html: `<h3>Verify your email</h3>
           <p>Hi ${user.fullName}, your 6-digit verification code is:</p>
           <p style="font-size:26px;letter-spacing:6px;"><b>${otp}</b></p>
           <p>This code expires in ${CODE_TTL_SECONDS} seconds.</p>`
  });

  user.verifyCode = otp;
  user.verifyCodeExpire = new Date(Date.now() + CODE_TTL_SECONDS * 1000);

  if (countResend) {
    user.verifyResendCount = (user.verifyResendCount || 0) + 1;
    if (!user.verifyResendResetAt) {
      user.verifyResendResetAt = new Date(Date.now() + RESEND_WINDOW_MS);
    }
  }
  await user.save();

  console.log(`OTP for ${user.email}: ${otp}`); 
}

function loginSession(req, user) {
  req.session.user = {
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    profileImage: user.profileImage
  };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function findByResetToken(token) {
  return User.findOne({
    resetPasswordToken: hashToken(token),
    resetPasswordExpire: { $gt: Date.now() }
  });
}

/* =========================================================
   1. REGISTER
   ========================================================= */
exports.getRegister = (req, res) => {
  if (req.session.user) return res.redirect(dashboardFor(req.session.user.role));
  res.render('auth/register', { error: null });
};

exports.postRegister = async (req, res) => {
  const fail = (msg) => res.render('auth/register', { error: msg });

  try {
    const fullName = (req.body.fullName || '').trim();
    const email = (req.body.email || '').toLowerCase().trim();
    const { password, confirmPassword, role } = req.body;
    const agreedToTerms = req.body.agreeTerms === 'on';

    if (!fullName || !email || !password) return fail('Please fill in all required fields.');
    if (!['attendee', 'exhibitor'].includes(role)) return fail('Please choose a valid role.');
    if (password.length < 8) return fail('Password must be at least 8 characters.');
    if (password !== confirmPassword) return fail('Passwords do not match!');
    if (!agreedToTerms) return fail('You must accept the Terms & Conditions and Privacy Policy.');

    let user = await User.findOne({ email });
    if (user && user.isVerified) return fail('Email already registered! Please sign in.');

    if (!user) user = new User({ email });
    user.fullName = fullName;
    user.password = await bcrypt.hash(password, 10);
    user.role = role;
    user.isVerified = false;
    if (req.file) user.profileImage = '/uploads/' + req.file.filename;
    await user.save();

    await notifyRole('admin', 'New User Registered', `${user.fullName} (${user.email}) registered as ${user.role}.`);

    req.session.verifyEmail = user.email;

    try {
      await issueCode(user);
    } catch (mailError) {
      console.log('Mail Error:', mailError.message);
      return renderVerify(res, user, { error: 'We could not send the email. Please press "Resend code".' });
    }
     
    res.redirect('/auth/verify-code');
  } catch (error) {
    console.log('Register Error:', error);
    fail(error.message || 'Something went wrong! Try again.');
  }
};

/* =========================================================
   2. EMAIL VERIFICATION
   ========================================================= */
exports.getVerifyCode = async (req, res) => {
  try {
    const email = req.session.verifyEmail;
    if (!email) return res.redirect('/auth/register');

    const user = await User.findOne({ email });
    if (!user) return res.redirect('/auth/register');
    if (user.isVerified) return res.redirect('/auth/login');

    const notice = req.query.from === 'login'
      ? 'Your email is not verified yet. Enter the code we sent to your email.'
      : null;

    renderVerify(res, user, { success: notice });
  } catch (error) {
    console.log('Verify Page Error:', error);
    res.redirect('/auth/register');
  }
};

exports.postVerifyCode = async (req, res) => {
  try {
    const email = (req.session.verifyEmail || req.body.email || '').toLowerCase().trim();
    const code = String(req.body.code || '').trim();

    const user = await User.findOne({ email });
    if (!user) return res.redirect('/auth/register');
    if (user.isVerified) return res.redirect('/auth/login');

    if (!user.verifyCode || secondsLeftFor(user) <= 0) {
      return renderVerify(res, user, { error: 'Code expired. Please request a new one.' });
    }
    if (user.verifyCode !== code) {
      return renderVerify(res, user, { error: 'Invalid verification code!' });
    }

    user.isVerified = true;
    user.verifyCode = undefined;
    user.verifyCodeExpire = undefined;
    user.verifyResendCount = 0;
    user.verifyResendResetAt = undefined;
    await user.save();

    req.session.verifyEmail = null;
    loginSession(req, user);
    res.redirect(dashboardFor(user.role));
  } catch (error) {
    console.log('Verify Code Error:', error);
    res.redirect('/auth/register');
  }
};

exports.postResendCode = async (req, res) => {
  try {
    const email = (req.session.verifyEmail || req.body.email || '').toLowerCase().trim();
    const user = await User.findOne({ email });
    if (!user) return res.redirect('/auth/register');
    if (user.isVerified) return res.redirect('/auth/login');

    if (user.verifyResendResetAt && Date.now() > new Date(user.verifyResendResetAt).getTime()) {
      user.verifyResendCount = 0;
      user.verifyResendResetAt = undefined;
    }

    if ((user.verifyResendCount || 0) >= MAX_RESENDS) {
      return renderVerify(res, user, { error: `Limit over! You can request a code only ${MAX_RESENDS} times per hour.` });
    }

    try {
      await issueCode(user, { countResend: true });
    } catch (mailError) {
      console.log('Resend Mail Error:', mailError.message);
      return renderVerify(res, user, { error: 'Failed to send the email. Please try again.' });
    }

    req.session.verifyEmail = user.email;
    renderVerify(res, user, {
      success: `A new code has been sent (${user.verifyResendCount}/${MAX_RESENDS} used).`
    });
  } catch (error) {
    console.log('Resend Error:', error);
    res.redirect('/auth/verify-code');
  }
};

/* =========================================================
   3. LOGIN
   ========================================================= */
exports.getLogin = (req, res) => {
  if (req.session.user) return res.redirect(dashboardFor(req.session.user.role));

  let error = null;
  let success = null;
  if (req.query.reset === 'success') success = 'Password changed! Please sign in with your new password.';
  if (req.query.error === 'google') error = 'Google sign in failed. Please try again.';
  if (req.query.error === 'google_setup') error = 'Google sign in is not set up yet.';
  if (req.query.error === 'blocked') error = 'Your account is blocked by Admin.';
  res.render('auth/login', { error, success });
};

exports.postLogin = async (req, res) => {
  const fail = (msg) => res.render('auth/login', { error: msg, success: null });

  try {
    const email = (req.body.email || '').toLowerCase().trim();
    const { password } = req.body;

    const user = await User.findOne({ email });
    if (!user) return fail('Invalid email or password!');

    if (!user.password) {
      return fail('This account uses Google sign in. Use "Continue with Google", or reset your password.');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return fail('Invalid email or password!');

    if (user.status === 'blocked') return fail('Your account is blocked by Admin.');

    if (!user.isVerified && user.role !== 'admin') {
      req.session.verifyEmail = user.email;

      if (secondsLeftFor(user) <= 0) {
        try {
          await issueCode(user);
        } catch (mailError) {
          console.log('Login Mail Error:', mailError.message);
          return renderVerify(res, user, { error: 'We could not send the email. Please press "Resend code".' });
        }
      }
      return res.redirect('/auth/verify-code?from=login');
    }

    loginSession(req, user);
    res.redirect(dashboardFor(user.role));
  } catch (error) {
    console.log('Login Error:', error);
    fail('Server Error! Try again.');
  }
};

exports.googleCallback = (req, res) => {
  const user = req.user;
  if (!user) return res.redirect('/auth/login?error=google');
  if (user.status === 'blocked') return res.redirect('/auth/login?error=blocked');

  req.session.verifyEmail = null;
  loginSession(req, user);
  res.redirect(dashboardFor(user.role));
};

/* =========================================================
   4. LOGOUT
   ========================================================= */
exports.logout = (req, res) => {
  req.session.destroy(() => {
    res.redirect('/auth/login');
  });
};

/* =========================================================
   5. FORGOT PASSWORD (email par link)
   ========================================================= */
exports.getForgotPassword = (req, res) => {
  res.render('auth/forgotPassword', { error: null, success: null });
};

exports.postForgotPassword = async (req, res) => {
  const show = (error, success = null) => res.render('auth/forgotPassword', { error, success });

  try {
    const email = (req.body.email || '').toLowerCase().trim();
    const user = await User.findOne({ email });

    if (!user) return show('No account found with this email!');
    if (user.status === 'blocked') return show('Your account is blocked by Admin.');

    const now = Date.now();
    const recent = (user.resetRequests || []).filter(
      (date) => now - new Date(date).getTime() < RESET_WINDOW_MS
    );

    if (recent.length >= MAX_RESETS) {
      const oldest = Math.min(...recent.map((date) => new Date(date).getTime()));
      const hours = Math.ceil((oldest + RESET_WINDOW_MS - now) / (60 * 60 * 1000));
      return show(`Limit over! Password reset is allowed only ${MAX_RESETS} times in 24 hours. Try again in about ${hours} hour(s).`);
    }

    const token = crypto.randomBytes(32).toString('hex');
    const link = `${APP_URL()}/auth/reset-password/${token}`;

    await transporter.sendMail({
      from: `"EventSphere Support" <${process.env.EMAIL_USER}>`,
      to: user.email,
      subject: 'Reset your password - EventSphere',
      html: `<h3>Password Reset Request</h3>
             <p>Click the button below to set a new password:</p>
             <p><a href="${link}" style="display:inline-block;padding:12px 24px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;">Reset password</a></p>
             <p>Or copy this link into your browser:<br>${link}</p>
             <p>This link expires in 1 hour. If you did not request this, ignore this email.</p>`
    });

    user.resetPasswordToken = hashToken(token);
    user.resetPasswordExpire = new Date(now + RESET_LINK_TTL_MS);
    user.resetRequests = [...recent, new Date(now)];
    await user.save();

    show(null, `Reset link sent to your email! (${user.resetRequests.length}/${MAX_RESETS} used in 24 hours)`);
  } catch (error) {
    console.log('Forgot Password Error:', error);
    show('Failed to send email. Try again!');
  }
};

/* =========================================================
   6. RESET PASSWORD (link wala page)
   ========================================================= */
const EXPIRED_MSG = 'This reset link is invalid or expired. Please request a new one.';

exports.getResetPassword = async (req, res) => {
  try {
    const user = await findByResetToken(req.params.token);
    if (!user) return res.render('auth/forgotPassword', { error: EXPIRED_MSG, success: null });

    res.render('auth/resetPassword', { token: req.params.token, error: null });
  } catch (error) {
    console.log('Reset Page Error:', error);
    res.redirect('/auth/forgot-password');
  }
};

exports.postResetPassword = async (req, res) => {
  const { token } = req.params;
  const fail = (msg) => res.render('auth/resetPassword', { token, error: msg });

  try {
    const user = await findByResetToken(token);
    if (!user) return res.render('auth/forgotPassword', { error: EXPIRED_MSG, success: null });

    const password = String(req.body.password || '');
    const confirmPassword = String(req.body.confirmPassword || '');

    if (password.length < 8) return fail('Password must be at least 8 characters.');
    if (password !== confirmPassword) return fail('Passwords do not match!');

    user.password = await bcrypt.hash(password, 10);
    user.resetPasswordToken = undefined;   // link sirf ek baar chalega
    user.resetPasswordExpire = undefined;
    user.isVerified = true;                // email ka link khola, to email verified hai
    user.verifyCode = undefined;
    user.verifyCodeExpire = undefined;
    await user.save();

    res.redirect('/auth/login?reset=success');
  } catch (error) {
    console.log('Reset Password Error:', error);
    fail('Server Error! Try again.');
  }
};