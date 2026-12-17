/* Loads demo data. Safe to run repeatedly: existing records are left untouched.
   Usage: npm run seed */
const fs = require('fs/promises');
const path = require('path');
const mongoose = require('mongoose');
const config = require('../config/env');
const connectDB = require('../config/db');
const User = require('../models/User');
const Category = require('../models/Category');
const Complaint = require('../models/Complaint');
const ComplaintUpdate = require('../models/ComplaintUpdate');
const Vote = require('../models/Vote');
const Notification = require('../models/Notification');
const duplicates = require('../services/duplicateService');
const { deadlineFor } = require('../services/complaintService');
const { STATUS } = require('../utils/constants');

const PASSWORD = process.env.SEED_PASSWORD || 'Demo@12345';
const DAY = 86400000;

const USERS = [
  ['admin', 'Anita Deshmukh', 'admin@civicfix.demo', 'admin'],
  ['amit', 'Amit Kulkarni', 'amit@civicfix.demo', 'citizen'],
  ['priya', 'Priya Sharma', 'priya@civicfix.demo', 'citizen'],
  ['rahul', 'Rahul Patil', 'rahul@civicfix.demo', 'citizen'],
  ['suresh', 'Suresh Jadhav', 'suresh@civicfix.demo', 'staff'],
  ['neha', 'Neha Pawar', 'neha@civicfix.demo', 'staff']
];

const CATEGORIES = [
  ['Road Damage', 'Potholes, broken or sunken road surfaces'],
  ['Garbage & Waste', 'Garbage accumulation and overflowing dustbins'],
  ['Streetlights', 'Broken or non-working streetlights'],
  ['Water Leakage', 'Leaking pipes and valves'],
  ['Water Supply', 'No water, low pressure or contamination'],
  ['Drainage', 'Waterlogging and blocked storm drains'],
  ['Sewage', 'Blocked or overflowing sewage lines'],
  ['Footpaths', 'Broken or obstructed footpaths'],
  ['Public Property', 'Damaged benches, signs, shelters and walls'],
  ['Sanitation', 'Public toilets and general sanitation']
];

// Real localities in Pune, India.
const PLACES = {
  Kothrud: [18.50740, 73.80770], Shivajinagar: [18.53080, 73.84750], Hadapsar: [18.50890, 73.92600],
  Baner: [18.55900, 73.78680], Aundh: [18.55800, 73.80750], 'Viman Nagar': [18.56790, 73.91430],
  Deccan: [18.51670, 73.84150], Katraj: [18.45750, 73.86770], Kharadi: [18.55150, 73.93500], Swargate: [18.50180, 73.86360]
};

/* [title, description, category, urgency, area, status, ageDays, citizen, staff, photo, latOffset, resolvedAfterDays] */
const COMPLAINTS = [
  ['Deep pothole near Kothrud bus stop', 'A deep pothole is forcing two-wheelers into the next lane.', 'Road Damage', 'High', 'Kothrud', STATUS.IN_PROGRESS, 9, 'amit', 'suresh', 'road', 0],
  ['Large pothole near Kothrud bus stop', 'Big pothole beside the bus stop, dangerous at night.', 'Road Damage', 'High', 'Kothrud', STATUS.SUBMITTED, 1, 'priya', null, 'road', 0.00025],
  ['Garbage piling up behind vegetable market', 'Waste has not been collected for several days and smells badly.', 'Garbage & Waste', 'Medium', 'Shivajinagar', STATUS.ASSIGNED, 4, 'priya', 'neha', 'garbage', 0],
  ['Streetlight out on the main lane', 'The lane is completely dark after 7 pm.', 'Streetlights', 'Medium', 'Baner', STATUS.UNDER_REVIEW, 2, 'rahul', null, 'light', 0],
  ['Water pipe leaking at the junction', 'Clean water has been running onto the road since morning.', 'Water Leakage', 'Critical', 'Hadapsar', STATUS.IN_PROGRESS, 6, 'amit', 'neha', 'water', 0],
  ['Blocked drain causing waterlogging', 'Rainwater does not drain and enters nearby shops.', 'Drainage', 'High', 'Katraj', STATUS.ASSIGNED, 12, 'rahul', 'suresh', null, 0],
  ['Sewage overflowing near school gate', 'Sewage water is flowing across the school entrance.', 'Sewage', 'Critical', 'Aundh', STATUS.UNDER_REVIEW, 1, 'priya', null, null, 0],
  ['Broken footpath tiles outside clinic', 'Loose tiles make it unsafe for elderly patients.', 'Footpaths', 'Low', 'Deccan', STATUS.SUBMITTED, 3, 'amit', null, null, 0],
  ['Damaged bench in municipal garden', 'The bench is broken and has sharp edges.', 'Public Property', 'Low', 'Viman Nagar', STATUS.RESOLVED, 40, 'rahul', 'suresh', null, 0, 9],
  ['Overflowing dustbin at bus depot', 'The dustbin overflows every evening.', 'Garbage & Waste', 'Medium', 'Swargate', STATUS.RESOLVED, 65, 'amit', 'neha', 'garbage', 0, 6],
  ['Low water pressure in the society', 'Water barely reaches the second floor.', 'Water Supply', 'High', 'Kharadi', STATUS.RESOLVED, 95, 'priya', 'neha', null, 0, 5],
  ['Public toilet not cleaned', 'The toilet near the market is unusable.', 'Sanitation', 'Medium', 'Shivajinagar', STATUS.RESOLVED, 125, 'rahul', 'neha', null, 0.002, 18],
  ['Road surface caved in after rain', 'A section of road has sunk next to the signal.', 'Road Damage', 'Critical', 'Baner', STATUS.RESOLVED, 150, 'amit', 'suresh', 'road', 0.003, 2],
  ['Three streetlights not working', 'Consecutive poles are dark near the park.', 'Streetlights', 'High', 'Aundh', STATUS.RESOLVED, 33, 'priya', 'suresh', 'light', 0.002, 4],
  ['Manhole cover missing on sewage line', 'An open manhole is a serious risk.', 'Sewage', 'Critical', 'Hadapsar', STATUS.RESOLVED, 20, 'rahul', 'suresh', null, 0.002, 2],
  ['Request to repaint a private wall', 'Paint is peeling from a compound wall.', 'Public Property', 'Low', 'Deccan', STATUS.REJECTED, 18, 'amit', null, null, 0.001],
  ['Burst valve flooding the street', 'Water is gushing from a valve chamber.', 'Water Leakage', 'High', 'Kothrud', STATUS.RESOLVED, 50, 'priya', 'neha', 'water', 0.004, 3],
  ['Garbage dumped on empty plot', 'Construction debris and household waste dumped openly.', 'Garbage & Waste', 'Medium', 'Kharadi', STATUS.SUBMITTED, 16, 'rahul', null, 'garbage', 0.001],
  ['Footpath blocked by broken slab', 'Pedestrians are forced onto the road.', 'Footpaths', 'Medium', 'Viman Nagar', STATUS.ASSIGNED, 21, 'amit', 'suresh', null, 0.001],
  ['No water supply since yesterday', 'The whole lane has had no water supply.', 'Water Supply', 'Critical', 'Katraj', STATUS.ASSIGNED, 5, 'priya', 'neha', null, 0.001],
  ['Speed breaker broken into pieces', 'Broken rubber pieces are lying on the road.', 'Road Damage', 'Medium', 'Swargate', STATUS.UNDER_REVIEW, 7, 'rahul', null, 'road', 0.001],
  ['Streetlight flickering all night', 'The light flickers and switches off repeatedly.', 'Streetlights', 'Low', 'Kothrud', STATUS.RESOLVED, 75, 'amit', 'suresh', 'light', 0.006, 11],
  ['Drain cover broken near temple', 'The cover has cracked and may collapse.', 'Drainage', 'High', 'Deccan', STATUS.RESOLVED, 110, 'priya', 'suresh', null, 0.003, 8],
  ['Bus shelter roof damaged', 'The roof sheet is hanging loose.', 'Public Property', 'High', 'Shivajinagar', STATUS.SUBMITTED, 2, 'amit', null, null, 0.004]
];

const ensureUser = async ([key, name, email, role], index) => {
  let user = await User.findOne({ email });
  if (!user) user = await User.create({ name, email, role, password: PASSWORD, phone: `90000000${10 + index}`, address: 'Pune, Maharashtra' });
  return [key, user];
};

const ensureCategory = async ([name, description]) => {
  let category = await Category.findOne({ name }).collation({ locale: 'en', strength: 2 });
  if (!category) category = await Category.create({ name, description });
  return [name, category];
};

async function seedComplaint(row, index, users, categories) {
  const [title, description, categoryName, urgency, area, status, age, citizen, staffKey, photo, offset, resolveDays] = row;
  const complaintId = `CF-DEMO-${String(index + 1).padStart(4, '0')}`;
  if (await Complaint.exists({ complaintId })) return false;

  const createdAt = new Date(Date.now() - age * DAY);
  const [baseLat, baseLng] = PLACES[area];
  const latitude = Number((baseLat + offset).toFixed(6));
  const longitude = Number((baseLng + offset / 2).toFixed(6));
  const user = users[citizen];
  const admin = users.admin;
  const staff = staffKey ? users[staffKey] : null;

  const images = [];
  if (photo) {
    const name = `${complaintId.toLowerCase()}-photo.png`;
    await fs.mkdir(config.uploadDir, { recursive: true });
    await fs.copyFile(path.join(__dirname, 'seed-assets', `${photo}.png`), path.join(config.uploadDir, name));
    images.push(name);
  }

  // Build the status path that leads to the final status.
  const path_ = [STATUS.SUBMITTED, STATUS.UNDER_REVIEW, STATUS.ASSIGNED, STATUS.IN_PROGRESS, STATUS.RESOLVED];
  const steps = status === STATUS.REJECTED
    ? [STATUS.SUBMITTED, STATUS.UNDER_REVIEW, STATUS.REJECTED]
    : path_.slice(0, path_.indexOf(status) + 1);

  const lifetime = status === STATUS.RESOLVED ? resolveDays * DAY : age * DAY * 0.8;
  const timeOf = (i) => new Date(createdAt.getTime() + (steps.length > 1 ? (lifetime * i) / (steps.length - 1) : 0));
  const lastChange = timeOf(steps.length - 1);
  const resolved = status === STATUS.RESOLVED;
  const rejected = status === STATUS.REJECTED;
  const notes = 'Repair completed and the site was inspected and cleared.';
  const reason = 'This is private property and is outside municipal maintenance.';

  const complaint = new Complaint({
    complaintId, user: user._id, title, description, category: categories[categoryName]._id, urgency,
    address: `${area}, Pune, Maharashtra`, area, latitude, longitude,
    location: { type: 'Point', coordinates: [longitude, latitude] },
    images, status,
    assignedStaff: staff?._id || null,
    assignedAt: staff ? timeOf(steps.indexOf(STATUS.ASSIGNED)) : null,
    expectedResolutionDate: deadlineFor(urgency, createdAt),
    resolvedAt: resolved ? lastChange : null,
    resolutionNotes: resolved ? notes : '',
    rejectionReason: rejected ? reason : '',
    createdAt, updatedAt: lastChange
  });
  await complaint.save({ timestamps: false });

  const remarks = {
    [STATUS.SUBMITTED]: 'Complaint submitted.',
    [STATUS.UNDER_REVIEW]: 'Review started by the administrator.',
    [STATUS.ASSIGNED]: `Assigned to ${staff?.name}.`,
    [STATUS.IN_PROGRESS]: 'Team visited the site and work has started.',
    [STATUS.RESOLVED]: notes,
    [STATUS.REJECTED]: reason
  };
  await ComplaintUpdate.insertMany(steps.map((s, i) => ({
    complaint: complaint._id,
    previousStatus: i ? steps[i - 1] : null,
    newStatus: s,
    updatedBy: (s === STATUS.SUBMITTED ? user : [STATUS.IN_PROGRESS, STATUS.RESOLVED].includes(s) ? staff : admin)._id,
    remarks: remarks[s],
    timestamp: timeOf(i)
  })));

  // Sample votes from the other citizens (the unique index guarantees one each).
  const voters = ['amit', 'priya', 'rahul'].filter((k) => k !== citizen).slice(0, rejected ? 0 : index % 3);
  if (voters.length) {
    await Vote.insertMany(voters.map((k) => ({ complaint: complaint._id, user: users[k]._id })));
    await Complaint.updateOne({ _id: complaint._id }, { voteCount: voters.length }, { timestamps: false });
  }

  const note = (to, type, message, read) => ({ user: to._id, complaint: complaint._id, type, message, isRead: read, createdAt: lastChange });
  const notes_ = [note(user, 'submitted', `Your complaint ${complaintId} has been submitted.`, status !== STATUS.SUBMITTED)];
  if (status === STATUS.SUBMITTED) notes_.push(note(admin, 'submitted', `New complaint ${complaintId}: ${title}`, false));
  if (staff) notes_.push(note(staff, 'assigned', `Complaint ${complaintId} has been assigned to you: ${title}`, resolved));
  if (status === STATUS.ASSIGNED) notes_.push(note(user, 'assigned', `Complaint ${complaintId} has been assigned to our maintenance team.`, false));
  if (status === STATUS.IN_PROGRESS) notes_.push(note(user, 'status', `Complaint ${complaintId} is now "In Progress".`, false));
  if (resolved) notes_.push(note(user, 'resolved', `Complaint ${complaintId} has been resolved.`, age > 45));
  if (rejected) notes_.push(note(user, 'rejected', `Complaint ${complaintId} was rejected: ${reason}`, false));
  await Notification.insertMany(notes_);

  await duplicates.evaluate(complaint);
  return true;
}

async function seed() {
  const users = {};
  for (let i = 0; i < USERS.length; i += 1) {
    const [key, user] = await ensureUser(USERS[i], i);
    users[key] = user;
  }
  const categories = Object.fromEntries(await Promise.all(CATEGORIES.map(ensureCategory)));

  // Oldest first, so duplicate detection sees earlier reports.
  const order = COMPLAINTS.map((row, index) => ({ row, index })).sort((a, b) => b.row[6] - a.row[6]);
  let created = 0;
  for (const { row, index } of order) {
    if (await seedComplaint(row, index, users, categories)) created += 1;
  }
  return { users: USERS.length, categories: CATEGORIES.length, complaints: COMPLAINTS.length, created };
}

async function main() {
  if (config.isProduction && !process.argv.includes('--force')) {
    throw new Error('Refusing to load demo accounts in production. Use --force if you really mean it.');
  }
  await connectDB(config.mongoUri);
  const result = await seed();
  console.log(`Seed complete: ${result.users} users, ${result.categories} categories, `
    + `${result.created} new complaints (${result.complaints} in the demo set).`);
  console.log(`Demo password for every account: ${PASSWORD === 'Demo@12345' ? PASSWORD : '(value of SEED_PASSWORD)'}`);
  console.log('Accounts: ' + USERS.map((u) => u[2]).join(', '));
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error(`Seeding failed: ${err.message}`);
    await mongoose.disconnect();
    process.exit(1);
  });
}

module.exports = seed;
