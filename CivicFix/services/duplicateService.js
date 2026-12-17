/* Rule-based duplicate detection: same category, within 100 m, last 30 days, similar title. */
const Complaint = require('../models/Complaint');
const { DUPLICATE_RULES, STATUS } = require('../utils/constants');
const { titleSimilarity } = require('../utils/similarity');

async function findMatches(complaint) {
  const since = new Date(new Date(complaint.createdAt).getTime() - DUPLICATE_RULES.windowDays * 86400000);
  const candidates = await Complaint.aggregate([
    { $geoNear: {
      near: { type: 'Point', coordinates: [complaint.longitude, complaint.latitude] },
      key: 'location',
      distanceField: 'distance',
      maxDistance: DUPLICATE_RULES.radiusMeters,
      spherical: true,
      query: {
        _id: { $ne: complaint._id },
        category: complaint.category?._id || complaint.category,
        status: { $ne: STATUS.REJECTED },
        'withdrawal.isWithdrawn': false,
        createdAt: { $gte: since, $lte: complaint.createdAt }
      }
    } },
    { $project: { title: 1, distance: 1 } },
    { $limit: 50 }
  ]);

  return candidates
    .map((c) => ({
      complaint: c._id,
      distanceMeters: Math.round(c.distance),
      similarity: Math.round(titleSimilarity(complaint.title, c.title) * 100) / 100
    }))
    .filter((m) => m.similarity >= DUPLICATE_RULES.minSimilarity)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 5);
}

/** Flags (never deletes) a complaint. An administrator reviews the flag. */
async function evaluate(complaint) {
  const matches = await findMatches(complaint);
  const duplicate = {
    isFlagged: matches.length > 0,
    reviewStatus: matches.length ? 'pending' : 'none',
    matches,
    reviewedBy: null,
    reviewedAt: null
  };
  // timestamps:false so that system bookkeeping does not change "last updated".
  await Complaint.updateOne({ _id: complaint._id }, { $set: { duplicate } }, { timestamps: false });
  return duplicate;
}

module.exports = { findMatches, evaluate };
