/* Synchronizer-token CSRF protection tied to the server-side session. */
const crypto = require('crypto');
const { AppError } = require('../utils/errors');

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// Multipart bodies can only be read after Multer runs, so these routes verify the token there.
const UPLOAD_ROUTES = [
  /^\/citizen\/complaints\/?$/,
  /^\/citizen\/complaints\/[a-f\d]{24}\/?$/,
  /^\/(staff|admin)\/complaints\/[a-f\d]{24}\/status\/?$/
];

function matches(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function verifyCsrf(req, res, next) {
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (!matches(sent, req.session.csrfToken)) {
    return next(new AppError('Your form session expired or is invalid. Reload the page and try again.', 403));
  }
  return next();
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  if (SAFE.has(req.method)) return next();
  if (req.is('multipart/form-data') && UPLOAD_ROUTES.some((r) => r.test(req.path))) return next();
  return verifyCsrf(req, res, next);
}

module.exports = { csrfProtection, verifyCsrf };
