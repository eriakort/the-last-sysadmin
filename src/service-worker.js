/* The Last Sysadmin - offline service worker */
const CACHE_PREFIX = 'last-sysadmin-v';
const CACHE = CACHE_PREFIX + '__VERSION__';
// Keep both the directory navigation and concrete document in the atomic
// precache: GitHub Pages may serve either URL form for the Network workspace.
// The SQL Sysadmin page and its small scripts are precached; the ~16 MB PostgreSQL
// runtime is cached on first use by the cache-first handler below instead, so it
// never slows down or risks the atomic install. Automation Sysadmin works the same
// way: its page and scripts are precached, the ~13 MB Python runtime is cached on first use.
// The topic guide’s script and notes (about 0.5 MB) are precached so the guide works offline.
const ASSETS = ['.', 'index.html', 'network-trainer/', 'network-trainer/index.html', 'sql-trainer/', 'sql-trainer/index.html', 'sql-trainer/app.js', 'sql-trainer/pg-worker.js', 'sql-trainer/sql-missions.js', 'sql-trainer/sql-checks.js', 'sql-trainer/sql-psql.js', 'sql-trainer/sql-coach.js', 'sql-trainer/sql-recall.js', 'sql-trainer/mssql-sim.js', 'automation-trainer/', 'automation-trainer/index.html', 'automation-trainer/app.js', 'automation-trainer/py-worker.js', 'automation-trainer/lab-core.mjs', 'automation-trainer/auto-missions.js', 'automation-trainer/auto-quiz.js', 'automation-trainer/git-sim.js', 'automation-trainer/auto-shell.js', 'manifest.webmanifest', 'questions.json', 'project-catalog.json', 'src/project-items.js?v=__VERSION__', 'src/record-attempt.js?v=__VERSION__', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'src/feedback.js?v=__VERSION__', 'linux-quiz-bank.js?v=__VERSION__', 'linux-quiz.js?v=__VERSION__', 'daily-practice.js', 'track-sync.js', 'auth-gate.js', 'billing.js', 'private-question-bank-client.js', 'access-codes.js', 'topic-guide/topic-guide.js', 'topic-guide/mission-index.js', 'topic-guide/topics-linux.js', 'topic-guide/topics-network.js', 'topic-guide/topics-sql.js', 'topic-guide/topics-automation.js', 'topic-guide/topics-aisec.js', 'ai-security-trainer/', 'ai-security-trainer/index.html', 'ai-security-trainer/app.js', 'ai-security-trainer/aisec-worker.js', 'ai-security-trainer/py-harness.mjs', 'ai-security-trainer/sentinel-lab.js', 'ai-security-trainer/spl-lite.js', 'ai-security-trainer/aisec-missions.js', 'ai-security-trainer/aisec-quiz.js'];

self.addEventListener('install', (event) => {
  // addAll is intentionally atomic: a partial precache must not replace a
  // working offline release. A failed install leaves the previous worker active.
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === 'navigate';
  if (isNavigation) {
    // Prefer the latest shell while online; use the precached app shell offline.
    event.respondWith(
      fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {}));
        }
        return response;
      }).catch(() => caches.match(request).then((hit) => hit || caches.match('index.html')))
    );
    return;
  }

  // Static assets are cache-first. Do not return HTML for a missing script,
  // stylesheet, image, API request, or other non-navigation resource.
  event.respondWith(
    caches.match(request).then((hit) => hit || fetch(request).then((response) => {
      if (response && response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {}));
      }
      return response;
    }))
  );
});
