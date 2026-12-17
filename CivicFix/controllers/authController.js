const authService = require('../services/authService');
const { homeFor, safePath, wantsJson } = require('../middleware/request');

/** Regenerates the session ID at login to prevent session fixation. */
function startSession(req, user) {
  const { returnTo } = req.session;
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = String(user._id);
      return resolve(returnTo);
    });
  });
}

const showLogin = (req, res) => res.page('auth/login', { title: 'Log in' }, 'public');
const showRegister = (req, res) => res.page('auth/register', { title: 'Create account' }, 'public');

async function register(req, res) {
  req.backTo = '/auth/register';
  const user = await authService.register(req.data);
  await startSession(req, user);
  req.flash('success', `Welcome to CivicFix, ${user.name}!`);
  res.redirect('/citizen/dashboard');
}

async function login(req, res) {
  let user;
  try {
    user = await authService.authenticate(req.data.email, req.data.password);
  } catch (err) {
    if (err.status !== 401) throw err;
    res.locals.loginFailed = true;
    if (wantsJson(req)) return res.status(401).json({ error: err.message });
    req.flash('danger', err.message);
    req.session.formOld = { email: req.data.email };
    return res.redirect('/auth/login');
  }
  const returnTo = await startSession(req, user);
  req.flash('success', `Signed in as ${user.name}.`);
  return res.redirect(safePath(returnTo, homeFor(user)));
}

function logout(req, res, next) {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('civicfix.sid');
    return res.redirect('/auth/login?loggedOut=1');
  });
}

const showProfile = (req, res) => res.page('auth/profile', { title: 'My profile' });

async function updateProfile(req, res) {
  await authService.updateProfile(req.user._id, req.data);
  req.flash('success', 'Profile updated.');
  res.redirect('/profile');
}

async function changePassword(req, res) {
  req.backTo = '/profile';
  await authService.changePassword(req.user._id, req.data.currentPassword, req.data.newPassword);
  req.flash('success', 'Password changed.');
  res.redirect('/profile');
}

module.exports = { showLogin, showRegister, register, login, logout, showProfile, updateProfile, changePassword };
