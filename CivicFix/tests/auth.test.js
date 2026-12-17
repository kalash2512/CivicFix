const request = require('supertest');
const h = require('./helpers');
const User = require('../models/User');

let app;
beforeAll(async () => { app = await h.setup(); await h.createUsers(); });
afterAll(h.teardown);

/* The token must be fetched before the request is built, so the session cookie goes with it. */
const register = async (agent, extra = {}) => {
  const _csrf = await h.csrfFrom(agent, '/auth/register');
  return agent.post('/auth/register').type('form').send({
    _csrf, name: 'New Person', email: 'new@test.dev', password: h.PASSWORD, confirmPassword: h.PASSWORD, ...extra
  });
};

describe('server', () => {
  test('health check and landing page respond', async () => {
    await request(app).get('/health').expect(200, { status: 'ok' });
    const res = await request(app).get('/').expect(200);
    expect(res.text).toContain('How CivicFix works');
  });

  test('security headers are set', async () => {
    const res = await request(app).get('/');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });

  test('unknown pages give a 404 page', async () => {
    const res = await request(app).get('/nope').expect(404);
    expect(res.text).toContain('Page not found');
  });
});

describe('registration and login', () => {
  test('registers a citizen with a hashed password and ignores a requested role', async () => {
    const agent = request.agent(app);
    const res = await register(agent, { role: 'admin' });
    expect(res.headers.location).toBe('/citizen/dashboard');
    const user = await User.findOne({ email: 'new@test.dev' }).select('+password');
    expect(user.role).toBe('citizen');
    expect(user.password).not.toBe(h.PASSWORD);
    expect(user.password).toMatch(/^\$2[aby]\$/);
    await agent.get('/citizen/dashboard').expect(200);
  });

  test('rejects a weak password and a duplicate email', async () => {
    const weak = await register(request.agent(app), { email: 'weak@test.dev', password: 'abc', confirmPassword: 'abc' });
    expect(weak.headers.location).toBe('/auth/register');
    await register(request.agent(app), { email: 'alice@test.dev' });
    expect(await User.countDocuments({ email: 'weak@test.dev' })).toBe(0);
    expect(await User.countDocuments({ email: 'alice@test.dev' })).toBe(1);
  });

  test('wrong password does not create a session', async () => {
    const agent = request.agent(app);
    const _csrf = await h.csrfFrom(agent);
    const res = await agent.post('/auth/login').type('form')
      .send({ _csrf, email: 'alice@test.dev', password: 'Wrong@123' });
    expect(res.headers.location).toBe('/auth/login');
    const page = await agent.get('/citizen/dashboard').expect(302);
    expect(page.headers.location).toBe('/auth/login');
  });

  test('operator injection in the login form is not accepted', async () => {
    const agent = request.agent(app);
    const token = await h.csrfFrom(agent);
    const res = await agent.post('/auth/login').set('x-csrf-token', token)
      .send({ email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(422); // the objects are stripped, so both fields count as missing
    await agent.get('/citizen/dashboard').expect(302);
  });

  test('session ID is regenerated at login and cookie is httpOnly', async () => {
    const agent = request.agent(app);
    const first = await agent.get('/auth/login');
    const before = first.headers['set-cookie'][0];
    const token = first.text.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];
    const res = await agent.post('/auth/login').type('form').send({ _csrf: token, email: 'alice@test.dev', password: h.PASSWORD });
    const after = res.headers['set-cookie'][0];
    expect(after.split(';')[0]).not.toBe(before.split(';')[0]);
    expect(after).toMatch(/HttpOnly/);
    expect(after).toMatch(/SameSite=Lax/);
  });

  test('logout ends the session', async () => {
    const alice = await h.loginAs(app, 'alice@test.dev');
    await alice.get('/citizen/dashboard').expect(200);
    await alice.post('/auth/logout').expect(302);
    await alice.get('/citizen/dashboard').expect(302);
  });

  test('a POST without a CSRF token is refused', async () => {
    const alice = await h.loginAs(app, 'alice@test.dev');
    await alice.agent.post('/auth/logout').expect(403);
    await alice.agent.post('/auth/logout').field('x', 'y').expect(403); // multipart cannot bypass it
    await alice.get('/citizen/dashboard').expect(200);
  });
});

describe('role-based access', () => {
  test.each([
    ['alice@test.dev', ['/admin/dashboard', '/staff/dashboard', '/admin/complaints/export.csv']],
    ['sam@test.dev', ['/admin/dashboard', '/citizen/dashboard', '/complaints']],
    ['admin@test.dev', ['/staff/dashboard', '/citizen/dashboard']]
  ])('%s is blocked from other roles', async (email, urls) => {
    const client = await h.loginAs(app, email);
    for (const url of urls) await client.get(url).expect(403);
  });

  test('a deactivated account loses access immediately', async () => {
    const bob = await h.loginAs(app, 'bob@test.dev');
    await User.updateOne({ email: 'bob@test.dev' }, { isActive: false });
    const res = await bob.get('/citizen/dashboard').expect(302);
    expect(res.headers.location).toBe('/auth/login');
    await User.updateOne({ email: 'bob@test.dev' }, { isActive: true });
  });

  test('repeated failed logins are rate limited', async () => {
    const createApp = require('../app');
    const limited = createApp({ rateLimiting: true });
    const agent = request.agent(limited);
    const token = await h.csrfFrom(agent);
    const attempt = () => agent.post('/auth/login').type('form')
      .send({ _csrf: token, email: 'alice@test.dev', password: 'Wrong@123' });
    for (let i = 0; i < 10; i += 1) expect((await attempt()).status).toBe(302);
    expect((await attempt()).status).toBe(429);
  });
});
