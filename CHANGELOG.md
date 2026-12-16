# Changelog

All notable changes to The Last Sysadmin. The game is a single `index.html`;
versions below track the content added over time.

## Unreleased — Fix: AI assistant sign-in check
- **`supabase/functions/ai-assist`:** four strings were double-escaped. The worst was the bearer-token regex (`/^Bearer\\s+/` instead of `/^Bearer\s+/`), which made every request fail as unauthorized once this version was deployed. The base-URL trim and two line breaks in the prompt and search results are also fixed.
- **Test:** `test-ai-assist-source.js` checks these from the source, since the Deno function does not run in CI.

## Unreleased — AI Security Sysadmin: Test knowledge (SecAI+ and AAISM)
- **Test knowledge** in AI Security Sysadmin (Progress & tools, and the Progress view): **425 exam-style questions** for **CompTIA SecAI+** (CY0-001, 260 questions) and **ISACA AAISM** (165 questions). Each question is tagged with its exam, domain and objective, following the published exam outlines (SecAI+: 4 domains, 14 objectives; AAISM: 3 domains, 13 subtopics), and explains why the answer is right and the tempting alternative wrong.
- **Practice** (an explanation after every answer) and a **timed mock** that is weighted like the exam and runs at its pace: SecAI+ 60 questions in 60 minutes, AAISM 90 in 150. Flag for review, a question navigator, per-domain results, objectives to review, and a round of missed questions.
- **No guessing shortcuts:** options are shuffled, the correct option is not systematically the longest, and words such as "always" and "never" do not mark the wrong ones. `aisec-quiz.test.js` enforces these, plus coverage of every objective and each domain's share of the bank.
- **Sync:** best score per domain, missed questions and sessions are part of AI Security progress, in backups and cloud sync. `track-sync.js` keeps and merges them (the best score per domain from either device). `merge_track_progress` (m15) merges them on the server too; until a project re-runs m15, the newer device's quiz data is kept as a whole.
- **Tests:** `ai-security-trainer/aisec-quiz.test.js`, `test-aisec-quiz-ui.js` (browser), new cases in `test-track-sync.js` and the m15 database test. Cache version bumped.

## Unreleased — Billing: works on GitHub Pages, and safer Stripe handling
- **Billing runs on Supabase Edge Functions.** The live site is static, so `/api/billing` never existed there. The new `billing-api` function serves plans, Checkout and the customer portal; the page uses it on every host except a local Node server, which keeps `/api/billing`. Plan status comes from `get_my_entitlements()`.
- **One shared billing core** (`supabase/functions/_shared/billing-core.mjs`) is used by both Edge Functions and the Express server, so the rules can't drift apart.
- **Fixes in Stripe event handling:**
  - Invoice events no longer change plans: they used to turn Team and annual subscribers into Pro Monthly.
  - Team seats come from the paid quantity (25 per unit), not from the request.
  - Unknown prices, and events from other products on the same Stripe account, are ignored instead of granting Pro.
  - The renewal date is read from the subscription item, where Stripe API versions since 2025-03-31 put it.
  - Statuses Stripe can send that the table didn't accept (`incomplete_expired`, `paused`) are mapped.
- **Database (`m16`):**
  - Events older than the stored state are ignored.
  - An event for a user who can't be found yet is not marked processed, and the webhook answers 409 so Stripe retries.
  - A late Checkout event no longer wipes the renewal date.
  - Invalid plans and statuses are rejected.
  - The test file's psql variables inside `DO` blocks, which broke CI, are fixed.
- **Checkout** refuses a second subscription for the same account (use Manage billing to change plans).
- **Docs:** Edge Function table and step-by-step Stripe sandbox setup in `supabase/README.md`; `m14` added to the apply order.

## Unreleased — AI Security Sysadmin: cloud sync
- **AI Security progress now syncs** through the same **Backup & cloud sync** dialog as SQL and Automation: solved missions, worked solutions viewed, typed answers, read-and-answer choices, Python files and recent searches.
- **One lab per account:** a browser that made its own lab ID switches to the account's lab when it syncs; choosing **New lab** replaces the account's lab on every device. Answers typed for one lab are never carried into another, and malformed lab IDs are ignored.
- **Database:** `supabase/m15-multi-track-progress-sync.sql` now accepts the `aisec` track and merges it (lab rule, unions, per-file and per-mission newest wins, search history). **Projects that already ran m15 must run it again**; it is safe to re-run and replaces the old two-track check.
- **Backups:** AI Security now uses the shared backup format; files exported by the first AI Security version still import.
- **Tests:** database tests for the new track (lab rule, losing-lab answers, history, isolation), `test-track-sync.js` cases, and `test-aisec-sync-ui.js` (browser, with Supabase stubbed). Cache version bumped.

## Unreleased — AI Security Sysadmin: a fifth workspace for Project Sentinel-AI
- **New tab, AI Security Sysadmin (`/ai-security-trainer/`),** on every page: AI agent security for SIEM engineers, following the Project Sentinel-AI capstone. 20 missions in four sections: telemetry engineering, attack forensics, the detection pack and the SOC triage pipeline.
- **A lab per learner:** the whole lab (users, traces, domains, hashes, counts, a 50-alert replay) is generated from the learner's lab ID, and each section ends with a checkpoint whose answers come from that lab. Copied values do not fit; the Progress view explains that this is evidence of work, not proof.
- **SIEM search:** a documented subset of Splunk's SPL (`search`, `where`, `eval`, `stats` including `count(eval(…))`, `table`, `fields`, `sort`, `head`, `tail`, `dedup`, `rename`, `lookup`, `inputlookup`, `reverse`) with Splunk's documented Boolean order, `NOT` versus `!=` and case rules. Other commands are refused with a reason.
- **Detection rules are checked on an unseen lab too,** so rules that list specific IDs fail.
- **Python missions** (tool hashing, audit records with redaction, prompt isolation, verdict validation, action gates) run on the Pyodide runtime already vendored for Automation Sysadmin; hidden tests run on this lab and an unseen one.
- **Topic guide:** 15 AI Security topics with sources (MCP specification, RFC 8707, OWASP LLM01:2025, Splunk and Microsoft Sysmon documentation, Python docs), covering all 20 missions.
- **Not included yet:** daily practice and skill-portfolio entries, an exam-style quiz, and the real-lab chapter.
- **Shared tabs:** the five pages share one tab style block; every page and test now expects five tabs. To keep the header on one row, the other tabs show only their icon from tablet width to 1680px (the name stays in the tooltip and for screen readers), short names show up to 2000px (was 1920px), and full names above. Every page's header now fits one row from 1366px up. The new workspace keeps its own theme (`lsa-theme-aisec`).
- **Tests:** `ai-security-trainer/aisec.test.mjs` (370 assertions) and `test-aisec-ui.js` (Chromium, Firefox and WebKit in CI); the page is in the axe and theme-contrast scans. Cache version bumped to 105.

## Unreleased — Each workspace keeps its own theme
- Changing the theme on one tab no longer changes the others: Linux keeps its choice under `lsa-theme`, SQL under `lsa-theme-sql`, Automation under `lsa-theme-automation`, and Network (as before) in its own progress.
- The first time SQL or Automation opens after this change it starts from the theme you were already using, then keeps its own from there.
- Settings now says "this workspace only"; two windows of the same workspace still stay in step.
- Cache version bumped so the updated scripts reach offline copies.

## Unreleased — Automation Sysadmin: 57 missions, OpenAPI/OAuth 2.0, JSON-RPC, Jinja2 & GraphQL labs, coach and spaced recall
- **Expanded CCNA Automation (200-901 CCNAAUTO v1.1) campaign (`39 -> 57` missions):** adds hands-on missions for OOP/MVC & **Observer `EventBus` (`au-observer`)**, Git rollback, Webex webhooks, Catalyst Center task polling, Meraki VLAN configuration, RESTCONF CRUD, multi-platform Cisco API orchestration, CI/CD, Terraform state, streaming telemetry, concurrent execution, **Jinja2 router configuration templating (`au-jinja`)**, **GraphQL single-endpoint nested queries (`au-graphql`)**, **OpenAPI-driven OAuth 2.0 client credentials (`au-openapi-oauth`)**, **batched JSON-RPC 2.0 diagnostics (`au-rpc`)**, **parameterized `sqlite3` SQL injection & `html.escape` XSS remediation (`au-sqli`)**, and **dual-stack IPv6 validation (`au-ipv6`)**, paired with **197 Topic guide** entries (48 Automation) across all 595 campaign missions.
- **New Python packages & mock OAuth 2.0 / JSON-RPC 2.0 / GraphQL endpoints:** bundles unmodified pure-Python `Jinja2 3.1.6` and `MarkupSafe 3.0.3` alongside `PyYAML` and `requests` in Pyodide, and adds `POST /api/v2/graphql`, `POST /api/v2/rpc` (single and batch JSON-RPC 2.0 dispatch), and OAuth 2.0 `POST /api/v2/oauth/token` (`client_credentials` + 60s expiry) + `GET /api/v2/oauth/deployments` inside the mock Halcyon API.
- **Workbench & Practice Sandbox:** clickable editor file tabs, shell pipes (`|`) with `grep`, a live **API traffic** inspector with **Stage curl**, and ungraded **Practice sandbox** presets (`blank-lab`, RESTCONF, Git, Meraki, Catalyst Center, Webex).
- **Automation Coach & Cheatsheet (`auto-coach.js`):** instant diagnostics for failed HTTP calls, OAuth 2.0 token errors, JSON-RPC 2.0 envelopes, CLI mistakes, Jinja2 template syntax/undefined errors and failed mission checks, plus a searchable **Lab reference** pattern cheatsheet (`OAuth 2.0`, `JSON-RPC 2.0`, `sqlite3`/XSS remediation, `Jinja2`, `GraphQL`, `IPv6`, retry/paging) with **Try in sandbox** and **Stage in terminal** actions.
- **Exam Practice Quiz, Spaced Recall & Learning Mode (`auto-quiz.js`, `auto-recall.js`):** **150 exam practice questions** (covering Observer, OpenAPI, OAuth 2.0, JSON-RPC 2.0, GraphQL, Cisco Umbrella, Cisco ACI `aaaLogin`/`APIC-cookie`, Jinja2, IPv6 `/64`/link-local, parameterized SQL/XSS fixes, and DevOps feedback loops), `1 -> 3 -> 7 -> 14 -> 30`-day spaced repetition for solved Concept checks, a Progress readiness breakdown linking missed quiz sub-topics directly to the Topic guide and missions, and an optional **Learning mode** setting requiring Concept checks before grading.
- **Tests & accessibility:** unit tests (`auto-coach.test.js`, `auto-recall.test.js`, `auto-missions.test.mjs`), expanded browser UI checks (`test-automation-ui.js`), and WCAG 2.1 AA `axe-core` scans for SQL Sysadmin and Automation Sysadmin (`test-accessibility-axe.js`).

## Unreleased — Topic guide: searchable notes on every subject, in all four workspaces
- **New topic guide** on the Linux, Network, SQL and Automation pages: 185 topics that each answer *What does it do? How does it work? How do I do it? Why do I need it? What should I watch out for?*, with the missions to practise it in, related topics and links to the official documentation.
- **Ask in your own words:** question words are ignored ("How do I give a user sudo rights?" finds *sudo*); search the current workspace or all four.
- **Read about this** on every mission opens the topics for that mission; every one of the 577 campaign missions has at least one topic, enforced by a test.
- **Entry points:** the help menu on Linux, SQL and Automation; the Knowledge page on Network.
- **Light pages:** the notes load only when the guide opens (budgets raised by 1 KiB for the entry points); they are precached for offline use (cache version 103).
- **Accessible in every theme:** keyboard and Escape support, focus returns to the opener, axe finds no violations, and all guide text measures at least 4.5:1 contrast in every theme on all four pages. On phones the guide is full-screen with a Back button.
- **Tests:** `topic-guide.test.js` (structure, coverage, 42 question-style searches, safe rendering, fresh mission index) and `test-topic-guide-ui.js` (all four pages, mission buttons, phone layout) in Chromium, Firefox and WebKit in CI.

## Unreleased — Automation Sysadmin: a fourth workspace for CCNA Automation (200-901)
- **New tab, Automation Sysadmin (`/automation-trainer/`),** on every page, for the CCNA Automation (200-901 CCNAAUTO v1.1) exam, formerly DevNet Associate.
- **Real Python in the browser:** Pyodide 314.0.8 (Python 3.14.2) in a Web Worker, with unmodified requests 2.33.1, urllib3 2.6.3, PyYAML 6.0.3 (pure Python), idna, certifi and charset-normalizer. An editor with line numbers, auto-indent and Ctrl+Enter to run; a Stop button and a 20-second limit restart Python after an endless loop without losing files.
- **Mock Cisco APIs answered inside the page** (only urllib3's emscripten transport function is replaced): Meraki Dashboard API v1, Catalyst Center, IOS XE RESTCONF, Webex and a Halcyon inventory API, following each platform's documented URLs, authentication, status codes, headers, paging and rate limits.
- **Git simulator** with real object ids and Git 2.43's messages, including conflicts, clone, rejected pushes, pull and upstreams; tested side by side with real git.
- **Lab shell** with python, curl (including `-d` form encoding, `--json`, `-u`, `-i`, `-v`, `-f`), git, printf and file commands; tools a browser cannot run are refused with the reason.
- **39 missions in six chapters, one per exam domain:** JSON, YAML and XML parsing; modules; TDD; Git (first repo, branches, conflicts, a rejected push); REST requests and authentication; status codes; paging; 429 back-off; idempotent POST; 202 polling; layered troubleshooting; webhook HMAC verification; Catalyst Center inventory; Meraki clients and tags; Webex ChatOps; RESTCONF read and PATCH; YANG payloads; mutation-tested unit tests; Dockerfile and secrets fixes; GitLab CI; OWASP review; Bash, Ansible, Terraform, diff and sequence-diagram reading; NETCONF counters; config drift reconciliation; subnet planning; ports and troubleshooting.
- **Exam practice quiz:** 133 questions across all six domains, with explanations and per-domain best scores; mixed rounds are weighted like the exam.
- **Shared layout fix:** the app tabs use an equal-width grid on phones so four tabs fit at 390px; on narrow screens the icon sits above the label.
- **Tests:** every mission fails as delivered and passes with its reference solution through the real shell and Python; the Git simulator matches real git; quiz and file-list integrity; a browser test of start-up, each mission type, Stop, persistence, the quiz and the phone layout (Chromium, Firefox and WebKit in CI); the theme contrast audit and axe scan cover the new page.

## Unreleased — Advanced real-world SQL missions (15 new)
- **PostgreSQL, three new Halcyon Freight chapters (11 missions):**
  - *Peak season:* convert a table to monthly range partitions for retention; a GIN index for JSONB containment; a materialized view with a unique index so it can refresh concurrently; repair an index left INVALID by a failed concurrent build (REINDEX CONCURRENTLY); per-role statement and idle-in-transaction timeouts.
  - *Data you can trust:* CHECK ... NOT VALID, fix the data, then VALIDATE; remove duplicates with row_number() and add a case-insensitive unique index; an upsert import with INSERT ... ON CONFLICT DO UPDATE; a recursive CTE for "everything downstream of a hub".
  - *Incident File, Who changed the prices?:* a tamper-proof audit trigger (SECURITY DEFINER, pinned search_path, no privileges for the audited role); a narrow SECURITY DEFINER function for support, with EXECUTE revoked from PUBLIC.
- **SQL Server, new chapter "Month-end close" (4 missions):**
  - Point-in-time restore after a bad DELETE: tail-log backup, then full + latest differential + logs with STOPAT.
  - A COPY_ONLY developer copy with CHECKSUM, verified with RESTORE VERIFYONLY.
  - Offboarding a login that still owns databases, with ALTER AUTHORIZATION.
  - Switching test databases that drifted into FULL recovery to SIMPLE.
- **SQL Server simulator additions:**
  - STOPAT on RESTORE LOG, using a change timeline inside each log backup: error 4335 when the time is too early, and the database left unrecovered when a log ends before the target time. STOPAT on RESTORE DATABASE also skips the 3159 tail-log check, as SQL Server's own message describes.
  - Differential bases: copy-only fulls never become a base, and error 3136 on a mismatched base.
  - `WITH CHECKSUM`, and `RESTORE VERIFYONLY` (3187, 3201).
  - `ALTER AUTHORIZATION ON DATABASE::` (15110, 15151), and DROP LOGIN blocked by database ownership (15174).
  - `sys.databases.owner_sid`, `SUSER_SNAME(owner_sid)`, and the `checkpoint_lsn`, `differential_base_lsn` and `has_backup_checksums` columns in `msdb.dbo.backupset`.
  - Every new error text was checked against Microsoft documentation or widely reproduced SQL Server output. Where the exact wording could not be confirmed, the simulator says its wording is its own.
- **New PostgreSQL check `behaves`:** runs statements, optionally as another role, inside a savepoint and rolls them back, so missions can prove behaviour without changing the learner's data.
- **Tests:**
  - Every mission fails at its start and passes with its fix.
  - Wrong fixes are rejected.
  - Alternative valid answers pass, such as a full backup plus every log backup instead of the differential.
  - Behaviour checks are proven not to change data.
  - Browser flows cover two of the new missions.

## Unreleased — SQL Sysadmin header controls and themes, as in the Linux workspace
- **Themes:** all 12 Linux themes are available on the SQL page under Help & settings → Settings. The choice is shared with the Linux workspace (same saved setting) and is applied before the page first paints. The palettes are an exact copy of the Linux block, and `test-app-tabs.js` keeps them in sync. SQL Sysadmin keeps its violet accent, tuned for the two light themes.
- **Header stats:** Solved, XP (100 per solved mission, both engines), Rank (Intern → Data Architect), and a Task time clock when the speed tracker is on.
- **Progress & tools menu:**
  - Speed tracker: times each mission, reports the solve time and keeps your best.
  - Progress overview.
  - Reset progress…: asks first, for the current engine or both.
- **Help & settings menu:**
  - Console reference: the psql meta-commands, the simulated T-SQL and the console keys.
  - Settings.
  - About this workspace: what is real (PostgreSQL via PGlite, with the running version) and what is simulated (SQL Server).
- The header uses a tidy grid on phones. Dialogs close with Escape and return focus to where you were.
- The theme contrast audit now covers the SQL page too: 1,388 controls across 36 theme and page combinations, all at least 3:1.

## Unreleased — Readable menus and controls in every theme
- **Fixed:** the Network page's Build menu options turned white on white when hovered in Catppuccin Latte (and nearly so in Solarized Light). Two conflicting definitions of the menu styled it, one injected at runtime that replaced the hover background but not the white text. The duplicate is gone.
- **The Network page's light themes now actually look light.** The workstation stylesheet hard-coded dark surfaces and light text, so the header, navigation rail, panels and secondary buttons stayed dark while the text followed the theme. A light-theme layer generated by `tools/gen-net-light-theme.js` maps every hard-coded colour to the theme's variables for Catppuccin Latte and Solarized Light. Dark themes are unchanged, and the device terminal stays dark on purpose.
- **Solarized palette tuned for legibility:**
  - Solarized Light now uses `#657b83` for muted text and a darker yellow, `#8a6800`, for the accent.
  - Solarized Dark now uses `#839496` for muted text.
  - The original values were below 3:1 contrast on those themes' own backgrounds.
- **New `test-theme-contrast-ui.js`** checks 1,152 controls across the Linux and Network pages in all 12 themes of each. It opens every dropdown and measures each control at rest, on hover and on focus against the background actually painted behind it. Anything below 3:1 fails CI. `npm test` also fails if the generated light-theme layer is out of date.
## Unreleased — Halcyon Freight story campaign for SQL Sysadmin
- **A new story campaign** joins the existing Basics. It follows the Linux track's approach: chapters with an intro and an outro, the same company and characters, and tickets that continue from each other. Each ticket starts from the state the previous ticket's fix left behind.
- **PostgreSQL, four chapters, 14 tickets:**
  - *The database nobody owned:* superuser audit, closing a leaver's account, the hourly customer export, and a least-privilege application role (including sequence USAGE).
  - *Slow shipments:* a unique index for tracking lookups, an index on a foreign key, a partial index for the dispatch board, and stale statistics fixed with ANALYZE.
  - *Bad data day:* repairing a committed UPDATE from a snapshot without undoing real changes, an out-of-sync sequence, money stored as double precision, and local timestamps converted with daylight saving.
  - *Incident File, The function that wasn't:* a contractor's `public.lower(varchar)` shadows the built-in `lower(text)` and copies every email (the CVE-2018-1058 class). You find it, close the schema, and keep the evidence.
- **SQL Server, one chapter, three tickets** on the billing server: a full transaction log (error 9002, `log_reuse_wait_desc`, `DBCC SQLPERF(LOGSPACE)`, a retired NAS share), a database stuck in RESTORING, and a web login that was sysadmin.
- **Every campaign ticket has a "Learn more" block** with a concept and an example, as in the Linux track. The Missions and Progress views group the Basics by level and the campaign by chapter.
- **Simulator additions:**
  - `DBCC SQLPERF(LOGSPACE)` and `log_reuse_wait_desc` in `sys.databases`.
  - Log space freed by log backups.
  - Unreachable backup shares (error 3201 with OS error 53).
- **Tests:**
  - Every ticket fails at its start and passes with its fix, in chapter order.
  - Realistic wrong fixes are rejected.
  - The errors quoted in tickets are reproduced for real.
  - The story figures are checked against the data.
  - A browser flow plays a chapter from intro to outro.

## Unreleased — Workspace tabs, Linux-style SQL mission panel, four SQL Server missions
- **Workspace tabs** have a new shared design on every page. Each workspace has its own colour (Linux amber, Network cyan, SQL violet) and the same shape and position. On phones the three tabs share one row and the labels shorten to Linux, Network and SQL. One style block is kept identical across the three pages (`test-app-tabs.js` checks it).
- **SQL Sysadmin layout** now follows the Linux workspace:
  - A mission panel with Mission, Missions and Progress views sits beside a wide console.
  - Check, Reset and Next mission buttons are pinned at the bottom of the panel.
  - Missions are listed with per-level progress bars and ticket IDs.
  - SQL Sysadmin uses violet as its accent colour.
- **Four new SQL Server missions** (8 in total):
  - Remove db_owner members after an access review.
  - Create a contained database user.
  - Take a tail-log backup WITH NORECOVERY for a server move.
  - Restore a dropped database from a full backup and three log backups in order.
- **SQL Server simulator additions:**
  - LSN ranges on backups, with errors 4305 and 4326 when logs are restored out of order.
  - Tail-log backups WITH NORECOVERY, including error 3101 when your session is using the database.
  - `sp_configure 'contained database authentication'` and `RECONFIGURE`.
  - `ALTER DATABASE ... SET CONTAINMENT`, plus `CREATE USER ... WITH PASSWORD` (error 33233 outside a contained database; error 12824 when the instance option is not in use).
  - The `sys.configurations` and `msdb.dbo.backupmediafamily` views, LSN columns in `msdb.dbo.backupset`, and `SELECT COUNT(*)` on mission tables.
- Tests: negative cases for every new mission, and a browser flow for the restore sequence.

## Unreleased — More PostgreSQL missions and a pinned SQL console
- Seven new PostgreSQL missions (14 in total): backfill then enforce `NOT NULL` with a `DEFAULT`; archive orphaned rows and add a foreign key; roll back a colleague's open transaction; a read-only reporting login with `ALTER DEFAULT PRIVILEGES`; row-level security per branch role; a composite index that removes a Sort; and an expression index on `lower(email)`.
- New outcome checks: `scalar_as_role` (runs a query as another role, then always resets the role) and `plan_lacks` (the plan must not contain a node type such as Sort). Seeds may now be a list of SQL strings run separately.
- `resetDatabase` now rolls back any open transaction and recreates `public` with the PostgreSQL 15+ defaults.
- The SQL console now behaves like the Linux terminal: output scrolls inside the console and the input line stays visible, on desktop and on phones.
- Not included, because PGlite cannot model them honestly: VACUUM and table-bloat missions (dead-tuple statistics are not maintained), lock and concurrency missions (a single connection), and `pg_dump` or point-in-time recovery (no server tools).
- Tests: negative cases for every new mission in `sql-trainer/sql-missions.test.js`; console layout assertions in `test-sql-trainer-ui.js`.

## Unreleased — SQL Server simulator prototype
- The **SQL Server (simulated)** engine in SQL Sysadmin is now live, with a sqlcmd-style console on a simulated instance (SQLPROD01).
- Models databases, recovery models, logins, users, fixed roles, and backups and restores with log-chain rules. Modelled errors use SQL Server's numbers and texts, for example 4208, 4214, 3035, 3159, 15118, 15007 and 15063.
- Supports a T-SQL subset (`HELP`): login, user and role management, `ALTER DATABASE ... SET RECOVERY`, `BACKUP` and `RESTORE`, single-view catalog queries, `sp_helprolemember` and `sp_change_users_login 'Report'`. Other statements are refused clearly.
- Four missions: disable `sa` safely, a least-privilege reporting login, fixing an orphaned user, and repairing a broken log-backup chain.
- Tests: `sql-trainer/mssql-sim.test.js`, and SQL Server flows in `test-sql-trainer-ui.js`.

## Unreleased — SQL Sysadmin prototype
- New **SQL Sysadmin** tab alongside Linux and Network Sysadmin, with an engine selector: **PostgreSQL** (live) and **SQL Server (simulated)** (planned).
- PostgreSQL runs for real in the browser via PGlite 0.6.2 in a Web Worker; the runtime is vendored on install and cached by the service worker on first use.
- Seven ticket-based missions from Level 0 (orientation) to Level 5 (indexes), checked by outcome: result sets, constraints, column privileges, indexes and query plans.
- A supported subset of psql meta-commands (`\dt`, `\d`, `\di`, `\dn`, `\du`, `\dp`, `\l`, `\conninfo`, `\?`); others are refused clearly.
- Tests: `sql-trainer/sql-missions.test.js` (real PostgreSQL) and `test-sql-trainer-ui.js` (browser, Chromium/Firefox/WebKit in CI).

## v25 — Custom missions are now playable (authored-mission delivery)
- Closes the gap where teacher-authored missions and scenarios could be created but never played. Students now play them from **Classroom → My dashboard → ▶ Play custom missions**.
- **Isolated practice sandbox:** authored missions run in a throwaway state (like Race) — a student's campaign progress is never touched. Completing one records an `attempts` row by the mission's id, so the assignment grade updates automatically. A single mission auto-finishes on solve; multi-mission runs play in sequence with an **Exit practice** button.
- **Check engine:** the five editor check types (`file_exists`, `file_contains`, `file_matches`, `command_run`, `service_state`) are mapped to live checks against the sandbox.
- **Delivery (`supabase/m10-authored-delivery.sql`):** `get_class_missions()` — a `SECURITY DEFINER` function that returns exactly the authored missions assigned to a class (directly or via a scenario) to its members, and nothing to outsiders. Tested in the RLS suite.
- Editor note updated: authored checks work best as *file exists / command was run / service state*, because the sandbox starts from the standard server and a mission can't pre-create files.
- New end-to-end test `test-authored-playback.js` (`npm run test:play`) plays an authored mission to completion and asserts the attempt is recorded. Cache bumped v24 → v25.

## v24 — Review fixes: docs, test coverage, offline cache
- **Self-hosting docs corrected.** `supabase/README.md` and the root `README.md` now list the full migration apply order (`supabase-setup` → m1 → m2 → m4 → m6 → m7); previously only m1 was documented, so a self-hoster would have had broken join-by-code, enroll-by-email, the mission editor, and the scenario builder.
- **Test coverage extended to M4/M6/M7.** `supabase/test/run.sh` now applies every migration and runs a new suite covering `enroll_by_email` (staff-only, student role forced, idempotent, unknown-email error) and author-isolation of `authored_missions` and `scenarios`. Full suite: M1 (30) + M2 + M4/M6/M7, all passing.
- **Cache version bumped to v24** so returning/installed (PWA) users pick up all of Phase 1 & 2 (it had been frozen at v23 since M2).
- **Question bank works offline.** `questions.json` is now in the service-worker precache, so the 1,000-question bank loads in the installed/offline app.
- *Known gap (not a regression):* authored missions and scenarios are author-only — a teacher can create and group them, but there is no path yet that delivers them to students to *play*. Tracked as a follow-up; built-in missions are fully assignable.

## M4 — Teacher dashboard + auto-grading
- Classroom panel (teachers) now shows a **Roster** for the first owned class: student name/avatar, tickets passed / assigned, and grade % (passed ÷ assigned).
- Completing a mission upserts an `attempts` row (mission_id, passed, ms, hints) so the dashboard has data.
- Grade is formative (client-written). High-stakes grading would move the write to an Edge Function later.

## M3 — Assignments (UI applied)
- `src/game.html` now includes assignment create/view in the Classroom panel.
- Teachers (with teacher tools on) see a form to assign a title, due date, and comma-separated mission ids to their first owned class, and see existing assignments.
- Students see assignments (title, due date, mission count) for classes they joined, with an Open button.
- Run `npm run build` so the generated `index.html` picks up the change.

## v21 — ⚙ Settings menu (themes + avatar + account)
- Added an always-visible **⚙ Settings** button that opens one panel with **Themes** (Halcyon Dark default + Amber CRT, Green Phosphor, Nord Night, Paper light), **your avatar**, and **account** (connect Supabase / sign in / sign out). When signed in, the button shows your avatar + name.
- Replaced the separate 👤 avatar button and the account button with this one entry point. Avatar selection, rack/chips toggles, and the soft-lock fix are all preserved.

## v23 / M2 — Create a class, join by code (classroom UI)
- New **Classroom** panel in ⚙ Settings (signed-in users): join a class by code, and — with teacher tools enabled — create classes and see their join codes.
- Students enter a 6-character code to enroll. Teachers get a self-serve "Enable teacher tools" toggle, then a create-class form; each class shows a click-to-copy join code.
- Backend: `supabase/m2-enrollment.sql` adds `enroll_by_code()`, a SECURITY DEFINER function that resolves a code to a class and enrolls the current user as a student — needed because RLS otherwise hides a class from someone who hasn't joined yet. It only ever enrolls the caller, only as a student, and is granted to signed-in users only.
- Tested: the join-by-code path has its own suite in `supabase/test/` (valid/invalid/duplicate code, roster visibility), and `test-classroom-ui.js` drives the real UI against a stubbed client (`npm run test:ui`).

## M1 — Classroom roles, schema & Row Level Security (backend only)
- Added the teaching-platform backend: `classes`, `enrollments`, `assignments`, `attempts`, and `feedback` tables, plus a self-serve `profiles.is_teacher` flag — all under `supabase/m1-classroom.sql`. No gameplay/UI change yet; this is the foundation M2+ builds on.
- Row Level Security on every table enforces tenant isolation: a teacher sees only their own classes and students; no teacher, TA, or student can read or write another tenant's rosters, attempts, grades, or feedback. Recursive-policy pitfalls are avoided with `SECURITY DEFINER` helper functions (`is_class_staff`, `staffs_class_of`, …).
- Privacy split: profiles stay public handles (name + avatar, as the race leaderboard needs); enrollments/attempts/feedback are private to the student and their class staff; email never leaves `auth.users`.
- Proven, not asserted: `supabase/test/` ships an adversarial RLS suite (30 checks, two teachers + students + a TA) that runs against a local Postgres via a thin Supabase shim and exits non-zero on any leak.

## v22 — Build pipeline (no more silent drift)
- `index.html` and `service-worker.js` are now **generated** from sources under `src/` (`npm run build`); they are never edited by hand. This closes the gap that let the deployed page silently fall behind its sources (the bug behind v20).
- `npm run check` runs the whole gate locally — build, unit tests, a browser-free verify (required features present + every inline `<script>` parses), and a staleness guard that fails if the committed files don't match a fresh build. A GitHub Actions workflow runs the same on every push/PR.
- Added unit tests for the pure helpers and mission checkers (`src/helpers.js`, `src/checkers.js`); fixed an escaping bug in the extracted `helpers.js` module (the shipped game was already correct). No gameplay or visual changes.

## v20 — Resilience fix actually shipped in index.html
- The soft-lock recovery described under v17 below is now really present in the shipped `index.html` (it had been documented and written, but a broken build step meant the code never made it into the page that was deployed).
- What it does: deleting a file a ticket relies on (e.g. `/var/log/halcyon/app.log`) no longer permanently blocks the game. Missing game-essential files self-heal on entering a ticket, on reloading a saved game, inside Restore checkpoint, via a new `repair` command, and when you type `check` on a stuck ticket.
- Safe: it only restores *missing* files (never overwrites your edits) and never undoes legitimate clean-up (the `/tmp` crash dumps, the PHP session flood, or the quarantined export script stay gone).

## v18 — One ⚙ Settings menu (discoverability)
- Replaced the separate 🎨 theme button and the sign-in button (which was hidden until Supabase was connected) with a single always-visible **⚙ Settings** button. It opens one panel with Theme, Avatar, and Account.
- Account section connects Supabase, signs in / out, and shows who's signed in — so sign-in and Supabase setup are no longer buried behind the Race dialog. When signed in, the button shows your avatar + name.

## v17 — Resilience: no more soft-locks from deleted files
- Fixed a soft-lock: deleting a file an earlier ticket set up (e.g. `/var/log/halcyon/app.log`) could permanently block a later ticket, and "Restore checkpoint" couldn't recover it (the checkpoint only captured the current ticket's starting state).
- Added self-healing: any missing game-essential file is restored from its canonical state when you enter a ticket, when you reload a saved game, inside Restore checkpoint, and via a new `repair` command. Typing `check` on a stuck ticket now also restores a deleted file and says so.
- Healing never overwrites your own edits (restores only missing files) and never undoes legitimate clean-up (the `/tmp` crash dumps, the PHP session flood, or the quarantined export script stay gone).

## v16 — Mobile: collapsible side panel
- On phones the Rack status (35 chapters of LEDs) collapsed the whole terminal below the fold. It now shows only the chapter you're on, with a "Show all 35 chapters" toggle to expand. Cuts ~900px of scrolling before the terminal.
- The "Commands you've used" chip list also collapses to ~two rows on phones once it grows past ~10 commands, with a "Show all" toggle.
- Both are mobile-only (≤860px); desktop is unchanged, and both hide during a race.

## v15 — Themes & avatars
- Five appearance themes via a 🎨 picker: Halcyon Dark (default, unchanged), Amber CRT, Green Phosphor, Nord Night, Paper (light). Saved per browser, applied before first paint. Pure CSS-variable swaps — no new assets.
- Emoji avatars: pick one in the Race setup or your account; shown in the lobby, the live race board, the all-time leaderboard, and on the sign-in button. Published via race presence and saved to your profile (`profiles.avatar`; the SQL now adds that column and is safe to re-run).

## v14 — Accounts, progress sync & leaderboard (Supabase, optional)
- Optional magic-link sign-in (passwordless, public sign-ups) via Supabase Auth — shown only when a Supabase project is configured; the game still plays fully signed-out.
- Cross-device **progress sync**: campaign (chapters/XP) saves to your account and loads on any device (merges by furthest progress; local-only still works offline).
- Persistent **race leaderboard**: fastest clean time per scenario, viewable from the Race dialog; each finish is recorded to your account.
- Security: one shared Supabase client; Row Level Security so each user writes only their own rows (`supabase-setup.sql` included). Anon key only — never the service_role key. Integrity is casual (client-written, self-reported) by design.

## v13 — Race mode on self-hosted sites (Supabase)
- Race mode now works off claude.ai too: a dual backend uses the claude.ai `room` capability when present, and falls back to a free **Supabase** realtime (presence) backend otherwise.
- Connect a Supabase project once in the Race dialog (Project URL + anon public key, saved in the browser), or hard-code `SUPABASE_URL` / `SUPABASE_ANON_KEY` in `index.html`. No tables or server needed — presence channels only. The Supabase client is lazy-loaded from jsDelivr only when used.
- The old "offline build" notice is replaced by a guided setup screen on self-hosted copies.

## v12 — Race mode
- Online head-to-head: two or more players open the same page, join a room by code, pick one of the five incident scenarios, and race live to resolve it first.
- Lobby with ready-up and a host start, a synchronized countdown, and a real-time leaderboard (progress bars while racing, finish times and a winner when done). Ranked by each player's own solve time, so network skew doesn't affect fairness.
- Built on the artifact `room` capability (presence-based; no accounts). Runs in the hosted claude.ai version; the standalone/PWA/Pages builds show a "needs the online version" notice and otherwise play normally. Racing uses an isolated sandbox and never touches campaign progress.

## v11 — Incident Files (Chapters 31–35)
- Five investigation scenarios drawn from the most common senior-Linux-admin incidents: a phantom disk (deleted-but-open file held by a process), inode exhaustion (`df` fine, writes fail), a compromise with a UID-0 backdoor + cryptominer + rogue cron, the OOM killer taking down a service, and a ghost load caused by I/O wait on a stuck process.
- Each scenario pages in an incident, asks diagnostic questions (`submit` your findings), then has you apply the fix.
- New/extended commands: `lsof +L1` (deleted-but-held files), `df -i` & `du --inodes`, `last` / `lastb` / `w` / `who`, OOM lines in `dmesg` and the journal, `find -mtime`/`-mmin`, and `vmstat`/`iostat`/`uptime` that reflect live I/O wait.
- 26 new tickets (183 total), two new ranks, updated finale.

## v10 — Speed tracker
- Optional per-ticket timer (opt in via the "Speed tracker" button or `tracker`).
- Logs time and hints used per ticket; `stats` shows totals, average, fastest/slowest.
- Made `[hidden]` self-contained so the standalone/PWA build hides UI correctly.

## v9 — Chapters 21–30 + PWA
- Advanced chapters: regex & pipelines, DNS & networking, kernel/sysctl, shell
  customization, special permissions & ACLs, LVM & filesystems, signals & long
  jobs, observability, automation (Makefiles), and a "provision a service from
  scratch" capstone.
- ~35 new commands (dig, host, nc, sysctl, dmesg, alias, which, type, umask,
  getfacl/setfacl, pvcreate/vgcreate/lvcreate/mkfs/blkid, lsof, timeout, vmstat,
  iostat, make, nl, column, and more), each with a man page.
- Added PWA support: web manifest, offline service worker, installable icons.

## v8 — Chapters 16–20 (review capstones)
- Incident response, performance tuning, accounts & onboarding, backup/recovery,
  and a graduation exam spanning every earlier chapter.
- New commands: uptime, free, renice, useradd/userdel, ssh-keygen, sha256sum/
  md5sum, diff.

## v7 — the `check` command + fixes
- `check` tells you why a ticket hasn't advanced, and can inspect a file/service.
- Fixed the "make it executable" check to accept any script you run.

## v6 — Chapters 11–15
- Shell scripting (with a small interpreter), systemd units & timers, log
  analysis & logrotate, containers (docker), and a git deploy.

## v5 — Chapters 7–10
- Storage & mounts, archives & backups (tar/gzip), package management (apt/dpkg),
  hardening & handover.

## v4 — Chapters 5–6
- Processes & scheduling, networking.

## v3 — Chapter 4
- Users & permissions.

## v1 — Chapters 1–3
- Navigation, file management, text processing. The original prototype.
