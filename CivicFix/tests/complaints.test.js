const h = require('./helpers');
const Complaint = require('../models/Complaint');
const ComplaintUpdate = require('../models/ComplaintUpdate');
const Notification = require('../models/Notification');
const Vote = require('../models/Vote');

let app; let users; let category; let alice; let bob; let admin; let staff; let otherStaff;

beforeAll(async () => {
  app = await h.setup();
  users = await h.createUsers();
  category = await h.createCategory();
  alice = await h.loginAs(app, 'alice@test.dev');
  bob = await h.loginAs(app, 'bob@test.dev');
  admin = await h.loginAs(app, 'admin@test.dev');
  staff = await h.loginAs(app, 'sam@test.dev');
  otherStaff = await h.loginAs(app, 'olive@test.dev');
});
afterAll(h.teardown);

/* Each submission gets its own spot (about 1 km apart) unless a test says otherwise. */
let spot = 0;
async function newComplaint(extra = {}, client = alice, files = []) {
  spot += 1;
  const fields = h.complaintFields(category._id, { latitude: String(18.4 + spot * 0.01), ...extra });
  const res = await h.submit(client, fields, files);
  expect(res.status).toBe(302);
  return Complaint.findById(res.headers.location.split('/').pop());
}
const reload = (c) => Complaint.findById(c._id);
const adminStatus = (c, status, remarks = '') => admin.agent.post(`/admin/complaints/${c._id}/status`)
  .set('Accept', 'application/json').field('_csrf', admin.csrf).field('status', status).field('remarks', remarks);
const staffStatus = (client, c, status, remarks = '') => client.agent.post(`/staff/complaints/${c._id}/status`)
  .set('Accept', 'application/json').field('_csrf', client.csrf).field('status', status).field('remarks', remarks);
const assign = (c, member = users.staff) => admin.api('post', `/admin/complaints/${c._id}/assign`)
  .send({ staffId: String(member._id) });

describe('submission and uploads', () => {
  test('stores the complaint with ID, coordinates, deadline, history and notification', async () => {
    const c = await newComplaint({}, alice, [{ buffer: h.PNG, name: 'a.png', type: 'image/png' }]);
    expect(c.complaintId).toMatch(/^CF-\d{8}-[0-9A-F]{6}$/);
    expect(c.status).toBe('Submitted');
    expect(c.location.coordinates).toEqual([c.longitude, c.latitude]);
    expect(Math.round((c.expectedResolutionDate - c.createdAt) / 86400000)).toBe(7);
    expect(c.images).toHaveLength(1);
    expect(await ComplaintUpdate.countDocuments({ complaint: c._id })).toBe(1);
    expect(await Notification.countDocuments({ complaint: c._id, user: users.alice._id, type: 'submitted' })).toBe(1);
    await alice.get(`/media/${c._id}/${c.images[0]}`).expect(200);
    await staff.get(`/media/${c._id}/${c.images[0]}`).expect(404); // not assigned to him
  });

  test('rejects a file that only pretends to be an image', async () => {
    const before = await Complaint.countDocuments();
    const res = await h.submit(alice, h.complaintFields(category._id),
      [{ buffer: Buffer.from('<?php echo 1; ?> not an image'), name: 'x.png', type: 'image/png' }]);
    expect(res.status).toBe(400);
    expect(await Complaint.countDocuments()).toBe(before);
  });

  test('rejects more than three photographs and oversized files', async () => {
    const png = { buffer: h.PNG, name: 'a.png', type: 'image/png' };
    expect((await h.submit(alice, h.complaintFields(category._id), [png, png, png, png])).status).toBe(400);
    const big = { buffer: Buffer.concat([h.PNG, Buffer.alloc(5 * 1024 * 1024)]), name: 'big.png', type: 'image/png' };
    expect((await h.submit(alice, h.complaintFields(category._id), [big])).status).toBe(400);
  });

  test('validates required fields and coordinates', async () => {
    const res = await h.submit(alice, h.complaintFields(category._id, { title: 'x', latitude: '200' }));
    expect(res.status).toBe(422);
    expect(res.body.errors.map((e) => e.field)).toEqual(expect.arrayContaining(['title', 'latitude']));
  });
});

describe('editing and withdrawal', () => {
  const edit = (client, c, fields) => {
    const req = client.agent.post(`/citizen/complaints/${c._id}`).set('Accept', 'application/json').field('_csrf', client.csrf);
    Object.entries(h.complaintFields(category._id, fields)).forEach(([k, v]) => req.field(k, v));
    return req;
  };

  test('owner can edit while Submitted; deadline follows urgency', async () => {
    const c = await newComplaint();
    expect((await edit(alice, c, { title: 'Edited title of pothole', urgency: 'Critical' })).status).toBe(302);
    const after = await reload(c);
    expect(after.title).toBe('Edited title of pothole');
    expect(Math.round((after.expectedResolutionDate - after.createdAt) / 86400000)).toBe(3);
  });

  test('editing is blocked after review starts and for other citizens', async () => {
    const c = await newComplaint();
    expect((await edit(bob, c, { title: 'Hijacked complaint' })).status).toBe(404);
    await adminStatus(c, 'Under Review').expect(302);
    expect((await edit(alice, c, { title: 'Too late to edit' })).status).toBe(409);
    expect((await reload(c)).title).toBe('Deep pothole near the bus stop');
  });

  test('withdrawal is a soft delete and only allowed early', async () => {
    const c = await newComplaint();
    await alice.api('post', `/citizen/complaints/${c._id}/withdraw`).send({ reason: 'Fixed already' }).expect(302);
    const after = await reload(c);
    expect(after).not.toBeNull();
    expect(after.withdrawal.isWithdrawn).toBe(true);
    await bob.get(`/complaints/${c._id}`).expect(404);
    await adminStatus(c, 'Under Review').expect(409);

    const d = await newComplaint();
    await adminStatus(d, 'Under Review');
    await assign(d).expect(302);
    await alice.api('post', `/citizen/complaints/${d._id}/withdraw`).expect(409);
  });
});

describe('privacy', () => {
  test('other citizens see a public view without reporter details or remarks', async () => {
    const c = await newComplaint();
    await admin.api('post', `/admin/complaints/${c._id}/remarks`).send({ remarks: 'PRIVATE-REMARK-TEXT' }).expect(302);
    const redirect = await bob.get(`/citizen/complaints/${c._id}`).expect(302);
    expect(redirect.headers.location).toBe(`/complaints/${c._id}`);
    const page = await bob.get(`/complaints/${c._id}`).expect(200);
    expect(page.text).toContain(c.title);
    expect(page.text).not.toContain('alice@test.dev');
    expect(page.text).not.toContain('Alice Citizen');
    expect(page.text).not.toContain('PRIVATE-REMARK-TEXT');
    const owner = await alice.get(`/citizen/complaints/${c._id}`).expect(200);
    expect(owner.text).toContain('PRIVATE-REMARK-TEXT');
  });
});

describe('workflow', () => {
  test('full lifecycle with history and notifications', async () => {
    const c = await newComplaint();
    await adminStatus(c, 'Under Review').expect(302);
    await assign(c).expect(302);
    await staffStatus(staff, c, 'In Progress', 'Crew on site').expect(302);
    await staffStatus(staff, c, 'Resolved', 'short').expect(400);
    await staff.agent.post(`/staff/complaints/${c._id}/status`).field('_csrf', staff.csrf)
      .field('status', 'Resolved').field('remarks', 'Pothole filled and levelled.')
      .attach('evidence', h.PNG, { filename: 'done.png', contentType: 'image/png' }).expect(302);

    const done = await reload(c);
    expect(done.status).toBe('Resolved');
    expect(done.resolvedAt).toBeTruthy();
    expect(done.resolutionEvidence).toHaveLength(1);
    const history = await ComplaintUpdate.find({ complaint: c._id }).sort({ timestamp: 1 });
    expect(history.map((u) => [u.previousStatus, u.newStatus])).toEqual([
      [null, 'Submitted'], ['Submitted', 'Under Review'], ['Under Review', 'Assigned'],
      ['Assigned', 'In Progress'], ['In Progress', 'Resolved']
    ]);
    history.forEach((u) => { expect(u.updatedBy).toBeTruthy(); expect(u.timestamp).toBeTruthy(); });
    const types = (await Notification.find({ complaint: c._id, user: users.alice._id })).map((n) => n.type);
    expect(types).toEqual(expect.arrayContaining(['submitted', 'status', 'assigned', 'resolved']));
    expect(await Notification.countDocuments({ complaint: c._id, user: users.staff._id, type: 'assigned' })).toBe(1);

    await staff.get(`/staff/complaints/${c._id}`).expect(200);
    await adminStatus(c, 'In Progress').expect(409); // resolved is final
  });

  test('invalid transitions are blocked on the server', async () => {
    const c = await newComplaint();
    await adminStatus(c, 'Resolved', 'Skipping every step').expect(409);
    await adminStatus(c, 'In Progress').expect(409);
    await adminStatus(c, 'Assigned').expect(409);
    await assign(c).expect(409); // must be under review first
    expect((await reload(c)).status).toBe('Submitted');
  });

  test('only the assigned staff member can act; citizens cannot change status', async () => {
    const c = await newComplaint();
    await adminStatus(c, 'Under Review');
    await assign(c).expect(302);
    await staffStatus(otherStaff, c, 'In Progress').expect(403);
    await otherStaff.get(`/staff/complaints/${c._id}`).expect(403);
    await staffStatus(alice, c, 'In Progress').expect(403);
    await alice.api('post', `/admin/complaints/${c._id}/assign`).send({ staffId: String(users.other._id) }).expect(403);
    await staff.api('post', `/admin/complaints/${c._id}/assign`).send({ staffId: String(users.other._id) }).expect(403);
    expect((await reload(c)).status).toBe('Assigned');
  });

  test('rejection needs a reason', async () => {
    const c = await newComplaint();
    await admin.api('post', `/admin/complaints/${c._id}/reject`).send({ reason: '' }).expect(422);
    await admin.api('post', `/admin/complaints/${c._id}/reject`).send({ reason: 'Outside municipal limits.' }).expect(302);
    const after = await reload(c);
    expect(after.status).toBe('Rejected');
    expect(after.rejectionReason).toBe('Outside municipal limits.');
    expect(await Notification.countDocuments({ complaint: c._id, type: 'rejected' })).toBe(1);
  });
});

describe('voting', () => {
  test('one vote per user, removable, with correct counts', async () => {
    const c = await newComplaint();
    const url = `/complaints/${c._id}/vote`;
    expect((await bob.api('post', url).expect(200)).body).toEqual({ voted: true, voteCount: 1 });
    await bob.api('post', url).expect(409);
    await alice.api('post', url).expect(403); // own complaint
    expect((await reload(c)).voteCount).toBe(1);
    expect((await bob.api('delete', url).expect(200)).body).toEqual({ voted: false, voteCount: 0 });
    expect((await bob.api('delete', url).expect(200)).body.voteCount).toBe(0);
  });

  test('the database index itself prevents duplicates', async () => {
    const c = await newComplaint();
    await Vote.create({ complaint: c._id, user: users.bob._id });
    await expect(Vote.create({ complaint: c._id, user: users.bob._id })).rejects.toMatchObject({ code: 11000 });
  });
});

describe('notifications', () => {
  test('count, open, mark read and mark all', async () => {
    await newComplaint();
    const count = async () => (await alice.api('get', '/notifications/unread-count')).body.unread;
    const before = await count();
    expect(before).toBeGreaterThan(1);
    const note = await Notification.findOne({ user: users.alice._id, isRead: false }).sort({ createdAt: -1 });
    await bob.api('post', `/notifications/${note._id}/read`).expect(404); // not his
    const res = await alice.post(`/notifications/${note._id}/open`).expect(302);
    expect(res.headers.location).toBe(`/citizen/complaints/${note.complaint}`);
    expect(await count()).toBe(before - 1);
    await alice.api('post', '/notifications/read-all').expect(200);
    expect(await count()).toBe(0);
    await alice.get('/notifications').expect(200);
  });
});
