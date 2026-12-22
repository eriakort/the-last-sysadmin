// The files the app loads at runtime. server.js serves these and nothing
// else, so a local or LAN server never exposes source, tests, tools or
// untracked files in the working copy. test-public-files.js checks that
// every asset the two app pages and the service worker reference is here.
'use strict';

const fs = require('fs');
const path = require('path');

function vendoredPglite() {
  const base = path.join(__dirname, 'sql-trainer', 'vendor', 'pglite');
  const out = [];
  const walk = (dir, rel) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else out.push('sql-trainer/vendor/pglite/' + r);
    }
  };
  walk(base, '');
  return out.sort();
}

// The Pyodide runtime, copied from node_modules on install by tools/vendor-pyodide.js.
const VENDORED_PYODIDE = require('./tools/vendor-pyodide').FILES.map(f => 'automation-trainer/vendor/pyodide/' + f);

// The topic guide: its script, the generated mission index and one notes file per workspace.
const TOPIC_GUIDE = ['topic-guide/topic-guide.js', 'topic-guide/mission-index.js', 'topic-guide/topics-linux.js', 'topic-guide/topics-network.js', 'topic-guide/topics-sql.js', 'topic-guide/topics-automation.js', 'topic-guide/topics-aisec.js'];

// AI Security Sysadmin. Python runs on the Pyodide runtime vendored for Automation Sysadmin.
const AISEC = ['ai-security-trainer/index.html', 'ai-security-trainer/app.js', 'ai-security-trainer/aisec-worker.js', 'ai-security-trainer/py-harness.mjs',
  'ai-security-trainer/sentinel-lab.js', 'ai-security-trainer/spl-lite.js', 'ai-security-trainer/aisec-missions.js', 'ai-security-trainer/aisec-quiz.js'];

const PUBLIC_FILES = [
  // The Last Sysadmin (Linux trainer)
  'index.html',
  'service-worker.js',
  'manifest.webmanifest',
  'questions.json',
  'project-catalog.json',
  'src/project-items.js',
  'src/record-attempt.js',
  'linux-quiz-bank.js',
  'linux-quiz.js',
  'daily-practice.js',
  'track-sync.js',
  'auth-gate.js',
  'billing.js',
  'private-question-bank-client.js',
  'access-codes.js',
  'src/feedback.js',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-512-maskable.png',
  // Network Trainer
  'network-trainer/index.html',
  'network-trainer/workstation.css',
  'network-trainer/ai-assist.js',
  'network-trainer/ccna-chapters.js',
  'network-trainer/ccna-interface.js',
  'network-trainer/ccna-sec-chapters.js',
  'network-trainer/ccnp-chapters.js',
  'network-trainer/ccnp-interface.js',
  'network-trainer/terminal-console.js',
  'network-trainer/track-progress.js',
  'network-trainer/track-quiz-bank-core.js',
  'network-trainer/track-quiz-bank-ccnp.js',
  'network-trainer/track-quiz-bank-expansion.js',
  'network-trainer/track-quiz-bank-ccna-v2.js',
  'network-trainer/track-quiz-bank-ip-services-v6.js',
  'network-trainer/track-quiz-bank-ccna-cyber.js',
  'network-trainer/track-quiz-bank-network-ext.js',
  'network-trainer/ccna-objective-coverage.js',
  'network-trainer/track-quiz.js',
  'network-trainer/workstation-shell.js',
  // SQL Sysadmin
  'sql-trainer/index.html',
  'sql-trainer/app.js',
  'sql-trainer/pg-worker.js',
  'sql-trainer/sql-missions.js',
  'sql-trainer/sql-checks.js',
  'sql-trainer/sql-psql.js',
  'sql-trainer/sql-coach.js',
  'sql-trainer/sql-recall.js',
  'sql-trainer/mssql-sim.js',
  // The PostgreSQL (PGlite) runtime, copied from node_modules on install by
  // tools/vendor-pglite.js. Its file names change with each PGlite release.
  ...vendoredPglite(),
  // Automation Sysadmin
  'automation-trainer/index.html',
  'automation-trainer/app.js',
  'automation-trainer/py-worker.js',
  'automation-trainer/lab-core.mjs',
  'automation-trainer/auto-missions.js',
  'automation-trainer/auto-quiz.js',
  'automation-trainer/auto-coach.js',
  'automation-trainer/auto-recall.js',
  'automation-trainer/git-sim.js',
  'automation-trainer/auto-shell.js',
  ...require('./automation-trainer/lab-files').PUBLIC,
  ...VENDORED_PYODIDE,
  // AI Security Sysadmin
  ...AISEC,
  // Topic guide (shared by all five workspaces; the notes load when the guide opens)
  ...TOPIC_GUIDE,
];

const SET = new Set(PUBLIC_FILES);

// Map a URL path to a public file (relative to the repository root), or null.
function publicFileFor(urlPath) {
  let p;
  try { p = decodeURIComponent(String(urlPath || '/').split('?')[0]); } catch (_) { return null; }
  if (p.includes('\0')) return null;
  p = p.replace(/^\/+/, '');
  if (p === '' ) p = 'index.html';
  else if (p.endsWith('/')) p += 'index.html';
  if (SET.has(p)) return p;
  if (SET.has(p + '.html')) return p + '.html';
  return null;
}

module.exports = { PUBLIC_FILES, publicFileFor, vendoredPglite, TOPIC_GUIDE, AISEC };
