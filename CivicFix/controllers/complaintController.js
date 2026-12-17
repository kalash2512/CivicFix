/* Public complaint browsing and voting (citizens). */
const complaints = require('../services/complaintService');
const votes = require('../services/voteService');
const categories = require('../services/categoryService');
const { wantsJson } = require('../middleware/request');

async function browse(req, res) {
  const [result, categoryList] = await Promise.all([complaints.listPublic(req.query), categories.listAll()]);
  const [voted, markers] = await Promise.all([
    complaints.votedIds(req.user._id, result.items),
    complaints.mapMarkers(req.query, { 'withdrawal.isWithdrawn': false, status: { $ne: 'Rejected' } })
  ]);
  res.page('complaints/browse', {
    title: 'Public complaints', ...result, categories: categoryList, voted, markers,
    needsMap: true, scripts: ['maps', 'vote']
  });
}

async function show(req, res) {
  const view = await complaints.getPublic(req.params.id, req.user._id);
  const [hasVoted, nearby] = await Promise.all([
    votes.hasVoted(view.complaint._id, req.user._id),
    complaints.nearby(view.complaint)
  ]);
  res.page('complaints/public', {
    title: view.complaint.complaintId, ...view, hasVoted, nearby, needsMap: true, scripts: ['maps', 'vote']
  });
}

const respondVote = (action) => async (req, res) => {
  const result = await action(req.params.id, req.user._id);
  if (wantsJson(req)) return res.json(result);
  return res.redirect(`/complaints/${req.params.id}`);
};

module.exports = { browse, show, upvote: respondVote(votes.addVote), removeVote: respondVote(votes.removeVote) };
