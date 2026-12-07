'use strict';

// Guards the CCNA v1.1 4.0 IP Services dual-stack balance.
// Before track-quiz-bank-ip-services-v6.js the domain held 34 questions and not one
// of them exercised IPv6, so a candidate could pass IP Services on IPv4 knowledge alone.
// This test fails if the IPv6 siblings are removed or stop covering a service.

const assert = require('assert');

function load(file) {
  require('./' + file);
}

load('track-quiz-bank-core.js');
load('track-quiz-bank-expansion.js');
load('track-quiz-bank-ccna-v2.js');
load('track-quiz-bank-ip-services-v6.js');

const bank = ((globalThis.TRACK_QUIZ_BANKS || {}).ccna) || [];
assert(Array.isArray(bank) && bank.length > 200, 'CCNA bank did not load (got ' + bank.length + ' questions)');

const IP_SERVICES = '4.0 IP Services';
const textOf = (q) => [q.q, q.code, q.topic, q.command, q.because, (q.options || []).join(' ')]
  .filter(Boolean)
  .join(' ');
const mentionsV6 = (q) => /ipv6|2001:db8|::|ip6\.arpa|dhcpv6|icmpv6|slaac|nat64|nptv6/i.test(textOf(q));

const domain = bank.filter((q) => q.domain === IP_SERVICES);
const v6 = domain.filter((q) => q.stack === 'v6');

// 1. The IPv6 counterparts exist at all.
assert.strictEqual(v6.length, 10, 'expected 10 IPv6 IP Services questions, found ' + v6.length);

// 2. Every counterpart is well formed and genuinely about IPv6.
for (const q of v6) {
  assert(/^q-ccna3-\d{2}$/.test(q.id), 'unexpected id ' + q.id);
  assert.strictEqual(q.difficulty, 'exam', q.id + ' should be exam difficulty');
  assert.strictEqual(q.options.length, 4, q.id + ' must have 4 options');
  assert(q.answer >= 0 && q.answer < 4, q.id + ' has an out-of-range answer index');
  assert(typeof q.because === 'string' && q.because.length >= 60, q.id + ' needs a substantive explanation');
  assert(typeof q.topic === 'string' && q.topic.length > 0, q.id + ' needs a topic');
  assert(!q.v2Only, q.id + ' must stay visible in the v1.1 blueprint');
  assert(mentionsV6(q), q.id + ' does not mention IPv6 anywhere');
}

// 3. IPv6 is no longer a blind spot in this domain.
const v6InDomain = domain.filter(mentionsV6);
assert(
  v6InDomain.length >= 10,
  'IP Services IPv6 coverage regressed to ' + v6InDomain.length + ' question(s)'
);

// 4. Dual-stack symmetry: every service already taught on IPv4 has an IPv6 sibling.
const SERVICES = {
  dhcp: /dhcp/i,
  ntp: /ntp/i,
  syslog: /syslog|logging trap|logging host/i,
  snmp: /snmp/i,
  dns: /\bdns\b|dig mx|\bmx\b|\bptr\b/i,
  transfer: /\bscp\b|\btftp\b|\bftp\b/i,
  nat: /\bnat\b|\bpat\b/i,
  qos: /dscp|\bqos\b|policy-map/i
};
const v4Only = domain.filter((q) => q.stack !== 'v6');
for (const [service, re] of Object.entries(SERVICES)) {
  const has4 = v4Only.some((q) => re.test(textOf(q)));
  const has6 = v6.some((q) => q.service === service);
  assert(has4, 'expected an existing IPv4 question for service ' + service);
  assert(has6, 'service ' + service + ' has no IPv6 counterpart');
}

// 5. Ids stay unique across the whole CCNA bank.
const seen = new Set();
for (const q of bank) {
  assert(!seen.has(q.id), 'duplicate question id ' + q.id);
  seen.add(q.id);
}

console.log('CCNA IP Services dual-stack: passed');
console.log('  v1.1 IP Services questions: ' + domain.length + ' (' + v6.length + ' IPv6, ' + v4Only.length + ' IPv4)');
console.log('  services balanced: ' + Object.keys(SERVICES).join(', '));
console.log('  total CCNA questions: ' + bank.length);
