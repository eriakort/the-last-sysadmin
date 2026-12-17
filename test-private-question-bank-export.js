'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { exportBanks } = require('./tools/export-private-question-banks');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lsa-private-bank-test-'));
try {
  const manifest = exportBanks(dir);
  const expected = [
    'linux', 'network', 'ccna', 'ccna-security', 'ccnp-enterprise',
    'ccnp-security', 'sql', 'automation', 'ai-security'
  ];
  assert.deepEqual(Object.keys(manifest).sort(), expected.slice().sort(), 'exporter must cover every server-allowlisted bank');
  for (const id of expected) {
    assert.ok(manifest[id], 'missing exported bank: ' + id);
    const file = path.join(dir, id + '.json');
    assert.ok(fs.existsSync(file), 'missing file: ' + id);
    const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(payload.schemaVersion, 1);
    assert.equal(payload.bank, id);
    assert.equal(payload.version, 1);
    assert.equal(payload.questions.length, manifest[id].count);
    assert.ok(payload.questions.length > 0);
    for (const question of payload.questions) {
      assert.equal(typeof question.domain, 'string', id + ' question must retain a domain');
      assert.ok(question.domain.length > 0);
      assert.ok(Array.isArray(question.options) && question.options.length >= (id === 'sql' ? 2 : 3), id + ' question must retain enough answer choices');
      assert.equal(new Set(question.options).size, question.options.length, id + ' question options must be distinct');
    }
    assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'exported files must be owner-only');
  }
  assert.ok(manifest.ccna.count > 200, 'CCNA export unexpectedly incomplete');
  assert.ok(manifest['ccna-security'].count >= 70, 'CCNA Cybersecurity export unexpectedly incomplete');
  assert.ok(manifest.automation.count >= 200, 'Automation export unexpectedly incomplete');
  assert.ok(manifest['ai-security'].count >= 400, 'AI Security export unexpectedly incomplete');
  assert.ok(manifest.sql.count >= 100, 'SQL export unexpectedly incomplete');
  console.log('Private question-bank export tests passed (' + expected.length + ' banks).');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
