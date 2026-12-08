// The files the app loads at runtime. server.js serves these and nothing
// else, so a local or LAN server never exposes source, tests, tools or
// untracked files in the working copy. test-public-files.js checks that
// every asset the two app pages and the service worker reference is here.
'use strict';

const PUBLIC_FILES = [
  // The Last Sysadmin (Linux trainer)
  'index.html',
  'service-worker.js',
  'manifest.webmanifest',
  'questions.json',
  'daily-practice.js',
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
  'network-trainer/ccna-objective-coverage.js',
  'network-trainer/track-quiz.js',
  'network-trainer/workstation-shell.js',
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

module.exports = { PUBLIC_FILES, publicFileFor };
