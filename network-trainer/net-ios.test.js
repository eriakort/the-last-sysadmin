#!/usr/bin/env node
// Device command languages and the IOS command families added for CCNP practice:
// each device accepts only the commands its real operating system has.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 300))} lacks ${JSON.stringify(sub)}`); };
const iface = (a, p) => ({ ip: ip(a), mask: p, up: true });
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const ios = (net, dev, cmds) => { const c = makeCLI(net, dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } return c; };

function campus() {
  return { devices: {
    h1: { id: 'h1', kind: 'host', ifaces: { eth0: iface('10.0.1.10', 24) }, routes: [{ dest: 0, mask: 0, via: ip('10.0.1.1') }] },
    r1: { id: 'r1', kind: 'router', ifaces: { eth0: iface('10.0.1.1', 24), eth1: iface('203.0.113.1', 24) }, routes: [], acls: [], nat: [] },
    r2: { id: 'r2', kind: 'router', ifaces: { eth0: iface('203.0.113.2', 24), eth1: iface('10.0.8.1', 24) }, routes: [], acls: [], nat: [] },
    web: { id: 'web', kind: 'host', ifaces: { eth0: iface('10.0.8.10', 24) }, routes: [{ dest: 0, mask: 0, via: ip('10.0.8.1') }], services: { 80: 'http' } },
    fw: { id: 'fw', kind: 'firewall', ifaces: { eth0: iface('10.0.9.1', 24) }, routes: [] },
    sw1: { id: 'sw1', kind: 'switch', ifaces: { p1: { up: true }, p2: { up: true } } }
  }, links: [link('h1', 'eth0', 'sw1', 'p1'), link('r1', 'eth0', 'sw1', 'p2'), link('r1', 'eth1', 'r2', 'eth0'), link('web', 'eth0', 'r2', 'eth1')] };
}

test('each device speaks one command language', () => {
  const net = campus(), c = makeCLI(net, 'r1');
  for (const linux of ['ip addr', 'ip route add 10.9.0.0/16 via 203.0.113.2', 'iptables -L', 'bgp asn 1', 'ospf eth0 area 0', 'dig x', 'ping6 ::1', 'arp'])
    { eq(c.run(linux).code, 1, 'router rejects ' + linux); has(c.run(linux).out, 'Cisco IOS', 'router explains its dialect'); }
  c.on('h1');
  for (const iosCmd of ['enable', 'configure terminal', 'show ip interface brief', 'router ospf 1', 'vlan 10', 'bgp summary'])
    { const r = c.run(iosCmd); eq(r.code, 1, 'host rejects ' + iosCmd); has(r.out, 'command not found', 'host answers like a shell'); }
  eq(c.run('ip addr').code, 0, 'host keeps Linux ip'); eq(c.run('sudo ip route').code, 0, 'sudo runs a Linux tool');
  c.on('fw'); eq(c.run('iptables -L').code, 0, 'Linux firewall keeps iptables'); eq(c.run('enable').code, 1, 'Linux firewall has no IOS');
  c.on('sw1'); c.run('enable'); c.run('configure terminal');
  for (const r of ['router ospf 1', 'router bgp 1', 'ip route 10.0.0.0 255.0.0.0 10.0.1.1', 'ip nat inside source list 1 interface p1 overload', 'interface Tunnel0', 'crypto isakmp key k address 1.1.1.1'])
    eq(c.run(r).code, 1, 'L2 switch rejects routing command ' + r);
  c.on('r1'); c.run('enable'); c.run('configure terminal');
  for (const r of ['vlan 10', 'spanning-tree vlan 1 priority 4096']) eq(c.run(r).code, 1, 'router rejects switching command ' + r);
  c.run('interface eth0'); eq(c.run('switchport mode access').code, 1, 'router interface has no switchport');
});

test('exec mode rejects configuration commands and hints at configure terminal', () => {
  const c = makeCLI(campus(), 'sw1');
  const r = c.run('interface p1'); eq(r.code, 1, 'interface needs config mode'); has(r.out, 'configure terminal', 'hint');
  c.run('enable'); c.run('configure terminal');
  eq(c.run('interface p1 extra').code, 1, 'trailing tokens rejected');
  eq(c.run('interface p 1').code, 0, 'type and number may be separated');
});

test('a global command typed in a sub-mode leaves the sub-mode, as on IOS', () => {
  const c = makeCLI(campus(), 'sw1'); c.run('enable'); c.run('configure terminal');
  c.run('vlan 10'); eq(c.iosMode, 'vlan', 'in VLAN mode');
  eq(c.run('interface p1').code, 0, 'interface from VLAN mode'); eq(c.iosMode, 'interface', 'now in interface mode');
  eq(c.run('switchport access vlan 10').code, 0, 'interface command works');
  eq(c.run('definitely not a command').code, 1, 'unknown command still fails'); eq(c.iosMode, 'interface', 'failed command keeps the mode');
});

test('router bgp mode builds peers, networks and prefix-list policy in IOS form', () => {
  const net = campus();
  ios(net, 'r1', ['router bgp 65001', 'bgp router-id 1.1.1.1', 'neighbor 203.0.113.2 remote-as 65002', 'network 10.0.1.0 mask 255.255.255.0']);
  ios(net, 'r2', ['router bgp 65002', 'neighbor 203.0.113.1 remote-as 65001', 'network 10.0.8.0 mask 255.255.255.0']);
  eq(M.bgpSessions(net, 'r1')[0].up, true, 'eBGP established');
  eq(M.bgpLearned(net, 'r1').some(r => M.ipStr(r.dest) === '10.0.8.0'), true, 'r1 learns the web LAN');
  const c = makeCLI(net, 'r1'); c.run('enable'); c.run('configure terminal');
  eq(c.run('router bgp 65099').code, 1, 'second AS rejected');
  c.run('router bgp 65001');
  eq(c.run('network 10.0.1.1 mask 255.255.255.0').code, 1, 'host address is not a network');
  eq(c.run('neighbor 203.0.113.9 prefix-list X out').code, 1, 'policy needs a configured neighbor');
  c.run('exit'); c.run('ip prefix-list ONLY-HQ seq 5 permit 10.0.1.0/24'); c.run('router bgp 65001');
  eq(c.run('neighbor 203.0.113.2 prefix-list ONLY-HQ out').code, 0, 'attach policy');
  const run = makeCLI(net, 'r1').run('show running-config').out;
  for (const line of ['router bgp 65001', ' bgp router-id 1.1.1.1', ' neighbor 203.0.113.2 remote-as 65002', ' neighbor 203.0.113.2 prefix-list ONLY-HQ out', ' network 10.0.1.0 mask 255.255.255.0', 'ip prefix-list ONLY-HQ seq 5 permit 10.0.1.0/24'])
    has(run, line, 'running-config');
  eq(/^bgp asn/m.test(run), false, 'no Linux-style lines in running-config');
  has(makeCLI(net, 'r1').run('show ip prefix-list').out, 'seq 5 permit 10.0.1.0/24', 'show ip prefix-list');
});

test('interface-level OSPF survives network statements and takes precedence', () => {
  const net = campus();
  ios(net, 'r1', ['interface eth1', 'ip ospf 1 area 0']);
  eq(net.devices.r1.ifaces.eth1.ospf, '0', 'interface area set');
  ios(net, 'r1', ['router ospf 1', 'network 203.0.113.0 0.0.0.255 area 5', 'network 10.0.1.0 0.0.0.255 area 0']);
  eq(net.devices.r1.ifaces.eth1.ospf, '0', 'interface config wins over network statement');
  eq(net.devices.r1.ifaces.eth0.ospf, '0', 'network statement still applies elsewhere');
  const c = makeCLI(net, 'r1'); c.run('enable'); c.run('configure terminal'); c.run('interface eth1');
  eq(c.run('ip ospf 2 area 0').code, 1, 'second process rejected');
  eq(c.run('no ip ospf 1 area 0').code, 0, 'remove interface config');
  eq(net.devices.r1.ifaces.eth1.ospf, '5', 'network statement takes over again');
});

test('IOS NAT needs inside and outside interfaces, like the real thing', () => {
  const net = campus();
  net.devices.r1.routes = [{ dest: 0, mask: 0, via: ip('203.0.113.2') }];
  const reach = () => M.ping(net, 'h1', ip('10.0.8.10')).ok;
  eq(reach(), false, 'no return route to 10.0.1.0/24 without NAT');
  ios(net, 'r1', ['access-list 1 permit 10.0.1.0 0.0.0.255', 'ip nat inside source list 1 interface eth1 overload']);
  eq(reach(), false, 'NAT statement alone does nothing');
  ios(net, 'r1', ['interface eth1', 'ip nat outside']);
  eq(reach(), false, 'still needs an inside interface');
  ios(net, 'r1', ['interface eth0', 'ip nat inside']);
  eq(reach(), true, 'PAT works once both roles are set');
  has(makeCLI(net, 'r1').run('show ip nat translations').out, '10.0.1.0/24 (overload)', 'translation listed');
  ios(net, 'r1', ['no ip nat inside source list 1 interface eth1 overload']);
  eq(reach(), false, 'removing the statement stops translation');
  const c = makeCLI(net, 'r1'); c.run('enable'); c.run('configure terminal');
  eq(c.run('access-list 1 permit 10.0.1.0 0.0.2.255').code, 1, 'non-contiguous wildcard rejected');
  eq(c.run('ip nat inside source static tcp 10.0.1.10 8080 interface eth1 80').code, 1, 'port translation is refused honestly');
});

test('tunnel interfaces, ISAKMP keys and trustpoints drive the VPN model', () => {
  const net = campus();
  ios(net, 'r1', ['interface Tunnel0', 'tunnel source eth1', 'tunnel destination 203.0.113.2']);
  const t = net.devices.r1.ifaces.Tunnel0;
  eq(t.kind, 'tunnel', 'tunnel created'); eq(t.tunnelSrc, ip('203.0.113.1'), 'source from interface');
  ios(net, 'r1', ['crypto isakmp key S3cret address 203.0.113.2']);
  eq(t.key, 'S3cret', 'key bound by peer address');
  ios(net, 'r1', ['ip route 10.0.8.0 255.255.255.0 Tunnel0']);
  eq(t.remote.prefix, 24, 'protected network routed into the tunnel');
  const c = makeCLI(net, 'r1'); c.run('enable'); c.run('configure terminal');
  eq(c.run('crypto pki authenticate CA1').code, 1, 'authenticate needs a trustpoint');
  c.run('crypto pki trustpoint CA1'); eq(c.iosMode, 'pki', 'trustpoint mode'); c.run('enrollment terminal'); c.run('exit');
  eq(c.run('crypto pki authenticate CA1').code, 0, 'authenticate trustpoint');
  eq(net.devices.r1.trustedCAs.includes('CA1'), true, 'CA trusted');
  has(makeCLI(net, 'r1').run('show running-config').out, ' tunnel destination 203.0.113.2', 'tunnel in running-config');
  has(makeCLI(net, 'r1').run('show crypto isakmp sa').out, 'MM_NO_STATE', 'peer not configured: no SA');
  c.run('interface eth0'); eq(c.run('tunnel destination 1.1.1.1').code, 1, 'tunnel commands only on Tunnel interfaces');
});

test('IPv6 forwarding requires ipv6 unicast-routing on transit routers', () => {
  const net = campus();
  net.devices.h1.ifaces.eth0.ip6 = '2001:db8:1::10'; net.devices.h1.ifaces.eth0.mask6 = 64; net.devices.h1.routes6 = [{ dest: '::', prefix: 0, via: '2001:db8:1::1' }];
  net.devices.web.ifaces.eth0.ip6 = '2001:db8:8::10'; net.devices.web.ifaces.eth0.mask6 = 64; net.devices.web.routes6 = [{ dest: '::', prefix: 0, via: '2001:db8:8::1' }];
  net.devices.r1.ipv6Routing = false;
  ios(net, 'r1', ['interface eth0', 'ipv6 address 2001:db8:1::1/64', 'interface eth1', 'ipv6 address 2001:db8:12::1/64', 'exit', 'ipv6 route 2001:db8:8::/64 2001:db8:12::2']);
  ios(net, 'r2', ['ipv6 unicast-routing', 'interface eth0', 'ipv6 address 2001:db8:12::2/64', 'interface eth1', 'ipv6 address 2001:db8:8::1/64', 'exit', 'ipv6 route 2001:db8:1::/64 2001:db8:12::1']);
  eq(M.ping6(net, 'h1', '2001:db8:8::10').ok, false, 'r1 does not forward IPv6 yet');
  has(M.ping6(net, 'h1', '2001:db8:8::10').reason, 'ipv6 unicast-routing', 'reason names the fix');
  ios(net, 'r1', ['ipv6 unicast-routing']);
  eq(M.ping6(net, 'h1', '2001:db8:8::10').ok, true, 'dual-stack path works');
  has(makeCLI(net, 'r1').run('show ipv6 route').out, 'S   2001:db8:8::/64', 'static IPv6 route listed');
  const c = makeCLI(net, 'r1'); c.run('enable'); c.run('configure terminal');
  eq(c.run('ipv6 route 2001:db8:99::/64 2001:db8:77::1').code, 1, 'off-link IPv6 next hop rejected');
});

test('static routes keep every next hop until removed with no ip route', () => {
  const net = campus(), c = makeCLI(net, 'r1'); c.run('enable'); c.run('configure terminal');
  c.run('ip route 10.0.8.0 255.255.255.0 203.0.113.2'); c.run('ip route 10.0.8.0 255.255.255.0 203.0.113.3');
  eq(net.devices.r1.routes.length, 2, 'both next hops installed');
  eq(c.run('no ip route 10.0.8.0 255.255.255.0 203.0.113.3').code, 0, 'remove one next hop');
  eq(net.devices.r1.routes.length, 1, 'one left');
  eq(c.run('no ip route 10.0.8.0 255.255.255.0 203.0.113.3').code, 1, 'removing a missing route fails');
});

test('Linux servers serve DHCP with dnsmasq, hosts edit /etc/hosts, collectors keep /var/log/syslog', () => {
  const net = { devices: {
    srv: { id: 'srv', kind: 'server', ifaces: { eth0: iface('10.0.1.5', 24) }, routes: [] },
    h1: { id: 'h1', kind: 'host', ifaces: { eth0: { up: true } }, routes: [] },
    sw: { id: 'sw', kind: 'switch', ifaces: { p1: { up: true }, p2: { up: true } } }
  }, links: [link('srv', 'eth0', 'sw', 'p1'), link('h1', 'eth0', 'sw', 'p2')] };
  const s = makeCLI(net, 'srv');
  const dn = '--dhcp-range=10.0.1.100,10.0.1.150,255.255.255.0,12h --dhcp-option=option:router,10.0.1.1 --dhcp-option=option:dns-server,10.0.1.5 --domain=lab.local';
  has(s.run('dnsmasq ' + dn).out, 'Permission denied', 'dnsmasq needs root');
  has(s.run('sudo dnsmasq ' + dn).out, 'IP range 10.0.1.100 -- 10.0.1.150, lease time 12h', 'dnsmasq starts');
  eq(s.run('sudo dnsmasq --dhcp-range=10.0.1.100,10.0.1.150 --dhcp-option=option:router,10.9.9.1').code, 1, 'router outside the range subnet rejected');
  const lease = makeCLI(net, 'h1').run('dhclient eth0');
  eq(lease.code, 0, 'client gets a lease'); has(lease.out, '10.0.1.100', 'first address of the range');
  const h = makeCLI(net, 'h1');
  has(h.run('echo "10.0.1.5 files.lab.local" >> /etc/hosts').out, 'Permission denied', 'redirect without root fails');
  eq(h.run('echo "10.0.1.5 files.lab.local" | sudo tee -a /etc/hosts').code, 0, 'sudo tee appends');
  has(h.run('cat /etc/hosts').out, '10.0.1.5\tfiles.lab.local', '/etc/hosts lists the entry');
  net.devices.srv.syslogEvents = [{ timestamp: 'Dec  2 10:00:00', device: 'R1', message: '%LINK-3-UPDOWN: eth1 down', sourceIp: '10.0.1.1' }];
  has(s.run('tail -n 5 /var/log/syslog').out, 'R1 %LINK-3-UPDOWN: eth1 down', 'collector log file');
});

test('a firewall declared firewallOS ios runs IOS; a generic firewall stays Linux', () => {
  const net = campus(); net.devices.fw.firewallOS = 'ios';
  const c = makeCLI(net, 'fw'); c.run('enable'); c.run('configure terminal');
  eq(c.run('ip access-list extended EDGE').code, 0, 'IOS ACL on an IOS firewall');
  c.run('exit'); c.run('interface eth0');
  eq(c.run('ip nat outside').code, 0, 'IOS NAT roles on an IOS firewall');
  c.run('end'); eq(c.run('iptables -L').code, 1, 'no Linux tools on an IOS firewall');
  has(c.run('help').out, 'router ospf', 'IOS firewall help is the router command set');
  delete net.devices.fw.firewallOS; c.on('h1'); c.on('fw');
  eq(c.run('iptables -L').code, 0, 'generic firewall is Linux again');
});

test('an ISAKMP key re-keys a tunnel the scenario built with a wrong key', () => {
  const net = campus();
  net.devices.r1.ifaces.Tunnel0 = { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('203.0.113.2'), key: 'WRONG' };
  ios(net, 'r1', ['crypto isakmp key RIGHT address 203.0.113.2']);
  eq(net.devices.r1.ifaces.Tunnel0.key, 'RIGHT', 'scenario tunnel picks up the configured key');
  ios(net, 'r1', ['no crypto isakmp key RIGHT address 203.0.113.2']);
  eq(net.devices.r1.ifaces.Tunnel0.key, undefined, 'removing the key clears what IOS installed');
});

test('IOS answers ? and help in every mode, and show ? lists only this device type\'s show commands', () => {
  const c = makeCLI(campus(), 'r1'); c.run('enable'); c.run('configure terminal'); c.run('interface eth0');
  for (const q of ['?', 'help']) { const r = c.run(q); eq(r.code, 0, q + ' in interface mode'); has(r.out, 'Cisco IOS', q + ' prints the IOS reference'); }
  eq(c.iosMode, 'interface', '? keeps the mode');
  const routerShow = c.run('show ?').out;
  has(routerShow, 'ip route', 'router show ? lists routing'); eq(/vlan brief/.test(routerShow), false, 'router show ? has no switching');
  c.on('sw1'); const swShow = c.run('show ?').out;
  has(swShow, 'vlan brief', 'switch show ? lists VLANs'); eq(/ip route/.test(swShow), false, 'switch show ? has no routing');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
