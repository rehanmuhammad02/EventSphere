require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
require('./Utils/notifyHooks'); // 1. Sab models load hone se pehle
require('./Utils/uniqueCompany');
const path = require('path');
const cors = require('cors');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const passport = require('./Config/passport');
const authController = require('./Controllers/authController');

const app = express();
const MONGO_URL = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/eventsphere';

app.set('trust proxy', 1); // Vercel proxy ke liye zaroori hai
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'Views'));

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const payRoutes = require('./Routes/paymentRoutes');
app.use('/payments/safepay', payRoutes.callback);

app.use(express.static(path.join(__dirname, 'Public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const SESSION_IDLE_MS = (Number(process.env.SESSION_IDLE_MINUTES) || 30) * 60 * 1000;

app.use(session({
  secret: process.env.SESSION_SECRET || 'eventsphere_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: MONGO_URL, ttl: SESSION_IDLE_MS / 1000, autoRemove: 'native' }), // server restart par bhi login rahega
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  }
}));

app.use(passport.initialize()); // session ke baad

// 2. User & Notifications locals middleware (routes se pehle hona zaroori hai)
app.use(async (req, res, next) => {
  const u = req.session && req.session.user;
  if (u) {
    try {
      const exists = await require('./Models/Users').exists({ _id: u._id || u.id });
      if (!exists) {
        return req.session.destroy(() => {
          res.clearCookie('connect.sid');
          if (req.method === 'GET') return res.redirect('/auth/login?error=account_removed');
          return res.status(401).send('Your account is no longer available.');
        });
      }
    } catch (err) {}
  }
  res.locals.user = (req.session && req.session.user) || null;
  next();
});
app.use(require('./Middleware/notifications'));

// Continue with Google
app.get('/auth/google', passport.authenticate('google', {
  scope: ['profile', 'email'],
  session: false,
  prompt: 'select_account'
}));

app.get('/auth/google/callback',
  passport.authenticate('google', { session: false, failureRedirect: '/auth/login?error=google' }),
  authController.googleCallback
);

// Reset password (email wale link ke liye)
app.get('/auth/reset-password/:token', authController.getResetPassword);
app.post('/auth/reset-password/:token', authController.postResetPassword);

// 3. Notifications routes
app.use('/notifications', require('./Routes/notificationRoutes'));

// Routes
const websiteRoutes = require('./Routes/websiteRoutes');
app.use('/', websiteRoutes);

const authRoutes = require('./Routes/authRoutes');
app.use('/auth', authRoutes);

const adminRoutes = require('./Routes/adminroutes');
app.use('/admin', adminRoutes);

app.use('/attendee', (req, res, next) => {
  res.locals.attendeeLocked = req.path === '/onboarding' || req.path.startsWith('/onboarding/');
  next();
});

const attendeeRoutes = require('./Routes/attendeeRoutes');
app.use('/attendee', attendeeRoutes);

const exhibitorRoutes = require('./Routes/exhibitorRoutes');
app.use('/exhibitor', require('./Middleware/exhibitorGate'));
app.use('/exhibitor', exhibitorRoutes);

// Agar paymentRoutes mein checkout/initiate routes bhi hain to unhein bhi mount kar dein:
if (payRoutes.router) {
  app.use('/payments', payRoutes.router);
} else if (typeof payRoutes === 'function') {
  app.use('/payments', payRoutes);
}

// MongoDB Connection & Server Start
const PORT = process.env.PORT || 5000;
mongoose.connect(MONGO_URL)
  .then(() => {
    console.log('MongoDB Connected to eventsphere');
    if (!process.env.VERCEL) {
      app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
      });
    }
  })
  .catch((err) => {
    console.log('DB Connection Error:', err.message);
  });

module.exports = app;
