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
for (const page of ['index.html', 'network-trainer/index.html', 'sql-trainer/index.html', 'automation-trainer/index.html', 'ai-security-trainer/index.html']) {
  for (const ref of references(page)) if (!publicFileFor('/' + ref.replace(/^\.\/?/, ''))) missing.push(page + ' -> ' + ref);
}
const sw = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
const assets = JSON.parse((/const ASSETS = (\[[^\]]*\])/.exec(sw) || [])[1].replace(/'/g, '"'));
for (const a of assets) if (!publicFileFor('/' + (a === '.' ? '' : a))) missing.push('service-worker.js -> ' + a);
if (missing.length) fail('referenced but not served:\n      ' + missing.join('\n      '));
else ok('every script, stylesheet, fetch and precached asset of every page is served');

// The server itself.
const app = require('./server');
const srv = http.createServer(app).listen(0, '127.0.0.1', async () => {
  const port = srv.address().port;
  const get = (p, opt = {}) => new Promise(res => { const rq = http.request({ host: '127.0.0.1', port, path: p, method: opt.method || 'GET', headers: opt.headers || {} }, r => { let n = 0; r.on('data', d => { n += d.length; }); r.on('end', () => res({ status: r.statusCode, location: r.headers.location, type: r.headers['content-type'], etag: r.headers.etag, bytes: n })); }); rq.end(); });
  const expect = async (p, status, why) => { const r = await get(p); if (r.status === status) ok(p + ' → ' + status + (why ? ' (' + why + ')' : '')); else fail(p + ' → ' + r.status + ', want ' + status); return r; };
  await expect('/', 200, 'the Linux trainer');
  await expect('/network-trainer/', 200, 'the Network Trainer');
  const red = await expect('/network-trainer', 301);
  if (red.location !== '/network-trainer/') fail('redirect target ' + red.location);
  await expect('/sql-trainer/', 200, 'the SQL Sysadmin workspace');
  const sqlRed = await expect('/sql-trainer', 301);
  if (sqlRed.location !== '/sql-trainer/') fail('redirect target ' + sqlRed.location);
  const wasm = await get('/sql-trainer/vendor/pglite/pglite.wasm');
  if (wasm.status === 200 && String(wasm.type).startsWith('application/wasm')) ok('the PostgreSQL runtime is served as application/wasm');
  else fail('pglite.wasm → ' + wasm.status + ' ' + wasm.type);
  // The SQL page imports these modules from JavaScript, not from <script> tags.
  for (const m of ['/sql-trainer/pg-worker.js', '/sql-trainer/vendor/pglite/index.js', '/sql-trainer/vendor/pglite/worker/index.js', '/sql-trainer/vendor/pglite/pglite.data', '/sql-trainer/vendor/pglite/initdb.wasm'])
    await expect(m, 200, 'SQL Sysadmin runtime');
  await expect('/automation-trainer/', 200, 'the Automation Sysadmin workspace');
  const autoRed = await expect('/automation-trainer', 301);
  if (autoRed.location !== '/automation-trainer/') fail('redirect target ' + autoRed.location);
  // The Automation worker imports these modules and fetches the Python files from JavaScript.
  const { PUBLIC: labFiles } = require('./automation-trainer/lab-files');
  for (const m of ['/automation-trainer/py-worker.js', '/automation-trainer/lab-core.mjs', ...require('./tools/vendor-pyodide').FILES.map(f => '/automation-trainer/vendor/pyodide/' + f), ...labFiles.map(f => '/' + f)]) {
    const r = await get(m);
    if (r.status !== 200) fail(m + ' → ' + r.status);
    else if (/\.m?js$/.test(m) && !String(r.type).startsWith('text/javascript')) fail(m + ' content-type ' + r.type + ': module scripts need a JavaScript MIME type');
  }
  ok('the Automation runtime (Pyodide, Python libraries and lab package) is served, modules as JavaScript');
  await expect('/ai-security-trainer/', 200, 'the AI Security Sysadmin workspace');
  const aiRed = await expect('/ai-security-trainer', 301);
  if (aiRed.location !== '/ai-security-trainer/') fail('redirect target ' + aiRed.location);
  for (const m of ['/ai-security-trainer/aisec-worker.js', '/ai-security-trainer/py-harness.mjs']) {
    const r = await expect(m, 200);
    if (!/javascript/.test(r.type || '')) fail(m + ' must be served as JavaScript for module workers, got ' + r.type);
  }
  ok('the AI Security worker modules are served as JavaScript');
  await expect('/src/feedback.js?v=101', 200);
  await expect('/network-trainer/workstation.css?v=abc', 200);
  const types = { '/': 'text/html', '/network-trainer/workstation.css': 'text/css', '/service-worker.js': 'text/javascript', '/questions.json': 'application/json', '/icon-192.png': 'image/png', '/icon.svg': 'image/svg+xml', '/manifest.webmanifest': 'application/manifest+json' };
  for (const [p, t] of Object.entries(types)) { const r = await get(p); if (!String(r.type).startsWith(t)) fail(p + ' content-type ' + r.type + ', want ' + t); }
  ok('content types match the files');
  const first = await get('/'), again = await get('/', { headers: { 'If-None-Match': first.etag } }), head = await get('/', { method: 'HEAD' });
  if (first.etag && again.status === 304) ok('an unchanged file answers 304 to its ETag'); else fail('ETag revalidation: ' + again.status);
  if (head.status === 200 && head.bytes === 0) ok('HEAD answers without a body'); else fail('HEAD: ' + head.status + ' ' + head.bytes + ' bytes');
  const post = await get('/', { method: 'POST' });
  if (post.status === 404) ok('other methods get 404'); else fail('POST / → ' + post.status);
  for (const p of ['/server.js', '/package.json', '/public-files.js', '/network-trainer/ui.js', '/network-trainer/net-model.js', '/tools/check-fresh.js',
    '/supabase-setup.sql', '/sql-trainer/sql-missions.test.js', '/tools/vendor-pglite.js', '/automation-trainer/auto-solutions.js', '/automation-trainer/auto-missions.test.mjs', '/automation-trainer/pylib/README.md', '/ai-security-trainer/aisec.test.mjs', '/.git/config', '/.github/workflows/ci.yml', '/%2e%2e/server.js', '/network-trainer/%2e%2e/package.json', '/node_modules/express/package.json'])
    await expect(p, 404, 'not part of the app');
  srv.close();
  if (failed) { console.error('\n' + failed + ' problem(s)'); process.exit(1); }
  console.log('\nPublic files test passed.');
});
