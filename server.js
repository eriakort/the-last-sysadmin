const express = require('express');
const { publicFileFor } = require('./public-files');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;

const notFound = res => res.status(404).type('text/plain').send('Not found');

// Only the app's own files (public-files.js) are served; everything else in
// the working copy (source, tests, tools, local files) answers 404. This
// gate rewrites an allowed request to its file and lets express.static serve it.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
  if (req.path === '/network-trainer') return res.redirect(301, '/network-trainer/');
  const file = publicFileFor(req.path);
  if (!file) return notFound(res);
  req.url = '/' + file;
  next();
});
app.use(express.static(ROOT, { dotfiles: 'deny', index: false, redirect: false, fallthrough: true }));
app.use((req, res) => notFound(res));

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`The Last Sysadmin listening on http://${HOST}:${PORT}`);
  });
}

module.exports = app;
