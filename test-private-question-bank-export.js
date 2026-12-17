'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { exportBanks } = require('./tools/export-private-question-banks');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lsa-private-bank-test-'));
try {
  const manifest = exportBanks(dir);
  const expected = ['linux', 'network', 'ccna', 'ccna-security', 'ccnp-enterprise', 'ccnp-security'];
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
  }
  assert.ok(manifest.ccna.count > 200, 'CCNA export unexpectedly incomplete');
  assert.ok(manifest['ccna-security'].count >= 70, 'CCNA Cybersecurity export unexpectedly incomplete');
  console.log('Private question-bank export tests passed (' + expected.length + ' banks).');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
