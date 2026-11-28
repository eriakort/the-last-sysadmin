// CCNA 200-301 Practice Track — initial missions
// Structured like net-chapters.js for reuse of the existing mission engine.
// Focused on high-weight domains: Network Fundamentals, Network Access, IP Connectivity.

const M = require('./net-model');
const { ip } = M;

const H = (id, a, p, gw) => ({ id, kind: 'host', ifaces: { eth0: a ? { ip: ip(a), mask: p, up: true } : { up: true } }, routes: gw ? [{ dest: 0, mask: 0, via: ip(gw) }] : [] });
const SRV = (id, a, p, gw, services) => ({ ...H(id, a, p, gw), services });
const SW = (id, ports) => ({ id, kind: 'switch', ifaces: Object.fromEntries(ports.map(x => [x.n, { up: true, ...(x.v != null ? { vlan: x.v } : {}) }])) });
const R = (id, kind, ifaces, routes, acls) => ({ id, kind, ifaces, routes: routes || [], acls: acls || [] });
const iface = (a, p) => ({ ip: ip(a), mask: p, up: true });
const L = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });

const ccnaChapters = [

  { id: 'ccna-subnet-basics',
    chapter: 'CCNA · Network Fundamentals',
    track: 'ccna',
    domain: '1.0 Network Fundamentals',
    title: 'Basic IPv4 subnetting',
    story: 'You are given a host that needs to be placed in the correct subnet so it can reach a server on the same Layer-2 segment.',
    objective: 'Configure h1 with an address in 192.168.10.0/24 so it can reach the server at 192.168.10.10.',
    ticket: { id: 'CCNA-001', from: 'Lab', priority: 'P3', symptom: 'Host cannot reach local server — address missing or wrong subnet.' },
    diagnose: { q: 'What is the minimum you must configure on h1 for local connectivity?', options: ['An IP address and mask in the same subnet as the server', 'A default gateway', 'A static route on the switch'], answer: 0, because: 'On the same subnet, only matching IP/mask is required; the switch floods/forwards frames.' },
    console: 'h1',
    hints: ['Use `ip addr add 192.168.10.20/24 dev eth0`', 'Then verify with `ping 192.168.10.10`'],
    build: () => ({
      devices: { h1: H('h1'), srv: SRV('srv', '192.168.10.10', 24, null, { 80: 'http' }), sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]) },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw1', 'p2')]
    }),
    success: [{ type: 'subnet_correct', dev: 'h1', iface: 'eth0', cidr: '192.168.10.0/24' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [['h1', 'ip addr add 192.168.10.20/24 dev eth0']]
  },

  { id: 'ccna-vlan-access',
    chapter: 'CCNA · Network Access',
    track: 'ccna',
    domain: '2.0 Network Access',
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
    chapter: 'CCNA · IP Connectivity',
    track: 'ccna',
    domain: '3.0 IP Connectivity',
    title: 'Static route to remote subnet',
    story: 'A remote network is reachable only via a next-hop router. The local router is missing the route.',
    objective: 'Add a static route on r1 for 10.0.50.0/24 via the point-to-point neighbor so the host can reach the remote server.',
    ticket: { id: 'CCNA-003', from: 'Lab', priority: 'P1', symptom: 'Remote subnet unreachable — no route on the gateway.' },
    diagnose: { q: 'What does a router need to forward traffic to a non-connected network?', options: ['A route (static or dynamic) with a valid next hop', 'Only an interface IP', 'A default gateway on the remote host'], answer: 0, because: 'Forwarding decision uses the routing table.' },
    console: 'r1',
    hints: ['Next hop on the P2P link is 10.1.1.2', 'Command form: `ip route add 10.0.50.0/24 via 10.1.1.2`'],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.10.10', 24, '10.0.10.1'),
        srv: SRV('srv', '10.0.50.10', 24, '10.0.50.1', { 80: 'http' }),
        r1: R('r1', 'router', { eth0: iface('10.0.10.1', 24), eth1: iface('10.1.1.1', 30) }),
        r2: R('r2', 'router', { eth0: iface('10.1.1.2', 30), eth1: iface('10.0.50.1', 24) }, [{ dest: ip('10.0.10.0'), mask: 24, via: ip('10.1.1.1') }]),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]),
        sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }])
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
    chapter: 'CCNA · Network Access',
    track: 'ccna',
    domain: '2.0 Network Access',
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
      ['sw1', 'interface p2'], ['sw1', 'switchport mode trunk'], ['sw1', 'switchport trunk allowed vlan 10,20'], ['sw1', 'exit'],
      ['sw2', 'interface p1'], ['sw2', 'switchport mode trunk'], ['sw2', 'switchport trunk allowed vlan 10,20'], ['sw2', 'exit']
    ]
  },

  { id: 'ccna-stp-root-election',
    chapter: 'CCNA · Network Access',
    track: 'ccna',
    domain: '2.0 Network Access',
    title: 'Elect the intended STP root bridge',
    story: 'Three campus switches form a redundant triangle. The access layer has become the root bridge after an unintended priority change. Restore the distribution switch as the root and verify the redundant path is safely blocked.',
    objective: 'Make sw3 the root bridge for VLAN 10, confirm sw2/p1 is blocking, and verify h1 can still reach srv.',
    ticket: { id: 'CCNA-005', from: 'Campus switching lab', priority: 'P1', symptom: 'The wrong switch is root for VLAN 10 and a redundant path is not in the expected state.' },
    diagnose: { q: 'Which STP setting determines the preferred root bridge when switches exchange bridge information?', options: ['The lowest bridge priority, with bridge ID breaking ties', 'The highest interface speed', 'The switch with the most access ports'], answer: 0, because: 'STP elects the lowest bridge ID. Lowering the intended root bridge priority makes its role deterministic.' },
    console: 'sw3',
    hints: ['Run show spanning-tree vlan 10 on the switches and identify the current root.', 'A lower bridge priority wins the election.', 'Set sw3 to priority 4096 with spanning-tree vlan 10 priority 4096, then verify the root and blocked port.'],
    build: () => {
      const sw1 = SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2' }, { n: 'p3' }]);
      const sw2 = SW('sw2', [{ n: 'p1' }, { n: 'p2' }]);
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
      ['sw3', 'spanning-tree vlan 10 priority 4096'], ['h1', 'ping srv'],
      ['sw1', 'show spanning-tree vlan 10'], ['sw1', 'show mac address-table dynamic']
    ]
  },

  { id: 'ccna-etherchannel-lacp',
    chapter: 'CCNA · Network Access',
    track: 'ccna',
    domain: '2.0 Network Access',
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
      ['sw1', 'interface p3'], ['sw1', 'channel-group 1 mode active'], ['sw1', 'interface p4'], ['sw1', 'channel-group 1 mode active'],
      ['sw2', 'interface p3'], ['sw2', 'channel-group 1 mode active'], ['sw2', 'interface p4'], ['sw2', 'channel-group 1 mode active']
    ]
  }


  ,{
    id: 'ccna-ospf-single-area',
    chapter: 'CCNA · IP Connectivity',
    track: 'ccna',
    domain: '3.0 IP Connectivity',
    title: 'Establish a single-area OSPF neighbor',
    story: 'A new branch router is cabled and addressed. HQ can reach its directly connected neighbor, but the branch LAN is missing from the routing table because OSPF has not been enabled on the required interfaces.',
    objective: 'Enable OSPF area 0 on the transit and LAN-facing interfaces, form the r1-r2 adjacency, learn 10.0.50.0/24 on r1, and restore HQ-to-branch reachability.',
    ticket: { id: 'CCNA-007', from: 'Routing lab', priority: 'P1', symptom: 'The branch link is up, but HQ has no route to the branch LAN and users cannot reach its application server.' },
    diagnose: { q: 'The routers can ping each other on 10.0.12.0/24, but r1 has no route to 10.0.50.0/24. What must be configured?', options: ['Enable OSPF in area 0 on the transit link and advertise the branch LAN', 'Add the branch LAN as a VLAN on the access switch', 'Change the transit link to a trunk'], answer: 0, because: 'IP reachability to the neighbor is already present. OSPF must run on both ends of the transit link, and r2 must include its branch-facing interface in area 0 so the LAN is advertised.' },
    console: 'r1',
    hints: ['Check ospf neighbor on r1 before making changes.', 'Enable area 0 on r1 eth1 and r2 eth0 to form the adjacency.', 'Enable area 0 on r2 eth1 to advertise 10.0.50.0/24, then verify show ip route and ping the server.'],
    build: () => ({
      devices: {
        hq: H('hq', '10.0.1.10', 24, '10.0.1.1'),
        app: SRV('app', '10.0.50.10', 24, '10.0.50.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('10.0.12.1', 24) }),
        r2: R('r2', 'router', { eth0: iface('10.0.12.2', 24), eth1: iface('10.0.50.1', 24) }),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]),
        sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }])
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
      ['r1', 'ospf eth1 area 0'],
      ['r2', 'ospf eth0 area 0'],
      ['r2', 'ospf eth1 area 0'],
      ['r1', 'ospf eth0 area 0']
    ]
  }


  ,{
    id: 'ccna-hsrp-failover',
    chapter: 'CCNA · IP Connectivity',
    track: 'ccna',
    domain: '3.0 IP Connectivity',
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
        sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }])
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
    chapter: 'CCNA · Network Fundamentals',
    track: 'ccna',
    domain: '1.0 Network Fundamentals',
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
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }])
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
    chapter: 'CCNA · Security Fundamentals',
    track: 'ccna',
    domain: '5.0 Security Fundamentals',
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
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]),
        sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }]),
        sw3: SW('sw3', [{ n: 'p1' }, { n: 'p2' }])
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
    chapter: 'CCNA · IP Connectivity', track: 'ccna', domain: '3.0 IP Connectivity',
    title: 'Relay DHCP across subnets',
    story: 'Branch DHCP clients have no leases.',
    objective: 'Configure the server pool and relay; renew the h1 lease.',
    ticket: { id: 'CCNA-011', from: 'CCNA lab', priority: 'P2', symptom: 'h1 cannot obtain a DHCP lease.' },
    diagnose: { q: 'Why relay DHCP?', options: ['Routers do not forward DHCP broadcasts', 'DHCP uses TCP', 'Switches block DHCP'], answer: 0, because: 'The helper forwards requests to the server.' },
    console: 'r1',

    build: () => ({
      devices: {
        h1: H('h1'),
        srv: Object.assign(SRV('srv', '10.10.20.10', 24, '10.10.20.1', { 67: 'dhcp' }), { dhcp: { name: '', network: null, defaultRouter: null, dnsServer: null, excluded: [], lease: 7 } }),
        r1: R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.10.20.1', 24) }),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]), sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }])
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
    chapter: 'CCNA · IP Connectivity',
    track: 'ccna',
    domain: '3.0 IP Connectivity',
    title: 'Restore an eBGP peering and branch route',
    story: 'A new provider handoff is physically connected, but the edge routers have no BGP peering. The branch prefix is not being exchanged, leaving the two sites isolated.',
    objective: 'Configure matching eBGP neighbors between AS 65010 and AS 65020, advertise each connected LAN, and restore reachability between hq and the branch application.',
    ticket: { id: 'CCNA-012', from: 'Enterprise routing lab', priority: 'P1', symptom: 'The WAN handoff is up, but neither edge router learns the remote site prefix.' },
    diagnose: { q: 'The WAN interfaces can ping each other, but no remote LAN route is present. Which BGP settings must match?', options: ['Each neighbor address and the peer\'s remote AS number', 'The LAN VLAN number on both routers', 'The router hostnames and interface descriptions'], answer: 0, because: 'An eBGP session requires reciprocal neighbor statements, reachable peer addresses, and each side configured with the other router\'s AS number.' },
    console: 'r1',
    hints: ['Inspect show ip bgp summary on both routers.', 'Use bgp asn, bgp neighbor <peer-ip> remote-as <peer-as>, and bgp network <connected-prefix>.', 'Verify the session is Established and the remote LAN appears in show ip route.'],
    build: () => ({
      devices: {
        hq: H('hq', '10.10.10.10', 24, '10.10.10.1'),
        app: SRV('app', '10.20.20.10', 24, '10.20.20.1', { 443: 'https' }),
        r1: R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.255.0.1', 30) }),
        r2: R('r2', 'router', { eth0: iface('10.255.0.2', 30), eth1: iface('10.20.20.1', 24) }),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]),
        sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }])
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
      ['r1', 'bgp asn 65010'], ['r1', 'bgp neighbor 10.255.0.2 remote-as 65020'], ['r1', 'bgp network 10.10.10.0/24'],
      ['r2', 'bgp asn 65020'], ['r2', 'bgp neighbor 10.255.0.1 remote-as 65010'], ['r2', 'bgp network 10.20.20.0/24'],
      ['r1', 'show ip bgp summary'], ['r1', 'show ip route']
    ]
  }

  ,{
    id: 'ccna-static-pat-publishing',
    chapter: 'CCNA · Security Fundamentals',
    track: 'ccna',
    domain: '5.0 Security Fundamentals',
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
    chapter: 'CCNA · Network Fundamentals',
    track: 'ccna',
    domain: '1.0 Network Fundamentals',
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
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }])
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
    chapter: 'CCNA · Security Fundamentals',
    track: 'ccna',
    domain: '5.0 Security Fundamentals',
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
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }])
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
  { id: 'ccna-vrrp-failover', chapter: 'CCNA · IP Connectivity', track: 'ccna', domain: '3.0 IP Connectivity',
    title: 'One gateway, two routers (VRRP)',
    story: 'The office LAN 10.30.0.0/24 is served by two routers, r1 and r2, both reachable to the core and the server farm. Hosts use a single default gateway 10.30.0.1, but today that address lives on r1 alone — if r1 or its uplink fails, the office is stranded even though r2 is healthy. Standardize on VRRP (the branch is multi-vendor, so HSRP is off the table).',
    objective: 'Configure VRRP group 1 for virtual IP 10.30.0.1 on both routers. Make r1 preferred (priority 110) and r2 the backup (priority 100), with r1 tracking eth1. Simulate an uplink failure and verify r2 becomes master while h1 retains reachability.',
    ticket: { id: 'CCNA-016', from: 'NOC · Branch connectivity', priority: 'P2', symptom: 'Whenever r1 reboots or loses its uplink, the whole office drops off — workstations keep sending to the same gateway and the backup router never takes over. We need automatic first-hop failover without touching every workstation, and it has to be vendor-neutral.' },
    diagnose: { q: 'Both routers sit on the user LAN, but hosts only have one default gateway. What presents a single gateway address that survives a router or uplink failure?', options: ['A VRRP group sharing one virtual IP on both routers, with r1 tracking its uplink so its priority drops on failure', 'Give each workstation two default gateways and rely on host timeouts', 'Configure the same real interface IP on both routers'], answer: 0, because: 'A first-hop redundancy protocol presents one virtual gateway; the higher-priority router is master, and tracking the uplink makes it yield to the backup when its upstream path fails — with no change to host configuration.' },
    console: 'r1',
    hints: ['Enter interface config on each router: `enable`, `configure terminal`, `interface eth0`.', 'On both: `vrrp 1 ip 10.30.0.1`. On r1: `vrrp 1 priority 110`, `vrrp 1 preempt`, `vrrp 1 track eth1 decrement 20`. On r2: `vrrp 1 priority 100`.', 'Verify r1 is initially Master and r2 Backup with `show vrrp`. Then shut r1 eth1, confirm r2 becomes Master, and test h1-to-srv reachability.'],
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
  { id: 'ccna-vpn-pki-trust', chapter: 'CCNA · Security Fundamentals', track: 'ccna', domain: '5.0 Security Fundamentals',
    title: 'The VPN that won’t authenticate',
    story: 'The HQ–branch VPN was migrated from a pre-shared key to certificate authentication. Both routers present valid certificates issued by CorpRoot-CA, and both tunnels are configured, but the tunnel stays DOWN. On r1, `ip tunnel` shows the tunnel is pki but not established.',
    objective: 'Diagnose why certificate authentication is failing and establish the missing trust anchor on r1 so the VPN comes up and h1 can reach srv.',
    ticket: { id: 'CCNA-017', from: 'Security engineering', priority: 'P2', symptom: 'We moved the site-to-site VPN to certificate auth. The branch brought up their side and trusts our root CA. Our side still shows the tunnel DOWN even though both certs are valid. Nothing reaches the branch LAN.' },
    diagnose: { q: 'Both endpoints have tunnels and valid certificates from CorpRoot-CA, yet the tunnel will not authenticate. The branch already trusts CorpRoot-CA. What is wrong on r1?', options: ['r1 does not trust the CA (CorpRoot-CA) that issued the branch certificate', 'the pre-shared keys do not match', 'the branch server is powered off'], answer: 0, because: 'Mutual certificate authentication requires each end to trust the CA that signed the other’s certificate. The branch trusts CorpRoot-CA, but r1 has no trust anchor for it, so it rejects the branch certificate.' },
    console: 'r1',
    hints: ['Mutual PKI auth needs BOTH ends to trust the other’s issuer — not just one.', 'The branch certificate is issued by CorpRoot-CA. Check what r1 trusts.', 'Add the trust anchor on r1: `ip tunnel trust CorpRoot-CA`, then re-check with `ip tunnel`.'],
    build: () => ({
      devices: {
        h1: H('h1', '10.0.1.10', 24, '10.0.1.1'), srv: SRV('srv', '10.0.2.10', 24, '10.0.2.1', { 445: 'smb' }),
        r1: { ...R('r1', 'router', { eth0: iface('10.0.1.1', 24), eth1: iface('203.0.113.1', 30), tun0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), remote: { net: ip('10.0.2.0'), prefix: 24 } } }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]), cert: { issuer: 'CorpRoot-CA', valid: true }, trustedCAs: [] },
        r2: { ...R('r2', 'router', { eth0: iface('10.0.2.1', 24), eth1: iface('198.51.100.1', 30), tun0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), remote: { net: ip('10.0.1.0'), prefix: 24 } } }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]), cert: { issuer: 'CorpRoot-CA', valid: true }, trustedCAs: ['CorpRoot-CA'] },
        isp: R('isp', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
        sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }]), sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }])
      },
      links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1')]
    }),
    success: [{ type: 'cert_valid', dev: 'r2', peer: 'r1' }, { type: 'vpn_up', dev: 'r1', iface: 'tun0' }, { type: 'reachable', a: 'h1', b: 'srv' }],
    solution: [['r1', 'ip tunnel trust CorpRoot-CA']]
  },
  { id: 'ccna-bgp-prefix-filtering', chapter: 'CCNA · IP Connectivity', track: 'ccna', domain: '3.0 IP Connectivity',
    title: 'Stop leaking the office network to the ISP',
    story: 'A customer edge router peers with an upstream provider. During a route-policy change, the ISP began learning the office RFC1918 prefix alongside the customer public DMZ. The provider route to the internet is present, but the NOC has raised a route-leak incident and wants the customer advertisement set tightened without breaking the DMZ or outbound reachability.',
    objective: 'Apply outbound prefix filtering on the customer edge so only the public DMZ prefix is advertised, apply inbound filtering on the provider-facing peer, verify the leaked private prefix is withdrawn, and confirm users can still reach the external service.',
    ticket: { id: 'CCNA-018', from: 'NOC · ISP peering', priority: 'P1', symptom: 'Our provider says they are receiving 10.10.10.0/24 from our edge router. That is an internal office subnet and must never leave our AS. The public DMZ and internet access must remain online while we correct the advertisements.' },
    diagnose: { q: 'The BGP session is Established and the ISP has learned both 10.10.10.0/24 and 198.51.100.0/24. What is the safest correction?', options: ['Apply an outbound prefix-list to the customer neighbor that permits the public DMZ prefix and denies the private office prefix', 'Shut down the BGP session and remove every network statement', 'Change the office subnet to a public address'], answer: 0, because: 'The peering session is healthy; the fault is route policy. Filter advertisements per neighbor so the required public prefix remains available while the private prefix is withdrawn. A broad session shutdown would cause an avoidable outage.' },
    console: 'edge',
    hints: ['Run show ip bgp summary on edge and isp, then show ip bgp on the ISP. Separate a healthy session from an incorrect advertised prefix.', 'Build CUSTOMER-OUT on edge. Permit 198.51.100.0/24; explicitly deny 10.10.10.0/24. Attach it outbound to neighbor 203.0.113.1.', 'Build PROVIDER-IN on isp to permit the customer DMZ prefix 198.51.100.0/24 and attach it inbound to 203.0.113.2. Verify the ISP no longer learns 10.10.10.0/24, still learns the DMZ, and hq can ping remote.'],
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
      ['edge','enable'],
      ['edge','bgp prefix-list CUSTOMER-OUT permit 198.51.100.0/24'],
      ['edge','bgp prefix-list CUSTOMER-OUT deny 10.10.10.0/24'],
      ['edge','bgp neighbor 203.0.113.1 prefix-list CUSTOMER-OUT out'],
      ['isp','enable'],
      ['isp','bgp prefix-list PROVIDER-IN permit 198.51.100.0/24'],
      ['isp','bgp neighbor 203.0.113.2 prefix-list PROVIDER-IN in'],
      ['edge','show ip bgp summary'],['edge','show ip bgp advertised-routes 203.0.113.1'],
      ['isp','show ip bgp'],['isp','show ip route'],['hq','ping remote'],
      ['edge','enable'],['edge','write memory'],['isp','enable'],['isp','write memory']
    ]
  },
  { id: 'ccna-port-security-recovery', chapter: 'CCNA · Network Access', track: 'ccna', domain: '2.0 Network Access',
    title: 'The switch shut the port',
    story: 'A contractor connected an unmanaged device to the Finance access port. The switch detected an unauthorised source MAC and placed p1 into err-disabled state. The contractor device has been removed and the approved Finance workstation is back on the port, but users still cannot reach the file server.',
    objective: 'Verify the port-security violation, recover the approved access port without removing its security policy, and confirm the workstation can reach the file server.',
    ticket: { id: 'CCNA-019', from: 'Service desk · Finance floor', priority: 'P2', symptom: 'The Finance workstation was disconnected after a contractor plugged in an unmanaged device. The device is gone, but the switch port still shows down and the shared drive is unavailable.' },
    diagnose: { q: 'The interface is err-disabled and show port-security interface p1 reports one violation. The approved workstation is now connected. What is the safest next action?', options: ['Confirm the unauthorised device is removed, inspect the secure MAC and violation evidence, then recover p1 with no shutdown', 'Disable port security permanently so any device can connect', 'Move the workstation to a different VLAN to bypass the port policy'], answer: 0, because: 'Err-disabled with a recorded port-security violation means the switch shut the port after an unauthorised MAC appeared. Once the offending device is removed and the approved endpoint is verified, an operator can administratively recover the port while retaining the secure-MAC policy.' },
    console: 'sw1',
    hints: ['Run show port-security interface p1 and confirm the port is err-disabled with a violation count.', 'The approved workstation is already reconnected and its MAC is the secure sticky address. Do not remove the port-security configuration.', 'Enter configuration mode, select p1, run no shutdown, then test reachability from h1 to srv.'],
    build: () => {
      const h1 = H('h1', '10.0.1.10', 24);
      h1.mac = '02:00:00:00:00:10';
      const sw1 = SW('sw1', [{ n: 'p1' }, { n: 'p2' }]);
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
];

module.exports = { ccnaChapters };
