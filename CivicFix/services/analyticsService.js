const Complaint = require('../models/Complaint');
const User = require('../models/User');
const { ROLES, STATUS, STATUSES, OPEN_STATUSES, URGENCIES } = require('../utils/constants');
const { timezone } = require('../config/env');

const LIVE = { 'withdrawal.isWithdrawn': false };
const overdueFilter = () => ({ ...LIVE, status: { $in: OPEN_STATUSES }, expectedResolutionDate: { $lt: new Date() } });
const hoursExpr = { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] };
const round1 = (n) => (n === null || n === undefined ? null : Math.round(n * 10) / 10);

async function statusCounts(match = {}) {
  const rows = await Complaint.aggregate([
    { $match: { ...LIVE, ...match } },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  rows.forEach((r) => { counts[r._id] = r.count; });
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const pending = OPEN_STATUSES.reduce((sum, s) => sum + counts[s], 0);
  return { counts, total, pending };
}

/** "YYYY-MM" keys for the last n months in the app time zone, oldest first. */
function monthKeys(n, now = new Date()) {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit' })
    .format(now).split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

async function monthlyTrend(months = 6) {
  const keys = monthKeys(months);
  const by = (field) => Complaint.aggregate([
    { $match: { ...LIVE, [field]: { $ne: null } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: `$${field}`, timezone } }, count: { $sum: 1 } } }
  ]);
  const [created, resolved] = await Promise.all([by('createdAt'), by('resolvedAt')]);
  const fill = (rows) => keys.map((k) => rows.find((r) => r._id === k)?.count || 0);
  const labels = keys.map((k) => new Date(`${k}-15T00:00:00Z`)
    .toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }));
  return { labels, submitted: fill(created), resolved: fill(resolved) };
}

const categoryDistribution = () => Complaint.aggregate([
  { $match: LIVE },
  { $group: { _id: '$category', count: { $sum: 1 } } },
  { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
  { $project: { _id: 0, label: { $ifNull: [{ $first: '$category.name' }, 'Unknown'] }, count: 1 } },
  { $sort: { count: -1, label: 1 } }
]);

const areaDistribution = (limit = 8) => Complaint.aggregate([
  { $match: LIVE },
  { $group: {
    _id: { $toLower: '$area' },
    label: { $first: '$area' },
    count: { $sum: 1 },
    open: { $sum: { $cond: [{ $in: ['$status', OPEN_STATUSES] }, 1, 0] } }
  } },
  { $sort: { count: -1, label: 1 } },
  { $limit: limit }
]);

async function resolutionTimes() {
  const match = { ...LIVE, status: STATUS.RESOLVED, resolvedAt: { $ne: null } };
  const [[overall], byCategory] = await Promise.all([
    Complaint.aggregate([{ $match: match }, { $group: { _id: null, hours: { $avg: hoursExpr } } }]),
    Complaint.aggregate([
      { $match: match },
      { $group: { _id: '$category', hours: { $avg: hoursExpr } } },
      { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
      { $project: { _id: 0, label: { $first: '$category.name' }, hours: 1 } },
      { $sort: { label: 1 } }
    ])
  ]);
  return {
    averageHours: round1(overall?.hours),
    byCategory: byCategory.map((r) => ({ label: r.label, days: round1(r.hours / 24) }))
  };
}

async function staffPerformance(staffId) {
  const staff = await User.find({ role: ROLES.STAFF, ...(staffId && { _id: staffId }) })
    .select('name email isActive').sort({ name: 1 }).lean();
  const now = new Date();
  const rows = await Complaint.aggregate([
    { $match: { ...LIVE, assignedStaff: { $in: staff.map((s) => s._id) } } },
    { $group: {
      _id: '$assignedStaff',
      total: { $sum: 1 },
      assigned: { $sum: { $cond: [{ $eq: ['$status', STATUS.ASSIGNED] }, 1, 0] } },
      inProgress: { $sum: { $cond: [{ $eq: ['$status', STATUS.IN_PROGRESS] }, 1, 0] } },
      resolved: { $sum: { $cond: [{ $eq: ['$status', STATUS.RESOLVED] }, 1, 0] } },
      overdue: { $sum: { $cond: [{ $and: [
        { $in: ['$status', OPEN_STATUSES] }, { $lt: ['$expectedResolutionDate', now] }] }, 1, 0] } },
      onTime: { $sum: { $cond: [{ $and: [
        { $eq: ['$status', STATUS.RESOLVED] }, { $lte: ['$resolvedAt', '$expectedResolutionDate'] }] }, 1, 0] } },
      hours: { $avg: { $cond: [{ $eq: ['$status', STATUS.RESOLVED] }, hoursExpr, null] } }
    } }
  ]);
  return staff.map((s) => {
    const r = rows.find((x) => String(x._id) === String(s._id)) || {};
    const resolved = r.resolved || 0;
    return {
      _id: s._id,
      name: s.name,
      email: s.email,
      isActive: s.isActive,
      total: r.total || 0,
      assigned: r.assigned || 0,
      inProgress: r.inProgress || 0,
      pending: (r.assigned || 0) + (r.inProgress || 0),
      resolved,
      overdue: r.overdue || 0,
      onTimeRate: resolved ? Math.round((r.onTime / resolved) * 100) : null,
      averageDays: round1(r.hours ? r.hours / 24 : null)
    };
  });
}

const listFields = [{ path: 'category', select: 'name' }, { path: 'assignedStaff', select: 'name' }];

async function adminDashboard() {
  const [status, overdueCount, citizens, staffCount, trend, categories, areas, times, staff, recent, overdue, duplicates, duplicateCount] =
    await Promise.all([
      statusCounts(),
      Complaint.countDocuments(overdueFilter()),
      User.countDocuments({ role: ROLES.CITIZEN }),
      User.countDocuments({ role: ROLES.STAFF }),
      monthlyTrend(),
      categoryDistribution(),
      areaDistribution(),
      resolutionTimes(),
      staffPerformance(),
      Complaint.find(LIVE).sort({ createdAt: -1 }).limit(6).populate(listFields).lean(),
      Complaint.find(overdueFilter()).sort({ expectedResolutionDate: 1 }).limit(8).populate(listFields).lean(),
      Complaint.find({ ...LIVE, 'duplicate.reviewStatus': 'pending' }).sort({ createdAt: -1 }).limit(5).lean(),
      Complaint.countDocuments({ ...LIVE, 'duplicate.reviewStatus': 'pending' })
    ]);
  return { status, overdueCount, citizens, staffCount, trend, categories, areas, times, staff, recent, overdue, duplicates, duplicateCount };
}

async function citizenDashboard(userId) {
  const [status, recent] = await Promise.all([
    statusCounts({ user: userId }),
    Complaint.find({ user: userId, ...LIVE }).sort({ updatedAt: -1 }).limit(5).populate(listFields).lean()
  ]);
  return { status, recent };
}

async function staffDashboard(staffId) {
  const mine = { ...LIVE, assignedStaff: staffId };
  const [[performance], tasks, recent, byUrgency] = await Promise.all([
    staffPerformance(staffId),
    Complaint.find({ ...mine, status: { $in: OPEN_STATUSES } }).populate(listFields).lean(),
    Complaint.find(mine).sort({ assignedAt: -1 }).limit(5).populate(listFields).lean(),
    Complaint.aggregate([
      { $match: { ...mine, status: { $in: OPEN_STATUSES } } },
      { $group: { _id: '$urgency', count: { $sum: 1 } } }
    ])
  ]);
  // Most urgent first, then the closest deadline.
  tasks.sort((a, b) => URGENCIES.indexOf(b.urgency) - URGENCIES.indexOf(a.urgency)
    || a.expectedResolutionDate - b.expectedResolutionDate);
  const urgency = URGENCIES.map((u) => byUrgency.find((r) => r._id === u)?.count || 0);
  return { performance, tasks: tasks.slice(0, 10), recent, urgency };
}

async function publicStats() {
  const { counts, total } = await statusCounts();
  return { total, resolved: counts[STATUS.RESOLVED], inProgress: counts[STATUS.IN_PROGRESS] + counts[STATUS.ASSIGNED] };
}

module.exports = {
  adminDashboard, citizenDashboard, staffDashboard, staffPerformance, statusCounts, publicStats,
  monthlyTrend, categoryDistribution, areaDistribution, resolutionTimes, monthKeys
};
