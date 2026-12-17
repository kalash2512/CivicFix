const path = require('path');
const express = require('express');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const helmet = require('helmet');
const mongoose = require('mongoose');

const config = require('./config/env');
const { sanitizeBody } = require('./middleware/sanitize');
const { csrfProtection } = require('./middleware/csrf');
const { loadUser } = require('./middleware/auth');
const viewContext = require('./middleware/view');
const createLimiters = require('./middleware/rateLimit');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const modules = (p) => path.join(__dirname, 'node_modules', p);

/** Builds the Express application. A MongoDB connection must already be open. */
function createApp({ rateLimiting = !config.isTest } = {}) {
  const app = express();
  const limiters = createLimiters(rateLimiting);

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  // Query values are always simple strings; nested objects cannot be injected.
  app.set('query parser', (qs) => Object.fromEntries(new URLSearchParams(qs)));
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
        connectSrc: ["'self'", 'https://nominatim.openstreetmap.org'],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: config.isProduction ? [] : null
      }
    },
    // OpenStreetMap's tile servers require a Referer header; Helmet's default would remove it.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    strictTransportSecurity: config.isProduction
  }));

  // Static assets. public/uploads is deliberately NOT exposed; photos go through /media.
  const assets = { maxAge: config.isProduction ? '7d' : 0 };
  ['css', 'js', 'images'].forEach((dir) => app.use(`/${dir}`, express.static(path.join(__dirname, 'public', dir), assets)));
  app.use('/vendor/bootstrap', express.static(modules('bootstrap/dist'), assets));
  app.use('/vendor/fontawesome/css', express.static(modules('@fortawesome/fontawesome-free/css'), assets));
  app.use('/vendor/fontawesome/webfonts', express.static(modules('@fortawesome/fontawesome-free/webfonts'), assets));
  app.use('/vendor/leaflet', express.static(modules('leaflet/dist'), assets));
  app.use('/vendor/chart', express.static(modules('chart.js/dist'), assets));
  app.get('/favicon.ico', (req, res) => res.redirect(301, '/images/logo.svg'));

  app.use(limiters.general);
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
  app.use(express.json({ limit: '10kb' }));
  app.use(sanitizeBody);

  app.use(session({
    name: 'civicfix.sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      client: mongoose.connection.getClient(),
      collectionName: 'sessions',
      ttl: config.sessionHours * 3600
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      maxAge: config.sessionHours * 3600 * 1000
    }
  }));

  app.use(viewContext);
  app.use(csrfProtection);
  app.use(loadUser);

  app.use('/', require('./routes/index'));
  app.use('/auth', require('./routes/authRoutes')(limiters));
  app.use('/complaints', require('./routes/complaintRoutes')(limiters));
  app.use('/citizen', require('./routes/citizenRoutes')(limiters));
  app.use('/staff', require('./routes/staffRoutes')(limiters));
  app.use('/admin', require('./routes/adminRoutes'));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
