// The workspace tabs share one style block and one markup pattern across the
// Linux, Network, SQL, Automation and AI Security pages, so moving between tabs feels seamless.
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
const files = ['src/game.html', 'network-trainer/workstation.css', 'sql-trainer/index.html', 'automation-trainer/index.html', 'ai-security-trainer/index.html'];
const blocks = files.map(f => block(read(f)));
blocks.forEach((b, i) => assert.equal(b, blocks[0], `${files[i]}: app-tabs block differs from ${files[0]}`));
console.log('  ✓ the app-tabs style block is identical on all five pages');

for (const [f, active] of [['src/game.html', 'linux'], ['network-trainer/ui.js', 'network'], ['sql-trainer/index.html', 'sql'], ['automation-trainer/index.html', 'automation'], ['ai-security-trainer/index.html', 'aisec']]) {
  const tabs = [...read(f).matchAll(/<a class="apptab( on)?" data-track="(\w+)"[^>]*aria-label="([^"]+)"[^>]*><span class="apptab-ico">/g)];
  assert.deepEqual(tabs.map(t => t[2]), ['linux', 'network', 'sql', 'automation', 'aisec'], `${f}: tabs in the wrong order`);
  assert.deepEqual(tabs.map(t => t[3]), ['Linux Sysadmin', 'Network Sysadmin', 'SQL Sysadmin', 'Automation Sysadmin', 'AI Security Sysadmin'], `${f}: accessible names`);
  assert.deepEqual(tabs.filter(t => t[1]).map(t => t[2]), [active], `${f}: exactly the ${active} tab is active`);
}
console.log('  ✓ each page marks its own tab active, with the same order and accessible names');
for (const track of ['network', 'sql', 'automation', 'aisec']) assert.match(blocks[0], new RegExp(`data-track="${track}"\\]\\{--tab:#[0-9a-f]{6};--tab-rgb:`), `${track} colour`);
console.log('  ✓ each track has its own colour');

// Appearance themes: the SQL page carries the Linux page's theme palettes and theme list, and both use one saved key.
{
  const themes = src => { const m = src.match(/\/\* themes:start[\s\S]*?\/\* themes:end \*\//); assert.ok(m, 'themes block missing'); return m[0]; };
  assert.equal(themes(read('sql-trainer/index.html')), themes(read('src/game.html')), 'sql-trainer/index.html themes block differs from src/game.html');
  assert.equal(themes(read('automation-trainer/index.html')), themes(read('src/game.html')), 'automation-trainer/index.html themes block differs from src/game.html');
  assert.equal(themes(read('ai-security-trainer/index.html')), themes(read('src/game.html')), 'ai-security-trainer/index.html themes block differs from src/game.html');
  const ids = src => { const m = src.match(/const THEMES = \[([\s\S]*?)\];/); assert.ok(m, 'THEMES list missing'); return [...m[1].matchAll(/id: '([^']*)', name: '([^']*)'/g)].map(x => x[1] + '=' + x[2]); };
  assert.deepEqual(ids(read('sql-trainer/app.js')), ids(read('src/app.js')), 'the SQL theme list differs from the Linux one');
  assert.deepEqual(ids(read('automation-trainer/app.js')), ids(read('src/app.js')), 'the Automation theme list differs from the Linux one');
  assert.deepEqual(ids(read('ai-security-trainer/app.js')), ids(read('src/app.js')), 'the AI Security theme list differs from the Linux one');
  // Each workspace keeps its own saved theme: Linux 'lsa-theme', SQL 'lsa-theme-sql',
  // Automation 'lsa-theme-automation', Network inside its own progress record.
  const linux = read('src/app.js'), sqlApp = read('sql-trainer/app.js'), sqlHtml = read('sql-trainer/index.html');
  const autoApp = read('automation-trainer/app.js'), autoHtml = read('automation-trainer/index.html');
  assert.ok(/localStorage\.getItem\('lsa-theme'\)/.test(linux) && /localStorage\.setItem\('lsa-theme'/.test(linux), 'Linux saves its theme under lsa-theme');
  assert.ok(/THEME_KEY = 'lsa-theme-sql'/.test(sqlApp) && /var k='lsa-theme-sql'/.test(sqlHtml), 'SQL saves its own theme, applied before first paint');
  assert.ok(/THEME_KEY = 'lsa-theme-automation'/.test(autoApp) && /var k='lsa-theme-automation'/.test(autoHtml), 'Automation saves its own theme, applied before first paint');
  const aiApp = read('ai-security-trainer/app.js'), aiHtml = read('ai-security-trainer/index.html');
  assert.ok(/THEME_KEY = 'lsa-theme-aisec'/.test(aiApp) && /var k='lsa-theme-aisec'/.test(aiHtml), 'AI Security saves its own theme, applied before first paint');
  assert.ok(!/THEME_KEY = 'lsa-theme';/.test(sqlApp + autoApp + aiApp), 'SQL, Automation and AI Security do not write the Linux key');
  assert.ok(/PROG\.theme = t/.test(read('network-trainer/ui.js')) && !/lsa-theme/.test(read('network-trainer/ui.js')), 'Network keeps its theme in its own progress');
  assert.ok(!/shared with the/.test(sqlApp + autoApp + sqlHtml + autoHtml + aiApp + aiHtml), 'no settings text still says the theme is shared');
  console.log('  ✓ the SQL, Automation and AI Security pages offer the Linux themes, and every workspace saves its own choice');
}
console.log('App tab tests passed.');
