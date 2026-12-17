const fs = require('fs/promises');
const mongoose = require('mongoose');
const request = require('supertest');
const config = require('../config/env');
const connectDB = require('../config/db');
const createApp = require('../app');
const User = require('../models/User');
const Category = require('../models/Category');

const PASSWORD = 'Test@12345';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpKsQAAAABJRU5ErkJggg==', 'base64');

async function setup(options) {
  await connectDB(config.mongoUri);
  if (!/test/i.test(mongoose.connection.name)) throw new Error('Refusing to erase a database without "test" in its name.');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes()));
  return createApp(options);
}

async function teardown() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await fs.rm(config.uploadDir, { recursive: true, force: true });
}

async function csrfFrom(agent, url = '/auth/login') {
  const res = await agent.get(url).redirects(1);
  const match = res.text.match(/name="csrf-token" content="([a-f0-9]+)"/);
  if (!match) throw new Error(`No CSRF token on ${url} (status ${res.status})`);
  return match[1];
}

/** A logged-in browser-like client with helpers that attach the CSRF token. */
async function loginAs(app, email, password = PASSWORD) {
  const agent = request.agent(app);
  const before = await csrfFrom(agent);
  const res = await agent.post('/auth/login').type('form').send({ _csrf: before, email, password });
  if (res.status !== 302 || res.headers.location === '/auth/login') throw new Error(`Login failed for ${email}`);
  const csrf = await csrfFrom(agent, '/profile');
  return {
    agent,
    csrf,
    get: (url) => agent.get(url),
    post: (url, body = {}) => agent.post(url).type('form').send({ _csrf: csrf, ...body }),
    api: (method, url) => agent[method](url).set('Accept', 'application/json').set('x-csrf-token', csrf)
  };
}

const complaintFields = (category, extra = {}) => ({
  title: 'Deep pothole near the bus stop',
  description: 'A deep pothole that is dangerous for two wheelers.',
  category: String(category),
  urgency: 'High',
  address: 'Karve Road, Pune',
  area: 'Kothrud',
  latitude: '18.507400',
  longitude: '73.807700',
  ...extra
});

/** Submits through the real multipart endpoint. */
function submit(client, fields, files = []) {
  const req = client.agent.post('/citizen/complaints').set('Accept', 'application/json').field('_csrf', client.csrf);
  Object.entries(fields).forEach(([k, v]) => req.field(k, v));
  files.forEach((f) => req.attach('images', f.buffer, { filename: f.name, contentType: f.type }));
  return req;
}

async function createUsers() {
  const make = (name, email, role) => User.create({ name, email, role, password: PASSWORD });
  return {
    admin: await make('Admin User', 'admin@test.dev', 'admin'),
    alice: await make('Alice Citizen', 'alice@test.dev', 'citizen'),
    bob: await make('Bob Citizen', 'bob@test.dev', 'citizen'),
    staff: await make('Sam Staff', 'sam@test.dev', 'staff'),
    other: await make('Olive Staff', 'olive@test.dev', 'staff')
  };
}

const createCategory = (name = 'Road Damage') => Category.create({ name });

module.exports = { setup, teardown, csrfFrom, loginAs, complaintFields, submit, createUsers, createCategory, PASSWORD, PNG };
