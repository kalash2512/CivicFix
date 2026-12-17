const User = require('../models/User');
const { ROLES } = require('../utils/constants');
const { AppError, forbidden } = require('../utils/errors');
const { wantsJson, homeFor } = require('./request');

/** Loads the logged-in user on every request so deactivation takes effect immediately. */
async function loadUser(req, res, next) {
  res.locals.currentUser = null;
  if (!req.session.userId) return next();
  const user = await User.findById(req.session.userId).lean();
  if (!user || !user.isActive) {
    return req.session.destroy(() => {
      res.clearCookie('civicfix.sid');
      res.redirect('/auth/login');
    });
  }
  delete user.password;
  req.user = user;
  res.locals.currentUser = user;
  return next();
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (wantsJson(req)) return next(new AppError('Please log in to continue.', 401));
  if (req.method === 'GET') req.session.returnTo = req.originalUrl;
  req.flash('warning', 'Please log in to continue.');
  return res.redirect('/auth/login');
}

/** Role-based access control. Use after requireAuth. */
const requireRole = (...roles) => (req, res, next) => (
  roles.includes(req.user.role) ? next() : next(forbidden('Your account does not have access to this area.'))
);

const redirectIfAuth = (req, res, next) => (req.user ? res.redirect(homeFor(req.user)) : next());

module.exports = {
  loadUser, requireAuth, requireRole, redirectIfAuth,
  citizenOnly: [requireAuth, requireRole(ROLES.CITIZEN)],
  staffOnly: [requireAuth, requireRole(ROLES.STAFF)],
  adminOnly: [requireAuth, requireRole(ROLES.ADMIN)]
};
