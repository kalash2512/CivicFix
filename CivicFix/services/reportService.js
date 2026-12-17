const { createObjectCsvStringifier } = require('csv-writer');
const Complaint = require('../models/Complaint');
const { buildFilter } = require('./complaintService');
const { formatDateTime, overdueMs } = require('../utils/helpers');

/** Stops spreadsheet programs from treating user text as a formula (CSV injection). */
const safe = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

const COLUMNS = [
  ['id', 'Complaint ID'], ['title', 'Title'], ['category', 'Category'], ['urgency', 'Urgency'], ['status', 'Status'],
  ['withdrawn', 'Withdrawn'], ['area', 'Area'], ['address', 'Address'], ['latitude', 'Latitude'], ['longitude', 'Longitude'],
  ['citizen', 'Reported By'], ['email', 'Citizen Email'], ['staff', 'Assigned Staff'], ['votes', 'Votes'],
  ['submitted', 'Submitted'], ['due', 'Expected Resolution'], ['resolved', 'Resolved'], ['overdueDays', 'Days Overdue'],
  ['duplicate', 'Duplicate Flag']
].map(([id, title]) => ({ id, title }));

async function complaintsCsv(query) {
  const complaints = await Complaint.find(buildFilter(query))
    .sort({ createdAt: -1 })
    .populate('category', 'name').populate('user', 'name email').populate('assignedStaff', 'name')
    .lean();

  const records = complaints.map((c) => {
    const row = {
      id: c.complaintId, title: c.title, category: c.category?.name, urgency: c.urgency, status: c.status,
      withdrawn: c.withdrawal.isWithdrawn ? 'Yes' : 'No', area: c.area, address: c.address,
      citizen: c.user?.name, email: c.user?.email, staff: c.assignedStaff?.name, votes: c.voteCount,
      submitted: formatDateTime(c.createdAt), due: formatDateTime(c.expectedResolutionDate),
      resolved: c.resolvedAt ? formatDateTime(c.resolvedAt) : '',
      overdueDays: overdueMs(c) ? Math.ceil(overdueMs(c) / 86400000) : 0,
      duplicate: c.duplicate?.isFlagged ? c.duplicate.reviewStatus : 'No'
    };
    Object.keys(row).forEach((k) => { row[k] = safe(row[k]); });
    // Coordinates are numbers we validated ourselves; keep the minus sign intact.
    row.latitude = c.latitude;
    row.longitude = c.longitude;
    return row;
  });

  const csv = createObjectCsvStringifier({ header: COLUMNS });
  return `﻿${csv.getHeaderString()}${csv.stringifyRecords(records)}`;
}

module.exports = { complaintsCsv };
