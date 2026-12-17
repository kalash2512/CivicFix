const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-only-secret-not-used-anywhere-else';
process.env.UPLOAD_DIR = path.join(os.tmpdir(), `civicfix-test-uploads-${process.pid}`);
// A separate database: the tests erase it.
process.env.MONGODB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/civicfix_test';
