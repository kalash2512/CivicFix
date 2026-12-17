const express = require('express');
const auth = require('../controllers/authController');
const { redirectIfAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const rules = require('../validators/authValidators');

module.exports = (limiters) => {
  const router = express.Router();
  router.get('/login', redirectIfAuth, auth.showLogin);
  router.post('/login', limiters.login, redirectIfAuth, rules.login, validate('/auth/login'), auth.login);
  router.get('/register', redirectIfAuth, auth.showRegister);
  router.post('/register', limiters.register, redirectIfAuth, rules.register, validate('/auth/register'), auth.register);
  router.post('/logout', auth.logout);
  return router;
};
