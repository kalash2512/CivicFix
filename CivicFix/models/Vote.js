const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const voteSchema = new mongoose.Schema({
  complaint: { type: ObjectId, ref: 'Complaint', required: true },
  user: { type: ObjectId, ref: 'User', required: true }
}, { timestamps: { createdAt: true, updatedAt: false } });

// Database-level guarantee of one vote per user per complaint.
voteSchema.index({ complaint: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('Vote', voteSchema);
