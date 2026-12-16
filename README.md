# The Last Sysadmin

The Last Sysadmin is a browser-based learning platform for practising Linux system administration and network operations through interactive simulations, guided missions, incident tickets, and classroom workflows.

It combines five connected learning environments:

- **Linux Sysadmin** — a simulated Linux terminal, filesystem and command-learning experience with guided missions, progress tracking, accounts, and classroom features.
- **SQL Sysadmin** *(prototype)* — database administration missions on a real PostgreSQL engine running in the browser, and on a simulated SQL Server instance.
- **Automation Sysadmin** *(new)* — network automation for the CCNA Automation (200-901) exam: real Python in the browser against mock Cisco APIs, a Git simulator, and missions across all six exam domains.
- **AI Security Sysadmin** *(new)* — AI agent security for SIEM engineers, after the Project Sentinel-AI capstone: MCP audit telemetry, attack forensics, detection rules in a documented subset of Splunk's SPL, and a SOC triage pipeline whose actions are decided by Python, all on a lab generated from each learner's own seed.
- **Network Sysadmin** — a network operations workstation and network simulator with incident management, a topology builder, device consoles, configuration and evidence workflows, knowledge references, and a separate networking learning path.

Every workspace also has a searchable **topic guide**: notes that explain each subject the missions deal with (what it does, how it works, how to do it and why), each with links to the official documentation. Open it from the help menu, or with **Read about this** on any mission.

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
npm run test:auto      # Automation Sysadmin: Git simulator (compared with real git), shell, quiz bank and all missions
npm run test:auto:ui   # Automation Sysadmin in a browser (Python start-up, missions, stop, persistence, phone layout)
npm run test:aisec     # AI Security Sysadmin: seeded lab, SPL subset, every mission's reference solution (Python through Pyodide), exam bank checks
npm run test:aisec:ui  # AI Security Sysadmin in a browser (search, every mission kind, Python, stop, persistence, theme, phone layout, cloud sync, Test knowledge)
npm run test:guide     # Topic guide: note structure, every mission covered, question search, fresh mission index
npm run test:guide:ui  # Topic guide in a browser on all four pages
npm run test:a11y      # axe-core WCAG 2.1 AA on all five pages + keyboard traversal & 200%-zoom checks on four
npm run test:sync-db   # Supabase schema and RLS tests (local PostgreSQL if running, else PGlite)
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

### Automation Sysadmin (new)

The Automation Sysadmin workspace (`/automation-trainer/`) prepares for **CCNA Automation (200-901 CCNAAUTO v1.1)**, formerly Cisco DevNet Associate. A Halcyon Freight story campaign of 57 missions in six chapters follows the six exam domains, and an exam practice quiz (150 questions, weighted like the exam) covers the topics the exam only asks you to describe.

- **Real Python.** [Pyodide](https://pyodide.org) 314.0.8 (CPython 3.14 compiled to WebAssembly) runs in a Web Worker with the unmodified `requests`, `urllib3`, `idna`, `certifi`, `charset-normalizer`, `PyYAML`, `MarkupSafe` and `Jinja2` packages and the standard library (including `sqlite3`, `html`, `ipaddress`, `xml.etree` and `unittest`). Learners write and run real scripts, Jinja2 templates and real `unittest` suites. An endless loop is stopped by restarting the worker; the page keeps the files.
- **Mock Cisco APIs.** `requests` is real; only urllib3's emscripten transport function is replaced, so calls to the lab hostnames are answered inside the page by mocks in `automation-trainer/py/halcyon_lab/`: the Meraki Dashboard API v1 (Bearer auth, Link-header paging, 429 with Retry-After), Catalyst Center (Basic auth to a token, then X-Auth-Token), IOS XE RESTCONF (RFC 8040 status codes and errors, JSON and XML), Webex (rooms, messages, memberships, webhooks) and a fictional Halcyon inventory API (202 jobs, 4xx errors, GraphQL, JSON-RPC 2.0 single/batch dispatch, and OAuth 2.0 `client_credentials` token expiry). URLs, status codes, headers and JSON shapes follow each platform's public documentation; error wording is the trainer's own. Nothing leaves the browser. `time.sleep()` advances a simulated clock.
- **Git.** `automation-trainer/git-sim.js` is a Git simulator with real Git object ids and Git 2.43's messages for init, clone, status, add, rm, commit, log, diff, show, restore, reset, branch, switch, checkout, merge (with conflicts), remote, fetch, pull and push against simulated remotes. `git-sim.test.js` runs the same scenarios through real `git` and requires identical output, exit status, commit ids and working trees.
- **Shell.** A small Bash-like terminal (`auto-shell.js`) with `python`, `curl`, `git`, file commands (`cat`, `grep`, `head`, `tail`, `wc`, `sort`, `uniq`), pipes (`|`), `&&`/`||`/`;` and `>` redirection. Ansible, Terraform, Docker, SSH and NETCONF sessions cannot run in a browser: those commands are refused with the reason, and the missions teach them by reading and predicting real files, as the exam does.
- **Workbench, Coach, Sandbox & Spaced Recall.** Captured lab HTTP calls appear in the **API traffic** inspector with **Stage curl**, while **Practice sandbox** provides ungraded API/Git/RESTCONF presets. **Automation Coach** (`auto-coach.js`) diagnoses HTTP, CLI, and failed check errors and supplies a searchable **Lab reference** pattern cheatsheet with **Try in sandbox** launch. **Spaced recall** (`auto-recall.js`) schedules solved Concept checks (`1 -> 3 -> 7 -> 14 -> 30` days), Progress links weak quiz sub-topics directly to the Topic guide and hands-on missions, and an optional **Learning mode** requires Concept checks before checking a mission.
- **Missions** (`auto-missions.js`) have a ticket, story, concept check, three hints, starting files, environment variables and, for reading missions, questions with shuffled options. Python checks (`py/halcyon_lab/mission_checks.py`) run the learner's script in a fresh world, inspect its output and every HTTP request, and re-run it on changed input so remembered answers fail. `auto-missions.test.mjs` proves every mission fails as delivered and passes with its reference solution (`auto-solutions.js`, not published) run through the real shell and Pyodide.

The Pyodide runtime (about 13 MB) is not committed: `npm install`/`npm ci` copies it from `node_modules` into `automation-trainer/vendor/pyodide` (`tools/vendor-pyodide.js`), and the Pages workflow does the same. The Python libraries are committed in `automation-trainer/pylib/` with their sources, SHA-256 hashes and licences (see its README). For real equipment, the About dialog points to Cisco DevNet Sandbox and Cisco Modeling Labs Free.

### AI Security Sysadmin (new)

The AI Security Sysadmin workspace (`/ai-security-trainer/`) follows the **Project Sentinel-AI** capstone for SIEM engineers: instrument an AI agent and its MCP servers, investigate three attacks, write detection rules, and build a triage worker whose actions are decided by code rather than by the model. 20 missions in four sections:

- **Telemetry engineering:** the audit schema, following a trace, finding telemetry gaps, hashing tool definitions with SHA-256 (in Python), writing the MCP proxy's audit record with secrets redacted (in Python), and a token-passthrough checkpoint.
- **Attack forensics:** indirect prompt injection through a poisoned RAG document, a tool-definition "rug pull", STDIO command injection seen in Sysmon process events, and a confused-deputy read of an admin-only file.
- **Detection pack:** four correlation rules (tool chaining, definition drift, token audience or scope mismatch, MCP runtime spawning a shell) and a checkpoint that correlates them.
- **SOC triage pipeline:** escaping untrusted telemetry, validating the model's JSON verdict, deterministic action gates, a 50-alert replay with adversarial injections, and a calibration checkpoint (override rate, citation accuracy).

How it works:

- **A lab per learner.** `ai-security-trainer/sentinel-lab.js` generates the whole lab from a seed (the learner's lab ID): users, trace IDs, domains, hashes, counts and the alert replay. Checkpoint answers are computed from the seed, so values copied from another learner do not fit. This is evidence of work, not proof: the generator is public.
- **SIEM search.** `spl-lite.js` runs a documented subset of SPL (`search`, `where`, `eval`, `stats`, `table`, `fields`, `sort`, `head`, `tail`, `dedup`, `rename`, `lookup`, `inputlookup`, `reverse`) with Splunk's documented semantics where they differ from intuition: OR before AND in `search` but AND before OR in `where`, `NOT field=x` versus `field!=x`, case-insensitive values in `search` and case-sensitive comparisons in `where`. Other commands are refused with a reason. Bare search terms match anywhere in the raw event, which is simpler than Splunk's indexed terms.
- **Rules are tested on an unseen lab.** Detection missions run the learner's search on their lab and on a second, hidden lab, so a rule that lists specific IDs fails.
- **Python.** Python missions run in a Web Worker on the Pyodide runtime that Automation Sysadmin vendors, with the standard library only. Pydantic is not available, so the validation mission writes the same checks by hand. Hidden tests compare the learner's code with reference logic in `sentinel-lab.js`.
- **The model is scripted.** Triage verdicts are pre-written, including deliberate prompt-injection successes, so the action gates can be tested reliably. No language model runs.
- **Not in the browser:** Docker, Ollama, ChromaDB, a log router, Splunk or Wazuh. The About dialog says what to use to build the real lab, including that Splunk's free licence has no alerting.
- **Progress** is saved in this browser and syncs to your account through the same **Backup & cloud sync** dialog as SQL and Automation (`track-sync.js`, `merge_track_progress`). The account keeps one lab ID: a browser that made its own lab switches to the account's lab when it syncs, and only **New lab** replaces it everywhere. Answers typed for one lab are never carried into another.

- **Test knowledge** (in **Progress & tools**) is exam practice for two certifications: **CompTIA SecAI+** (CY0-001; 260 questions across its 4 domains and 14 objectives, in proportion to the 17/40/24/19 % weights) and **ISACA AAISM** (165 questions across its 3 domains and 13 subtopics, weighted 31/31/38 %). Every question is tagged with its exam, domain and objective and has an explanation. Practice mode explains each answer; a timed mock is weighted like the exam and runs at its pace (SecAI+ 60 questions in 60 minutes; AAISM 90 in 150, the timing ISACA's training partners publish). Best score per domain, missed questions and recent sessions are saved and sync with the rest of AI Security progress. The questions are original practice items, not taken from either exam; the timed mock is multiple choice only, while SecAI+ also has performance-based questions.

`aisec.test.mjs` checks the generator, the SPL subset against the documented behaviours, and every mission: reference searches pass on several labs and unseen labs while catch-all and hard-coded searches fail, flag answers are accepted and wrong ones refused, and every Python reference solution passes its hidden test through Pyodide while the starter and a syntax error fail.

### Topic guide

The topic guide (`topic-guide/`) is shared by all five workspaces. Each topic answers the same questions in the same order: *What does it do? How does it work? How do I do it? Why do I need it? What should I watch out for?*, then lists the missions to practise it in, related topics and official documentation. There are 212 topics: 51 Linux, 56 Network, 42 SQL (PostgreSQL and SQL Server), 48 Automation and 15 AI Security.

- **Search by asking.** Question words are ignored, so "What does chmod 755 do?" searches for *chmod 755*. Results can be limited to the current workspace or cover all five.
- **Linked to every mission.** Topics declare which missions they cover (by mission id, a word in the id, a chapter or an SQL level), and `topic-guide.test.js` requires every campaign mission of every workspace (615 in total) to have at least one topic, and every rule to match a mission.
- **Loaded on demand.** Pages include only `topic-guide.js`; the notes for a workspace and the generated mission index (`mission-index.js`, written by `tools/build-topic-guide.js` during `npm run build`) load when the guide first opens. The service worker precaches them for offline use.
- **Sources.** Notes cite official documentation: RFCs, vendor documentation (Cisco, Microsoft Learn, PostgreSQL, Docker, HashiCorp, GitLab), man pages and project manuals. Every link was opened or found in search results when the note was written. See `topic-guide/README.md` to add or change a topic.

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
| `automation-trainer/index.html`, `app.js` | Automation Sysadmin page and browser runtime (static source, not generated). |
| `automation-trainer/py-worker.js`, `lab-core.mjs` | Web Worker and shared Pyodide runtime (also used by the Node tests). |
| `automation-trainer/py/halcyon_lab/` | Lab world, mock Cisco APIs and mission checks (Python, runs in Pyodide). |
| `automation-trainer/auto-missions.js`, `auto-quiz.js` | Automation missions and exam practice questions. |
| `automation-trainer/auto-coach.js`, `auto-recall.js` | Error/check diagnostics, pattern cheatsheet and spaced-recall scheduler. |
| `automation-trainer/git-sim.js`, `auto-shell.js` | Git simulator and lab shell. |
| `tools/vendor-pyodide.js` | Copies the Pyodide runtime into `automation-trainer/vendor/` on install. |
| `ai-security-trainer/index.html`, `app.js` | AI Security Sysadmin page and browser runtime (static source, not generated). |
| `ai-security-trainer/sentinel-lab.js` | Seeded lab generator: audit and Sysmon events, lookups, the alert replay and reference triage logic. |
| `ai-security-trainer/spl-lite.js` | The SPL subset used by the SIEM search. |
| `ai-security-trainer/aisec-missions.js` | Missions, their checks and the flag-answer checker. |
| `ai-security-trainer/aisec-quiz.js` | Exam practice bank for CompTIA SecAI+ and ISACA AAISM, with domains and objectives. |
| `ai-security-trainer/aisec-worker.js`, `py-harness.mjs` | Web Worker and shared Python runner (also used by the Node tests). |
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
- send Automation Sysadmin API calls anywhere: Meraki, Catalyst Center, Webex and router hostnames are answered by mocks in the page;
- attack anything or run a language model in AI Security Sysadmin: its attacks are records in a generated log, its hosts end in `.lab.local` or `.example`, and the triage verdicts are pre-written;
- bridge simulated networks to physical networks;
- connect to or configure real routers, switches, firewalls or servers;
- provide complete vendor operating-system emulation;
- replace a production SIEM, ticketing platform, configuration-management system or network monitoring service.

Use the simulator to learn concepts and practise workflows safely. Verify commands and operational procedures against the documentation for the real systems you administer.
