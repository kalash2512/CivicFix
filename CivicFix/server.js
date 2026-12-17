const mongoose = require('mongoose');
const config = require('./config/env');
const connectDB = require('./config/db');
const createApp = require('./app');

async function start() {
  try {
    await connectDB(config.mongoUri);
  } catch (err) {
    console.error(`Could not connect to MongoDB: ${err.message}`);
    console.error('Check that MongoDB is running and that MONGODB_URI in .env is correct.');
    process.exit(1);
  }
  const server = createApp().listen(config.port, () => {
    console.log(`CivicFix is running at http://localhost:${config.port}`);
  });

  const stop = () => server.close(() => mongoose.disconnect().then(() => process.exit(0)));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start();
