# The Last Sysadmin

The Last Sysadmin is a browser-based learning platform for practising Linux system administration and network operations through interactive simulations, guided missions, incident tickets, and classroom workflows.

It combines three connected learning environments:

- **Linux Sysadmin** — a simulated Linux terminal, filesystem and command-learning experience with guided missions, progress tracking, accounts, and classroom features.
- **SQL Sysadmin** *(prototype)* — database administration missions on a real PostgreSQL engine running in the browser, and on a simulated SQL Server instance.
- **Network Sysadmin** — a network operations workstation and network simulator with incident management, a topology builder, device consoles, configuration and evidence workflows, knowledge references, and a separate networking learning path.

The project is designed for education and safe practice. The simulated environments do not connect to physical network equipment, launch virtual machines or containers, or provide real operating-system or vendor-device emulation.

## Start here

### Requirements

- Node.js and npm
- A modern browser
- Playwright and its browser dependencies for the browser test suites

### Install and build

```bash
npm ci
npm run build
npm run build:net
```

The application is published as static browser content. For local development, serve the repository root with a static HTTP server, for example:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/`. The Network Sysadmin environment is available under `/network-trainer/`.

### Run checks

The root test commands are grouped by cost and prerequisites:

```bash
npm run check          # Linux build, core unit tests, verification, generated-file freshness
npm run test:all       # all non-database suites, including browser and Network Trainer UI tests
npm run test:net       # complete Network Trainer engine/CLI/switching/mission/scenario/classroom unit suite
npm run test:sync-db   # Supabase schema and RLS tests (requires local PostgreSQL)
```

The complete local suite requires the Playwright package and Chromium, Firefox and WebKit browser binaries. Install them with:

```bash
npx playwright install --with-deps chromium firefox webkit
```

`npm run test:all` runs the root checks, cross-browser smoke tests, Linux classroom UI, authored-mission playback, guided-learning flow, and the complete Network Trainer unit and browser UI suites. It intentionally excludes `test:sync-db`, because that suite requires a locally running PostgreSQL service; run it separately when that prerequisite is available.

CI additionally checks that generated Network Trainer HTML is unchanged after its build and runs the PostgreSQL/RLS suite. The CI workflow remains the authoritative full merge gate.

## Platform areas

### Linux Sysadmin

The Linux learning environment provides a simulated command-line workspace, guided learning and practice flows, mission progression, saved local progress, and optional account-backed synchronization. It also includes classroom functionality for teachers and students, assignments, authored learning content, and related progress/attempt records.

The terminal and filesystem are educational simulations. Commands operate on the simulated environment rather than the host operating system.

### Network Sysadmin

The Network Sysadmin workspace is organised around the work of a junior network analyst or engineer:

- **Operations Overview** — lab health and recent activity.
- **Incidents** — ticket queues, ownership, investigation timelines and report export.
- **Workbench** — simulated device consoles, topology inspection, command output and evidence capture.
- **Infrastructure** — inventory and interface inspection for the active simulated environment.
- **Knowledge** — searchable command references and troubleshooting material.
- **Journal** — local investigation notes and captured evidence.
- **Changes** — configuration checkpoints, history and drift review.
- **Build** — create and edit network topologies, devices, links, zones and diagram annotations.
- **Classroom** — cloud-backed classroom and scenario workflows where configured.

The network simulator models selected networking concepts for learning, including switching, VLANs, routing, ACL/firewall behavior, DHCP, DNS, NAT and selected switching protocols. Command support is deliberately scoped; it should not be interpreted as a complete Cisco, Linux, or other vendor operating system.

Topology drafts, journal evidence and configuration checkpoints described as browser-local are stored in the current browser profile. Export important work when it needs to be moved to another browser or device.

### SQL Sysadmin (prototype)

The SQL Sysadmin workspace (`/sql-trainer/`) teaches database administration through ticket-based missions, starting from zero knowledge. You choose an engine:

- **PostgreSQL** runs for real in the browser through [PGlite](https://github.com/electric-sql/pglite), PostgreSQL compiled to WebAssembly, inside a Web Worker. It is an in-memory, single-connection server: SQL, roles, privileges, constraints, indexes and `EXPLAIN` behave as in PostgreSQL. Missions cover querying, constraints, transactions, roles and privileges, row-level security and indexing. Because it is one in-memory connection, server-level features (configuration files, `pg_ctl`, replication, `pg_dump`), dead-tuple statistics for VACUUM, and lock or concurrency scenarios are not available, and only a documented subset of psql meta-commands (`\?`) is supported. Anything else is refused clearly.
- **SQL Server (simulated)** models one instance, SQLPROD01, in `sql-trainer/mssql-sim.js`: databases and recovery models, database owners, logins, database users (including contained users), fixed server and database roles, and backup/restore history with log-chain and LSN rules, including tail-log backups, differential bases, copy-only and checksummed backups, RESTORE VERIFYONLY and point-in-time restore with STOPAT. It accepts a documented T-SQL subset (type `HELP`), including simple single-view queries on catalog views such as `sys.databases` and `msdb.dbo.backupset`. Modelled failures return SQL Server's error numbers and texts (for example 4208, 4214, 4305, 33233 and 15118); State values and timings are simplified. Statements outside the subset, such as DML or joins, are refused clearly. It is not a real SQL Server.

Missions come in two parts, as in the Linux track: **Basics**, grouped by level, and the **Halcyon Freight story campaign**, grouped by chapter. The campaign follows the company from the Linux track. Inside a chapter each ticket continues from the previous one, and every campaign ticket has a "Learn more" block. Each mission has a ticket, a story, a diagnose question, three hints, a starting dataset and outcome-based checks (`sql-trainer/sql-checks.js`), so any valid solution passes. `sql-trainer/sql-missions.test.js` proves every mission fails on its seed and passes with its reference solution against real PostgreSQL.

The PGlite runtime (about 16 MB uncompressed, roughly 5.4 MB gzipped) is not committed. `npm install`/`npm ci` copies it from `node_modules` into `sql-trainer/vendor/pglite` (`tools/vendor-pglite.js`), and the Pages workflow does the same before publishing. The service worker caches it on first use rather than in the install-time precache.

## Architecture and source map

See the [modularization roadmap](docs/architecture/modularization-roadmap.md) for the phased target architecture, reuse strategy, dependency rules, implementation sequence and acceptance criteria.

| Path | Responsibility |
|---|---|
| `src/game.html` | Main Linux page markup and CSS; the application script is inserted by the build. |
| `src/app.js` | Linux Sysadmin application runtime entry script (bundled inline into the generated page). |
| `build.js` | Builds the deployable root `index.html` from application source and assets. |
| `src/helpers.js` | Extracted pure helpers used by the Linux application. |
| `src/service-worker.js` | Offline caching and service-worker lifecycle. |
| `network-trainer/net-model.js` | Network model and packet-forwarding simulation. |
| `network-trainer/net-checks.js` | Declarative mission checks. |
| `network-trainer/net-cli.js` | Simulated device command-line interface. |
| `network-trainer/net-mission.js`, `net-chapters.js` | Mission runtime and mission data. |
| `network-trainer/net-builder.js` | Topology-building model and editing operations. |
| `network-trainer/ui.js` | Network Sysadmin browser UI. |
| `network-trainer/build-ui.js` | Generates the standalone `network-trainer/index.html` from tested sources. |
| `sql-trainer/index.html`, `app.js` | SQL Sysadmin page and browser runtime (static source, not generated). |
| `sql-trainer/sql-missions.js`, `sql-checks.js`, `sql-psql.js` | SQL missions, outcome checks and the supported psql meta-commands. |
| `sql-trainer/mssql-sim.js` | Simulated SQL Server instance, T-SQL subset and SQL Server mission checks. |
| `tools/vendor-pglite.js` | Copies the PGlite runtime into `sql-trainer/vendor/` on install. |
| `supabase/` | SQL migrations and local PostgreSQL/RLS tests. |
| `.github/workflows/` | CI verification and GitHub Pages deployment workflows. |

The standalone Network Trainer page is generated from the JavaScript modules and UI source. Do not edit the generated `network-trainer/index.html` directly; run `npm run build:net` after changing its source files. The root `index.html` is likewise a build output; update its source and run `npm run build`.

## Supabase setup and deployment

Supabase is optional for browser-local practice, but is required for account-backed cloud progress and classroom workflows.

The SQL migration order and deployment requirements are documented in [supabase/README.md](supabase/README.md). Apply the base setup and migrations in the documented order. In particular, **M11 is required** for the transactional progress-sync implementation: it introduces the authenticated `merge_progress(jsonb)` RPC and revokes direct progress-table writes.

Deploy the matching frontend and database migration together. Older frontend builds that write directly to the progress table are incompatible after M11 is applied. The browser retains local progress during a cloud-sync outage, but this is not a substitute for applying and verifying the migration.

Supabase project URL and anon key are configured by the application at runtime through its account/settings workflow. Never commit service-role keys or other privileged credentials. OAuth providers, redirect URLs and production authentication settings must be configured in the Supabase dashboard.

The repository's database tests run against a local PostgreSQL compatibility shim. Passing CI proves the migration and RLS tests against that local test environment; it does **not** prove that a particular production Supabase project has been migrated or configured correctly.

## Testing and contribution workflow

- Keep changes incremental and focused.
- Add or update tests for behavior changes.
- Run the relevant local checks before opening a pull request.
- Keep generated HTML synchronized with its source.
- Do not claim simulated functionality is connected to real infrastructure.
- Merge only after all required CI checks pass.

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidance and [CHANGELOG.md](CHANGELOG.md) for recorded changes.

## Project scope and safety

This is a learning simulator and static web application. It does not:

- launch hypervisors, virtual machines or containers;
- bridge simulated networks to physical networks;
- connect to or configure real routers, switches, firewalls or servers;
- provide complete vendor operating-system emulation;
- replace a production SIEM, ticketing platform, configuration-management system or network monitoring service.

Use the simulator to learn concepts and practise workflows safely. Verify commands and operational procedures against the documentation for the real systems you administer.
