const { notFound } = require('../utils/errors');
const { wantsJson } = require('./request');
const config = require('../config/env');

const notFoundHandler = (req, res, next) => next(notFound());

function statusOf(err) {
  if (err.status || err.statusCode) return err.status || err.statusCode;
  if (err.name === 'ValidationError') return 400;
  if (err.name === 'CastError') return 404;
  return 500;
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = statusOf(err);
  if (status >= 500) console.error(err);
  const message = status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message;

  if (res.headersSent) return res.end();
  if (wantsJson(req)) return res.status(status).json({ error: message });

  // Rule violations on a form submission: show the message on the page the user came from.
  if ([400, 409].includes(status) && !['GET', 'HEAD'].includes(req.method) && req.backTo && req.flash) {
    req.flash('danger', message);
    return res.redirect(req.backTo);
  }

  res.status(status);
  const data = { title: `Error ${status}`, status, message, stack: config.isProduction ? null : (status >= 500 ? err.stack : null) };
  if (res.page) return res.page('errors/error', data, 'public').catch(() => res.send(message));
  return res.send(message);
}

module.exports = { notFoundHandler, errorHandler };
