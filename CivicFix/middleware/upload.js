const multer = require('multer');
const { UPLOAD_LIMITS } = require('../utils/constants');
const { AppError } = require('../utils/errors');
const { verifyCsrf } = require('./csrf');
const { sanitizeBody } = require('./sanitize');

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMITS.maxBytes, files: UPLOAD_LIMITS.maxFiles, fields: 25, fieldSize: 20 * 1024 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED.has(file.mimetype)) return cb(null, true);
    return cb(new AppError('Only JPEG, PNG or WEBP images are accepted.'));
  }
});

const MESSAGES = {
  LIMIT_FILE_SIZE: 'Each photograph must be 5 MB or smaller.',
  LIMIT_FILE_COUNT: 'You can upload at most 3 photographs.',
  LIMIT_UNEXPECTED_FILE: 'You can upload at most 3 photographs.'
};

/** Parses the upload, then checks the CSRF token and sanitizes the text fields. */
function uploadImages(field, backTo) {
  const run = parser.array(field, UPLOAD_LIMITS.maxFiles);
  return [
    (req, res, next) => {
      req.backTo = backTo(req);
      run(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError) return next(new AppError(MESSAGES[err.code] || 'The upload was rejected.'));
        return next(err.status ? err : new AppError('The upload could not be processed.'));
      });
    },
    verifyCsrf,
    sanitizeBody
  ];
}

module.exports = { uploadImages };
