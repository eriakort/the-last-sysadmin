// Unit tests for the lab shell (no Python needed: python and http are stubbed).
'use strict';
const assert = require('node:assert/strict');
const { LabShell, tokenize, parse } = require('./auto-shell.js');
const { GitWorld, unifiedHunks } = require('./git-sim.js');

(async () => {
  let n = 0;
  const t = (c, m) => { assert.ok(c, m); n++; };
  const words = s => tokenize(s, { HOME: '/home/netops', KEY: 'k1' }).map(x => x.v);
  assert.deepEqual(words(`echo "Bearer $KEY" '$KEY' a\\ b`), ['echo', 'Bearer k1', '$KEY', 'a b']); n++;
  assert.deepEqual(parse('git add . && git commit -m "x y"; ls', {}).map(c => [c.join, c.argv]), [[null, ['git', 'add', '.']], ['&&', ['git', 'commit', '-m', 'x y']], [';', ['ls']]]); n++;
  assert.deepEqual(parse('cat a | grep b', {}).map(c => c.stages.map(s => s.argv)), [[['cat', 'a'], ['grep', 'b']]]); n++;
  assert.throws(() => parse('cat a |', {}), /unexpected token/); n++;

  const out = [];
  const calls = [];
  const ws = { files: { 'hello.py': 'print("hi")\n', 'data/sites.yaml': 'a: 1\n' }, env: { MERAKI_DASHBOARD_API_KEY: 'abc' }, cwd: '' };
  const git = new GitWorld();
  const sh = new LabShell(ws, {
    git, unifiedHunks, libraries: ['requests 2.33.1'], pythonVersion: '3.14.2',
    print: (text, cls) => out.push([cls || 'out', text]),
    python: async spec => { calls.push(spec); return { code: 0 }; },
    http: async req => { calls.push(req); return { status: 200, reason: 'OK', headers: { 'Content-Type': 'application/json' }, body: '{"ok": true}' }; },
  });
  const run = async line => { out.length = 0; const code = await sh.exec(line); return { code, text: out.map(o => o[1]).join('\n'), errs: out.filter(o => o[0] === 'err').map(o => o[1]).join('\n') }; };

  t((await run('ls')).text === 'data/  hello.py', 'ls marks directories');
  t((await run('cd data && pwd')).text === '/home/netops/lab/data', 'cd and pwd');
  t((await run('cat sites.yaml')).text === 'a: 1', 'cat relative to cwd');
  t((await run('cd ..')).code === 0 && ws.cwd === '', 'cd ..');
  t((await run('cd ../..')).code === 1, 'cannot leave the lab');
  await run('echo "token=$MERAKI_DASHBOARD_API_KEY" > note.txt');
  t(ws.files['note.txt'] === 'token=abc\n', 'echo with redirect and expansion');
  await run('echo more >> note.txt');
  t(ws.files['note.txt'] === 'token=abc\nmore\n', 'append redirect');
  t((await run('cat note.txt | grep token')).text === 'token=abc', 'pipe cat into grep');
  t((await run('grep -in TOKEN note.txt')).text === '1:token=abc', 'grep -in on file');
  t((await run('cat note.txt | grep -vc token')).text === '1', 'grep -vc counts non-matching lines');
  t((await run('cat note.txt | wc -l')).text === '2', 'pipe into wc -l');
  t((await run('cat note.txt | grep missing')).code === 1, 'grep returns 1 when no lines match');
  t((await run('curl -s https://api.meraki.com/api/v1/organizations | grep -F "ok"')).text === '{"ok": true}', 'pipe curl into grep -F');
  t((await run('frobnicate')).code === 127, 'unknown command');
  t(/cannot run in a browser/.test((await run('ansible-playbook site.yml')).errs), 'ansible refused with a reason');
  t(/not available in this lab/.test((await run('pip install meraki')).errs), 'pip install refused');
  await run('python hello.py one two');
  t(calls.at(-1).file === 'hello.py' && calls.at(-1).argv.join() === 'one,two', 'python runs a file');
  t((await run('python missing.py')).code === 2, 'python on a missing file');
  await run('python -m unittest -v');
  t(calls.at(-1).module === 'unittest' && calls.at(-1).argv[0] === '-v', 'python -m');
  await run(`curl -s -H "Authorization: Bearer $MERAKI_DASHBOARD_API_KEY" https://api.meraki.com/api/v1/organizations`);
  t(calls.at(-1).method === 'GET' && calls.at(-1).headers.Authorization === 'Bearer abc', 'curl GET with header');
  await run(`curl -d '{"a":1}' https://api.halcyon-freight.example/api/v2/sites`);
  t(calls.at(-1).method === 'POST' && calls.at(-1).headers['Content-Type'] === 'application/x-www-form-urlencoded', 'curl -d sends form content type, like real curl');
  await run(`curl --json '{"a":1}' https://api.halcyon-freight.example/api/v2/sites`);
  t(calls.at(-1).headers['Content-Type'] === 'application/json' && calls.at(-1).headers.Accept === 'application/json', 'curl --json');
  await run('curl -u automation:pw https://edge-rtr1.halcyon-freight.example/restconf/data');
  t(calls.at(-1).headers.Authorization === 'Basic ' + Buffer.from('automation:pw').toString('base64'), 'curl -u basic auth');
  t(/HTTP\/1\.1 200 OK/.test((await run('curl -i https://webexapis.com/v1/rooms')).text), 'curl -i shows the status line');
  t(/not simulated/.test((await run('curl --digest https://x.example')).errs), 'unsupported curl option refused');
  await run('git init');
  t(git.repos[''] !== undefined, 'git init through the shell');
  t(/Untracked files/.test((await run('git status')).text), 'git status through the shell');
  t((await run('ls -a')).text.startsWith('.git'), 'ls -a shows .git in a repository');
  await run('echo a > a.txt'); await run('echo b > b.txt');
  t((await run('diff -u a.txt b.txt')).text.split('\n').slice(0, 2).join('|') === '--- a.txt|+++ b.txt', 'diff -u');
  await run('printf "secrets.env\\n__pycache__/\\n" > .gitignore');
  t(ws.files['.gitignore'] === 'secrets.env\n__pycache__/\n', 'printf with escapes writes exact text: ' + JSON.stringify(ws.files['.gitignore']));
  await run("printf '%s=%d' TIMEOUT 30 > cfg.txt");
  t(ws.files['cfg.txt'] === 'TIMEOUT=30', 'printf %s and %d without a trailing newline: ' + JSON.stringify(ws.files['cfg.txt']));
  t((await run('printf "a\\tb\\n"')).text === 'a\tb', 'printf to the terminal');
  console.log(`Lab shell tests passed (${n} checks).`);
})().catch(e => { console.error(e); process.exit(1); });
