const Notification = require('../models/Notification');
const User = require('../models/User');
const { ROLES, PAGE_SIZE } = require('../utils/constants');
const { paginate, assertObjectId } = require('../utils/helpers');
const { notFound } = require('../utils/errors');

const clip = (s) => (s.length > 300 ? `${s.slice(0, 297)}...` : s);

function notify(userId, complaint, type, message) {
  return Notification.create({ user: userId, complaint: complaint?._id || null, type, message: clip(message) });
}

async function notifyAdmins(complaint, type, message) {
  const admins = await User.find({ role: ROLES.ADMIN, isActive: true }).select('_id').lean();
  if (!admins.length) return;
  await Notification.insertMany(admins.map((a) => ({
    user: a._id, complaint: complaint._id, type, message: clip(message)
  })));
}

const unreadCount = (userId) => Notification.countDocuments({ user: userId, isRead: false });

const recent = (userId, limit = 5) => Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(limit).lean();

const list = (userId, { page, unread } = {}) => paginate(
  Notification,
  unread ? { user: userId, isRead: false } : { user: userId },
  { page, limit: PAGE_SIZE + 5 }
);

async function markRead(userId, id) {
  assertObjectId(id, 'Notification');
  const note = await Notification.findOneAndUpdate(
    { _id: id, user: userId }, { isRead: true }, { returnDocument: 'after' }
  );
  if (!note) throw notFound('Notification');
  return note;
}

const markAllRead = (userId) => Notification.updateMany({ user: userId, isRead: false }, { isRead: true });

module.exports = { notify, notifyAdmins, unreadCount, recent, list, markRead, markAllRead };
