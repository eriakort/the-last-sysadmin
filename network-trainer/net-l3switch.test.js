#!/usr/bin/env node
// Switching depth: SVIs and ip routing, routed ports, DTP, BPDU guard and
// errdisable recovery, root guard, CDP/LLDP, and switch feature configuration.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const lacks = (s, sub, m) => { if (String(s).includes(sub)) throw new Error(`${m}: output still contains ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const sw = id => ({ id, kind: 'switch', ifaces: { p1: { up: true }, p2: { up: true }, p3: { up: true }, p4: { up: true } } });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: { ip: ip(a), mask: 24, up: true } }, routes: gw ? [{ dest: 0, mask: 0, via: ip(gw) }] : [] });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true } }, routes: [], acls: [] });
function lab(devices, links) {
  const net = { devices, links };
  const inner = makeCLI(net, Object.keys(devices)[0]);
  const c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.try = (dev, cmds) => { c.on(dev); c.run('enable'); c.run('configure terminal'); let r; for (const l of cmds) r = c.run(l); c.run('end'); return r; };
  return c;
}
// h1 (VLAN 10) and h2 (VLAN 20) on sw1, with SVIs as their gateways.
function interVlan() {
  const c = lab({ sw1: sw('sw1'), h1: host('h1', '10.10.0.10', '10.10.0.1'), h2: host('h2', '10.20.0.10', '10.20.0.1') },
    [link('h1', 'eth0', 'sw1', 'p1'), link('h2', 'eth0', 'sw1', 'p2')]);
  c.cfg('sw1', ['vlan 10', 'vlan 20', 'interface p1', 'switchport mode access', 'switchport access vlan 10', 'interface p2', 'switchport mode access', 'switchport access vlan 20',
    'interface vlan 10', 'ip address 10.10.0.1 255.255.255.0', 'interface vlan 20', 'ip address 10.20.0.1 255.255.255.0']);
  return c;
}

test('SVIs start shut down, follow autostate, and route only with ip routing', () => {
  const c = interVlan();
  has(c.show('sw1', 'show ip interface brief'), 'Vlan10                  10.10.0.1        YES manual administratively down down', 'a new SVI is shut down');
  c.cfg('sw1', ['interface vlan 10', 'no shutdown', 'interface vlan 20', 'no shutdown', 'interface vlan 30', 'ip address 10.30.0.1 255.255.255.0', 'no shutdown']);
  has(c.show('sw1', 'show ip interface brief'), 'Vlan30                  10.30.0.1        YES manual up          down', 'no port carries VLAN 30, so the SVI line protocol stays down');
  eq(M.ping(c.net, 'h1', ip('10.10.0.1')).ok, true, 'h1 reaches its gateway SVI');
  const r = M.ping(c.net, 'h1', ip('10.20.0.10'));
  eq(r.ok, false, 'no routing yet'); has(r.reason, 'ip routing is disabled', 'the reason names ip routing');
  c.cfg('sw1', ['ip routing']);
  eq(M.ping(c.net, 'h1', ip('10.20.0.10')).ok, true, 'inter-VLAN routing through the SVIs');
  has(c.show('sw1', 'show ip route'), 'C        10.20.0.0/24 is directly connected, Vlan20', 'the switch has a routing table');
  has(c.show('sw1', 'show running-config'), 'ip routing', 'running-config');
});

test('routed ports and routing protocols on a Layer 3 switch', () => {
  const c = lab({ sw1: sw('sw1'), r1: router('r1'), h1: host('h1', '10.10.0.10', '10.10.0.1') }, [link('h1', 'eth0', 'sw1', 'p1'), link('r1', 'eth0', 'sw1', 'p4')]);
  has(c.try('sw1', ['interface p4', 'ip address 10.0.0.2 255.255.255.252']).out, 'IP addresses may not be configured on L2 links', 'a switchport takes no address');
  has(c.try('sw1', ['router ospf 1']).out, 'IP routing not enabled', 'routing protocols need ip routing');
  c.cfg('sw1', ['ip routing', 'vlan 10', 'interface p1', 'switchport access vlan 10', 'interface vlan 10', 'ip address 10.10.0.1 255.255.255.0', 'no shutdown',
    'interface p4', 'no switchport', 'ip address 10.0.0.2 255.255.255.252', 'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0']);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.0.1 255.255.255.252', 'interface eth1', 'ip address 192.168.1.1 255.255.255.0', 'router ospf 1', 'network 0.0.0.0 255.255.255.255 area 0']);
  eq(M.ospfNeighbors(c.net, 'sw1').some(n => n.id === 'r1' && n.state === 'FULL'), true, 'the switch forms an OSPF adjacency over its routed port');
  has(c.show('r1', 'show ip route ospf'), '10.10.0.0/24', 'the router learns the VLAN subnet');
  eq(M.ping(c.net, 'h1', ip('192.168.1.1')).ok, true, 'end to end');
  has(c.show('sw1', 'show interfaces p4 switchport'), 'Switchport: Disabled', 'the routed port is not a switchport');
  has(c.show('sw1', 'show running-config'), 'interface p4\n ip address 10.0.0.2 255.255.255.252\n no switchport', 'running-config shows the routed port');
});

test('a switch without ip routing uses ip default-gateway for its own traffic', () => {
  const c = lab({ sw1: sw('sw1'), r1: router('r1'), srv: host('srv', '192.168.1.10', '192.168.1.1') }, [link('r1', 'eth0', 'sw1', 'p1'), link('srv', 'eth0', 'r1', 'eth1')]);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.0.1 255.255.255.0', 'interface eth1', 'ip address 192.168.1.1 255.255.255.0']);
  c.cfg('sw1', ['interface vlan 1', 'ip address 10.0.0.2 255.255.255.0', 'no shutdown']);
  eq(M.ping(c.net, 'sw1', ip('192.168.1.10')).ok, false, 'no gateway yet');
  c.cfg('sw1', ['ip default-gateway 10.0.0.1']);
  eq(M.ping(c.net, 'sw1', ip('192.168.1.10')).ok, true, 'management traffic leaves through the default gateway');
});

test('DTP negotiation: auto/auto stays access, desirable or trunk on one side trunks', () => {
  const c = lab({ sw1: sw('sw1'), sw2: sw('sw2') }, [link('sw1', 'p4', 'sw2', 'p4')]);
  c.cfg('sw1', ['interface p4', 'switchport mode dynamic auto']);
  c.cfg('sw2', ['interface p4', 'switchport mode dynamic auto']);
  has(c.show('sw1', 'show interfaces p4 switchport'), 'Administrative Mode: dynamic auto\nOperational Mode: static access', 'auto + auto = access');
  c.cfg('sw2', ['interface p4', 'switchport mode dynamic desirable']);
  has(c.show('sw1', 'show interfaces p4 switchport'), 'Operational Mode: trunk', 'desirable + auto = trunk');
  c.cfg('sw2', ['interface p4', 'switchport mode trunk', 'switchport nonegotiate']);
  has(c.show('sw1', 'show interfaces p4 switchport'), 'Operational Mode: static access', 'nonegotiate sends no DTP, so auto stays access');
  has(c.show('sw2', 'show interfaces p4 switchport'), 'Negotiation of Trunking: Off', 'show nonegotiate');
  has(c.try('sw2', ['interface p4', 'switchport mode dynamic desirable']).out, "Conflict between 'nonegotiate' and 'dynamic' status", 'IOS refuses dynamic with nonegotiate');
  has(c.show('sw1', 'show running-config'), ' switchport mode dynamic auto', 'running-config keeps the admin mode');
});

test('BPDU guard err-disables an edge port that hears a switch; errdisable recovery', () => {
  const c = lab({ sw1: sw('sw1'), sw2: sw('sw2') }, [link('sw1', 'p1', 'sw2', 'p1')]);
  c.cfg('sw1', ['interface p1', 'spanning-tree portfast', 'spanning-tree bpduguard enable']);
  has(c.show('sw1', 'show interfaces status err-disabled'), 'err-disabled bpduguard', 'the port is err-disabled');
  has(M.systemLog(c.net, 'sw1').map(x => x.message).join('\n'), '%SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port p1 with BPDU Guard enabled', 'log message');
  c.cfg('sw1', ['interface p1', 'shutdown', 'no shutdown']);
  has(c.show('sw1', 'show interfaces status err-disabled'), 'p1', 'bouncing the port while the switch is still attached err-disables it again');
  c.cfg('sw1', ['errdisable recovery cause bpduguard', 'interface p1', 'spanning-tree bpduguard disable']);
  lacks(c.show('sw1', 'show interfaces status err-disabled'), 'p1  ', 'recovery brings the port back once the cause is gone');
  has(c.show('sw1', 'show errdisable recovery'), 'bpduguard                    Enabled', 'show errdisable recovery');
  c.cfg('sw1', ['interface p1', 'no spanning-tree bpduguard', 'no spanning-tree portfast', 'exit', 'spanning-tree portfast default', 'spanning-tree portfast bpduguard default']);
  has(c.show('sw1', 'show interfaces status err-disabled'), 'p1', 'global portfast and bpduguard defaults apply to access ports');
  has(c.show('sw1', 'show spanning-tree summary'), 'PortFast BPDU Guard Default            is enabled', 'summary');
});

test('root guard blocks a port that receives superior BPDUs', () => {
  const c = lab({ core: sw('core'), acc: sw('acc'), rogue: sw('rogue') }, [link('core', 'p1', 'acc', 'p1'), link('acc', 'p2', 'rogue', 'p1')]);
  c.cfg('core', ['spanning-tree vlan 1 priority 4096']);
  c.cfg('acc', ['interface p2', 'spanning-tree guard root']);
  eq(M.spanningTree(c.net, 1).switches.acc.ports.p2.role, 'designated', 'no superior BPDUs yet');
  c.cfg('rogue', ['spanning-tree vlan 1 priority 0']);
  const t = M.spanningTree(c.net, 1);
  eq(t.switches.acc.ports.p2.role, 'root-inconsistent', 'the guarded port goes root-inconsistent');
  eq(t.switches.acc.root, 'core', 'the legitimate root is kept');
  has(c.show('acc', 'show spanning-tree inconsistentports'), 'Root Inconsistent', 'inconsistentports');
  has(c.show('acc', 'show spanning-tree'), '*ROOT_Inc', 'show spanning-tree marks the port');
});

test('CDP and LLDP neighbors, and a CDP native VLAN mismatch', () => {
  const c = lab({ sw1: sw('sw1'), sw2: sw('sw2'), r1: router('r1') }, [link('sw1', 'p4', 'sw2', 'p4'), link('r1', 'eth0', 'sw1', 'p1')]);
  c.cfg('r1', ['hostname R1', 'interface eth0', 'ip address 10.0.0.1 255.255.255.0']);
  const cdp = c.show('sw1', 'show cdp neighbors');
  has(cdp, 'sw2              p4                180        S I         p4', 'switch neighbor'); has(cdp, 'R1               p1', 'router neighbor by hostname');
  has(c.show('sw1', 'show cdp neighbors detail'), 'IP address: 10.0.0.1', 'detail shows the address');
  c.cfg('sw1', ['interface p1', 'no cdp enable']);
  lacks(c.show('sw1', 'show cdp neighbors'), 'R1', 'no cdp enable hides the neighbor');
  has(c.show('sw1', 'show lldp neighbors').toString(), 'LLDP is not enabled', 'LLDP is off by default');
  c.cfg('sw1', ['lldp run']); c.cfg('sw2', ['lldp run']);
  has(c.show('sw1', 'show lldp neighbors'), 'sw2                 p4', 'LLDP neighbor once both run LLDP');
  c.cfg('sw1', ['vlan 99', 'interface p4', 'switchport mode trunk', 'switchport trunk native vlan 99']);
  c.cfg('sw2', ['interface p4', 'switchport mode trunk']);
  has(M.systemLog(c.net, 'sw1').map(x => x.message).join('\n'), '%CDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch discovered on p4 (99), with sw2 p4 (1).', 'CDP reports the native VLAN mismatch');
});

test('STP mode, voice VLAN, storm-control and SPAN configuration', () => {
  const c = lab({ sw1: sw('sw1') }, []);
  c.cfg('sw1', ['spanning-tree mode rapid-pvst', 'vlan 150', 'interface p1', 'switchport voice vlan 150', 'storm-control broadcast level 20', 'storm-control action shutdown',
    'exit', 'monitor session 1 source interface p1', 'monitor session 1 destination interface p3']);
  has(c.try('sw1', ['spanning-tree mode stp']).out, 'Use spanning-tree mode pvst | rapid-pvst | mst', 'unknown modes are refused (MST has its own tests)');
  has(c.show('sw1', 'show interfaces p1 switchport'), 'Voice VLAN: 150', 'voice VLAN');
  has(c.show('sw1', 'show storm-control'), 'p1        broadcast  20.00%    shutdown', 'storm-control');
  has(c.show('sw1', 'show monitor session 1'), 'Both               : p1\nDestination Ports      : p3', 'SPAN session');
  has(c.show('sw1', 'show spanning-tree summary'), 'Switch is in rapid-pvst mode', 'STP mode');
  const run = c.show('sw1', 'show running-config');
  for (const l of ['spanning-tree mode rapid-pvst', ' switchport voice vlan 150', ' storm-control broadcast level 20.00', 'monitor session 1 source interface p1', 'monitor session 1 destination interface p3']) has(run, l, 'running-config keeps ' + l);
});

test('uRPF strict/loose CLI, forwarding anti-spoofing, and assurance/security checks', () => {
  const C = require('./net-checks');
  const net = {
    devices: {
      ext: host('ext', '203.0.113.10', '203.0.113.1'),
      r1: {
        id: 'r1', kind: 'router',
        ifaces: { eth0: { ip: ip('10.10.0.1'), mask: 24, up: true }, eth1: { ip: ip('203.0.113.1'), mask: 24, up: true } },
        routes: [], acls: []
      },
      srv: host('srv', '10.10.0.10', '10.10.0.1')
    },
    links: [link('ext', 'eth0', 'r1', 'eth1'), link('srv', 'eth0', 'r1', 'eth0')]
  };
  const c = lab(net.devices, net.links);
  eq(C.spoofBlocked(c.net, 'ext', '10.10.0.50', '10.10.0.10').ok, false, 'without uRPF spoofed source passes');
  c.cfg('r1', ['interface eth1', 'ip verify unicast source reachable-via rx']);
  has(c.show('r1', 'show ip interface eth1'), 'IP verify source reachable-via is rx', 'show ip interface displays uRPF');
  has(c.show('r1', 'show running-config'), ' ip verify unicast source reachable-via rx', 'running-config persists uRPF');
  eq(C.urpfEnabled(c.net, 'r1', 'eth1', 'rx').ok, true, 'urpfEnabled check passes');
  eq(C.spoofBlocked(c.net, 'ext', '10.10.0.50', '10.10.0.10').ok, true, 'strict uRPF drops spoofed internal source');
  eq(C.spoofBlocked(c.net, 'ext', '192.0.2.50', '10.10.0.10').ok, true, 'strict uRPF drops unroutable source');
  eq(M.ping(c.net, 'ext', ip('10.10.0.10')).ok, true, 'legitimate source still reaches srv');
  c.cfg('r1', ['interface eth1', 'no ip verify unicast source reachable-via rx', 'ip verify unicast source reachable-via any']);
  eq(C.urpfEnabled(c.net, 'r1', 'eth1', 'any').ok, true, 'loose mode uRPF verified');
  eq(C.spoofBlocked(c.net, 'ext', '10.10.0.50', '10.10.0.10').ok, false, 'loose uRPF permits any FIB-reachable prefix regardless of ingress iface');
  eq(C.spoofBlocked(c.net, 'ext', '192.0.2.50', '10.10.0.10').ok, true, 'loose uRPF still drops completely unroutable source');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
