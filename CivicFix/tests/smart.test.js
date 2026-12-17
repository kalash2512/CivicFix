/* Duplicate detection, SLA deadlines, statistics, search, pagination and CSV export. */
const h = require('./helpers');
const Complaint = require('../models/Complaint');
const analytics = require('../services/analyticsService');
const complaintService = require('../services/complaintService');
const { titleSimilarity } = require('../utils/similarity');
const { detectImageType } = require('../utils/files');
const { overdueMs } = require('../utils/helpers');

let app; let users; let road; let water; let admin; let alice;
const DAY = 86400000;

beforeAll(async () => {
  app = await h.setup();
  users = await h.createUsers();
  road = await h.createCategory('Road Damage');
  water = await h.createCategory('Water Leakage');
  admin = await h.loginAs(app, 'admin@test.dev');
  alice = await h.loginAs(app, 'alice@test.dev');
});
afterAll(h.teardown);

const create = (extra = {}, category = road) => complaintService.create(
  users.alice._id, h.complaintFields(category._id, extra)
);
const fresh = (c) => Complaint.findById(c._id).lean();

describe('duplicate detection', () => {
  let original;
  beforeAll(async () => { original = await create(); });

  test('flags same category, within 100 m, similar title', async () => {
    const copy = await fresh(await create({ title: 'Large pothole near bus stop', latitude: '18.507800' })); // ~44 m
    expect(copy.duplicate.isFlagged).toBe(true);
    expect(copy.duplicate.reviewStatus).toBe('pending');
    expect(String(copy.duplicate.matches[0].complaint)).toBe(String(original._id));
    expect(copy.duplicate.matches[0].distanceMeters).toBeLessThanOrEqual(100);
  });

  test.each([
    ['farther than 100 m', { latitude: '18.509400' }, 'road'],
    ['a different category', {}, 'water'],
    ['an unrelated title', { title: 'Fallen tree blocking the lane' }, 'road']
  ])('does not flag %s', async (_label, extra, cat) => {
    const c = await fresh(await create({ longitude: '73.807700', ...extra }, cat === 'water' ? water : road));
    expect(c.duplicate.isFlagged).toBe(false);
  });

  test('ignores reports older than 30 days', async () => {
    const place = { latitude: '18.600000', longitude: '73.900000' };
    const old = await create(place);
    await Complaint.collection.updateOne({ _id: old._id }, { $set: { createdAt: new Date(Date.now() - 31 * DAY) } });
    expect((await fresh(await create(place))).duplicate.isFlagged).toBe(false);
  });

  test('administrator reviews a flag; nothing is deleted', async () => {
    const flagged = await Complaint.findOne({ 'duplicate.reviewStatus': 'pending' });
    const total = await Complaint.countDocuments();
    await admin.api('post', `/admin/complaints/${flagged._id}/duplicate`).send({ decision: 'dismissed' }).expect(302);
    expect((await fresh(flagged)).duplicate).toMatchObject({ isFlagged: false, reviewStatus: 'dismissed' });
    expect(await Complaint.countDocuments()).toBe(total);
  });

  test('similarity function', () => {
    expect(titleSimilarity('Broken streetlight', 'broken street light')).toBeGreaterThan(0.6);
    expect(titleSimilarity('Broken streetlight', 'Garbage heap')).toBeLessThan(0.3);
  });
});

describe('SLA deadlines and overdue detection', () => {
  test.each([['Critical', 3], ['High', 7], ['Medium', 14], ['Low', 14]])('%s = %i days', (urgency, days) => {
    const from = new Date('2026-01-01T00:00:00Z');
    expect(complaintService.deadlineFor(urgency, from) - from).toBe(days * DAY);
  });

  test('excludes resolved, rejected and withdrawn complaints', () => {
    const past = { expectedResolutionDate: new Date(Date.now() - DAY) };
    expect(overdueMs({ ...past, status: 'Assigned' })).toBeGreaterThan(0);
    expect(overdueMs({ ...past, status: 'Resolved' })).toBe(0);
    expect(overdueMs({ ...past, status: 'Rejected' })).toBe(0);
    expect(overdueMs({ ...past, status: 'Submitted', withdrawal: { isWithdrawn: true } })).toBe(0);
  });

  test('changing urgency recalculates the deadline', async () => {
    const c = await create({ latitude: '18.700000' });
    await admin.api('post', `/admin/complaints/${c._id}/urgency`).send({ urgency: 'Critical' }).expect(302);
    const after = await fresh(c);
    expect(after.expectedResolutionDate - after.createdAt).toBe(3 * DAY);
  });
});

describe('dashboards, search, pagination and CSV', () => {
  let overdue;
  beforeAll(async () => {
    await Complaint.deleteMany({});
    for (let i = 0; i < 12; i += 1) await create({ title: `Report number ${i}`, latitude: String(18 + i * 0.01) });
    overdue = await Complaint.findOne({ title: 'Report number 0' });
    await Complaint.collection.updateOne({ _id: overdue._id }, { $set: { expectedResolutionDate: new Date(Date.now() - DAY) } });
    const done = await Complaint.findOne({ title: 'Report number 1' });
    await Complaint.collection.updateOne({ _id: done._id }, { $set: {
      status: 'Resolved', assignedStaff: users.staff._id,
      createdAt: new Date(Date.now() - 2 * DAY), resolvedAt: new Date(),
      title: '=HYPERLINK("http://bad")'
    } });
    const gone = await Complaint.findOne({ title: 'Report number 2' });
    await complaintService.withdraw(gone._id, users.alice._id);
  });

  test('statistics match the records', async () => {
    const data = await analytics.adminDashboard();
    expect(data.status.total).toBe(11); // 12 minus 1 withdrawn
    expect(data.status.counts.Submitted).toBe(10);
    expect(data.status.counts.Resolved).toBe(1);
    expect(data.overdueCount).toBe(1);
    expect(data.citizens).toBe(2);
    expect(data.staffCount).toBe(2);
    expect(data.times.averageHours).toBeCloseTo(48, 0);
    expect(data.trend.submitted.reduce((a, b) => a + b, 0)).toBe(11);
    expect(data.categories).toEqual([{ label: 'Road Damage', count: 11 }]);
    const sam = data.staff.find((s) => s.name === 'Sam Staff');
    expect(sam).toMatchObject({ total: 1, resolved: 1, onTimeRate: 100 });
  });

  test('pagination and filters', async () => {
    const page1 = await alice.get('/citizen/complaints').expect(200);
    expect(page1.text).toContain('11 records · page 1 of 2');
    const page2 = await alice.get('/citizen/complaints?page=2').expect(200);
    expect(page2.text).toContain('page 2 of 2');
    const found = await alice.get(`/citizen/complaints?q=${overdue.complaintId}`);
    expect(found.text).toContain('1 record ·');
    expect((await alice.get('/citizen/complaints?status=Resolved')).text).toContain('1 record ·');
    expect((await alice.get('/citizen/complaints?urgency=Low')).text).toContain('No complaints match');
    expect((await admin.get(`/admin/complaints?overdue=1&category=${road._id}`)).text).toContain('1 record ·');
    expect((await alice.get('/citizen/complaints?q=(((')).status).toBe(200); // regex characters are escaped
  });

  test('CSV export is filtered and safe from formula injection', async () => {
    const res = await admin.get('/admin/complaints/export.csv?status=Resolved').expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.text.trim().split('\n')).toHaveLength(2);
    expect(res.text).toContain('"\'=HYPERLINK(""http://bad"")"');
  });

  test('image signatures', () => {
    expect(detectImageType(h.PNG)).toBe('png');
    expect(detectImageType(Buffer.from('GIF89a..........'))).toBeNull();
  });
});

describe('administration', () => {
  test('category and staff management', async () => {
    const Category = require('../models/Category');
    const User = require('../models/User');
    await admin.post('/admin/categories', { name: 'Parks', description: 'Gardens' }).expect(302);
    await admin.api('post', '/admin/categories').send({ name: 'parks' }).expect(409);
    const parks = await Category.findOne({ name: 'Parks' });
    await admin.post(`/admin/categories/${parks._id}`, { name: 'Parks and Gardens' }).expect(302);
    await admin.post(`/admin/categories/${parks._id}/toggle`).expect(302);
    expect((await Category.findById(parks._id)).isActive).toBe(false);
    await admin.post(`/admin/categories/${parks._id}/delete`).expect(302);
    expect(await Category.exists({ _id: parks._id })).toBeNull();
    await admin.api('post', `/admin/categories/${road._id}/delete`).expect(409); // in use

    await admin.post('/admin/staff', { name: 'Tara Tech', email: 'tara@test.dev', password: h.PASSWORD }).expect(302);
    const tara = await User.findOne({ email: 'tara@test.dev' });
    expect(tara.role).toBe('staff');
    await admin.post(`/admin/staff/${tara._id}/toggle`).expect(302);
    expect((await User.findById(tara._id)).isActive).toBe(false);
  });

  test('every admin page renders', async () => {
    const c = await Complaint.findOne();
    for (const url of ['/admin/dashboard', '/admin/complaints', `/admin/complaints/${c._id}`, '/admin/overdue',
      '/admin/duplicates', '/admin/map', '/admin/workload', '/admin/staff', '/admin/staff/new',
      `/admin/staff/${users.staff._id}/edit`, '/admin/citizens', `/admin/citizens/${users.alice._id}`,
      '/admin/categories', '/notifications', '/profile']) {
      expect((await admin.get(url)).status).toBe(200);
    }
    await admin.get('/admin/complaints/not-an-id').expect(404);
  });
});
