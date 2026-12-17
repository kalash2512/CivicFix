/* Creates the first administrator on a database without demo data.
   Usage: npm run create-admin -- "Full Name" admin@example.org "StrongPass123" */
const mongoose = require('mongoose');
const config = require('../config/env');
const connectDB = require('../config/db');
const User = require('../models/User');

async function main() {
  const [name, email, password] = process.argv.slice(2);
  if (!name || !email || !password || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('Usage: npm run create-admin -- "Name" email "password" (8+ characters with a letter and a number)');
  }
  await connectDB(config.mongoUri);
  if (await User.exists({ email: email.toLowerCase() })) throw new Error('That email is already registered.');
  await User.create({ name, email, password, role: 'admin' });
  console.log(`Administrator ${email} created.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
