// CCNA troubleshooting batch: OSPF passive-interface and DHCP relay recovery.
const { ccnaChapters } = require('./ccna-chapters');
const { startMission } = require('./net-mission');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const run = (api, device, commands) => { api.on(device); for (const command of commands) { const result = api.run(command); if (result.code !== 0) throw new Error(device + '$ ' + command + ': ' + result.out); } };
const ospf = ccnaChapters.find(m => m.id === 'ccna-ospf-passive-interface-recovery');
assert(ospf && ospf.ticket.id === 'CCNA-026' && ospf.domain === '3.0 IP Connectivity', 'CCNA-026 metadata missing');
const ospfLab = startMission(ospf);
assert(!ospfLab.done(), 'OSPF recovery should begin unresolved');
run(ospfLab, 'r1', ['enable', 'configure terminal', 'router ospf 10', 'no passive-interface eth1', 'end']);
assert(ospfLab.results().every(x => x.ok), 'Removing passive state from transit should restore adjacency, route, and reachability: ' + ospfLab.status());
console.log('  ✓ CCNA-026 restores OSPF adjacency without activating the LAN');

const dhcp = ccnaChapters.find(m => m.id === 'ccna-dhcp-relay-target-recovery');
assert(dhcp && dhcp.ticket.id === 'CCNA-027' && dhcp.domain === '3.0 IP Connectivity', 'CCNA-027 metadata missing');
const dhcpLab = startMission(dhcp);
assert(!dhcpLab.done(), 'DHCP relay recovery should begin unresolved');
run(dhcpLab, 'r1', ['enable', 'configure terminal', 'interface eth0', 'no ip helper-address 10.10.20.11', 'ip helper-address 10.10.20.10', 'end']);
run(dhcpLab, 'h1', ['dhclient eth0']);
assert(dhcpLab.results().every(x => x.ok), 'Correct relay destination should lease a branch address and restore reachability: ' + dhcpLab.status());
console.log('  ✓ CCNA-027 corrects the DHCP relay target and renews a lease');

const nativeVlan = ccnaChapters.find(m => m.id === 'ccna-trunk-native-vlan-recovery');
assert(nativeVlan && nativeVlan.ticket.id === 'CCNA-028' && nativeVlan.domain === '2.0 Network Access', 'CCNA-028 metadata missing');
const nativeLab = startMission(nativeVlan);
assert(!nativeLab.done(), 'Native VLAN recovery should begin unresolved');
assert(nativeLab.results().some(x => !x.ok), 'Mismatched native VLANs must prevent VLAN 10 reachability');
run(nativeLab, 'sw1', ['enable', 'configure terminal', 'interface p2', 'switchport trunk native vlan 10', 'end']);
assert(!nativeLab.done(), 'Both ends must be corrected before reachability is restored');
run(nativeLab, 'sw2', ['enable', 'configure terminal', 'interface p1', 'switchport trunk native vlan 10', 'end']);
assert(nativeLab.results().every(x => x.ok), 'Aligning native VLANs should restore VLAN 10 reachability: ' + nativeLab.status());
console.log('  ✓ CCNA-028 diagnoses and repairs a native VLAN mismatch');

const accessVlan = ccnaChapters.find(m => m.id === 'ccna-access-vlan-misassignment-recovery');
assert(accessVlan && accessVlan.ticket.id === 'CCNA-029' && accessVlan.domain === '2.0 Network Access', 'CCNA-029 metadata missing');
const accessLab = startMission(accessVlan);
assert(!accessLab.done(), 'Access VLAN recovery should begin unresolved');
run(accessLab, 'sw1', ['enable', 'configure terminal', 'interface p1', 'switchport mode access', 'switchport access vlan 10', 'end']);
assert(accessLab.results().every(x => x.ok), 'Moving the workstation port into VLAN 10 should restore reachability: ' + accessLab.status());
console.log('  ✓ CCNA-029 restores a workstation assigned to the wrong access VLAN');


const missingVlan = ccnaChapters.find(m => m.id === 'ccna-missing-vlan-database-recovery');
assert(missingVlan && missingVlan.ticket.id === 'CCNA-030' && missingVlan.domain === '2.0 Network Access', 'CCNA-030 metadata missing');
const missingVlanLab = startMission(missingVlan);
assert(!missingVlanLab.done(), 'Missing VLAN recovery should begin unresolved');
run(missingVlanLab, 'sw1', ['enable', 'configure terminal', 'vlan 30', 'end']);
assert(missingVlanLab.results().every(x => x.ok), 'Creating VLAN 30 should restore department reachability: ' + missingVlanLab.status());
console.log('  ✓ CCNA-030 creates a missing VLAN and restores department connectivity');


const trunkAllowed = ccnaChapters.find(m => m.id === 'ccna-trunk-allowed-vlan-recovery');
assert(trunkAllowed && trunkAllowed.ticket.id === 'CCNA-031' && trunkAllowed.domain === '2.0 Network Access', 'CCNA-031 metadata missing');
const trunkAllowedLab = startMission(trunkAllowed);
assert(!trunkAllowedLab.done(), 'Trunk allowed-VLAN recovery should begin unresolved');
run(trunkAllowedLab, 'sw1', ['enable', 'configure terminal', 'interface p2', 'switchport trunk allowed vlan 10,20', 'end']);
assert(!trunkAllowedLab.done(), 'Both ends of the trunk must permit VLAN 20');
run(trunkAllowedLab, 'sw2', ['enable', 'configure terminal', 'interface p1', 'switchport trunk allowed vlan 10,20', 'end']);
assert(trunkAllowedLab.results().every(x => x.ok), 'Permitting VLAN 20 at both ends should restore reachability: ' + trunkAllowedLab.status());
console.log('  ✓ CCNA-031 restores VLAN 20 across a trunk allow-list');



const accessMode = ccnaChapters.find(m => m.id === 'ccna-access-port-mode-recovery');
assert(accessMode && accessMode.ticket.id === 'CCNA-032' && accessMode.domain === '2.0 Network Access', 'CCNA-032 metadata missing');
const accessModeLab = startMission(accessMode);
assert(!accessModeLab.done(), 'Access-port mode recovery should begin unresolved');
assert(accessModeLab.results().some(x => !x.ok), 'A trunk-mode workstation port with native VLAN 20 must not reach the VLAN 10 server');
run(accessModeLab, 'sw1', ['enable', 'configure terminal', 'interface p1', 'switchport mode access']);
assert(!accessModeLab.done(), 'The workstation port must also be assigned to VLAN 10');
run(accessModeLab, 'sw1', ['switchport access vlan 10', 'end']);
assert(accessModeLab.results().every(x => x.ok), 'Restoring access mode and VLAN 10 should restore application reachability: ' + accessModeLab.status());
console.log('  ✓ CCNA-032 restores a workstation port mistakenly configured as a trunk');


const etherChannel = ccnaChapters.find(m => m.id === 'ccna-etherchannel-member-recovery');
assert(etherChannel && etherChannel.ticket.id === 'CCNA-033' && etherChannel.domain === '2.0 Network Access', 'CCNA-033 metadata missing');
const etherChannelLab = startMission(etherChannel);
assert(!etherChannelLab.done(), 'EtherChannel member recovery should begin unresolved');
run(etherChannelLab, 'sw1', ['enable', 'show etherchannel summary']);
run(etherChannelLab, 'sw2', ['enable', 'show etherchannel summary']);
assert(etherChannelLab.results().some(x => !x.ok), 'The bundle must remain down while the remote member is not configured');
assert(etherChannelLab.status().includes('sw2 has no EtherChannel group 1 configured'), 'The remote sw2 member should be the only missing configuration: ' + etherChannelLab.status());
run(etherChannelLab, 'sw2', ['enable', 'configure terminal', 'interface p1', 'channel-group 1 mode active', 'end']);
assert(etherChannelLab.results().every(x => x.ok), 'Adding the remote interface to LACP group 1 should restore the bundle and reachability: ' + etherChannelLab.status());
console.log('  ✓ CCNA-033 restores an EtherChannel with missing remote-side membership');


const adminDown = ccnaChapters.find(m => m.id === 'ccna-admin-down-access-port-recovery');
assert(adminDown && adminDown.ticket.id === 'CCNA-034' && adminDown.domain === '2.0 Network Access', 'CCNA-034 metadata missing');
const adminDownLab = startMission(adminDown);
assert(!adminDownLab.done(), 'Administratively disabled access-port recovery should begin unresolved');
assert(adminDownLab.results().some(x => !x.ok), 'A shut workstation-facing port must prevent reachability');
run(adminDownLab, 'sw1', ['enable', 'show interfaces status']);
run(adminDownLab, 'sw1', ['configure terminal', 'interface p1', 'no shutdown', 'end']);
assert(adminDownLab.results().every(x => x.ok), 'Re-enabling the workstation-facing port should restore application reachability: ' + adminDownLab.status());
console.log('  ✓ CCNA-034 restores an administratively disabled access port');


const wrongNextHop = ccnaChapters.find(m => m.id === 'ccna-static-route-next-hop-recovery');
assert(wrongNextHop && wrongNextHop.ticket.id === 'CCNA-035' && wrongNextHop.domain === '3.0 IP Connectivity', 'CCNA-035 metadata missing');
const wrongNextHopLab = startMission(wrongNextHop);
assert(!wrongNextHopLab.done(), 'Static-route next-hop recovery should begin unresolved');
assert(wrongNextHopLab.results().some(x => !x.ok), 'A route pointing at the transit-only router must not reach the application server');
run(wrongNextHopLab, 'r1', ['enable', 'show ip route']);
run(wrongNextHopLab, 'r1', ['enable', 'configure terminal', 'no ip route 10.0.50.0 255.255.255.0 10.1.1.3', 'ip route 10.0.50.0 255.255.255.0 10.1.1.2', 'end']);
assert(wrongNextHopLab.results().every(x => x.ok), 'Replacing the incorrect next hop with r2 should restore application reachability: ' + wrongNextHopLab.status());
console.log('  ✓ CCNA-035 corrects a static route that points to the wrong next hop');



const defaultRoute = ccnaChapters.find(m => m.id === 'ccna-default-route-recovery');
assert(defaultRoute && defaultRoute.ticket.id === 'CCNA-036' && defaultRoute.domain === '3.0 IP Connectivity', 'CCNA-036 metadata missing');
const defaultRouteLab = startMission(defaultRoute);
assert(!defaultRouteLab.done(), 'Default-route recovery should begin unresolved');
assert(defaultRouteLab.results().some(x => !x.ok), 'Without a default route, the branch must not reach the remote server');
run(defaultRouteLab, 'r1', ['enable', 'show ip route']);
run(defaultRouteLab, 'r1', ['enable', 'configure terminal', 'ip route 0.0.0.0 0.0.0.0 10.1.1.2', 'end']);
assert(defaultRouteLab.results().every(x => x.ok), 'Adding a default route through r2 should restore remote reachability: ' + defaultRouteLab.status());
console.log('  ✓ CCNA-036 restores a missing default route through the upstream router');


const ospfAdvertisement = ccnaChapters.find(m => m.id === 'ccna-ospf-network-advertisement-recovery');
assert(ospfAdvertisement && ospfAdvertisement.ticket.id === 'CCNA-037' && ospfAdvertisement.domain === '3.0 IP Connectivity', 'CCNA-037 metadata missing');
const ospfAdvertisementLab = startMission(ospfAdvertisement);
assert(!ospfAdvertisementLab.done(), 'OSPF network-advertisement recovery should begin unresolved');
assert(ospfAdvertisementLab.results().some(x => !x.ok), 'The branch LAN must not be reachable while its OSPF network statement is wrong');
run(ospfAdvertisementLab, 'r1', ['enable', 'show ip ospf neighbor']);
assert(ospfAdvertisementLab.results().some(x => x.spec.type === 'ospf_neighbor' && x.ok), 'The existing transit OSPF adjacency should remain FULL');
run(ospfAdvertisementLab, 'r2', ['enable', 'configure terminal', 'router ospf 10', 'no network 10.0.51.0 0.0.0.255 area 0', 'end']);
assert(!ospfAdvertisementLab.results().every(x => x.ok), 'Removing the incorrect statement alone must not advertise the branch LAN');
run(ospfAdvertisementLab, 'r2', ['configure terminal', 'router ospf 10', 'network 10.0.50.0 0.0.0.255 area 0', 'end']);
assert(ospfAdvertisementLab.results().every(x => x.ok), 'Advertising the branch LAN in area 0 should restore the route and reachability: ' + ospfAdvertisementLab.status());
console.log('  ✓ CCNA-037 restores a missing OSPF branch-network advertisement');


const ospfAreaMismatch = ccnaChapters.find(m => m.id === 'ccna-ospf-area-mismatch-recovery');
assert(ospfAreaMismatch && ospfAreaMismatch.ticket.id === 'CCNA-038' && ospfAreaMismatch.domain === '3.0 IP Connectivity', 'CCNA-038 metadata missing');
const ospfAreaLab = startMission(ospfAreaMismatch);
assert(!ospfAreaLab.done(), 'OSPF area-mismatch recovery should begin unresolved');
assert(ospfAreaLab.results().some(x => !x.ok), 'Different transit areas must prevent the neighbor and remote route from forming');
run(ospfAreaLab, 'r1', ['enable', 'show ip ospf neighbor']);
run(ospfAreaLab, 'r2', ['enable', 'show ip protocols']);
run(ospfAreaLab, 'r2', ['enable', 'configure terminal', 'interface eth0', 'ip ospf 10 area 0', 'end']);
assert(ospfAreaLab.results().every(x => x.ok), 'Correcting the transit area to 0 should restore adjacency, route, and reachability: ' + ospfAreaLab.status());
console.log('  ✓ CCNA-038 repairs an OSPF transit-area mismatch');


const bgpRemoteAs = ccnaChapters.find(m => m.id === 'ccna-bgp-remote-as-recovery');
assert(bgpRemoteAs && bgpRemoteAs.ticket.id === 'CCNA-039' && bgpRemoteAs.domain === '3.0 IP Connectivity', 'CCNA-039 metadata missing');
const bgpRemoteAsLab = startMission(bgpRemoteAs);
assert(!bgpRemoteAsLab.done(), 'BGP remote-AS recovery should begin unresolved');
assert(bgpRemoteAsLab.results().some(x => !x.ok), 'The incorrect remote AS must prevent BGP route exchange and application reachability');
run(bgpRemoteAsLab, 'r1', ['enable', 'show ip bgp summary', 'ping 10.0.12.2']);
assert(bgpRemoteAsLab.results().some(x => x.spec.type === 'bgp_session' && !x.ok), 'The BGP session should remain down before correcting the remote AS');
run(bgpRemoteAsLab, 'r1', ['enable', 'configure terminal', 'router bgp 65010', 'neighbor 10.0.12.2 remote-as 65020', 'end']);
assert(bgpRemoteAsLab.results().every(x => x.ok), 'Correcting r1 remote-AS to 65020 should establish eBGP, exchange both LAN routes, and restore reachability: ' + bgpRemoteAsLab.status());
console.log('  ✓ CCNA-039 repairs an eBGP neighbor remote-AS mismatch');


const routePrefix = ccnaChapters.find(m => m.id === 'ccna-static-route-prefix-recovery');
assert(routePrefix && routePrefix.ticket.id === 'CCNA-040' && routePrefix.domain === '3.0 IP Connectivity', 'CCNA-040 metadata missing');
const routePrefixLab = startMission(routePrefix);
assert(!routePrefixLab.done(), 'Static-route prefix recovery should begin unresolved');
assert(routePrefixLab.results().some(x => !x.ok), 'The /25 route must not cover the production server at 10.0.50.200');
run(routePrefixLab, 'r1', ['enable', 'show ip route']);
routePrefixLab.on('h1');
const failedPrefixPing = routePrefixLab.run('ping 10.0.50.200');
assert(failedPrefixPing.code !== 0 && /no route/.test(failedPrefixPing.out), 'The /25 should leave 10.0.50.200 unreachable before repair');
run(routePrefixLab, 'r1', ['enable', 'configure terminal', 'no ip route 10.0.50.0 255.255.255.128 10.1.1.2', 'ip route 10.0.50.0 255.255.255.0 10.1.1.2', 'end']);
assert(routePrefixLab.results().every(x => x.ok), 'Replacing the undersized /25 with the correct /24 should restore application reachability: ' + routePrefixLab.status());
console.log('  ✓ CCNA-040 corrects an undersized static-route prefix and restores reachability');



const dhcpGateway = ccnaChapters.find(m => m.id === 'ccna-dhcp-default-gateway-recovery');
assert(dhcpGateway && dhcpGateway.ticket.id === 'CCNA-041' && dhcpGateway.domain === '4.0 IP Services', 'CCNA-041 metadata missing');
const dhcpGatewayLab = startMission(dhcpGateway);
assert(!dhcpGatewayLab.done(), 'DHCP default-gateway recovery should begin unresolved');
run(dhcpGatewayLab, 'r1', ['enable', 'show ip dhcp pool']);
run(dhcpGatewayLab, 'h1', ['dhclient eth0']);
assert(dhcpGatewayLab.results().some(x => x.spec.type === 'dhcp_lease' && x.ok), 'The client should receive an address despite the incorrect gateway');
assert(dhcpGatewayLab.results().some(x => x.spec.type === 'reachable' && !x.ok), 'The incorrect DHCP gateway must prevent remote application reachability');
run(dhcpGatewayLab, 'r1', ['enable', 'configure terminal', 'ip dhcp pool BRANCH-CLIENTS', 'default-router 10.10.10.1', 'end']);
run(dhcpGatewayLab, 'h1', ['dhclient eth0', 'ping 10.10.50.10']);
assert(dhcpGatewayLab.results().every(x => x.ok), 'Correcting the DHCP default-router option and renewing the lease should restore remote reachability: ' + dhcpGatewayLab.status());
console.log('  ✓ CCNA-041 corrects a DHCP scope default gateway and restores remote reachability');


const dhcpDns = ccnaChapters.find(m => m.id === 'ccna-dhcp-dns-server-recovery');
assert(dhcpDns && dhcpDns.ticket.id === 'CCNA-042' && dhcpDns.domain === '4.0 IP Services', 'CCNA-042 metadata missing');
const dhcpDnsLab = startMission(dhcpDns);
assert(!dhcpDnsLab.done(), 'DHCP DNS-server recovery should begin unresolved');
run(dhcpDnsLab, 'r1', ['enable', 'show ip dhcp pool']);
run(dhcpDnsLab, 'h1', ['dhclient eth0']);
assert(dhcpDnsLab.results().some(x => x.spec.type === 'dhcp_lease' && x.ok), 'The client should receive a valid DHCP lease');
assert(dhcpDnsLab.results().some(x => x.spec.type === 'reachable' && x.ok), 'The client should reach the application directly by IP');
assert(dhcpDnsLab.results().some(x => x.spec.type === 'resolves' && !x.ok), 'The obsolete DHCP DNS server must prevent hostname resolution');
const staleDnsLookup = dhcpDnsLab.run('dig portal.corp.local');
assert(staleDnsLookup.code !== 0, 'The portal hostname should fail before the DHCP DNS option is corrected');
run(dhcpDnsLab, 'r1', ['enable', 'configure terminal', 'ip dhcp pool BRANCH-CLIENTS', 'dns-server 10.20.10.53', 'end']);
run(dhcpDnsLab, 'h1', ['dhclient eth0', 'dig portal.corp.local']);
assert(dhcpDnsLab.results().every(x => x.ok), 'Correcting the DHCP DNS option and renewing the lease should restore name resolution and application reachability: ' + dhcpDnsLab.status());
console.log('  ✓ CCNA-042 corrects the DHCP DNS-server option and restores internal name resolution');


const ntpRecovery = ccnaChapters.find(m => m.id === 'ccna-ntp-server-recovery');
assert(ntpRecovery && ntpRecovery.ticket.id === 'CCNA-043' && ntpRecovery.domain === '4.0 IP Services', 'CCNA-043 metadata missing');
const ntpRecoveryLab = startMission(ntpRecovery);
assert(!ntpRecoveryLab.done(), 'NTP server recovery should begin unresolved');
run(ntpRecoveryLab, 'r1', ['enable', 'show ntp associations', 'show ntp status']);
assert(ntpRecoveryLab.results().some(x => !x.ok), 'The obsolete NTP peer must not synchronize the router');
run(ntpRecoveryLab, 'r1', ['configure terminal', 'ntp server 10.30.10.53', 'end']);
run(ntpRecoveryLab, 'r1', ['show ntp associations', 'show ntp status']);
assert(ntpRecoveryLab.results().every(x => x.ok), 'Adding the reachable approved NTP source should synchronize r1: ' + ntpRecoveryLab.status());
console.log('  ✓ CCNA-043 replaces an unreachable NTP peer with the approved time source');


 
const dhcpCapacity = ccnaChapters.find(m => m.id === 'ccna-dhcp-pool-capacity-recovery');
assert(dhcpCapacity && dhcpCapacity.ticket.id === 'CCNA-044' && dhcpCapacity.domain === '4.0 IP Services', 'CCNA-044 metadata missing');
const dhcpCapacityLab = startMission(dhcpCapacity);
assert(!dhcpCapacityLab.done(), 'DHCP pool-capacity recovery should begin unresolved');
run(dhcpCapacityLab, 'r1', ['enable', 'show ip dhcp pool', 'show ip dhcp binding']);
run(dhcpCapacityLab, 'h1', ['dhclient eth0']);
assert(dhcpCapacityLab.results().some(x => x.spec.type === 'dhcp_lease' && x.spec.dev === 'h1' && !x.ok), 'The first client should not yet satisfy the /28 lease objective');
dhcpCapacityLab.on('h2');
const secondLease = dhcpCapacityLab.run('dhclient eth0');
assert(secondLease.code !== 0 && /pool exhausted/.test(secondLease.out), 'The undersized /30 pool should be exhausted when the second client requests a lease');
run(dhcpCapacityLab, 'r1', ['enable', 'configure terminal', 'ip dhcp pool BRANCH-CLIENTS', 'network 10.44.10.0 255.255.255.240', 'end']);
run(dhcpCapacityLab, 'h1', ['dhclient eth0']);
run(dhcpCapacityLab, 'h2', ['dhclient eth0']);
assert(dhcpCapacityLab.results().every(x => x.ok), 'Expanding the pool to /28 and renewing both clients should provide valid leases: ' + dhcpCapacityLab.status());
console.log('  ✓ CCNA-044 expands an undersized DHCP pool and leases addresses to both clients');


const dhcpExcluded = ccnaChapters.find(m => m.id === 'ccna-dhcp-excluded-range-recovery');
assert(dhcpExcluded && dhcpExcluded.ticket.id === 'CCNA-045' && dhcpExcluded.domain === '4.0 IP Services', 'CCNA-045 metadata missing');
const dhcpExcludedLab = startMission(dhcpExcluded);
assert(!dhcpExcludedLab.done(), 'DHCP exclusion-range recovery should begin unresolved');
run(dhcpExcludedLab, 'r1', ['enable', 'show ip dhcp server statistics']);
assert(dhcpExcludedLab.results().some(x => x.spec.type === 'dhcp_lease' && !x.ok), 'The broad exclusion should prevent the first client from obtaining a lease');
run(dhcpExcludedLab, 'r1', ['enable', 'configure terminal', 'no ip dhcp excluded-address 10.45.10.2 10.45.10.14', 'end']);
run(dhcpExcludedLab, 'h1', ['dhclient eth0']);
run(dhcpExcludedLab, 'h2', ['dhclient eth0']);
assert(dhcpExcludedLab.results().every(x => x.ok), 'Removing the incorrect exclusion and renewing both clients should restore DHCP service: ' + dhcpExcludedLab.status());
console.log('  ✓ CCNA-045 removes an incorrect DHCP exclusion range and restores client leases');


const syslogRecovery = ccnaChapters.find(m => m.id === 'ccna-syslog-collector-recovery');
assert(syslogRecovery && syslogRecovery.ticket.id === 'CCNA-046' && syslogRecovery.domain === '4.0 IP Services', 'CCNA-046 metadata missing');
const syslogRecoveryLab = startMission(syslogRecovery);
assert(!syslogRecoveryLab.done(), 'Syslog collector recovery should begin unresolved');
run(syslogRecoveryLab, 'r1', ['enable', 'show logging']);
run(syslogRecoveryLab, 'r1', ['configure terminal', 'no logging host 10.46.10.99', 'logging host 10.46.10.10', 'logging trap informational', 'end', 'show logging']);
assert(syslogRecoveryLab.results().every(x => x.ok), 'Replacing the retired Syslog destination should restore central event delivery: ' + syslogRecoveryLab.status());
console.log('  ✓ CCNA-046 replaces a retired Syslog collector and restores event forwarding');


const syslogSeverity = ccnaChapters.find(m => m.id === 'ccna-syslog-severity-threshold-recovery');
assert(syslogSeverity && syslogSeverity.ticket.id === 'CCNA-047' && syslogSeverity.domain === '4.0 IP Services', 'CCNA-047 metadata missing');
const syslogSeverityLab = startMission(syslogSeverity);
assert(!syslogSeverityLab.done(), 'Syslog severity-threshold recovery should begin unresolved');
run(syslogSeverityLab, 'r1', ['enable', 'show logging']);
assert((syslogSeverityLab.net.devices.collector.syslogEvents || []).length === 0, 'Severity 3 must filter informational events before repair');
run(syslogSeverityLab, 'r1', ['configure terminal', 'logging trap informational', 'end', 'show logging']);
assert(syslogSeverityLab.results().every(x => x.ok), 'Raising the Syslog trap threshold to informational should restore central event delivery: ' + syslogSeverityLab.status());
assert((syslogSeverityLab.net.devices.collector.syslogEvents || []).some(e => e.deviceId === 'r1' && e.severity === 5), 'The collector should receive the configuration event after the threshold is corrected');
console.log('  ✓ CCNA-047 corrects an overly restrictive Syslog severity threshold');


const missingStory = ccnaChapters.filter(m => !m.story).map(m => m.ticket ? m.ticket.id : m.id);
assert(!missingStory.length, 'Every CCNA mission needs a story for the brief: ' + missingStory.join(', '));
console.log('  ✓ every CCNA mission brief has a story');

console.log('CCNA troubleshooting batch tests passed.');

