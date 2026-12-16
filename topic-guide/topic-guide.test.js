#!/usr/bin/env node
'use strict';
// Topic guide checks: note structure, mission coverage (every campaign mission of
// every workspace has at least one topic, and every link rule matches a mission),
// question-style search, rendering safety, and a fresh mission index.
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const G = require('./topic-guide.js');
const { missionIndex } = require('../tools/build-topic-guide.js');

// TG_ONLY=automation,linux checks only those workspaces (useful while writing notes).
const TRACKS = (process.env.TG_ONLY || 'automation,linux,sql,network,aisec').split(',');
const M = missionIndex();
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

for (const t of TRACKS) G.register(t, require(path.join(__dirname, `topics-${t}.js`)));
G.registerMissions(M);

// ---------- structure ----------
const seen = new Set();
const TEXT = ['what', 'how', 'steps', 'why'];
const text = v => Array.isArray(v) ? v.join('\n') : String(v || '');
for (const t of G.allTopics()) {
  const where = `${t.track}/${t.id}`;
  ok(/^[a-z0-9-]+$/.test(t.id) && !seen.has(t.id), `${where}: id must be unique kebab-case`); seen.add(t.id);
  for (const f of ['title', 'summary', 'group']) ok(typeof t[f] === 'string' && t[f].trim().length > 1, `${where}: needs ${f}`);
  ok(t.summary.length <= 140, `${where}: summary should be one short line (${t.summary.length} chars)`);
  for (const f of TEXT) ok(text(t[f]).trim().length > 20, `${where}: "${f}" is missing or too short`);
  for (const f of TEXT) ok((text(t[f]).match(/^```/gm) || []).length % 2 === 0, `${where}: unbalanced code fence in ${f}`);
  ok(Array.isArray(t.pitfalls) && t.pitfalls.length >= 2, `${where}: needs at least two pitfalls`);
  ok(Array.isArray(t.keywords) && t.keywords.length >= 3, `${where}: needs keywords`);
  ok(Array.isArray(t.sources) && t.sources.length >= 1, `${where}: needs at least one source`);
  for (const s of t.sources || []) ok(/^https:\/\/[^\s]+$/.test(s.url) && s.title, `${where}: bad source ${JSON.stringify(s)}`);
  for (const r of t.related || []) ok(G.findTopic(r) && G.findTopic(r).track === t.track && r !== t.id, `${where}: related topic "${r}" does not exist in ${t.track}`);
  ok(Array.isArray(t.links) && t.links.length, `${where}: needs mission links`);
  for (const rule of t.links || []) {
    ok(/^(id:|~|ch:|lvl:)/.test(rule), `${where}: unknown link rule "${rule}"`);
    ok(M[t.track].some(m => G.matchRule(rule, m)), `${where}: link rule "${rule}" matches no ${t.track} mission`);
  }
}

// ---------- coverage ----------
for (const t of TRACKS) {
  const missing = M[t].filter(m => !G.topicsForMission(t, m.id, M, m.ch).length);
  ok(!missing.length, `${t}: ${missing.length} missions have no topic: ${missing.slice(0, 12).map(m => m.id).join(', ')}`);
  console.log(`  ✓ ${t}: ${(G.allTopics().filter(x => x.track === t)).length} topics cover all ${M[t].length} missions`);
}

// ---------- search ----------
const QUESTIONS = {
  aisec: [
    ['What is token passthrough?', 'aisec-token-passthrough'],
    ['how do I detect a rug pull', 'aisec-rug-pull'],
    ['why does NOT field=x return events without the field', 'aisec-spl-basics'],
    ['how does indirect prompt injection work', 'aisec-prompt-injection'],
    ['what is a confused deputy', 'aisec-confused-deputy'],
    ['how do I hash a tool definition with sha256', 'aisec-tool-hash'],
    ['count(eval()) per trace_id', 'aisec-spl-stats'],
    ['why escape the closing tag in untrusted telemetry', 'aisec-prompt-isolation'],
    ['what is the override rate', 'aisec-calibration'],
    ['python spawned /bin/sh sysmon event id 1', 'aisec-stdio-injection'],
    ['when can the triage worker auto-contain', 'aisec-action-gates'],
    ['why is isinstance(True, int) a problem when validating confidence', 'aisec-structured-output'],
  ],
  automation: [
    ['How do I read all the pages of results from the Meraki API?', 'auto-pagination'],
    ['What does 429 too many requests mean?', 'auto-rate-limit'],
    ['how does a webhook signature work', 'auto-webhooks'],
    ['Why do I need YANG?', 'auto-yang'],
    ['what does terraform plan -/+ mean', 'auto-terraform'],
    ['how can I resolve a merge conflict', 'auto-git-branches'],
    ['why was my git push rejected', 'auto-git-remotes'],
    ['how do I keep my API key out of git', 'auto-secrets'],
    ['RESTCONF PATCH', 'auto-restconf'],
    ['what port does NETCONF use', 'auto-netconf'],
    ['what is the MVC pattern in Python', 'auto-oop-mvc'],
    ['Cisco Modeling Labs and dial-out telemetry', 'auto-cml-telemetry'],
    ['CUCM AXL vs UDS and DevNet Sandbox', 'auto-cisco-apis'],
    ['OpenAPI openapi.yaml OAuth 2.0 client_credentials token', 'auto-openapi-oauth'],
    ['JSON-RPC 2.0 batch method params id', 'auto-rpc'],
  ],
  linux: [
    ['What does chmod 755 do?', 'lx-permissions'],
    ['How do I give a user sudo rights?', 'lx-sudo'],
    ['disk is full but du shows less', 'lx-find-disk'],
    ['how does cron work', 'lx-cron'],
    ['why did the service die out of memory', 'lx-oom'],
    ['how do I make a mount survive a reboot', 'lx-mounts'],
    ['which process holds port 8080', 'lx-lsof'],
    ['what is a systemd timer', 'lx-units-timers'],
    ['no space left on device but df shows free space inodes', 'lx-inodes'],
    ['how do I block an ip with ufw', 'lx-firewall'],
  ],
  sql: [
    ['What is the difference between WHERE and HAVING?', 'sql-aggregates'],
    ['why does NOT IN return no rows', 'sql-null'],
    ['How do I read an EXPLAIN plan?', 'sql-explain'],
    ['why is my index not used with lower(email)', 'sql-indexes'],
    ['how does row level security work', 'sql-rls'],
    ['what is an orphaned user', 'ms-logins-users'],
    ['the transaction log is full', 'ms-recovery-models'],
    ['how do I restore to a point in time with STOPAT', 'ms-restore'],
    ['insert or update if it exists', 'sql-upsert'],
    ['duplicate key after loading data sequence', 'sql-sequences'],
  ],
  network: [
    ['Why is my OSPF neighbor stuck?', 'net-ospf'],
    ['What does a default gateway do?', 'net-default-gateway'],
    ['how do I add a VLAN to a trunk', 'net-trunks'],
    ['what is the implicit deny in an ACL', 'net-acls'],
    ['how does PAT overload work', 'net-nat'],
    ['why do I need ip helper-address', 'net-dhcp'],
    ['what is BPDU guard', 'net-stp'],
    ['how do I stop a BGP route leak', 'net-bgp-policy'],
    ['HSRP preempt', 'net-fhrp'],
    ['recursive routing GRE tunnel', 'net-gre-dmvpn'],
    ['what is a vlan', 'net-vlans'],
    ['what is nat', 'net-nat'],
  ],
};
for (const [track, cases] of Object.entries(QUESTIONS).filter(([k]) => TRACKS.includes(k))) {
  const list = G.allTopics().filter(t => t.track === track);
  for (const [q, want] of cases) {
    const top = G.search(list, q).slice(0, 3).map(t => t.id);
    ok(top.includes(want), `${track}: "${q}" should find ${want} in the top 3, got ${top.join(', ') || 'nothing'}`);
  }
}
ok(G.search(G.allTopics(), 'how does this work?').length === 0, 'a question with no subject words matches nothing');
ok(G.tokens('What does chmod do?').join(' ') === 'chmod', 'question words are ignored');

// ---------- rendering ----------
const html = G.renderText(['<script>alert(1)</script> `<b>` **x**', '- <i>', '```', '<tag>', '```']);
ok(!/<script|<i>|<tag>/i.test(html) && /&lt;script&gt;/i.test(html), 'renderText escapes HTML');

// ---------- mission index ----------
execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build-topic-guide.js'), '--check'], { stdio: 'pipe' });
checks++;

console.log(`Topic guide tests passed (${checks} checks).`);
