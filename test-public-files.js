// server.js serves only the app's own files (public-files.js). This test
// checks that every local asset the two app pages and the service worker
// reference is on that list, that every listed file exists, and that the
// server answers 404 for anything else (source, tests, tools, dotfiles,
// traversal attempts).
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { PUBLIC_FILES, publicFileFor } = require('./public-files');

let failed = 0;
const ok = m => console.log('  ✓ ' + m);
const fail = m => { failed++; console.error('  ✗ ' + m); };
const ROOT = __dirname;

for (const f of PUBLIC_FILES) if (!fs.existsSync(path.join(ROOT, f))) fail('listed but missing: ' + f);
ok('every listed public file exists (' + PUBLIC_FILES.length + ')');

// Local references in a page, resolved against the page's folder.
function references(page) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8'), base = path.posix.dirname(page), out = new Set();
  const local = u => u && !/^[a-z]+:|^\/\/|^#|^\$\{|^\?/i.test(u);
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) if (local(m[1])) out.add(m[1]);
  for (const m of html.matchAll(/fetch\(['"]([^'"]+)['"]/g)) if (local(m[1])) out.add(m[1]);
  return [...out].map(u => path.posix.normalize(path.posix.join(base, u.split('?')[0])) + (u.split('?')[0].endsWith('/') || u === '.' ? '/' : ''));
}
const missing = [];
for (const page of ['index.html', 'network-trainer/index.html']) {
  for (const ref of references(page)) if (!publicFileFor('/' + ref.replace(/^\.\/?/, ''))) missing.push(page + ' -> ' + ref);
}
const sw = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
const assets = JSON.parse((/const ASSETS = (\[[^\]]*\])/.exec(sw) || [])[1].replace(/'/g, '"'));
for (const a of assets) if (!publicFileFor('/' + (a === '.' ? '' : a))) missing.push('service-worker.js -> ' + a);
if (missing.length) fail('referenced but not served:\n      ' + missing.join('\n      '));
else ok('every script, stylesheet, fetch and precached asset of both pages is served');

// The server itself.
const app = require('./server');
const srv = http.createServer(app).listen(0, '127.0.0.1', async () => {
  const port = srv.address().port;
  const get = p => new Promise(res => http.get({ host: '127.0.0.1', port, path: p }, r => { r.resume(); r.on('end', () => res({ status: r.statusCode, location: r.headers.location })); }));
  const expect = async (p, status, why) => { const r = await get(p); if (r.status === status) ok(p + ' → ' + status + (why ? ' (' + why + ')' : '')); else fail(p + ' → ' + r.status + ', want ' + status); return r; };
  await expect('/', 200, 'the Linux trainer');
  await expect('/network-trainer/', 200, 'the Network Trainer');
  const red = await expect('/network-trainer', 301);
  if (red.location !== '/network-trainer/') fail('redirect target ' + red.location);
  await expect('/src/feedback.js?v=101', 200);
  await expect('/network-trainer/workstation.css?v=abc', 200);
  for (const p of ['/server.js', '/package.json', '/public-files.js', '/network-trainer/ui.js', '/network-trainer/net-model.js', '/tools/check-fresh.js',
    '/supabase-setup.sql', '/.git/config', '/.github/workflows/ci.yml', '/%2e%2e/server.js', '/network-trainer/%2e%2e/package.json', '/node_modules/express/package.json'])
    await expect(p, 404, 'not part of the app');
  srv.close();
  if (failed) { console.error('\n' + failed + ' problem(s)'); process.exit(1); }
  console.log('\nPublic files test passed.');
});
