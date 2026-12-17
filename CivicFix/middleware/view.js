/* Flash messages, shared view helpers and the layout-aware res.page() renderer. */
const constants = require('../utils/constants');
const helpers = require('../utils/helpers');
const config = require('../config/env');
const notifications = require('../services/notificationService');
const { homeFor } = require('./request');

function viewContext(req, res, next) {
  req.flash = (type, message) => {
    req.session.flash = [...(req.session.flash || []), { type, message }];
  };

  Object.assign(res.locals, {
    ...constants,
    formatDate: helpers.formatDate,
    formatDateTime: helpers.formatDateTime,
    formatDuration: helpers.formatDuration,
    overdueMs: helpers.overdueMs,
    homeFor,
    mapDefaults: config.map,
    currentPath: req.path,
    query: req.query,
    pageUrl: (page) => `${req.baseUrl}${req.path}?${new URLSearchParams({ ...req.query, page })}`,
    statusClass: (s) => `status-${String(s).toLowerCase().replace(/\s+/g, '-')}`,
    urgencyClass: (u) => `urgency-${String(u).toLowerCase()}`,
    json: (value) => JSON.stringify(value).replace(/</g, '\\u003c')
  });

  res.page = async (view, data = {}, layout = 'app') => {
    const unread = req.user && layout === 'app' ? await notifications.unreadCount(req.user._id) : 0;
    const { flash = [], formErrors = [], formOld = {} } = req.session || {};
    if (req.session) {
      delete req.session.flash;
      delete req.session.formErrors;
      delete req.session.formOld;
    }
    const locals = { title: 'CivicFix', scripts: [], needsMap: false, needsChart: false, ...data,
      flash, formErrors, old: formOld, unread };
    res.render(view, locals, (err, body) => {
      if (err) return req.next(err);
      return res.render(`layouts/${layout}`, { ...locals, body });
    });
  };
  next();
}

module.exports = viewContext;
