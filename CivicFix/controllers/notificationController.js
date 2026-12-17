const notifications = require('../services/notificationService');
const { ROLES } = require('../utils/constants');
const { wantsJson } = require('../middleware/request');

const linkFor = (user, complaintId) => {
  if (!complaintId) return '/notifications';
  const base = { [ROLES.ADMIN]: '/admin', [ROLES.STAFF]: '/staff', [ROLES.CITIZEN]: '/citizen' }[user.role];
  return `${base}/complaints/${complaintId}`;
};

async function index(req, res) {
  const unreadOnly = req.query.filter === 'unread';
  const result = await notifications.list(req.user._id, { page: req.query.page, unread: unreadOnly });
  res.page('notifications', { title: 'Notifications', ...result, unreadOnly });
}

const count = async (req, res) => res.json({ unread: await notifications.unreadCount(req.user._id) });

async function open(req, res) {
  const note = await notifications.markRead(req.user._id, req.params.id);
  res.redirect(linkFor(req.user, note.complaint));
}

async function read(req, res) {
  await notifications.markRead(req.user._id, req.params.id);
  if (wantsJson(req)) return res.json({ ok: true });
  return res.redirect('/notifications');
}

async function readAll(req, res) {
  await notifications.markAllRead(req.user._id);
  if (wantsJson(req)) return res.json({ ok: true });
  req.flash('success', 'All notifications marked as read.');
  return res.redirect('/notifications');
}

module.exports = { index, count, open, read, readAll };
