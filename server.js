const express = require('express');
const path = require('path');
const { publicFileFor } = require('./public-files');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;

// Serve only the app's own files (public-files.js); everything else in the
// working copy (source, tests, tools, local files) answers 404.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const pathname = req.path;
  if (pathname === '/network-trainer') return res.redirect(301, '/network-trainer/');
  const file = publicFileFor(pathname);
  if (!file) return next();
  res.sendFile(path.join(ROOT, file), { dotfiles: 'deny' }, err => { if (err) next(); });
});

app.use((req, res) => res.status(404).type('text/plain').send('Not found'));

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`The Last Sysadmin listening on http://${HOST}:${PORT}`);
  });
}

module.exports = app;
