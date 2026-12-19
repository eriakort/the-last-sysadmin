const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { PUBLIC_FILES, publicFileFor } = require('./public-files');
const { createBillingRouter } = require('./billing-server');

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;

// Only the app's own files (public-files.js) are served. They are read into
// memory here, outside any request, and reloaded when they change on disk
// (so a rebuild shows up without a restart). Requests never touch the file
// system, and nothing else in the working copy can be reached.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm',
  '.py': 'text/x-python; charset=utf-8', '.zip': 'application/zip', '.whl': 'application/zip' };
const FILES = new Map();
function load(rel) {
  try {
    const body = fs.readFileSync(path.join(ROOT, rel));
    FILES.set(rel, { body, type: TYPES[path.extname(rel)] || 'application/octet-stream', etag: '"' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"' });
  } catch (e) {
    FILES.delete(rel);
  }
}
for (const rel of PUBLIC_FILES) {
  load(rel);
  try { fs.watch(path.join(ROOT, rel), { persistent: false }, () => setTimeout(() => load(rel), 50)); } catch (e) { /* watching is a convenience */ }
}

const notFound = res => res.status(404).type('text/plain').send('Not found');

app.use('/api/billing', createBillingRouter());

app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
  if (req.path === '/network-trainer') return res.redirect(301, '/network-trainer/');
  if (req.path === '/sql-trainer') return res.redirect(301, '/sql-trainer/');
  if (req.path === '/automation-trainer') return res.redirect(301, '/automation-trainer/');
  if (req.path === '/ai-security-trainer') return res.redirect(301, '/ai-security-trainer/');
  const file = publicFileFor(req.path), entry = file && FILES.get(file);
  if (!entry) return notFound(res);
  res.set({ 'Content-Type': entry.type, ETag: entry.etag, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  if (req.headers['if-none-match'] === entry.etag) return res.status(304).end();
  res.set('Content-Length', String(entry.body.length));
  return req.method === 'HEAD' ? res.status(200).end() : res.status(200).end(entry.body);
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`The Last Sysadmin listening on http://${HOST}:${PORT}`);
  });
}

module.exports = app;
