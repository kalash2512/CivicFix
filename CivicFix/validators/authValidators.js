const { body } = require('express-validator');

const name = body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2 to 80 characters.');
const email = body('email').trim().toLowerCase().isEmail().withMessage('Enter a valid email address.')
  .isLength({ max: 120 }).withMessage('Email is too long.');
const phone = body('phone').default('').trim()
  .matches(/^$|^\+?[0-9\s-]{7,15}$/).withMessage('Enter a valid phone number.');
const address = body('address').default('').trim().isLength({ max: 250 }).withMessage('Address is too long.');

const strongPassword = (field) => body(field)
  .isLength({ min: 8, max: 72 }).withMessage('Password must be 8 to 72 characters.')
  .matches(/[A-Za-z]/).withMessage('Password must contain a letter.')
  .matches(/\d/).withMessage('Password must contain a number.');

const confirm = (field) => body('confirmPassword')
  .custom((value, { req }) => value === req.body[field]).withMessage('Passwords do not match.');

module.exports = {
  register: [name, email, phone, address, strongPassword('password'), confirm('password')],
  login: [
    body('email').trim().toLowerCase().isEmail().withMessage('Enter a valid email address.'),
    body('password').notEmpty().withMessage('Enter your password.')
  ],
  profile: [name, phone, address],
  password: [
    body('currentPassword').notEmpty().withMessage('Enter your current password.'),
    strongPassword('newPassword'), confirm('newPassword')
  ],
  createStaff: [name, email, phone, address, strongPassword('password')],
  updateStaff: [name, email, phone, address,
    body('password').default('').custom((v) => v === '' || (v.length >= 8 && v.length <= 72 && /[A-Za-z]/.test(v) && /\d/.test(v)))
      .withMessage('A new password needs 8+ characters with a letter and a number.')]
};
