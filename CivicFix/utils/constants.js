const ROLES = Object.freeze({ CITIZEN: 'citizen', STAFF: 'staff', ADMIN: 'admin' });

const STATUS = Object.freeze({
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected'
});
const STATUSES = Object.values(STATUS);
const OPEN_STATUSES = [STATUS.SUBMITTED, STATUS.UNDER_REVIEW, STATUS.ASSIGNED, STATUS.IN_PROGRESS];

/* Allowed status changes. Anything not listed here is rejected by the server.
   "Assigned" is reached only through the assignment action, and "Rejected"
   only through the reject action (which requires a reason). */
const TRANSITIONS = Object.freeze({
  [STATUS.SUBMITTED]: [STATUS.UNDER_REVIEW, STATUS.REJECTED],
  [STATUS.UNDER_REVIEW]: [STATUS.ASSIGNED, STATUS.REJECTED],
  [STATUS.ASSIGNED]: [STATUS.IN_PROGRESS, STATUS.REJECTED],
  [STATUS.IN_PROGRESS]: [STATUS.RESOLVED, STATUS.REJECTED],
  [STATUS.RESOLVED]: [],
  [STATUS.REJECTED]: []
});

const URGENCIES = ['Low', 'Medium', 'High', 'Critical'];
const SLA_DAYS = Object.freeze({ Critical: 3, High: 7, Medium: 14, Low: 14 });

const NOTIFICATION_TYPES = ['submitted', 'assigned', 'status', 'remark', 'resolved', 'rejected'];

const DUPLICATE_RULES = Object.freeze({ radiusMeters: 100, windowDays: 30, minSimilarity: 0.4 });

const UPLOAD_LIMITS = Object.freeze({ maxFiles: 3, maxBytes: 5 * 1024 * 1024 });

const PAGE_SIZE = 10;

module.exports = {
  ROLES, STATUS, STATUSES, OPEN_STATUSES, TRANSITIONS, URGENCIES, SLA_DAYS,
  NOTIFICATION_TYPES, DUPLICATE_RULES, UPLOAD_LIMITS, PAGE_SIZE
};
