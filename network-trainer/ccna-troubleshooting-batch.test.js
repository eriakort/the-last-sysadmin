// CCNA troubleshooting batch: OSPF passive-interface and DHCP relay recovery.
const { ccnaChapters } = require('./ccna-chapters');
const { startMission } = require('./net-mission');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const run = (api, device, commands) => { api.on(device); for (const command of commands) { const result = api.run(command); if (result.code !== 0) throw new Error(device + '$ ' + command + ': ' + result.out); } };
const ospf = ccnaChapters.find(m => m.id === 'ccna-ospf-passive-interface-recovery');
assert(ospf && ospf.ticket.id === 'CCNA-022' && ospf.domain === '3.0 IP Connectivity', 'CCNA-022 metadata missing');
const ospfLab = startMission(ospf);
assert(!ospfLab.done(), 'OSPF recovery should begin unresolved');
run(ospfLab, 'r1', ['enable', 'configure terminal', 'router ospf 10', 'no passive-interface eth1', 'end']);
assert(ospfLab.results().every(x => x.ok), 'Removing passive state from transit should restore adjacency, route, and reachability: ' + ospfLab.status());
console.log('  ✓ CCNA-022 restores OSPF adjacency without activating the LAN');

const dhcp = ccnaChapters.find(m => m.id === 'ccna-dhcp-relay-target-recovery');
assert(dhcp && dhcp.ticket.id === 'CCNA-023' && dhcp.domain === '3.0 IP Connectivity', 'CCNA-023 metadata missing');
const dhcpLab = startMission(dhcp);
assert(!dhcpLab.done(), 'DHCP relay recovery should begin unresolved');
run(dhcpLab, 'r1', ['enable', 'configure terminal', 'interface eth0', 'no ip helper-address 10.10.20.11', 'ip helper-address 10.10.20.10', 'end']);
run(dhcpLab, 'h1', ['dhclient eth0']);
assert(dhcpLab.results().every(x => x.ok), 'Correct relay destination should lease a branch address and restore reachability: ' + dhcpLab.status());
console.log('  ✓ CCNA-023 corrects the DHCP relay target and renews a lease');
console.log('CCNA troubleshooting batch tests passed.');
