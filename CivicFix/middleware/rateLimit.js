const { rateLimit } = require('express-rate-limit');

function createLimiters(enabled) {
  const make = (options) => rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !enabled,
    handler: (req, res, next) => next(Object.assign(new Error('Too many attempts. Please wait a few minutes and try again.'), { status: 429 })),
    ...options
  });
  return {
    general: make({ windowMs: 15 * 60 * 1000, limit: 1500 }),
    login: make({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
      requestWasSuccessful: (req, res) => !res.locals.loginFailed }),
    register: make({ windowMs: 60 * 60 * 1000, limit: 20 }),
    write: make({ windowMs: 15 * 60 * 1000, limit: 200 })
  };
}

module.exports = createLimiters;
