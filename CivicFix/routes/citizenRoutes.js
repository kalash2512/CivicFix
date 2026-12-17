const express = require('express');
const citizen = require('../controllers/citizenController');
const { citizenOnly } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { uploadImages } = require('../middleware/upload');
const rules = require('../validators/complaintValidators');

module.exports = (limiters) => {
  const router = express.Router();
  router.use(citizenOnly);

  router.get('/dashboard', citizen.dashboard);
  router.get('/complaints', citizen.list);
  router.get('/complaints/new', citizen.newForm);
  router.post('/complaints', limiters.write, uploadImages('images', () => '/citizen/complaints/new'),
    rules.complaint, validate('/citizen/complaints/new'), citizen.create);
  router.get('/complaints/:id', citizen.show);
  router.get('/complaints/:id/edit', citizen.editForm);
  router.post('/complaints/:id', limiters.write, uploadImages('images', (req) => `/citizen/complaints/${req.params.id}/edit`),
    rules.complaint, validate((req) => `/citizen/complaints/${req.params.id}/edit`), citizen.update);
  router.post('/complaints/:id/withdraw', rules.withdraw,
    validate((req) => `/citizen/complaints/${req.params.id}`), citizen.withdraw);
  return router;
};
