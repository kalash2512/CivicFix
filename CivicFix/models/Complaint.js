const mongoose = require('mongoose');
const { STATUS, STATUSES, URGENCIES, UPLOAD_LIMITS } = require('../utils/constants');

const { ObjectId } = mongoose.Schema.Types;
const maxImages = [(v) => v.length <= UPLOAD_LIMITS.maxFiles, `At most ${UPLOAD_LIMITS.maxFiles} images are allowed.`];

const complaintSchema = new mongoose.Schema({
  complaintId: { type: String, required: true, unique: true },
  user: { type: ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, minlength: 5, maxlength: 120 },
  description: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
  category: { type: ObjectId, ref: 'Category', required: true },
  urgency: { type: String, enum: URGENCIES, required: true },

  // Location: readable address and locality, plain coordinates, and a GeoJSON point for geo queries.
  address: { type: String, required: true, trim: true, maxlength: 250 },
  area: { type: String, required: true, trim: true, maxlength: 80 },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  location: {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true } // [longitude, latitude]
  },

  images: { type: [String], default: [], validate: maxImages },
  assignedStaff: { type: ObjectId, ref: 'User', default: null },
  assignedAt: { type: Date, default: null },
  status: { type: String, enum: STATUSES, default: STATUS.SUBMITTED },
  expectedResolutionDate: { type: Date, required: true },
  resolvedAt: { type: Date, default: null },
  resolutionNotes: { type: String, trim: true, maxlength: 1500, default: '' },
  resolutionEvidence: { type: [String], default: [], validate: maxImages },
  rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },

  duplicate: {
    isFlagged: { type: Boolean, default: false },
    reviewStatus: { type: String, enum: ['none', 'pending', 'confirmed', 'dismissed'], default: 'none' },
    matches: [{
      _id: false,
      complaint: { type: ObjectId, ref: 'Complaint' },
      distanceMeters: Number,
      similarity: Number
    }],
    reviewedBy: { type: ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null }
  },

  withdrawal: {
    isWithdrawn: { type: Boolean, default: false },
    withdrawnAt: { type: Date, default: null },
    reason: { type: String, trim: true, maxlength: 300, default: '' }
  },

  voteCount: { type: Number, default: 0, min: 0 }
}, { timestamps: true });

complaintSchema.index({ location: '2dsphere' });
complaintSchema.index({ user: 1, createdAt: -1 });
complaintSchema.index({ assignedStaff: 1, status: 1 });
complaintSchema.index({ status: 1, expectedResolutionDate: 1 });
complaintSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model('Complaint', complaintSchema);
