const Category = require('../models/Category');
const Complaint = require('../models/Complaint');
const { assertObjectId } = require('../utils/helpers');
const { notFound, conflict } = require('../utils/errors');

const collation = { locale: 'en', strength: 2 };

const listActive = () => Category.find({ isActive: true }).collation(collation).sort({ name: 1 }).lean();
const listAll = () => Category.find().collation(collation).sort({ name: 1 }).lean();

async function listWithUsage() {
  const [categories, usage] = await Promise.all([
    listAll(),
    Complaint.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }])
  ]);
  const counts = new Map(usage.map((u) => [String(u._id), u.count]));
  return categories.map((c) => ({ ...c, complaintCount: counts.get(String(c._id)) || 0 }));
}

async function assertUniqueName(name, exceptId) {
  const clash = await Category.findOne({ name, ...(exceptId && { _id: { $ne: exceptId } }) }).collation(collation);
  if (clash) throw conflict('A category with this name already exists.');
}

async function create({ name, description }) {
  await assertUniqueName(name);
  return Category.create({ name, description });
}

async function findOr404(id) {
  assertObjectId(id, 'Category');
  const category = await Category.findById(id);
  if (!category) throw notFound('Category');
  return category;
}

async function update(id, { name, description }) {
  const category = await findOr404(id);
  await assertUniqueName(name, category._id);
  Object.assign(category, { name, description });
  return category.save();
}

async function toggle(id) {
  const category = await findOr404(id);
  category.isActive = !category.isActive;
  return category.save();
}

async function remove(id) {
  const category = await findOr404(id);
  if (await Complaint.exists({ category: category._id })) {
    throw conflict('This category is used by complaints. Deactivate it instead of deleting it.');
  }
  await category.deleteOne();
}

module.exports = { listActive, listAll, listWithUsage, create, update, toggle, remove };
