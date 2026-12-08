// Runs PostgreSQL (PGlite) in a dedicated worker so long queries never
// freeze the page. The page talks to it through PGliteWorker.
import { PGlite } from './vendor/pglite/index.js';
import { worker } from './vendor/pglite/worker/index.js';

worker({
  async init() {
    // In-memory database: each mission starts from its own seed, and nothing
    // the learner does persists beyond the page session.
    return await PGlite.create();
  }
});
