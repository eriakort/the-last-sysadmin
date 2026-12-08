// The workspace tabs share one style block and one markup pattern across the
// Linux, Network and SQL pages, so moving between tabs feels seamless.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const block = src => {
  const m = src.match(/\/\* app-tabs:start[\s\S]*?\/\* app-tabs:end \*\//);
  assert.ok(m, 'app-tabs block missing');
  return m[0];
};
const files = ['src/game.html', 'network-trainer/workstation.css', 'sql-trainer/index.html'];
const blocks = files.map(f => block(read(f)));
blocks.forEach((b, i) => assert.equal(b, blocks[0], `${files[i]}: app-tabs block differs from ${files[0]}`));
console.log('  ✓ the app-tabs style block is identical on all three pages');

for (const [f, active] of [['src/game.html', 'linux'], ['network-trainer/ui.js', 'network'], ['sql-trainer/index.html', 'sql']]) {
  const tabs = [...read(f).matchAll(/<a class="apptab( on)?" data-track="(\w+)"[^>]*aria-label="([^"]+)"[^>]*><span class="apptab-ico">/g)];
  assert.deepEqual(tabs.map(t => t[2]), ['linux', 'network', 'sql'], `${f}: tabs in the wrong order`);
  assert.deepEqual(tabs.map(t => t[3]), ['Linux Sysadmin', 'Network Sysadmin', 'SQL Sysadmin'], `${f}: accessible names`);
  assert.deepEqual(tabs.filter(t => t[1]).map(t => t[2]), [active], `${f}: exactly the ${active} tab is active`);
}
console.log('  ✓ each page marks its own tab active, with the same order and accessible names');
for (const track of ['network', 'sql']) assert.match(blocks[0], new RegExp(`data-track="${track}"\\]\\{--tab:#[0-9a-f]{6};--tab-rgb:`), `${track} colour`);
console.log('  ✓ each track has its own colour');
console.log('App tab tests passed.');
