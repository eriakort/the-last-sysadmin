// Serves the repository over http://127.0.0.1 for browser tests.
//
// Why: tests that reload a page and expect saved localStorage state back were intermittently
// failing when the page was opened from file://. A trace showed the app calling setItem and
// nothing calling removeItem or clear, yet the reloaded page found the key missing. The same
// tests served over http:// passed every repeated run. The Chromium reason is not known.
//
// Usage: replace  'file://' + path.join(process.cwd(), 'index.html?view=x')
//        with     await testPageUrl('index.html?view=x')
// The path is resolved against process.cwd() exactly as before, so the page is the same file.
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
};

let started = null;

function startServer() {
  if (started) return started;
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch (_) { res.writeHead(400).end('Bad request'); return; }
    const file = path.resolve(ROOT, '.' + pathname);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
  });
  started = new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      // Do not keep the test process alive once the test finishes.
      server.unref();
      resolve(server.address().port);
    });
  });
  return started;
}

// relativePath is resolved against process.cwd(), like the file:// URLs it replaces.
// It may carry a ?query or #hash, e.g. 'index.html?view=workbench'.
async function testPageUrl(relativePath) {
  const port = await startServer();
  const match = String(relativePath).match(/^([^?#]*)(.*)$/);
  const absolute = path.resolve(process.cwd(), match[1]);
  const rel = path.relative(ROOT, absolute);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('testPageUrl: ' + absolute + ' is outside the repository');
  return 'http://127.0.0.1:' + port + '/' + rel.split(path.sep).map(encodeURIComponent).join('/') + match[2];
}

module.exports = { testPageUrl };
