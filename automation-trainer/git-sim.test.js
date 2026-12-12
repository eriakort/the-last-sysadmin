// Compares the Git simulator with real Git 2.43, step by step: the same
// commands on the same files must print the same text (and the same commit
// ids, since the simulator computes real Git object ids).
//
// The simulator copies Git 2.43 (Ubuntu 24.04's Git); other releases word some
// hints differently. With Git 2.43 installed the test runs it live and checks
// that the recording in git-sim.fixture.json is still identical; elsewhere
// (CI runners have newer Git) it compares against that recording.
// Re-record with Git 2.43: RECORD_GIT_FIXTURE=1 node automation-trainer/git-sim.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { GitWorld, snapshot, blobId, unifiedHunks, merge3 } = require('./git-sim.js');

const TARGET = '2.43.';
const FIXTURE = path.join(__dirname, 'git-sim.fixture.json');
const gitVersion = (spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout || '').trim().replace(/^git version /, '');
const live = gitVersion.startsWith(TARGET);
const recording = process.env.RECORD_GIT_FIXTURE === '1';
if (recording && !live) { console.error(`Recording needs Git ${TARGET}x; found "${gitVersion || 'no git'}".`); process.exit(1); }
const fixture = recording ? { git: gitVersion, scenarios: {} } : JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
console.log(live ? `  live comparison with git ${gitVersion}` : `  comparing with the recording of git ${fixture.git} (installed: ${gitVersion || 'none'})`);
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

// ---- unit checks that need no Git ----
ok(blobId('a\nb\n') === '422c2b7ab3b3c668038da977e4e93a5fc623169c', 'blob id matches `git hash-object` for "a\\nb\\n"');
ok(blobId('') === 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391', 'empty blob id matches Git');
{
  const h = unifiedHunks('a\nb\nc\n', 'a\nB\nc\nd');
  ok(h.added === 2 && h.removed === 1, 'diff counts');
  ok(h.hunks[0].lines.includes('\\ No newline at end of file'), 'missing final newline is marked');
}
{
  const m = merge3('1\n2\n3\n4\n5\n', '1\n2m\n3\n4\n5\n', '1\n2\n3b\n4\n5\n', ['HEAD', 'b']);
  ok(m.conflict && m.text === '1\n<<<<<<< HEAD\n2m\n3\n=======\n2\n3b\n>>>>>>> b\n4\n5\n', 'adjacent edits conflict as one region, like Git');
  const clean = merge3('1\n2\n3\n4\n5\n6\n7\n', '1\nX\n3\n4\n5\n6\n7\n', '1\n2\n3\n4\n5\n6\nY\n', ['HEAD', 'b']);
  ok(!clean.conflict && clean.text === '1\nX\n3\n4\n5\n6\nY\n', 'separate edits merge cleanly');
}

// ---- side-by-side with real Git ----
function scenario(name, steps) {
  const recorded = fixture.scenarios[name];
  if (!live && !recorded) throw new Error(`No recording for "${name}": re-record with Git ${TARGET}x`);
  const record = [];
  let at = 0;
  // A fixed path: remote URLs end up in merge messages, and so in commit ids.
  const tmp = '/tmp/gitsim-lab';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp);
  const home = path.join(tmp, 'lab');
  fs.mkdirSync(home);
  const cfg = path.join(tmp, 'gitconfig');
  fs.writeFileSync(cfg, '[user]\n\tname = NetOps Learner\n\temail = you@halcyon-freight.example\n[init]\n\tdefaultBranch = main\n[pull]\n\trebase = false\n[advice]\n\tdetachedHead = false\n');
  const world = new GitWorld();
  const files = {};
  const env = when => ({ ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1', LANG: 'C', LC_ALL: 'C', GIT_AUTHOR_DATE: `@${when} +0100`, GIT_COMMITTER_DATE: `@${when} +0100`, GIT_AUTHOR_NAME: undefined, GIT_COMMITTER_NAME: undefined });
  const realGit = (args, cwd, who) => {
    const e = env(world.clock + 60);
    if (who) Object.assign(e, { GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email });
    for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
    const r = spawnSync('sh', ['-c', 'git "$@" 2>&1', 'git', ...args], { cwd, env: e, encoding: 'utf8' });
    return { out: r.stdout, code: r.status };
  };
  const norm = s => s.split(home).join('/home/netops/lab').split(tmp).join('/tmp/lab');
  let cwd = '';
  for (const step of steps) {
    if (step.write) { for (const [p, t] of Object.entries(step.write)) { files[p] = t; const full = path.join(home, p); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, t); } continue; }
    if (step.cd !== undefined) { cwd = step.cd; continue; }
    if (step.server) { // a remote repository with one commit by a teammate
      const { url, files: sf, who } = step.server;
      if (!live) { world.server(path.join(tmp, url), sf, 'Initial commit', who); continue; }
      const seed = path.join(tmp, 'seed'), bare = path.join(tmp, url);
      fs.mkdirSync(seed, { recursive: true });
      for (const [p, t] of Object.entries(sf)) fs.writeFileSync(path.join(seed, p), t);
      for (const a of [['init', '-q'], ['add', '.'], ['commit', '-qm', 'Initial commit']]) assert.equal(realGit(a, seed, who).code, 0);
      assert.equal(spawnSync('git', ['clone', '-q', '--bare', seed, bare], { env: env(0) }).status, 0);
      world.server(bare, sf, 'Initial commit', who);
      continue;
    }
    if (step.teammate) {
      const { url, write, message, who } = step.teammate;
      if (!live) { world.teammatePush(path.join(tmp, url), write, message, who); continue; }
      const t = path.join(tmp, 'teammate');
      fs.rmSync(t, { recursive: true, force: true });
      assert.equal(spawnSync('git', ['clone', '-q', path.join(tmp, url), t], { env: env(0) }).status, 0);
      for (const [p, txt] of Object.entries(write)) fs.writeFileSync(path.join(t, p), txt);
      for (const a of [['add', '.'], ['commit', '-qm', message], ['push', '-q']]) assert.equal(realGit(a, t, who).code, 0);
      world.teammatePush(path.join(tmp, url), write, message, who);
      continue;
    }
    const args = step.git;
    const realArgs = args.map(a => a.startsWith('URL:') ? path.join(tmp, a.slice(4)) : a);
    const simArgs = realArgs;
    const label = `${name}: git ${args.join(' ')}`;
    let real, realFiles;
    if (live) {
      const r = realGit(step.realExtra ? [...realArgs.slice(0, 1), ...step.realExtra, ...realArgs.slice(1)] : realArgs, path.join(home, cwd));
      realFiles = {};
      const walk = (d, rel) => { for (const n of fs.readdirSync(d)) { if (n === '.git') continue; const f = path.join(d, n), q = rel ? rel + '/' + n : n; if (fs.statSync(f).isDirectory()) walk(f, q); else realFiles[q] = fs.readFileSync(f, 'utf8'); } };
      walk(home, '');
      real = { out: norm(r.out).split('/tmp/lab/').join(''), code: r.code };
      record.push({ git: args, out: real.out, code: real.code, files: realFiles });
      if (recorded && !recording) assert.deepEqual(record[at], recorded[at], label + ' (recording is out of date: re-record with RECORD_GIT_FIXTURE=1)');
    } else {
      const r = recorded[at];
      assert.ok(r && JSON.stringify(r.git) === JSON.stringify(args), label + ' (recording does not match this scenario: re-record with Git 2.43)');
      real = { out: r.out, code: r.code };
      realFiles = r.files;
    }
    at++;
    const sim = world.run(simArgs, { files, cwd });
    const expect = real.out;
    const simOut = norm(sim.out).split('/tmp/lab/').join('');
    assert.equal(simOut.replace(/\n+$/, '\n'), expect.replace(/\n+$/, '\n'), label + ' (output)');
    assert.equal(sim.code === 0, real.code === 0, label + ` (exit status: sim ${sim.code}, git ${real.code})`);
    passed++;
    // The working trees must match after every command.
    assert.deepEqual(Object.keys(files).sort(), Object.keys(realFiles).sort(), label + ' (files)');
    for (const p of Object.keys(files)) assert.equal(files[p], realFiles[p], label + ` (content of ${p})`);
  }
  if (live && recorded && !recording) assert.equal(record.length, recorded.length, `${name} (recording is out of date)`);
  if (recording) fixture.scenarios[name] = record;
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`  ✓ ${name} matches ${live ? 'real Git ' + gitVersion : 'the Git ' + fixture.git + ' recording'}`);
}

const edit = (p, t) => ({ write: { [p]: t } });

scenario('first repository: init, ignore, add, commit, status, diff', [
  { git: ['init'] },
  { write: { 'a.txt': 'a\nb\n', 'secrets.env': 'TOKEN=x\n', '.gitignore': 'secrets.env\n', 'scripts/run.py': 'print(1)\n' } },
  { git: ['status'] },
  { git: ['add', 'a.txt'] },
  { git: ['status'] },
  { git: ['add', 'secrets.env'] },
  { git: ['commit', '-m', 'Add a'] },
  { git: ['log'], realExtra: ['--decorate'] },
  edit('a.txt', 'a\nB\nc\n'),
  { git: ['status'] },
  { git: ['diff'] },
  { git: ['status', '-s'] },
  { git: ['add', '.'] },
  { git: ['diff', '--staged'] },
  { git: ['status'] },
  { git: ['commit', '-m', 'Second change'] },
  { git: ['commit', '-m', 'nothing'] },
  { git: ['log', '--oneline'], realExtra: ['--decorate'] },
  { git: ['show', 'HEAD~1'], realExtra: ['--decorate'] },
  edit('a.txt', 'a\nB\nc\nmistake\n'),
  { git: ['restore', 'a.txt'] },
  { git: ['status'] },
]);

scenario('branches: fast-forward, three-way merge, conflict and resolution', [
  { git: ['init'] },
  { write: { 'vlans.yaml': 'vlans:\n  - id: 10\n    name: Corp\n  - id: 20\n    name: Scanners\n', 'README.md': '# NetOps configs\n' } },
  { git: ['add', '.'] },
  { git: ['commit', '-m', 'Initial VLAN plan'] },
  { git: ['switch', '-c', 'feature/voice'] },
  edit('vlans.yaml', 'vlans:\n  - id: 10\n    name: Corp\n  - id: 20\n    name: Scanners\n  - id: 30\n    name: Voice\n'),
  { git: ['commit', '-am', 'Add voice VLAN'] },
  { git: ['switch', 'main'] },
  { git: ['merge', 'feature/voice'] },
  { git: ['branch', '-d', 'feature/voice'] },
  { git: ['switch', '-c', 'docs'] },
  edit('README.md', '# NetOps configs\n\nVLAN plan for all depots.\n'),
  { git: ['commit', '-am', 'Describe the repository'] },
  { git: ['switch', 'main'] },
  edit('vlans.yaml', 'vlans:\n  - id: 10\n    name: Corporate\n  - id: 20\n    name: Scanners\n  - id: 30\n    name: Voice\n'),
  { git: ['commit', '-am', 'Rename Corp'] },
  { git: ['merge', 'docs', '-m', "Merge branch 'docs'"] },
  { git: ['log', '--oneline'], realExtra: ['--decorate'] },
  { git: ['switch', '-c', 'scanners'] },
  edit('vlans.yaml', 'vlans:\n  - id: 10\n    name: Corporate\n  - id: 20\n    name: Handhelds\n  - id: 30\n    name: Voice\n'),
  { git: ['commit', '-am', 'Scanners are handhelds now'] },
  { git: ['switch', 'main'] },
  edit('vlans.yaml', 'vlans:\n  - id: 10\n    name: Corporate\n  - id: 20\n    name: RF-Scanners\n  - id: 30\n    name: Voice\n'),
  { git: ['commit', '-am', 'Clarify scanner VLAN'] },
  { git: ['merge', 'scanners'] },
  { git: ['status'] },
  { git: ['commit', '-m', 'try'] },
  edit('vlans.yaml', 'vlans:\n  - id: 10\n    name: Corporate\n  - id: 20\n    name: Handhelds\n  - id: 30\n    name: Voice\n'),
  { git: ['add', 'vlans.yaml'] },
  { git: ['status'] },
  { git: ['commit', '--no-edit'] },
  { git: ['branch'] },
  { git: ['log', '--oneline', '-3'], realExtra: ['--decorate'] },
  { git: ['merge', 'scanners'] },
]);

const DANA = { name: 'Dana Ricci', email: 'dana.ricci@halcyon-freight.example' };
const MARCO = { name: 'Marco Bellini', email: 'marco.bellini@halcyon-freight.example' };
scenario('remotes: clone, rejected push, pull, push, upstream', [
  { server: { url: 'configs.git', files: { 'sites.yaml': 'sites:\n  - MXP\n  - LIN\n' }, who: DANA } },
  { git: ['clone', 'URL:configs.git'] },
  { cd: 'configs' },
  { git: ['status'] },
  { git: ['log', '--oneline'], realExtra: ['--decorate'] },
  { teammate: { url: 'configs.git', write: { 'owners.txt': 'MXP: Dana\n' }, message: 'Add site owners', who: MARCO } },
  { write: { 'configs/sites.yaml': 'sites:\n  - MXP\n  - LIN\n  - BGY\n' } },
  { git: ['commit', '-am', 'Add BGY'] },
  { git: ['status'] },
  { git: ['push'] },
  { git: ['pull'] },
  { git: ['status'] },
  { git: ['push'] },
  { git: ['switch', '-c', 'add-trn'] },
  { git: ['push'] },
  { git: ['push', '-u', 'origin', 'add-trn'] },
  { git: ['status'] },
  { git: ['branch', '-a'] },
  { git: ['remote', '-v'] },
]);

// Snapshot for the Python checks.
{
  const w = new GitWorld();
  w.server('https://git.halcyon-freight.example/netops/configs.git', { 'a.txt': 'x\n' });
  const files = {};
  w.cloneInto(files, 'configs', 'https://git.halcyon-freight.example/netops/configs.git');
  const snap = snapshot(GitWorld.from(JSON.parse(JSON.stringify(w))));
  ok(snap.repos.configs.branch === 'main' && snap.repos.configs.log.length === 1 && files['configs/a.txt'] === 'x\n', 'set-up clone and JSON round trip');
  const refused = w.run(['rebase', 'main'], { files, cwd: 'configs' });
  ok(refused.code !== 0 && /not simulated/.test(refused.out), 'unsupported commands are refused clearly');
}
if (recording) { fs.writeFileSync(FIXTURE, JSON.stringify(fixture, null, 1) + '\n'); console.log(`  recorded ${FIXTURE}`); }
console.log(`Git simulator tests passed (${passed} checks).`);
