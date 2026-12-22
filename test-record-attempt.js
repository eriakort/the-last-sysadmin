// Shared classroom attempt recorder.
'use strict';

const assert = require('assert');
const { attemptKey, record } = require('./src/record-attempt');

assert.strictEqual(attemptKey('linux', 'bearings'), 'bearings');
assert.strictEqual(attemptKey('network', 'first-contact'), 'net:first-contact');
assert.strictEqual(attemptKey('network', 'net:already'), 'net:already');
assert.strictEqual(attemptKey('sql', 'pg-first-look'), 'sql:pg-first-look');
assert.strictEqual(attemptKey('automation', 'au-json'), 'auto:au-json');
assert.strictEqual(attemptKey('aisec', 'tel-schema'), 'aisec:tel-schema');
assert.strictEqual(attemptKey('sql', ''), '');

global.window = {};
record('sql', 'pg-first-look').then(res => {
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'no-auth');
  console.log('  ✓ keys match the classroom attempt convention');
  console.log('  ✓ recording no-ops when the learner is signed out');
  console.log('\nRecord-attempt tests passed.');
}).catch(err => { console.error(err); process.exit(1); });
