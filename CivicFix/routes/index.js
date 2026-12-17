const express = require('express');
const publicController = require('../controllers/publicController');
const notifications = require('../controllers/notificationController');
const auth = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const rules = require('../validators/authValidators');

const router = express.Router();

router.get('/', publicController.landing);
router.get('/health', (req, res) => res.json({ status: 'ok' }));
router.get('/media/:id/:filename', requireAuth, publicController.media);

router.get('/profile', requireAuth, auth.showProfile);
router.post('/profile', requireAuth, rules.profile, validate('/profile'), auth.updateProfile);
router.post('/profile/password', requireAuth, rules.password, validate('/profile'), auth.changePassword);

router.get('/notifications', requireAuth, notifications.index);
router.get('/notifications/unread-count', requireAuth, notifications.count);
router.post('/notifications/read-all', requireAuth, notifications.readAll);
router.post('/notifications/:id/open', requireAuth, notifications.open);
router.post('/notifications/:id/read', requireAuth, notifications.read);

module.exports = router;
