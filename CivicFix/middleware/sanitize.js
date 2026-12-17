/* Forces every submitted value to be a plain string (or a list of strings for check boxes),
   which blocks MongoDB operator injection such as { "email": { "$ne": null } }. */
const LIST_FIELDS = new Set(['removeImages']);

function cleanBody(body) {
  const clean = {};
  Object.entries(body || {}).forEach(([key, value]) => {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__') return;
    const values = (Array.isArray(value) ? value : [value])
      .filter((v) => typeof v === 'string')
      .map((v) => v.replace(/\0/g, ''));
    if (LIST_FIELDS.has(key)) clean[key] = values;
    else if (values.length) [clean[key]] = values;
  });
  return clean;
}

const sanitizeBody = (req, res, next) => {
  req.body = cleanBody(req.body);
  next();
};

module.exports = { sanitizeBody, cleanBody };
