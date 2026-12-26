const dashboardFor = (role) =>
  ({ admin: '/admin/dashboard', exhibitor: '/exhibitor/dashboard', attendee: '/attendee/dashboard' }[role] || '/auth/login');

exports.requireRole = (...roles) => (req, res, next) => {
  const user = req.session && req.session.user;

  if (!user) return res.redirect('/auth/login');

  if (!roles.includes(user.role)) return res.redirect(dashboardFor(user.role));

  res.set('Cache-Control', 'no-store');
  next();
};

exports.dashboardFor = dashboardFor;