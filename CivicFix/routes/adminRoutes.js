const express = require('express');
const admin = require('../controllers/adminController');
const { adminOnly } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { uploadImages } = require('../middleware/upload');
const rules = require('../validators/complaintValidators');
const authRules = require('../validators/authValidators');

const router = express.Router();
router.use(adminOnly);
const back = (req) => `/admin/complaints/${req.params.id}`;

router.get('/dashboard', admin.dashboard);
router.get('/complaints', admin.list);
router.get('/complaints/export.csv', admin.exportCsv);
router.get('/complaints/:id', admin.show);
router.post('/complaints/:id/status', uploadImages('evidence', back), rules.status, validate(back), admin.updateStatus);
router.post('/complaints/:id/assign', rules.assign, validate(back), admin.assign);
router.post('/complaints/:id/urgency', rules.urgency, validate(back), admin.urgency);
router.post('/complaints/:id/reject', rules.reject, validate(back), admin.reject);
router.post('/complaints/:id/remarks', rules.remark, validate(back), admin.remark);
router.post('/complaints/:id/duplicate', rules.duplicate, validate(back), admin.duplicate);

router.get('/map', admin.map);
router.get('/overdue', admin.overdue);
router.get('/duplicates', admin.duplicates);
router.get('/workload', admin.analyticsPage);

router.get('/citizens', admin.citizens);
router.get('/citizens/:id', admin.citizenDetail);
router.post('/citizens/:id/toggle', admin.toggleCitizen);

router.get('/staff', admin.staff);
router.get('/staff/new', admin.newStaff);
router.post('/staff', authRules.createStaff, validate('/admin/staff/new'), admin.createStaff);
router.get('/staff/:id/edit', admin.editStaff);
router.post('/staff/:id', authRules.updateStaff, validate((req) => `/admin/staff/${req.params.id}/edit`), admin.updateStaff);
router.post('/staff/:id/toggle', admin.toggleStaff);

router.get('/categories', admin.categoryPage);
router.post('/categories', rules.category, validate('/admin/categories'), admin.createCategory);
router.post('/categories/:id', rules.category, validate('/admin/categories'), admin.updateCategory);
router.post('/categories/:id/toggle', admin.toggleCategory);
router.post('/categories/:id/delete', admin.deleteCategory);

module.exports = router;
