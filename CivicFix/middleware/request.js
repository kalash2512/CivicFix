const { ROLES } = require('../utils/constants');

const wantsJson = (req) => req.xhr || req.accepts(['html', 'json']) === 'json' || Boolean(req.is('application/json'));

const homeFor = (user) => ({
  [ROLES.ADMIN]: '/admin/dashboard',
  [ROLES.STAFF]: '/staff/dashboard',
  [ROLES.CITIZEN]: '/citizen/dashboard'
}[user.role]);

/** Only allow redirects to paths inside this application. */
const safePath = (p, fallback) => (typeof p === 'string' && /^\/(?![/\\])[\w\-./?=&%]*$/.test(p) ? p : fallback);

module.exports = { wantsJson, homeFor, safePath };
