// Unit tests for Automation Coach diagnostics, curl reconstruction, and Sandbox presets.
'use strict';
const assert = require('node:assert/strict');
const { diagnoseAutomationError, buildCurlCommand, SANDBOX_PRESETS, AUTOMATION_PATTERNS } = require('./auto-coach.js');
const { keys } = require('./lab-files.js');

let n = 0;
const t = (cond, msg) => { assert.ok(cond, msg); n++; };

// 1. Diagnostics
t(diagnoseAutomationError('ls: cannot access foo: No such file or directory') === null, 'ignores generic file typo');
t(diagnoseAutomationError("ModuleNotFoundError: No module named 'meraki'").category === 'python', 'explains missing Cisco SDK');
t(diagnoseAutomationError('IndentationError: expected an indented block').category === 'syntax', 'diagnoses indentation error');
t(diagnoseAutomationError('json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)', { requests: [{ status: 204 }] }).action.tab === 'api', 'links JSONDecodeError to API traffic');
t(diagnoseAutomationError('yaml.scanner.ScannerError: mapping values are not allowed here').category === 'parsing', 'diagnoses YAML syntax');
t(diagnoseAutomationError('xml.etree.ElementTree.ParseError: mismatched tag').category === 'parsing', 'diagnoses XML syntax');
t(diagnoseAutomationError("KeyError: 'Token'").category === 'python', 'diagnoses KeyError');
t(diagnoseAutomationError('401 Unauthorized', { requests: [{ status: 401 }] }).title.includes('401'), 'diagnoses HTTP 401');
t(diagnoseAutomationError('406 Not Acceptable').title.includes('406'), 'diagnoses RESTCONF 406');
t(diagnoseAutomationError('415 Unsupported Media Type').title.includes('415'), 'diagnoses 415');
t(diagnoseAutomationError('429 Too Many Requests').category === 'rate-limit', 'diagnoses 429');
t(diagnoseAutomationError('fatal: not a git repository (or any of the parent directories): .git').action.cmd === 'ls -a', 'diagnoses git non-repo');
t(diagnoseAutomationError('! [rejected] main -> main (non-fast-forward)').action.cmd === 'git pull', 'diagnoses rejected push');
t(diagnoseAutomationError('CONFLICT (content): Merge conflict in hosts.yml\nAutomatic merge failed; fix conflicts and then commit the result.').category === 'git', 'diagnoses merge conflict');
t(diagnoseAutomationError('You are in \'detached HEAD\' state.').category === 'git', 'diagnoses detached HEAD');
t(diagnoseAutomationError('api.example.com is outside this lab').category === 'network', 'diagnoses OutsideLab');
t(diagnoseAutomationError('{"error": "token_expired"}').category === 'auth', 'diagnoses OAuth token expiry');
t(diagnoseAutomationError('{"jsonrpc": "2.0", "error": {"code": -32002, "message": "Unknown port"}}').category === 'rpc', 'diagnoses JSON-RPC error envelope');

// 2. curl command reconstruction
const cmd = buildCurlCommand({
  method: 'POST',
  url: 'https://edge-rtr1.halcyon-freight.example/restconf/data/Cisco-IOS-XE-native:native/hostname',
  headers: { Authorization: 'Basic dXNlcjpwdw==', 'Content-Type': 'application/yang-data+json', 'User-Agent': 'python-requests/2.33.1' },
  body: '{"Cisco-IOS-XE-native:hostname":"edge-rtr2"}',
});
t(cmd.includes('curl -i -X POST'), 'curl includes method');
t(!cmd.includes('User-Agent'), 'curl omits User-Agent boilerplate');
t(cmd.includes('application/yang-data+json'), 'curl preserves headers');
t(cmd.includes('edge-rtr2'), 'curl preserves body');

// 3. Sandbox presets well formed
assert.ok(SANDBOX_PRESETS.length >= 4, 'at least 4 sandbox presets'); n++;
const ids = new Set();
for (const p of SANDBOX_PRESETS) {
  assert.ok(!ids.has(p.id), 'unique preset id ' + p.id); ids.add(p.id);
  assert.ok(p.name && p.summary && p.open && p.files[p.open] !== undefined, `${p.id} has open starter file`);
  assert.ok(Array.isArray(p.starters) && p.starters.length >= 2, `${p.id} has starter commands`);
  n++;
}

// 4. Automation pattern cheatsheet library well formed
assert.ok(Array.isArray(AUTOMATION_PATTERNS) && AUTOMATION_PATTERNS.length >= 8, 'at least 8 automation patterns'); n++;
const pIds = new Set();
for (const p of AUTOMATION_PATTERNS) {
  assert.ok(!pIds.has(p.id), 'unique pattern id ' + p.id); pIds.add(p.id);
  assert.ok(p.category && p.title && p.code && p.note, `${p.id} has required fields`);
  assert.ok(['python', 'curl', 'git'].includes(p.kind), `${p.id} has valid kind`);
  n++;
}

console.log(`Automation coach tests passed (${n} checks).`);
