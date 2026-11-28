// CCNA IP Services and Security practice batch — simulator-level regression tests.
const { ccnaChapters } = require('./ccna-chapters');
const { startMission } = require('./net-mission');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const run = (api, device, commands) => { api.on(device); for (const command of commands) { const result = api.run(command); if (result.code !== 0) throw new Error(device + '$ ' + command + ': ' + result.out); } };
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
console.log('CCNA IP Services and Security batch tests passed.');
