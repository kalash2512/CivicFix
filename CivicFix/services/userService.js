const User = require('../models/User');
const Complaint = require('../models/Complaint');
const { ROLES, OPEN_STATUSES } = require('../utils/constants');
const { paginate, escapeRegex, assertObjectId } = require('../utils/helpers');
const { notFound, conflict } = require('../utils/errors');

async function listByRole(role, { q, state, page } = {}) {
  const filter = { role };
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  if (state === 'active') filter.isActive = true;
  if (state === 'inactive') filter.isActive = false;
  const result = await paginate(User, filter, { page });

  const field = role === ROLES.STAFF ? 'assignedStaff' : 'user';
  const match = { [field]: { $in: result.items.map((u) => u._id) }, 'withdrawal.isWithdrawn': false };
  const counts = await Complaint.aggregate([
    { $match: match },
    { $group: {
      _id: `$${field}`,
      total: { $sum: 1 },
      open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } }
    } }
  ]);
  const byUser = new Map(counts.map((c) => [String(c._id), c]));
  result.items = result.items.map((u) => ({
    ...u,
    totalComplaints: byUser.get(String(u._id))?.total || 0,
    openComplaints: byUser.get(String(u._id))?.open || 0
  }));
  return result;
}

async function findByRole(id, role) {
  assertObjectId(id, 'User');
  const user = await User.findOne({ _id: id, role });
  if (!user) throw notFound(role === ROLES.STAFF ? 'Staff member' : 'Citizen');
  return user;
}

const activeStaff = () => User.find({ role: ROLES.STAFF, isActive: true }).sort({ name: 1 }).lean();

async function createStaff({ name, email, password, phone, address }) {
  if (await User.exists({ email })) throw conflict('An account with this email already exists.');
  return User.create({ name, email, password, phone, address, role: ROLES.STAFF });
}

async function updateStaff(id, { name, email, phone, address, password }) {
  const staff = await findByRole(id, ROLES.STAFF);
  if (await User.exists({ email, _id: { $ne: staff._id } })) throw conflict('Another account already uses this email.');
  Object.assign(staff, { name, email, phone, address });
  if (password) staff.password = password;
  return staff.save();
}

async function toggleActive(id, role) {
  const user = await findByRole(id, role);
  if (user.isActive && role === ROLES.STAFF) {
    const open = await Complaint.countDocuments({
      assignedStaff: user._id, status: { $in: OPEN_STATUSES }, 'withdrawal.isWithdrawn': false
    });
    if (open) throw conflict(`Reassign this staff member's ${open} open complaint(s) before deactivating the account.`);
  }
  user.isActive = !user.isActive;
  return user.save();
}

module.exports = { listByRole, findByRole, activeStaff, createStaff, updateStaff, toggleActive };
