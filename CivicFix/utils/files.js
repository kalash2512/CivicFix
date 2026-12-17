const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const config = require('../config/env');
const { AppError } = require('./errors');

/** Identify the real image type from the file's leading bytes (never trust the name or MIME header). */
function detectImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Validate every upload first, then write them with random names. Returns the file names. */
async function saveImages(files = []) {
  const typed = files.map((file) => {
    const ext = detectImageType(file.buffer);
    if (!ext) throw new AppError('Only genuine JPEG, PNG or WEBP images are accepted.');
    return { buffer: file.buffer, name: `${Date.now()}-${crypto.randomBytes(12).toString('hex')}.${ext}` };
  });
  await fs.mkdir(config.uploadDir, { recursive: true });
  await Promise.all(typed.map((f) => fs.writeFile(path.join(config.uploadDir, f.name), f.buffer)));
  return typed.map((f) => f.name);
}

async function removeImages(names = []) {
  await Promise.all(names.map((n) => fs.unlink(path.join(config.uploadDir, path.basename(n))).catch(() => {})));
}

module.exports = { detectImageType, saveImages, removeImages };
