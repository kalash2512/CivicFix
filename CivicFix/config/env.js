const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

const config = {
  isProduction,
  isTest,
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/civicfix',
  sessionSecret: process.env.SESSION_SECRET || '',
  sessionHours: Number(process.env.SESSION_HOURS) || 8,
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
  map: {
    lat: Number(process.env.MAP_DEFAULT_LAT) || 18.5204,
    lng: Number(process.env.MAP_DEFAULT_LNG) || 73.8567
  },
  uploadDir: path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'public', 'uploads'))
};

if (!config.sessionSecret || config.sessionSecret.startsWith('replace-with')) {
  if (isProduction) throw new Error('SESSION_SECRET must be set to a long random value in production.');
  // Development fallback: random per start, so sessions reset on restart.
  config.sessionSecret = require('crypto').randomBytes(48).toString('hex');
}

module.exports = config;
