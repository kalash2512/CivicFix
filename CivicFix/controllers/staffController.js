const complaints = require('../services/complaintService');
const analytics = require('../services/analyticsService');
const categories = require('../services/categoryService');
const Complaint = require('../models/Complaint');
const { paginate } = require('../utils/helpers');
const { STATUS, OPEN_STATUSES } = require('../utils/constants');

async function dashboard(req, res) {
  const data = await analytics.staffDashboard(req.user._id);
  res.page('staff/dashboard', { title: 'Staff dashboard', ...data, needsChart: true, scripts: ['charts'] });
}

const VIEWS = {
  pending: () => ({ status: STATUS.ASSIGNED }),
  'in-progress': () => ({ status: STATUS.IN_PROGRESS }),
  completed: () => ({ status: STATUS.RESOLVED }),
  overdue: () => ({ status: { $in: OPEN_STATUSES }, expectedResolutionDate: { $lt: new Date() } })
};

async function list(req, res) {
  const view = Object.hasOwn(VIEWS, req.query.view) ? req.query.view : '';
  const base = { assignedStaff: req.user._id, ...complaints.NOT_WITHDRAWN, ...(view && VIEWS[view]()) };
  // Open work is ordered by deadline; the full and completed lists show the newest first.
  const defaultSort = ['pending', 'in-progress', 'overdue'].includes(view) ? 'deadline' : 'newest';
  const [result, categoryList] = await Promise.all([
    paginate(Complaint, complaints.buildFilter(req.query, base), {
      page: req.query.page,
      sort: complaints.sortFor(req.query.sort || defaultSort),
      populate: complaints.LIST_POPULATE
    }),
    categories.listAll()
  ]);
  const titles = { pending: 'Pending tasks', 'in-progress': 'Tasks in progress', completed: 'Completed tasks', overdue: 'Overdue assignments' };
  res.page('staff/complaints', { title: titles[view] || 'My assignments', ...result, categories: categoryList, view,
    defaultSortLabel: defaultSort === 'deadline' ? 'Deadline' : 'Newest' });
}

async function map(req, res) {
  const markers = await complaints.mapMarkers(req.query, { assignedStaff: req.user._id, ...complaints.NOT_WITHDRAWN });
  res.page('complaints/map', { title: 'Assignment map', markers, linkBase: '/staff/complaints/', needsMap: true, scripts: ['maps'] });
}

async function show(req, res) {
  const detail = await complaints.getDetail(req.params.id, req.user);
  const nearby = [];
  res.page('complaints/detail', {
    title: detail.complaint.complaintId, ...detail, nearby, staffList: [], needsMap: true, scripts: ['maps']
  });
}

async function updateStatus(req, res) {
  req.backTo = `/staff/complaints/${req.params.id}`;
  await complaints.updateStatus(req.params.id, req.user, req.data, req.files);
  req.flash('success', `Status updated to ${req.data.status}.`);
  res.redirect(req.backTo);
}

async function remark(req, res) {
  req.backTo = `/staff/complaints/${req.params.id}`;
  await complaints.addRemark(req.params.id, req.user, req.data.remarks);
  req.flash('success', 'Progress remark added.');
  res.redirect(req.backTo);
}

module.exports = { dashboard, list, map, show, updateStatus, remark };
