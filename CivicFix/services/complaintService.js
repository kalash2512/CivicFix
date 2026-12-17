const crypto = require('crypto');
const Complaint = require('../models/Complaint');
const ComplaintUpdate = require('../models/ComplaintUpdate');
const Category = require('../models/Category');
const User = require('../models/User');
const Vote = require('../models/Vote');
const notifications = require('./notificationService');
const duplicates = require('./duplicateService');
const { saveImages, removeImages } = require('../utils/files');
const { ROLES, STATUS, STATUSES, OPEN_STATUSES, TRANSITIONS, URGENCIES, SLA_DAYS, UPLOAD_LIMITS } = require('../utils/constants');
const { paginate, escapeRegex, assertObjectId } = require('../utils/helpers');
const { AppError, notFound, forbidden, conflict } = require('../utils/errors');

const NOT_WITHDRAWN = { 'withdrawal.isWithdrawn': false };
const LIST_POPULATE = [{ path: 'category', select: 'name' }, { path: 'assignedStaff', select: 'name' }];

const deadlineFor = (urgency, from) => new Date(new Date(from).getTime() + SLA_DAYS[urgency] * 86400000);

const newComplaintId = (date = new Date()) =>
  `CF-${date.toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const addHistory = (complaint, previousStatus, newStatus, userId, remarks = '') => ComplaintUpdate.create({
  complaint: complaint._id, previousStatus, newStatus, updatedBy: userId, remarks
});

async function findOr404(id) {
  assertObjectId(id, 'Complaint');
  const complaint = await Complaint.findById(id);
  if (!complaint) throw notFound('Complaint');
  return complaint;
}

/** Loads a citizen's own complaint. Other people's complaints look like they do not exist. */
async function findOwned(id, userId) {
  const complaint = await findOr404(id);
  if (String(complaint.user) !== String(userId)) throw notFound('Complaint');
  return complaint;
}

async function assertActiveCategory(categoryId) {
  if (!(await Category.exists({ _id: categoryId, isActive: true }))) {
    throw new AppError('Please choose an active complaint category.');
  }
}

const locationFields = ({ address, area, latitude, longitude }) => ({
  address,
  area: area.replace(/\s+/g, ' ').trim().replace(/(^|\s)\p{Ll}/gu, (m) => m.toUpperCase()),
  latitude: Number(latitude),
  longitude: Number(longitude),
  location: { type: 'Point', coordinates: [Number(longitude), Number(latitude)] }
});

/* ---------------------------------------------------------------- citizen actions */

async function create(userId, data, files = []) {
  await assertActiveCategory(data.category);
  const images = await saveImages(files);
  let complaint;
  try {
    const now = new Date();
    complaint = await Complaint.create({
      complaintId: newComplaintId(now),
      user: userId,
      title: data.title,
      description: data.description,
      category: data.category,
      urgency: data.urgency,
      ...locationFields(data),
      images,
      expectedResolutionDate: deadlineFor(data.urgency, now),
      createdAt: now
    });
  } catch (err) {
    await removeImages(images);
    throw err;
  }
  await addHistory(complaint, null, STATUS.SUBMITTED, userId, 'Complaint submitted.');
  const duplicate = await duplicates.evaluate(complaint);
  await notifications.notify(userId, complaint, 'submitted', `Your complaint ${complaint.complaintId} has been submitted.`);
  await notifications.notifyAdmins(complaint, 'submitted',
    `New ${complaint.urgency.toLowerCase()} urgency complaint ${complaint.complaintId}: ${complaint.title}`
    + `${duplicate.isFlagged ? ' (possible duplicate)' : ''}`);
  return complaint;
}

async function edit(id, userId, data, files = []) {
  const complaint = await findOwned(id, userId);
  if (complaint.status !== STATUS.SUBMITTED || complaint.withdrawal.isWithdrawn) {
    throw conflict('A complaint can only be edited while its status is Submitted.');
  }
  if (String(complaint.category) !== data.category) await assertActiveCategory(data.category);

  const toRemove = [].concat(data.removeImages || []).filter((n) => complaint.images.includes(n));
  const kept = complaint.images.filter((n) => !toRemove.includes(n));
  if (kept.length + files.length > UPLOAD_LIMITS.maxFiles) {
    throw new AppError(`A complaint can have at most ${UPLOAD_LIMITS.maxFiles} photographs.`);
  }
  const added = await saveImages(files);

  // The status condition is repeated in the update so a concurrent review cannot be overwritten.
  const updated = await Complaint.findOneAndUpdate(
    { _id: complaint._id, user: userId, status: STATUS.SUBMITTED, ...NOT_WITHDRAWN },
    { $set: {
      title: data.title,
      description: data.description,
      category: data.category,
      urgency: data.urgency,
      ...locationFields(data),
      images: [...kept, ...added],
      expectedResolutionDate: deadlineFor(data.urgency, complaint.createdAt)
    } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) {
    await removeImages(added);
    throw conflict('This complaint is already being processed and can no longer be edited.');
  }
  await removeImages(toRemove);
  await addHistory(updated, STATUS.SUBMITTED, STATUS.SUBMITTED, userId, 'Complaint details edited by the citizen.');
  await duplicates.evaluate(updated);
  return updated;
}

async function withdraw(id, userId, reason = '') {
  const complaint = await findOwned(id, userId);
  const updated = await Complaint.findOneAndUpdate(
    { _id: complaint._id, user: userId, status: { $in: [STATUS.SUBMITTED, STATUS.UNDER_REVIEW] }, ...NOT_WITHDRAWN },
    { $set: { withdrawal: { isWithdrawn: true, withdrawnAt: new Date(), reason } } },
    { returnDocument: 'after' }
  );
  if (!updated) throw conflict('A complaint can only be withdrawn while Submitted or Under Review.');
  await addHistory(updated, updated.status, updated.status, userId,
    `Complaint withdrawn by the citizen.${reason ? ` Reason: ${reason}` : ''}`);
  await notifications.notifyAdmins(updated, 'status', `Complaint ${updated.complaintId} was withdrawn by the citizen.`);
  return updated;
}

/* ---------------------------------------------------------------- staff and admin actions */

function assertCanManage(complaint, actor) {
  if (actor.role === ROLES.ADMIN) return;
  if (actor.role === ROLES.STAFF && String(complaint.assignedStaff) === String(actor._id)) return;
  throw forbidden('You can only update complaints that are assigned to you.');
}

function assertNotWithdrawn(complaint) {
  if (complaint.withdrawal.isWithdrawn) throw conflict('This complaint has been withdrawn by the citizen.');
}

/** Atomically moves a complaint from the status we read to a new one. */
async function applyTransition(complaint, newStatus, set) {
  if (!TRANSITIONS[complaint.status].includes(newStatus)) {
    throw conflict(`A complaint cannot move from "${complaint.status}" to "${newStatus}".`);
  }
  const updated = await Complaint.findOneAndUpdate(
    { _id: complaint._id, status: complaint.status, assignedStaff: complaint.assignedStaff, ...NOT_WITHDRAWN },
    { $set: { status: newStatus, ...set } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw conflict('The complaint was changed by someone else. Reload the page and try again.');
  return updated;
}

/** Handles Under Review, In Progress and Resolved. */
async function updateStatus(id, actor, { status, remarks = '' }, files = []) {
  const complaint = await findOr404(id);
  assertCanManage(complaint, actor);
  assertNotWithdrawn(complaint);

  if (![STATUS.UNDER_REVIEW, STATUS.IN_PROGRESS, STATUS.RESOLVED].includes(status)) {
    throw conflict(status === STATUS.ASSIGNED || status === STATUS.REJECTED
      ? 'Use the assign or reject action for this change.'
      : 'That status change is not allowed.');
  }
  if (actor.role === ROLES.STAFF && status === STATUS.UNDER_REVIEW) throw forbidden();
  if (!TRANSITIONS[complaint.status].includes(status)) {
    throw conflict(`A complaint cannot move from "${complaint.status}" to "${status}".`);
  }
  if (status === STATUS.RESOLVED && remarks.length < 10) {
    throw new AppError('Describe how the issue was resolved (at least 10 characters).');
  }
  if (files.length && status !== STATUS.RESOLVED) {
    throw new AppError('Resolution photographs can only be attached when marking a complaint Resolved.');
  }

  const evidence = await saveImages(files);
  const set = status === STATUS.RESOLVED
    ? { resolvedAt: new Date(), resolutionNotes: remarks, resolutionEvidence: evidence }
    : {};
  let updated;
  try {
    updated = await applyTransition(complaint, status, set);
  } catch (err) {
    await removeImages(evidence);
    throw err;
  }
  await addHistory(updated, complaint.status, status, actor._id, remarks);
  if (status === STATUS.RESOLVED) {
    await notifications.notify(updated.user, updated, 'resolved', `Complaint ${updated.complaintId} has been resolved.`);
  } else {
    await notifications.notify(updated.user, updated, 'status', `Complaint ${updated.complaintId} is now "${status}".`);
  }
  return updated;
}

async function assign(id, actor, { staffId, remarks = '' }) {
  if (actor.role !== ROLES.ADMIN) throw forbidden('Only administrators can assign complaints.');
  const complaint = await findOr404(id);
  assertNotWithdrawn(complaint);
  const staff = await User.findOne({ _id: staffId, role: ROLES.STAFF, isActive: true });
  if (!staff) throw new AppError('Choose an active maintenance staff member.');
  if (![STATUS.UNDER_REVIEW, STATUS.ASSIGNED, STATUS.IN_PROGRESS].includes(complaint.status)) {
    throw conflict(complaint.status === STATUS.SUBMITTED
      ? 'Move the complaint to "Under Review" before assigning it.'
      : `A ${complaint.status.toLowerCase()} complaint cannot be assigned.`);
  }
  if (String(complaint.assignedStaff) === String(staff._id)) {
    throw conflict('The complaint is already assigned to this staff member.');
  }

  const isFirst = complaint.status === STATUS.UNDER_REVIEW;
  const newStatus = isFirst ? STATUS.ASSIGNED : complaint.status;
  const updated = await Complaint.findOneAndUpdate(
    { _id: complaint._id, status: complaint.status, assignedStaff: complaint.assignedStaff, ...NOT_WITHDRAWN },
    { $set: { assignedStaff: staff._id, assignedAt: new Date(), status: newStatus } },
    { returnDocument: 'after' }
  );
  if (!updated) throw conflict('The complaint was changed by someone else. Reload the page and try again.');

  const label = `${isFirst ? 'Assigned' : 'Reassigned'} to ${staff.name}.`;
  await addHistory(updated, complaint.status, newStatus, actor._id, remarks ? `${label} ${remarks}` : label);
  await notifications.notify(staff._id, updated, 'assigned',
    `Complaint ${updated.complaintId} has been assigned to you: ${updated.title}`);
  await notifications.notify(updated.user, updated, 'assigned',
    `Complaint ${updated.complaintId} has been assigned to our maintenance team.`);
  return updated;
}

async function reject(id, actor, reason) {
  if (actor.role !== ROLES.ADMIN) throw forbidden('Only administrators can reject complaints.');
  const complaint = await findOr404(id);
  assertNotWithdrawn(complaint);
  if (!reason || reason.trim().length < 10) throw new AppError('A rejection reason of at least 10 characters is required.');
  const updated = await applyTransition(complaint, STATUS.REJECTED, { rejectionReason: reason.trim() });
  await addHistory(updated, complaint.status, STATUS.REJECTED, actor._id, reason.trim());
  await notifications.notify(updated.user, updated, 'rejected',
    `Complaint ${updated.complaintId} was rejected: ${reason.trim()}`);
  if (updated.assignedStaff) {
    await notifications.notify(updated.assignedStaff, updated, 'rejected',
      `Complaint ${updated.complaintId} assigned to you was rejected by the administrator.`);
  }
  return updated;
}

async function addRemark(id, actor, remarks) {
  const complaint = await findOr404(id);
  assertCanManage(complaint, actor);
  assertNotWithdrawn(complaint);
  if (!OPEN_STATUSES.includes(complaint.status)) throw conflict('Remarks cannot be added to a closed complaint.');
  await addHistory(complaint, complaint.status, complaint.status, actor._id, remarks);
  await Complaint.updateOne({ _id: complaint._id }, { $set: { updatedAt: new Date() } });
  await notifications.notify(complaint.user, complaint, 'remark',
    `New update on ${complaint.complaintId}: ${remarks}`);
}

async function changeUrgency(id, actor, urgency) {
  if (actor.role !== ROLES.ADMIN) throw forbidden();
  if (!URGENCIES.includes(urgency)) throw new AppError('Invalid urgency level.');
  const complaint = await findOr404(id);
  assertNotWithdrawn(complaint);
  if (!OPEN_STATUSES.includes(complaint.status)) throw conflict('Urgency cannot be changed on a closed complaint.');
  if (complaint.urgency === urgency) return complaint;
  const previous = complaint.urgency;
  complaint.urgency = urgency;
  complaint.expectedResolutionDate = deadlineFor(urgency, complaint.createdAt);
  await complaint.save();
  await addHistory(complaint, complaint.status, complaint.status, actor._id,
    `Urgency changed from ${previous} to ${urgency}; resolution deadline recalculated.`);
  await notifications.notify(complaint.user, complaint, 'status',
    `Urgency of ${complaint.complaintId} was changed to ${urgency}.`);
  if (complaint.assignedStaff) {
    await notifications.notify(complaint.assignedStaff, complaint, 'status',
      `Urgency of assigned complaint ${complaint.complaintId} is now ${urgency}.`);
  }
  return complaint;
}

async function reviewDuplicate(id, actor, decision) {
  if (actor.role !== ROLES.ADMIN) throw forbidden();
  if (!['confirmed', 'dismissed'].includes(decision)) throw new AppError('Invalid review decision.');
  const complaint = await findOr404(id);
  if (!complaint.duplicate.matches.length) throw conflict('This complaint has no duplicate flag to review.');
  await Complaint.updateOne({ _id: complaint._id }, { $set: {
    'duplicate.isFlagged': decision === 'confirmed',
    'duplicate.reviewStatus': decision,
    'duplicate.reviewedBy': actor._id,
    'duplicate.reviewedAt': new Date()
  } });
}

/* ---------------------------------------------------------------- queries */

/** Turns query-string values into a safe MongoDB filter. Unknown values are ignored. */
function buildFilter(query = {}, base = {}) {
  const { q, category, status, urgency, area, overdue } = query;
  const and = [base];
  if (q) {
    const rx = new RegExp(escapeRegex(q.trim().slice(0, 80)), 'i');
    and.push({ $or: [{ complaintId: rx }, { title: rx }, { area: rx }] });
  }
  if (category && /^[a-f\d]{24}$/i.test(category)) and.push({ category });
  if (STATUSES.includes(status)) and.push({ status });
  if (URGENCIES.includes(urgency)) and.push({ urgency });
  if (area) and.push({ area: new RegExp(`^${escapeRegex(area)}$`, 'i') });
  if (overdue === '1') {
    and.push({ status: { $in: OPEN_STATUSES }, expectedResolutionDate: { $lt: new Date() }, ...NOT_WITHDRAWN });
  }
  return { $and: and };
}

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  votes: { voteCount: -1, createdAt: -1 },
  deadline: { expectedResolutionDate: 1 }
};
const sortFor = (key) => SORTS[key] || SORTS.newest;

function listMine(userId, query) {
  const withdrawn = query.status === 'Withdrawn';
  const base = { user: userId, 'withdrawal.isWithdrawn': withdrawn };
  return paginate(Complaint, buildFilter(query, base), { page: query.page, sort: sortFor(query.sort), populate: LIST_POPULATE });
}

/* Fields another citizen may see. Reporter identity, remarks and internal data are left out. */
const PUBLIC_FIELDS = 'complaintId title description category urgency status address area latitude longitude '
  + 'images resolutionEvidence voteCount createdAt updatedAt resolvedAt expectedResolutionDate user withdrawal.isWithdrawn';
const PUBLIC_BASE = { ...NOT_WITHDRAWN, status: { $ne: STATUS.REJECTED } };

async function listPublic(query) {
  const result = await paginate(Complaint, buildFilter(query, PUBLIC_BASE),
    { page: query.page, sort: sortFor(query.sort), populate: [{ path: 'category', select: 'name' }], limit: 9 });
  return result;
}

const isPublic = (c) => !c.withdrawal.isWithdrawn && c.status !== STATUS.REJECTED;

async function getPublic(id, viewerId) {
  assertObjectId(id, 'Complaint');
  const complaint = await Complaint.findById(id).select(PUBLIC_FIELDS).populate('category', 'name').lean();
  if (!complaint || !isPublic(complaint)) throw notFound('Complaint');
  const isOwner = String(complaint.user) === String(viewerId);
  delete complaint.user;
  delete complaint.withdrawal;
  const timeline = await ComplaintUpdate.find({ complaint: id }).sort({ timestamp: 1 })
    .select('previousStatus newStatus timestamp -_id').lean();
  return { complaint, isOwner, history: timeline.filter((h) => h.previousStatus !== h.newStatus) };
}

async function getDetail(id, viewer) {
  assertObjectId(id, 'Complaint');
  const complaint = await Complaint.findById(id)
    .populate('category', 'name')
    .populate('user', 'name email phone')
    .populate('assignedStaff', 'name email phone')
    .populate('duplicate.matches.complaint', 'complaintId title status createdAt')
    .lean();
  if (!complaint) throw notFound('Complaint');

  if (viewer.role === ROLES.CITIZEN && String(complaint.user?._id) !== String(viewer._id)) throw notFound('Complaint');
  if (viewer.role === ROLES.STAFF
    && (String(complaint.assignedStaff?._id) !== String(viewer._id) || complaint.withdrawal.isWithdrawn)) {
    throw forbidden('This complaint is not assigned to you.');
  }
  // Duplicate information is for administrators only.
  if (viewer.role !== ROLES.ADMIN) delete complaint.duplicate;
  if (viewer.role === ROLES.CITIZEN && complaint.assignedStaff) {
    complaint.assignedStaff = { name: complaint.assignedStaff.name };
  }
  const history = await ComplaintUpdate.find({ complaint: id }).sort({ timestamp: 1 })
    .populate('updatedBy', 'name role').lean();
  return { complaint, history };
}

/** Other public complaints within a radius of this one. */
async function nearby(complaint, meters = 500, limit = 5) {
  return Complaint.aggregate([
    { $geoNear: {
      near: { type: 'Point', coordinates: [complaint.longitude, complaint.latitude] },
      key: 'location',
      distanceField: 'distance',
      maxDistance: meters,
      spherical: true,
      query: { ...PUBLIC_BASE, _id: { $ne: complaint._id } }
    } },
    { $limit: limit },
    { $project: { complaintId: 1, title: 1, status: 1, distance: 1, latitude: 1, longitude: 1 } }
  ]);
}

async function mapMarkers(query, base = NOT_WITHDRAWN) {
  return Complaint.find(buildFilter(query, base))
    .select('complaintId title status urgency area latitude longitude')
    .sort({ createdAt: -1 }).limit(1000).lean();
}

async function canViewMedia(complaintId, filename, viewer) {
  assertObjectId(complaintId, 'File');
  const c = await Complaint.findById(complaintId).select('user assignedStaff status withdrawal images resolutionEvidence').lean();
  if (!c || ![...c.images, ...c.resolutionEvidence].includes(filename)) return false;
  if (viewer.role === ROLES.ADMIN) return true;
  if (viewer.role === ROLES.STAFF) return String(c.assignedStaff) === String(viewer._id) && !c.withdrawal.isWithdrawn;
  return String(c.user) === String(viewer._id) || isPublic(c);
}

const votedIds = async (userId, complaints) => new Set((await Vote.find({
  user: userId, complaint: { $in: complaints.map((c) => c._id) }
}).select('complaint').lean()).map((v) => String(v.complaint)));

module.exports = {
  create, edit, withdraw, updateStatus, assign, reject, addRemark, changeUrgency, reviewDuplicate,
  buildFilter, listMine, listPublic, getPublic, getDetail, findOwned, nearby, mapMarkers, canViewMedia,
  votedIds, sortFor, deadlineFor, newComplaintId, NOT_WITHDRAWN, LIST_POPULATE
};
