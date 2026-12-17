const complaints = require('../services/complaintService');
const analytics = require('../services/analyticsService');
const categories = require('../services/categoryService');
const users = require('../services/userService');
const reports = require('../services/reportService');
const Complaint = require('../models/Complaint');
const { paginate } = require('../utils/helpers');
const { ROLES, STATUS, OPEN_STATUSES } = require('../utils/constants');

async function dashboard(req, res) {
  const data = await analytics.adminDashboard();
  res.page('admin/dashboard', { title: 'Admin dashboard', ...data, needsChart: true, scripts: ['charts'] });
}

async function list(req, res) {
  const base = req.query.withdrawn === '1' ? { 'withdrawal.isWithdrawn': true } : { ...complaints.NOT_WITHDRAWN };
  const [result, categoryList] = await Promise.all([
    paginate(Complaint, complaints.buildFilter(req.query, base), {
      page: req.query.page, sort: complaints.sortFor(req.query.sort), populate: complaints.LIST_POPULATE
    }),
    categories.listAll()
  ]);
  const exportQuery = new URLSearchParams(req.query);
  exportQuery.delete('page');
  res.page('admin/complaints', {
    title: 'All complaints', ...result, categories: categoryList, exportQuery: exportQuery.toString()
  });
}

async function exportCsv(req, res) {
  const csv = await reports.complaintsCsv(req.query);
  res.attachment(`civicfix-complaints-${new Date().toISOString().slice(0, 10)}.csv`);
  res.type('text/csv; charset=utf-8').send(csv);
}

async function map(req, res) {
  const [markers, categoryList] = await Promise.all([complaints.mapMarkers(req.query), categories.listAll()]);
  res.page('complaints/map', {
    title: 'Complaint map', markers, categories: categoryList, linkBase: '/admin/complaints/', needsMap: true, scripts: ['maps']
  });
}

async function show(req, res) {
  const detail = await complaints.getDetail(req.params.id, req.user);
  const [staffList, nearby, performance] = await Promise.all([
    users.activeStaff(), complaints.nearby(detail.complaint), analytics.staffPerformance()
  ]);
  const load = new Map(performance.map((p) => [String(p._id), p.pending]));
  res.page('complaints/detail', {
    title: detail.complaint.complaintId, ...detail, nearby,
    staffList: staffList.map((s) => ({ ...s, pending: load.get(String(s._id)) || 0 })),
    needsMap: true, scripts: ['maps']
  });
}

/** Wraps a complaint action: run it, show a message, return to the complaint page. */
const action = (run, message) => async (req, res) => {
  req.backTo = `/admin/complaints/${req.params.id}`;
  await run(req);
  req.flash('success', message);
  res.redirect(req.backTo);
};

const updateStatus = action((r) => complaints.updateStatus(r.params.id, r.user, r.data, r.files), 'Status updated.');
const assign = action((r) => complaints.assign(r.params.id, r.user, r.data), 'Complaint assigned.');
const urgency = action((r) => complaints.changeUrgency(r.params.id, r.user, r.data.urgency), 'Urgency updated.');
const reject = action((r) => complaints.reject(r.params.id, r.user, r.data.reason), 'Complaint rejected.');
const remark = action((r) => complaints.addRemark(r.params.id, r.user, r.data.remarks), 'Remark added.');
const duplicate = action((r) => complaints.reviewDuplicate(r.params.id, r.user, r.data.decision), 'Duplicate review saved.');

async function overdue(req, res) {
  const base = { status: { $in: OPEN_STATUSES }, expectedResolutionDate: { $lt: new Date() }, ...complaints.NOT_WITHDRAWN };
  const result = await paginate(Complaint, complaints.buildFilter(req.query, base), {
    page: req.query.page, sort: { expectedResolutionDate: 1 }, populate: complaints.LIST_POPULATE
  });
  res.page('admin/overdue', { title: 'Overdue complaints', ...result });
}

async function duplicates(req, res) {
  const status = ['pending', 'confirmed', 'dismissed'].includes(req.query.review) ? req.query.review : 'pending';
  const result = await paginate(Complaint, { 'duplicate.reviewStatus': status, ...complaints.NOT_WITHDRAWN }, {
    page: req.query.page,
    populate: [{ path: 'duplicate.matches.complaint', select: 'complaintId title status' }]
  });
  res.page('admin/duplicates', { title: 'Duplicate flags', ...result, review: status });
}

async function analyticsPage(req, res) {
  const data = await analytics.adminDashboard();
  res.page('admin/staff-performance', { title: 'Staff workload', ...data });
}

/* ---- citizens ---- */
async function citizens(req, res) {
  const result = await users.listByRole(ROLES.CITIZEN, req.query);
  res.page('admin/citizens', { title: 'Citizens', ...result });
}

async function citizenDetail(req, res) {
  const citizen = await users.findByRole(req.params.id, ROLES.CITIZEN);
  const [status, recent] = await Promise.all([
    analytics.statusCounts({ user: citizen._id }),
    Complaint.find({ user: citizen._id }).sort({ createdAt: -1 }).limit(20).populate(complaints.LIST_POPULATE).lean()
  ]);
  res.page('admin/citizen', { title: citizen.name, citizen: citizen.toObject(), status, recent });
}

async function toggleCitizen(req, res) {
  req.backTo = '/admin/citizens';
  const user = await users.toggleActive(req.params.id, ROLES.CITIZEN);
  req.flash('success', `${user.name} ${user.isActive ? 'activated' : 'deactivated'}.`);
  res.redirect(req.backTo);
}

/* ---- staff ---- */
async function staff(req, res) {
  const result = await users.listByRole(ROLES.STAFF, req.query);
  res.page('admin/staff', { title: 'Maintenance staff', ...result });
}

const newStaff = (req, res) => res.page('admin/staff-form', { title: 'Add staff member', staff: null });

async function createStaff(req, res) {
  req.backTo = '/admin/staff/new';
  await users.createStaff(req.data);
  req.flash('success', 'Staff account created.');
  res.redirect('/admin/staff');
}

async function editStaff(req, res) {
  const member = await users.findByRole(req.params.id, ROLES.STAFF);
  res.page('admin/staff-form', { title: `Edit ${member.name}`, staff: member.toObject() });
}

async function updateStaff(req, res) {
  req.backTo = `/admin/staff/${req.params.id}/edit`;
  await users.updateStaff(req.params.id, req.data);
  req.flash('success', 'Staff account updated.');
  res.redirect('/admin/staff');
}

async function toggleStaff(req, res) {
  req.backTo = '/admin/staff';
  const user = await users.toggleActive(req.params.id, ROLES.STAFF);
  req.flash('success', `${user.name} ${user.isActive ? 'activated' : 'deactivated'}.`);
  res.redirect(req.backTo);
}

/* ---- categories ---- */
async function categoryPage(req, res) {
  res.page('admin/categories', { title: 'Categories', items: await categories.listWithUsage() });
}

const categoryAction = (run, message) => async (req, res) => {
  req.backTo = '/admin/categories';
  await run(req);
  req.flash('success', message);
  res.redirect(req.backTo);
};

module.exports = {
  dashboard, list, exportCsv, map, show, updateStatus, assign, urgency, reject, remark, duplicate, overdue, duplicates,
  analyticsPage, citizens, citizenDetail, toggleCitizen, staff, newStaff, createStaff, editStaff, updateStaff, toggleStaff,
  categoryPage,
  createCategory: categoryAction((r) => categories.create(r.data), 'Category created.'),
  updateCategory: categoryAction((r) => categories.update(r.params.id, r.data), 'Category updated.'),
  toggleCategory: categoryAction((r) => categories.toggle(r.params.id), 'Category status changed.'),
  deleteCategory: categoryAction((r) => categories.remove(r.params.id), 'Category deleted.')
};
