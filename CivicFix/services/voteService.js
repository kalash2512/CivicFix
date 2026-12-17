const Vote = require('../models/Vote');
const Complaint = require('../models/Complaint');
const { STATUS } = require('../utils/constants');
const { assertObjectId } = require('../utils/helpers');
const { notFound, forbidden, conflict } = require('../utils/errors');

async function votable(id) {
  assertObjectId(id, 'Complaint');
  const c = await Complaint.findById(id).select('user status withdrawal voteCount').lean();
  if (!c || c.withdrawal.isWithdrawn || c.status === STATUS.REJECTED) throw notFound('Complaint');
  return c;
}

const bump = async (id, by) => (await Complaint.findByIdAndUpdate(
  id, { $inc: { voteCount: by } }, { returnDocument: 'after', timestamps: false }
).select('voteCount').lean()).voteCount;

async function addVote(complaintId, userId) {
  const complaint = await votable(complaintId);
  if (String(complaint.user) === String(userId)) throw forbidden('You cannot upvote your own complaint.');
  try {
    await Vote.create({ complaint: complaintId, user: userId });
  } catch (err) {
    if (err.code === 11000) throw conflict('You have already upvoted this complaint.');
    throw err;
  }
  return { voted: true, voteCount: await bump(complaintId, 1) };
}

async function removeVote(complaintId, userId) {
  const complaint = await votable(complaintId);
  const { deletedCount } = await Vote.deleteOne({ complaint: complaintId, user: userId });
  return { voted: false, voteCount: deletedCount ? await bump(complaintId, -1) : complaint.voteCount };
}

const hasVoted = async (complaintId, userId) => Boolean(await Vote.exists({ complaint: complaintId, user: userId }));

module.exports = { addVote, removeVote, hasVoted };
