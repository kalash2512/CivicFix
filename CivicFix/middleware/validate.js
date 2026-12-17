const { validationResult, matchedData } = require('express-validator');
const { wantsJson } = require('./request');

const SECRET_FIELDS = ['password', 'confirmPassword', 'currentPassword', 'newPassword', '_csrf'];

/** Runs after express-validator chains. On failure the user is sent back to the form with messages. */
const validate = (backTo) => (req, res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) {
    req.data = matchedData(req, { locations: ['body'], includeOptionals: true });
    return next();
  }
  const errors = result.array({ onlyFirstError: true }).map((e) => ({ field: e.path, message: e.msg }));
  if (wantsJson(req)) return res.status(422).json({ errors });
  const old = { ...req.body };
  SECRET_FIELDS.forEach((f) => delete old[f]);
  req.session.formErrors = errors;
  req.session.formOld = old;
  return res.redirect(typeof backTo === 'function' ? backTo(req) : backTo);
};

module.exports = { validate };
