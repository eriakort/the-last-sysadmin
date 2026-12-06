(function (global) {
  'use strict';

  function createCCNACurriculum(M) {
    // CCNA 200-301 Practice Track — missions across all 6 domains
    const { ip } = M;

const H = (id, a, p, gw) => ({ id, kind: 'host', ifaces: { eth0: a ? { ip: ip(a), mask: p, up: true } : { up: true } }, routes: gw ? [{ dest: 0, mask: 0, via: ip(gw) }] : [] });
const SRV = (id, a, p, gw, services) => ({ ...H(id, a, p, gw), services });
const SW = (id, ports) => ({ id, kind: 'switch', ifaces: Object.fromEntries(ports.map(x => [x.n, { up: true, ...(x.v != null ? { vlan: x.v } : {}) }])) });
const R = (id, kind, ifaces, routes, acls) => ({ id, kind, ifaces, routes: routes || [], acls: acls || [] });
const iface = (a, p) => ({ ip: ip(a), mask: p, up: true });
const L = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const T = 'ccna', C1 = 'CCNA · Network Fundamentals', C2 = 'CCNA · Network Access', C3 = 'CCNA · IP Connectivity', C4 = 'CCNA · IP Services', C5 = 'CCNA · Security Fundamentals', C6 = 'CCNA · Automation & Programmability';
const D1 = '1.0 Network Fundamentals', D2 = '2.0 Network Access', D3 = '3.0 IP Connectivity', D4 = '4.0 IP Services', D5 = '5.0 Security Fundamentals', D6 = '6.0 Automation and Programmability';
const SW2 = id => SW(id, [{ n: 'p1' }, { n: 'p2' }]);

const ccnaChapters = [

  { id: 'ccna-subnet-basics',
    chapter: C1,
    track: T,
    domain: D1,
    title: 'Basic IPv4 subnetting',
    story: 'You are given a host that needs to be placed in the correct subnet so it can reach a server on the same Layer-2 segment.',
    objective: 'Configure h1 with an address in 192.168.10.0/24 so it can reach the server at 192.168.10.10.',
    ticket: { id: 'CCNA-001', from: 'Lab', priority: 'P3', symptom: 'Host cannot reach local server — address missing or wrong subnet.' },
    diagnose: { q: 'What is the minimum you must configure on h1 for local connectivity?', options: ['An IP address and mask in the same subnet as the server', 'A default gateway', 'A static route on the switch'], answer: 0, because: 'On the same subnet, only matching IP/mask is required; the switch floods/forwards frames.' },
    console: 'h1',
    hints: ['Use `ip addr add 192.168.10.20/24 dev eth0`', 'Then verify with `ping 192.168.10.10`'],
    build: () => ({
      devices: { h1: H('h1'), srv: SRV('srv', '192.168.10.10', 24, null, { 80: 'http' }), sw1: SW2('sw1') },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw1', 'p2')]
    }),
    success: [{ type: 'subnet_correct', dev: 'h1', iface: 'eth0', cidr: '192.168.10.0/24' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [['h1', 'ip addr add 192.168.10.20/24 dev eth0']]
  },

  { id: 'ccna-vlan-access',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'VLAN access port',
    story: 'Two hosts must be isolated on VLAN 20 while sharing the same physical switch.',
    objective: 'Put both access ports into VLAN 20 and confirm the hosts can communicate.',
    ticket: { id: 'CCNA-002', from: 'Lab', priority: 'P2', symptom: 'Hosts on different VLANs cannot talk; need them on the same VLAN.' },
    diagnose: { q: 'Which configuration places a host into a specific VLAN?', options: ['Access port VLAN assignment on the switch', 'Trunk allowed list only', 'Router subinterface'], answer: 0, because: 'Access ports carry a single untagged VLAN.' },
    console: 'sw1',
    hints: ['On the switch, set the port VLAN (simulator uses iface.vlan).', 'Both ports must be in VLAN 20.'],
    build: () => ({
      devices: {
        h1: H('h1', '10.20.20.10', 24),
        h2: H('h2', '10.20.20.20', 24),
        sw1: SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 30 }])
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('h2', 'eth0', 'sw1', 'p2')]
    }),
    success: [{ type: 'reachable', a: 'h1', b: 'h2' }],
    solution: [
      ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'vlan 20'], ['sw1', 'exit'],
      ['sw1', 'interface p1'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 20'], ['sw1', 'exit'],
      ['sw1', 'interface p2'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 20'],
      ['sw1', 'end'], ['sw1', 'show vlan brief']
    ]
  },

  { id: 'ccna-static-route',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Static route to remote subnet',
    story: 'A remote network is reachable only via a next-hop router. The local router is missing the route.',
    objective: 'Add a static route on r1 for 10.0.50.0/24 via the point-to-point neighbor so the host can reach the remote server.',
    ticket: { id: 'CCNA-003', from: 'Lab', priority: 'P1', symptom: 'Remote subnet unreachable — no route on the gateway.' },
    diagnose: { q: 'What does a router need to forward traffic to a non-connected network?', options: ['A route (static or dynamic) with a valid next hop', 'Only an interface IP', 'A default gateway on the remote host'], answer: 0, because: 'Forwarding decision uses the routing table.' },
    console: 'r1',
    hints: ['Next hop on the P2P link is 10.1.1.2', 'Command form (configure terminal): `ip route 10.0.50.0 255.255.255.0 10.1.1.2`'],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.10.10', 24, '10.0.10.1'),
        srv: SRV('srv', '10.0.50.10', 24, '10.0.50.1', { 80: 'http' }),
        r1: R('r1', 'router', { eth0: iface('10.0.10.1', 24), eth1: iface('10.1.1.1', 30) }),
        r2: R('r2', 'router', { eth0: iface('10.1.1.2', 30), eth1: iface('10.0.50.1', 24) }, [{ dest: ip('10.0.10.0'), mask: 24, via: ip('10.1.1.1') }]),
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'r2', 'eth0'),
        L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
      ]
    }),
    success: [{ type: 'route_exists', dev: 'r1', cidr: '10.0.50.0/24' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'ip route 10.0.50.0 255.255.255.0 10.1.1.2'], ['r1', 'end'],
      ['r1', 'show ip route']
    ]
  }

,
  { id: 'ccna-trunk-allowed-vlan',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Carry the right VLANs across a trunk',
    story: 'Two access switches serve the same user VLAN. The inter-switch uplink is operational, but its allowed-VLAN list excludes VLAN 10. The hosts share an IPv4 subnet, yet Layer-2 traffic cannot cross the uplink.',
    objective: 'Configure both ends of the uplink as trunks, allow VLANs 10 and 20, and restore connectivity between h1 and srv.',
    ticket: { id: 'CCNA-004', from: 'Switching lab', priority: 'P2', symptom: 'Users on different access switches cannot reach the file server, while the uplink remains up.' },
    diagnose: { q: 'The access ports are in VLAN 10 and the trunk is up, but VLAN 10 is absent from the trunk allow-list. What should you change?', options: ['Permit VLAN 10 on the trunk at both ends', 'Change the hosts to different subnets', 'Disable spanning tree'], answer: 0, because: 'A trunk forwards only VLANs in its allowed list. Both ends must carry VLAN 10 for the same broadcast domain to span the switches.' },
    console: 'sw1',
    hints: ['Inspect show interfaces trunk on both switches.', 'The physical uplink is already up; its allowed-VLAN list is the fault.', 'On both ends use interface p2 or interface p1, switchport mode trunk, and switchport trunk allowed vlan 10,20.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2' }]);
      const sw2 = SW('sw2', [{ n: 'p1' }, { n: 'p2', v: 10 }]);
      sw1.vlans = [1, 10, 20]; sw2.vlans = [1, 10, 20];
      sw1.ifaces.p2.mode = 'trunk'; sw1.ifaces.p2.allowedVlans = [20];
      sw2.ifaces.p1.mode = 'trunk'; sw2.ifaces.p1.allowedVlans = [20];
      return { devices: {
        h1: H('h1', '10.30.0.10', 24), srv: SRV('srv', '10.30.0.20', 24, null, { 445: 'smb' }), sw1, sw2
      }, links: [L('h1', 'eth0', 'sw1', 'p1'), L('sw1', 'p2', 'sw2', 'p1'), L('srv', 'eth0', 'sw2', 'p2')] };
    },
    success: [{ type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [
      ['sw1', "enable"],
      ['sw1', "configure terminal"],
      ['sw1', "interface p2"],
      ['sw1', "switchport mode trunk"],
      ['sw1', "switchport trunk allowed vlan 10,20"],
      ['sw1', "end"],
      ['sw2', "enable"],
      ['sw2', "configure terminal"],
      ['sw2', "interface p1"],
      ['sw2', "switchport mode trunk"],
      ['sw2', "switchport trunk allowed vlan 10,20"],
      ['sw2', "end"]
    ]
  },

  { id: 'ccna-stp-root-election',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Elect the intended STP root bridge',
    story: 'Three campus switches form a redundant triangle. The access layer has become the root bridge after an unintended priority change. Restore the distribution switch as the root and verify the redundant path is safely blocked.',
    objective: 'Make sw3 the root bridge for VLAN 10, confirm sw2/p1 is blocking, and verify h1 can still reach srv.',
    ticket: { id: 'CCNA-005', from: 'Campus switching lab', priority: 'P1', symptom: 'The wrong switch is root for VLAN 10 and a redundant path is not in the expected state.' },
    diagnose: { q: 'Which STP setting determines the preferred root bridge when switches exchange bridge information?', options: ['The lowest bridge priority, with bridge ID breaking ties', 'The highest interface speed', 'The switch with the most access ports'], answer: 0, because: 'STP elects the lowest bridge ID. Lowering the intended root bridge priority makes its role deterministic.' },
    console: 'sw3',
    hints: ["Run show spanning-tree vlan 10 on the switches and identify the current root.", "A lower bridge priority wins the election.", "On sw3, in configure terminal, run spanning-tree vlan 10 priority 4096, then verify the root and blocked port."],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2' }, { n: 'p3' }]);
      const sw2 = SW2('sw2');
      const sw3 = SW('sw3', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3', v: 10 }]);
      for (const sw of [sw1, sw2, sw3]) sw.vlans = [1, 10];
      for (const [sw, ports] of [[sw1,['p2','p3']],[sw2,['p1','p2']],[sw3,['p1','p2']]]) {
        for (const port of ports) { sw.ifaces[port].mode = 'trunk'; sw.ifaces[port].allowedVlans = [10]; }
      }
      return { devices: {
        h1: H('h1', '10.40.0.10', 24), srv: SRV('srv', '10.40.0.20', 24, null, { 445: 'smb' }), sw1, sw2, sw3
      }, links: [
        L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw3', 'p3'),
        L('sw1', 'p2', 'sw2', 'p1'), L('sw2', 'p2', 'sw3', 'p1'), L('sw3', 'p2', 'sw1', 'p3')
      ] };
    },
    success: [
      { type: 'stp_root', dev: 'sw1', vlan: 10, root: 'sw3' },
      { type: 'stp_blocked', dev: 'sw2', vlan: 10, port: 'p1' },
      { type: 'mac_entry', dev: 'sw1', vlan: 10, device: 'h1', port: 'p1' },
      { type: 'mac_entry', dev: 'sw1', vlan: 10, device: 'srv', port: 'p3' },
      { type: 'reachable', a: 'h1', b: 'srv' }
    ],
    solution: [
      ['sw3', "enable"],
      ['sw3', "configure terminal"],
      ['sw3', "spanning-tree vlan 10 priority 4096"],
      ['sw3', "end"],
      ['h1', "ping srv"],
      ['sw1', "show spanning-tree vlan 10"],
      ['sw1', "show mac address-table dynamic"]
    ]
  },

  { id: 'ccna-etherchannel-lacp',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Bundle redundant links with LACP',
    story: 'Two distribution switches have parallel physical uplinks. Spanning tree blocks one independent link to prevent a loop. The design calls for an LACP EtherChannel so the two links operate as one logical connection.',
    objective: 'Configure both physical links on both switches in LACP channel-group 1 and verify the bundle is up while h1 can reach srv.',
    ticket: { id: 'CCNA-006', from: 'Switching lab', priority: 'P2', symptom: 'One of two parallel uplinks is blocked and the intended link redundancy is not being used.' },
    diagnose: { q: 'Which negotiation protocol can dynamically form an EtherChannel using active/passive modes?', options: ['LACP', 'STP', 'VTP'], answer: 0, because: 'LACP negotiates link aggregation. Both ends must configure compatible channel-group membership for the member links to form one bundle.' },
    console: 'sw1',
    hints: ['Configure the same channel-group number on both ends of each physical link.', 'Use LACP active mode on p3 and p4 of both switches.', 'Verify with show etherchannel summary and check end-to-end reachability.'],
    build: () => ({
      devices: {
        h1: H('h1', '10.40.0.10', 24), srv: SRV('srv', '10.40.0.20', 24, null, { 445: 'smb' }),
        sw1: { ...SW('sw1', [{ n: 'p1' }, { n: 'p3' }, { n: 'p4' }]), stpPriority: 4096 },
        sw2: SW('sw2', [{ n: 'p1' }, { n: 'p3' }, { n: 'p4' }])
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw2', 'p1'), L('sw1', 'p3', 'sw2', 'p3'), L('sw1', 'p4', 'sw2', 'p4')]
    }),
    success: [
      { type: 'etherchannel_up', dev: 'sw1', group: 1 },
      { type: 'etherchannel_up', dev: 'sw2', group: 1 },
      { type: 'reachable', a: 'h1', b: 'srv' }
    ],
    solution: [
      ['sw1', "enable"],
      ['sw1', "configure terminal"],
      ['sw1', "interface p3"],
      ['sw1', "channel-group 1 mode active"],
      ['sw1', "interface p4"],
      ['sw1', "channel-group 1 mode active"],
      ['sw1', "end"],
      ['sw2', "enable"],
      ['sw2', "configure terminal"],
      ['sw2', "interface p3"],
      ['sw2', "channel-group 1 mode active"],
      ['sw2', "interface p4"],
      ['sw2', "channel-group 1 mode active"],
      ['sw2', "end"]
    ]
  }


  ,{
    id: 'ccna-ospf-single-area',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Establish a single-area OSPF neighbor',
    story: 'A new branch router is cabled and addressed. HQ can reach its directly connected neighbor, but the branch LAN is missing from the routing table because OSPF has not been enabled on the required interfaces.',
    objective: 'Enable OSPF area 0 on the transit and LAN-facing interfaces, form the r1-r2 adjacency, learn 10.0.50.0/24 on r1, and restore HQ-to-branch reachability.',
    ticket: { id: 'CCNA-007', from: 'Routing lab', priority: 'P1', symptom: 'The branch link is up, but HQ has no route to the branch LAN and users cannot reach its application server.' },
    diagnose: { q: 'The routers can ping each other on 10.0.12.0/24, but r1 has no route to 10.0.50.0/24. What must be configured?', options: ['Enable OSPF in area 0 on the transit link and advertise the branch LAN', 'Add the branch LAN as a VLAN on the access switch', 'Change the transit link to a trunk'], answer: 0, because: 'IP reachability to the neighbor is already present. OSPF must run on both ends of the transit link, and r2 must include its branch-facing interface in area 0 so the LAN is advertised.' },
    console: 'r1',
    hints: ["Check show ip ospf neighbor on r1 before making changes.", "Enable area 0 on r1 eth1 and r2 eth0 with `ip ospf 1 area 0` in interface mode to form the adjacency.", "Enable area 0 on r2 eth1 to advertise 10.0.50.0/24 and on r1 eth0 to advertise the HQ LAN, then verify show ip route and ping the server."],
    build: () => ({
      devices: {
        hq: H('hq', '10.0.1.10', 24, '10.0.1.1'),
        app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('10.0.12.1', 24) }),
        r2: R('r2', 'router', { eth0: iface('10.0.12.2', 24), eth1: iface('10.0.50.1', 24) }),
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [
        L('hq', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'r2', 'eth0'),
        L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
      ]
    }),
    success: [
      { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
      { type: 'ospf_route', dev: 'r1', cidr: '10.0.50.0/24' },
      { type: 'reachable', a: 'hq', b: 'app' }
    ],
    solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "interface eth1"],
      ['r1', "ip ospf 1 area 0"],
      ['r1', "end"],
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "interface eth0"],
      ['r2', "ip ospf 1 area 0"],
      ['r2', "interface eth1"],
      ['r2', "ip ospf 1 area 0"],
      ['r2', "end"],
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "interface eth0"],
      ['r1', "ip ospf 1 area 0"],
      ['r1', "end"],
      ['r1', "show ip ospf neighbor"],
      ['r1', "show ip route"]
    ]
  }


  ,{
    id: 'ccna-hsrp-failover',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Restore gateway redundancy with HSRP',
    story: 'The campus gateway is configured with HSRP, but its active router has lost the upstream path. The standby router is healthy and can reach the application network. Configure interface tracking so the virtual gateway moves to the healthy router automatically.',
    objective: 'Configure HSRP group 10 on both LAN interfaces, make r1 preferred while healthy, track its upstream interface, trigger failover, and verify h1 can still reach the application server through r2.',
    ticket: { id: 'CCNA-008', from: 'Campus routing lab', priority: 'P1', symptom: 'The active gateway has lost its upstream link, but clients continue sending traffic to it instead of the healthy standby router.' },
    diagnose: { q: 'What allows HSRP to move the active gateway role when an upstream interface fails?', options: ['Track the upstream interface and decrement the HSRP priority', 'Change the client default gateway to the standby router manually', 'Disable HSRP on both routers'], answer: 0, because: 'HSRP interface tracking reduces the local router priority when the tracked interface fails, allowing the healthier peer to become active while clients keep using the virtual IP.' },
    console: 'r1',
    hints: ['Inspect show standby brief on r1 and r2 before changing anything.', 'Use the same HSRP group and virtual IP on both routers; give r1 priority 110 and r2 priority 100.', 'On r1 track eth1 with a decrement of 30, then shut eth1 to simulate the upstream failure. Verify r2 is Active and ping the application server from h1.'],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.10.10', 24, '10.0.10.1'),
        app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
        r1: R('r1', 'router', {
          eth0: iface('10.0.10.2', 24), eth1: iface('10.0.12.1', 30)
        }, [{ dest: ip('10.0.50.0'), mask: 24, via: ip('10.0.12.2') }]),
        r2: R('r2', 'router', {
          eth0: iface('10.0.10.3', 24), eth1: iface('10.0.12.2', 30), eth2: iface('10.0.50.1', 24)
        }, [{ dest: ip('10.0.10.0'), mask: 24, via: ip('10.0.12.1') }]),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
        sw2: SW2('sw2')
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r2', 'eth0', 'sw1', 'p3'),
        L('r1', 'eth1', 'r2', 'eth1'),
        L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth2', 'sw2', 'p2')
      ]
    }),
    success: [
      { type: 'hsrp_state', dev: 'r1', iface: 'eth0', state: 'Standby' },
      { type: 'hsrp_state', dev: 'r2', iface: 'eth0', state: 'Active' },
      { type: 'reachable', a: 'h1', b: 'app' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'],
      ['r1', 'standby 10 ip 10.0.10.1'], ['r1', 'standby 10 priority 110'], ['r1', 'standby 10 preempt'],
      ['r1', 'standby 10 track eth1 decrement 30'], ['r1', 'end'],
      ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'interface eth0'],
      ['r2', 'standby 10 ip 10.0.10.1'], ['r2', 'standby 10 priority 100'], ['r2', 'standby 10 preempt'], ['r2', 'end'],
      ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth1'], ['r1', 'shutdown'], ['r1', 'end'],
      ['h1', 'ping 10.0.50.10'], ['r2', 'show standby brief']
    ]
  }


  ,{
    id: 'ccna-ipv6-addressing',
    chapter: C1,
    track: T,
    domain: D1,
    title: 'Restore IPv6 host addressing',
    story: 'A new workstation has been connected to the engineering LAN. IPv4 is not used on this isolated segment; the server is configured for IPv6, but the workstation has no IPv6 address and cannot reach it.',
    objective: 'Assign h1 a valid address in 2001:db8:10::/64 and verify two-way IPv6 connectivity to the engineering server.',
    ticket: { id: 'CCNA-009', from: 'Dual-stack fundamentals lab', priority: 'P2', symptom: 'The engineering workstation cannot reach its IPv6-only server after a network refresh.' },
    diagnose: { q: 'The server is 2001:db8:10::10/64 and h1 is on the same Layer-2 segment. What does h1 need for basic same-subnet IPv6 connectivity?', options: ['A unique IPv6 address and matching /64 prefix on its interface', 'An IPv4 default gateway', 'A static IPv4 route on the switch'], answer: 0, because: 'For same-link communication, the host needs a unique IPv6 address in the server subnet. A router or default route is not required for this local exchange.' },
    console: 'h1',
    hints: ['Inspect the current interface state with ip addr show.', 'Use the documentation prefix 2001:db8:10::/64 and choose an unused host address.', 'Configure 2001:db8:10::20/64 on eth0, then verify with ping6 2001:db8:10::10.'],
    build: () => ({
      devices: {
        h1: H('h1'),
        srv: { ...H('srv'), services: { 443: 'https' }, ifaces: { eth0: { ip6: '2001:db8:10::10', mask6: 64, up: true } } },
        sw1: SW2('sw1')
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw1', 'p2')]
    }),
    success: [{ type: 'reachable6', a: 'h1', b: 'srv' }],
    solution: [
      ['h1', 'ip addr add 2001:db8:10::20/64 dev eth0'],
      ['h1', 'ping6 2001:db8:10::10']
    ]
  }


  ,{
    id: 'ccna-extended-acl',
    chapter: C5,
    track: T,
    domain: D5,
    title: 'Filter application access with an extended ACL',
    story: 'A campus application must remain available to the IT admin workstation, while the guest workstation must be denied HTTPS access. Both networks currently reach the server because the edge router has no traffic filter.',
    objective: 'Create an extended ACL that permits HTTPS from the admin host, denies HTTPS from the guest host, permits other IP traffic, and apply it outbound on the server-facing interface.',
    ticket: { id: 'CCNA-010', from: 'Network security lab', priority: 'P1', symptom: 'Guest devices can open the internal management portal, which should be restricted to IT.' },
    diagnose: { q: 'Which ACL type can match both source and destination addresses plus TCP destination port 443?', options: ['Extended ACL', 'Standard ACL', 'VLAN access port'], answer: 0, because: 'Extended ACLs can match protocol, source, destination and TCP/UDP ports, allowing precise application access control.' },
    console: 'r1',
    hints: ['Use an extended named ACL so you can express host-specific source and destination matches.', 'Order matters: permit the admin HTTPS flow before denying guest HTTPS.', 'Apply WEB-ACCESS outbound on r1 eth2, then verify admin reachability and guest HTTPS is blocked.'],
    build: () => ({
      devices: {
        admin: H('admin', '10.10.10.10', 24, '10.10.10.1'),
        guest: H('guest', '10.10.20.10', 24, '10.10.20.1'),
        app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https', 22: 'ssh' }),
        r1: R('r1', 'router', {
          eth0: iface('10.10.10.1', 24), eth1: iface('10.10.20.1', 24), eth2: iface('10.0.50.1', 24)
        }),
        sw1: SW2('sw1'),
        sw2: SW2('sw2'),
        sw3: SW2('sw3')
      },
      links: [
        L('admin', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('guest', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2'),
        L('app', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
      ]
    }),
    success: [
      { type: 'reachable', a: 'admin', b: 'app' },
      { type: 'acl_blocks', src: 'guest', dst: '10.0.50.10', proto: 'tcp', dport: 443 }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'ip access-list extended WEB-ACCESS'],
      ['r1', 'permit tcp host 10.10.10.10 host 10.0.50.10 eq 443'],
      ['r1', 'deny tcp host 10.10.20.10 host 10.0.50.10 eq 443'],
      ['r1', 'permit ip any any'], ['r1', 'exit'],
      ['r1', 'interface eth2'], ['r1', 'ip access-group WEB-ACCESS out'], ['r1', 'end'],
      ['r1', 'show access-lists']
    ]
  }


  ,{
    id: 'ccna-dhcp-relay',
    chapter: C4, track: T, domain: D4,
    title: 'Relay DHCP across subnets',
    story: 'Branch DHCP clients have no leases.',
    objective: 'Configure the server pool and relay; renew the h1 lease.',
    ticket: { id: 'CCNA-011', from: 'CCNA lab', priority: 'P2', symptom: 'h1 cannot obtain a DHCP lease.' },
    diagnose: { q: 'Why relay DHCP?', options: ['Routers do not forward DHCP broadcasts', 'DHCP uses TCP', 'Switches block DHCP'], answer: 0, because: 'The helper forwards requests to the server.' },
    console: 'r1',

    build: () => ({
      devices: {
        h1: H('h1'),
        srv: Object.assign({ ...R('srv', 'router', { eth0: iface('10.10.20.10', 24) }, [{ dest: 0, mask: 0, via: ip('10.10.20.1') }]), services: { 67: 'dhcp' } }, { dhcp: { name: '', network: null, defaultRouter: null, dnsServer: null, excluded: [], lease: 7 } }),
        r1: R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.10.20.1', 24) }),
        sw1: SW2('sw1'), sw2: SW2('sw2')
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('srv', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
    }),
    success: [{ type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.10.10.0/24' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [
      ['srv', 'enable'], ['srv', 'configure terminal'], ['srv', 'ip dhcp excluded-address 10.10.10.1 10.10.10.20'],
      ['srv', 'ip dhcp pool BRANCH-CLIENTS'], ['srv', 'network 10.10.10.0 255.255.255.0'],
      ['srv', 'default-router 10.10.10.1'], ['srv', 'dns-server 10.10.20.10'], ['srv', 'lease 7'], ['srv', 'end'],
      ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'], ['r1', 'ip helper-address 10.10.20.10'], ['r1', 'end'],
      ['srv', 'show ip dhcp binding'], ['h1', 'dhclient eth0'], ['h1', 'ping 10.10.20.10']
    ]
  }


  ,{
    id: 'ccna-ebgp-peering',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Restore an eBGP peering and branch route',
    story: 'A new provider handoff is physically connected, but the edge routers have no BGP peering. The branch prefix is not being exchanged, leaving the two sites isolated.',
    objective: 'Configure matching eBGP neighbors between AS 65010 and AS 65020, advertise each connected LAN, and restore reachability between hq and the branch application.',
    ticket: { id: 'CCNA-012', from: 'Enterprise routing lab', priority: 'P1', symptom: 'The WAN handoff is up, but neither edge router learns the remote site prefix.' },
    diagnose: { q: 'The WAN interfaces can ping each other, but no remote LAN route is present. Which BGP settings must match?', options: ['Each neighbor address and the peer\'s remote AS number', 'The LAN VLAN number on both routers', 'The router hostnames and interface descriptions'], answer: 0, because: 'An eBGP session requires reciprocal neighbor statements, reachable peer addresses, and each side configured with the other router\'s AS number.' },
    console: 'r1',
    hints: ["Inspect show ip bgp summary on both routers.", "Use router bgp <asn>, neighbor <peer-ip> remote-as <peer-as>, and network <prefix> mask <mask>.", "Verify the session is Established and the remote LAN appears in show ip route."],
    build: () => ({
      devices: {
        hq: H('hq', '10.10.10.10', 24, '10.10.10.1'),
        app: SRV('app', '10.20.20.10', 24, '10.20.20.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.255.0.1', 30) }),
        r2: R('r2', 'router', { eth0: iface('10.255.0.2', 30), eth1: iface('10.20.20.1', 24) }),
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [
        L('hq', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'r2', 'eth0'),
        L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
      ]
    }),
    success: [
      { type: 'bgp_session', dev: 'r1', peer: 'r2' },
      { type: 'bgp_route', dev: 'r1', cidr: '10.20.20.0/24' },
      { type: 'reachable', a: 'hq', b: 'app' }
    ],
    solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "router bgp 65010"],
      ['r1', "neighbor 10.255.0.2 remote-as 65020"],
      ['r1', "network 10.10.10.0 mask 255.255.255.0"],
      ['r1', "end"],
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "router bgp 65020"],
      ['r2', "neighbor 10.255.0.1 remote-as 65010"],
      ['r2', "network 10.20.20.0 mask 255.255.255.0"],
      ['r2', "end"],
      ['r1', "show ip bgp summary"],
      ['r1', "show ip route"]
    ]
  }

  ,{
    id: 'ccna-static-pat-publishing',
    chapter: C5,
    track: T,
    domain: D5,
    title: 'Publish an internal HTTPS service with static PAT',
    story: 'A public-facing application has moved behind the edge firewall. The inside server is healthy, but external users cannot reach it through the firewall\'s outside address.',
    objective: 'Create a static TCP port-address translation from the firewall outside interface on port 443 to the internal web server, then verify the external client reaches the correct host.',
    ticket: { id: 'CCNA-013', from: 'Perimeter services lab', priority: 'P1', symptom: 'The public HTTPS endpoint is not forwarding connections to the internal web server.' },
    diagnose: { q: 'Which translation is appropriate when one public TCP port must map to an internal server and port?', options: ['Static PAT / port forwarding', 'Dynamic routing with BGP', 'A DHCP relay helper address'], answer: 0, because: 'Static PAT maps a public address and transport port to a specific private server and port.' },
    console: 'fw',
    hints: ['Check the firewall interface names before creating the object NAT rule.', 'Create a network object for the internal server and bind TCP 443 to the outside interface.', 'Use show nat, then test the public address from the outside client.'],
    build: () => ({
      devices: {
        outside: H('outside', '198.51.100.10', 24, '198.51.100.1'),
        app: SRV('app', '10.20.0.10', 24, '10.20.0.1', { 443: 'https' }),
        fw: {
          id: 'fw', kind: 'firewall', firewallOS: 'asa',
          ifaces: {
            eth0: { ...iface('10.20.0.1', 24), nameif: 'inside', securityLevel: 100 },
            eth1: { ...iface('198.51.100.1', 24), nameif: 'outside', securityLevel: 0 }
          },
          routes: [], nat: [], acls: [], asaObjects: {}
        }
      },
      links: [L('app', 'eth0', 'fw', 'eth0'), L('outside', 'eth0', 'fw', 'eth1')]
    }),
    success: [{ type: 'port_forward', from: 'outside', public: '198.51.100.1', dport: 443, server: 'app', proto: 'tcp' }],
    solution: [
      ['fw', 'enable'], ['fw', 'configure terminal'],
      ['fw', 'access-list OUTSIDE_IN extended permit tcp any host 198.51.100.1 eq 443'],
      ['fw', 'access-group OUTSIDE_IN in interface outside'],
      ['fw', 'object network WEB-SERVER'], ['fw', 'host 10.20.0.10'],
      ['fw', 'nat (inside,outside) static interface service tcp 443 443'],
      ['fw', 'end'], ['fw', 'show nat']
    ]
  }

  ,{
    id: 'ccna-ntp-time-synchronization',
    chapter: C4,
    track: T,
    domain: D4,
    title: 'Synchronize network devices to an NTP source',
    story: 'The branch router has an incorrect clock. Time-stamped troubleshooting evidence is inconsistent across the site, even though the approved time server is reachable.',
    objective: 'Configure r1 to use the approved NTP server at 10.30.0.10 and verify that the router reports synchronization.',
    ticket: { id: 'CCNA-014', from: 'Network operations lab', priority: 'P2', symptom: 'Router event timestamps cannot be correlated because its clock is unsynchronized.' },
    diagnose: { q: 'What must be true before a router can synchronize to a configured NTP peer?', options: ['The NTP server must be reachable and provide an NTP service', 'The peer must share the router\'s hostname', 'The router must learn the server through BGP'], answer: 0, because: 'NTP synchronization requires a reachable peer that is actually serving time over UDP/123.' },
    console: 'r1',
    hints: ['Inspect show ntp status before changing the router.', 'Configure the approved peer with ntp server 10.30.0.10.', 'Recheck show ntp status and confirm the synchronized source.'],
    build: () => ({
      devices: {
        r1: R('r1', 'router', { eth0: iface('10.30.0.1', 24) }),
        time: { ...SRV('time', '10.30.0.10', 24, null, { 123: 'ntp' }), ntp: { master: true, stratum: 3 } },
        sw1: SW2('sw1')
      },
      links: [L('r1', 'eth0', 'sw1', 'p1'), L('time', 'eth0', 'sw1', 'p2')]
    }),
    success: [{ type: 'ntp_sync', dev: 'r1' }],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ntp server 10.30.0.10'], ['r1', 'end'],
      ['r1', 'show ntp status']
    ]
  }

  ,{
    id: 'ccna-centralized-syslog',
    chapter: C4,
    track: T,
    domain: D4,
    title: 'Forward device events to a central Syslog collector',
    story: 'The operations team can only inspect events locally on the branch router. The central log collector is online, but the router is not forwarding its event stream.',
    objective: 'Set the router logging severity to informational, configure the central collector at 10.40.0.10, and verify that the collector receives events from r1.',
    ticket: { id: 'CCNA-015', from: 'Network observability lab', priority: 'P2', symptom: 'Branch router events are missing from the central operations log.' },
    diagnose: { q: 'Which transport port is conventionally used by Syslog over UDP?', options: ['UDP 514', 'TCP 443', 'UDP 123'], answer: 0, because: 'The simulator forwards Syslog events to a reachable collector on UDP/514.' },
    console: 'r1',
    hints: ['Confirm the collector is reachable and offers a Syslog service.', 'Set logging trap 6, then configure logging host 10.40.0.10.', 'Use show logging and inspect the collector evidence after the configuration event is generated.'],
    build: () => ({
      devices: {
        r1: R('r1', 'router', { eth0: iface('10.40.0.1', 24) }),
        collector: { ...SRV('collector', '10.40.0.10', 24, null, { 514: 'syslog' }), syslogCollector: true },
        sw1: SW2('sw1')
      },
      links: [L('r1', 'eth0', 'sw1', 'p1'), L('collector', 'eth0', 'sw1', 'p2')]
    }),
    success: [{ type: 'syslog_received', collector: 'collector', source: 'r1' }],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'logging trap 6'],
      ['r1', 'logging host 10.40.0.10'], ['r1', 'end'], ['r1', 'show logging']
    ]
  },



  // Advanced routing and security practice imported into the dedicated CCNA track.
  { id: 'ccna-vrrp-failover', chapter: C3, track: T, domain: D3,
    title: 'One gateway, two routers (VRRP)',
    story: 'The branch uses 10.30.0.1 as its gateway, but only r1 owns it. Configure vendor-neutral VRRP so r2 takes over if r1 or its uplink fails.',
    objective: 'Configure VRRP group 1 on both routers; prefer r1 (110), keep r2 at 100, track r1 eth1, then verify failover and host reachability.',
    ticket: { id: 'CCNA-016', from: 'NOC · Branch connectivity', priority: 'P2', symptom: 'Gateway failover is missing when r1 or its uplink fails. Restore automatic, vendor-neutral failover without changing host settings.' },
    diagnose: { q: 'Which first-hop protocol gives hosts one virtual gateway that survives router or uplink failure?', options: ['VRRP shares one virtual IP; tracking lowers r1 priority when its uplink fails', 'Give hosts two gateways and rely on timeouts', 'Assign the same real IP to both routers'], answer: 0, because: "VRRP elects the higher-priority router as master. Tracking lowers r1's priority on uplink failure so r2 takes over; hosts keep the same gateway." },
    console: 'r1',
    hints: ['On each router enter `enable`, `configure terminal`, `interface eth0`.', 'Set `vrrp 1 ip 10.30.0.1` on both; set r1 priority 110 and track eth1, and r2 priority 100.', 'Check `show vrrp`, shut r1 eth1, confirm r2 becomes Master, then ping srv from h1.'],
    build: () => ({
      devices: {
        h1: H('h1', '10.30.0.10', 24, '10.30.0.1'), srv: SRV('srv', '10.30.9.10', 24, '10.30.9.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.30.0.2', 24), eth1: iface('10.30.1.1', 30) }, [{ dest: ip('10.30.9.0'), mask: 24, via: ip('10.30.1.2') }]),
        r2: R('r2', 'router', { eth0: iface('10.30.0.3', 24), eth1: iface('10.30.2.1', 30) }, [{ dest: ip('10.30.9.0'), mask: 24, via: ip('10.30.2.2') }]),
        core: R('core', 'router', { eth0: iface('10.30.1.2', 30), eth1: iface('10.30.2.2', 30), eth2: iface('10.30.9.1', 24) }, [{ dest: ip('10.30.0.0'), mask: 24, via: ip('10.30.1.1') }, { dest: ip('10.30.0.0'), mask: 24, via: ip('10.30.2.1') }]),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]), sw9: SW('sw9', [{ n: 'p1' }, { n: 'p2' }])
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r2', 'eth0', 'sw1', 'p3'), L('r1', 'eth1', 'core', 'eth0'), L('r2', 'eth1', 'core', 'eth1'), L('srv', 'eth0', 'sw9', 'p1'), L('core', 'eth2', 'sw9', 'p2')]
    }),
    success: [{ type: 'vrrp_state', dev: 'r1', iface: 'eth0', state: 'Backup' }, { type: 'vrrp_state', dev: 'r2', iface: 'eth0', state: 'Master' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: s => {
      // Keep each router's IOS session selected while entering its configuration;
      // switching devices resets the simulator's EXEC privilege context.
      s.on('r1');
      ['enable', 'configure terminal', 'interface eth0',
        'vrrp 1 ip 10.30.0.1', 'vrrp 1 priority 110', 'vrrp 1 preempt',
        'vrrp 1 track eth1 decrement 20', 'end',
        'configure terminal', 'interface eth1', 'shutdown', 'end'
      ].forEach(command => s.run(command));
      s.on('r2');
      ['enable', 'configure terminal', 'interface eth0',
        'vrrp 1 ip 10.30.0.1', 'vrrp 1 priority 100', 'vrrp 1 preempt',
        'end', 'show vrrp'
      ].forEach(command => s.run(command));
      s.on('h1').run('ping srv');
    }
  },
  { id: 'ccna-vpn-pki-trust', chapter: C5, track: T, domain: D5,
    title: 'The VPN that won’t authenticate',
    story: 'The HQ–branch VPN now uses certificates from CorpRoot-CA. Both certificates are valid, but the tunnel remains down because r1 lacks a required trust anchor.',
    objective: 'Add the missing CA trust on r1, establish the VPN, and restore h1-to-srv connectivity.',
    ticket: { id: 'CCNA-017', from: 'Security engineering', priority: 'P2', symptom: 'Certificate VPN is down despite valid certificates; the branch trusts our CA, but HQ cannot reach the branch LAN.' },
    diagnose: { q: 'Both certificates are valid and the branch trusts CorpRoot-CA. What is missing on r1?', options: ['r1 does not trust CorpRoot-CA, the branch certificate issuer', 'The pre-shared keys differ', 'The branch server is offline'], answer: 0, because: "Each peer must trust the other's issuing CA. The branch trusts CorpRoot-CA; r1 does not, so it rejects the certificate." },
    console: 'r1',
    hints: ["Both peers must trust the other's certificate issuer.", "Check `show crypto pki trustpoints` on r1; the branch uses CorpRoot-CA.", "On r1: `crypto pki trustpoint CorpRoot-CA`, `exit`, `crypto pki authenticate CorpRoot-CA`, then verify `show crypto isakmp sa`."],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.1.10', 24, '10.0.1.1'), srv: SRV('srv', '10.0.2.10', 24, '10.0.2.1', { 445: 'smb' }),
        r1: { ...R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('203.0.113.1', 30), Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), remote: { net: ip('10.0.2.0'), prefix: 24 } } }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]), cert: { issuer: 'CorpRoot-CA', valid: true }, trustedCAs: [] },
        r2: { ...R('r2', 'router', { eth0: iface('10.0.2.1', 24), eth1: iface('198.51.100.1', 30), Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), remote: { net: ip('10.0.1.0'), prefix: 24 } } }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]), cert: { issuer: 'CorpRoot-CA', valid: true }, trustedCAs: ['CorpRoot-CA'] },
        isp: R('isp', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
        sw1: SW2('sw1'), sw2: SW2('sw2')
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1')]
    }),
    success: [{ type: 'cert_valid', dev: 'r2', peer: 'r1' }, { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "crypto pki trustpoint CorpRoot-CA"],
      ['r1', "enrollment terminal"],
      ['r1', "exit"],
      ['r1', "crypto pki authenticate CorpRoot-CA"],
      ['r1', "end"],
      ['r1', "show crypto isakmp sa"]
    ]
  },
  { id: 'ccna-bgp-prefix-filtering', chapter: C3, track: T, domain: D3,
    title: 'Stop leaking the office network to the ISP',
    story: "The ISP is learning the office's private prefix as well as the public DMZ route. Tighten BGP policy without breaking the DMZ or internet access.",
    objective: 'Filter BGP advertisements so only the public DMZ is exported; verify the private route is withdrawn and internet reachability remains.',
    ticket: { id: 'CCNA-018', from: 'NOC · ISP peering', priority: 'P1', symptom: 'The ISP receives private 10.10.10.0/24 from our AS. Withdraw it while preserving the public DMZ and internet access.' },
    diagnose: { q: 'BGP is Established, but the ISP learns both private and public prefixes. What should you change?', options: ['Apply an outbound prefix-list permitting the public DMZ and denying the private office prefix', 'Shut down BGP and remove all network statements', 'Renumber the office with public addresses'], answer: 0, because: 'The session is healthy; correct per-neighbor route policy. Keep the public DMZ route and withdraw the private prefix without disrupting peering.' },
    console: 'edge',
    hints: ["Check `show ip bgp summary` and the ISP BGP table; confirm the session is healthy and identify the leaked route.", "On edge, build CUSTOMER-OUT with `ip prefix-list` (permit 198.51.100.0/24, deny 10.10.10.0/24), then under `router bgp 65010` apply it outbound to 203.0.113.1.", "On isp, permit the DMZ in PROVIDER-IN and, under `router bgp 64500`, apply it inbound to 203.0.113.2. Verify the private route is absent and hq can ping remote."],
    build: () => ({
      devices: {
        hq: H('hq','10.10.10.10',24,'10.10.10.1'),
        dmz: SRV('dmz','198.51.100.10',24,'198.51.100.1',{443:'https',80:'http'}),
        remote: H('remote','192.0.2.10',24,'192.0.2.1'),
        edge: Object.assign(R('edge','router',{eth0:iface('10.10.10.1',24),eth1:iface('203.0.113.2',30),eth2:iface('198.51.100.1',24)}),{
          bgp:{asn:65010,neighbors:[{ip:ip('203.0.113.1'),remoteAs:64500}],networks:['10.10.10.0/24','198.51.100.0/24'],prefixLists:{}}
        }),
        isp: Object.assign(R('isp','router',{eth0:iface('203.0.113.1',30),eth1:iface('192.0.2.1',24)},
          [{dest:ip('10.10.10.0'),mask:24,via:ip('203.0.113.2')}]),{
          bgp:{asn:64500,neighbors:[{ip:ip('203.0.113.2'),remoteAs:65010}],networks:['192.0.2.0/24'],prefixLists:{}}
        })
      },
      links:[L('hq','eth0','edge','eth0'),L('edge','eth1','isp','eth0'),L('edge','eth2','dmz','eth0'),L('isp','eth1','remote','eth0')]
    }),
    success:[
      {type:'bgp_session',dev:'edge',peer:'isp'},
      {type:'bgp_route',dev:'edge',cidr:'192.0.2.0/24'},
      {type:'bgp_route',dev:'isp',cidr:'198.51.100.0/24'},
      {type:'bgp_route_absent',dev:'isp',cidr:'10.10.10.0/24'},
      {type:'reachable',a:'hq',b:'remote'}
    ],
    solution:[
      ['edge', "show ip bgp summary"],
      ['isp', "show ip bgp"],
      ['edge', "enable"],
      ['edge', "configure terminal"],
      ['edge', "ip prefix-list CUSTOMER-OUT seq 5 permit 198.51.100.0/24"],
      ['edge', "ip prefix-list CUSTOMER-OUT seq 10 deny 10.10.10.0/24"],
      ['edge', "router bgp 65010"],
      ['edge', "neighbor 203.0.113.1 prefix-list CUSTOMER-OUT out"],
      ['edge', "end"],
      ['edge', "show ip bgp advertised-routes 203.0.113.1"],
      ['edge', "write memory"],
      ['isp', "enable"],
      ['isp', "configure terminal"],
      ['isp', "ip prefix-list PROVIDER-IN seq 5 permit 198.51.100.0/24"],
      ['isp', "router bgp 64500"],
      ['isp', "neighbor 203.0.113.2 prefix-list PROVIDER-IN in"],
      ['isp', "end"],
      ['isp', "show ip bgp"],
      ['isp', "show ip route"],
      ['isp', "write memory"],
      ['hq', "ping remote"]
    ]
  },
  { id: 'ccna-port-security-recovery', chapter: C2, track: T, domain: D2,
    title: 'The switch shut the port',
    story: 'A rogue MAC triggered port-security shutdown on Finance port p1. The device is gone and the approved workstation is reconnected, but service is still down.',
    objective: 'Inspect the violation, safely recover p1 without weakening port security, and restore file-server access.',
    ticket: { id: 'CCNA-019', from: 'Service desk · Finance floor', priority: 'P2', symptom: 'After a rogue device was removed, Finance port p1 stayed down and the shared drive became unavailable.' },
    diagnose: { q: 'p1 is err-disabled with one violation; the approved workstation is reconnected. What is the safest recovery?', options: ['Verify the rogue device is gone and the secure MAC is correct, then recover p1 with `no shutdown`', 'Disable port security so any device can connect', 'Move the workstation to another VLAN to bypass policy'], answer: 0, because: 'The violation shut the port after an unauthorised MAC appeared. Once the rogue device is removed and the approved MAC is verified, recover the port while retaining its security policy.' },
    console: 'sw1',
    hints: ['Run `show port-security interface p1`; confirm err-disabled state and violation count.', 'The approved workstation is back and its MAC is secure/sticky. Keep the port-security policy.', 'Select p1 in interface config, run `no shutdown`, then ping srv from h1.'],
    build: () => {
      const h1 = H('h1', '10.0.1.10', 24);
      h1.mac = '02:00:00:00:00:10';
      const sw1 = SW2('sw1');
      sw1.ifaces.p1.portSecurity = { enabled: true, maximum: 1, sticky: true, violation: 'shutdown', secureMacs: [h1.mac], stickyMacs: [h1.mac], violations: 1 };
      sw1.ifaces.p1.errDisabled = true;
      return {
        devices: { h1, srv: SRV('srv', '10.0.1.5', 24, null, { 445: 'smb' }), sw1 },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [
      { type: 'reachable', a: 'h1', b: 'srv' },
      { type: 'mac_entry', dev: 'sw1', device: 'h1', vlan: 1, port: 'p1' }
    ],
    solution: [
      ['sw1', 'show port-security interface p1'],
      ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'interface p1'], ['sw1', 'no shutdown'], ['sw1', 'end'],
      ['h1', 'ping srv']
    ]
  },

  {
    id: 'ccna-dns-resolution',
    chapter: C4, track: T, domain: D4,
    title: 'Restore internal DNS resolution',
    story: 'The branch router can reach the application subnet, but users report that the portal hostname no longer works. Direct IP connectivity is healthy. The router is pointing at an obsolete DNS address.',
    objective: 'Identify the stale resolver, configure the reachable internal DNS server, and verify that portal.corp.local resolves to the application server.',
    ticket: { id: 'CCNA-020', from: 'Branch service desk', priority: 'P2', symptom: 'The portal is reachable by IP but fails when users browse to portal.corp.local.' },
    diagnose: { q: 'Direct IP connectivity works, but the hostname fails with a DNS timeout. What should you verify first?', options: ['The configured DNS resolver address and reachability to UDP/53', 'The default route on the application server', 'The switch access VLAN on the router uplink'], answer: 0, because: 'A working IP path rules out basic routing. The router is configured with a stale resolver address; point it at the reachable internal DNS server and verify the expected record.' },
    console: 'r1',
    hints: ['Use ping 10.0.10.53 to verify the DNS server is reachable.', 'Inspect the current configuration with show running-config and locate ip name-server.', 'Replace the stale resolver with ip name-server 10.0.10.53, then verify the hostname resolves.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.0.10.1', 24), eth1: iface('10.0.20.1', 24) });
      r1.resolver = ip('10.0.10.54');
      const dns = SRV('dns', '10.0.10.53', 24, null, { 53: 'dns' });
      dns.dns = { 'portal.corp.local': ip('10.0.20.10') };
      return {
        devices: {
          r1, dns,
          app: SRV('app', '10.0.20.10', 24, '10.0.20.1', { 443: 'https' }),
          sw1: SW2('sw1'),
          sw2: SW2('sw2')
        },
        links: [L('dns', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('app', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
      };
    },
    success: [
      { type: 'resolves', dev: 'r1', name: 'portal.corp.local', ip: '10.0.20.10' },
      { type: 'reachable', a: 'r1', b: 'app' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'show running-config'],
      ['r1', 'configure terminal'], ['r1', 'ip name-server 10.0.10.53'], ['r1', 'end'],
      ['r1', 'ping 10.0.10.53'], ['r1', 'ping portal.corp.local']
    ]
  }

  ,{
    id: 'ccna-edge-acl-service-policy',
    chapter: C5, track: T, domain: D5,
    title: 'Enforce a least-privilege server ACL',
    story: 'A branch server must remain available over HTTPS, and ICMP diagnostics must continue to work. An old policy was removed during a change window, exposing the server to legacy Telnet access.',
    objective: 'Apply an inbound extended ACL on the user-facing router interface that permits HTTPS and ICMP to the server while explicitly denying Telnet. Generate verification traffic and confirm both outcomes.',
    ticket: { id: 'CCNA-021', from: 'Security operations', priority: 'P1', symptom: 'A security review found TCP/23 reachable on the application server after an ACL was removed.' },
    diagnose: { q: 'Which ACL design meets the requirement without disrupting HTTPS or basic diagnostics?', options: ['Permit TCP/443, deny TCP/23, then permit ICMP to the server', 'Deny all IP traffic to the server', 'Permit all TCP and UDP traffic from the user subnet'], answer: 0, because: 'An ordered extended ACL can allow only the required application service, explicitly block Telnet, and preserve ICMP diagnostics. Apply it inbound where user traffic enters the router.' },
    console: 'r1',
    hints: ['The user LAN enters r1 on eth0; apply the policy inbound there.', 'Use a named extended ACL with explicit sequence numbers and host 10.0.20.10.', 'After applying it, test HTTPS on TCP/443, Telnet on TCP/23, and ICMP reachability; inspect show access-lists.'],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.10.10', 24, '10.0.10.1'),
        app: SRV('app', '10.0.20.10', 24, '10.0.20.1', { 23: 'telnet', 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.0.10.1', 24), eth1: iface('10.0.20.1', 24) }),
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('app', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
    }),
    success: [
      { type: 'acl_blocks', src: 'h1', dst: '10.0.20.10', proto: 'tcp', dport: 23 },
      { type: 'reachable', a: 'h1', b: 'app', proto: 'icmp' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'ip access-list extended SERVER-EDGE'],
      ['r1', '10 permit tcp any host 10.0.20.10 eq 443'],
      ['r1', '20 deny tcp any host 10.0.20.10 eq 23'],
      ['r1', '30 permit icmp any host 10.0.20.10'],
      ['r1', 'exit'], ['r1', 'interface eth0'],
      ['r1', 'ip access-group SERVER-EDGE in'], ['r1', 'end'],
      ['h1', 'ping 10.0.20.10'], ['h1', 'nmap 10.0.20.10'],
      ['h1', 'nmap 10.0.20.10'], ['r1', 'show access-lists']
    ]
  },

  {
    id: 'ccna-ipv6-static-route', chapter: C3, track: T, domain: D3,
    title: 'Configure an IPv6 static route',
    story: 'r2 knows the return path, but r1 lacks a route to 2001:db8:20::/64.',
    objective: 'Add an IPv6 static route on r1 via 2001:db8:12::2 so h1 reaches srv.',
    ticket: { id: 'CCNA-022', from: 'IPv6 lab', priority: 'P2', symptom: 'ping6 from h1 to 2001:db8:20::10 fails with no route.' },
    diagnose: { q: 'r2 has the return route to 2001:db8:10::/64. What is missing on r1?', options: ['A static route for 2001:db8:20::/64 via 2001:db8:12::2', 'An IPv4 default gateway on h1', 'A trunk between sw1 and sw2'], answer: 0, because: 'Each router needs a forward route to remote IPv6 prefixes.' },
    console: 'r1',
    hints: ["Check `show ipv6 interface brief` on r1 to verify the transit link.", "In configure terminal, run `ipv6 route 2001:db8:20::/64 2001:db8:12::2`, then `ping6 2001:db8:20::10` from h1."],
    build: () => {
      const i6 = (a) => ({ ip6: a, mask6: 64, up: true });
      return {
        devices: {
          h1: { id: 'h1', kind: 'host', ifaces: { eth0: i6('2001:db8:10::10') }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:10::1' }] },
          srv: { id: 'srv', kind: 'server', services: { 443: 'https' }, ifaces: { eth0: i6('2001:db8:20::10') }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:20::1' }] },
          r1: { id: 'r1', kind: 'router', ifaces: { eth0: i6('2001:db8:10::1'), eth1: i6('2001:db8:12::1') }, routes6: [] },
          r2: { id: 'r2', kind: 'router', ifaces: { eth0: i6('2001:db8:12::2'), eth1: i6('2001:db8:20::1') }, routes6: [{ dest: '2001:db8:10::', prefix: 64, via: '2001:db8:12::1' }] },
          sw1: SW2('sw1'), sw2: SW2('sw2')
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')]
      };
    },
    success: [{ type: 'reachable6', a: 'h1', b: 'srv' }],
    solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "ipv6 route 2001:db8:20::/64 2001:db8:12::2"],
      ['r1', "end"],
      ['r1', "show ipv6 route"],
      ['h1', "ping6 2001:db8:20::10"]
    ]
  },

  {
    id: 'ccna-nat-overload-egress', chapter: C4, track: T, domain: D4,
    title: 'Translate private LAN traffic with PAT',
    story: 'Internal hosts use 10.10.0.0/24 behind r1, but external host ext cannot return packets to RFC 1918 space.',
    objective: 'Configure outbound source PAT on r1 eth1 for 10.10.0.0/24 and verify h1 reaches ext.',
    ticket: { id: 'CCNA-023', from: 'Edge lab', priority: 'P1', symptom: 'Internal hosts fail to receive replies from ext.' },
    diagnose: { q: 'Why do replies from ext never reach h1?', options: ['Private 10.10.0.0/24 sources need outbound source NAT/PAT at r1', 'Switches drop ICMP replies', 'h1 needs a second VLAN'], answer: 0, because: 'PAT rewrites private source IPs to r1\'s public eth1 IP so return traffic routes back.' },
    console: 'r1',
    hints: ["Translate 10.10.0.0/24 as it leaves eth1: match it with `access-list 1 permit 10.10.0.0 0.0.0.255`, and mark eth0 `ip nat inside`, eth1 `ip nat outside`.", "Then `ip nat inside source list 1 interface eth1 overload`, and `ping ext` from h1."],
    build: () => ({
      devices: {
        h1: H('h1', '10.10.0.10', 24, '10.10.0.1'), ext: SRV('ext', '203.0.113.50', 24, null, { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.10.0.1', 24), eth1: iface('203.0.113.1', 24) }),
        sw1: SW2('sw1'), sw2: SW2('sw2')
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('ext', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
    }),
    success: [{ type: 'reachable', a: 'h1', b: 'ext' }],
    solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "access-list 1 permit 10.10.0.0 0.0.0.255"],
      ['r1', "interface eth0"],
      ['r1', "ip nat inside"],
      ['r1', "interface eth1"],
      ['r1', "ip nat outside"],
      ['r1', "exit"],
      ['r1', "ip nat inside source list 1 interface eth1 overload"],
      ['r1', "end"],
      ['h1', "ping ext"]
    ]
  },

  {
    id: 'ccna-subnet-vlsm-gateway', chapter: C1, track: T, domain: D1,
    title: 'Fix a /25 subnet boundary mismatch',
    story: 'h1 has 172.16.10.130/25, placing it in the upper /25 block instead of gateway subnet 172.16.10.0/25.',
    objective: 'Re-address h1 into 172.16.10.0/25 so it reaches gateway 172.16.10.1 and srv.',
    ticket: { id: 'CCNA-024', from: 'Addressing lab', priority: 'P2', symptom: 'h1 cannot reach gateway 172.16.10.1 or srv.' },
    diagnose: { q: 'Which /25 subnet owns 172.16.10.130/25?', options: ['172.16.10.128/25, separate from gateway 172.16.10.1/25', '172.16.10.0/25, matching the gateway', '172.16.0.0/16'], answer: 0, because: '/25 splits a /24 at .128, so .1–.126 and .129–.254 do not share a subnet.' },
    console: 'h1',
    hints: ['Delete 172.16.10.130/25 from eth0 first.', 'Add 172.16.10.20/25 on eth0 and run `ping srv`.'],
    build: () => ({
      devices: {
        h1: H('h1', '172.16.10.130', 25, '172.16.10.1'), srv: SRV('srv', '172.16.20.10', 24, '172.16.20.1', { 80: 'http' }),
        r1: R('r1', 'router', { eth0: iface('172.16.10.1', 25), eth1: iface('172.16.20.1', 24) }),
        sw1: SW2('sw1'), sw2: SW2('sw2')
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('srv', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
    }),
    success: [{ type: 'subnet_correct', dev: 'h1', iface: 'eth0', cidr: '172.16.10.0/25' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [['h1', 'ip addr del 172.16.10.130/25 dev eth0'], ['h1', 'ip addr add 172.16.10.20/25 dev eth0'], ['h1', 'ping srv']]
  },

  {
    id: 'ccna-automation-baseline', chapter: C6, track: T, domain: D6,
    title: 'Deploy an OSPF, NTP & Syslog baseline',
    story: 'Golden templates standardise OSPF area 0, passive LAN ports, NTP, and Syslog across branch routers.',
    objective: 'Apply OSPF 10 with passive eth0 on r1 and r2, sync r1 to NTP/Syslog 10.2.0.10, and save configs.',
    ticket: { id: 'CCNA-025', from: 'NetDevOps lab', priority: 'P2', symptom: 'Branch routers lack standard OSPF, NTP, and Syslog policy.' },
    diagnose: { q: 'Why mark LAN ports passive in OSPF templates?', options: ['Advertise the LAN without forming host adjacencies', 'Disable IP forwarding on eth0', 'Replace Syslog and NTP'], answer: 0, because: 'Passive interfaces suppress hellos toward endpoints while still advertising the LAN.' },
    console: 'r1',
    hints: ['Set router ospf 10, unique router-id, transit 10.12.0.0/30 + LAN networks, and passive-interface eth0 on r1 and r2.', 'After OSPF learns 10.2.0.0/24, set ntp server 10.2.0.10, logging host 10.2.0.10, and write memory on r1.'],
    build: () => ({
      devices: {
        h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
        ops: { ...SRV('ops', '10.2.0.10', 24, '10.2.0.1', { 123: 'ntp', 514: 'syslog' }), ntp: { master: true, stratum: 3 }, syslogCollector: true },
        r1: R('r1', 'router', { eth0: iface('10.1.0.1', 24), eth1: iface('10.12.0.1', 30) }),
        r2: R('r2', 'router', { eth0: iface('10.2.0.1', 24), eth1: iface('10.12.0.2', 30) }),
        sw1: SW2('sw1'), sw2: SW2('sw2')
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth1'), L('ops', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')]
    }),
    success: [
      { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' }, { type: 'ospf_route', dev: 'r1', cidr: '10.2.0.0/24' },
      { type: 'ntp_sync', dev: 'r1' }, { type: 'syslog_received', collector: 'ops', source: 'r1' }, { type: 'reachable', a: 'h1', b: 'ops' }
    ],
    solution: [
      ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 10'], ['r2', 'router-id 2.2.2.2'],
      ['r2', 'network 10.12.0.0 0.0.0.3 area 0'], ['r2', 'network 10.2.0.0 0.0.0.255 area 0'], ['r2', 'passive-interface eth0'], ['r2', 'end'], ['r2', 'write memory'],
      ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'router ospf 10'], ['r1', 'router-id 1.1.1.1'],
      ['r1', 'network 10.12.0.0 0.0.0.3 area 0'], ['r1', 'network 10.1.0.0 0.0.0.255 area 0'], ['r1', 'passive-interface eth0'], ['r1', 'exit'],
      ['r1', 'ntp server 10.2.0.10'], ['r1', 'logging host 10.2.0.10'], ['r1', 'end'], ['r1', 'write memory']
    ]
  }

  ,{
    id: 'ccna-ospf-passive-interface-recovery',
    chapter: 'CCNA · IP Connectivity', track: 'ccna', domain: '3.0 IP Connectivity',
    title: 'Recover an OSPF adjacency blocked by passive-interface',
    story: 'Transit OSPF was made passive; the neighbor and remote route disappeared.',
    objective: 'Restore transit adjacency, keep the user LAN passive, and verify route and reachability.',
    ticket: { id: 'CCNA-026', from: 'NOC · Routing incident', priority: 'P1', symptom: 'OSPF neighbor is down; the remote LAN route vanished.' },
    diagnose: { q: 'Both routers include the transit subnet, but r1 has no OSPF neighbor. Why?', options: ['The transit interface was configured passive, suppressing OSPF hellos', 'The remote LAN must use the same VLAN ID', 'OSPF requires a default route before forming neighbors'], answer: 0, because: 'Passive interfaces send no hellos. Activate transit only; keep the LAN passive.' },
    console: 'r1',
    hints: ['Check show ip ospf neighbor and show ip protocols.', 'Under router ospf 10, unpassive eth1 only.', 'Verify FULL, the route, and hq-to-app ping.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('10.0.12.1', 24) });
      const r2 = R('r2', 'router', { eth0: iface('10.0.12.2', 24), eth1: iface('10.0.50.1', 24) }, [{ dest: ip('10.0.1.0'), mask: 24, via: ip('10.0.12.1') }]);
      r1.ospf = { processId: 10, routerId: ip('1.1.1.1'), networks: [
        { address: ip('10.0.1.0'), wildcard: ip('0.0.0.255'), area: '0' },
        { address: ip('10.0.12.0'), wildcard: ip('0.0.0.255'), area: '0' }
      ], passiveInterfaces: ['eth0', 'eth1'] };
      r2.ospf = { processId: 10, routerId: ip('2.2.2.2'), networks: [
        { address: ip('10.0.12.0'), wildcard: ip('0.0.0.255'), area: '0' },
        { address: ip('10.0.50.0'), wildcard: ip('0.0.0.255'), area: '0' }
      ], passiveInterfaces: ['eth1'] };
      // The simulator derives OSPF participation from per-interface area tags.
      // Mirror the configured network statements before the learner changes anything.
      r1.ifaces.eth0.ospf = '0'; r1.ifaces.eth1.ospf = '0';
      r2.ifaces.eth0.ospf = '0'; r2.ifaces.eth1.ospf = '0';
      return { devices: {
        hq: H('hq', '10.0.1.10', 24, '10.0.1.1'),
        app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
        r1, r2, sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]), sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }])
      }, links: [L('hq', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'), L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')] };
    },
    success: [{ type: 'ospf_neighbor', dev: 'r1', peer: 'r2' }, { type: 'ospf_route', dev: 'r1', cidr: '10.0.50.0/24' }, { type: 'reachable', a: 'hq', b: 'app' }],
    solution: [['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'router ospf 10'], ['r1', 'no passive-interface eth1'], ['r1', 'end'], ['r1', 'show ip ospf neighbor'], ['r1', 'show ip route'], ['hq', 'ping app']]
  },

  {
    id: 'ccna-dhcp-relay-target-recovery',
    chapter: 'CCNA · IP Connectivity', track: 'ccna', domain: '3.0 IP Connectivity',
    title: 'Correct a DHCP relay destination',
    story: 'Relay requests target a retired server IP; the branch pool is healthy.',
    objective: 'Fix the helper, lease a branch address, and verify reachability without changing the pool.',
    ticket: { id: 'CCNA-027', from: 'Branch service desk · DHCP', priority: 'P2', symptom: 'New clients receive no address; the DHCP scope and server are healthy.' },
    diagnose: { q: 'The pool has free addresses and the server is reachable. What broke relay?', options: ['The helper address points to a retired DHCP server IP', 'The client needs a static default route before DHCP', 'The server must be placed in the client VLAN'], answer: 0, because: 'Relay must target the live server. Fix the helper; preserve the scope.' },
    console: 'r1',
    hints: ['Check show running-config for the helper on eth0.', 'Set the helper to 10.10.20.10.', 'Run dhclient eth0; check bindings and ping the server.'],
    build: () => {
      const srv = { ...R('srv', 'router', { eth0: iface('10.10.20.10', 24) }, [{ dest: 0, mask: 0, via: ip('10.10.20.1') }]), services: { 67: 'dhcp' } };
      srv.dhcp = { name: 'BRANCH-CLIENTS', network: { net: ip('10.10.10.0'), prefix: 24 }, prefix: 24, defaultRouter: ip('10.10.10.1'), dnsServer: ip('10.10.20.10'), excluded: [], bindings: {}, leaseDays: 7 };
      const r1 = R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.10.20.1', 24) });
      r1.ifaces.eth0.helperAddress = ip('10.10.20.11');
      return { devices: { h1: H('h1'), srv, r1, sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]), sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }]) },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('srv', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')] };
    },
    success: [{ type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.10.10.0/24' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'], ['r1', 'no ip helper-address 10.10.20.11'], ['r1', 'ip helper-address 10.10.20.10'], ['r1', 'end'], ['h1', 'dhclient eth0'], ['srv', 'show ip dhcp binding'], ['h1', 'ping srv']]
  }



  ,{
    id: 'ccna-trunk-native-vlan-recovery',
    chapter: 'CCNA · Network Access', track: 'ccna', domain: '2.0 Network Access',
    title: 'Restore a trunk with a native VLAN mismatch',
    story: 'A campus switch pair was reconfigured during a maintenance window. Both uplinks are trunks and permit VLAN 10, but their native VLANs no longer match. Users on VLAN 10 cannot reach the server across the inter-switch link.',
    objective: 'Identify the native VLAN mismatch, align both trunk ends to VLAN 10, and verify end-to-end connectivity.',
    ticket: { id: 'CCNA-028', from: 'Campus NOC · Switching incident', priority: 'P2', symptom: 'VLAN 10 users on opposite access switches cannot reach the file server after a trunk change.' },
    diagnose: { q: 'Both trunk ports allow VLAN 10, but one side uses native VLAN 10 and the other native VLAN 20. What explains the outage?', options: ['Untagged traffic is classified into different VLANs at each end', 'The trunk must be converted to an access port', 'STP disables all tagged traffic when native VLANs differ'], answer: 0, because: 'An untagged frame is assigned to the local native VLAN. A mismatch places the same untagged frame into different VLANs across the link.' },
    console: 'sw1',
    hints: ['Run show interfaces trunk on both switches and compare native VLAN values.', 'The allow-lists already include VLAN 10; do not change them.', 'Set the native VLAN to 10 on sw1/p2 and sw2/p1, then ping srv from h1.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2' }]);
      const sw2 = SW('sw2', [{ n: 'p1' }, { n: 'p2', v: 10 }]);
      sw1.vlans = [1, 10, 20]; sw2.vlans = [1, 10, 20];
      sw1.ifaces.p2.mode = 'trunk'; sw1.ifaces.p2.nativeVlan = 10; sw1.ifaces.p2.allowedVlans = [10, 20];
      sw2.ifaces.p1.mode = 'trunk'; sw2.ifaces.p1.nativeVlan = 20; sw2.ifaces.p1.allowedVlans = [10, 20];
      return {
        devices: {
          h1: H('h1', '10.60.0.10', 24), srv: SRV('srv', '10.60.0.20', 24, null, { 445: 'smb' }),
          sw1, sw2
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('sw1', 'p2', 'sw2', 'p1'), L('srv', 'eth0', 'sw2', 'p2')]
      };
    },
    success: [{ type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [
      ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'interface p2'], ['sw1', 'switchport trunk native vlan 10'], ['sw1', 'end'],
      ['sw2', 'enable'], ['sw2', 'configure terminal'], ['sw2', 'interface p1'], ['sw2', 'switchport trunk native vlan 10'], ['sw2', 'end'],
      ['sw1', 'show interfaces trunk'], ['h1', 'ping srv']
    ]
  }


  ,{
    id: 'ccna-access-vlan-misassignment-recovery',
    chapter: 'CCNA · Network Access', track: 'ccna', domain: '2.0 Network Access',
    title: 'Recover a host on the wrong access VLAN',
    story: 'A workstation was moved to a different switch port during an office change. The port is up, the host has a valid address, and the server is healthy, but the workstation was left in the wrong access VLAN.',
    objective: 'Identify the incorrect access VLAN on sw1/p1, restore VLAN 10 membership, and verify h1 can reach the server.',
    ticket: { id: 'CCNA-029', from: 'Campus NOC · Access-layer incident', priority: 'P2', symptom: 'One workstation cannot reach services on its own subnet after being moved to another switch port.' },
    diagnose: { q: 'The host address and mask match the server, but show vlan brief places the workstation port in VLAN 20. What is the correct repair?', options: ['Move the access port into VLAN 10', 'Change the host IP to a different subnet', 'Convert the access port into a trunk'], answer: 0, because: 'The access VLAN determines the Layer-2 broadcast domain. The host and server must be in the same VLAN for this same-subnet traffic to pass.' },
    console: 'sw1',
    hints: ['Run show vlan brief and identify the VLAN assigned to p1.', 'The workstation is on p1; the server is already on VLAN 10.', 'Enter interface p1 and set switchport access vlan 10, then verify with show vlan brief and ping srv.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 20 }, { n: 'p2', v: 10 }]);
      const sw2 = SW('sw2', [{ n: 'p1', v: 10 }, { n: 'p2', v: 10 }]);
      sw1.vlans = [1, 10, 20]; sw2.vlans = [1, 10, 20];
      return {
        devices: {
          h1: H('h1', '10.70.0.10', 24), srv: SRV('srv', '10.70.0.20', 24, null, { 443: 'https' }),
          sw1, sw2
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [{ type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [
      ['sw1', 'show vlan brief'], ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'interface p1'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 10'],
      ['sw1', 'end'], ['sw1', 'show vlan brief'], ['h1', 'ping srv']
    ]
  }


  ,{
    id: 'ccna-missing-vlan-database-recovery',
    chapter: 'CCNA · Network Access', track: 'ccna', domain: '2.0 Network Access',
    title: 'Restore a missing VLAN in the VLAN database',
    story: 'A new department was assigned VLAN 30, and the access ports were configured for it. The VLAN was never created in the switch VLAN database, so the department cannot communicate with its local application server.',
    objective: 'Identify that VLAN 30 is absent, create it on sw1, and verify h1 can reach the application server.',
    ticket: { id: 'CCNA-030', from: 'Campus NOC · VLAN provisioning incident', priority: 'P2', symptom: 'A newly provisioned department has no Layer-2 connectivity even though its access ports are assigned to VLAN 30.' },
    diagnose: { q: 'The access ports show VLAN 30, but show vlan brief does not list VLAN 30. What is the correct repair?', options: ['Create VLAN 30 in the switch VLAN database', 'Change the host subnet mask', 'Convert both access ports to trunks'], answer: 0, because: 'An access-port assignment does not replace VLAN creation. The VLAN must exist in the switch VLAN database before the switch can forward traffic for that broadcast domain.' },
    console: 'sw1',
    hints: ['Run show vlan brief and confirm VLAN 30 is missing.', 'Do not change the host addressing or access-port assignments.', 'Create VLAN 30 with vlan 30, then verify the VLAN and ping app from h1.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 30 }, { n: 'p2', v: 30 }]);
      sw1.vlans = [1, 10, 20];
      return {
        devices: {
          h1: H('h1', '10.80.30.10', 24), app: SRV('app', '10.80.30.20', 24, null, { 443: 'https' }),
          sw1
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('app', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [{ type: 'reachable', a: 'h1', b: 'app' }],
    solution: [
      ['sw1', 'show vlan brief'], ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'vlan 30'], ['sw1', 'end'], ['sw1', 'show vlan brief'], ['h1', 'ping app']
    ]
  }



  ,{
    id: 'ccna-trunk-allowed-vlan-recovery',
    chapter: 'CCNA · Network Access', track: 'ccna', domain: '2.0 Network Access',
    title: 'Restore a VLAN missing from the trunk allow-list',
    story: 'A new engineering VLAN has been provisioned on both access switches. Local hosts are correctly addressed and their access ports are up, but the inter-switch trunk still permits only the legacy user VLAN.',
    objective: 'Identify that VLAN 20 is excluded from the sw1-sw2 trunk, permit it at both ends, and verify h1 can reach the engineering server.',
    ticket: { id: 'CCNA-031', from: 'Campus NOC · Trunk provisioning incident', priority: 'P2', symptom: 'Engineering users on separate switches cannot reach their application server after a VLAN rollout.' },
    diagnose: { q: 'Both switches have VLAN 20 and their host ports are assigned correctly. The trunk is up but allows only VLAN 10. What is the correct repair?', options: ['Add VLAN 20 to the trunk allowed list at both ends', 'Change the hosts to a different IP subnet', 'Set VLAN 20 as the native VLAN'], answer: 0, because: 'A trunk forwards only VLANs in its allowed list. VLAN 20 must be permitted on both ends of the inter-switch link for the Layer-2 domain to span both switches.' },
    console: 'sw1',
    hints: ['Run show interfaces trunk on both switches and inspect the allowed VLANs.', 'VLAN 20 exists on both switches; do not recreate it or change access-port membership.', 'On sw1/p2 and sw2/p1 use switchport trunk allowed vlan 10,20, then verify reachability from h1.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 20 }, { n: 'p2' }]);
      const sw2 = SW('sw2', [{ n: 'p1' }, { n: 'p2', v: 20 }]);
      sw1.vlans = [1, 10, 20]; sw2.vlans = [1, 10, 20];
      sw1.ifaces.p2.mode = 'trunk'; sw1.ifaces.p2.allowedVlans = [10];
      sw2.ifaces.p1.mode = 'trunk'; sw2.ifaces.p1.allowedVlans = [10];
      return {
        devices: {
          h1: H('h1', '10.90.20.10', 24), app: SRV('app', '10.90.20.20', 24, null, { 443: 'https' }),
          sw1, sw2
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('sw1', 'p2', 'sw2', 'p1'), L('app', 'eth0', 'sw2', 'p2')]
      };
    },
    success: [{ type: 'reachable', a: 'h1', b: 'app' }],
    solution: [
      ['sw1', 'show interfaces trunk'], ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'interface p2'], ['sw1', 'switchport trunk allowed vlan 10,20'], ['sw1', 'end'],
      ['sw2', 'enable'], ['sw2', 'configure terminal'], ['sw2', 'interface p1'],
      ['sw2', 'switchport trunk allowed vlan 10,20'], ['sw2', 'end'],
      ['sw2', 'show interfaces trunk'], ['h1', 'ping app']
    ]
  }


  ,{
    id: 'ccna-access-port-mode-recovery',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Recover an access port configured as a trunk',
    story: 'A workstation was moved to a switch port that was mistakenly configured as a trunk. The workstation sends untagged traffic, which is classified into the trunk native VLAN instead of the user VLAN. The server remains healthy on VLAN 10.',
    objective: 'Restore the workstation port to access mode in VLAN 10 and verify that h1 can reach the application server.',
    ticket: { id: 'CCNA-032', from: 'Campus access team', priority: 'P2', symptom: 'A single workstation cannot reach its VLAN 10 application server after a switch-port change.' },
    diagnose: { q: 'A workstation sends untagged frames but its switch port is configured as a trunk with native VLAN 20. The server is on VLAN 10. What is the correct repair?', options: ['Set the workstation port to access mode and assign VLAN 10', 'Allow VLAN 10 on the trunk and leave the port mode unchanged', 'Change the workstation IP address to the VLAN 20 subnet'], answer: 0, because: 'An endpoint access port should classify untagged frames into its assigned access VLAN. Trunk mode treats untagged ingress traffic as the native VLAN, placing this workstation in VLAN 20.' },
    console: 'sw1',
    hints: ['Inspect show interfaces switchport on sw1 and identify the workstation-facing port.', 'The server and IP subnet are correct; the fault is the workstation-facing port mode.', 'On sw1/p1 configure switchport mode access and switchport access vlan 10, then verify with show vlan brief and ping app.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1' }, { n: 'p2', v: 10 }]);
      sw1.vlans = [1, 10, 20];
      sw1.ifaces.p1.mode = 'trunk';
      sw1.ifaces.p1.nativeVlan = 20;
      sw1.ifaces.p1.allowedVlans = [10, 20];
      return {
        devices: {
          h1: H('h1', '10.100.10.10', 24), app: SRV('app', '10.100.10.20', 24, null, { 443: 'https' }),
          sw1
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('app', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [{ type: 'reachable', a: 'h1', b: 'app' }],
    solution: [
      ['sw1', 'show interfaces switchport'], ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'interface p1'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 10'], ['sw1', 'end'],
      ['sw1', 'show vlan brief'], ['h1', 'ping app']
    ]
  },
  {
    id: 'ccna-etherchannel-member-recovery',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Restore a missing EtherChannel member',
    story: 'A new switch uplink was intended to use LACP, but only one side of the physical link was added to the port-channel. The interface is physically up while the logical bundle remains down, interrupting connectivity to the remote access switch.',
    objective: 'Add the remote switch interface to LACP port-channel 1 and verify the EtherChannel comes up and h1 can reach the application server.',
    ticket: { id: 'CCNA-033', from: 'Campus NOC · Link aggregation incident', priority: 'P1', symptom: 'The inter-switch uplink is physically connected, but the port-channel is down and users cannot reach the remote application.' },
    diagnose: { q: 'The local switch shows its interface in port-channel 1, but the remote switch has no EtherChannel membership on the connected port. What is the correct repair?', options: ['Add the remote interface to LACP channel-group 1', 'Increase the STP bridge priority', 'Change the host default gateway'], answer: 0, because: 'Both ends of a member link must be assigned to a compatible channel group. With only one side configured, the simulator cannot form the logical bundle.' },
    console: 'sw2',
    hints: ['Run show etherchannel summary on both switches and compare their member interfaces.', 'sw1/p2 is already configured for LACP channel-group 1; the missing configuration is on sw2/p1.', 'On sw2 enter interface p1 and apply channel-group 1 mode active. Verify both port-channels are up and ping app from h1.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2' }]);
      const sw2 = SW('sw2', [{ n: 'p1' }, { n: 'p2', v: 10 }]);
      // This is a single-VLAN access EtherChannel; keep both physical member ports in VLAN 10.
      sw1.ifaces.p2.vlan = 10;
      sw2.ifaces.p1.vlan = 10;
      sw1.ifaces.p2.channelGroup = 1;
      sw1.ifaces.p2.channelMode = 'active';
      return { devices: {
        h1: H('h1', '10.110.10.10', 24), app: SRV('app', '10.110.10.20', 24, null, { 443: 'https' }),
        sw1, sw2
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('sw1', 'p2', 'sw2', 'p1'), L('app', 'eth0', 'sw2', 'p2')]
      };
    },
    success: [
      { type: 'etherchannel_up', dev: 'sw1', group: 1 },
      { type: 'etherchannel_up', dev: 'sw2', group: 1 },
      { type: 'reachable', a: 'h1', b: 'app' }
    ],
    solution: [
      ['sw1', 'show etherchannel summary'], ['sw2', 'show etherchannel summary'],
      ['sw2', 'enable'], ['sw2', 'configure terminal'], ['sw2', 'interface p1'],
      ['sw2', 'channel-group 1 mode active'], ['sw2', 'end'],
      ['sw1', 'show etherchannel summary'], ['sw2', 'show etherchannel summary'], ['h1', 'ping app']
    ]
  }




  ,{
    id: 'ccna-admin-down-access-port-recovery',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Restore an administratively disabled access port',
    story: 'A desk move was followed by a switch configuration change. The workstation and application server are healthy and remain in VLAN 10, but the workstation-facing switch interface was left administratively shut down.',
    objective: 'Identify the administratively disabled workstation port, re-enable it, and verify h1 can reach the application server.',
    ticket: { id: 'CCNA-034', from: 'Campus NOC · Access-port outage', priority: 'P2', symptom: 'A single workstation loses all network connectivity even though its cable is connected and its VLAN assignment is correct.' },
    diagnose: { q: 'The workstation-facing port appears disabled in show interfaces status, while the server-facing port is connected and both ports are assigned to VLAN 10. What is the correct repair?', options: ['Enter the workstation interface and issue no shutdown', 'Change the workstation access VLAN', 'Add VLAN 10 to a trunk allow-list'], answer: 0, because: 'An administratively shut interface remains disabled regardless of its VLAN configuration. Re-enabling the correct interface restores the physical Layer-2 path without changing the working VLAN design.' },
    console: 'sw1',
    hints: ['Run show interfaces status and compare the workstation-facing and server-facing ports.', 'The workstation is connected to p1; its access VLAN is already correct.', 'On sw1 enter interface p1 and issue no shutdown. Verify the port is connected and ping app from h1.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 10 }]);
      sw1.vlans = [1, 10];
      sw1.ifaces.p1.up = false;
      return {
        devices: {
          h1: H('h1', '10.120.10.10', 24), app: SRV('app', '10.120.10.20', 24, null, { 443: 'https' }),
          sw1
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('app', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [{ type: 'reachable', a: 'h1', b: 'app' }],
    solution: [
      ['sw1', 'show interfaces status'], ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'interface p1'], ['sw1', 'no shutdown'], ['sw1', 'end'],
      ['sw1', 'show interfaces status'], ['h1', 'ping app']
    ]
  }

  ,{
    id: 'ccna-static-route-next-hop-recovery',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Correct an invalid static-route next hop',
    story: 'A routing change pointed the application subnet at the wrong router on the transit network. The route appears in the routing table, but traffic is sent to a device that has no path to the application server.',
    objective: 'Identify the incorrect next hop, point the static route at the router that owns the application subnet, and verify end-to-end reachability.',
    ticket: { id: 'CCNA-035', from: 'Network operations · Static routing incident', priority: 'P1', symptom: 'The application subnet has a static route, but users cannot reach the application because traffic is forwarded to the wrong next-hop router.' },
    diagnose: { q: 'The route to 10.0.50.0/24 is present, but its next hop is the transit-only router. Which repair restores the intended path?', options: ['Replace the route next hop with 10.1.1.2, the application-side router', 'Add a second default route to the same transit-only router', 'Change the workstation subnet mask'], answer: 0, because: 'A static route can exist and still point to the wrong directly connected neighbor. The next hop must be the router that can forward toward the destination network.' },
    console: 'r1',
    hints: ["Run show ip route on r1 and inspect the next hop for 10.0.50.0/24.", "10.1.1.3 is the transit-only router; r2 at 10.1.1.2 owns the application subnet.", "Remove the wrong route with no ip route 10.0.50.0 255.255.255.0 10.1.1.3, add ip route 10.0.50.0 255.255.255.0 10.1.1.2, then ping srv from h1."],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.10.10', 24, '10.0.10.1'),
        srv: SRV('srv', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.0.10.1', 24), eth1: iface('10.1.1.1', 29) }, [{ dest: ip('10.0.50.0'), mask: 24, via: ip('10.1.1.3') }]),
        r2: R('r2', 'router', { eth0: iface('10.1.1.2', 29), eth1: iface('10.0.50.1', 24) }, [{ dest: ip('10.0.10.0'), mask: 24, via: ip('10.1.1.1') }]),
        r3: R('r3', 'router', { eth0: iface('10.1.1.3', 29) }),
        sw1: SW2('sw1'),
        sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }, { n: 'p4' }, { n: 'p5' }])
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2'), L('r3', 'eth0', 'sw2', 'p3'),
        L('srv', 'eth0', 'sw2', 'p4'), L('r2', 'eth1', 'sw2', 'p5')
      ]
    }),
    success: [
      { type: 'route_exists', dev: 'r1', cidr: '10.0.50.0/24' },
      { type: 'reachable', a: 'h1', b: 'srv' }
    ],
    solution: [
      ['r1', "enable"],
      ['r1', "show ip route"],
      ['r1', "configure terminal"],
      ['r1', "no ip route 10.0.50.0 255.255.255.0 10.1.1.3"],
      ['r1', "ip route 10.0.50.0 255.255.255.0 10.1.1.2"],
      ['r1', "end"],
      ['r1', "show ip route"],
      ['h1', "ping srv"]
    ]
  }

  ,{
    id: 'ccna-default-route-recovery',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Restore a missing default route',
    story: 'A branch router can reach its directly connected LAN and transit neighbor, but traffic for remote networks is discarded because its default route was removed during a maintenance change.',
    objective: 'Identify the missing default route on r1, restore the route through r2, and verify h1 can reach the remote application server.',
    ticket: { id: 'CCNA-036', from: 'Network operations · Branch connectivity incident', priority: 'P1', symptom: 'Branch users can reach local resources but cannot reach services on remote networks.' },
    diagnose: { q: 'The branch router has its LAN and transit interfaces up, but no specific route or default route for the remote application subnet. What is the correct repair?', options: ['Install a default route through the directly connected upstream router', 'Change the branch host subnet mask', 'Add the remote server subnet to the local switch VLAN database'], answer: 0, because: 'A default route provides a next hop for destinations that do not match a more specific route. It must point to the directly connected upstream router.' },
    console: 'r1',
    hints: ["Run show ip route on r1 and confirm there is no 0.0.0.0/0 route.", "The upstream router r2 is directly reachable at 10.1.1.2 on the transit network.", "Add the default route with ip route 0.0.0.0 0.0.0.0 10.1.1.2, then verify the route and ping srv from h1."],
    build: () => ({
      devices: {
        h1: H('h1', '10.10.10.10', 24, '10.10.10.1'),
        srv: SRV('srv', '10.20.50.10', 24, '10.20.50.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.1.1.1', 29) }),
        r2: R('r2', 'router', { eth0: iface('10.1.1.2', 29), eth1: iface('10.20.50.1', 24) }, [{ dest: ip('10.10.10.0'), mask: 24, via: ip('10.1.1.1') }]),
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'r2', 'eth0'),
        L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
      ]
    }),
    success: [
      { type: 'route_exists', dev: 'r1', cidr: '0.0.0.0/0' },
      { type: 'reachable', a: 'h1', b: 'srv' }
    ],
    solution: [
      ['r1', "enable"],
      ['r1', "show ip route"],
      ['r1', "configure terminal"],
      ['r1', "ip route 0.0.0.0 0.0.0.0 10.1.1.2"],
      ['r1', "end"],
      ['r1', "show ip route"],
      ['h1', "ping srv"]
    ]
  }


  ,{
    id: 'ccna-ospf-network-advertisement-recovery',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Restore a missing OSPF network advertisement',
    story: 'The branch OSPF adjacency is FULL and the transit link is healthy, but HQ has no route to the application LAN. A recent routing change left the branch LAN outside the OSPF network statements.',
    objective: 'Find and remove the incorrect OSPF network statement on r2, advertise 10.0.50.0/24 in area 0, and restore HQ-to-application reachability without disrupting the existing adjacency.',
    ticket: { id: 'CCNA-037', from: 'Network operations · OSPF route advertisement incident', priority: 'P1', symptom: 'OSPF neighbor state is FULL, but the branch application subnet is missing from the HQ routing table.' },
    diagnose: { q: 'The OSPF neighbor is FULL, but 10.0.50.0/24 is not learned by r1. What should you investigate on r2?', options: ['The OSPF network statements that select the branch LAN interface', 'The switch trunk native VLAN on the branch LAN', 'The default gateway configured on the HQ workstation'], answer: 0, because: 'A FULL adjacency proves the transit link is participating in OSPF. The branch LAN must also be selected by an OSPF network statement so that its connected prefix is advertised.' },
    console: 'r2',
    hints: ['On r1 run show ip ospf neighbor and show ip route; confirm the adjacency is healthy but the branch route is absent.', 'On r2 inspect show ip protocols and the OSPF network statements. The incorrect statement references 10.0.51.0/24.', 'Under router ospf 10 remove network 10.0.51.0 0.0.0.255 area 0, then add network 10.0.50.0 0.0.0.255 area 0. Verify the route on r1 and ping app from hq.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('10.0.12.1', 24) });
      const r2 = R('r2', 'router', { eth0: iface('10.0.12.2', 24), eth1: iface('10.0.50.1', 24) }, [{ dest: ip('10.0.1.0'), mask: 24, via: ip('10.0.12.1') }]);
      r1.ifaces.eth1.ospf = 0;
      r2.ifaces.eth0.ospf = 0;
      r2.ospf = { processId: 10, networks: [
        { address: ip('10.0.12.0'), wildcard: ip('0.0.0.255'), area: '0' },
        { address: ip('10.0.51.0'), wildcard: ip('0.0.0.255'), area: '0' }
      ], passiveInterfaces: [] };
      return {
        devices: {
          hq: H('hq', '10.0.1.10', 24, '10.0.1.1'),
          app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
          r1, r2, sw1: SW2('sw1'), sw2: SW2('sw2')
        },
        links: [
          L('hq', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
          L('r1', 'eth1', 'r2', 'eth0'),
          L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
        ]
      };
    },
    success: [
      { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
      { type: 'ospf_route', dev: 'r1', cidr: '10.0.50.0/24' },
      { type: 'reachable', a: 'hq', b: 'app' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'show ip ospf neighbor'], ['r1', 'show ip route'],
      ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 10'],
      ['r2', 'no network 10.0.51.0 0.0.0.255 area 0'],
      ['r2', 'network 10.0.50.0 0.0.0.255 area 0'], ['r2', 'end'],
      ['r1', 'show ip route'], ['hq', 'ping app']
    ]
  }


  ,{
    id: 'ccna-ospf-area-mismatch-recovery',
    chapter: C3, track: T, domain: D3,
    title: 'Recover an OSPF adjacency with an area mismatch',
    story: 'A routing change placed the transit interface on r2 into the wrong OSPF area. The physical link and IP addressing are healthy, but the neighbor is down and the remote application route has disappeared.',
    objective: 'Correct the transit interface area on r2, establish the OSPF neighbor in area 0, learn the branch LAN route, and restore HQ-to-application reachability.',
    ticket: { id: 'CCNA-038', from: 'Network operations · OSPF adjacency incident', priority: 'P1', symptom: 'OSPF neighbor is down and the branch route is missing after an area configuration change.' },
    diagnose: { q: 'Both transit interfaces are addressed and can ping each other, but OSPF does not form a neighbor. What is the likely cause?', options: ['The transit interfaces are assigned to different OSPF areas', 'The branch switch has the wrong access VLAN', 'The application server is missing a DNS record'], answer: 0, because: 'OSPF neighbors on a shared link must agree on the area. Correcting the area on the misconfigured transit interface restores adjacency and route exchange.' },
    console: 'r2',
    hints: ["Check show ip ospf neighbor and show ip protocols on both routers.", "Compare the OSPF area configured on r1 eth1 and r2 eth0; r2 is incorrectly in area 1.", "On r2, enter interface eth0 and run ip ospf 10 area 0, then verify the neighbor, learned route, and HQ-to-app ping."],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('10.0.12.1', 24) });
      const r2 = R('r2', 'router', { eth0: iface('10.0.12.2', 24), eth1: iface('10.0.50.1', 24) }, [{ dest: ip('10.0.1.0'), mask: 24, via: ip('10.0.12.1') }]);
      // OSPF state in this simulator is modeled on interfaces; router
      // network statements are applied to interfaces by the CLI parser.
      r1.ospf = { processId: 10, networks: [], passiveInterfaces: [] };
      r2.ospf = { processId: 10, networks: [], passiveInterfaces: [] };
      r1.ifaces.eth1.ospf = 0;
      r2.ifaces.eth0.ospf = 1; // Fault: transit area mismatch
      r2.ifaces.eth1.ospf = 0; // Branch LAN is correctly advertised in area 0
      return {
        devices: {
          hq: H('hq', '10.0.1.10', 24, '10.0.1.1'),
          app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
          r1, r2, sw1: SW2('sw1'), sw2: SW2('sw2')
        },
        links: [
          L('hq', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
          L('r1', 'eth1', 'r2', 'eth0'),
          L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
        ]
      };
    },
    success: [
      { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
      { type: 'ospf_route', dev: 'r1', cidr: '10.0.50.0/24' },
      { type: 'reachable', a: 'hq', b: 'app' }
    ],
    solution: [
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "interface eth0"],
      ['r2', "ip ospf 10 area 0"],
      ['r2', "end"],
      ['r2', "show ip ospf neighbor"]
    ]
  }

  ,{
    id: 'ccna-bgp-remote-as-recovery',
    chapter: C3, track: T, domain: D3,
    title: 'Restore an eBGP session with the correct remote AS',
    story: 'The branch edge router can reach its ISP peer over the transit link, but the eBGP session is down after a provider handover. The neighbor address is correct; the configured remote autonomous system number no longer matches the ISP.',
    objective: 'Identify the remote-AS mismatch, correct the neighbor configuration on r1, establish eBGP, learn the remote application prefix, and restore two-way reachability.',
    ticket: { id: 'CCNA-039', from: 'Network operations · BGP peering incident', priority: 'P1', symptom: 'The eBGP peer is reachable at Layer 3, but the BGP session is not Established and the remote application route is missing.' },
    diagnose: { q: 'The peer IP responds to ping, but BGP reports an ASN mismatch. Which setting must match the ISP router’s local AS?', options: ['The neighbor remote-as value on r1', 'The IP address on the transit interface', 'The OSPF area on the branch LAN'], answer: 0, because: 'An eBGP session requires each router’s configured neighbor remote-AS to match the peer’s local AS. Layer-3 reachability alone cannot establish the BGP session.' },
    console: 'r1',
    hints: ["Run show ip bgp summary and ping 10.0.12.2 from r1 to separate peer reachability from BGP negotiation.", "The ISP router r2 uses AS 65020. r1 is incorrectly configured with remote-as 65030.", "On r1, under router bgp 65010, run neighbor 10.0.12.2 remote-as 65020. Verify Established, the 10.0.50.0/24 route, and hq-to-app reachability."],
    build: () => ({
      devices: {
        hq: H('hq', '10.0.1.10', 24, '10.0.1.1'),
        app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
        r1: Object.assign(R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('10.0.12.1', 30) }), {
          bgp: { asn: 65010, neighbors: [{ ip: ip('10.0.12.2'), remoteAs: 65030 }], networks: ['10.0.1.0/24'], prefixLists: {} }
        }),
        r2: Object.assign(R('r2', 'router', { eth0: iface('10.0.12.2', 30), eth1: iface('10.0.50.1', 24) }), {
          bgp: { asn: 65020, neighbors: [{ ip: ip('10.0.12.1'), remoteAs: 65010 }], networks: ['10.0.50.0/24'], prefixLists: {} }
        })
      },
      links: [L('hq', 'eth0', 'r1', 'eth0'), L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'app', 'eth0')]
    }),
    success: [
      { type: 'bgp_session', dev: 'r1', peer: 'r2' },
      { type: 'bgp_route', dev: 'r1', cidr: '10.0.50.0/24' },
      { type: 'bgp_route', dev: 'r2', cidr: '10.0.1.0/24' },
      { type: 'reachable', a: 'hq', b: 'app' }
    ],
    solution: [
      ['r1', "show ip bgp summary"],
      ['r1', "ping 10.0.12.2"],
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "router bgp 65010"],
      ['r1', "neighbor 10.0.12.2 remote-as 65020"],
      ['r1', "end"],
      ['r1', "show ip bgp summary"],
      ['r1', "show ip bgp"],
      ['r2', "show ip bgp"],
      ['hq', "ping app"]
    ]
  }


  ,{
    id: 'ccna-static-route-prefix-recovery',
    chapter: C3, track: T, domain: D3,
    title: 'Correct an undersized static-route prefix',
    story: 'A branch router has a route to the application network, but only part of the subnet is covered. Hosts in the lower half can reach the application while the production server address falls outside the configured prefix.',
    objective: 'Identify the overly specific route on r1, replace it with the correct /24 route through r2, and restore h1-to-app connectivity.',
    ticket: { id: 'CCNA-040', from: 'Network operations · Route scope incident', priority: 'P1', symptom: 'The application subnet is partially reachable; the route exists, but the production server at 10.0.50.200 is unreachable.' },
    diagnose: { q: 'The destination network is 10.0.50.0/24, but r1 has a route for 10.0.50.0/25. Why does 10.0.50.200 fail?', options: ['The /25 route covers only 10.0.50.0–10.0.50.127, not the full /24', 'The next-hop address is outside the transit subnet', 'The route needs to be configured on the access switch'], answer: 0, because: 'A /25 is more specific than a /24 and covers only half of that /24. The production server at .200 is outside the configured route, so r1 has no matching path for it.' },
    console: 'r1',
    hints: ["Run show ip route on r1 and compare the configured prefix with the application subnet.", "The route points to the correct next hop, 10.1.1.2, but its /25 prefix covers only addresses .0 through .127.", "Remove it with no ip route 10.0.50.0 255.255.255.128 10.1.1.2, add ip route 10.0.50.0 255.255.255.0 10.1.1.2, then verify h1 can reach app at 10.0.50.200."],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.10.10', 24, '10.0.10.1'),
        app: SRV('app', '10.0.50.200', 24, '10.0.50.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.0.10.1', 24), eth1: iface('10.1.1.1', 29) }, [
          { dest: ip('10.0.50.0'), mask: 25, via: ip('10.1.1.2') }
        ]),
        r2: R('r2', 'router', { eth0: iface('10.1.1.2', 29), eth1: iface('10.0.50.1', 24) }, [
          { dest: ip('10.0.10.0'), mask: 24, via: ip('10.1.1.1') }
        ]),
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'r2', 'eth0'),
        L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
      ]
    }),
    success: [{ type: 'reachable', a: 'h1', b: 'app' }],
    solution: [
      ['r1', "enable"],
      ['r1', "show ip route"],
      ['r1', "configure terminal"],
      ['r1', "no ip route 10.0.50.0 255.255.255.128 10.1.1.2"],
      ['r1', "ip route 10.0.50.0 255.255.255.0 10.1.1.2"],
      ['r1', "end"],
      ['r1', "show ip route"],
      ['h1', "ping 10.0.50.200"]
    ]
  }


  ,{
    id: 'ccna-dhcp-default-gateway-recovery',
    chapter: C4,
    track: T,
    domain: D4,
    title: 'Correct the DHCP default gateway',
    story: 'A branch workstation receives an IPv4 lease, but it cannot reach applications outside its local subnet. The DHCP scope is active and address assignment succeeds; the scope is handing clients an obsolete gateway address.',
    objective: 'Inspect the DHCP pool, correct its default-router option to 10.10.10.1, renew h1’s lease, and verify reachability to the remote application server.',
    ticket: { id: 'CCNA-041', from: 'Branch service desk · DHCP incident', priority: 'P1', symptom: 'Newly leased workstations can reach local resources but cannot reach remote applications.' },
    diagnose: { q: 'A client has a valid address and mask, but its DHCP lease contains a gateway address that is not assigned to any router interface. What should you correct?', options: ['The DHCP pool default-router option', 'The client DNS suffix', 'The switch trunk native VLAN'], answer: 0, because: 'DHCP clients install the supplied default gateway as their next hop. A wrong gateway breaks off-subnet traffic even when the address lease itself succeeds.' },
    console: 'r1',
    hints: ['On r1 run show ip dhcp pool and inspect the Default router field.', 'The correct branch gateway is r1 at 10.10.10.1; the pool currently advertises 10.10.10.254.', 'Enter ip dhcp pool BRANCH-CLIENTS, set default-router 10.10.10.1, then renew h1 with dhclient eth0 and test the remote application.'],
    build: () => {
      const r1 = R('r1', 'router', {
        eth0: iface('10.10.10.1', 24),
        eth1: iface('10.10.50.1', 24)
      });
      r1.dhcp = {
        name: 'BRANCH-CLIENTS',
        network: { net: ip('10.10.10.0'), prefix: 24 },
        prefix: 24,
        defaultRouter: ip('10.10.10.254'),
        dnsServer: ip('10.10.50.53'),
        excluded: [{ start: ip('10.10.10.1'), end: ip('10.10.10.20') }],
        bindings: {},
        leaseDays: 7
      };
      return {
        devices: {
          h1: H('h1'),
          app: SRV('app', '10.10.50.10', 24, '10.10.50.1', { 443: 'https' }),
          r1,
          sw1: SW2('sw1'),
          sw2: SW2('sw2')
        },
        links: [
          L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
          L('app', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
        ]
      };
    },
    success: [
      { type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.10.10.0/24' },
      { type: 'reachable', a: 'h1', b: 'app' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'show ip dhcp pool'],
      ['r1', 'configure terminal'], ['r1', 'ip dhcp pool BRANCH-CLIENTS'],
      ['r1', 'default-router 10.10.10.1'], ['r1', 'end'],
      ['h1', 'dhclient eth0'], ['h1', 'ping 10.10.50.10'],
      ['r1', 'show ip dhcp binding']
    ]
  }

  ,{
    id: 'ccna-dhcp-dns-server-recovery',
    chapter: C4, track: T, domain: D4,
    title: 'Correct the DNS server handed out by DHCP',
    story: 'Branch workstations receive valid addresses and can reach the application by IP, but the internal portal hostname fails. The DHCP scope is advertising an obsolete DNS server address.',
    objective: 'Inspect the DHCP pool, correct its DNS server option to 10.20.10.53, renew h1’s lease, and verify portal.corp.local resolves and the application is reachable.',
    ticket: { id: 'CCNA-042', from: 'Branch service desk · DHCP/DNS incident', priority: 'P2', symptom: 'Newly leased workstations can reach applications by IP but cannot resolve internal hostnames.' },
    diagnose: { q: 'A client has a valid DHCP address and gateway, and direct IP connectivity works, but internal names fail. Which DHCP option should you inspect?', options: ['The DNS server option', 'The default-router option', 'The lease duration only'], answer: 0, because: 'The client already has a working route and can reach the application by IP. Its DHCP-provided resolver points to an address that does not host DNS; correcting the scope and renewing the lease supplies the reachable resolver.' },
    console: 'r1',
    hints: ['On r1 run show ip dhcp pool and inspect the DNS server field.', 'The internal DNS server is 10.20.10.53; the pool currently advertises 10.20.10.54.', 'Enter ip dhcp pool BRANCH-CLIENTS, set dns-server 10.20.10.53, then renew h1 with dhclient eth0 and test dig portal.corp.local.'],
    build: () => {
      const r1 = R('r1', 'router', {
        eth0: iface('10.20.10.1', 24),
        eth1: iface('10.20.50.1', 24)
      });
      r1.dhcp = {
        name: 'BRANCH-CLIENTS',
        network: { net: ip('10.20.10.0'), prefix: 24 },
        prefix: 24,
        defaultRouter: ip('10.20.10.1'),
        dnsServer: ip('10.20.10.54'),
        excluded: [{ start: ip('10.20.10.1'), end: ip('10.20.10.20') }],
        bindings: {},
        leaseDays: 7
      };
      const dns = SRV('dns', '10.20.10.53', 24, null, { 53: 'dns' });
      dns.dns = { 'portal.corp.local': ip('10.20.50.10') };
      return {
        devices: {
          h1: H('h1'),
          dns,
          app: SRV('app', '10.20.50.10', 24, '10.20.50.1', { 443: 'https' }),
          r1,
          sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
          sw2: SW2('sw2')
        },
        links: [
          L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
          L('dns', 'eth0', 'sw1', 'p3'),
          L('app', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
        ]
      };
    },
    success: [
      { type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.20.10.0/24' },
      { type: 'resolves', dev: 'h1', name: 'portal.corp.local', ip: '10.20.50.10' },
      { type: 'reachable', a: 'h1', b: 'app' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'show ip dhcp pool'],
      ['r1', 'configure terminal'], ['r1', 'ip dhcp pool BRANCH-CLIENTS'],
      ['r1', 'dns-server 10.20.10.53'], ['r1', 'end'],
      ['h1', 'dhclient eth0'], ['h1', 'dig portal.corp.local']
    ]
  }


  ,{
    id: 'ccna-ntp-server-recovery',
    chapter: C4, track: T, domain: D4,
    title: 'Correct an unreachable NTP server',
    story: 'Branch routers are reporting unsynchronized clocks. The router has an NTP association configured, but it points to an obsolete address that does not host the time service. The approved NTP source is reachable on the management LAN.',
    objective: 'Inspect the NTP associations, configure the approved time source at 10.30.10.53, and verify that r1 synchronizes successfully.',
    ticket: { id: 'CCNA-043', from: 'Network operations · Time synchronization incident', priority: 'P2', symptom: 'The branch router clock is unsynchronized and its configured NTP peer is unreachable.' },
    diagnose: { q: 'The router has an NTP server configured, but its association is unreachable. What is the correct recovery action?', options: ['Configure the reachable approved NTP server and verify synchronization', 'Change the router hostname', 'Clear the routing table'], answer: 0, because: 'NTP synchronization requires a reachable peer that is actually providing the NTP service. The approved source is 10.30.10.53.' },
    console: 'r1',
    hints: ['Run show ntp associations and show ntp status on r1.', 'The configured peer 10.30.10.54 is not the time server; the approved source is 10.30.10.53.', 'In global configuration mode add ntp server 10.30.10.53, then verify show ntp status and show ntp associations.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.30.10.1', 24) });
      r1.ntp = { servers: [ip('10.30.10.54')] };
      const ntp = SRV('ntp', '10.30.10.53', 24, null, { 123: 'ntp' });
      ntp.ntp = { master: true, stratum: 2 };
      return {
        devices: { r1, ntp, sw1: SW2('sw1') },
        links: [L('r1', 'eth0', 'sw1', 'p1'), L('ntp', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [{ type: 'ntp_sync', dev: 'r1' }],
    solution: [
      ['r1', 'enable'], ['r1', 'show ntp associations'], ['r1', 'show ntp status'],
      ['r1', 'configure terminal'], ['r1', 'ntp server 10.30.10.53'], ['r1', 'end'],
      ['r1', 'show ntp associations'], ['r1', 'show ntp status']
    ]
  }


  ,{
    id: 'ccna-dhcp-pool-capacity-recovery',
    chapter: C4, track: T, domain: D4,
    title: 'Expand an undersized DHCP address pool',
    story: 'A branch has added a second workstation, but only the first client can obtain a DHCP lease. The DHCP service is running and the gateway is reachable; the configured pool subnet is too small for the branch LAN.',
    objective: 'Inspect the DHCP pool, expand its network from 10.44.10.0/30 to 10.44.10.0/28, renew both workstation leases, and verify both clients receive valid addresses.',
    ticket: { id: 'CCNA-044', from: 'Branch service desk · DHCP capacity incident', priority: 'P2', symptom: 'The first workstation receives a lease, but additional clients report that the DHCP pool is exhausted.' },
    diagnose: { q: 'A DHCP server has one free address in its configured subnet and additional clients cannot lease an address. The physical LAN and gateway are correctly configured. What should you inspect?', options: ['The DHCP pool network and subnet mask', 'The switch spanning-tree root priority', 'The DNS server hostname'], answer: 0, because: 'The DHCP network statement determines the usable address range. An undersized subnet can exhaust its available host addresses even when the LAN has room for more clients.' },
    console: 'r1',
    hints: ['Run show ip dhcp pool on r1 and inspect the Network field and current bindings.', 'The branch LAN is 10.44.10.0/28, but the DHCP pool is limited to 10.44.10.0/30.', 'Enter ip dhcp pool BRANCH-CLIENTS, set network 10.44.10.0 255.255.255.240, then renew h1 and h2 with dhclient eth0.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.44.10.1', 28) });
      r1.dhcp = {
        name: 'BRANCH-CLIENTS',
        network: { net: ip('10.44.10.0'), prefix: 30 },
        prefix: 30,
        defaultRouter: ip('10.44.10.1'),
        dnsServer: ip('10.44.10.53'),
        excluded: [],
        bindings: {},
        leaseDays: 7
      };
      return {
        devices: {
          h1: H('h1'),
          h2: H('h2'),
          r1,
          sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
        },
        links: [
          L('h1', 'eth0', 'sw1', 'p1'),
          L('h2', 'eth0', 'sw1', 'p2'),
          L('r1', 'eth0', 'sw1', 'p3')
        ]
      };
    },
    success: [
      { type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.44.10.0/28' },
      { type: 'dhcp_lease', dev: 'h2', iface: 'eth0', cidr: '10.44.10.0/28' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'show ip dhcp pool'], ['r1', 'show ip dhcp binding'],
      ['r1', 'configure terminal'], ['r1', 'ip dhcp pool BRANCH-CLIENTS'],
      ['r1', 'network 10.44.10.0 255.255.255.240'], ['r1', 'end'],
      ['h1', 'dhclient eth0'], ['h2', 'dhclient eth0'],
      ['r1', 'show ip dhcp pool'], ['r1', 'show ip dhcp binding']
    ]
  }


  ,{
    id: 'ccna-dhcp-excluded-range-recovery',
    chapter: C4, track: T, domain: D4,
    title: 'Remove an incorrect DHCP exclusion range',
    story: 'A branch router has a healthy DHCP pool and the LAN is correctly addressed, but new workstations cannot obtain leases. A previous infrastructure reservation accidentally excluded nearly the entire client subnet.',
    objective: 'Inspect DHCP pool statistics, remove the incorrect excluded-address range 10.45.10.2–10.45.10.14, renew both workstations, and verify valid leases.',
    ticket: { id: 'CCNA-045', from: 'Branch service desk · DHCP scope incident', priority: 'P2', symptom: 'New workstations report that no DHCP address is available even though the branch subnet has free host addresses.' },
    diagnose: { q: 'A DHCP pool has available host addresses in its subnet, but clients receive no leases. The excluded-address range covers nearly the entire subnet. What should you do?', options: ['Remove the incorrect excluded-address range', 'Increase the DHCP lease duration', 'Change the switch spanning-tree priority'], answer: 0, because: 'Excluded addresses are withheld from dynamic allocation. An overly broad exclusion can exhaust an otherwise correctly sized DHCP pool.' },
    console: 'r1',
    hints: ['Run show ip dhcp server statistics on r1 and inspect the Excluded ranges count.', 'The reservation 10.45.10.2 through 10.45.10.14 leaves no usable client address in this /28 scope.', 'In global configuration mode, run no ip dhcp excluded-address 10.45.10.2 10.45.10.14, then renew h1 and h2.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.45.10.1', 28) });
      r1.dhcp = {
        name: 'BRANCH-CLIENTS',
        network: { net: ip('10.45.10.0'), prefix: 28 },
        prefix: 28,
        defaultRouter: ip('10.45.10.1'),
        dnsServer: ip('10.45.10.53'),
        excluded: [{ start: ip('10.45.10.2'), end: ip('10.45.10.14') }],
        bindings: {},
        leaseDays: 7
      };
      return {
        devices: {
          h1: H('h1'),
          h2: H('h2'),
          r1,
          sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
        },
        links: [
          L('h1', 'eth0', 'sw1', 'p1'),
          L('h2', 'eth0', 'sw1', 'p2'),
          L('r1', 'eth0', 'sw1', 'p3')
        ]
      };
    },
    success: [
      { type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.45.10.0/28' },
      { type: 'dhcp_lease', dev: 'h2', iface: 'eth0', cidr: '10.45.10.0/28' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'show ip dhcp server statistics'],
      ['r1', 'configure terminal'], ['r1', 'no ip dhcp excluded-address 10.45.10.2 10.45.10.14'], ['r1', 'end'],
      ['h1', 'dhclient eth0'], ['h2', 'dhclient eth0'],
      ['r1', 'show ip dhcp server statistics'], ['r1', 'show ip dhcp binding']
    ]
  }

  ,{
    id: 'ccna-syslog-collector-recovery',
    chapter: C4,
    track: T,
    domain: D4,
    title: 'Syslog host',
    story: "The NOC's central Syslog collector has received nothing from the router since the old logging server was retired. The router is reachable and logging is enabled, but its logging destination still points at the decommissioned host.",
    objective: 'Set 10.46.10.10.',
    ticket: { id: 'CCNA-046', from: 'NOC', priority: 'P2', symptom: 'No events arrive.' },
    diagnose: { q: 'Cause?', options: ['Wrong host', 'Gateway', 'Service'], answer: 0, because: 'Severity is correct.' },
    console: 'r1',
    hints: ['show logging', 'Replace 10.46.10.99 with 10.46.10.10.', 'Verify.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.46.10.1', 24) });
      r1.syslog = { enabled: true, hosts: [ip('10.46.10.99')], severity: 6, local: [], forwarded: 0 };
      return {
        devices: {
          r1,
          collector: { ...SRV('collector', '10.46.10.10', 24, null, { 514: 'syslog' }), syslogCollector: true },
          sw1: SW2('sw1')
        },
        links: [L('r1', 'eth0', 'sw1', 'p1'), L('collector', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [{ type: 'syslog_received', collector: 'collector', source: 'r1' }],
    solution: [
      ['r1', 'enable'], ['r1', 'show logging'],
      ['r1', 'configure terminal'], ['r1', 'no logging host 10.46.10.99'],
      ['r1', 'logging host 10.46.10.10'],
      ['r1', 'end'], ['r1', 'show logging']
    ]
  },

  {
    id: 'ccna-syslog-severity-threshold-recovery',
    chapter: C4,
    track: T,
    domain: D4,
    title: 'Syslog severity threshold',
    story: "The NOC receives the router's critical alarms, but routine events such as configuration changes never reach the central collector. The collector is reachable and logging is enabled; the trap severity is set too strictly.",
    objective: 'Forward informational events to the collector.',
    ticket: { id: 'CCNA-047', from: 'NOC', priority: 'P2', symptom: 'Routine events are missing from the collector.' },
    diagnose: { q: 'Critical events arrive, but informational events do not. What should you check?', options: ['Syslog trap severity', 'Default gateway', 'Collector subnet'], answer: 0, because: 'Severity 3 excludes informational level 6 messages.' },
    console: 'r1',
    hints: ['Check the trap level with show logging.', 'Set logging trap informational, then verify delivery.'],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.47.10.1', 24) });
      r1.syslog = { enabled: true, hosts: [ip('10.47.10.10')], severity: 3, local: [], forwarded: 0 };
      return {
        devices: {
          r1,
          collector: { ...SRV('collector', '10.47.10.10', 24, null, { 514: 'syslog' }), syslogCollector: true },
          sw1: SW2('sw1')
        },
        links: [L('r1', 'eth0', 'sw1', 'p1'), L('collector', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [{ type: 'syslog_received', collector: 'collector', source: 'r1' }],
    solution: [
      ['r1', 'enable'], ['r1', 'show logging'],
      ['r1', 'configure terminal'], ['r1', 'logging trap informational'],
      ['r1', 'end'], ['r1', 'show logging']
    ]
  }

  ,{
    id: 'ccna-portfast-bpdu-guard',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Protect access ports with PortFast and BPDU Guard',
    story: 'An access switch has a host that is slow to come online. The design requires edge ports to use PortFast with BPDU Guard so that end devices come up quickly and any accidental switch is shut down.',
    objective: 'Enable PortFast and BPDU Guard on the host access port and verify the host can reach the gateway.',
    ticket: { id: 'CCNA-048', from: 'Campus switching lab', priority: 'P2', symptom: 'Host takes a long time to get network access; edge ports lack loop protection.' },
    diagnose: { q: 'Which features should be applied to an access port that only connects to an end host?', options: ['PortFast and BPDU Guard', 'Root Guard', 'Loop Guard'], answer: 0, because: 'PortFast skips the listening/learning delay for end hosts; BPDU Guard err-disables the port if it receives a BPDU.' },
    console: 'sw1',
    hints: [
      'On the access interface use spanning-tree portfast and spanning-tree bpduguard enable.',
      'Confirm with show spanning-tree interface p1 detail or show running-config interface p1.'
    ],
    build: () => ({
      devices: {
        h1: H('h1', '10.10.10.10', 24, '10.10.10.1'),
        gw: R('gw', 'router', { eth0: iface('10.10.10.1', 24) }),
        sw1: SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2' }])
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'),
        L('gw', 'eth0', 'sw1', 'p2')
      ]
    }),
    success: [
      { type: 'portfast', dev: 'sw1', port: 'p1' },
      { type: 'bpdu_guard', dev: 'sw1', port: 'p1' },
      { type: 'reachable', a: 'h1', b: 'gw' }
    ],
    solution: [
      ['sw1', 'enable'],
      ['sw1', 'configure terminal'],
      ['sw1', 'vlan 10'],
      ['sw1', 'exit'],
      ['sw1', 'interface p1'],
      ['sw1', 'switchport mode access'],
      ['sw1', 'switchport access vlan 10'],
      ['sw1', 'spanning-tree portfast'],
      ['sw1', 'spanning-tree bpduguard enable'],
      ['sw1', 'exit'],
      ['sw1', 'interface p2'],
      ['sw1', 'switchport mode access'],
      ['sw1', 'switchport access vlan 10'],
      ['sw1', 'end'],
      ['sw1', 'show spanning-tree vlan 10']
    ]
  }

  ,{
    id: 'ccna-cdp-lldp-discovery',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Discover neighbors with CDP and LLDP',
    story: 'Two devices are connected but neighbor discovery is disabled. Enable CDP and LLDP so each side can identify the remote device and interface.',
    objective: 'Enable CDP and LLDP on both ends of the link and verify each device sees the other.',
    ticket: { id: 'CCNA-049', from: 'Lab', priority: 'P3', symptom: 'Neighbor discovery is missing; cannot identify the remote device or port.' },
    diagnose: { q: 'Which protocols provide Layer-2 neighbor discovery?', options: ['CDP and LLDP', 'STP and LACP', 'OSPF and EIGRP'], answer: 0, because: 'CDP (Cisco) and LLDP (standard) advertise device and interface information to directly connected neighbors.' },
    console: 'sw1',
    hints: ['cdp run and lldp run globally.', 'On the interface: cdp enable and lldp transmit / lldp receive.', 'Verify with show cdp neighbors and show lldp neighbors.'],
    build: () => ({
      devices: {
        sw1: SW2('sw1'),
        r1: R('r1', 'router', { eth0: iface('10.1.1.1', 30) })
      },
      links: [L('sw1', 'p1', 'r1', 'eth0')]
    }),
    success: [
      { type: 'cdp_neighbor', dev: 'sw1', remote: 'r1' },
      { type: 'lldp_neighbor', dev: 'sw1', remote: 'r1' },
      { type: 'cdp_neighbor', dev: 'r1', remote: 'sw1' }
    ],
    solution: [
      ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'cdp run'], ['sw1', 'lldp run'],
      ['sw1', 'interface p1'], ['sw1', 'cdp enable'], ['sw1', 'lldp transmit'], ['sw1', 'lldp receive'], ['sw1', 'end'],
      ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'cdp run'], ['r1', 'lldp run'],
      ['r1', 'interface eth0'], ['r1', 'cdp enable'], ['r1', 'lldp transmit'], ['r1', 'lldp receive'], ['r1', 'end'],
      ['sw1', 'show cdp neighbors'], ['sw1', 'show lldp neighbors']
    ]
  },

  {
    id: 'ccna-ospf-dr-election',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Elect the intended OSPF DR',
    story: 'Three routers share a broadcast segment. The wrong router has become DR. Raise the priority on the preferred router so it is elected DR.',
    objective: 'Make r1 the DR on the shared segment by setting a higher OSPF priority and verify the election.',
    ticket: { id: 'CCNA-050', from: 'Routing lab', priority: 'P2', symptom: 'Wrong router is DR on the LAN; want r1 as DR.' },
    diagnose: { q: 'What determines the DR on a broadcast OSPF network when priorities differ?', options: ['Highest priority, then highest router ID', 'Lowest priority', 'First router to boot'], answer: 0, because: 'OSPF elects the highest priority as DR (0 means ineligible). Router ID breaks ties.' },
    console: 'r1',
    hints: ['ip ospf priority 10 on the interface.', 'Clear the process or wait for re-election if needed.', 'show ip ospf neighbor shows DR/BDR.'],
    build: () => ({
      devices: {
        r1: R('r1', 'router', { eth0: iface('10.0.0.1', 24) }),
        r2: R('r2', 'router', { eth0: iface('10.0.0.2', 24) }),
        r3: R('r3', 'router', { eth0: iface('10.0.0.3', 24) }),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
      },
      links: [
        L('r1', 'eth0', 'sw1', 'p1'),
        L('r2', 'eth0', 'sw1', 'p2'),
        L('r3', 'eth0', 'sw1', 'p3')
      ]
    }),
    success: [
      { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
      { type: 'ospf_dr', dev: 'r1', iface: 'eth0', dr: 'r1' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'interface eth0'], ['r1', 'ip ospf 1 area 0'], ['r1', 'ip ospf priority 10'], ['r1', 'end'],
      ['r2', 'enable'], ['r2', 'configure terminal'],
      ['r2', 'interface eth0'], ['r2', 'ip ospf 1 area 0'], ['r2', 'end'],
      ['r3', 'enable'], ['r3', 'configure terminal'],
      ['r3', 'interface eth0'], ['r3', 'ip ospf 1 area 0'], ['r3', 'end'],
      ['r1', 'show ip ospf neighbor']
    ]
  },

  {
    id: 'ccna-snmp-community',
    chapter: C4,
    track: T,
    domain: D4,
    title: 'Enable SNMP polling for the NMS',
    story: 'The network management station cannot poll the router. Configure a read-only SNMP community and verify the NMS can retrieve sysName.',
    objective: 'Configure snmp-server community public ro and confirm the NMS can poll the router.',
    ticket: { id: 'CCNA-051', from: 'NOC', priority: 'P2', symptom: 'NMS cannot poll the router via SNMP.' },
    diagnose: { q: 'What is required for an NMS to poll a router with SNMPv2c?', options: ['A matching community string and reachability', 'Only an IP address', 'An ACL that denies the NMS'], answer: 0, because: 'SNMPv2c uses a community string for authentication; the NMS must also be able to reach UDP 161.' },
    console: 'r1',
    hints: ['snmp-server community public ro', 'From the NMS use snmpget or the built-in poll check.'],
    build: () => ({
      devices: {
        r1: R('r1', 'router', { eth0: iface('10.50.0.1', 24) }),
        nms: H('nms', '10.50.0.10', 24, '10.50.0.1'),
        sw1: SW2('sw1')
      },
      links: [L('r1', 'eth0', 'sw1', 'p1'), L('nms', 'eth0', 'sw1', 'p2')]
    }),
    success: [
      { type: 'snmp_poll', from: 'nms', ip: '10.50.0.1', community: 'public', expect: 'ok' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'snmp-server community public ro'],
      ['r1', 'end'],
      ['r1', 'show snmp community']
    ]
  }

  ,{
    id: 'ccna-root-guard',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Protect the root with Root Guard',
    story: 'An access switch uplink must never become a root port. Enable Root Guard so a rogue switch cannot take over the root role.',
    objective: 'Enable spanning-tree guard root on the uplink and confirm the intended core remains root.',
    ticket: { id: 'CCNA-052', from: 'Campus', priority: 'P2', symptom: 'Access switch can be elected root if a rogue device is plugged in.' },
    diagnose: { q: 'Where should Root Guard be applied?', options: ['On ports that should never become root ports (edge/uplink toward access)', 'On the root bridge itself', 'On every access port'], answer: 0, because: 'Root Guard blocks a port from becoming a root port if it receives a superior BPDU.' },
    console: 'acc1',
    hints: ['interface p2', 'spanning-tree guard root', 'show spanning-tree vlan 1'],
    build: () => ({
      devices: {
        core: SW('core', [{ n: 'p1' }]),
        acc1: SW('acc1', [{ n: 'p1' }, { n: 'p2' }]),
        h1: H('h1', '10.1.1.10', 24, '10.1.1.1')
      },
      links: [
        L('core', 'p1', 'acc1', 'p1'),
        L('h1', 'eth0', 'acc1', 'p2')
      ]
    }),
    success: [
      { type: 'root_guard', dev: 'acc1', port: 'p2' },
      { type: 'stp_root', dev: 'core', vlan: 1, root: 'core' }
    ],
    solution: [
      ['core', 'enable'], ['core', 'configure terminal'],
      ['core', 'spanning-tree vlan 1 priority 4096'], ['core', 'end'],
      ['acc1', 'enable'], ['acc1', 'configure terminal'],
      ['acc1', 'interface p2'], ['acc1', 'spanning-tree guard root'], ['acc1', 'end'],
      ['acc1', 'show spanning-tree vlan 1']
    ]
  },

  {
    id: 'ccna-ospf-passive-interface',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Stop unwanted OSPF adjacencies with passive-interface',
    story: 'OSPF is forming an adjacency on a user LAN. Make the interface passive so hosts cannot form adjacencies while the network is still advertised.',
    objective: 'Configure passive-interface on the LAN and verify the adjacency disappears but the route remains.',
    ticket: { id: 'CCNA-053', from: 'Routing', priority: 'P2', symptom: 'OSPF adjacency is forming on a user-facing interface.' },
    diagnose: { q: 'What does passive-interface do in OSPF?', options: ['Stops sending hellos (no adjacency) but still advertises the network', 'Removes the network from OSPF', 'Blocks all traffic on the interface'], answer: 0, because: 'Passive interfaces do not send or receive hellos, so no adjacency forms, but the connected network is still advertised if it is in a network statement or ip ospf.' },
    console: 'r1',
    hints: ['router ospf 1', 'passive-interface eth1', 'show ip ospf interface eth1'],
    build: () => ({
      devices: {
        r1: R('r1', 'router', { eth0: iface('10.0.12.1', 30), eth1: iface('10.1.1.1', 24) }),
        r2: R('r2', 'router', { eth0: iface('10.0.12.2', 30) }),
        h1: H('h1', '10.1.1.10', 24, '10.1.1.1')
      },
      links: [
        L('r1', 'eth0', 'r2', 'eth0'),
        L('r1', 'eth1', 'h1', 'eth0')
      ]
    }),
    success: [
      { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'interface eth0'], ['r1', 'ip ospf 1 area 0'], ['r1', 'exit'],
      ['r1', 'interface eth1'], ['r1', 'ip ospf 1 area 0'], ['r1', 'exit'],
      ['r1', 'router ospf 1'], ['r1', 'passive-interface eth1'], ['r1', 'end'],
      ['r2', 'enable'], ['r2', 'configure terminal'],
      ['r2', 'interface eth0'], ['r2', 'ip ospf 1 area 0'], ['r2', 'end']
    ]
  },

  {
    id: 'ccna-ipv6-basic-addressing',
    chapter: C1,
    track: T,
    domain: D1,
    title: 'Configure basic IPv6 addressing',
    story: 'Two routers need IPv6 connectivity on a point-to-point link. Assign addresses and verify reachability.',
    objective: 'Configure IPv6 addresses on both ends and confirm they can reach each other.',
    ticket: { id: 'CCNA-054', from: 'IPv6 lab', priority: 'P3', symptom: 'No IPv6 connectivity between the two routers.' },
    diagnose: { q: 'What is required for two routers to ping each other over IPv6 on a shared link?', options: ['IPv6 addresses in the same subnet and the interfaces up', 'Only link-local addresses', 'An IPv4 address'], answer: 0, because: 'Global unicast (or unique-local) addresses in the same prefix allow direct IPv6 communication.' },
    console: 'r1',
    hints: ['ipv6 address 2001:db8:1::1/64', 'ping 2001:db8:1::2'],
    build: () => ({
      devices: {
        r1: R('r1', 'router', { eth0: {} }),
        r2: R('r2', 'router', { eth0: {} })
      },
      links: [L('r1', 'eth0', 'r2', 'eth0')]
    }),
    success: [
      { type: 'reachable6', a: 'r1', b: 'r2' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'interface eth0'], ['r1', 'ipv6 address 2001:db8:1::1/64'], ['r1', 'end'],
      ['r2', 'enable'], ['r2', 'configure terminal'],
      ['r2', 'interface eth0'], ['r2', 'ipv6 address 2001:db8:1::2/64'], ['r2', 'end'],
      ['r1', 'ping 2001:db8:1::2']
    ]
  }

  ,{
    id: 'ccna-dhcp-snooping-dai',
    chapter: C5,
    track: T,
    domain: D5,
    title: 'Protect the access layer with DHCP Snooping and DAI',
    story: 'An access switch must only allow DHCP offers from the trusted uplink and must validate ARP against the DHCP binding table. Enable DHCP Snooping and Dynamic ARP Inspection, trust the uplink, and confirm a host can still lease and reach the gateway.',
    objective: 'Enable DHCP Snooping and DAI, trust the uplink, and verify a binding is created and the host reaches the gateway.',
    ticket: { id: 'CCNA-055', from: 'Security lab', priority: 'P1', symptom: 'Access layer has no protection against rogue DHCP or ARP spoofing.' },
    diagnose: { q: 'What two features work together to stop rogue DHCP and ARP spoofing?', options: ['DHCP Snooping (builds the binding table) and Dynamic ARP Inspection', 'PortFast and BPDU Guard', 'Root Guard and Loop Guard'], answer: 0, because: 'DHCP Snooping trusts only the uplink for server replies and records IP-MAC-port bindings; DAI uses that table to validate ARP on untrusted ports.' },
    console: 'sw1',
    hints: [
      'ip dhcp snooping',
      'ip dhcp snooping vlan 10',
      'ip arp inspection vlan 10',
      'On the uplink: ip dhcp snooping trust and ip arp inspection trust',
      'On the host: dhclient eth0'
    ],
    build: () => ({
      devices: {
        sw1: SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 10 }]),
        srv: Object.assign(R('srv', 'router', { eth0: iface('10.10.10.1', 24) }), { services: { 67: 'dhcp' }, dhcp: { network: null } }),
        h1: H('h1', null, 24, null)
      },
      links: [
        L('srv', 'eth0', 'sw1', 'p1'),
        L('h1', 'eth0', 'sw1', 'p2')
      ]
    }),
    success: [
      { type: 'dhcp_snooping', dev: 'sw1', vlan: 10 },
      { type: 'dai', dev: 'sw1' },
      { type: 'dhcp_binding', dev: 'sw1', host: 'h1' },
      { type: 'reachable', a: 'h1', b: 'srv' }
    ],
    solution: [
      ['srv', 'enable'], ['srv', 'configure terminal'],
      ['srv', 'ip dhcp pool CLIENTS'],
      ['srv', 'network 10.10.10.0 255.255.255.0'],
      ['srv', 'default-router 10.10.10.1'],
      ['srv', 'end'],
      ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'vlan 10'], ['sw1', 'exit'],
      ['sw1', 'interface p1'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 10'], ['sw1', 'exit'],
      ['sw1', 'interface p2'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 10'], ['sw1', 'exit'],
      ['sw1', 'ip dhcp snooping'],
      ['sw1', 'ip dhcp snooping vlan 10'],
      ['sw1', 'ip arp inspection vlan 10'],
      ['sw1', 'interface p1'],
      ['sw1', 'ip dhcp snooping trust'],
      ['sw1', 'ip arp inspection trust'],
      ['sw1', 'end'],
      ['h1', 'dhclient eth0']
    ]
  }

  ,{
    id: 'ccna-port-security',
    chapter: C5,
    track: T,
    domain: D5,
    title: 'Limit MACs on an access port with port-security',
    story: 'An access port should allow only one MAC address. Enable port-security with a maximum of 1 and the shutdown violation mode so a second device err-disables the port.',
    objective: 'Enable port-security on the host port with maximum 1 and verify the host can still reach the gateway.',
    ticket: { id: 'CCNA-056', from: 'Campus security', priority: 'P2', symptom: 'Access ports allow unlimited MAC addresses.' },
    diagnose: { q: 'What does switchport port-security maximum 1 do?', options: ['Allows only one MAC address on the port', 'Limits the port to 1 Mbps', 'Allows only one VLAN'], answer: 0, because: 'Port-security maximum sets the number of secure MAC addresses permitted. The default violation mode is shutdown (err-disable).' },
    console: 'sw1',
    hints: [
      'switchport mode access',
      'switchport port-security',
      'switchport port-security maximum 1',
      'switchport port-security violation shutdown'
    ],
    build: () => ({
      devices: {
        sw1: SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 10 }]),
        h1: H('h1', '10.10.10.10', 24, '10.10.10.1'),
        gw: R('gw', 'router', { eth0: iface('10.10.10.1', 24) })
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'),
        L('gw', 'eth0', 'sw1', 'p2')
      ]
    }),
    success: [
      { type: 'port_security', dev: 'sw1', port: 'p1', max: 1 },
      { type: 'reachable', a: 'h1', b: 'gw' }
    ],
    solution: [
      ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'vlan 10'], ['sw1', 'exit'],
      ['sw1', 'interface p1'],
      ['sw1', 'switchport mode access'],
      ['sw1', 'switchport access vlan 10'],
      ['sw1', 'switchport port-security'],
      ['sw1', 'switchport port-security maximum 1'],
      ['sw1', 'switchport port-security violation shutdown'],
      ['sw1', 'exit'],
      ['sw1', 'interface p2'],
      ['sw1', 'switchport mode access'],
      ['sw1', 'switchport access vlan 10'],
      ['sw1', 'end']
    ]
  },

  {
    id: 'ccna-ospfv3-adjacency',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Form an OSPFv3 adjacency',
    story: 'Two IPv6 routers already have addresses, but each LAN is only known locally. Enable OSPFv3 so the sites learn each other and the hosts can reach across the link.',
    objective: 'Enable IPv6 routing and OSPFv3 on both routers, set router IDs, and verify the adjacency and end-to-end IPv6 reachability.',
    ticket: { id: 'CCNA-057', from: 'IPv6 routing lab', priority: 'P2', symptom: 'Sites have IPv6 addresses but no dynamic route between them.' },
    diagnose: { q: 'An IPv6-only router will not form an OSPFv3 adjacency until which value is set?', options: ['A 32-bit OSPFv3 router ID', 'An IPv4 default route', 'A link-local address only'], answer: 0, because: 'OSPFv3 still uses a 32-bit router ID. Without one, and without an IPv4 address to borrow, the process does not form neighbors.' },
    console: 'r1',
    hints: [
      'ipv6 unicast-routing',
      'ipv6 router ospf 1 then router-id 1.1.1.1',
      'On each IPv6 interface: ipv6 ospf 1 area 0',
      'show ipv6 ospf neighbor'
    ],
    build: () => {
      const i6 = (a) => ({ ip6: a, mask6: 64, up: true });
      return {
        devices: {
          h1: { id: 'h1', kind: 'host', ifaces: { eth0: i6('2001:db8:1::10') }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:1::1' }] },
          h2: { id: 'h2', kind: 'host', ifaces: { eth0: i6('2001:db8:2::10') }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:2::1' }] },
          r1: { id: 'r1', kind: 'router', ifaces: { eth0: i6('2001:db8:12::1'), eth1: i6('2001:db8:1::1') }, routes6: [] },
          r2: { id: 'r2', kind: 'router', ifaces: { eth0: i6('2001:db8:12::2'), eth1: i6('2001:db8:2::1') }, routes6: [] },
          sw1: SW2('sw1'), sw2: SW2('sw2')
        },
        links: [
          L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'),
          L('r1', 'eth0', 'r2', 'eth0'),
          L('h2', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
        ]
      };
    },
    success: [
      { type: 'ospf6_neighbor', dev: 'r1', peer: 'r2' },
      { type: 'reachable6', a: 'h1', b: 'h2' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'ipv6 unicast-routing'],
      ['r1', 'ipv6 router ospf 1'], ['r1', 'router-id 1.1.1.1'], ['r1', 'exit'],
      ['r1', 'interface eth0'], ['r1', 'ipv6 ospf 1 area 0'], ['r1', 'exit'],
      ['r1', 'interface eth1'], ['r1', 'ipv6 ospf 1 area 0'], ['r1', 'end'],
      ['r2', 'enable'], ['r2', 'configure terminal'],
      ['r2', 'ipv6 unicast-routing'],
      ['r2', 'ipv6 router ospf 1'], ['r2', 'router-id 2.2.2.2'], ['r2', 'exit'],
      ['r2', 'interface eth0'], ['r2', 'ipv6 ospf 1 area 0'], ['r2', 'exit'],
      ['r2', 'interface eth1'], ['r2', 'ipv6 ospf 1 area 0'], ['r2', 'end'],
      ['r1', 'show ipv6 ospf neighbor']
    ]
  },

  {
    id: 'ccna-ospf-area-range',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Summarize an OSPF area at the ABR',
    story: 'Area 1 is advertising two LAN prefixes into the backbone. Collapse them into one summary at the ABR so area 0 sees 10.1.0.0/16 and the component routes disappear, while the hosts stay reachable.',
    objective: 'On the ABR, summarize area 1 as 10.1.0.0/16. Area 0 should learn only the summary, and hq must still reach both LANs.',
    ticket: { id: 'CCNA-058', from: 'Routing lab', priority: 'P2', symptom: 'The backbone is learning every area 1 subnet instead of one summary.' },
    diagnose: { q: 'Which router, and which command, replaces several area prefixes with one inter-area route?', options: ['The ABR, with area range', 'Any internal router, with a static route', 'The ASBR, with summary-address only'], answer: 0, because: 'An ABR summarizes routes leaving an area with area <id> range. The summary is advertised into other areas and the more-specifics are suppressed.' },
    console: 'r2',
    hints: [
      'r2 is the ABR: area 1 on eth0, area 0 on eth1.',
      'router ospf 1',
      'area 1 range 10.1.0.0 255.255.0.0',
      'On r3, show ip route ospf should show 10.1.0.0/16 and not 10.1.1.0/24 or 10.1.2.0/24.'
    ],
    build: () => {
      const ospf = (area) => ({ ospf: String(area) });
      const rif = (addr, area) => Object.assign(iface(addr, 24), ospf(area));
      const proc = { processId: 1, networks: [], passiveInterfaces: [] };
      return {
        devices: {
          h1: H('h1', '10.1.1.10', 24, '10.1.1.1'),
          h2: H('h2', '10.1.2.10', 24, '10.1.2.1'),
          hq: H('hq', '10.0.0.10', 24, '10.0.0.1'),
          r1: Object.assign(R('r1', 'router', {
            eth0: rif('10.0.12.1', 1), eth1: rif('10.1.1.1', 1), eth2: rif('10.1.2.1', 1)
          }), { ospf: { ...proc } }),
          r2: Object.assign(R('r2', 'router', {
            eth0: rif('10.0.12.2', 1), eth1: rif('10.0.23.2', 0)
          }), { ospf: { ...proc } }),
          r3: Object.assign(R('r3', 'router', {
            eth0: rif('10.0.23.3', 0), eth1: rif('10.0.0.1', 0)
          }), { ospf: { ...proc } })
        },
        links: [
          L('h1', 'eth0', 'r1', 'eth1'),
          L('h2', 'eth0', 'r1', 'eth2'),
          L('r1', 'eth0', 'r2', 'eth0'),
          L('r2', 'eth1', 'r3', 'eth0'),
          L('hq', 'eth0', 'r3', 'eth1')
        ]
      };
    },
    success: [
      { type: 'route_selected', dev: 'r3', cidr: '10.1.0.0/16', proto: 'ospf', code: 'O IA' },
      { type: 'route_selected', dev: 'r3', cidr: '10.1.1.0/24', proto: 'ospf', absent: true },
      { type: 'route_selected', dev: 'r3', cidr: '10.1.2.0/24', proto: 'ospf', absent: true },
      { type: 'reachable', a: 'hq', b: 'h1' },
      { type: 'reachable', a: 'hq', b: 'h2' }
    ],
    solution: [
      ['r2', 'enable'], ['r2', 'configure terminal'],
      ['r2', 'router ospf 1'],
      ['r2', 'area 1 range 10.1.0.0 255.255.0.0'],
      ['r2', 'end'],
      ['r3', 'show ip route ospf']
    ]
  }

  ,{
    id: 'ccna-standard-acl',
    chapter: C5,
    track: T,
    domain: D5,
    title: 'Block a subnet with a standard ACL',
    story: 'The guest subnet must not reach the file server. The IT subnet must still reach it. A standard ACL is enough because the filter is based only on source address.',
    objective: 'Create a standard ACL that denies the guest subnet and permits the IT subnet, apply it inbound on the guest-facing interface, and verify the server is still reachable from IT.',
    ticket: { id: 'CCNA-059', from: 'Security lab', priority: 'P2', symptom: 'Guest devices can reach the internal file server.' },
    diagnose: { q: 'Where should a standard ACL that filters by source be placed?', options: ['Close to the destination', 'Close to the source', 'On the access switch'], answer: 0, because: 'Standard ACLs match only the source. Placing them near the destination avoids accidentally blocking legitimate traffic to other networks.' },
    console: 'r1',
    hints: [
      'access-list 10 deny 10.10.20.0 0.0.0.255',
      'access-list 10 permit 10.10.10.0 0.0.0.255',
      'interface eth2',
      'ip access-group 10 out'
    ],
    build: () => ({
      devices: {
        it: H('it', '10.10.10.10', 24, '10.10.10.1'),
        guest: H('guest', '10.10.20.10', 24, '10.10.20.1'),
        srv: SRV('srv', '10.0.50.10', 24, '10.0.50.1', { 445: 'smb' }),
        r1: R('r1', 'router', {
          eth0: iface('10.10.10.1', 24), eth1: iface('10.10.20.1', 24), eth2: iface('10.0.50.1', 24)
        }),
        sw1: SW2('sw1'), sw2: SW2('sw2'), sw3: SW2('sw3')
      },
      links: [
        L('it', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('guest', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2'),
        L('srv', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
      ]
    }),
    success: [
      { type: 'reachable', a: 'it', b: 'srv' },
      { type: 'acl_blocks', src: 'guest', dst: '10.0.50.10', proto: 'ip' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'access-list 10 deny 10.10.20.0 0.0.0.255'],
      ['r1', 'access-list 10 permit 10.10.10.0 0.0.0.255'],
      ['r1', 'interface eth2'],
      ['r1', 'ip access-group 10 out'],
      ['r1', 'end'],
      ['r1', 'show access-lists']
    ]
  },

  {
    id: 'ccna-intervlan-svi-routing',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Configure Layer 3 SVI inter-VLAN routing',
    story: 'Workstations in VLAN 10 and servers in VLAN 20 terminate on multilayer switch sw1. Access ports are correctly assigned, but the switch has no SVI gateways and Layer 3 IP routing is disabled.',
    objective: 'Enable global IP routing on sw1, configure and bring up SVI interfaces Vlan10 (10.10.0.1/24) and Vlan20 (10.20.0.1/24), and verify h1 reaches srv.',
    ticket: { id: 'CCNA-060', from: 'Campus switching team', priority: 'P1', symptom: 'Hosts in VLAN 10 cannot reach application servers in VLAN 20 on the distribution switch.' },
    diagnose: {
      q: 'What two elements are mandatory for a multilayer switch to route directly between VLAN 10 and VLAN 20?',
      options: [
        'Global `ip routing` enabled plus active (`no shutdown`) `interface vlan` SVIs in each VLAN',
        'Converting all host access ports to 802.1Q trunks',
        'Configuring `ip default-gateway` with Layer 3 routing disabled'
      ],
      answer: 0,
      because: 'A Layer 3 switch stays Layer-2 only until `ip routing` is enabled, and each SVI begins administratively down until `no shutdown` with an active VLAN port up.'
    },
    console: 'sw1',
    hints: [
      'Run `show ip interface brief` and `show running-config` on sw1 to confirm SVIs and `ip routing` are missing.',
      'Enable `ip routing` globally, then enter `interface vlan 10` and `interface vlan 20`.',
      'Assign 10.10.0.1 255.255.255.0 and 10.20.0.1 255.255.255.0 with `no shutdown` on each SVI.'
    ],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 20 }]);
      sw1.vlans = [1, 10, 20];
      return {
        devices: {
          h1: H('h1', '10.10.0.10', 24, '10.10.0.1'),
          srv: SRV('srv', '10.20.0.10', 24, '10.20.0.1', { 443: 'https' }),
          sw1
        },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [
      { type: 'subnet_correct', dev: 'sw1', iface: 'Vlan10', cidr: '10.10.0.0/24' },
      { type: 'subnet_correct', dev: 'sw1', iface: 'Vlan20', cidr: '10.20.0.0/24' },
      { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
    ],
    solution: [
      ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'ip routing'],
      ['sw1', 'interface vlan 10'], ['sw1', 'ip address 10.10.0.1 255.255.255.0'], ['sw1', 'no shutdown'], ['sw1', 'exit'],
      ['sw1', 'interface vlan 20'], ['sw1', 'ip address 10.20.0.1 255.255.255.0'], ['sw1', 'no shutdown'], ['sw1', 'end'],
      ['sw1', 'show ip route'], ['h1', 'ping srv -p tcp --dport 443']
    ]
  },

  {
    id: 'ccna-floating-static-route',
    chapter: C3,
    track: T,
    domain: D3,
    title: 'Deploy a floating static backup route',
    story: 'Branch router r1 uses a primary fiber link via r2 (10.0.12.2) to reach HQ network 172.16.50.0/24. You must add a backup LTE/WAN static route via r3 (10.0.13.2) that activates only if the primary path fails.',
    objective: 'Configure a floating static route on r1 for 172.16.50.0/24 via 10.0.13.2 with administrative distance 200 while keeping primary traffic forwarding through r2.',
    ticket: { id: 'CCNA-061', from: 'WAN engineering', priority: 'P2', symptom: 'Branch HQ connectivity has no backup route configured if the primary WAN circuit fails.' },
    diagnose: {
      q: 'Why must the backup static route use a higher administrative distance than 1?',
      options: [
        'Lower AD is preferred; AD 200 stays out of the RIB until the primary AD-1 route withdraws',
        'Higher AD causes equal-cost load sharing across primary and backup WAN links',
        'Static routes require AD 200 to traverse Layer 2 switches'
      ],
      answer: 0,
      because: 'A floating static route sets an administrative distance worse than the primary route (AD 1) so it remains dormant until the primary next hop goes down.'
    },
    console: 'r1',
    hints: [
      'Inspect `show ip route` on r1 to see the existing primary static route via 10.0.12.2.',
      'Append administrative distance `200` at the end of `ip route 172.16.50.0 255.255.255.0 10.0.13.2 200`.',
      'Verify `r1` still routes to `srv` through `r2` while the primary link is up.'
    ],
    build: () => ({
      devices: {
        h1: H('h1', '10.10.0.10', 24, '10.10.0.1'),
        srv: SRV('srv', '172.16.50.10', 24, '172.16.50.1', { 443: 'https' }),
        sw1: SW2('sw1'),
        sw2: SW2('sw2'),
        r1: R('r1', 'router', {
          eth0: iface('10.10.0.1', 24),
          eth1: iface('10.0.12.1', 30),
          eth2: iface('10.0.13.1', 30)
        }, [{ dest: ip('172.16.50.0'), mask: 24, via: ip('10.0.12.2') }]),
        r2: R('r2', 'router', {
          eth0: iface('10.0.12.2', 30),
          eth1: iface('10.0.24.1', 30)
        }, [
          { dest: ip('10.10.0.0'), mask: 24, via: ip('10.0.12.1') },
          { dest: ip('172.16.50.0'), mask: 24, via: ip('10.0.24.2') }
        ]),
        r3: R('r3', 'router', {
          eth0: iface('10.0.13.2', 30),
          eth1: iface('10.0.34.1', 30)
        }, [
          { dest: ip('10.10.0.0'), mask: 24, via: ip('10.0.13.1') },
          { dest: ip('172.16.50.0'), mask: 24, via: ip('10.0.34.2') }
        ]),
        core: R('core', 'router', {
          eth0: iface('10.0.24.2', 30),
          eth1: iface('10.0.34.2', 30),
          eth2: iface('172.16.50.1', 24)
        }, [
          { dest: ip('10.10.0.0'), mask: 24, via: ip('10.0.24.1') }
        ])
      },
      links: [
        L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'r2', 'eth0'), L('r1', 'eth2', 'r3', 'eth0'),
        L('r2', 'eth1', 'core', 'eth0'), L('r3', 'eth1', 'core', 'eth1'),
        L('srv', 'eth0', 'sw2', 'p1'), L('core', 'eth2', 'sw2', 'p2')
      ]
    }),
    success: [
      { type: 'route_selected', dev: 'r1', cidr: '172.16.50.0/24', proto: 'static', via: '10.0.12.2' },
      { type: 'static_configured', dev: 'r1', cidr: '172.16.50.0/24', via: '10.0.13.2', minAd: 200 },
      { type: 'reachable_via', a: 'h1', b: 'srv', via: 'r2', avoid: 'r3' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'ip route 172.16.50.0 255.255.255.0 10.0.13.2 200'],
      ['r1', 'end'], ['r1', 'show ip route static']
    ]
  },

  {
    id: 'ccna-ssh-management-hardening',
    chapter: C4,
    track: T,
    domain: D4,
    title: 'Harden device VTY access with SSHv2',
    story: 'A security audit flagged router r1 for still accepting unencrypted Telnet logins with a shared line password and default hostname. Replace Telnet with SSH version 2 and local user credentials.',
    objective: 'Set hostname BRANCH-R1 and ip domain-name lab.local, generate 2048-bit RSA keys, enable ip ssh version 2, create local user netops with secret Cisco123!, and configure VTY lines 0-4 for login local and transport input ssh.',
    ticket: { id: 'CCNA-062', from: 'Infrastructure compliance', priority: 'P1', symptom: 'Remote CLI management uses cleartext Telnet and lacks SSHv2.' },
    diagnose: {
      q: 'Why does `crypto key generate rsa modulus 2048` fail on a freshly reset router?',
      options: [
        'IOS requires both a non-default hostname and an `ip domain-name` before generating RSA host keys',
        'SSHv2 requires OSPF Area 0 to run on the management port',
        'Line VTY must accept `transport input telnet` first'
      ],
      answer: 0,
      because: 'IOS names the RSA keypair `<hostname>.<domain-name>`, so configuring a unique hostname and IP domain-name is a prerequisite.'
    },
    console: 'r1',
    hints: [
      'Configure `hostname BRANCH-R1` and `ip domain-name lab.local` before `crypto key generate rsa modulus 2048`.',
      'Create `username netops privilege 15 secret Cisco123!` and set `ip ssh version 2`.',
      'Under `line vty 0 4`, apply `login local` and `transport input ssh`.'
    ],
    build: () => {
      const r1 = R('r1', 'router', { eth0: iface('10.10.0.1', 24) });
      r1.hostname = 'Router';
      r1.vty = { range: [0, 4], login: 'line', password: 'cisco', transportInput: ['telnet'] };
      return {
        devices: {
          admin: H('admin', '10.10.0.50', 24, '10.10.0.1'),
          r1,
          sw1: SW2('sw1')
        },
        links: [L('admin', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2')]
      };
    },
    success: [
      { type: 'login', from: 'admin', ip: '10.10.0.1', proto: 'ssh', user: 'netops', expect: true },
      { type: 'login', from: 'admin', ip: '10.10.0.1', proto: 'telnet', user: 'netops', expect: false }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'hostname BRANCH-R1'],
      ['r1', 'ip domain-name lab.local'],
      ['r1', 'crypto key generate rsa modulus 2048'],
      ['r1', 'ip ssh version 2'],
      ['r1', 'username netops privilege 15 secret Cisco123!'],
      ['r1', 'line vty 0 4'],
      ['r1', 'login local'],
      ['r1', 'transport input ssh'],
      ['r1', 'end'],
      ['r1', 'show ip ssh']
    ]
  },

  {
    id: 'ccna-storm-control-access',
    chapter: C2,
    track: T,
    domain: D2,
    title: 'Protect access ports with broadcast storm control',
    story: 'A faulty NIC in the operations wing periodically floods the access VLAN with broadcast frames, starving uplinks and nearby workstations. Enforce Layer 2 broadcast storm thresholds on user access ports.',
    objective: 'Configure `storm-control broadcast level 20` and `storm-control action shutdown` on sw1 ports p1 and p2 while maintaining normal connectivity to srv.',
    ticket: { id: 'CCNA-063', from: 'Campus operations', priority: 'P2', symptom: 'Periodic broadcast storms saturate the floor access switch.' },
    diagnose: {
      q: 'What happens when a switchport exceeds its configured `storm-control broadcast level` with `storm-control action shutdown`?',
      options: [
        'Excess traffic triggers port shutdown (err-disabled) to isolate the broadcast storm from the VLAN',
        'The switch silently upgrades the port to an 802.1Q trunk',
        'All multicast routes are purged from the upstream router'
      ],
      answer: 0,
      because: 'Storm control monitors rising broadcast/multicast/unicast rates per interval and either filters excess frames or shuts down the offending port.'
    },
    console: 'sw1',
    hints: [
      'Enter `interface p1` and `interface p2` on `sw1`.',
      'Apply `storm-control broadcast level 20` and `storm-control action shutdown` on both access ports.',
      'Verify thresholds using `show storm-control`.'
    ],
    build: () => ({
      devices: {
        h1: H('h1', '10.30.0.10', 24),
        h2: H('h2', '10.30.0.20', 24),
        srv: SRV('srv', '10.30.0.50', 24, null, { 80: 'http' }),
        sw1: SW('sw1', [{ n: 'p1', v: 30 }, { n: 'p2', v: 30 }, { n: 'p3', v: 30 }])
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('h2', 'eth0', 'sw1', 'p2'), L('srv', 'eth0', 'sw1', 'p3')]
    }),
    success: [
      { type: 'storm_control', dev: 'sw1', port: 'p1', kind: 'broadcast', maxLevel: 20, action: 'shutdown' },
      { type: 'storm_control', dev: 'sw1', port: 'p2', kind: 'broadcast', maxLevel: 20, action: 'shutdown' },
      { type: 'reachable', a: 'h1', b: 'srv' },
      { type: 'reachable', a: 'h2', b: 'srv' }
    ],
    solution: [
      ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'interface p1'], ['sw1', 'storm-control broadcast level 20'], ['sw1', 'storm-control action shutdown'], ['sw1', 'exit'],
      ['sw1', 'interface p2'], ['sw1', 'storm-control broadcast level 20'], ['sw1', 'storm-control action shutdown'], ['sw1', 'end'],
      ['sw1', 'show storm-control'], ['h1', 'ping srv']
    ]
  },

  {
    id: 'ccna-automation-drift-remediation',
    chapter: C6,
    track: T,
    domain: D6,
    title: 'Remediate golden-intent telemetry drift',
    story: 'Your controller drift report flagged branch router r1 as out of compliance against the JSON golden baseline: legacy TEST-NET management IPs (`192.0.2.*`) replaced the production ops node (`10.2.0.10`), and the read-only SNMP community `NETOPS-RO` was wiped during a manual edit.',
    objective: 'Reconcile r1 with the golden operational intent pointing DNS (`ip name-server`), NTP (`ntp server`), and Syslog (`logging host`) to `10.2.0.10`, restore SNMP read-only community `NETOPS-RO`, and save startup configuration.',
    ticket: { id: 'CCNA-064', from: 'NetDevOps compliance pipeline', priority: 'P2', symptom: 'Branch r1 drifted from controller intent across DNS, NTP, Syslog, and SNMP.' },
    diagnose: {
      q: 'What does idempotent intent remediation require when legacy telemetry targets remain in a device running config?',
      options: [
        'Remove drifted legacy hosts/servers and converge DNS, NTP, Syslog, and SNMP settings to the single golden state before saving',
        'Disable OSPF routing so the controller reaches loopback only',
        'Leave drifted entries intact because IOS always ignores older commands'
      ],
      answer: 0,
      because: 'Intent-based automation eliminates configuration drift by pruning obsolete entries and reconciling running/startup state to match the source of truth.'
    },
    console: 'r1',
    hints: [
      'Inspect `show running-config`, `show ntp associations`, and `show logging` on r1 to spot the stale `192.0.2.*` addresses.',
      'Configure `ip name-server 10.2.0.10`, remove `192.0.2.123` / `192.0.2.51`, add `ntp server 10.2.0.10` and `logging host 10.2.0.10`.',
      'Add `snmp-server community NETOPS-RO ro`, end, and run `write memory`.'
    ],
    build: () => {
      const ops = {
        ...SRV('ops', '10.2.0.10', 24, '10.2.0.1', { 53: 'dns', 123: 'ntp', 514: 'syslog' }),
        ntp: { master: true, stratum: 3 },
        syslogCollector: true,
        dns: { 'nms.corp.local': ip('10.2.0.10') }
      };
      const r1 = R('r1', 'router', {
        eth0: Object.assign(iface('10.1.0.1', 24), { ospf: '0' }),
        eth1: Object.assign(iface('10.12.0.1', 30), { ospf: '0' })
      });
      r1.ospf = {
        processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
        networks: [{ address: ip('10.12.0.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.1.0.0'), wildcard: ip('0.0.0.255'), area: '0' }]
      };
      r1.resolver = ip('192.0.2.53');
      r1.ntp = { servers: [ip('192.0.2.123')] };
      r1.syslog = { enabled: true, hosts: [ip('192.0.2.51')], severity: 6, local: [], forwarded: 0 };
      const r2 = R('r2', 'router', {
        eth0: Object.assign(iface('10.2.0.1', 24), { ospf: '0' }),
        eth1: Object.assign(iface('10.12.0.2', 30), { ospf: '0' })
      });
      r2.ospf = {
        processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'],
        networks: [{ address: ip('10.12.0.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.2.0.0'), wildcard: ip('0.0.0.255'), area: '0' }]
      };
      return {
        devices: { h1: H('h1', '10.1.0.10', 24, '10.1.0.1'), ops, r1, r2, sw1: SW2('sw1'), sw2: SW2('sw2') },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth1'), L('ops', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')]
      };
    },
    success: [
      { type: 'resolves', dev: 'r1', name: 'nms.corp.local', ip: '10.2.0.10' },
      { type: 'ntp_sync', dev: 'r1' },
      { type: 'syslog_received', collector: 'ops', source: 'r1' },
      { type: 'snmp_poll', from: 'ops', ip: '10.1.0.1', community: 'NETOPS-RO', expect: true },
      { type: 'reachable', a: 'h1', b: 'ops' }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'ip name-server 10.2.0.10'],
      ['r1', 'no ntp server 192.0.2.123'],
      ['r1', 'ntp server 10.2.0.10'],
      ['r1', 'no logging host 192.0.2.51'],
      ['r1', 'logging host 10.2.0.10'],
      ['r1', 'snmp-server community NETOPS-RO ro'],
      ['r1', 'end'],
      ['r1', 'write memory']
    ]
  },

  {
    id: 'ccna-restconf-json-api',
    chapter: C6,
    track: T,
    domain: D6,
    title: 'Automate interface provisioning with RESTCONF JSON APIs',
    story: 'To comply with controller-led NetOps standards, branch router r1 must expose HTTPS RESTCONF/YANG APIs so controller host ctrl can configure wan interface eth1 (`10.65.12.1/30`) using HTTP PATCH and JSON without logging into the CLI for interface commands.',
    objective: 'On r1, create privilege-15 user `automation` (`secret AutoPass1!`), enable `ip http secure-server`, `ip http authentication local`, `restconf`, and `netconf-yang`, then execute a RESTCONF `PATCH` request from `ctrl` bringing `eth1` up with `10.65.12.1/30` so OSPF converges and `ctrl` reaches `srv`.',
    ticket: { id: 'CCNA-065', from: 'NetDevOps Automation', priority: 'P1', symptom: 'HTTPS RESTCONF requests to https://10.65.1.1/restconf fail; branch uplink eth1 remains unconfigured.' },
    diagnose: {
      q: 'Which HTTP method updates targeted fields inside an existing RESTCONF JSON YANG resource (such as enabling an interface and adding an IPv4 address)?',
      options: [
        'PATCH updates only the specified resource fields while leaving unrelated configuration intact',
        'GET overwrites the router startup configuration',
        'DELETE creates new OSPF router processes'
      ],
      answer: 0,
      because: 'In RESTCONF CRUD semantics, GET reads state/config, POST creates resources, PUT replaces a full resource, and PATCH merges partial JSON edits safely.'
    },
    console: 'r1',
    hints: [
      'On r1: `username automation privilege 15 secret AutoPass1!`, `ip http secure-server`, `ip http authentication local`, `restconf`, `netconf-yang`.',
      'From ctrl, inspect `curl -k -u automation:AutoPass1! https://10.65.1.1/restconf/data/ietf-interfaces:interfaces`.',
      'Send `curl -k -u automation:AutoPass1! -X PATCH -H "Content-Type: application/yang-data+json" -d \'{"ietf-interfaces:interface":{"enabled":true,"description":"BRANCH-WAN","ietf-ip:ipv4":{"address":[{"ip":"10.65.12.1","netmask":"255.255.255.252"}]}}}\' https://10.65.1.1/restconf/data/ietf-interfaces:interfaces/interface=eth1` from `ctrl`.'
    ],
    build: () => ({
      devices: {
        ctrl: H('ctrl', '10.65.1.10', 24, '10.65.1.1'),
        srv: SRV('srv', '10.65.2.10', 24, '10.65.2.1', { 443: 'https' }),
        r1: {
          ...R('r1', 'router', { eth0: Object.assign(iface('10.65.1.1', 24), { ospf: '0' }), eth1: { up: false, ospf: '0' } }),
          hostname: 'BR-R1',
          ospf: { processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.65.1.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.65.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] }
        },
        r2: {
          ...R('r2', 'router', { eth0: Object.assign(iface('10.65.2.1', 24), { ospf: '0' }), eth1: Object.assign(iface('10.65.12.2', 30), { ospf: '0' }) }),
          hostname: 'HQ-R2',
          ospf: { processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.65.2.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.65.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] }
        },
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [
        L('ctrl', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
        L('r1', 'eth1', 'r2', 'eth1'),
        L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
      ]
    }),
    success: [
      { type: 'restconf_call', dev: 'r1', method: 'PATCH', pathIncludes: 'interface=eth1', status: 204, netconfYang: true },
      { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
      { type: 'reachable', a: 'ctrl', b: 'srv', proto: 'tcp', dport: 443 }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'username automation privilege 15 secret AutoPass1!'],
      ['r1', 'ip http secure-server'],
      ['r1', 'ip http authentication local'],
      ['r1', 'restconf'],
      ['r1', 'netconf-yang'],
      ['r1', 'end'],
      ['ctrl', 'curl -k -u automation:AutoPass1! -X PATCH -H "Content-Type: application/yang-data+json" -d \'{"ietf-interfaces:interface":{"enabled":true,"description":"BRANCH-WAN","ietf-ip:ipv4":{"address":[{"ip":"10.65.12.1","netmask":"255.255.255.252"}]}}}\' https://10.65.1.1/restconf/data/ietf-interfaces:interfaces/interface=eth1'],
      ['ctrl', 'ping srv -p tcp --dport 443']
    ]
  },

  {
    id: 'ccna-speed-duplex-link-recovery',
    chapter: C1,
    track: T,
    domain: D1,
    title: 'Restore physical uplink state and Ethernet port speed',
    story: 'Users on access switch sw1 report severe congestion toward server srv on sw2. The direct 1 Gbps trunk between sw1 (`p3`) and sw2 (`p1`) was administratively shut down during cabling work and sw2 `p1` was left forced to `speed 10` (path cost 100), forcing traffic over a slow 100 Mbps backup loop via sw3.',
    objective: 'Re-enable sw1 `p3` (`no shutdown`, `speed 1000`) and restore `speed 1000` on sw2 `p1` so the direct Gigabit link wins forwarding (Root Port `sw2/p1` with redundant backup port `sw3/p2` blocking) while preserving `h1` -> `srv` reachability.',
    ticket: { id: 'CCNA-066', from: 'Campus cabling desk', priority: 'P2', symptom: 'Direct fiber link sw1/p3 <-> sw2/p1 is down/throttled to 10 Mbps; traffic detours through backup hop sw3.' },
    diagnose: {
      q: 'How does changing a switch uplink speed from 10 Mbps to 1000 Mbps impact Layer 2 forwarding?',
      options: [
        'Gigabit speed reduces IEEE STP port path cost from 100 to 4, restoring direct forwarding across the high-speed trunk',
        'Speed 1000 converts an 802.1Q trunk into a routed Layer 3 host port automatically',
        'Port speed settings only affect Telnet management sessions'
      ],
      answer: 0,
      because: 'Physical port speed determines Ethernet throughput and IEEE 802.1D/w spanning-tree cost (10M=100, 100M=19, 1G=4), directly steering which redundant uplink carries frames.'
    },
    console: 'sw1',
    hints: [
      'Inspect `show interfaces status` / `show running-config` and `show spanning-tree vlan 10` on sw1 and sw2.',
      'On `sw1 interface p3`: run `no shutdown` and `speed 1000`.',
      'On `sw2 interface p1`: run `speed 1000`, then verify `show spanning-tree vlan 10` on `sw2` (`p1` root forwarding) and `sw3` (`p2` alternate blocking).'
    ],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2' }, { n: 'p3' }]);
      sw1.stp = { priority: 4096 };
      sw1.ifaces.p2 = { up: true, mode: 'trunk', allowedVlans: [1, 10], speed: 100 };
      sw1.ifaces.p3 = { up: false, mode: 'trunk', allowedVlans: [1, 10], speed: 10 };
      const sw2 = SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3', v: 10 }]);
      sw2.ifaces.p1 = { up: true, mode: 'trunk', allowedVlans: [1, 10], speed: 10 };
      sw2.ifaces.p2 = { up: true, mode: 'trunk', allowedVlans: [1, 10], speed: 100 };
      const sw3 = SW('sw3', [{ n: 'p1' }, { n: 'p2' }]);
      sw3.ifaces.p1 = { up: true, mode: 'trunk', allowedVlans: [1, 10], speed: 100 };
      sw3.ifaces.p2 = { up: true, mode: 'trunk', allowedVlans: [1, 10], speed: 100 };
      return {
        devices: {
          h1: H('h1', '10.66.10.10', 24),
          srv: SRV('srv', '10.66.10.50', 24, null, { 80: 'http' }),
          sw1, sw2, sw3
        },
        links: [
          L('h1', 'eth0', 'sw1', 'p1'),
          L('sw1', 'p3', 'sw2', 'p1'),
          L('sw1', 'p2', 'sw3', 'p1'),
          L('sw3', 'p2', 'sw2', 'p2'),
          L('srv', 'eth0', 'sw2', 'p3')
        ]
      };
    },
    success: [
      { type: 'stp_root', dev: 'sw1', vlan: 10, root: 'sw1' },
      { type: 'stp_root_port', dev: 'sw2', vlan: 10, port: 'p1' },
      { type: 'stp_blocked', dev: 'sw3', vlan: 10, port: 'p2' },
      { type: 'reachable', a: 'h1', b: 'srv' }
    ],
    solution: [
      ['sw1', 'enable'], ['sw1', 'configure terminal'],
      ['sw1', 'interface p3'], ['sw1', 'no shutdown'], ['sw1', 'speed 1000'], ['sw1', 'end'],
      ['sw2', 'enable'], ['sw2', 'configure terminal'],
      ['sw2', 'interface p1'], ['sw2', 'speed 1000'], ['sw2', 'end'],
      ['sw2', 'show spanning-tree vlan 10'],
      ['h1', 'ping srv']
    ]
  },

  {
    id: 'ccna-tcp-udp-vlsm-connectivity',
    chapter: C1,
    track: T,
    domain: D1,
    title: 'Fix VLSM /27 boundaries and validate UDP/TCP reachability',
    story: 'Client subnet `172.20.40.32/27` cannot resolve `api.corp.local` (UDP/53) or connect to HTTPS (TCP/443) on server `srv` (`172.20.40.150/27`). Workstation `h1` was mistakenly assigned `.70/27` (outside the `.32/27` block), and router `r1` `eth1` carries a `/28` mask (`255.255.255.240`) that stops short of `.150`.',
    objective: 'Readdress `h1 eth0` to `172.20.40.40/27`, update `r1 eth1` to `172.20.40.129 255.255.255.224` (/27), and verify both UDP/53 DNS resolution of `api.corp.local` and TCP/443 HTTPS delivery from `h1` to `srv`.',
    ticket: { id: 'CCNA-067', from: 'NOC Tier 1', priority: 'P1', symptom: 'Workstation h1 fails DNS (UDP/53) and HTTPS (TCP/443) lookups against server 172.20.40.150.' },
    diagnose: {
      q: 'What valid host range belongs to a `172.20.40.32/27` IPv4 VLSM subnet?',
      options: [
        '172.20.40.33 through 172.20.40.62 (network .32, broadcast .63, block size 32)',
        '172.20.40.64 through 172.20.40.94',
        '172.20.40.1 through 172.20.40.254'
      ],
      answer: 0,
      because: 'A /27 prefix (255.255.255.224) uses a fourth-octet block size of 32 (.0, .32, .64, .96, .128...), making .70 part of a different subnet (.64/27).'
    },
    console: 'h1',
    hints: [
      'On h1: run `ip addr del 172.20.40.70/27 dev eth0` then `ip addr add 172.20.40.40/27 dev eth0`.',
      'On r1 interface `eth1`: change the mask from `/28` (`255.255.255.240`, covering only `.128–.143`) to `/27` (`ip address 172.20.40.129 255.255.255.224`).',
      'Verify `h1`: `nslookup api.corp.local` (UDP/53) and `ping srv -p tcp --dport 443` (TCP/443).'
    ],
    build: () => {
      const h1 = { ...H('h1', '172.20.40.70', 27, '172.20.40.33'), resolver: ip('172.20.40.150') };
      const srv = { ...SRV('srv', '172.20.40.150', 27, '172.20.40.129', { 53: 'dns', 443: 'https' }), dns: { 'api.corp.local': ip('172.20.40.150') } };
      const r1 = R('r1', 'router', { eth0: iface('172.20.40.33', 27), eth1: iface('172.20.40.129', 28) });
      return {
        devices: { h1, srv, r1, sw1: SW2('sw1'), sw2: SW2('sw2') },
        links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('srv', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
      };
    },
    success: [
      { type: 'subnet_correct', dev: 'h1', iface: 'eth0', cidr: '172.20.40.32/27' },
      { type: 'subnet_correct', dev: 'r1', iface: 'eth1', cidr: '172.20.40.128/27' },
      { type: 'resolves', dev: 'h1', name: 'api.corp.local', ip: '172.20.40.150' },
      { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
    ],
    solution: [
      ['h1', 'ip addr del 172.20.40.70/27 dev eth0'],
      ['h1', 'ip addr add 172.20.40.40/27 dev eth0'],
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'interface eth1'], ['r1', 'ip address 172.20.40.129 255.255.255.224'], ['r1', 'end'],
      ['h1', 'ping srv -p tcp --dport 443']
    ]
  },

  {
    id: 'ccna-aaa-tacacs-local-fallback',
    chapter: C5,
    track: T,
    domain: D5,
    title: 'Enforce AAA authentication method lists and VTY ACL hardening',
    story: 'Router `r1` already holds SSH RSA keys (`SEC-R1.sec.local`), but lacks centralized AAA authentication structure: any host segment can attempt Telnet, and no AAA named login method list or privilege-15 admin account is enforced on `line vty 0 4`.',
    objective: 'On `r1`, enable `aaa new-model`, define `aaa authentication login VTY-LOCAL local`, create `username secadmin privilege 15 secret AuthCCNA!`, permit only management subnet `10.68.0.0/24` in `access-list 10`, and bind `login authentication VTY-LOCAL`, `transport input ssh`, `access-class 10 in`, and `exec-timeout 5 0` on `line vty 0 4`.',
    ticket: { id: 'CCNA-068', from: 'Security Compliance', priority: 'P1', symptom: 'VTY access lacks AAA authentication method enforcement, ACL filtering, and SSH-only transport restriction.' },
    diagnose: {
      q: 'What advantage does `aaa new-model` with a named `aaa authentication login` method list provide over bare `login local`?',
      options: [
        'It standardizes ordered authentication methods (for example remote TACACS+/RADIUS or local fallback database) and decouples policy definition from individual line configurations',
        'It disables SSHv2 host key verification automatically',
        'It grants all users privilege level 15 without credentials'
      ],
      answer: 0,
      because: 'IOS AAA method lists cleanly enforce authentication sources (and fallback order when central AAA servers are reachable or configured) consistently across VTY and console lines.'
    },
    console: 'r1',
    hints: [
      'Enable `aaa new-model`, configure `aaa authentication login VTY-LOCAL local`, and add `username secadmin privilege 15 secret AuthCCNA!`.',
      'Create `access-list 10 permit 10.68.0.0 0.0.0.255`.',
      'Under `line vty 0 4`: configure `login authentication VTY-LOCAL`, `transport input ssh`, `access-class 10 in`, and `exec-timeout 5 0`.'
    ],
    build: () => ({
      devices: {
        admin: H('admin', '10.68.0.10', 24, '10.68.0.1'),
        guest: H('guest', '10.68.1.10', 24, '10.68.1.1'),
        r1: {
          ...R('r1', 'router', { eth0: iface('10.68.0.1', 24), eth1: iface('10.68.1.1', 24) }),
          hostname: 'SEC-R1',
          domainName: 'sec.local',
          ssh: { keyBits: 2048, version: 2 },
          vty: { range: [0, 4], login: 'line', password: 'cisco', transport: ['all'] }
        },
        sw1: SW2('sw1'),
        sw2: SW2('sw2')
      },
      links: [L('admin', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('guest', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
    }),
    success: [
      { type: 'login', from: 'admin', ip: '10.68.0.1', proto: 'ssh', user: 'secadmin', expect: true },
      { type: 'login', from: 'admin', ip: '10.68.0.1', proto: 'telnet', user: 'secadmin', expect: false },
      { type: 'login', from: 'guest', ip: '10.68.1.1', proto: 'ssh', user: 'secadmin', expect: false }
    ],
    solution: [
      ['r1', 'enable'], ['r1', 'configure terminal'],
      ['r1', 'aaa new-model'],
      ['r1', 'aaa authentication login VTY-LOCAL local'],
      ['r1', 'username secadmin privilege 15 secret AuthCCNA!'],
      ['r1', 'access-list 10 permit 10.68.0.0 0.0.0.255'],
      ['r1', 'line vty 0 4'],
      ['r1', 'login authentication VTY-LOCAL'],
      ['r1', 'transport input ssh'],
      ['r1', 'access-class 10 in'],
      ['r1', 'exec-timeout 5 0'],
      ['r1', 'end'],
      ['r1', 'show line vty 0 4']
    ]
  }

];

    return { ccnaChapters };
  }

  global.createCCNACurriculum = createCCNACurriculum;

  if (typeof module !== 'undefined' && module.exports) {
    const M = require('./net-model');
    const built = createCCNACurriculum(M);
    module.exports = { createCCNACurriculum, ...built };
  }
})(typeof window !== 'undefined' ? window : globalThis);
