const path = require('path');
const analytics = require('../services/analyticsService');
const complaints = require('../services/complaintService');
const config = require('../config/env');
const { notFound } = require('../utils/errors');

async function landing(req, res) {
  const stats = await analytics.publicStats();
  res.page('public/landing', { title: 'CivicFix — Report. Track. Resolve.', stats, fullWidth: true }, 'public');
}

/** Uploaded photographs are only served to people allowed to see the complaint. */
async function media(req, res, next) {
  const { id, filename } = req.params;
  if (filename !== path.basename(filename) || !(await complaints.canViewMedia(id, filename, req.user))) {
    throw notFound('File');
  }
  res.set('Cache-Control', 'private, max-age=3600');
  res.sendFile(filename, { root: config.uploadDir, dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) next(notFound('File'));
  });
}

module.exports = { landing, media };
