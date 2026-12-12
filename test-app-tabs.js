// The workspace tabs share one style block and one markup pattern across the
// Linux, Network, SQL and Automation pages, so moving between tabs feels seamless.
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
const files = ['src/game.html', 'network-trainer/workstation.css', 'sql-trainer/index.html', 'automation-trainer/index.html'];
const blocks = files.map(f => block(read(f)));
blocks.forEach((b, i) => assert.equal(b, blocks[0], `${files[i]}: app-tabs block differs from ${files[0]}`));
console.log('  ✓ the app-tabs style block is identical on all four pages');

for (const [f, active] of [['src/game.html', 'linux'], ['network-trainer/ui.js', 'network'], ['sql-trainer/index.html', 'sql'], ['automation-trainer/index.html', 'automation']]) {
  const tabs = [...read(f).matchAll(/<a class="apptab( on)?" data-track="(\w+)"[^>]*aria-label="([^"]+)"[^>]*><span class="apptab-ico">/g)];
  assert.deepEqual(tabs.map(t => t[2]), ['linux', 'network', 'sql', 'automation'], `${f}: tabs in the wrong order`);
  assert.deepEqual(tabs.map(t => t[3]), ['Linux Sysadmin', 'Network Sysadmin', 'SQL Sysadmin', 'Automation Sysadmin'], `${f}: accessible names`);
  assert.deepEqual(tabs.filter(t => t[1]).map(t => t[2]), [active], `${f}: exactly the ${active} tab is active`);
}
console.log('  ✓ each page marks its own tab active, with the same order and accessible names');
for (const track of ['network', 'sql', 'automation']) assert.match(blocks[0], new RegExp(`data-track="${track}"\\]\\{--tab:#[0-9a-f]{6};--tab-rgb:`), `${track} colour`);
console.log('  ✓ each track has its own colour');

// Appearance themes: the SQL page carries the Linux page's theme palettes and theme list, and both use one saved key.
{
  const themes = src => { const m = src.match(/\/\* themes:start[\s\S]*?\/\* themes:end \*\//); assert.ok(m, 'themes block missing'); return m[0]; };
  assert.equal(themes(read('sql-trainer/index.html')), themes(read('src/game.html')), 'sql-trainer/index.html themes block differs from src/game.html');
  assert.equal(themes(read('automation-trainer/index.html')), themes(read('src/game.html')), 'automation-trainer/index.html themes block differs from src/game.html');
  const ids = src => { const m = src.match(/const THEMES = \[([\s\S]*?)\];/); assert.ok(m, 'THEMES list missing'); return [...m[1].matchAll(/id: '([^']*)', name: '([^']*)'/g)].map(x => x[1] + '=' + x[2]); };
  assert.deepEqual(ids(read('sql-trainer/app.js')), ids(read('src/app.js')), 'the SQL theme list differs from the Linux one');
  assert.deepEqual(ids(read('automation-trainer/app.js')), ids(read('src/app.js')), 'the Automation theme list differs from the Linux one');
  assert.ok(/THEME_KEY = 'lsa-theme'/.test(read('automation-trainer/app.js')) && /localStorage\.getItem\('lsa-theme'\)/.test(read('automation-trainer/index.html')), 'Automation uses the same theme key, applied before first paint');
  const linux = read('src/app.js'), sqlApp = read('sql-trainer/app.js'), sqlHtml = read('sql-trainer/index.html');
  assert.ok(/localStorage\.getItem\('lsa-theme'\)/.test(linux) && /localStorage\.setItem\('lsa-theme'/.test(linux), 'Linux saves its theme under lsa-theme');
  assert.ok(/THEME_KEY = 'lsa-theme'/.test(sqlApp) && /localStorage\.getItem\('lsa-theme'\)/.test(sqlHtml), 'SQL uses the same key, applied before first paint');
  console.log('  ✓ the SQL and Automation pages share the Linux themes (palettes, list and saved choice)');
}
console.log('App tab tests passed.');
