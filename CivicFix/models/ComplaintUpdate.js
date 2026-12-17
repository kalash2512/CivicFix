const mongoose = require('mongoose');
const { STATUSES } = require('../utils/constants');

const { ObjectId } = mongoose.Schema.Types;

const complaintUpdateSchema = new mongoose.Schema({
  complaint: { type: ObjectId, ref: 'Complaint', required: true },
  previousStatus: { type: String, enum: [...STATUSES, null], default: null },
  newStatus: { type: String, enum: STATUSES, required: true },
  updatedBy: { type: ObjectId, ref: 'User', required: true },
  remarks: { type: String, trim: true, maxlength: 1500, default: '' },
  timestamp: { type: Date, default: Date.now, required: true }
});

complaintUpdateSchema.index({ complaint: 1, timestamp: 1 });

module.exports = mongoose.model('ComplaintUpdate', complaintUpdateSchema);
