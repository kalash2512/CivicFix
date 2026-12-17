const express = require('express');
const staff = require('../controllers/staffController');
const { staffOnly } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { uploadImages } = require('../middleware/upload');
const rules = require('../validators/complaintValidators');

module.exports = (limiters) => {
  const router = express.Router();
  router.use(staffOnly);
  const back = (req) => `/staff/complaints/${req.params.id}`;

  router.get('/dashboard', staff.dashboard);
  router.get('/complaints', staff.list);
  router.get('/map', staff.map);
  router.get('/complaints/:id', staff.show);
  router.post('/complaints/:id/status', limiters.write, uploadImages('evidence', back), rules.status, validate(back), staff.updateStatus);
  router.post('/complaints/:id/remarks', limiters.write, rules.remark, validate(back), staff.remark);
  return router;
};
