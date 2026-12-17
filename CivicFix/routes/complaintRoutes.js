const express = require('express');
const controller = require('../controllers/complaintController');
const { citizenOnly } = require('../middleware/auth');

module.exports = (limiters) => {
  const router = express.Router();
  router.use(citizenOnly);
  router.get('/', controller.browse);
  router.get('/:id', controller.show);
  router.post('/:id/vote', limiters.write, controller.upvote);
  router.delete('/:id/vote', limiters.write, controller.removeVote);
  return router;
};
