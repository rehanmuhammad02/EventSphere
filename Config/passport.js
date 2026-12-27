const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const User = require('../Models/Users');

const googleEnabled = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

if (googleEnabled) {
  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/auth/google/callback',
    passReqToCallback: true
  }, async (req, accessToken, refreshToken, profile, done) => {
    try {
      const email = ((profile.emails && profile.emails[0] && profile.emails[0].value) || '').toLowerCase();
      if (!email) return done(null, false);

      const photo = (profile.photos && profile.photos[0] && profile.photos[0].value) || '';
      const role = ['attendee', 'exhibitor'].includes(req.query.state) ? req.query.state : 'attendee';

      let user = await User.findOne({ email });
      if (!user) {
        user = new User({
          email,
          fullName: profile.displayName || email.split('@')[0],
          googleId: profile.id,
          role,
          profileImage: photo,
          isVerified: true            
        });
      } else {
        user.googleId = user.googleId || profile.id;
        user.isVerified = true;
        if (!user.profileImage && photo) user.profileImage = photo;
      }
      await user.save();
      done(null, user);
    } catch (error) {
      done(error);
    }
  }));
}

passport.googleEnabled = googleEnabled;
module.exports = passport;