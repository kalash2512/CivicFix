const mongoose = require('mongoose');
const { notFound } = require('./errors');
const { PAGE_SIZE, STATUS } = require('./constants');
const { timezone } = require('../config/env');

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function assertObjectId(id, what = 'Record') {
  if (!mongoose.isValidObjectId(id) || String(id).length !== 24) throw notFound(what);
  return id;
}

async function paginate(model, filter, { page = 1, sort = { createdAt: -1 }, populate = [], limit = PAGE_SIZE } = {}) {
  const total = await model.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / limit));
  const current = Math.min(Math.max(1, parseInt(page, 10) || 1), pages);
  let query = model.find(filter).sort(sort).skip((current - 1) * limit).limit(limit);
  populate.forEach((p) => { query = query.populate(p); });
  return { items: await query.lean(), total, pages, page: current };
}

const formatDate = (d) => (d ? new Intl.DateTimeFormat('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: timezone
}).format(new Date(d)) : '—');

const formatDateTime = (d) => (d ? new Intl.DateTimeFormat('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: timezone
}).format(new Date(d)) : '—');

function formatDuration(ms) {
  if (ms === null || ms === undefined) return '—';
  const hours = Math.floor(Math.abs(ms) / 3600000);
  if (hours < 1) return 'under 1 hour';
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return `${days} day${days === 1 ? '' : 's'}${rest ? ` ${rest} h` : ''}`;
}

/** Milliseconds a complaint is past its deadline; 0 when not overdue. */
function overdueMs(c, now = new Date()) {
  if (!c || !c.expectedResolutionDate) return 0;
  if (c.status === STATUS.RESOLVED || c.status === STATUS.REJECTED) return 0;
  if (c.withdrawal && c.withdrawal.isWithdrawn) return 0;
  return Math.max(0, now - new Date(c.expectedResolutionDate));
}

module.exports = {
  escapeRegex, assertObjectId, paginate, formatDate, formatDateTime, formatDuration, overdueMs
};
