const { body } = require('express-validator');
const { URGENCIES, STATUSES } = require('../utils/constants');

const text = (field, label, min, max) => body(field).default('').trim()
  .isLength({ min, max }).withMessage(`${label} must be ${min} to ${max} characters.`);

const optionalText = (field, max) => body(field).default('').trim()
  .isLength({ max }).withMessage(`Text must be at most ${max} characters.`);

module.exports = {
  complaint: [
    text('title', 'Title', 5, 120),
    text('description', 'Description', 10, 2000),
    body('category').isMongoId().withMessage('Choose a category.'),
    body('urgency').isIn(URGENCIES).withMessage('Choose an urgency level.'),
    text('address', 'Location / address', 5, 250),
    text('area', 'Area / locality', 2, 80),
    body('latitude').notEmpty().withMessage('Mark the location on the map.').bail()
      .isFloat({ min: -90, max: 90 }).withMessage('Latitude is invalid.'),
    body('longitude').notEmpty().withMessage('Mark the location on the map.').bail()
      .isFloat({ min: -180, max: 180 }).withMessage('Longitude is invalid.'),
    body('removeImages').optional()
  ],
  withdraw: [optionalText('reason', 300)],
  status: [body('status').isIn(STATUSES).withMessage('Choose a valid status.'), optionalText('remarks', 1500)],
  remark: [text('remarks', 'Remark', 3, 1000)],
  assign: [body('staffId').isMongoId().withMessage('Choose a staff member.'), optionalText('remarks', 500)],
  urgency: [body('urgency').isIn(URGENCIES).withMessage('Choose an urgency level.')],
  reject: [text('reason', 'Rejection reason', 10, 500)],
  duplicate: [body('decision').isIn(['confirmed', 'dismissed']).withMessage('Choose a review decision.')],
  category: [
    text('name', 'Category name', 3, 60),
    optionalText('description', 300)
  ]
};
