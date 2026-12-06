// CCNA 200-301 curriculum, simulator, and blueprint UI regression tests.
const { ccnaChapters } = require('./ccna-chapters');
const { startMission } = require('./net-mission');
const {
  createCCNAInterface,
  CCNA_VERSIONS,
  CCNA_DRILLS,
  V2_DOMAIN_MAP,
  NETWORK_TIER_NOTES,
  domainKeyFor,
  drillDomainFor,
  computeReadiness
} = require('./ccna-interface');

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const run = (api, device, commands) => { api.on(device); for (const command of commands) { const result = api.run(command); if (result.code !== 0) throw new Error(device + '$ ' + command + ': ' + result.out); } };

// 1. Existing CCNA-020 and CCNA-021 checks
const dns = ccnaChapters.find(m => m.id === 'ccna-dns-resolution');
assert(dns && dns.ticket.id === 'CCNA-020' && dns.domain === '4.0 IP Services', 'DNS lab metadata is missing');
const dnsLab = startMission(dns);
assert(!dnsLab.done(), 'DNS lab should begin unresolved');
run(dnsLab, 'r1', ['enable', 'configure terminal', 'ip name-server 10.0.10.53', 'end']);
assert(dnsLab.results().every(x => x.ok), 'DNS resolver correction should resolve the portal and preserve reachability: ' + dnsLab.status());
console.log('  ✓ CCNA-020 restores internal DNS resolution');

const acl = ccnaChapters.find(m => m.id === 'ccna-edge-acl-service-policy');
assert(acl && acl.ticket.id === 'CCNA-021' && acl.domain === '5.0 Security Fundamentals', 'ACL lab metadata is missing');
const aclLab = startMission(acl);
assert(!aclLab.done(), 'ACL lab should begin unresolved');
run(aclLab, 'r1', [
  'enable', 'configure terminal', 'ip access-list extended SERVER-EDGE',
  '10 permit tcp any host 10.0.20.10 eq 443',
  '20 deny tcp any host 10.0.20.10 eq 23',
  '30 permit icmp any host 10.0.20.10',
  'exit', 'interface eth0', 'ip access-group SERVER-EDGE in', 'end'
]);
assert(aclLab.results().every(x => x.ok), 'ACL should block Telnet and preserve ICMP: ' + aclLab.status());
console.log('  ✓ CCNA-021 enforces least-privilege server access');

// 2. Domain alignment & new CCNA-022..025 coverage
const seenIds = new Set(), seenTickets = new Set();
for (const m of ccnaChapters) {
  assert(m.id && !seenIds.has(m.id), 'Duplicate or missing mission id: ' + m.id);
  seenIds.add(m.id);
  assert(m.ticket && m.ticket.id && !seenTickets.has(m.ticket.id), 'Duplicate or missing ticket id: ' + m.id);
  seenTickets.add(m.ticket && m.ticket.id);
}
for (const serviceId of ['ccna-dhcp-relay', 'ccna-ntp-time-synchronization', 'ccna-centralized-syslog', 'ccna-dns-resolution', 'ccna-nat-overload-egress']) {
  const mission = ccnaChapters.find(m => m.id === serviceId);
  assert(mission && mission.domain === '4.0 IP Services', serviceId + ' must belong to 4.0 IP Services');
}

const ipv6Route = startMission(ccnaChapters.find(m => m.id === 'ccna-ipv6-static-route'));
assert(!ipv6Route.done(), 'CCNA-022 should begin unresolved');
run(ipv6Route, 'r1', ['enable', 'configure terminal', 'ipv6 route 2001:db8:20::/64 2001:db8:12::2', 'end']);
assert(ipv6Route.done(), 'CCNA-022 IPv6 static route should restore reachability');
console.log('  ✓ CCNA-022 configures IPv6 static routing');

const natLab = startMission(ccnaChapters.find(m => m.id === 'ccna-nat-overload-egress'));
assert(!natLab.done(), 'CCNA-023 should begin unresolved');
run(natLab, 'r1', ['enable', 'configure terminal', 'access-list 1 permit 10.10.0.0 0.0.0.255', 'interface eth0', 'ip nat inside', 'interface eth1', 'ip nat outside', 'exit', 'ip nat inside source list 1 interface eth1 overload', 'end']);
assert(natLab.done(), 'CCNA-023 PAT masquerade should enable external reachability');
console.log('  ✓ CCNA-023 enables outbound PAT');

const vlsmLab = startMission(ccnaChapters.find(m => m.id === 'ccna-subnet-vlsm-gateway'));
assert(!vlsmLab.done(), 'CCNA-024 should begin unresolved');
run(vlsmLab, 'h1', ['ip addr del 172.16.10.130/25 dev eth0', 'ip addr add 172.16.10.20/25 dev eth0']);
assert(vlsmLab.done(), 'CCNA-024 should resolve /25 boundary mismatch');
console.log('  ✓ CCNA-024 resolves /25 subnet mismatch');

const autoLab = startMission(ccnaChapters.find(m => m.id === 'ccna-automation-baseline'));
assert(!autoLab.done(), 'CCNA-025 should begin unresolved');
run(autoLab, 'r2', ['enable', 'configure terminal', 'router ospf 10', 'router-id 2.2.2.2', 'network 10.12.0.0 0.0.0.3 area 0', 'network 10.2.0.0 0.0.0.255 area 0', 'passive-interface eth0', 'end', 'write memory']);
run(autoLab, 'r1', ['enable', 'configure terminal', 'router ospf 10', 'router-id 1.1.1.1', 'network 10.12.0.0 0.0.0.3 area 0', 'network 10.1.0.0 0.0.0.255 area 0', 'passive-interface eth0', 'exit', 'ntp server 10.2.0.10', 'logging host 10.2.0.10', 'end', 'write memory']);
assert(autoLab.done(), 'CCNA-025 automation baseline should establish OSPF, NTP, Syslog, and reachability');
console.log('  ✓ CCNA-025 deploys standardized OSPF, NTP & Syslog baseline');

for (const newId of [
  'ccna-intervlan-svi-routing',
  'ccna-floating-static-route',
  'ccna-ssh-management-hardening',
  'ccna-storm-control-access',
  'ccna-automation-drift-remediation',
  'ccna-restconf-json-api',
  'ccna-speed-duplex-link-recovery',
  'ccna-tcp-udp-vlsm-connectivity',
  'ccna-aaa-tacacs-local-fallback'
]) {
  const m = ccnaChapters.find(x => x.id === newId);
  assert(m, 'Missing new CCNA lab: ' + newId);
  const lab = startMission(m);
  assert(!lab.done(), m.ticket.id + ' should begin unresolved');
  for (const [dev, cmd] of m.solution) {
    lab.on(dev);
    const res = lab.run(cmd);
    assert(res && (res.code === 0 || cmd.startsWith('ping ')), m.ticket.id + ' solution failed on ' + dev + '$ ' + cmd + ': ' + (res && res.out));
  }
  const failedChecks = lab.results().filter(x => !x.ok).map(x => x.spec.type + ': ' + x.reason).join('; ');
  assert(lab.done(), m.ticket.id + ' failed checks: ' + failedChecks);
  console.log('  ✓ ' + m.ticket.id + ' (' + m.id + ') verified');
}
assert(ccnaChapters.length === 68, 'Expected 68 CCNA labs, got ' + ccnaChapters.length);

// 3. Exam blueprint weights, drills, and UI rendering logic
for (const ver of ['v1.1', 'v2.0']) {
  const spec = CCNA_VERSIONS[ver];
  const weightSum = spec.domains.reduce((sum, d) => sum + d.weight, 0);
  assert(weightSum === 100, ver + ' domain weights must sum to 100, got ' + weightSum);
  for (const d of spec.domains) {
    assert(typeof d.summary === 'string' && d.summary.length > 60, ver + ' domain ' + d.id + ' missing summary notes');
    assert(typeof d.studyUrl === 'string' && d.studyUrl.startsWith('https://'), ver + ' domain ' + d.id + ' missing https studyUrl');
    assert(typeof d.studyLabel === 'string' && d.studyLabel.length > 5, ver + ' domain ' + d.id + ' missing studyLabel');
  }
  const validIds = new Set(spec.domains.map(d => d.id));
  for (const m of ccnaChapters) {
    if (ver === 'v2.0') {
      assert(Object.prototype.hasOwnProperty.call(V2_DOMAIN_MAP, m.id), m.ticket.id + ' (' + m.id + ') missing explicit V2_DOMAIN_MAP entry');
    }
    assert(validIds.has(domainKeyFor(m, ver)), m.id + ' mapped to invalid ' + ver + ' domain');
  }
  const summary = computeReadiness(ccnaChapters, {}, {}, ver);
  assert(summary.groups.every(g => g.labsTotal > 0 && g.drillsTotal > 0), ver + ' every domain must have at least 1 lab and 1 drill');
  assert(summary.weightedPct === 0, ver + ' empty progress should yield 0% weighted readiness');
}
for (const tid of ['t1', 't2', 't3', 't4', 't5']) {
  const tn = NETWORK_TIER_NOTES[tid];
  assert(tn && typeof tn.summary === 'string' && tn.summary.length > 60, 'Network Sysadmin tier ' + tid + ' missing summary notes');
  assert(tn && typeof tn.studyUrl === 'string' && tn.studyUrl.startsWith('https://') && tn.studyLabel, 'Network Sysadmin tier ' + tid + ' missing studyUrl/studyLabel');
}
for (const d of CCNA_DRILLS) {
  assert(d.id && Array.isArray(d.options) && d.options.length >= 2, 'Drill ' + d.id + ' requires options');
  assert(Number.isInteger(d.answer) && d.answer >= 0 && d.answer < d.options.length, 'Drill ' + d.id + ' has out-of-range answer index');
  assert(CCNA_VERSIONS['v1.1'].domains.some(x => x.id === drillDomainFor(d, 'v1.1')), 'Invalid v1 domain on ' + d.id);
  assert(CCNA_VERSIONS['v2.0'].domains.some(x => x.id === drillDomainFor(d, 'v2.0')), 'Invalid v2 domain on ' + d.id);
}

const fullDone = Object.fromEntries(ccnaChapters.map(m => [m.id, true]));
const fullDrills = Object.fromEntries(CCNA_DRILLS.map(d => [d.id, { correct: true, selected: d.answer }]));
assert(computeReadiness(ccnaChapters, fullDone, fullDrills, 'v1.1').weightedPct === 100, 'Full v1.1 completion must equal 100%');
assert(computeReadiness(ccnaChapters, fullDone, fullDrills, 'v2.0').weightedPct === 100, 'Full v2.0 completion must equal 100%');
console.log('  ✓ v1.1 (6-domain) and v2.0 (5-domain) blueprints, weights & drills validated');

// 4. Headless UI interaction test for createCCNAInterface
function makeMockEl() {
  const listeners = {};
  let cachedBySel = {};
  return {
    _html: '',
    listeners,
    dataset: {},
    value: 'all',
    set innerHTML(val) { this._html = String(val); cachedBySel = {}; },
    get innerHTML() { return this._html; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    querySelector(sel) {
      if (sel.startsWith('#')) {
        const id = sel.slice(1);
        return this._html.includes(`id="${id}"`) ? (cachedBySel[sel] = cachedBySel[sel] || makeMockEl()) : null;
      }
      return null;
    },
    querySelectorAll(sel) {
      if (cachedBySel[sel]) return cachedBySel[sel];
      const out = [];
      if (sel === '[data-drill-pick]') {
        const re = /data-drill-pick="([^"]+)"/g;
        let m;
        while ((m = re.exec(this._html))) {
          const el = makeMockEl();
          el.dataset.drillPick = m[1];
          out.push(el);
        }
      } else if (sel === '[data-ccna-ver]') {
        const re = /data-ccna-ver="([^"]+)"\s+data-ccna-rerender="([^"]+)"/g;
        let m;
        while ((m = re.exec(this._html))) {
          const el = makeMockEl();
          el.dataset.ccnaVer = m[1];
          el.dataset.ccnaRerender = m[2];
          out.push(el);
        }
      }
      cachedBySel[sel] = out;
      return out;
    }
  };
}

const dom = { '#overview': makeMockEl(), '#ccnaDomainsView': makeMockEl(), '#ccnaLabsView': makeMockEl() };
const prog = { xp: 0, done: {}, ccnaVersion: 'v1.1', ccnaDrills: {} };
let saveCalls = 0, lastView = null, loadedIndex = -1;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ui = createCCNAInterface(ccnaChapters, prog, esc, () => 'Apprentice', i => { loadedIndex = i; }, v => { lastView = v; }, sel => dom[sel] || null, () => { saveCalls++; });

ui.renderCCNADashboard();
assert(dom['#overview']._html.includes('CCNA Learning Centre'), 'Dashboard must render CCNA Learning Centre heading');
assert(dom['#overview']._html.includes('Weighted exam readiness'), 'Dashboard must render weighted exam readiness card');

const pickButtons = dom['#overview'].querySelectorAll('[data-drill-pick]');
assert(pickButtons.length >= 2, 'Dashboard must render drill choices');
const firstCorrectBtn = pickButtons.find(b => b.dataset.drillPick.endsWith(':' + CCNA_DRILLS[0].answer));
firstCorrectBtn.listeners.click[0]();
assert(prog.xp === 25 && prog.ccnaDrills[CCNA_DRILLS[0].id].correct === true, 'Correct drill answer must award 25 XP and persist result');
const prevSaves = saveCalls;
dom['#overview'].querySelectorAll('[data-drill-pick]').find(b => b.dataset.drillPick.endsWith(':' + CCNA_DRILLS[0].answer)).listeners.click[0]();
assert(prog.xp === 25 && saveCalls === prevSaves + 1, 'Re-answering the same correct drill must not double-award XP');

ui.renderCCNADomains();
assert(dom['#ccnaDomainsView']._html.includes('Network Fundamentals'), 'v1.1 domains view must include Network Fundamentals');
assert(dom['#ccnaDomainsView']._html.includes('Domain study notes') && dom['#ccnaDomainsView']._html.includes('In-depth study:'), 'Domains view must render summary notes and study link');
const v2Btn = dom['#ccnaDomainsView'].querySelectorAll('[data-ccna-ver]').find(b => b.dataset.ccnaVer === 'v2.0');
v2Btn.listeners.click[0]();
assert(prog.ccnaVersion === 'v2.0', 'Clicking v2.0 toggle must switch active blueprint version');
assert(dom['#ccnaDomainsView']._html.includes('Network Infrastructure and Connectivity'), 'v2.0 domains view must render v2.0 domain names');
assert(dom['#ccnaDomainsView']._html.includes('Domain study notes') && dom['#ccnaDomainsView']._html.includes('https://'), 'v2.0 domains view must render study notes and link');

ui.renderCCNALabs();
const missionCardCount = (dom['#ccnaLabsView']._html.match(/data-ccna-mission="/g) || []).length;
assert(missionCardCount === ccnaChapters.length, 'Labs view should list all ' + ccnaChapters.length + ' CCNA labs');
assert(loadedIndex === -1 && lastView === null, 'No unintended navigation during initial filter test');
console.log('  ✓ CCNA dashboard, domains, labs, version switch & drill grading work cleanly');
console.log('CCNA 200-301 curriculum, simulator, and blueprint UI tests passed.');

