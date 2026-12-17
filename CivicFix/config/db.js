const mongoose = require('mongoose');

async function connectDB(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
    // Hand the driver Node's "os" module directly. Without this it uses a dynamic import(),
    // which fails inside Jest's sandbox.
    runtimeAdapters: { os: require('os') }
  });
  // Make sure unique and geospatial indexes exist before the app takes requests.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return mongoose.connection;
}

module.exports = connectDB;
