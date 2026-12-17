const complaints = require('../services/complaintService');
const analytics = require('../services/analyticsService');
const categories = require('../services/categoryService');
const notifications = require('../services/notificationService');
const { conflict } = require('../utils/errors');
const { STATUS } = require('../utils/constants');

async function dashboard(req, res) {
  const [data, latest] = await Promise.all([
    analytics.citizenDashboard(req.user._id),
    notifications.recent(req.user._id)
  ]);
  res.page('citizen/dashboard', { title: 'My dashboard', ...data, notifications: latest, needsChart: true, scripts: ['charts'] });
}

async function list(req, res) {
  const [result, categoryList] = await Promise.all([
    complaints.listMine(req.user._id, req.query),
    categories.listAll()
  ]);
  res.page('citizen/complaints', { title: 'My complaints', ...result, categories: categoryList });
}

const formPage = (res, data) => res.page('citizen/form', { needsMap: true, scripts: ['maps', 'complaint-form'], ...data });

async function newForm(req, res) {
  await formPage(res, { title: 'Submit a complaint', complaint: null, categories: await categories.listActive() });
}

async function create(req, res) {
  const complaint = await complaints.create(req.user._id, req.data, req.files);
  req.flash('success', `Complaint ${complaint.complaintId} submitted successfully.`);
  res.redirect(`/citizen/complaints/${complaint._id}`);
}

async function editForm(req, res) {
  const complaint = await complaints.findOwned(req.params.id, req.user._id);
  if (complaint.status !== STATUS.SUBMITTED || complaint.withdrawal.isWithdrawn) {
    throw conflict('A complaint can only be edited while its status is Submitted.');
  }
  await formPage(res, {
    title: `Edit ${complaint.complaintId}`,
    complaint: complaint.toObject(),
    categories: await categories.listAll()
  });
}

async function update(req, res) {
  req.backTo = `/citizen/complaints/${req.params.id}`;
  await complaints.edit(req.params.id, req.user._id, req.data, req.files);
  req.flash('success', 'Complaint updated.');
  res.redirect(`/citizen/complaints/${req.params.id}`);
}

async function withdraw(req, res) {
  req.backTo = `/citizen/complaints/${req.params.id}`;
  await complaints.withdraw(req.params.id, req.user._id, req.data.reason);
  req.flash('success', 'Complaint withdrawn.');
  res.redirect('/citizen/complaints');
}

async function show(req, res) {
  let detail;
  try {
    detail = await complaints.getDetail(req.params.id, req.user);
  } catch (err) {
    if (err.status !== 404) throw err;
    // Someone else's complaint: offer the privacy-safe public view (itself 404s if not public).
    await complaints.getPublic(req.params.id, req.user._id);
    return res.redirect(`/complaints/${req.params.id}`);
  }
  const nearby = await complaints.nearby(detail.complaint);
  return res.page('complaints/detail', {
    title: detail.complaint.complaintId, ...detail, nearby, staffList: [], needsMap: true, scripts: ['maps']
  });
}

module.exports = { dashboard, list, newForm, create, editForm, update, withdraw, show };
