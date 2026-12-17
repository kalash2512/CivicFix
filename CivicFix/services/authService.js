const User = require('../models/User');
const { ROLES } = require('../utils/constants');
const { AppError, conflict } = require('../utils/errors');

async function register({ name, email, password, phone, address }) {
  if (await User.exists({ email })) throw conflict('An account with this email already exists.');
  // Public registration can only ever create citizens.
  return User.create({ name, email, password, phone, address, role: ROLES.CITIZEN });
}

async function authenticate(email, password) {
  const user = await User.findOne({ email }).select('+password');
  const valid = user ? await user.comparePassword(password) : false;
  if (!valid) throw new AppError('Invalid email or password.', 401);
  if (!user.isActive) throw new AppError('This account has been deactivated. Contact the administrator.', 401);
  return user;
}

const updateProfile = (userId, { name, phone, address }) => User.findByIdAndUpdate(
  userId, { name, phone, address }, { returnDocument: 'after', runValidators: true }
);

async function changePassword(userId, currentPassword, newPassword) {
  const user = await User.findById(userId).select('+password');
  if (!(await user.comparePassword(currentPassword))) throw new AppError('Your current password is incorrect.');
  user.password = newPassword;
  await user.save();
}

module.exports = { register, authenticate, updateProfile, changePassword };
