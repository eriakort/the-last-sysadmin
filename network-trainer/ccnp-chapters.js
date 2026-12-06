(function (global) {
  'use strict';

  function createCCNPCurriculum(M) {
    const { ip } = M;

    const H = (id, a, p, gw) => ({
      id,
      kind: 'host',
      ifaces: { eth0: a ? { ip: ip(a), mask: p, up: true } : { up: true } },
      routes: gw ? [{ dest: 0, mask: 0, via: ip(gw) }] : []
    });
    const SRV = (id, a, p, gw, services) => ({ ...H(id, a, p, gw), services });
    const SW = (id, ports, extra = {}) => ({
      id,
      kind: 'switch',
      ifaces: Object.fromEntries(ports.map(x => [x.n, {
        up: true,
        ...(x.v != null ? { vlan: x.v, accessVlan: x.v } : {}),
        ...(x.mode ? { mode: x.mode } : {}),
        ...(x.allowedVlans ? { allowedVlans: x.allowedVlans } : {}),
        ...(x.channelGroup != null ? { channelGroup: x.channelGroup, channelMode: x.channelMode || 'active' } : {})
      }])),
      ...extra
    });
    const SW2 = id => SW(id, [{ n: 'p1' }, { n: 'p2' }]);
    const R = (id, kind, ifaces, routes, acls) => ({
      id,
      kind: kind || 'router',
      ifaces,
      routes: routes || [],
      acls: acls || []
    });
    const iface = (a, p, extra = {}) => ({ ip: ip(a), mask: p, up: true, ...extra });
    const L = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });

    // -----------------------------------------------------------------------
    // CCNP Enterprise (Routing & Switching): 350-401 ENCOR v1.2 + 300-410 ENARSI
    // -----------------------------------------------------------------------
    // MPLS provider lab: ce1 - pe1 - p - pe2 - ce2 (customer A, RT 65000:1);
    // customer B (RT 65000:2) hangs off pe2 only. OSPF area 0 in the core.
    const mplsLab = ({ pLdp = true, pe1Vpn = true } = {}) => {
      const core = (a, extra = {}) => iface(a, 30, { ospf: '0', ...extra });
      const lo = a => iface(a, 32, { kind: 'loopback', ospf: '0' });
      const ospf = loop => ({ processId: 1, passiveInterfaces: [], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }, { address: ip(loop), wildcard: ip('0.0.0.0'), area: '0' }] });
      const rt = x => ({ import: [x], export: [x] });
      const bgp = (peer, vpn, vrfAf) => ({ asn: 65000, noDefaultIpv4: true, networks: [], prefixLists: {},
        neighbors: [{ ip: ip(peer), remoteAs: 65000, updateSource: 'Loopback0', ...(vpn ? { vpnv4: { activate: true, sendCommunity: 'extended' } } : {}) }], ...(vrfAf ? { vrfAf } : {}) });
      const redist = { redistribute: { connected: {}, static: {} } };
      const ce = (id, wan, gw, lan) => R(id, 'router', { eth0: iface(wan, 30), eth1: iface(lan, 24) }, [{ dest: 0, mask: 0, via: ip(gw) }]);
      return {
        devices: {
          pe1: { ...R('pe1', 'router', { eth0: core('10.0.13.1', { mpls: true }), eth1: iface('192.168.1.1', 30, { vrf: 'A' }), Loopback0: lo('1.1.1.1') }, [{ vrf: 'A', dest: ip('172.16.1.0'), mask: 24, via: ip('192.168.1.2') }]),
            ospf: ospf('1.1.1.1'), vrfs: { A: { style: 'definition', rd: '65000:1', ipv4: true, ...(pe1Vpn ? { rt: rt('65000:1') } : {}) } },
            bgp: bgp('2.2.2.2', pe1Vpn, pe1Vpn ? { A: redist } : null) },
          p: { ...R('p', 'router', { eth0: core('10.0.13.2', pLdp ? { mpls: true } : {}), eth1: core('10.0.23.1', pLdp ? { mpls: true } : {}), Loopback0: lo('3.3.3.3') }), ospf: ospf('3.3.3.3') },
          pe2: { ...R('pe2', 'router', { eth0: core('10.0.23.2', { mpls: true }), eth1: iface('192.168.2.1', 30, { vrf: 'A' }), eth2: iface('192.168.3.1', 30, { vrf: 'B' }), Loopback0: lo('2.2.2.2') },
              [{ vrf: 'A', dest: ip('172.16.2.0'), mask: 24, via: ip('192.168.2.2') }, { vrf: 'B', dest: ip('172.16.3.0'), mask: 24, via: ip('192.168.3.2') }]),
            ospf: ospf('2.2.2.2'), vrfs: { A: { style: 'definition', rd: '65000:2', ipv4: true, rt: rt('65000:1') }, B: { style: 'definition', rd: '65000:3', ipv4: true, rt: rt('65000:2') } },
            bgp: bgp('1.1.1.1', true, { A: redist, B: redist }) },
          ce1: ce('ce1', '192.168.1.2', '192.168.1.1', '172.16.1.1'), ce2: ce('ce2', '192.168.2.2', '192.168.2.1', '172.16.2.1'), ceb: ce('ceb', '192.168.3.2', '192.168.3.1', '172.16.3.1'),
          h1: H('h1', '172.16.1.10', 24, '172.16.1.1'), h2: H('h2', '172.16.2.10', 24, '172.16.2.1'), hb: H('hb', '172.16.3.10', 24, '172.16.3.1')
        },
        links: [L('pe1', 'eth0', 'p', 'eth0'), L('p', 'eth1', 'pe2', 'eth0'), L('pe1', 'eth1', 'ce1', 'eth0'), L('pe2', 'eth1', 'ce2', 'eth0'), L('pe2', 'eth2', 'ceb', 'eth0'),
          L('h1', 'eth0', 'ce1', 'eth1'), L('h2', 'eth0', 'ce2', 'eth1'), L('hb', 'eth0', 'ceb', 'eth1')]
      };
    };
    // QoS branch lab: phone + pc - sw - r1 ==WAN== isp - r2 - hq servers; nms on r2.
    const qosLab = ({ wanKbps = 2000, ispCir = null, edgePolicy = false } = {}) => {
      const r1 = { ...R('r1', 'router', { eth0: iface('10.1.0.1', 24), eth1: iface('203.0.113.2', 30, { rateKbps: wanKbps }) }, [{ dest: 0, mask: 0, via: ip('203.0.113.1') }]) };
      if (edgePolicy) Object.assign(r1, {
        classMaps: { VOICE: { matchAll: false, matches: [{ type: 'dscp', values: [46] }] }, VIDEO: { matchAll: false, matches: [{ type: 'dscp', values: [34] }] } },
        policyMaps: { 'WAN-EDGE': { name: 'WAN-EDGE', classes: [{ name: 'VOICE', actions: { priority: { kbps: 512 } } }, { name: 'VIDEO', actions: { bandwidth: { kbps: 800 } } }, { name: 'class-default', actions: { fairQueue: true } }] } } });
      if (edgePolicy) r1.ifaces.eth1.servicePolicy = { output: 'WAN-EDGE' };
      const isp = { ...R('isp', 'router', { eth0: iface('203.0.113.1', 30), eth1: iface('198.51.100.1', 30) }, [{ dest: ip('10.1.0.0'), mask: 24, via: ip('203.0.113.2') }, { dest: ip('10.0.0.0'), mask: 8, via: ip('198.51.100.2') }]) };
      if (ispCir) Object.assign(isp, { policyMaps: { 'CUSTOMER-CIR': { name: 'CUSTOMER-CIR', classes: [{ name: 'class-default', actions: { police: { bps: ispCir * 1000, exceed: 'drop' } } }] } } }), isp.ifaces.eth0.servicePolicy = { input: 'CUSTOMER-CIR' };
      return {
        devices: {
          phone: H('phone', '10.1.0.20', 24, '10.1.0.1'), pc: H('pc', '10.1.0.30', 24, '10.1.0.1'), sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]), r1, isp,
          r2: R('r2', 'router', { eth0: iface('198.51.100.2', 30), eth1: iface('10.2.0.1', 24), eth2: iface('10.9.0.1', 24) }, [{ dest: 0, mask: 0, via: ip('198.51.100.1') }]),
          pbx: SRV('pbx', '10.2.0.20', 24, '10.2.0.1', { 5060: 'sip' }), files: SRV('files', '10.2.0.30', 24, '10.2.0.1', { 445: 'smb', 5201: 'iperf3' }), sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
          nms: SRV('nms', '10.9.0.10', 24, '10.9.0.1', { 2055: 'netflow' })
        },
        links: [L('phone', 'eth0', 'sw1', 'p1'), L('pc', 'eth0', 'sw1', 'p2'), L('r1', 'eth0', 'sw1', 'p3'), L('r1', 'eth1', 'isp', 'eth0'), L('isp', 'eth1', 'r2', 'eth0'),
          L('pbx', 'eth0', 'sw2', 'p1'), L('files', 'eth0', 'sw2', 'p2'), L('r2', 'eth1', 'sw2', 'p3'), L('nms', 'eth0', 'r2', 'eth2')],
        traffic: [{ id: 'voice', src: 'phone', dst: 'pbx', proto: 'udp', dport: 16384, dscp: 46, kbps: 256 }, { id: 'video', src: 'pc', dst: 'pbx', proto: 'udp', dport: 5004, dscp: 34, kbps: 600 },
          { id: 'backup', src: 'pc', dst: 'files', proto: 'tcp', dport: 445, dscp: 0, kbps: 3000 }]
      };
    };
    const ENT_TRACK = 'ccnp-ent';
    const ccnpEnterpriseChapters = [
      {
        id: 'ccnp-ent-hsrp-dual-gateway',
        examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["fhrp"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 1.0 Architecture',
        domain: '1.0 Architecture',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR'],
        title: 'Engineer tracked HSRP first-hop redundancy',
        story: 'A two-tier branch distribution pair serves the 10.20.0.0/24 user segment. Clients point to 10.20.0.1, which currently fails during an upstream WAN outage because the standby router never takes ownership of the active gateway role.',
        objective: 'Configure HSRP group 10 with virtual IP 10.20.0.1 on r1 and r2, set preempt with priorities 110 and 100, track r1 eth1 with decrement 30, shut r1 eth1 to validate failover, and verify h1 reaches app.',
        ticket: {
          id: 'CCNP-ENT-001',
          from: 'Enterprise Architecture · Campus HA',
          priority: 'P1',
          symptom: 'Branch connectivity stalls whenever r1 loses its upstream link despite a live r2 backup path.'
        },
        diagnose: {
          q: 'Why does HSRP object/interface tracking prevent blackholing when r1 loses its upstream WAN link?',
          options: [
            'It decrements r1 HSRP priority below r2 so preemption promotes r2 to Active while client gateways stay unchanged',
            'It rewrites host ARP caches with r2 physical MAC and IP address',
            'It converts the LAN into an OSPF stub area'
          ],
          answer: 0,
          because: 'Tracking lowers r1 priority by the configured decrement when eth1 goes down, allowing preempt-enabled r2 to assume the virtual gateway role seamlessly.'
        },
        console: 'r1',
        hints: [
          'Configure standby 10 ip 10.20.0.1 and standby 10 preempt on eth0 of both r1 and r2.',
          'Set r1 priority 110 with standby 10 track eth1 decrement 30; keep r2 at priority 100.',
          'Test failover by running shutdown on r1 eth1, then verify show standby brief and ping app from h1.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.20.0.10', 24, '10.20.0.1'),
            app: SRV('app', '10.50.0.10', 24, '10.50.0.1', { 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.20.0.2', 24), eth1: iface('10.20.12.1', 30) }, [{ dest: ip('10.50.0.0'), mask: 24, via: ip('10.20.12.2') }]),
            r2: R('r2', 'router', { eth0: iface('10.20.0.3', 24), eth1: iface('10.20.12.2', 30), eth2: iface('10.50.0.1', 24) }, [{ dest: ip('10.20.0.0'), mask: 24, via: ip('10.20.12.1') }]),
            sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r2', 'eth0', 'sw1', 'p3'),
            L('r1', 'eth1', 'r2', 'eth1'), L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth2', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'hsrp_state', dev: 'r1', iface: 'eth0', state: 'Standby' },
          { type: 'hsrp_state', dev: 'r2', iface: 'eth0', state: 'Active' },
          { type: 'reachable', a: 'h1', b: 'app' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'],
          ['r1', 'standby 10 ip 10.20.0.1'], ['r1', 'standby 10 priority 110'], ['r1', 'standby 10 preempt'],
          ['r1', 'standby 10 track eth1 decrement 30'], ['r1', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'interface eth0'],
          ['r2', 'standby 10 ip 10.20.0.1'], ['r2', 'standby 10 priority 100'], ['r2', 'standby 10 preempt'], ['r2', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth1'], ['r1', 'shutdown'], ['r1', 'end'],
          ['h1', 'ping 10.50.0.10']
        ]
      },

      {
        id: 'ccnp-ent-gre-tunnel-overlay',
        examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["gre-ipsec-tunnels"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["gre-tunnels"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Establish a virtualized GRE overlay tunnel',
        story: 'Two isolated enterprise VRF segments sit across a routed provider underlay. The branch router r2 already runs its GRE tunnel endpoint with key CORP-VRF-91, but headquarters router r1 lacks the matching overlay interface and route.',
        objective: 'Create Tunnel0 on r1 between 203.0.113.1 and 198.51.100.1 with shared key CORP-VRF-91, steer 10.12.0.0/24 into Tunnel0, and verify h1 reaches app.',
        ticket: {
          id: 'CCNP-ENT-002',
          from: 'Core Virtualization · Overlay Ops',
          priority: 'P1',
          symptom: 'Underlay WAN endpoints can ping across the ISP, but private overlay 10.11.0.0/24 <-> 10.12.0.0/24 stays down.'
        },
        diagnose: {
          q: 'The underlay WAN addresses respond to ping, yet private LAN traffic cannot cross. What separates the overlay from the underlay?',
          options: [
            'r1 needs the reciprocal GRE tunnel interface, matching tunnel key, and a route pointing 10.12.0.0/24 into Tunnel0',
            'The ISP router must advertise RFC 1918 LAN prefixes directly into BGP',
            'Hosts must remove their default gateway'
          ],
          answer: 0,
          because: 'An overlay GRE tunnel encapsulates private VRF/LAN traffic across a routed underlay; both tunnel endpoints, auth keys, and overlay routes must align.'
        },
        console: 'r1',
        hints: ["Verify underlay reachability from r1 to 198.51.100.1 first.", "Create `interface Tunnel0` with `tunnel source eth1` and `tunnel destination 198.51.100.1`, then `crypto isakmp key CORP-VRF-91 address 198.51.100.1`.", "Route the remote LAN into the tunnel with `ip route 10.12.0.0 255.255.255.0 Tunnel0`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.11.0.10', 24, '10.11.0.1'),
            app: SRV('app', '10.12.0.10', 24, '10.12.0.1', { 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.11.0.1', 24), eth1: iface('203.0.113.1', 30) }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
            r2: R('r2', 'router', {
              eth0: iface('10.12.0.1', 24),
              eth1: iface('198.51.100.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), key: 'CORP-VRF-91', remote: { net: ip('10.11.0.0'), prefix: 24 } }
            }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]),
            isp: R('isp', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2'),
            L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1')
          ]
        }),
        success: [
          { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' },
          { type: 'reachable', a: 'h1', b: 'app' }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "interface Tunnel0"],
      ['r1', "tunnel source eth1"],
      ['r1', "tunnel destination 198.51.100.1"],
      ['r1', "exit"],
      ['r1', "crypto isakmp key CORP-VRF-91 address 198.51.100.1"],
      ['r1', "ip route 10.12.0.0 255.255.255.0 Tunnel0"],
      ['r1', "end"],
      ['r1', "show crypto isakmp sa"]
    ]
      },

      {
        id: 'ccnp-ent-stp-root-loop-guard',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["spanning-tree"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Deterministic STP root placement in campus distribution',
        story: 'After a switch replacement, the triangular distribution topology in VLAN 20 elected sw1 as root bridge instead of distribution switch sw3, creating suboptimal traffic forwarding across access uplinks.',
        objective: 'Elect sw3 as the STP root bridge for VLAN 20 (priority 4096), verify sw2/p1 assumes alternate/blocking state, generate traffic between h1 and srv so MACs populate sw1, and confirm reachability.',
        ticket: {
          id: 'CCNP-ENT-003',
          from: 'Campus Switching · L2 Engineering',
          priority: 'P2',
          symptom: 'Traffic takes a suboptimal Layer 2 path and STP root sits on access switch sw1 instead of distribution core sw3.'
        },
        diagnose: {
          q: 'How do you deterministically force sw3 to become the Rapid PVST+ root bridge for VLAN 20?',
          options: [
            'Configure a lower bridge priority (e.g., 4096) for VLAN 20 on sw3',
            'Shut down all redundant trunk ports permanently',
            'Set every port to native VLAN 20'
          ],
          answer: 0,
          because: 'Spanning Tree elects the switch with the lowest Bridge ID (priority + system ID extension, then lowest MAC). Lowering sw3 priority to 4096 ensures deterministic root election.'
        },
        console: 'sw3',
        hints: ["Check `show spanning-tree vlan 20` on sw1 and sw3 to see the current root bridge.", "On sw3, in configure terminal, run `spanning-tree vlan 20 priority 4096`.", "Ping `srv` from `h1` so sw1 learns both endpoint MAC entries in VLAN 20."],
        build: () => {
          const sw1 = SW('sw1', [{ n: 'p1', v: 20 }, { n: 'p2', mode: 'trunk', allowedVlans: [20] }, { n: 'p3', mode: 'trunk', allowedVlans: [20] }], { vlans: [1, 20] });
          const sw2 = SW('sw2', [{ n: 'p1', mode: 'trunk', allowedVlans: [20] }, { n: 'p2', mode: 'trunk', allowedVlans: [20] }], { vlans: [1, 20] });
          const sw3 = SW('sw3', [{ n: 'p1', mode: 'trunk', allowedVlans: [20] }, { n: 'p2', mode: 'trunk', allowedVlans: [20] }, { n: 'p3', v: 20 }], { vlans: [1, 20] });
          return {
            devices: {
              h1: H('h1', '10.40.0.10', 24),
              srv: SRV('srv', '10.40.0.20', 24, null, { 445: 'smb' }),
              sw1, sw2, sw3
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw3', 'p3'),
              L('sw1', 'p2', 'sw2', 'p1'), L('sw2', 'p2', 'sw3', 'p1'), L('sw3', 'p2', 'sw1', 'p3')
            ]
          };
        },
        success: [
          { type: 'stp_root', dev: 'sw1', vlan: 20, root: 'sw3' },
          { type: 'stp_blocked', dev: 'sw2', vlan: 20, port: 'p1' },
          { type: 'mac_entry', dev: 'sw1', vlan: 20, device: 'h1', port: 'p1' },
          { type: 'mac_entry', dev: 'sw1', vlan: 20, device: 'srv', port: 'p3' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['sw3', "enable"],
      ['sw3', "configure terminal"],
      ['sw3', "spanning-tree vlan 20 priority 4096"],
      ['sw3', "end"],
      ['h1', "ping srv"],
      ['sw1', "show spanning-tree vlan 20"],
      ['sw1', "show mac address-table dynamic"]
    ]
      },

      {
        id: 'ccnp-ent-lacp-portchannel',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["etherchannel"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Aggregate distribution uplinks with LACP EtherChannel',
        story: 'Parallel uplinks p3 and p4 between sw1 and sw2 currently run as separate links, causing STP to block one member and cutting aggregated throughput in half.',
        objective: 'Bundle p3 and p4 on both sw1 and sw2 into LACP Port-Channel 1 (`mode active`) and verify the aggregated bundle and host-to-server reachability.',
        ticket: {
          id: 'CCNP-ENT-004',
          from: 'Core Switching · Link Aggregation',
          priority: 'P2',
          symptom: 'Second distribution uplink sits idle in STP blocking instead of forwarding inside an EtherChannel bundle.'
        },
        diagnose: {
          q: 'Why must both parallel uplinks belong to a matching LACP channel-group on both switches?',
          options: [
            'LACP bundles physical ports into one logical Port-Channel interface so STP forwards across the combined link',
            'Passive LACP on both ends automatically initiates negotiation without an active peer',
            'Changing port speeds eliminates STP without EtherChannel'
          ],
          answer: 0,
          because: 'STP treats a properly negotiated EtherChannel as a single logical interface, forwarding traffic across all active member links without creating a loop.'
        },
        console: 'sw1',
        hints: ["On sw1, in configure terminal, enter `interface p3` and `interface p4` and run `channel-group 1 mode active`.", "Repeat on sw2 `p3` and `p4` with `channel-group 1 mode active`.", "Confirm both sides show bundled ports with `show etherchannel summary`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.42.0.10', 24),
            srv: SRV('srv', '10.42.0.20', 24, null, { 443: 'https' }),
            sw1: { ...SW('sw1', [{ n: 'p1' }, { n: 'p3' }, { n: 'p4' }]), stpPriority: 4096 },
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p3' }, { n: 'p4' }])
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('srv', 'eth0', 'sw2', 'p1'),
            L('sw1', 'p3', 'sw2', 'p3'), L('sw1', 'p4', 'sw2', 'p4')
          ]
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
      },

      {
        id: 'ccnp-ent-ospf-multi-hop-passive',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Repair multi-hop OSPFv2 area mismatch & missing branch prefix',
        story: 'In a three-router OSPF backbone, r2 was placed in area 1 on its transit interface facing r1, breaking neighbor adjacency. In addition, r3 advertises the wrong branch network and user LAN interfaces lack passive-interface hardening.',
        objective: 'Move r2 eth0 back into OSPF area 0, advertise 10.30.0.0/24 on r3 in area 0 (keeping eth1 passive), and restore full OSPF routing between h1 and h3.',
        ticket: {
          id: 'CCNP-ENT-005',
          from: 'Core Routing · OSPF Operations',
          priority: 'P1',
          symptom: 'Branch subnet 10.30.0.0/24 vanished from core routing tables after an OSPF area maintenance edit.'
        },
        diagnose: {
          q: 'Which two OSPF parameters prevent r1 and r2 from forming a FULL adjacency here, and why is passive-interface used on user LANs?',
          options: [
            'Mismatched OSPF area ID blocks neighbor formation; passive-interface suppresses hellos on user ports while still advertising the LAN',
            'Router IDs must be identical across neighbors; passive-interface stops advertising the connected subnet',
            'User hosts must exchange OSPF hellos to install routes'
          ],
          answer: 0,
          because: 'Neighbors on a shared segment must match OSPF area ID; passive-interface hardens stub LANs against rogue OSPF neighbors while preserving advertisement.'
        },
        console: 'r2',
        hints: ["Check `show ip ospf neighbor` and `show running-config` on r2 and r3.", "On r2, enter `interface eth0` and run `ip ospf 10 area 0` (or update its OSPF network statements to area 0).", "On r3, under `router ospf 10`, remove the wrong statement `10.31.0.0` and advertise `10.30.0.0 0.0.0.255 area 0` with `passive-interface eth1`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.10.0.10', 24, '10.10.0.1'),
            h3: SRV('h3', '10.30.0.10', 24, '10.30.0.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.10.0.1', 24, { ospf: '0' }), eth1: iface('10.0.12.1', 30, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('1.1.1.1'),
                passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.10.0.0'), wildcard: ip('0.0.0.255'), area: '0' },
                  { address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }
                ]
              }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '1' }), eth1: iface('10.0.23.1', 30, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('2.2.2.2'),
                passiveInterfaces: [],
                networks: [
                  { address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '1' },
                  { address: ip('10.0.23.0'), wildcard: ip('0.0.0.3'), area: '0' }
                ]
              }
            },
            r3: {
              ...R('r3', 'router', { eth0: iface('10.0.23.2', 30, { ospf: '0' }), eth1: iface('10.30.0.1', 24) }),
              ospf: {
                processId: 10, routerId: ip('3.3.3.3'),
                passiveInterfaces: ['eth1'],
                networks: [
                  { address: ip('10.0.23.0'), wildcard: ip('0.0.0.3'), area: '0' },
                  { address: ip('10.31.0.0'), wildcard: ip('0.0.0.255'), area: '0' }
                ]
              }
            },
            s1: SW2('s1'), s2: SW2('s2'), s3: SW2('s3'), s4: SW2('s4')
          },
          links: [
            L('h1', 'eth0', 's1', 'p1'), L('r1', 'eth0', 's1', 'p2'),
            L('r1', 'eth1', 's2', 'p1'), L('r2', 'eth0', 's2', 'p2'),
            L('r2', 'eth1', 's3', 'p1'), L('r3', 'eth0', 's3', 'p2'),
            L('r3', 'eth1', 's4', 'p1'), L('h3', 'eth0', 's4', 'p2')
          ]
        }),
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'ospf_neighbor', dev: 'r2', peer: 'r3' },
          { type: 'ospf_route', dev: 'r1', cidr: '10.30.0.0/24' },
          { type: 'ospf_route', dev: 'r3', cidr: '10.10.0.0/24' },
          { type: 'reachable', a: 'h1', b: 'h3' }
        ],
        solution: [
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "interface eth0"],
      ['r2', "ip ospf 10 area 0"],
      ['r2', "end"],
      ['r3', "enable"],
      ['r3', "configure terminal"],
      ['r3', "router ospf 10"],
      ['r3', "no network 10.31.0.0 0.0.0.255 area 0"],
      ['r3', "network 10.30.0.0 0.0.0.255 area 0"],
      ['r3', "end"]
    ]
      },

      {
        id: 'ccnp-ent-ebgp-route-policy',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bgp-routing","route-policy"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Enforce eBGP prefix-list export & import route filtering',
        story: 'Enterprise edge router edge (AS 65100) accidentally advertises internal RFC 1918 prefix 10.100.0.0/24 alongside public DMZ 198.51.100.0/24 to upstream ISP (AS 64510). Both edge and ISP filters must sanitize BGP advertisements without tearing down the session.',
        objective: 'Apply outbound prefix-list ENT-EXPORT on edge (permit 198.51.100.0/24, deny 10.100.0.0/24) and inbound prefix-list CUST-IN on isp (permit 198.51.100.0/24), confirming 10.100.0.0/24 is absent on isp while hq still reaches remote.',
        ticket: {
          id: 'CCNP-ENT-006',
          from: 'WAN Engineering · BGP Policy',
          priority: 'P1',
          symptom: 'Upstream ISP BGP table contains private subnet 10.100.0.0/24 due to unfiltered customer announcements.'
        },
        diagnose: {
          q: 'How should BGP stop leaking 10.100.0.0/24 while preserving the public DMZ announcement and upstream reachability?',
          options: [
            'Attach explicit neighbor prefix-list policies permitting 198.51.100.0/24 and denying 10.100.0.0/24',
            'Delete the BGP process and rely on default routes everywhere',
            'Change the customer ASN to match the ISP ASN'
          ],
          answer: 0,
          because: 'Per-neighbor prefix-lists filter BGP NLRI advertisements cleanly in policy without disrupting the underlying peering or internal static/IGP routing.'
        },
        console: 'edge',
        hints: ["Inspect `show ip bgp summary` and `show ip bgp` on edge and isp.", "On edge build ENT-EXPORT with `ip prefix-list` (permit 198.51.100.0/24, deny 10.100.0.0/24), then under `router bgp 65100` apply it `out` to 203.0.113.1.", "On isp build CUST-IN permitting 198.51.100.0/24 and, under `router bgp 64510`, apply it `in` to 203.0.113.2."],
        build: () => ({
          devices: {
            hq: H('hq', '10.100.0.10', 24, '10.100.0.1'),
            dmz: SRV('dmz', '198.51.100.10', 24, '198.51.100.1', { 443: 'https' }),
            remote: SRV('remote', '192.0.2.10', 24, '192.0.2.1', { 443: 'https' }),
            edge: Object.assign(R('edge', 'router', { eth0: iface('10.100.0.1', 24), eth1: iface('203.0.113.2', 30), eth2: iface('198.51.100.1', 24) }), {
              bgp: { asn: 65100, neighbors: [{ ip: ip('203.0.113.1'), remoteAs: 64510 }], networks: ['10.100.0.0/24', '198.51.100.0/24'], prefixLists: {} }
            }),
            isp: Object.assign(R('isp', 'router', { eth0: iface('203.0.113.1', 30), eth1: iface('192.0.2.1', 24) }, [{ dest: ip('10.100.0.0'), mask: 24, via: ip('203.0.113.2') }]), {
              bgp: { asn: 64510, neighbors: [{ ip: ip('203.0.113.2'), remoteAs: 65100 }], networks: ['192.0.2.0/24'], prefixLists: {} }
            })
          },
          links: [
            L('hq', 'eth0', 'edge', 'eth0'), L('edge', 'eth1', 'isp', 'eth0'),
            L('edge', 'eth2', 'dmz', 'eth0'), L('isp', 'eth1', 'remote', 'eth0')
          ]
        }),
        success: [
          { type: 'bgp_session', dev: 'edge', peer: 'isp' },
          { type: 'bgp_route', dev: 'edge', cidr: '192.0.2.0/24' },
          { type: 'bgp_route', dev: 'isp', cidr: '198.51.100.0/24' },
          { type: 'bgp_route_absent', dev: 'isp', cidr: '10.100.0.0/24' },
          { type: 'reachable', a: 'hq', b: 'remote' }
        ],
        solution: [
      ['edge', "enable"],
      ['edge', "configure terminal"],
      ['edge', "ip prefix-list ENT-EXPORT seq 5 permit 198.51.100.0/24"],
      ['edge', "ip prefix-list ENT-EXPORT seq 10 deny 10.100.0.0/24"],
      ['edge', "router bgp 65100"],
      ['edge', "neighbor 203.0.113.1 prefix-list ENT-EXPORT out"],
      ['edge', "end"],
      ['isp', "enable"],
      ['isp', "configure terminal"],
      ['isp', "ip prefix-list CUST-IN seq 5 permit 198.51.100.0/24"],
      ['isp', "router bgp 64510"],
      ['isp', "neighbor 203.0.113.2 prefix-list CUST-IN in"],
      ['isp', "end"]
    ]
      },

      {
        id: 'ccnp-ent-ipv6-dual-stack-transit',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ipv6-routing"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Restore multi-router IPv6 transit routing',
        story: 'Dual-stack campus routers r1 and r2 have IPv6 interface addresses assigned across their transit link (2001:db8:12::/64) and user subnets, but static IPv6 forwarding between the remote LANs was omitted during migration.',
        objective: 'Configure reciprocal IPv6 static routes on r1 (`2001:db8:2::/64 via 2001:db8:12::2`) and r2 (`2001:db8:1::/64 via 2001:db8:12::1`) and verify end-to-end IPv6 reachability between h1 and srv.',
        ticket: {
          id: 'CCNP-ENT-007',
          from: 'Core Routing · IPv6 Rollout',
          priority: 'P2',
          symptom: 'IPv4 traffic routes between sites normally, while IPv6 ping6 fails beyond the local first-hop router.'
        },
        diagnose: {
          q: 'Hosts have valid IPv6 addresses and gateways, and routers share a /64 transit link, yet ping6 fails between 2001:db8:1::10 and 2001:db8:2::10. What is missing?',
          options: [
            'Static IPv6 routes on both r1 and r2 pointing each remote /64 across the 2001:db8:12::/64 transit link',
            'NAT overload on eth0',
            'An HSRP group on the switch ports'
          ],
          answer: 0,
          because: 'Routing tables remain independent per protocol family; both routers require bidirectional IPv6 routes toward the remote /64 LANs.'
        },
        console: 'r1',
        hints: ["Inspect `show ipv6 interface brief` on r1 and r2 to verify the /64 prefixes.", "On r1, in configure terminal: `ipv6 route 2001:db8:2::/64 2001:db8:12::2`.", "On r2: `ipv6 route 2001:db8:1::/64 2001:db8:12::1`, then run `ping6 2001:db8:2::10` from h1."],
        build: () => ({
          devices: {
            h1: { id: 'h1', kind: 'host', ifaces: { eth0: { ip: ip('10.1.0.10'), mask: 24, up: true, ip6: '2001:db8:1::10', mask6: 64 } }, routes: [{ dest: 0, mask: 0, via: ip('10.1.0.1') }], routes6: [{ dest: '::', prefix: 0, via: '2001:db8:1::1' }] },
            srv: { id: 'srv', kind: 'host', services: { 443: 'https' }, ifaces: { eth0: { ip: ip('10.2.0.10'), mask: 24, up: true, ip6: '2001:db8:2::10', mask6: 64 } }, routes: [{ dest: 0, mask: 0, via: ip('10.2.0.1') }], routes6: [{ dest: '::', prefix: 0, via: '2001:db8:2::1' }] },
            r1: R('r1', 'router', {
              eth0: { ip: ip('10.1.0.1'), mask: 24, up: true, ip6: '2001:db8:1::1', mask6: 64 },
              eth1: { ip: ip('10.12.0.1'), mask: 30, up: true, ip6: '2001:db8:12::1', mask6: 64 }
            }, [{ dest: ip('10.2.0.0'), mask: 24, via: ip('10.12.0.2') }]),
            r2: R('r2', 'router', {
              eth0: { ip: ip('10.12.0.2'), mask: 30, up: true, ip6: '2001:db8:12::2', mask6: 64 },
              eth1: { ip: ip('10.2.0.1'), mask: 24, up: true, ip6: '2001:db8:2::1', mask6: 64 }
            }, [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.12.0.1') }]),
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
          { type: 'reachable6', a: 'h1', b: 'srv' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "ipv6 route 2001:db8:2::/64 2001:db8:12::2"],
      ['r1', "end"],
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "ipv6 route 2001:db8:1::/64 2001:db8:12::1"],
      ['r2', "end"],
      ['h1', "ping6 2001:db8:2::10"]
    ]
      },

      {
        id: 'ccnp-ent-syslog-ntp-assurance',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["syslog","ntp"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["syslog","ntp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Restore centralized NTP & Syslog operational assurance',
        story: 'Assurance telemetry from r1 vanished after operations decommissioned legacy monitoring host 10.40.0.99. Furthermore, r1 logging severity was dropped to level 3 (errors), suppressing severity 5 configuration notifications.',
        objective: 'Replace the obsolete NTP peer and Syslog host on r1 with live assurance collector 10.40.0.10 and raise logging trap severity to informational (6), verifying clock sync and collector delivery.',
        ticket: {
          id: 'CCNP-ENT-008',
          from: 'Network Assurance · NOC Telemetry',
          priority: 'P2',
          symptom: 'Router r1 reports clock unsynchronized and no config change events reach collector 10.40.0.10.'
        },
        diagnose: {
          q: 'Why must logging trap threshold be set to informational (6) or notifications (5) instead of errors (3)?',
          options: [
            'Syslog forwards levels 0 through the configured threshold, so severity 3 filters out level-5 configuration events',
            'Severity 3 switches Syslog transport from UDP/514 to TCP/22',
            'Informational trap disables NTP stratum checks'
          ],
          answer: 0,
          because: 'Syslog includes lower numerical (higher severity) levels up to the threshold; setting trap errors (3) suppresses notice (5) and informational (6) audit telemetry.'
        },
        console: 'r1',
        hints: [
          'Run `show ntp status` and `show logging` on r1.',
          'Configure `no ntp server 10.40.0.99`, `ntp server 10.40.0.10`, `no logging host 10.40.0.99`, `logging host 10.40.0.10`, and `logging trap informational`.',
          'Re-run `show ntp status` and `show logging` to confirm delivery.'
        ],
        build: () => ({
          devices: {
            r1: Object.assign(R('r1', 'router', { eth0: iface('10.40.0.1', 24) }), {
              ntp: { servers: [ip('10.40.0.99')] },
              syslog: { hosts: [ip('10.40.0.99')], severity: 3, enabled: true, local: [], forwarded: 0 }
            }),
            assurance: Object.assign(SRV('assurance', '10.40.0.10', 24, null, { 123: 'ntp', 514: 'syslog' }), {
              ntp: { master: true, stratum: 2 },
              syslogCollector: true
            }),
            sw1: SW2('sw1')
          },
          links: [L('r1', 'eth0', 'sw1', 'p1'), L('assurance', 'eth0', 'sw1', 'p2')]
        }),
        success: [
          { type: 'ntp_sync', dev: 'r1' },
          { type: 'syslog_received', collector: 'assurance', source: 'r1' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'no ntp server 10.40.0.99'], ['r1', 'ntp server 10.40.0.10'],
          ['r1', 'no logging host 10.40.0.99'], ['r1', 'logging host 10.40.0.10'],
          ['r1', 'logging trap informational'], ['r1', 'end']
        ]
      },

      {
        id: 'ccnp-ent-flow-telemetry-audit',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["nat-pat","flexible-netflow"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["netflow"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Restore egress PAT & verify per-device flow telemetry',
        story: 'Users in 10.60.0.0/24 cannot reach SaaS endpoint 203.0.113.50 because egress source NAT was omitted on edge router r1. After restoring PAT, operations must capture live HTTPS connection proof from the router flow table.',
        objective: 'Configure outbound masquerade NAT on r1 eth1 for 10.60.0.0/24, generate an HTTPS (tcp/443) test flow from h1 to cloud, and verify both reachability and FORWARD flow telemetry on r1.',
        ticket: {
          id: 'CCNP-ENT-009',
          from: 'Assurance · Egress Telemetry',
          priority: 'P2',
          symptom: 'SaaS HTTPS calls fail silently at the internet return path and flow telemetry lacks forwarded tcp/443 records.'
        },
        diagnose: {
          q: 'Packets reach 203.0.113.50 but return traffic fails, leaving no end-to-end delivered HTTPS flow. What resolves this?',
          options: [
            'Apply source NAT/PAT (MASQUERADE) on r1 eth1 so private 10.60.0.0/24 traffic translates behind the public egress address',
            'Disable flow logging on r1',
            'Assign 10.60.0.10 directly to the cloud server'
          ],
          answer: 0,
          because: 'External networks cannot route replies back to RFC 1918 addresses; PAT translates internal sources to the public egress IP and enables bidirectional flow tracking.'
        },
        console: 'r1',
        hints: ["On r1, PAT the LAN: `access-list 1 permit 10.60.0.0 0.0.0.255`, `ip nat inside` on eth0, `ip nat outside` on eth1, then `ip nat inside source list 1 interface eth1 overload`.", "Switch to h1 and run `ping cloud -p tcp --dport 443`.", "Check `show flows` on r1 to verify FORWARD tcp/443."],
        build: () => ({
          devices: {
            h1: H('h1', '10.60.0.10', 24, '10.60.0.1'),
            cloud: SRV('cloud', '203.0.113.50', 24, null, { 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.60.0.1', 24), eth1: iface('203.0.113.10', 24) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('cloud', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'reachable', a: 'h1', b: 'cloud', proto: 'tcp', dport: 443 },
          { type: 'flow_log', dev: 'r1', action: 'FORWARD', proto: 'tcp', dport: 443 }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "access-list 1 permit 10.60.0.0 0.0.0.255"],
      ['r1', "interface eth0"],
      ['r1', "ip nat inside"],
      ['r1', "interface eth1"],
      ['r1', "ip nat outside"],
      ['r1', "exit"],
      ['r1', "ip nat inside source list 1 interface eth1 overload"],
      ['r1', "end"],
      ['h1', "ping cloud -p tcp --dport 443"],
      ['r1', "show flows"]
    ]
      },

      {
        id: 'ccnp-ent-edge-acl-hardening',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["access-control-lists"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["ipv4-acls"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Harden infrastructure plane access with extended ACLs',
        story: 'Security audit flagged that guest subnet 10.10.30.0/24 can initiate SSH and Telnet directly toward infrastructure server core_srv (10.20.20.10). Operations hosts in 10.10.10.0/24 require SSH while guests must retain only HTTPS.',
        objective: 'Create and apply extended ACL INFRA-GUARD on r1 eth1 outbound (or per-ingress) so ops reaches core_srv over SSH (22), guest is blocked on SSH (22) and Telnet (23), and guest still reaches HTTPS (443).',
        ticket: {
          id: 'CCNP-ENT-010',
          from: 'Infrastructure Security · Hardening',
          priority: 'P1',
          symptom: 'Unrestricted management protocols (SSH/Telnet) are exposed from the guest VLAN to core infrastructure.'
        },
        diagnose: {
          q: 'How should extended ACL rules be ordered to permit ops SSH and guest HTTPS while blocking unauthorized management access?',
          options: [
            'Place explicit permits for ops SSH and guest HTTPS before explicit denies for SSH/Telnet toward core_srv',
            'Put `deny ip any any` at sequence 10 and permit rules afterward',
            'Use a standard ACL matching only destination port 22'
          ],
          answer: 0,
          because: 'ACLs evaluate top-down in sequence order; placing specific permits first allows approved flows while denying rogue SSH/Telnet management.'
        },
        console: 'r1',
        hints: [
          'Use `ip access-list extended INFRA-GUARD` on r1.',
          'Permit `tcp 10.10.10.0 0.0.0.255 host 10.20.20.10 eq 22` and `tcp 10.10.30.0 0.0.0.255 host 10.20.20.10 eq 443`, then deny tcp/22 and tcp/23 to `host 10.20.20.10`.',
          'Apply `ip access-group INFRA-GUARD out` on r1 eth2 (facing core_srv).'
        ],
        build: () => ({
          devices: {
            ops: H('ops', '10.10.10.10', 24, '10.10.10.1'),
            guest: H('guest', '10.10.30.10', 24, '10.10.30.1'),
            core_srv: SRV('core_srv', '10.20.20.10', 24, '10.20.20.1', { 22: 'ssh', 23: 'telnet', 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.10.30.1', 24), eth2: iface('10.20.20.1', 24) }),
            sw1: SW2('sw1'), sw2: SW2('sw2'), sw3: SW2('sw3')
          },
          links: [
            L('ops', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('guest', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2'),
            L('core_srv', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'reachable', a: 'ops', b: 'core_srv', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'guest', dst: '10.20.20.10', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'guest', dst: '10.20.20.10', proto: 'tcp', dport: 23 },
          { type: 'reachable', a: 'guest', b: 'core_srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended INFRA-GUARD'],
          ['r1', '10 permit tcp 10.10.10.0 0.0.0.255 host 10.20.20.10 eq 22'],
          ['r1', '20 permit tcp 10.10.30.0 0.0.0.255 host 10.20.20.10 eq 443'],
          ['r1', '30 deny tcp any host 10.20.20.10 eq 22'],
          ['r1', '40 deny tcp any host 10.20.20.10 eq 23'],
          ['r1', '50 permit ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth2'], ['r1', 'ip access-group INFRA-GUARD out'], ['r1', 'end']
        ]
      },

      {
        id: 'ccnp-ent-port-security-dhcp-relay',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["layer2-security","dhcp-relay-pools"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["dhcp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Recover port-security access & repair DHCP relay helper',
        story: 'A branch workstation port was err-disabled after a port-security violation, and after a router reload the client-facing gateway interface points DHCP relay traffic to retired server 10.70.20.99 instead of 10.70.20.10.',
        objective: 'Recover sw1 p1 (`no shutdown`) while preserving sticky port security, update r1 eth0 `ip helper-address` to 10.70.20.10, obtain a valid DHCP lease on h1, and verify connectivity to srv.',
        ticket: {
          id: 'CCNP-ENT-011',
          from: 'Access Security & IP Services',
          priority: 'P1',
          symptom: 'Reconnected workstation port remains err-disabled and DHCP broadcasts point at an unreachable relay IP.'
        },
        diagnose: {
          q: 'Which sequence recovers secure L2 access and IP addressing without weakening port security?',
          options: [
            'Recover sw1 p1 via no shutdown while retaining sticky MAC enforcement, then update r1 eth0 helper-address to 10.70.20.10',
            'Delete port-security on sw1 and assign a /32 static IP on the switchport',
            'Relay DHCP broadcasts from the server VLAN back to the switch'
          ],
          answer: 0,
          because: 'Err-disabled ports require administrative recovery once the rogue device is gone; preserving port-security keeps L2 protection active while correcting the relay delivers a valid lease.'
        },
        console: 'sw1',
        hints: [
          'On sw1 run `show port-security interface p1`, then `interface p1` and `no shutdown`.',
          'On r1 interface eth0 run `no ip helper-address 10.70.20.99` and `ip helper-address 10.70.20.10`.',
          'On h1 run `dhclient eth0` and confirm reachability to `10.70.20.10`.'
        ],
        build: () => {
          const h1 = H('h1');
          h1.mac = '02:00:00:00:70:10';
          const sw1 = SW2('sw1');
          sw1.ifaces.p1.portSecurity = { enabled: true, maximum: 1, sticky: true, violation: 'shutdown', secureMacs: [h1.mac], stickyMacs: [h1.mac], violations: 1 };
          sw1.ifaces.p1.errDisabled = true;
          const srv = Object.assign(SRV('srv', '10.70.20.10', 24, '10.70.20.1', { 67: 'dhcp', 443: 'https' }), {
            dhcp: {
              name: 'ENT-ACCESS',
              network: { net: ip('10.70.10.0'), prefix: 24 },
              defaultRouter: ip('10.70.10.1'),
              dnsServer: ip('10.70.20.10'),
              excluded: [{ start: ip('10.70.10.1'), end: ip('10.70.10.20') }],
              bindings: {}
            }
          });
          return {
            devices: {
              h1, srv, sw1, sw2: SW2('sw2'),
              r1: R('r1', 'router', { eth0: iface('10.70.10.1', 24, { helperAddress: ip('10.70.20.99') }), eth1: iface('10.70.20.1', 24) })
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('srv', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'mac_entry', dev: 'sw1', device: 'h1', vlan: 1, port: 'p1' },
          { type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.70.10.0/24' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'interface p1'], ['sw1', 'no shutdown'], ['sw1', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'],
          ['r1', 'no ip helper-address 10.70.20.99'], ['r1', 'ip helper-address 10.70.20.10'], ['r1', 'end'],
          ['h1', 'dhclient eth0'], ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-automation-golden-baseline',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":null,"objectives":[]},"supplementary":true},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 6.0 Automation and Artificial Intelligence',
        domain: '6.0 Automation and Artificial Intelligence',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Deploy an idempotent Day-1 enterprise golden baseline',
        story: 'A standardized Ansible/RESTCONF rollout profile defines Day-1 intent across edge and core routers: OSPFv2 process 20 in area 0 with passive LAN interfaces, centralized NTP & Syslog (10.80.2.10), and internal DNS resolution for app.ent.local.',
        objective: 'Configure OSPFv2 process 20 on r1 and r2, set NTP/Syslog/DNS on r1 pointing to 10.80.2.10, save running configs, and verify full OSPF, NTP, Syslog, DNS, and end-to-end compliance.',
        ticket: {
          id: 'CCNP-ENT-012',
          from: 'NetOps Automation · Intent Compliance',
          priority: 'P2',
          symptom: 'Newly provisioned site fails pre-deployment automated compliance checks for routing, time, telemetry, and naming.'
        },
        diagnose: {
          q: 'Why does intent-based automation pair configuration templates with operational verification checks (OSPF, NTP, Syslog, DNS)?',
          options: [
            'Applying an idempotent config baseline only guarantees syntax; verifying state proves control-plane convergence and telemetry',
            'Verifying state bypasses the need for routing protocols',
            'RESTCONF replaces IPv4 forwarding with HTTP headers'
          ],
          answer: 0,
          because: 'Automated intent workflows combine idempotent desired-state deployment with automated post-change state assertions (closed-loop assurance).'
        },
        console: 'r1',
        hints: [
          'On r2 enable `router ospf 20`, `router-id 2.2.2.2`, advertise `10.80.12.0/30` and `10.80.2.0/24` in area 0, and mark `eth0` passive.',
          'On r1 configure `router ospf 20`, `router-id 1.1.1.1`, networks `10.80.12.0/30` & `10.80.1.0/24`, passive `eth0`.',
          'Add `ntp server 10.80.2.10`, `logging host 10.80.2.10`, `logging trap informational`, and `ip name-server 10.80.2.10` on r1, then `write memory`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.80.1.10', 24, '10.80.1.1'),
            ops_srv: Object.assign(SRV('ops_srv', '10.80.2.10', 24, '10.80.2.1', { 53: 'dns', 123: 'ntp', 514: 'syslog', 443: 'https' }), {
              dns: { 'app.ent.local': ip('10.80.2.10') },
              ntp: { master: true, stratum: 2 },
              syslogCollector: true
            }),
            r1: R('r1', 'router', { eth0: iface('10.80.1.1', 24), eth1: iface('10.80.12.1', 30) }),
            r2: R('r2', 'router', { eth0: iface('10.80.2.1', 24), eth1: iface('10.80.12.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth1'),
            L('ops_srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'ospf_route', dev: 'r1', cidr: '10.80.2.0/24' },
          { type: 'ntp_sync', dev: 'r1' },
          { type: 'syslog_received', collector: 'ops_srv', source: 'r1' },
          { type: 'resolves', dev: 'r1', name: 'app.ent.local', ip: '10.80.2.10' },
          { type: 'reachable', a: 'h1', b: 'ops_srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 20'],
          ['r2', 'router-id 2.2.2.2'], ['r2', 'network 10.80.12.0 0.0.0.3 area 0'],
          ['r2', 'network 10.80.2.0 0.0.0.255 area 0'], ['r2', 'passive-interface eth0'], ['r2', 'end'], ['r2', 'write memory'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'router ospf 20'],
          ['r1', 'router-id 1.1.1.1'], ['r1', 'network 10.80.12.0 0.0.0.3 area 0'],
          ['r1', 'network 10.80.1.0 0.0.0.255 area 0'], ['r1', 'passive-interface eth0'], ['r1', 'exit'],
          ['r1', 'ntp server 10.80.2.10'], ['r1', 'logging host 10.80.2.10'],
          ['r1', 'logging trap informational'], ['r1', 'ip name-server 10.80.2.10'], ['r1', 'end'], ['r1', 'write memory']
        ]
      },

      {
        id: 'ccnp-ent-vrrp-uplink-blackhole',
        examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["fhrp"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 1.0 Architecture',
        domain: '1.0 Architecture',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR'],
        title: 'Resolve VRRP gateway blackhole after upstream link loss',
        story: 'Incident postmortem pattern (DC First-Hop Blackhole): r1 serves virtual gateway 10.21.0.1 for VLAN 20 at priority 110, while r2 sits at priority 100. When r1 eth1 failed upstream, r1 kept advertising priority 110 and remained VRRP Master because interface tracking and backup preemption were omitted—blackholing all branch traffic despite a healthy r2 path.',
        objective: 'Configure VRRP group 20 tracking on r1 eth0 (`vrrp 20 track eth1 decrement 30`) and enable preempt on r2 eth0 (`vrrp 20 preempt`), failing r2 cleanly into Master and restoring h1 -> app reachability.',
        ticket: {
          id: 'CCNP-ENT-013',
          from: 'Enterprise Core TAC · FHRP Blackhole',
          priority: 'P1',
          symptom: 'Branch hosts lose application reachability after r1 WAN failure because VRRP never hands Master ownership to r2.'
        },
        diagnose: {
          q: 'Why did r1 remain VRRP Master even after its upstream interface eth1 went physically down?',
          options: [
            'Without interface tracking on r1 eth0, r1 kept priority 110 above r2 (100), preventing failover to the healthy standby gateway',
            'VRRP requires RIPv2 advertisements before lowering Master priority',
            'Backup routers ignore VRRP virtual IP 10.21.0.1 unless HSRP is enabled on the same interface'
          ],
          answer: 0,
          because: 'VRRP tracks only the LAN interface state unless explicit object/interface tracking (`vrrp <grp> track <if> decrement <n>`) lowers Master priority below the Backup.'
        },
        console: 'r1',
        hints: [
          'Inspect `show vrrp brief` and `show ip interface brief` on r1 and r2 (note r1 eth1 is DOWN).',
          'On r1 `interface eth0`: run `vrrp 20 track eth1 decrement 30`.',
          'On r2 `interface eth0`: confirm `vrrp 20 preempt` is active, then verify `show vrrp` and ping `app` from `h1`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.21.0.10', 24, '10.21.0.1'),
            app: SRV('app', '10.51.0.10', 24, '10.51.0.1', { 443: 'https' }),
            r1: R('r1', 'router', {
              eth0: iface('10.21.0.2', 24, { vrrp: { group: 20, virtualIp: ip('10.21.0.1'), priority: 110, preempt: true, track: [] } }),
              eth1: { ip: ip('10.21.12.1'), mask: 30, up: false }
            }, [{ dest: ip('10.51.0.0'), mask: 24, via: ip('10.21.12.2') }]),
            r2: R('r2', 'router', {
              eth0: iface('10.21.0.3', 24, { vrrp: { group: 20, virtualIp: ip('10.21.0.1'), priority: 100, preempt: false, track: [] } }),
              eth1: iface('10.21.12.2', 30),
              eth2: iface('10.51.0.1', 24)
            }, [{ dest: ip('10.21.0.0'), mask: 24, via: ip('10.21.12.1') }]),
            sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r2', 'eth0', 'sw1', 'p3'),
            L('r1', 'eth1', 'r2', 'eth1'), L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth2', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'vrrp_state', dev: 'r1', iface: 'eth0', state: 'Backup' },
          { type: 'vrrp_state', dev: 'r2', iface: 'eth0', state: 'Master' },
          { type: 'reachable', a: 'h1', b: 'app' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'],
          ['r1', 'vrrp 20 track eth1 decrement 30'], ['r1', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'interface eth0'],
          ['r2', 'vrrp 20 preempt'], ['r2', 'end'],
          ['h1', 'ping 10.51.0.10']
        ]
      },

      {
        id: 'ccnp-ent-gre-recursive-underlay',
        examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["gre-ipsec-tunnels"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["gre-tunnels"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Recover GRE overlay after underlay route & key drift',
        story: 'Hybrid cloud outage report (TAC Tunnel Postmortem): a change window pushed a stale underlay next-hop on r1 (203.0.113.0/30 pointing toward unreachable 198.51.100.6), omitted the overlay route into Tunnel0, and rotated the GRE key on r2 without updating r1.',
        objective: 'Repair r1 underlay routing (`203.0.113.0/30 via 198.51.100.2`), steer 10.70.2.0/24 across `Tunnel0`, align the pre-shared key on r2 (`crypto isakmp key gre-core address 198.51.100.1`), and confirm tunnel UP + h1 -> app reachability.',
        ticket: {
          id: 'CCNP-ENT-014',
          from: 'Hybrid Cloud Engineering · Overlay TAC',
          priority: 'P1',
          symptom: 'GRE overlay Tunnel0 reports DOWN and site-to-site private traffic drops across ISP transit.'
        },
        diagnose: {
          q: 'Why does Tunnel0 stay DOWN even after fixing the tunnel authentication key on one end?',
          options: [
            'The GRE underlay route on r1 points to an unreachable next-hop, preventing endpoint packets from reaching 203.0.113.1',
            'GRE overlays require Layer 2 trunking between r1 and r2',
            'Hosts on 10.70.1.0/24 must run BGP directly'
          ],
          answer: 0,
          because: 'Every overlay tunnel depends on a valid underlay path between tunnel source/destination IPs, matching authentication keys, and routes steering private subnets into `Tunnel0`.'
        },
        console: 'r1',
        hints: ["Inspect `show ip route` and `show crypto isakmp sa` on r1 and r2.", "On r1: replace the underlay route (`no ip route 203.0.113.0 255.255.255.252 198.51.100.6`, then `ip route 203.0.113.0 255.255.255.252 198.51.100.2`) and add `ip route 10.70.2.0 255.255.255.0 Tunnel0`.", "On r2: `crypto isakmp key gre-core address 198.51.100.1` to match r1."],
        build: () => ({
          devices: {
            h1: H('h1', '10.70.1.10', 24, '10.70.1.1'),
            app: SRV('app', '10.70.2.10', 24, '10.70.2.1', { 443: 'https' }),
            r1: R('r1', 'router', {
              eth0: iface('10.70.1.1', 24),
              eth1: iface('198.51.100.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), key: 'gre-core' }
            }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.6') }]),
            r2: R('r2', 'router', {
              eth0: iface('10.70.2.1', 24),
              eth1: iface('203.0.113.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), key: 'STALE-KEY', remote: { net: ip('10.70.1.0'), prefix: 24 } }
            }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
            isp: R('isp', 'router', { eth0: iface('198.51.100.2', 30), eth1: iface('203.0.113.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1'),
            L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' },
          { type: 'reachable', a: 'h1', b: 'app' }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "no ip route 203.0.113.0 255.255.255.252 198.51.100.6"],
      ['r1', "ip route 203.0.113.0 255.255.255.252 198.51.100.2"],
      ['r1', "ip route 10.70.2.0 255.255.255.0 Tunnel0"],
      ['r1', "end"],
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "crypto isakmp key gre-core address 198.51.100.1"],
      ['r2', "end"],
      ['h1', "ping app"]
    ]
      },

      {
        id: 'ccnp-ent-stp-root-hijack',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["spanning-tree"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Remediate STP root bridge hijack on campus access switch',
        story: 'Real-world Campus L2 Postmortem: during switch staging, access switch sw3 retained priority 4096 on VLAN 30. sw3 hijacked Root Bridge ownership from core1, forcing VLAN 30 core traffic to hairpin through an edge switch and blocking the direct core1<->core2 trunk.',
        objective: 'Elect core1 as VLAN 30 root bridge (`spanning-tree vlan 30 priority 0`), normalize sw3 priority (`32768`), verify `stp_root` on core1, `stp_blocked` on sw3/p2, and reachability between h1 and srv.',
        ticket: {
          id: 'CCNP-ENT-015',
          from: 'Campus Switching · STP Incident',
          priority: 'P1',
          symptom: 'Direct core switch trunk blocks while edge switch sw3 becomes the spanning-tree root for VLAN 30.'
        },
        diagnose: {
          q: 'Why does an edge switch with bridge priority 4096 force traffic away from the core distribution link?',
          options: [
            'Lower bridge priority wins STP root election, causing the direct non-root core-to-core link to block to remain loop-free',
            'STP selects the switch with the highest priority number as root',
            'Trunk links shut down automatically when multiple switches share VLAN 30'
          ],
          answer: 0,
          because: 'STP always elects the lowest bridge ID (priority + MAC). Setting core1 priority lower than 4096 (e.g., 0) anchors root forwarding in the core and moves the alternate-port block cleanly to edge port sw3/p2.'
        },
        console: 'core1',
        hints: ["Run `show spanning-tree vlan 30` on core1 and sw3 to see who won the root election.", "In configure terminal: `spanning-tree vlan 30 priority 0` on core1 and `spanning-tree vlan 30 priority 32768` on sw3.", "Confirm sw3/p2 enters blocking state while h1 reaches srv."],
        build: () => {
          const trunk = { n: '', mode: 'trunk', allowedVlans: [1, 30] };
          return {
            devices: {
              h1: H('h1', '10.30.0.10', 24),
              srv: SRV('srv', '10.30.0.20', 24, null, { 443: 'https' }),
              core1: SW('core1', [{ n: 'p1', v: 30, mode: 'access' }, { ...trunk, n: 'p2' }, { ...trunk, n: 'p3' }], { vlans: [1, 30], stpPriorities: { 30: 8192 } }),
              core2: SW('core2', [{ n: 'p1', v: 30, mode: 'access' }, { ...trunk, n: 'p2' }, { ...trunk, n: 'p3' }], { vlans: [1, 30], stpPriorities: { 30: 16384 } }),
              sw3: SW('sw3', [{ ...trunk, n: 'p1' }, { ...trunk, n: 'p2' }], { vlans: [1, 30], stpPriorities: { 30: 4096 } })
            },
            links: [
              L('h1', 'eth0', 'core1', 'p1'),
              L('srv', 'eth0', 'core2', 'p1'),
              L('core1', 'p2', 'core2', 'p2'),
              L('core1', 'p3', 'sw3', 'p1'),
              L('core2', 'p3', 'sw3', 'p2')
            ]
          };
        },
        success: [
          { type: 'stp_root', dev: 'core1', vlan: 30, root: 'core1' },
          { type: 'stp_blocked', dev: 'sw3', port: 'p2', vlan: 30 },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['core1', "enable"],
      ['core1', "configure terminal"],
      ['core1', "spanning-tree vlan 30 priority 0"],
      ['core1', "end"],
      ['sw3', "enable"],
      ['sw3', "configure terminal"],
      ['sw3', "spanning-tree vlan 30 priority 32768"],
      ['sw3', "end"],
      ['h1', "ping srv"]
    ]
      },

      {
        id: 'ccnp-ent-lacp-asymmetric-bundle',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["etherchannel","vlan-trunking"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Repair half-configured LACP EtherChannel & trunk allow-list',
        story: 'Cisco TAC EtherChannel Outage Pattern: after hardware replacement on dist2, port-channel 5 was built only on dist1 while dist2 member links remained unbundled with VLAN 40 stripped from the trunk allow-list—degrading redundancy and isolating VLAN 40 hosts.',
        objective: 'Bundle dist2 p2 and p3 into `channel-group 5 mode active`, allow VLANs `1,40` on dist2 trunk members p2 and p3, and verify Port-Channel 5 UP plus h1 -> srv reachability.',
        ticket: {
          id: 'CCNP-ENT-016',
          from: 'Distribution Switching · LACP Incident',
          priority: 'P1',
          symptom: 'show etherchannel summary shows Po5 suspended/down on dist2 and VLAN 40 endpoints fail across the uplink.'
        },
        diagnose: {
          q: 'Why does dist1 Port-Channel 5 fail to form cleanly with dist2?',
          options: [
            'LACP bundling requires matching channel-group membership and identical trunk allowed VLANs on both ends of the links',
            'EtherChannel forbids more than one link between two switches',
            'VLAN 40 cannot traverse active LACP trunks'
          ],
          answer: 0,
          because: 'Both sides must configure `channel-group 5 mode active` and consistent trunk VLAN allow-lists before LACP aggregates the links and forwards VLAN 40.'
        },
        console: 'dist2',
        hints: [
          'Check `show etherchannel summary` and `show interfaces trunk` on dist1 and dist2.',
          'On dist2 enter `interface p2` and `interface p3`, configuring `switchport trunk allowed vlan 1,40` and `channel-group 5 mode active`.',
          'Re-check `show etherchannel summary` and ping `srv` from `h1`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.40.1.10', 24),
            srv: SRV('srv', '10.40.1.20', 24, null, { 443: 'https' }),
            dist1: SW('dist1', [
              { n: 'p1', v: 40, mode: 'access' },
              { n: 'p2', mode: 'trunk', allowedVlans: [1, 40], channelGroup: 5, channelMode: 'active' },
              { n: 'p3', mode: 'trunk', allowedVlans: [1, 40], channelGroup: 5, channelMode: 'active' }
            ], { vlans: [1, 40] }),
            dist2: SW('dist2', [
              { n: 'p1', v: 40, mode: 'access' },
              { n: 'p2', mode: 'trunk', allowedVlans: [1] },
              { n: 'p3', mode: 'trunk', allowedVlans: [1] }
            ], { vlans: [1, 40] })
          },
          links: [
            L('h1', 'eth0', 'dist1', 'p1'),
            L('srv', 'eth0', 'dist2', 'p1'),
            L('dist1', 'p2', 'dist2', 'p2'),
            L('dist1', 'p3', 'dist2', 'p3')
          ]
        }),
        success: [
          { type: 'etherchannel_up', dev: 'dist1', group: 5 },
          { type: 'etherchannel_up', dev: 'dist2', group: 5 },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['dist2', 'enable'], ['dist2', 'configure terminal'],
          ['dist2', 'interface p2'], ['dist2', 'switchport trunk allowed vlan 1,40'], ['dist2', 'channel-group 5 mode active'], ['dist2', 'exit'],
          ['dist2', 'interface p3'], ['dist2', 'switchport trunk allowed vlan 1,40'], ['dist2', 'channel-group 5 mode active'], ['dist2', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-ospf-area-partition',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Heal OSPF Area 0 partition & passive transit link fault',
        story: 'Core OSPF Outage Postmortem: an emergency script intended to silence LAN hellos accidentally ran `passive-interface eth0` on transit interface r2/eth0 and placed transit prefix 10.12.0.0/30 into Area 1 instead of Area 0—isolating all remote branch networks.',
        objective: 'On r2, remove `passive-interface eth0`, move 10.12.0.0/30 from Area 1 into Area 0, enable `passive-interface eth1` (user LAN), and confirm OSPF FULL adjacency plus h1 -> srv reachability.',
        ticket: {
          id: 'CCNP-ENT-017',
          from: 'Core Routing · OSPF Partition',
          priority: 'P1',
          symptom: 'show ip ospf neighbor on r1 shows no peer and branch subnet 10.22.0.0/24 disappeared from core routing tables.'
        },
        diagnose: {
          q: 'Which two OSPF misconfigurations on r2 are simultaneously preventing neighbor formation with r1?',
          options: [
            'r2 eth0 is configured as passive-interface AND assigned to Area 1 while r1 uses Area 0',
            'r1 and r2 share the same OSPF process ID',
            'OSPF cannot route /30 transit links'
          ],
          answer: 0,
          because: 'OSPF adjacencies require matching area IDs and active (non-passive) Hello transmission on the shared transit interface.'
        },
        console: 'r2',
        hints: [
          'Inspect `show running-config` and `show ip ospf interface brief` on r2.',
          'In `router ospf 10` on r2: `no passive-interface eth0`, `no network 10.12.0.0 0.0.0.3 area 1`, `network 10.12.0.0 0.0.0.3 area 0`.',
          'Also mark user LAN `passive-interface eth1` cleanly.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.11.0.10', 24, '10.11.0.1'),
            srv: SRV('srv', '10.22.0.10', 24, '10.22.0.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.11.0.1', 24, { ospf: '0' }), eth1: iface('10.12.0.1', 30, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.11.0.0'), wildcard: ip('0.0.0.255'), area: '0' },
                  { address: ip('10.12.0.0'), wildcard: ip('0.0.0.3'), area: '0' }
                ]
              }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.12.0.2', 30, { ospf: '1' }), eth1: iface('10.22.0.1', 24, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.12.0.0'), wildcard: ip('0.0.0.3'), area: '1' },
                  { address: ip('10.22.0.0'), wildcard: ip('0.0.0.255'), area: '0' }
                ]
              }
            },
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
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'ospf_route', dev: 'r1', cidr: '10.22.0.0/24' },
          { type: 'ospf_route', dev: 'r2', cidr: '10.11.0.0/24' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 10'],
          ['r2', 'no passive-interface eth0'], ['r2', 'passive-interface eth1'],
          ['r2', 'no network 10.12.0.0 0.0.0.3 area 1'],
          ['r2', 'network 10.12.0.0 0.0.0.3 area 0'], ['r2', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-bgp-hijack-filter',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bgp-routing","route-policy"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Filter leaked bogon/partner prefix via inbound eBGP policy',
        story: 'BGP Route Leak Incident Report: upstream transit peer isp (AS 65200) mistakenly leaked internal test range 172.31.99.0/24 alongside legitimate SaaS block 192.0.2.0/24 into enterprise router edge (AS 65100), violating RPKI/prefix hygiene.',
        objective: 'Create inbound prefix-list `ISP-IN` on edge permitting `192.0.2.0/24` and denying `172.31.99.0/24`, attach it inbound to peer `203.0.113.1`, and confirm `172.31.99.0/24` is filtered while SaaS reachability holds.',
        ticket: {
          id: 'CCNP-ENT-018',
          from: 'WAN Security · BGP Route Hygiene',
          priority: 'P1',
          symptom: 'edge BGP table shows leaked RFC 1918 prefix 172.31.99.0/24 received from external peer 203.0.113.1.'
        },
        diagnose: {
          q: 'How should edge protect its internal routing table from peer prefix leaks while keeping legitimate SaaS routes?',
          options: [
            'Attach an inbound BGP prefix-list on neighbor 203.0.113.1 that denies 172.31.99.0/24 and permits 192.0.2.0/24',
            'Shut down eth0 facing internal users',
            'Advertise 0.0.0.0/0 outward without filtering inbound updates'
          ],
          answer: 0,
          because: 'Strict inbound per-neighbor prefix-lists drop leaked bogons/internal prefixes before they pollute the enterprise BGP RIB and forwarding table.'
        },
        console: 'edge',
        hints: ["Inspect `show ip bgp` on edge to observe both 172.31.99.0/24 and 192.0.2.0/24.", "Run `ip prefix-list ISP-IN seq 10 deny 172.31.99.0/24` and `ip prefix-list ISP-IN seq 20 permit 192.0.2.0/24`.", "Under `router bgp 65100`, attach it with `neighbor 203.0.113.1 prefix-list ISP-IN in` and re-check `show ip bgp`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.90.1.10', 24, '10.90.1.1'),
            saas: SRV('saas', '192.0.2.10', 24, '192.0.2.1', { 443: 'https' }),
            edge: Object.assign(R('edge', 'router', { eth0: iface('10.90.1.1', 24), eth1: iface('203.0.113.2', 30) }), {
              bgp: { asn: 65100, neighbors: [{ ip: ip('203.0.113.1'), remoteAs: 65200 }], networks: ['10.90.1.0/24'], prefixLists: {} }
            }),
            isp: Object.assign(R('isp', 'router', { eth0: iface('203.0.113.1', 30), eth1: iface('192.0.2.1', 24) }, [{ dest: ip('172.31.99.0'), mask: 24, via: ip('192.0.2.10') }]), {
              bgp: { asn: 65200, neighbors: [{ ip: ip('203.0.113.2'), remoteAs: 65100 }], networks: ['192.0.2.0/24', '172.31.99.0/24'], prefixLists: {} }
            })
          },
          links: [
            L('h1', 'eth0', 'edge', 'eth0'),
            L('edge', 'eth1', 'isp', 'eth0'),
            L('isp', 'eth1', 'saas', 'eth0')
          ]
        }),
        success: [
          { type: 'bgp_session', dev: 'edge', peer: 'isp' },
          { type: 'bgp_route', dev: 'edge', cidr: '192.0.2.0/24' },
          { type: 'bgp_route_absent', dev: 'edge', cidr: '172.31.99.0/24' },
          { type: 'reachable', a: 'h1', b: 'saas' }
        ],
        solution: [
      ['edge', "enable"],
      ['edge', "configure terminal"],
      ['edge', "ip prefix-list ISP-IN seq 10 deny 172.31.99.0/24"],
      ['edge', "ip prefix-list ISP-IN seq 20 permit 192.0.2.0/24"],
      ['edge', "router bgp 65100"],
      ['edge', "neighbor 203.0.113.1 prefix-list ISP-IN in"],
      ['edge', "end"],
      ['h1', "ping saas"]
    ]
      },

      {
        id: 'ccnp-ent-dhcp-exhaustion-relay',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["dhcp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['300-410 ENARSI'],
        title: 'Recover branch from DHCP pool starvation & stale relay IP',
        story: 'Branch DHCP Starvation Postmortem: clients in 10.82.1.0/24 dropped to APIPA after two compounding mistakes—r1 eth0 holds an obsolete `ip helper-address 10.82.2.99` and core DHCP server r2 mistakenly excluded the entire `10.82.1.1 10.82.1.254` block.',
        objective: 'Point r1 eth0 `ip helper-address` to `10.82.2.1`, remove the full-subnet exclusion on r2 (leaving `.1 - .9` reserved), renew `h1` with `dhclient eth0`, and verify lease, DNS lookup, and app reachability.',
        ticket: {
          id: 'CCNP-ENT-019',
          from: 'Infrastructure Services · DHCP Outage',
          priority: 'P1',
          symptom: 'Workstations receive no DHCP offers and central DHCP bindings stay empty.'
        },
        diagnose: {
          q: 'Why does renewing h1 fail even before the subnet reaches 250 hosts?',
          options: [
            'r1 relays requests to non-existent 10.82.2.99 AND r2 excluded 10.82.1.1–10.82.1.254, exhausting every assignable lease',
            'DHCP relays require BGP peering with workstations',
            'Excluded ranges only affect IPv6 hosts'
          ],
          answer: 0,
          because: 'Both the relay target IP on r1 and available un-excluded lease capacity in the r2 DHCP pool must be accurate for DORA exchanges to succeed.'
        },
        console: 'r1',
        hints: [
          'Run `show running-config` and `show ip dhcp pool` on r1 and r2.',
          'On r1 `interface eth0`: `ip helper-address 10.82.2.1`. On r2: `no ip dhcp excluded-address 10.82.1.1 10.82.1.254`, then `ip dhcp excluded-address 10.82.1.1 10.82.1.9`.',
          'Run `dhclient eth0` on `h1` and verify `ping app`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', null, 24),
            app: Object.assign(SRV('app', '10.82.2.10', 24, '10.82.2.1', { 443: 'https', 53: 'dns' }), { dns: { 'portal.branch.local': ip('10.82.2.10') } }),
            r1: R('r1', 'router', { eth0: iface('10.82.1.1', 24, { helperAddress: ip('10.82.2.99') }), eth1: iface('10.82.12.1', 30) }, [{ dest: ip('10.82.2.0'), mask: 24, via: ip('10.82.12.2') }]),
            r2: Object.assign(R('r2', 'router', { eth0: iface('10.82.12.2', 30), eth1: iface('10.82.2.1', 24) }, [{ dest: ip('10.82.1.0'), mask: 24, via: ip('10.82.12.1') }]), {
              services: { 67: 'dhcp' },
              dhcp: {
                name: 'BRANCH',
                network: { net: ip('10.82.1.0'), prefix: 24 },
                defaultRouter: ip('10.82.1.1'),
                dnsServer: ip('10.82.2.10'),
                excluded: [{ start: ip('10.82.1.1'), end: ip('10.82.1.254') }],
                bindings: {}
              }
            }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth0'),
            L('app', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'dhcp_lease', dev: 'h1', iface: 'eth0', cidr: '10.82.1.0/24' },
          { type: 'resolves', dev: 'h1', name: 'portal.branch.local', ip: '10.82.2.10' },
          { type: 'reachable', a: 'h1', b: 'app' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'],
          ['r1', 'ip helper-address 10.82.2.1'], ['r1', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'],
          ['r2', 'no ip dhcp excluded-address 10.82.1.1 10.82.1.254'],
          ['r2', 'ip dhcp excluded-address 10.82.1.1 10.82.1.9'], ['r2', 'end'],
          ['h1', 'dhclient eth0'], ['h1', 'ping app']
        ]
      },

      {
        id: 'ccnp-ent-automation-cicd-rollback',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":null,"objectives":[]},"supplementary":true},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 6.0 Automation and Artificial Intelligence',
        domain: '6.0 Automation and Artificial Intelligence',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Remediate failed CI/CD NetOps pipeline drift on core router',
        story: 'Real-world NetOps Pipeline Postmortem: an automated template push partially ran against r1 before timing out—leaving eth1 shutdown, OSPF transit missing, and assurance telemetry pointed at stale host 10.85.2.99. Roll forward the idempotent golden intent manually to restore operations.',
        objective: 'Bring up r1 eth1 (`no shutdown`), align OSPF area 0 transit (`10.85.12.0/30`), point NTP and Syslog (`trap informational`) on r1 to assurance server `10.85.2.10`, save config (`write memory`), and verify end-to-end reachability.',
        ticket: {
          id: 'CCNP-ENT-020',
          from: 'NetOps Automation · Drift Alert',
          priority: 'P1',
          symptom: 'CI/CD deployment left r1 partially configured with downed WAN uplink and missing OSPF/NTP/Syslog baseline.'
        },
        diagnose: {
          q: 'Why did partial playbook execution break both forwarding and telemetry on r1?',
          options: [
            'Non-atomic push disabled eth1 and replaced NTP/Syslog targets while omitting the OSPF transit network statement',
            'Writing startup-config clears OSPF neighbor tables',
            'NTP requires port-security on eth1'
          ],
          answer: 0,
          because: 'Non-transactional config pushes cause drift when interrupted mid-template; restoring the complete idempotent state requires interface recovery, routing alignment, and telemetry convergence.'
        },
        console: 'r1',
        hints: [
          'Bring r1 eth1 up (`no shutdown`) and check `show running-config` on r1.',
          'Under `router ospf 30`: add `network 10.85.12.0 0.0.0.3 area 0`.',
          'Update `no ntp server 10.85.2.99` -> `ntp server 10.85.2.10` and `no logging host 10.85.2.99` -> `logging host 10.85.2.10`, `logging trap informational`, then `write memory`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.85.1.10', 24, '10.85.1.1'),
            ops_srv: Object.assign(SRV('ops_srv', '10.85.2.10', 24, '10.85.2.1', { 123: 'ntp', 514: 'syslog', 443: 'https' }), {
              ntp: { master: true, stratum: 2 },
              syslogCollector: true
            }),
            r1: Object.assign(R('r1', 'router', { eth0: iface('10.85.1.1', 24, { ospf: '0' }), eth1: { ip: ip('10.85.12.1'), mask: 30, up: false } }), {
              ospf: {
                processId: 30, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
                networks: [{ address: ip('10.85.1.0'), wildcard: ip('0.0.0.255'), area: '0' }]
              },
              ntp: { servers: [ip('10.85.2.99')] },
              syslog: { hosts: [ip('10.85.2.99')], severity: 3, enabled: true, local: [], forwarded: 0 }
            }),
            r2: Object.assign(R('r2', 'router', { eth0: iface('10.85.2.1', 24, { ospf: '0' }), eth1: iface('10.85.12.2', 30, { ospf: '0' }) }), {
              ospf: {
                processId: 30, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.85.12.0'), wildcard: ip('0.0.0.3'), area: '0' },
                  { address: ip('10.85.2.0'), wildcard: ip('0.0.0.255'), area: '0' }
                ]
              }
            }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth1'),
            L('ops_srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'ospf_route', dev: 'r1', cidr: '10.85.2.0/24' },
          { type: 'ntp_sync', dev: 'r1' },
          { type: 'syslog_received', collector: 'ops_srv', source: 'r1' },
          { type: 'reachable', a: 'h1', b: 'ops_srv' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'interface eth1'], ['r1', 'no shutdown'], ['r1', 'exit'],
          ['r1', 'router ospf 30'], ['r1', 'network 10.85.12.0 0.0.0.3 area 0'], ['r1', 'exit'],
          ['r1', 'no ntp server 10.85.2.99'], ['r1', 'ntp server 10.85.2.10'],
          ['r1', 'no logging host 10.85.2.99'], ['r1', 'logging host 10.85.2.10'],
          ['r1', 'logging trap informational'], ['r1', 'end'], ['r1', 'write memory'],
          ['h1', 'ping ops_srv']
        ]
      },
      {
        id: 'ccnp-ent-ospf-summary-stub',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing","route-summarization"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Summarise a branch area and make it totally stubby',
        story: 'Change request: the core router r3 carries every branch /24 and the small branch router r1 carries every core prefix and external route. Summarise branch area 1 at the ABR and shrink the branch table to a single default route.',
        objective: 'On ABR r2, advertise area 1 into the backbone as 10.1.0.0/22 only (`area 1 range`), and make area 1 totally stubby (`area 1 stub no-summary` on r2, `area 1 stub` on r1). r3 must see only the /22; r1 must reach the core through an O*IA default.',
        ticket: {
          id: 'CCNP-ENT-021',
          from: 'Routing Architecture · Change Request',
          priority: 'P3',
          symptom: 'show ip route on r3 lists 10.1.0.0/24 to 10.1.3.0/24 separately; r1 holds core prefixes and E2 routes it never needs.'
        },
        diagnose: {
          q: 'Where must an OSPF inter-area summary for area 1 be configured?',
          options: [
            'On the ABR r2, with area 1 range, because only ABRs originate type-3 summaries',
            'On r1, with summary-address, because it owns the branch subnets',
            'On r3, with a static route to Null0'
          ],
          answer: 0,
          because: 'Inter-area summaries are type-3 LSAs, and only an area border router originates them; summary-address is for external routes on an ASBR.'
        },
        console: 'r2',
        hints: [
          'Compare `show ip route ospf` on r3 and r1, and `show ip ospf database` on r2.',
          'On r2 in `router ospf 1`: `area 1 range 10.1.0.0 255.255.252.0` and `area 1 stub no-summary`.',
          'Every router in area 1 must agree on the stub flag: on r1, `router ospf 1` then `area 1 stub`. no-summary is only needed on the ABR.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '10.30.0.10', 24, '10.30.0.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', {
                eth0: iface('10.1.0.1', 24, { ospf: '1' }), eth1: iface('10.0.12.1', 30, { ospf: '1' }),
                Loopback1: iface('10.1.1.1', 24, { kind: 'loopback', ospf: '1', ospfNetwork: 'point-to-point' }),
                Loopback2: iface('10.1.2.1', 24, { kind: 'loopback', ospf: '1', ospfNetwork: 'point-to-point' }),
                Loopback3: iface('10.1.3.1', 24, { kind: 'loopback', ospf: '1', ospfNetwork: 'point-to-point' }) }),
              ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '1' }] } },
            r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '1' }), eth1: iface('10.0.23.1', 30, { ospf: '0' }) }),
              ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: [], networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '1' }, { address: ip('10.0.23.0'), wildcard: ip('0.0.0.3'), area: '0' }] } },
            r3: { ...R('r3', 'router', { eth0: iface('10.0.23.2', 30, { ospf: '0' }), eth1: iface('10.30.0.1', 24, { ospf: '0' }), eth2: iface('192.168.3.1', 24) },
                [{ dest: ip('172.16.0.0'), mask: 16, via: ip('192.168.3.10') }]),
              ospf: { processId: 1, routerId: ip('3.3.3.3'), passiveInterfaces: ['eth1'], redistribute: { static: { subnets: true } },
                networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.30.0.0'), wildcard: ip('0.0.0.255'), area: '0' }] } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'route_selected', dev: 'r3', cidr: '10.1.0.0/22', code: 'O IA' },
          { type: 'route_selected', dev: 'r3', cidr: '10.1.1.0/24', absent: true },
          { type: 'route_selected', dev: 'r1', cidr: '0.0.0.0/0', code: 'O IA' },
          { type: 'route_selected', dev: 'r1', cidr: '10.30.0.0/24', absent: true },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 1'],
          ['r2', 'area 1 range 10.1.0.0 255.255.252.0'], ['r2', 'area 1 stub no-summary'], ['r2', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'router ospf 1'], ['r1', 'area 1 stub'], ['r1', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-ospf-adjacency-triage',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Triage an OSPF adjacency with three stacked faults',
        story: 'Incident: after a hardening change and a carrier MTU change, the WAN adjacency between r1 and r2 is gone. Three separate settings are wrong, and each one hides the next.',
        objective: 'Restore a FULL adjacency between r1 and r2 on the WAN link: match the hello timers, match the MD5 key (keys are case-sensitive; the standard key is Bl0ckade), and clear the MTU mismatch. Then confirm h1 reaches srv.',
        ticket: {
          id: 'CCNP-ENT-022',
          from: 'NOC · WAN Adjacency Down',
          priority: 'P1',
          symptom: 'show ip ospf neighbor on r1 is empty; the branch LAN 10.2.0.0/24 is missing from r1.'
        },
        diagnose: {
          q: 'Once the timers and keys match, the neighbor appears but stays in EXSTART. What is the cause?',
          options: [
            'The interface MTUs differ, so the database description exchange is rejected',
            'The routers use different OSPF process IDs',
            'The DR election has not finished yet'
          ],
          answer: 0,
          because: 'Hello packets do not check MTU, so the neighbor appears; the database description exchange does, so the routers stop in EXSTART/EXCHANGE.'
        },
        console: 'r1',
        hints: [
          '`show ip ospf interface eth1` on both routers shows the timers and authentication; the device log names the current failure.',
          'On r2 eth0: `no ip ospf hello-interval` and `ip ospf message-digest-key 1 md5 Bl0ckade`.',
          'r1 eth1 runs `ip mtu 1400`; remove it (`no ip mtu`) or tell OSPF to ignore it on the smaller-MTU side (`ip ospf mtu-ignore`).'
        ],
        build: () => {
          const wan = (a, extra) => iface(a, 30, { ospf: '0', ospfAuth: 'md5', ...extra });
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              srv: SRV('srv', '10.2.0.10', 24, '10.2.0.1', { 443: 'https' }),
              r1: { ...R('r1', 'router', { eth0: iface('10.1.0.1', 24, { ospf: '0' }), eth1: wan('10.0.12.1', { ospfMd5Key: { id: 1, key: 'Bl0ckade' }, mtu: 1400 }) }),
                ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }] } },
              r2: { ...R('r2', 'router', { eth0: wan('10.0.12.2', { ospfMd5Key: { id: 1, key: 'bl0ckade' }, ospfHello: 5 }), eth1: iface('10.2.0.1', 24, { ospf: '0' }) }),
                ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth1'], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }] } },
              sw1: SW2('sw1'), sw2: SW2('sw2')
            },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'route_selected', dev: 'r1', cidr: '10.2.0.0/24', code: 'O' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'interface eth0'],
          ['r2', 'no ip ospf hello-interval'], ['r2', 'ip ospf message-digest-key 1 md5 Bl0ckade'], ['r2', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth1'], ['r1', 'no ip mtu'], ['r1', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-ospf-reference-bandwidth',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Stop OSPF preferring the 100 Mbit/s backup link',
        story: 'Capacity alert: traffic between the two sites runs over the 100 Mbit/s backup circuit r1–r3 instead of the gigabit path through r2. With the default 100 Mbit/s reference bandwidth, OSPF gives both link speeds a cost of 1.',
        objective: 'Raise the OSPF reference bandwidth to 10 Gbit/s (`auto-cost reference-bandwidth 10000`) on r1, r2 and r3 so costs reflect link speed. Both directions must then use the gigabit path through r2.',
        ticket: {
          id: 'CCNP-ENT-023',
          from: 'Capacity Management',
          priority: 'P2',
          symptom: 'show ip route ospf on r1 sends 10.3.0.0/24 via 10.0.13.2 (backup circuit) and the backup link is saturated.'
        },
        diagnose: {
          q: 'Why do a gigabit link and a 100 Mbit/s link both have OSPF cost 1 here?',
          options: [
            'Cost is reference bandwidth divided by interface bandwidth, rounded down with a minimum of 1, and the default reference is 100 Mbit/s',
            'OSPF ignores bandwidth and counts hops',
            'The backup link has a lower router ID'
          ],
          answer: 0,
          because: '100 Mbit/s ÷ 1000 Mbit/s rounds up to the minimum cost of 1, the same as 100 ÷ 100. A higher reference bandwidth separates them.'
        },
        console: 'r1',
        hints: [
          '`show ip ospf interface brief` on r1 shows the cost of each link.',
          'In `router ospf 1` on every router: `auto-cost reference-bandwidth 10000`.',
          'Change it on all three routers: costs are set by the sending router, so the return path needs r3 changed too.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '10.3.0.10', 24, '10.3.0.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', { eth0: iface('10.0.12.1', 30, { ospf: '0' }), eth1: iface('10.0.13.1', 30, { ospf: '0', bandwidth: 100000 }), eth2: iface('10.1.0.1', 24, { ospf: '0' }) }),
              ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth2'], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }] } },
            r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '0' }), eth1: iface('10.0.23.1', 30, { ospf: '0' }) }),
              ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: [], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }] } },
            r3: { ...R('r3', 'router', { eth0: iface('10.0.23.2', 30, { ospf: '0' }), eth1: iface('10.0.13.2', 30, { ospf: '0', bandwidth: 100000 }), eth2: iface('10.3.0.1', 24, { ospf: '0' }) }),
              ospf: { processId: 1, routerId: ip('3.3.3.3'), passiveInterfaces: ['eth2'], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }] } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'), L('r1', 'eth1', 'r3', 'eth1'), L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth2', 'sw2', 'p2')]
        }),
        success: [
          { type: 'route_selected', dev: 'r1', cidr: '10.3.0.0/24', via: '10.0.12.2' },
          { type: 'route_selected', dev: 'r3', cidr: '10.1.0.0/24', via: '10.0.23.1' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'router ospf 1'], ['r1', 'auto-cost reference-bandwidth 10000'], ['r1', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 1'], ['r2', 'auto-cost reference-bandwidth 10000'], ['r2', 'end'],
          ['r3', 'enable'], ['r3', 'configure terminal'], ['r3', 'router ospf 1'], ['r3', 'auto-cost reference-bandwidth 10000'], ['r3', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-floating-static-backup',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["static-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["admin-distance"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Turn a backup static route into a floating static',
        story: 'Billing alert: the metered LTE backup link r1–r2 is carrying all branch traffic. A static route meant as a backup was entered with the default administrative distance, so it beats the OSPF route over the fibre link.',
        objective: 'On r1, keep the static route to 10.2.0.0/24 via the LTE next hop 10.0.99.2 but give it distance 250, so OSPF (110) is used while the fibre is up and the static takes over only when OSPF loses the route.',
        ticket: {
          id: 'CCNP-ENT-024',
          from: 'Finance · LTE Overage',
          priority: 'P2',
          symptom: 'show ip route on r1 shows S 10.2.0.0/24 [1/0] via 10.0.99.2 although the OSPF adjacency over the fibre is FULL.'
        },
        diagnose: {
          q: 'Why does the static route win although OSPF knows the same prefix?',
          options: [
            'For the same prefix the router installs the source with the lowest administrative distance: static 1 beats OSPF 110',
            'Static routes always have a longer prefix',
            'OSPF routes are only used when no static exists, whatever the distance'
          ],
          answer: 0,
          because: 'Administrative distance decides between sources for the same prefix; a floating static has a distance higher than the protocol it backs up.'
        },
        console: 'r1',
        hints: [
          '`show ip route` shows [distance/metric] for the installed route: the static (1) hides the OSPF route (110).',
          'Remove the current route with `no ip route 10.2.0.0 255.255.255.0 10.0.99.2`.',
          'Add it back with a distance: `ip route 10.2.0.0 255.255.255.0 10.0.99.2 250`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '10.2.0.10', 24, '10.2.0.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', { eth0: iface('10.1.0.1', 24, { ospf: '0' }), eth1: iface('10.0.12.1', 30, { ospf: '0' }), eth2: iface('10.0.99.1', 30) },
                [{ dest: ip('10.2.0.0'), mask: 24, via: ip('10.0.99.2') }]),
              ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.1.0.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] } },
            r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '0' }), eth1: iface('10.2.0.1', 24, { ospf: '0' }), eth2: iface('10.0.99.2', 30) },
                [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.99.1'), ad: 250 }]),
              ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth1'], networks: [{ address: ip('10.2.0.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'), L('r1', 'eth2', 'r2', 'eth2'), L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'route_selected', dev: 'r1', cidr: '10.2.0.0/24', proto: 'ospf' },
          { type: 'static_configured', dev: 'r1', cidr: '10.2.0.0/24', via: '10.0.99.2', minAd: 111 },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'no ip route 10.2.0.0 255.255.255.0 10.0.99.2'], ['r1', 'ip route 10.2.0.0 255.255.255.0 10.0.99.2 250'], ['r1', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-ospf-nssa-partner',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing","connected-to-ospf-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Convert a stub area to NSSA for a partner connection',
        story: 'Project: branch router r3 now connects a partner network and redistributes it into OSPF, but area 2 is a stub area. Stub areas cannot carry external routes, so headquarters never learns the partner network.',
        objective: 'Make area 2 a not-so-stubby area on r2 and r3 so the partner network 192.168.50.0/24 reaches r1 as an external route, and have ABR r2 originate an NSSA default route into area 2.',
        ticket: {
          id: 'CCNP-ENT-025',
          from: 'Partner Integration',
          priority: 'P2',
          symptom: 'r3 has `redistribute connected subnets`, yet show ip route on r1 has no 192.168.50.0/24.'
        },
        diagnose: {
          q: 'Which LSA type carries the partner route inside an NSSA, and who turns it into a type-5 for the rest of the domain?',
          options: [
            'Type 7 inside the NSSA, translated to type 5 by the NSSA ABR',
            'Type 3, originated by the ASBR',
            'Type 5 everywhere; NSSA only changes the metric'
          ],
          answer: 0,
          because: 'An NSSA blocks type-5 LSAs but lets its own ASBRs originate type-7 LSAs, which the ABR translates to type 5 for other areas.'
        },
        console: 'r3',
        hints: [
          '`show ip ospf` on r3 shows area 2 as a stub area; `show ip route` on r1 lacks the partner network.',
          'On r2 and r3 in `router ospf 1`: `no area 2 stub` then `area 2 nssa`.',
          'On ABR r2, `area 2 nssa default-information-originate` gives r3 an O*N2 default route.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            partner: SRV('partner', '192.168.50.10', 24, '192.168.50.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', { eth0: iface('10.1.0.1', 24, { ospf: '0' }), eth1: iface('10.0.12.1', 30, { ospf: '0' }) }),
              ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }] } },
            r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '0' }), eth1: iface('10.0.23.1', 30, { ospf: '2' }) }),
              ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: [], areas: { 2: { type: 'stub' } },
                networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.0.23.0'), wildcard: ip('0.0.0.3'), area: '2' }] } },
            r3: { ...R('r3', 'router', { eth0: iface('10.0.23.2', 30, { ospf: '2' }), eth1: iface('192.168.50.1', 24) }),
              ospf: { processId: 1, routerId: ip('3.3.3.3'), passiveInterfaces: [], areas: { 2: { type: 'stub' } }, redistribute: { connected: { subnets: true } },
                networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.3'), area: '2' }] } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'), L('partner', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'route_selected', dev: 'r1', cidr: '192.168.50.0/24', code: 'O E2' },
          { type: 'route_selected', dev: 'r3', cidr: '0.0.0.0/0', code: 'O N2' },
          { type: 'reachable', a: 'h1', b: 'partner' }
        ],
        solution: [
          ['r3', 'enable'], ['r3', 'configure terminal'], ['r3', 'router ospf 1'], ['r3', 'no area 2 stub'], ['r3', 'area 2 nssa'], ['r3', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 1'], ['r2', 'no area 2 stub'], ['r2', 'area 2 nssa default-information-originate'], ['r2', 'end'],
          ['h1', 'ping partner']
        ]
      },
      {
        id: 'ccnp-ent-ibgp-next-hop-self',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bgp-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Bring up iBGP between loopbacks and fix the next hop',
        story: 'Migration: the branch router r1 and the edge router r2 were moved to iBGP peering between loopbacks, so the session survives a link failure. The session never came up, and once it does, internet routes still will not install on r1.',
        objective: 'Bring up the iBGP session between loopbacks 1.1.1.1 (r1) and 2.2.2.2 (r2) and make r1 install the provider route 203.0.113.0/24, so h1 reaches srv.',
        ticket: {
          id: 'CCNP-ENT-026',
          from: 'Network Engineering · Migration',
          priority: 'P2',
          symptom: 'show ip bgp summary on r1 shows neighbor 2.2.2.2 Active; r1 has no route to 203.0.113.0/24.'
        },
        diagnose: {
          q: 'After the session comes up, r1 lists 203.0.113.0/24 with next hop 192.0.2.2 but does not use it. Why?',
          options: [
            'iBGP keeps the eBGP next hop, and r1 has no route to 192.0.2.2; next-hop-self on r2 fixes it',
            'iBGP routes always need a route-map before they are installed',
            'The route has a longer AS path than the default route'
          ],
          answer: 0,
          because: 'A BGP path is only usable when its next hop resolves through the routing table; routes passed over iBGP keep the external next hop unless the edge router sets next-hop-self.'
        },
        console: 'r2',
        hints: [
          '`show ip bgp neighbors 1.1.1.1` on r2 and `show ip bgp 203.0.113.0` on r1.',
          'r1 peers from Loopback0 but r2 does not: on r2, `neighbor 1.1.1.1 update-source loopback0`.',
          'Then on r2, `neighbor 1.1.1.1 next-hop-self` so r1 can resolve the next hop over OSPF.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '203.0.113.10', 24, '203.0.113.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', { eth0: iface('10.0.12.1', 24, { ospf: '0' }), eth1: iface('10.1.0.1', 24), Loopback0: iface('1.1.1.1', 32, { kind: 'loopback', ospf: '0' }) }),
              ospf: { processId: 1, passiveInterfaces: [], networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('1.1.1.1'), wildcard: ip('0.0.0.0'), area: '0' }] },
              bgp: { asn: 65001, neighbors: [{ ip: ip('2.2.2.2'), remoteAs: 65001, updateSource: 'Loopback0' }], networks: ['10.1.0.0/24'], prefixLists: {} } },
            r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 24, { ospf: '0' }), eth1: iface('192.0.2.1', 30), Loopback0: iface('2.2.2.2', 32, { kind: 'loopback', ospf: '0' }) }),
              ospf: { processId: 1, passiveInterfaces: [], networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('2.2.2.2'), wildcard: ip('0.0.0.0'), area: '0' }] },
              bgp: { asn: 65001, neighbors: [{ ip: ip('1.1.1.1'), remoteAs: 65001 }, { ip: ip('192.0.2.2'), remoteAs: 65002 }], networks: [], prefixLists: {} } },
            r3: { ...R('r3', 'router', { eth0: iface('192.0.2.2', 30), eth1: iface('203.0.113.1', 24) }),
              bgp: { asn: 65002, neighbors: [{ ip: ip('192.0.2.1'), remoteAs: 65001 }], networks: ['203.0.113.0/24'], prefixLists: {} } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'bgp_session', dev: 'r1', peer: 'r2' },
          { type: 'route_selected', dev: 'r1', cidr: '203.0.113.0/24', proto: 'bgp' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router bgp 65001'],
          ['r2', 'neighbor 1.1.1.1 update-source loopback0'], ['r2', 'neighbor 1.1.1.1 next-hop-self'], ['r2', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-bgp-dual-homed-policy',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bgp-routing","route-policy"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Steer both directions of traffic onto the preferred ISP',
        story: 'Contract change: ISP-B (AS 65003, r3) is now the primary provider and ISP-A (AS 65002, r2) the backup. Both paths are equal length, so BGP still sends traffic out through ISP-A and the internet still returns it through ISP-A.',
        objective: 'On r1 only: give routes from ISP-B local preference 200 (outbound traffic), and prepend AS 65001 twice on what you send to ISP-A (inbound traffic). r1 must reach 198.51.100.0/24 via 10.0.13.2, and r4 must reach 10.1.0.0/24 via ISP-B.',
        ticket: {
          id: 'CCNP-ENT-027',
          from: 'Network Architecture · ISP Contract',
          priority: 'P3',
          symptom: 'show ip bgp on r1 marks the path through 10.0.12.2 (ISP-A) as best for 198.51.100.0/24.'
        },
        diagnose: {
          q: 'Which attribute controls inbound traffic, entering your AS, from another AS?',
          options: [
            'AS_PATH, by prepending your own AS on the advertisements to the backup ISP',
            'Local preference set on routes received from the backup ISP',
            'Weight on the primary ISP neighbor'
          ],
          answer: 0,
          because: 'Local preference and weight only influence your own routers (outbound traffic); other ASes see your AS path, so prepending makes the backup path longer for them.'
        },
        console: 'r1',
        hints: [
          'Compare paths with `show ip bgp 198.51.100.0` on r1.',
          'Outbound: `route-map ISP-B-IN permit 10`, `set local-preference 200`, then `neighbor 10.0.13.2 route-map ISP-B-IN in`.',
          'Inbound: `route-map ISP-A-OUT permit 10`, `set as-path prepend 65001 65001`, then `neighbor 10.0.12.2 route-map ISP-A-OUT out`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '198.51.100.10', 24, '198.51.100.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', { eth0: iface('10.0.12.1', 30), eth1: iface('10.0.13.1', 30), eth2: iface('10.1.0.1', 24) }),
              bgp: { asn: 65001, neighbors: [{ ip: ip('10.0.12.2'), remoteAs: 65002 }, { ip: ip('10.0.13.2'), remoteAs: 65003 }], networks: ['10.1.0.0/24'], prefixLists: {} } },
            r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30), eth1: iface('10.0.24.1', 30) }),
              bgp: { asn: 65002, neighbors: [{ ip: ip('10.0.12.1'), remoteAs: 65001 }, { ip: ip('10.0.24.2'), remoteAs: 65004 }], networks: [], prefixLists: {} } },
            r3: { ...R('r3', 'router', { eth0: iface('10.0.13.2', 30), eth1: iface('10.0.34.1', 30) }),
              bgp: { asn: 65003, neighbors: [{ ip: ip('10.0.13.1'), remoteAs: 65001 }, { ip: ip('10.0.34.2'), remoteAs: 65004 }], networks: [], prefixLists: {} } },
            r4: { ...R('r4', 'router', { eth0: iface('10.0.24.2', 30), eth1: iface('10.0.34.2', 30), eth2: iface('198.51.100.1', 24) }),
              bgp: { asn: 65004, neighbors: [{ ip: ip('10.0.24.1'), remoteAs: 65002 }, { ip: ip('10.0.34.1'), remoteAs: 65003 }], networks: ['198.51.100.0/24'], prefixLists: {} } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('r1', 'eth1', 'r3', 'eth0'),
            L('r2', 'eth1', 'r4', 'eth0'), L('r3', 'eth1', 'r4', 'eth1'), L('srv', 'eth0', 'sw2', 'p1'), L('r4', 'eth2', 'sw2', 'p2')]
        }),
        success: [
          { type: 'route_selected', dev: 'r1', cidr: '198.51.100.0/24', via: '10.0.13.2' },
          { type: 'route_selected', dev: 'r4', cidr: '10.1.0.0/24', via: '10.0.34.1' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'route-map ISP-B-IN permit 10'], ['r1', 'set local-preference 200'], ['r1', 'exit'],
          ['r1', 'route-map ISP-A-OUT permit 10'], ['r1', 'set as-path prepend 65001 65001'], ['r1', 'exit'],
          ['r1', 'router bgp 65001'], ['r1', 'neighbor 10.0.13.2 route-map ISP-B-IN in'], ['r1', 'neighbor 10.0.12.2 route-map ISP-A-OUT out'], ['r1', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-bgp-route-reflector',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bgp-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Replace an iBGP full mesh with a route reflector',
        story: 'Design change: the two site routers c1 and c2 only peer with the core router rr, to avoid a full iBGP mesh. Neither site learns the other site\'s prefix, because iBGP routers do not pass iBGP-learned routes to other iBGP peers.',
        objective: 'Make rr a route reflector for c1 and c2 so each site learns the other site\'s LAN, and confirm h1 reaches srv.',
        ticket: {
          id: 'CCNP-ENT-028',
          from: 'Network Architecture · iBGP Redesign',
          priority: 'P3',
          symptom: 'show ip bgp on rr lists 172.16.1.0/24 and 172.16.2.0/24, but c1 and c2 only see their own prefix.'
        },
        diagnose: {
          q: 'Why does rr not pass c1\'s route to c2 today?',
          options: [
            'iBGP split horizon: a router does not advertise iBGP-learned routes to iBGP peers unless it is a route reflector',
            'c2 has a prefix-list blocking 172.16.1.0/24',
            'The routes have AS 65001 in their path and are dropped as a loop'
          ],
          answer: 0,
          because: 'iBGP relies on a full mesh to prevent loops; a route reflector relaxes the rule for its clients.'
        },
        console: 'rr',
        hints: [
          '`show ip bgp` on rr, c1 and c2.',
          'On rr in `router bgp 65001`: `neighbor 10.0.1.2 route-reflector-client` and `neighbor 10.0.2.2 route-reflector-client`.',
          'Reflected routes keep their next hop; OSPF already carries the transit subnets, so they resolve.'
        ],
        build: () => {
          const ospfAll = { processId: 1, passiveInterfaces: [], networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }] };
          return {
            devices: {
              h1: H('h1', '172.16.1.10', 24, '172.16.1.1'),
              srv: SRV('srv', '172.16.2.10', 24, '172.16.2.1', { 443: 'https' }),
              rr: { ...R('rr', 'router', { eth0: iface('10.0.1.1', 24, { ospf: '0' }), eth1: iface('10.0.2.1', 24, { ospf: '0' }) }), ospf: { ...ospfAll },
                bgp: { asn: 65001, neighbors: [{ ip: ip('10.0.1.2'), remoteAs: 65001 }, { ip: ip('10.0.2.2'), remoteAs: 65001 }], networks: [], prefixLists: {} } },
              c1: { ...R('c1', 'router', { eth0: iface('10.0.1.2', 24, { ospf: '0' }), eth1: iface('172.16.1.1', 24) }), ospf: { ...ospfAll },
                bgp: { asn: 65001, neighbors: [{ ip: ip('10.0.1.1'), remoteAs: 65001 }], networks: ['172.16.1.0/24'], prefixLists: {} } },
              c2: { ...R('c2', 'router', { eth0: iface('10.0.2.2', 24, { ospf: '0' }), eth1: iface('172.16.2.1', 24) }), ospf: { ...ospfAll },
                bgp: { asn: 65001, neighbors: [{ ip: ip('10.0.2.1'), remoteAs: 65001 }], networks: ['172.16.2.0/24'], prefixLists: {} } },
              sw1: SW2('sw1'), sw2: SW2('sw2')
            },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('c1', 'eth1', 'sw1', 'p2'), L('rr', 'eth0', 'c1', 'eth0'), L('rr', 'eth1', 'c2', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('c2', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'route_selected', dev: 'c2', cidr: '172.16.1.0/24', proto: 'bgp' },
          { type: 'route_selected', dev: 'c1', cidr: '172.16.2.0/24', proto: 'bgp' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['rr', 'enable'], ['rr', 'configure terminal'], ['rr', 'router bgp 65001'],
          ['rr', 'neighbor 10.0.1.2 route-reflector-client'], ['rr', 'neighbor 10.0.2.2 route-reflector-client'], ['rr', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-bgp-transit-leak',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bgp-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Stop a dual-homed customer from becoming a transit AS',
        story: 'Abuse report: ISP-B says traffic for ISP-A\'s customers is flowing through our AS 65001. Our edge r1 advertises everything it learns from one ISP to the other, so ISP-B prefers us as a path to ISP-A.',
        objective: 'On r1, advertise only routes that originate in AS 65001 to both ISPs, using an AS-path access-list matching an empty path (`^$`) as an outbound filter-list. Our own prefix must still reach both ISPs.',
        ticket: {
          id: 'CCNP-ENT-029',
          from: 'Security · Abuse Desk',
          priority: 'P1',
          symptom: 'show ip bgp on r3 (ISP-B) has 192.0.2.0/24 with path 65001 65002.'
        },
        diagnose: {
          q: 'Which AS path does a route originated inside your own AS have when your edge router evaluates it outbound?',
          options: [
            'An empty AS path, matched by the regex ^$; your AS is only prepended as the route leaves',
            '65001, because your own AS is always first',
            'The path of the ISP that will receive it'
          ],
          answer: 0,
          because: 'A router adds its own AS when it sends an eBGP update, so an outbound filter sees locally originated routes with an empty path.'
        },
        console: 'r1',
        hints: [
          '`show ip bgp neighbors 10.0.13.2 advertised-routes` on r1 shows what ISP-B receives.',
          'Create the filter: `ip as-path access-list 1 permit ^$`.',
          'Apply it to both ISPs under `router bgp 65001`: `neighbor 10.0.12.2 filter-list 1 out` and `neighbor 10.0.13.2 filter-list 1 out`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srvA: SRV('srvA', '192.0.2.10', 24, '192.0.2.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', { eth0: iface('10.0.12.1', 30), eth1: iface('10.0.13.1', 30), eth2: iface('10.1.0.1', 24) }),
              bgp: { asn: 65001, neighbors: [{ ip: ip('10.0.12.2'), remoteAs: 65002 }, { ip: ip('10.0.13.2'), remoteAs: 65003 }], networks: ['10.1.0.0/24'], prefixLists: {} } },
            r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30), eth1: iface('192.0.2.1', 24) }),
              bgp: { asn: 65002, neighbors: [{ ip: ip('10.0.12.1'), remoteAs: 65001 }], networks: ['192.0.2.0/24'], prefixLists: {} } },
            r3: { ...R('r3', 'router', { eth0: iface('10.0.13.2', 30), eth1: iface('198.51.100.1', 24) }),
              bgp: { asn: 65003, neighbors: [{ ip: ip('10.0.13.1'), remoteAs: 65001 }], networks: ['198.51.100.0/24'], prefixLists: {} } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('r1', 'eth1', 'r3', 'eth0'), L('srvA', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'bgp_route_absent', dev: 'r3', cidr: '192.0.2.0/24' },
          { type: 'bgp_route_absent', dev: 'r2', cidr: '198.51.100.0/24' },
          { type: 'route_selected', dev: 'r3', cidr: '10.1.0.0/24', proto: 'bgp' },
          { type: 'route_selected', dev: 'r2', cidr: '10.1.0.0/24', proto: 'bgp' },
          { type: 'reachable', a: 'h1', b: 'srvA' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip as-path access-list 1 permit ^$'],
          ['r1', 'router bgp 65001'], ['r1', 'neighbor 10.0.12.2 filter-list 1 out'], ['r1', 'neighbor 10.0.13.2 filter-list 1 out'], ['r1', 'end'],
          ['h1', 'ping srvA']
        ]
      },
      {
        id: 'ccnp-ent-eigrp-variance',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["eigrp-routing","nat-pat"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["eigrp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Load-share over an unequal-cost EIGRP path',
        story: 'Capacity request: the 100 Mbit/s direct circuit r1–r3 sits idle while all traffic to the data-centre LAN goes the long way round through r2. EIGRP can share load over unequal paths, but only over feasible successors.',
        objective: 'Confirm on r1 that the direct path to 10.3.0.0/24 is a feasible successor, then set the smallest variance that installs it alongside the successor, so r1 forwards over both paths.',
        ticket: {
          id: 'CCNP-ENT-030',
          from: 'Capacity Management',
          priority: 'P3',
          symptom: 'show ip route eigrp on r1 lists 10.3.0.0/24 only via 10.0.12.2; the r1–r3 circuit carries no traffic.'
        },
        diagnose: {
          q: 'When can EIGRP install an unequal-cost path with variance?',
          options: [
            'When the neighbor\'s reported distance is lower than the feasible distance (feasibility condition) and the path metric is within variance × FD',
            'Whenever the path metric is within variance × FD, whatever the reported distance',
            'Only when the paths have the same bandwidth'
          ],
          answer: 0,
          because: 'Variance only applies to feasible successors, so loops cannot form; the feasibility condition RD < FD guarantees the neighbor does not route back through you.'
        },
        console: 'r1',
        hints: [
          '`show ip eigrp topology` on r1 lists 10.3.0.0/24 with FD 3328, the successor via r2 and the direct path (28416/2816).',
          'The direct path\'s reported distance 2816 is below the FD 3328, so it is a feasible successor. 28416 ÷ 3328 ≈ 8.5.',
          'In `router eigrp 100` on r1: `variance 9`.'
        ],
        build: () => {
          const eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              srv: SRV('srv', '10.3.0.10', 24, '10.3.0.1', { 443: 'https' }),
              r1: { ...R('r1', 'router', { eth0: iface('10.0.12.1', 24), eth1: iface('10.0.13.1', 24, { bandwidth: 100000, eigrpDelay: 10 }), eth2: iface('10.1.0.1', 24) }), eigrp: { ...eigrp } },
              r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 24), eth1: iface('10.0.23.2', 24) }), eigrp: { ...eigrp } },
              r3: { ...R('r3', 'router', { eth0: iface('10.0.13.3', 24, { bandwidth: 100000, eigrpDelay: 10 }), eth1: iface('10.0.23.3', 24), eth2: iface('10.3.0.1', 24) }), eigrp: { ...eigrp } },
              sw1: SW2('sw1'), sw2: SW2('sw2')
            },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('r1', 'eth1', 'r3', 'eth0'), L('r2', 'eth1', 'r3', 'eth1'), L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth2', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'route_selected', dev: 'r1', cidr: '10.3.0.0/24', via: '10.0.12.2' },
          { type: 'route_selected', dev: 'r1', cidr: '10.3.0.0/24', via: '10.0.13.3' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'show ip eigrp topology'], ['r1', 'configure terminal'], ['r1', 'router eigrp 100'], ['r1', 'variance 9'], ['r1', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-eigrp-stub-spokes',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["eigrp-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["eigrp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Stop branch routers acting as transit with EIGRP stub',
        story: 'Incident review: while the hub–branch3 circuit was down for maintenance, headquarters traffic for branch 3 flowed through branch 2 over the slow inter-branch backup link and saturated it. Branch routers must never be transit paths for the hub.',
        objective: 'Configure both branch routers r2 and r3 as EIGRP stub routers advertising connected and summary routes, so the hub no longer reaches branch 3 through branch 2 while keeping its route to branch 2.',
        ticket: {
          id: 'CCNP-ENT-031',
          from: 'Problem Management',
          priority: 'P2',
          symptom: 'With r3 eth0 shut for maintenance, show ip route on the hub r1 reaches 10.3.0.0/24 via r2 (10.0.12.2).'
        },
        diagnose: {
          q: 'What does eigrp stub (connected, summary) change on a branch router?',
          options: [
            'It advertises only its connected and summary routes, so neighbors never learn transit paths through it, and the hub does not query it',
            'It stops the branch from learning any routes from the hub',
            'It turns off EIGRP on the backup link'
          ],
          answer: 0,
          because: 'A stub router still receives routes; it just does not advertise routes it learned from other neighbors, and neighbors do not send it queries.'
        },
        console: 'r2',
        hints: [
          '`show ip route eigrp` on r1 shows how the hub reaches 10.3.0.0/24 today.',
          'On r2 and r3, in `router eigrp 100`: `eigrp stub` (the default is connected summary).',
          'Branch 3 becomes unreachable from the hub until its circuit returns; that is the intended behaviour.'
        ],
        build: () => {
          const eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              srv: SRV('srv', '10.2.0.10', 24, '10.2.0.1', { 443: 'https' }),
              r1: { ...R('r1', 'router', { eth0: iface('10.0.12.1', 24), eth1: iface('10.0.13.1', 24), eth2: iface('10.1.0.1', 24) }), eigrp: { ...eigrp } },
              r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 24), eth1: iface('10.0.23.2', 24, { bandwidth: 2000 }), eth2: iface('10.2.0.1', 24) }), eigrp: { ...eigrp } },
              r3: { ...R('r3', 'router', { eth0: { ...iface('10.0.13.3', 24), up: false }, eth1: iface('10.0.23.3', 24, { bandwidth: 2000 }), eth2: iface('10.3.0.1', 24) }), eigrp: { ...eigrp } },
              sw1: SW2('sw1'), sw2: SW2('sw2')
            },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('r1', 'eth1', 'r3', 'eth0'), L('r2', 'eth1', 'r3', 'eth1'), L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth2', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'route_selected', dev: 'r1', cidr: '10.3.0.0/24', absent: true },
          { type: 'route_selected', dev: 'r1', cidr: '10.2.0.0/24', proto: 'eigrp' },
          { type: 'route_selected', dev: 'r2', cidr: '10.1.0.0/24', proto: 'eigrp' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router eigrp 100'], ['r2', 'eigrp stub'], ['r2', 'end'],
          ['r3', 'enable'], ['r3', 'configure terminal'], ['r3', 'router eigrp 100'], ['r3', 'eigrp stub'], ['r3', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-eigrp-auto-summary',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["eigrp-auto-summarization","route-summarization"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Restore classful EIGRP automatic summarisation',
        story: 'A branch migration moved the EIGRP domain from 10.0.0.0/8 onto a 172.16.12.0/24 transit link. The core now receives every branch subnet separately, although the design requires a single classful summary across that major-network boundary.',
        objective: 'On r2, enable classic EIGRP automatic summarisation in AS 100. Verify that r1 learns 10.0.0.0/8 instead of the individual 10.2.1.0/24 and 10.3.1.0/24 routes, and confirm both branch services remain reachable.',
        ticket: {
          id: 'CCNP-ENT-070',
          from: 'Routing Architecture · Route Table Optimisation',
          priority: 'P2',
          symptom: 'show ip route eigrp on r1 lists multiple 10.x branch prefixes across a 172.16.x transit network instead of the approved classful summary.'
        },
        diagnose: {
          q: 'Why does classic EIGRP automatic summarisation create a 10.0.0.0/8 summary on r2?',
          options: [
            'The 10.x component routes are advertised across an interface in a different classful major network, 172.16.0.0/16',
            'EIGRP always summarises every route to /8 regardless of the outgoing interface',
            'The neighbor has a lower administrative distance and requests a summary'
          ],
          answer: 0,
          because: 'Classic EIGRP automatic summarisation applies at classful major-network boundaries. The 10.x component routes cross the 172.16.x transit boundary, so r2 advertises their classful 10.0.0.0/8 summary.'
        },
        console: 'r2',
        hints: [
          'Compare `show ip route eigrp` on r1 before and after the change; the current table contains the specific 10.2.1.0/24 and 10.3.1.0/24 routes.',
          'The transit interface is in 172.16.0.0/16 while both branch LANs belong to 10.0.0.0/8.',
          'On r2: `router eigrp 100`, then `auto-summary`. Verify with `show ip protocols` and `show ip route eigrp` on r1.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '192.0.2.10', 24, '192.0.2.1'),
            srv1: SRV('srv1', '10.2.1.10', 24, '10.2.1.1', { 443: 'https' }),
            srv2: SRV('srv2', '10.3.1.10', 24, '10.3.1.1', { 443: 'https' }),
            r1: { ...R('r1', 'router', { eth0: iface('172.16.12.1', 24), eth1: iface('192.0.2.1', 24) }),
              eigrp: { asn: 100, networks: [{ address: ip('172.16.0.0'), wildcard: ip('0.0.255.255') }, { address: ip('192.0.2.0'), wildcard: ip('0.0.0.255') }] } },
            r2: { ...R('r2', 'router', { eth0: iface('172.16.12.2', 24), eth1: iface('10.2.1.1', 24), eth2: iface('10.3.1.1', 24) }),
              eigrp: { asn: 100, networks: [{ address: ip('172.16.0.0'), wildcard: ip('0.0.255.255') }, { address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] } },
            sw1: SW2('sw1'),
            sw2: SW2('sw2'),
            sw3: SW2('sw3')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'),
            L('r1', 'eth0', 'r2', 'eth0'),
            L('srv1', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2'),
            L('srv2', 'eth0', 'sw3', 'p1'), L('r2', 'eth2', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'route_selected', dev: 'r1', cidr: '10.0.0.0/8', code: 'D' },
          { type: 'route_selected', dev: 'r1', cidr: '10.2.1.0/24', absent: true },
          { type: 'route_selected', dev: 'r1', cidr: '10.3.1.0/24', absent: true },
          { type: 'reachable', a: 'h1', b: 'srv1' },
          { type: 'reachable', a: 'h1', b: 'srv2' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router eigrp 100'],
          ['r2', 'auto-summary'], ['r2', 'end'],
          ['r1', 'enable'], ['r1', 'show ip route eigrp'],
          ['h1', 'ping srv1'], ['h1', 'ping srv2']
        ]
      },
      {
        id: 'ccnp-ent-eigrp-auth-summary',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["eigrp-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["eigrp-routing","route-summarization"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Restore EIGRP authentication and summarise a branch',
        story: 'Change follow-up: after EIGRP MD5 authentication was rolled out, branch router r2 lost its neighbor. The same change was supposed to summarise the four branch LANs 10.20.0.0–10.20.3.0/24 toward the core.',
        objective: 'Fix the authentication so r1 and r2 become EIGRP neighbors again (the agreed key is key 1, key-string Br4nch-Key), then summarise the branch LANs as 10.20.0.0/22 on r2\'s uplink so r1 holds only the summary.',
        ticket: {
          id: 'CCNP-ENT-032',
          from: 'Change Management · Post-Implementation Review',
          priority: 'P1',
          symptom: 'show ip eigrp neighbors on r1 is empty; the device log reports an authentication mismatch with r2.'
        },
        diagnose: {
          q: 'What must match for two EIGRP routers using MD5 to become neighbors?',
          options: [
            'The AS number, the primary subnet, the K values and the key (key ID and key string)',
            'The hello and hold timers',
            'The router IDs'
          ],
          answer: 0,
          because: 'EIGRP timers do not need to match; authentication keys, K values, AS number and subnet do.'
        },
        console: 'r2',
        hints: [
          '`show running-config` on both routers: compare the key chain key strings (they are case-sensitive).',
          'On r2: `key chain EIGRP`, `key 1`, `key-string Br4nch-Key`.',
          'On r2 eth0: `ip summary-address eigrp 100 10.20.0.0 255.255.252.0`.'
        ],
        build: () => {
          const eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          const auth = { eigrpAuthMode: 'md5', eigrpAuthAsn: 100, eigrpKeyChain: 'EIGRP', eigrpKeyChainAsn: 100 };
          const lan = (a) => iface(a, 24, { kind: 'loopback' });
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              srv: SRV('srv', '10.20.0.10', 24, '10.20.0.1', { 443: 'https' }),
              r1: { ...R('r1', 'router', { eth0: iface('10.0.12.1', 30, auth), eth1: iface('10.1.0.1', 24) }), eigrp: { ...eigrp },
                keyChains: { EIGRP: { keys: { 1: { string: 'Br4nch-Key' } } } } },
              r2: { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, auth), eth1: iface('10.20.0.1', 24), Loopback1: lan('10.20.1.1'), Loopback2: lan('10.20.2.1'), Loopback3: lan('10.20.3.1') }),
                eigrp: { ...eigrp }, keyChains: { EIGRP: { keys: { 1: { string: 'br4nch-key' } } } } },
              sw1: SW2('sw1'), sw2: SW2('sw2')
            },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'route_selected', dev: 'r1', cidr: '10.20.0.0/22', code: 'D' },
          { type: 'route_selected', dev: 'r1', cidr: '10.20.1.0/24', absent: true },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'key chain EIGRP'], ['r2', 'key 1'], ['r2', 'key-string Br4nch-Key'], ['r2', 'exit'], ['r2', 'exit'],
          ['r2', 'interface eth0'], ['r2', 'ip summary-address eigrp 100 10.20.0.0 255.255.252.0'], ['r2', 'end'],
          ['h1', 'ping srv']
        ]
      },
      {
        id: 'ccnp-ent-l3-switch-intervlan',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["vlan-trunking"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Turn an access switch into the inter-VLAN router',
        story: 'Refresh project: the old router-on-a-stick is gone and distribution switch dsw1 must route between the user VLAN 10 and the server VLAN 20 itself. The SVIs were pre-staged by a script, but nothing routes.',
        objective: 'Make dsw1 route between VLAN 10 and VLAN 20 with its SVIs (10.10.0.1 and 10.20.0.1), so h1 reaches srv.',
        ticket: {
          id: 'CCNP-ENT-033',
          from: 'Infrastructure Refresh',
          priority: 'P2',
          symptom: 'h1 cannot ping its gateway 10.10.0.1; show ip interface brief on dsw1 lists Vlan10 and Vlan20 as administratively down.'
        },
        diagnose: {
          q: 'Which two things does a Catalyst switch need before it routes between its SVIs?',
          options: [
            'The SVIs must be up (no shutdown, VLAN with an active port), and ip routing must be enabled globally',
            'A router-on-a-stick trunk and subinterfaces',
            'A routing protocol such as OSPF on every SVI'
          ],
          answer: 0,
          because: 'Connected SVIs are routed as soon as IP routing is on; a dynamic routing protocol is only needed to reach networks the switch is not attached to.'
        },
        console: 'dsw1',
        hints: [
          '`show ip interface brief` and `show ip route` on dsw1.',
          'Bring the SVIs up: `interface vlan 10` then `no shutdown`, and the same for VLAN 20.',
          'Enable routing between them: `ip routing` in global configuration.'
        ],
        build: () => {
          const s = SW('dsw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 20 }], { vlans: [1, 10, 20] });
          s.ifaces.Vlan10 = { kind: 'svi', vlan: 10, ip: ip('10.10.0.1'), mask: 24, up: false };
          s.ifaces.Vlan20 = { kind: 'svi', vlan: 20, ip: ip('10.20.0.1'), mask: 24, up: false };
          return {
            devices: { h1: H('h1', '10.10.0.10', 24, '10.10.0.1'), srv: SRV('srv', '10.20.0.10', 24, '10.20.0.1', { 443: 'https' }), dsw1: s },
            links: [L('h1', 'eth0', 'dsw1', 'p1'), L('srv', 'eth0', 'dsw1', 'p2')]
          };
        },
        success: [
          { type: 'reachable', a: 'h1', b: 'srv' },
          { type: 'reachable', a: 'srv', b: 'h1' }
        ],
        solution: [
          ['dsw1', 'enable'], ['dsw1', 'configure terminal'], ['dsw1', 'interface vlan 10'], ['dsw1', 'no shutdown'], ['dsw1', 'interface vlan 20'], ['dsw1', 'no shutdown'],
          ['dsw1', 'exit'], ['dsw1', 'ip routing'], ['dsw1', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-dtp-trunk',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["vlan-trunking"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Fix an inter-switch link that never became a trunk',
        story: 'New closet: the link between sw1 and sw2 was left with both ends in dynamic auto. The voice VLAN 20 phones on sw2 cannot reach the call server on sw1, although VLAN 1 traffic crosses the link.',
        objective: 'Make the sw1–sw2 link (port p4 on both) a trunk without negotiation: set it to trunk on both sides and turn DTP off with nonegotiate. Then confirm phone reaches callmgr in VLAN 20.',
        ticket: {
          id: 'CCNP-ENT-034',
          from: 'Voice Team',
          priority: 'P2',
          symptom: 'show interfaces p4 switchport on sw1: Administrative Mode: dynamic auto, Operational Mode: static access.'
        },
        diagnose: {
          q: 'Why did two ports in dynamic auto not form a trunk?',
          options: [
            'dynamic auto only answers DTP; it never asks, so two auto ports both wait and stay access ports',
            'DTP requires matching VTP passwords',
            'Trunks need the same native VLAN before DTP runs'
          ],
          answer: 0,
          because: 'A trunk forms when one side is trunk or dynamic desirable; auto + auto stays access. Hardening practice is to set trunk explicitly and disable DTP.'
        },
        console: 'sw1',
        hints: [
          '`show interfaces p4 switchport` on both switches.',
          'On p4 of each switch: `switchport mode trunk`.',
          'Then `switchport nonegotiate` on both ends so DTP is not sent at all.'
        ],
        build: () => {
          const a = SW('sw1', [{ n: 'p1', v: 20 }, { n: 'p4' }], { vlans: [1, 20] });
          const b = SW('sw2', [{ n: 'p1', v: 20 }, { n: 'p4' }], { vlans: [1, 20] });
          a.ifaces.p4.dtp = 'auto'; b.ifaces.p4.dtp = 'auto';
          return {
            devices: { callmgr: SRV('callmgr', '10.20.0.10', 24, null, { 5060: 'sip' }), phone: H('phone', '10.20.0.50', 24), sw1: a, sw2: b },
            links: [L('callmgr', 'eth0', 'sw1', 'p1'), L('phone', 'eth0', 'sw2', 'p1'), L('sw1', 'p4', 'sw2', 'p4')]
          };
        },
        success: [
          { type: 'reachable', a: 'phone', b: 'callmgr' },
          { type: 'reachable', a: 'callmgr', b: 'phone' }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'interface p4'], ['sw1', 'switchport mode trunk'], ['sw1', 'switchport nonegotiate'], ['sw1', 'end'],
          ['sw2', 'enable'], ['sw2', 'configure terminal'], ['sw2', 'interface p4'], ['sw2', 'switchport mode trunk'], ['sw2', 'switchport nonegotiate'], ['sw2', 'end'],
          ['phone', 'ping callmgr']
        ]
      },

      {
        id: 'ccnp-ent-root-guard',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["spanning-tree"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Protect the root bridge with root guard',
        story: 'Incident: a test switch in the lab, configured with bridge priority 0, was patched into access switch acc on port p2. It became the spanning-tree root for VLAN 1 and pulled the tree through the lab.',
        objective: 'Keep the core switch as root bridge for VLAN 1 by enabling root guard on acc port p2, the port facing the lab, and confirm the lab port is blocked as root-inconsistent while h1 still reaches srv.',
        ticket: {
          id: 'CCNP-ENT-035',
          from: 'Network Operations',
          priority: 'P1',
          symptom: 'show spanning-tree on acc names labsw as the root bridge for VLAN 1.'
        },
        diagnose: {
          q: 'What does root guard do when a superior BPDU arrives on a guarded port?',
          options: [
            'It puts the port into the root-inconsistent (blocking) state until superior BPDUs stop, so the existing root stays',
            'It err-disables the port permanently',
            'It lowers the local bridge priority to win the election'
          ],
          answer: 0,
          because: 'Root guard stops a port from ever becoming a root port; the port recovers by itself once the superior BPDUs stop.'
        },
        console: 'acc',
        hints: [
          '`show spanning-tree` on acc shows which switch is root and through which port.',
          'On acc: `interface p2`, then `spanning-tree guard root`.',
          'Verify with `show spanning-tree inconsistentports`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24), srv: SRV('srv', '10.1.0.20', 24, null, { 443: 'https' }),
            core: SW('core', [{ n: 'p1' }, { n: 'p3' }], { stpPriority: 4096 }),
            acc: SW('acc', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            labsw: SW('labsw', [{ n: 'p1' }], { stpPriority: 0 })
          },
          links: [L('core', 'p1', 'acc', 'p1'), L('acc', 'p2', 'labsw', 'p1'), L('h1', 'eth0', 'acc', 'p3'), L('srv', 'eth0', 'core', 'p3')]
        }),
        success: [
          { type: 'stp_root', dev: 'acc', vlan: 1, root: 'core' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['acc', 'enable'], ['acc', 'configure terminal'], ['acc', 'interface p2'], ['acc', 'spanning-tree guard root'], ['acc', 'end'],
          ['acc', 'show spanning-tree inconsistentports'], ['h1', 'ping srv']
        ]
      },
      {
        id: 'ccnp-ent-ip-sla-failover',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["ip-sla"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["ip-sla"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Fail over to the backup ISP when the primary breaks upstream',
        story: 'Outage review: ISP-A\'s upstream link failed but the circuit to our router stayed up, so r1 kept sending all traffic to ISP-A. A floating static to ISP-B exists, but nothing told r1 the primary path was dead.',
        objective: 'On r1, probe ISP-A\'s upstream address 192.0.2.2 with IP SLA 1 (icmp-echo, source eth0) pinned through ISP-A with a host route, track it as track 1, and tie the primary default route to track 1 so r1 fails over to ISP-B and h1 reaches srv.',
        ticket: {
          id: 'CCNP-ENT-036',
          from: 'Network Operations · Outage Review',
          priority: 'P1',
          symptom: 'show ip route on r1 still uses 10.0.1.2 (ISP-A) as gateway of last resort; h1 cannot reach srv.'
        },
        diagnose: {
          q: 'Why did tracking the interface line protocol not help here?',
          options: [
            'The failure was beyond the ISP-A circuit, which stayed up; only an end-to-end probe such as IP SLA sees it',
            'Static routes cannot be tracked',
            'The backup route had a lower distance than the primary'
          ],
          answer: 0,
          because: 'Line-protocol tracking only sees the local link. An SLA probe tests the path through the provider, and the tracked route is withdrawn when the probe fails.'
        },
        console: 'r1',
        hints: [
          'Pin the probe to ISP-A: `ip route 192.0.2.2 255.255.255.255 10.0.1.2`. Otherwise the probe could follow the backup route and keep succeeding.',
          '`ip sla 1`, `icmp-echo 192.0.2.2 source-interface eth0`, `exit`, `ip sla schedule 1 life forever start-time now`, then `track 1 ip sla 1 reachability`.',
          'Replace the primary: `no ip route 0.0.0.0 0.0.0.0 10.0.1.2`, then `ip route 0.0.0.0 0.0.0.0 10.0.1.2 track 1`. Verify with `show track` and `show ip route`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '203.0.113.10', 24, '203.0.113.1', { 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.0.1.1', 30), eth1: iface('10.0.2.1', 30), eth2: iface('10.1.0.1', 24) },
              [{ dest: 0, mask: 0, via: ip('10.0.1.2') }, { dest: 0, mask: 0, via: ip('10.0.2.2'), ad: 10 }]),
            ispA: R('ispA', 'router', { eth0: iface('10.0.1.2', 30), eth1: { ...iface('192.0.2.1', 30), up: false } },
              [{ dest: 0, mask: 0, via: ip('192.0.2.2') }, { dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.1.1') }]),
            ispB: R('ispB', 'router', { eth0: iface('10.0.2.2', 30), eth1: iface('192.0.2.5', 30) },
              [{ dest: 0, mask: 0, via: ip('192.0.2.6') }, { dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.2.1') }]),
            inet: R('inet', 'router', { eth0: iface('192.0.2.2', 30), eth1: iface('192.0.2.6', 30), eth2: iface('203.0.113.1', 24) },
              [{ dest: ip('10.1.0.0'), mask: 24, via: ip('192.0.2.1') }, { dest: ip('10.1.0.0'), mask: 24, via: ip('192.0.2.5') }]),
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'), L('r1', 'eth0', 'ispA', 'eth0'), L('r1', 'eth1', 'ispB', 'eth0'),
            L('ispA', 'eth1', 'inet', 'eth0'), L('ispB', 'eth1', 'inet', 'eth1'), L('srv', 'eth0', 'sw2', 'p1'), L('inet', 'eth2', 'sw2', 'p2')]
        }),
        success: [
          { type: 'track_state', dev: 'r1', track: 1, up: false },
          { type: 'static_configured', dev: 'r1', cidr: '0.0.0.0/0', via: '10.0.1.2' },
          { type: 'route_selected', dev: 'r1', cidr: '0.0.0.0/0', via: '10.0.2.2' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip route 192.0.2.2 255.255.255.255 10.0.1.2'],
          ['r1', 'ip sla 1'], ['r1', 'icmp-echo 192.0.2.2 source-interface eth0'], ['r1', 'exit'], ['r1', 'ip sla schedule 1 life forever start-time now'],
          ['r1', 'track 1 ip sla 1 reachability'], ['r1', 'exit'],
          ['r1', 'no ip route 0.0.0.0 0.0.0.0 10.0.1.2'], ['r1', 'ip route 0.0.0.0 0.0.0.0 10.0.1.2 track 1'], ['r1', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-pbr-guest',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["route-policy"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["policy-based-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Send guest Wi-Fi traffic out the cheap ISP with PBR',
        story: 'Policy: guest Wi-Fi (10.2.0.0/24) must leave through the low-cost ISP-B link, while staff (10.3.0.0/24) keep using ISP-A through the normal default route.',
        objective: 'On r1, create ACL GUEST matching 10.2.0.0/24, a route-map GUEST-PBR that matches it and sets next hop 10.0.2.2, and apply it with ip policy on the guest interface eth2. Guest traffic must reach srv through ispB; staff traffic stays on ispA.',
        ticket: {
          id: 'CCNP-ENT-037',
          from: 'IT Policy',
          priority: 'P3',
          symptom: 'Guest traffic currently follows the default route through ispA.'
        },
        diagnose: {
          q: 'Where must a PBR route-map be applied to steer a subnet\'s traffic?',
          options: [
            'With ip policy route-map on the interface where that traffic enters the router',
            'On the outgoing interface toward the ISP',
            'Under router ospf with distribute-list'
          ],
          answer: 0,
          because: 'Policy routing is evaluated on ingress, before the normal routing lookup; packets that do not match fall back to the routing table.'
        },
        console: 'r1',
        hints: [
          '`ip access-list extended GUEST`, then `permit ip 10.2.0.0 0.0.0.255 any`.',
          '`route-map GUEST-PBR permit 10`, `match ip address GUEST`, `set ip next-hop 10.0.2.2`.',
          '`interface eth2`, `ip policy route-map GUEST-PBR`. Check with `show route-map GUEST-PBR`.'
        ],
        build: () => ({
          devices: {
            guest: H('guest', '10.2.0.10', 24, '10.2.0.1'), staff: H('staff', '10.3.0.10', 24, '10.3.0.1'),
            srv: SRV('srv', '203.0.113.10', 24, '203.0.113.1', { 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.0.1.1', 30), eth1: iface('10.0.2.1', 30), eth2: iface('10.2.0.1', 24), eth3: iface('10.3.0.1', 24) }, [{ dest: 0, mask: 0, via: ip('10.0.1.2') }]),
            ispA: R('ispA', 'router', { eth0: iface('10.0.1.2', 30), eth1: iface('192.0.2.1', 30) }, [{ dest: 0, mask: 0, via: ip('192.0.2.2') }, { dest: ip('10.0.0.0'), mask: 8, via: ip('10.0.1.1') }]),
            ispB: R('ispB', 'router', { eth0: iface('10.0.2.2', 30), eth1: iface('192.0.2.5', 30) }, [{ dest: 0, mask: 0, via: ip('192.0.2.6') }, { dest: ip('10.0.0.0'), mask: 8, via: ip('10.0.2.1') }]),
            inet: R('inet', 'router', { eth0: iface('192.0.2.2', 30), eth1: iface('192.0.2.6', 30), eth2: iface('203.0.113.1', 24) }, [{ dest: ip('10.2.0.0'), mask: 24, via: ip('192.0.2.5') }, { dest: ip('10.3.0.0'), mask: 24, via: ip('192.0.2.1') }]),
            sw1: SW2('sw1'), sw2: SW2('sw2'), sw3: SW2('sw3')
          },
          links: [L('guest', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'), L('staff', 'eth0', 'sw3', 'p1'), L('r1', 'eth3', 'sw3', 'p2'), L('r1', 'eth0', 'ispA', 'eth0'), L('r1', 'eth1', 'ispB', 'eth0'),
            L('ispA', 'eth1', 'inet', 'eth0'), L('ispB', 'eth1', 'inet', 'eth1'), L('srv', 'eth0', 'sw2', 'p1'), L('inet', 'eth2', 'sw2', 'p2')]
        }),
        success: [
          { type: 'reachable_via', a: 'guest', b: 'srv', via: 'ispB' },
          { type: 'reachable_via', a: 'staff', b: 'srv', via: 'ispA' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip access-list extended GUEST'], ['r1', 'permit ip 10.2.0.0 0.0.0.255 any'], ['r1', 'exit'],
          ['r1', 'route-map GUEST-PBR permit 10'], ['r1', 'match ip address GUEST'], ['r1', 'set ip next-hop 10.0.2.2'], ['r1', 'exit'],
          ['r1', 'interface eth2'], ['r1', 'ip policy route-map GUEST-PBR'], ['r1', 'end'],
          ['guest', 'ping srv']
        ]
      },

      {
        id: 'ccnp-ent-vrf-lite',
        examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["vrf-lite"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["vrf-lite"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Separate two tenants on a shared router with VRF-lite',
        story: 'Audit finding: the shared edge router r1 routes between tenant A and tenant B. Each tenant must only reach its own networks, without buying a second router.',
        objective: 'On r1, create VRFs TENANT-A and TENANT-B, put eth0 and eth1 (tenant A) in TENANT-A and eth2 and eth3 (tenant B) in TENANT-B, and restore their addresses. Each tenant must still reach its own server, and tenant B must not reach tenant A.',
        ticket: {
          id: 'CCNP-ENT-038',
          from: 'Security Audit',
          priority: 'P2',
          symptom: 'hB (tenant B) can ping hA (tenant A) through r1.'
        },
        diagnose: {
          q: 'Why must the IP address be entered again after vrf forwarding?',
          options: [
            'Moving an interface into a VRF removes its IPv4 address, because the address now belongs to a different routing table',
            'VRF interfaces need secondary addresses',
            'The router reboots the interface'
          ],
          answer: 0,
          because: 'IOS warns "IPv4 disabled and address(es) removed due to enabling VRF"; the address must be configured again inside the VRF.'
        },
        console: 'r1',
        hints: [
          '`vrf definition TENANT-A`, `address-family ipv4`, `exit-address-family`, `exit`, and the same for TENANT-B.',
          'On each interface: `vrf forwarding TENANT-A` (or B), then the `ip address` again (eth0 10.1.0.1/24, eth1 10.1.1.1/24, eth2 10.2.0.1/24, eth3 10.2.1.1/24).',
          'Verify with `show ip vrf`, `show ip route vrf TENANT-A` and `ping vrf TENANT-A 10.1.1.10`.'
        ],
        build: () => ({
          devices: {
            hA: H('hA', '10.1.0.10', 24, '10.1.0.1'), srvA: SRV('srvA', '10.1.1.10', 24, '10.1.1.1', { 443: 'https' }),
            hB: H('hB', '10.2.0.10', 24, '10.2.0.1'), srvB: SRV('srvB', '10.2.1.10', 24, '10.2.1.1', { 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.1.0.1', 24), eth1: iface('10.1.1.1', 24), eth2: iface('10.2.0.1', 24), eth3: iface('10.2.1.1', 24) })
          },
          links: [L('hA', 'eth0', 'r1', 'eth0'), L('srvA', 'eth0', 'r1', 'eth1'), L('hB', 'eth0', 'r1', 'eth2'), L('srvB', 'eth0', 'r1', 'eth3')]
        }),
        success: [
          { type: 'not_reachable', a: 'hB', b: 'hA' },
          { type: 'not_reachable', a: 'hA', b: 'srvB' },
          { type: 'reachable', a: 'hA', b: 'srvA' },
          { type: 'reachable', a: 'hB', b: 'srvB' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'vrf definition TENANT-A'], ['r1', 'address-family ipv4'], ['r1', 'exit-address-family'], ['r1', 'exit'],
          ['r1', 'vrf definition TENANT-B'], ['r1', 'address-family ipv4'], ['r1', 'exit-address-family'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'vrf forwarding TENANT-A'], ['r1', 'ip address 10.1.0.1 255.255.255.0'],
          ['r1', 'interface eth1'], ['r1', 'vrf forwarding TENANT-A'], ['r1', 'ip address 10.1.1.1 255.255.255.0'],
          ['r1', 'interface eth2'], ['r1', 'vrf forwarding TENANT-B'], ['r1', 'ip address 10.2.0.1 255.255.255.0'],
          ['r1', 'interface eth3'], ['r1', 'vrf forwarding TENANT-B'], ['r1', 'ip address 10.2.1.1 255.255.255.0'], ['r1', 'end'],
          ['hA', 'ping srvA']
        ]
      },
      {
        id: 'ccnp-ent-ospfv3-router-id',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing","ipv6-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Bring up OSPFv3 on IPv6-only routers',
        story: 'Greenfield IPv6 lab: r1 and r2 run IPv6 only, and OSPFv3 is configured on every interface, yet neither router shows a neighbor and the remote LANs are missing.',
        objective: 'Give r1 router ID 1.1.1.1 and r2 router ID 2.2.2.2 under ipv6 router ospf 1, so the OSPFv3 adjacency forms and h1 reaches h2 over IPv6.',
        ticket: {
          id: 'CCNP-ENT-039',
          from: 'IPv6 Programme',
          priority: 'P3',
          symptom: 'show ipv6 ospf on r1 reports %OSPFv3-4-NORTRID.'
        },
        diagnose: {
          q: 'Why does OSPFv3 on an IPv6-only router not start by itself?',
          options: [
            'The OSPFv3 router ID is still a 32-bit number; with no IPv4 address to take it from, it must be configured',
            'OSPFv3 needs IPv4 transport for its hellos',
            'OSPFv3 only runs on loopback interfaces'
          ],
          answer: 0,
          because: 'OSPFv3 hellos use IPv6 link-local addresses, but the router ID stays a dotted 32-bit value taken from IPv4 addresses when they exist.'
        },
        console: 'r1',
        hints: [
          '`show ipv6 ospf` and `show ipv6 ospf neighbor` on r1.',
          'On r1: `ipv6 router ospf 1`, then `router-id 1.1.1.1`.',
          'On r2: `ipv6 router ospf 1`, then `router-id 2.2.2.2`. Verify with `show ipv6 route ospf`.'
        ],
        build: () => {
          const v6 = (a, area, extra = {}) => ({ ip6: a, mask6: 64, up: true, ospf6: { pid: 1, area }, ...extra });
          return {
            devices: {
              h1: { id: 'h1', kind: 'host', ifaces: { eth0: { ip6: '2001:db8:1::10', mask6: 64, up: true } }, routes: [], routes6: [{ dest: '::', prefix: 0, via: '2001:db8:1::1' }] },
              h2: { id: 'h2', kind: 'host', ifaces: { eth0: { ip6: '2001:db8:2::10', mask6: 64, up: true } }, routes: [], routes6: [{ dest: '::', prefix: 0, via: '2001:db8:2::1' }] },
              r1: { ...R('r1', 'router', { eth0: v6('2001:db8:12::1', '0'), eth1: v6('2001:db8:1::1', '0') }), ipv6Routing: true, ospf6: { pid: 1 }, routes6: [] },
              r2: { ...R('r2', 'router', { eth0: v6('2001:db8:12::2', '0'), eth1: v6('2001:db8:2::1', '0') }), ipv6Routing: true, ospf6: { pid: 1 }, routes6: [] },
              sw1: SW2('sw1'), sw2: SW2('sw2')
            },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('h2', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'reachable6', a: 'h1', b: 'h2' },
          { type: 'reachable6', a: 'h2', b: 'h1' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ipv6 router ospf 1'], ['r1', 'router-id 1.1.1.1'], ['r1', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'ipv6 router ospf 1'], ['r2', 'router-id 2.2.2.2'], ['r2', 'end'],
          ['h1', 'ping6 2001:db8:2::10']
        ]
      },

      {
        id: 'ccnp-ent-eigrpv6-dual-stack',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["eigrp-routing","ipv6-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["eigrp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Finish an EIGRP for IPv6 dual-stack rollout',
        story: 'Dual-stack rollout: IPv4 already works end to end, and EIGRP AS 10 for IPv6 was pushed to r1, r2 and r3 by a template. IPv6 from h1 still cannot reach h3, and two leftovers from the template are to blame.',
        objective: 'Make EIGRP for IPv6 carry h3\'s LAN 2001:db8:3::/64 to r1: enable ipv6 eigrp 10 on r2\'s link to r3 (eth1) and bring the IPv6 EIGRP process on r3 out of shutdown. h1 must reach h3 over IPv6.',
        ticket: {
          id: 'CCNP-ENT-040',
          from: 'IPv6 Programme',
          priority: 'P2',
          symptom: 'show ipv6 eigrp neighbors on r2 lists r1 only; show ipv6 route on r1 has no 2001:db8:3::/64.'
        },
        diagnose: {
          q: 'These routers already have IPv4 addresses. Do they need eigrp router-id for EIGRP for IPv6?',
          options: [
            'No: the router ID is taken from an IPv4 address when one exists; it only has to be configured on IPv6-only routers',
            'Yes: EIGRP for IPv6 never picks a router ID by itself',
            'No: EIGRP for IPv6 does not use router IDs'
          ],
          answer: 0,
          because: 'EIGRP for IPv6 uses a 32-bit router ID chosen from IPv4 addresses like EIGRP for IPv4; dual-stack routers get one automatically.'
        },
        console: 'r2',
        hints: [
          '`show ipv6 eigrp interfaces` on r2 and `show running-config` on r3.',
          'On r2: `interface eth1`, then `ipv6 eigrp 10`.',
          'On r3: `ipv6 router eigrp 10`, then `no shutdown`.'
        ],
        build: () => {
          const ds = (a4, p4, a6, extra = {}) => ({ ip: ip(a4), mask: p4, ip6: a6, mask6: 64, up: true, ...extra });
          const host = (id, a4, g4, a6, g6) => ({ id, kind: 'host', ifaces: { eth0: { ip: ip(a4), mask: 24, ip6: a6, mask6: 64, up: true } }, routes: [{ dest: 0, mask: 0, via: ip(g4) }], routes6: [{ dest: '::', prefix: 0, via: g6 }] });
          return {
            devices: {
              h1: host('h1', '10.1.0.10', '10.1.0.1', '2001:db8:1::10', '2001:db8:1::1'),
              h3: host('h3', '10.3.0.10', '10.3.0.1', '2001:db8:3::10', '2001:db8:3::1'),
              r1: { ...R('r1', 'router', { eth0: ds('10.0.12.1', 30, '2001:db8:12::1', { eigrp6: 10 }), eth1: ds('10.1.0.1', 24, '2001:db8:1::1', { eigrp6: 10 }) },
                [{ dest: ip('10.0.0.0'), mask: 8, via: ip('10.0.12.2') }]), ipv6Routing: true, eigrp6: { asn: 10 }, routes6: [] },
              r2: { ...R('r2', 'router', { eth0: ds('10.0.12.2', 30, '2001:db8:12::2', { eigrp6: 10 }), eth1: ds('10.0.23.2', 30, '2001:db8:23::2') },
                [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.12.1') }, { dest: ip('10.3.0.0'), mask: 24, via: ip('10.0.23.3') }]), ipv6Routing: true, eigrp6: { asn: 10 }, routes6: [] },
              r3: { ...R('r3', 'router', { eth0: ds('10.0.23.3', 30, '2001:db8:23::3', { eigrp6: 10 }), eth1: ds('10.3.0.1', 24, '2001:db8:3::1', { eigrp6: 10 }) },
                [{ dest: ip('10.0.0.0'), mask: 8, via: ip('10.0.23.2') }]), ipv6Routing: true, eigrp6: { asn: 10, shutdown: true }, routes6: [] },
              sw1: SW2('sw1'), sw2: SW2('sw2')
            },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'), L('r1', 'eth0', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'), L('h3', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'reachable', a: 'h1', b: 'h3' },
          { type: 'reachable6', a: 'h1', b: 'h3' },
          { type: 'reachable6', a: 'h3', b: 'h1' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'interface eth1'], ['r2', 'ipv6 eigrp 10'], ['r2', 'end'],
          ['r3', 'enable'], ['r3', 'configure terminal'], ['r3', 'ipv6 router eigrp 10'], ['r3', 'no shutdown'], ['r3', 'end'],
          ['h1', 'ping6 2001:db8:3::10']
        ]
      },
      {
        id: 'ccnp-ent-ssh-hardening',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["secure-device-access"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["secure-management"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Replace Telnet management with SSH from the management subnet only',
        story: 'Audit finding: core router R1 is managed over Telnet with a shared line password, and anyone on the user LAN can reach its vty lines. Management must move to SSHv2 with personal accounts, from the management subnet 10.99.0.0/24 only.',
        objective: 'On R1: set domain lab.local, generate a 2048-bit RSA key, enable SSH version 2, create user netadmin (privilege 15) with a secret, and make the vty lines use local logins, SSH only, and access-class 10 permitting 10.99.0.0/24.',
        ticket: {
          id: 'CCNP-ENT-041',
          from: 'Security Audit',
          priority: 'P2',
          symptom: 'telnet 10.1.0.1 from the user LAN reaches the R1 password prompt.'
        },
        diagnose: {
          q: 'Why does ssh to R1 fail with "Connection refused" before any key is generated?',
          options: [
            'IOS only listens on port 22 once RSA keys exist, and generating them needs a hostname and a domain name',
            'SSH requires an enable secret',
            'SSH only works on loopback interfaces'
          ],
          answer: 0,
          because: 'The key name is hostname.domain; without a key the SSH server is disabled and TCP 22 is refused.'
        },
        console: 'r1',
        hints: [
          '`ip domain-name lab.local`, `crypto key generate rsa modulus 2048`, `ip ssh version 2`.',
          '`username netadmin privilege 15 secret <password>` and `access-list 10 permit 10.99.0.0 0.0.0.255`.',
          '`line vty 0 4`, then `login local`, `transport input ssh`, `access-class 10 in`. Test from nms with `ssh netadmin@10.99.0.1`.'
        ],
        build: () => ({
          devices: {
            nms: H('nms', '10.99.0.50', 24, '10.99.0.1'), user1: H('user1', '10.1.0.10', 24, '10.1.0.1'),
            r1: { ...R('r1', 'router', { eth0: iface('10.99.0.1', 24), eth1: iface('10.1.0.1', 24) }), hostname: 'R1', vty: { range: [0, 4], login: 'line', password: 'cisco' } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('nms', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('user1', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'login', from: 'nms', ip: '10.99.0.1', proto: 'ssh', user: 'netadmin' },
          { type: 'login', from: 'nms', ip: '10.99.0.1', proto: 'telnet', expect: false },
          { type: 'login', from: 'user1', ip: '10.1.0.1', proto: 'ssh', user: 'netadmin', expect: false }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip domain-name lab.local'], ['r1', 'crypto key generate rsa modulus 2048'], ['r1', 'ip ssh version 2'],
          ['r1', 'username netadmin privilege 15 secret N3tAdm1n!'], ['r1', 'access-list 10 permit 10.99.0.0 0.0.0.255'],
          ['r1', 'line vty 0 4'], ['r1', 'login local'], ['r1', 'transport input ssh'], ['r1', 'access-class 10 in'], ['r1', 'end'],
          ['nms', 'ssh netadmin@10.99.0.1']
        ]
      },

      {
        id: 'ccnp-ent-snmp-monitoring',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["snmp"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["snmp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Let the NMS poll the router, and nobody else',
        story: 'Monitoring gap: the NMS at 10.99.0.50 shows R1 as unreachable over SNMP, while a scan from the user LAN found that R1 answers the community "public".',
        objective: 'On R1, remove the community public, create a read-only community N0c-R0 restricted by access-list 30 to the NMS host 10.99.0.50, and set location DC1 rack 4. The NMS must poll R1; the user LAN must not.',
        ticket: {
          id: 'CCNP-ENT-042',
          from: 'Monitoring Team',
          priority: 'P3',
          symptom: 'snmpget from nms with community N0c-R0 times out; snmpget from user1 with community public answers.'
        },
        diagnose: {
          q: 'Why does an SNMP poll with a wrong community time out instead of returning an error?',
          options: [
            'The agent silently drops requests with an unknown community (or one its ACL denies), so the manager only sees a timeout',
            'SNMP uses TCP and the handshake fails',
            'The router returns an authorization error that the NMS hides'
          ],
          answer: 0,
          because: 'SNMPv1/v2c communities act as a password; agents discard requests that do not match, and that looks like an unreachable device.'
        },
        console: 'r1',
        hints: [
          '`show snmp community` on R1; test with `snmpget -v 2c -c N0c-R0 10.99.0.1 sysName.0` from nms.',
          '`no snmp-server community public`, `access-list 30 permit host 10.99.0.50`, `snmp-server community N0c-R0 RO 30`.',
          '`snmp-server location DC1 rack 4`.'
        ],
        build: () => ({
          devices: {
            nms: H('nms', '10.99.0.50', 24, '10.99.0.1'), user1: H('user1', '10.1.0.10', 24, '10.1.0.1'),
            r1: { ...R('r1', 'router', { eth0: iface('10.99.0.1', 24), eth1: iface('10.1.0.1', 24) }), hostname: 'R1', snmp: { communities: { public: { mode: 'ro', acl: null } } } },
            sw1: SW2('sw1'), sw2: SW2('sw2')
          },
          links: [L('nms', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('user1', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'snmp_poll', from: 'nms', ip: '10.99.0.1', community: 'N0c-R0' },
          { type: 'snmp_poll', from: 'user1', ip: '10.1.0.1', community: 'N0c-R0', expect: false },
          { type: 'snmp_poll', from: 'user1', ip: '10.1.0.1', community: 'public', expect: false }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'no snmp-server community public'], ['r1', 'access-list 30 permit host 10.99.0.50'],
          ['r1', 'snmp-server community N0c-R0 RO 30'], ['r1', 'snmp-server location DC1 rack 4'], ['r1', 'end'],
          ['nms', 'snmpget -v 2c -c N0c-R0 10.99.0.1 sysName.0']
        ]
      },
      {
        id: 'ccnp-ent-dmvpn-phase1',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["gre-ipsec-tunnels","eigrp-routing"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["dmvpn-nhrp"],"secondary":[{"domain":"1.0 Layer 3 Technologies","objectives":["eigrp-split-horizon"]}]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Bring up EIGRP over a DMVPN hub',
        story: 'New DMVPN: two branch spokes registered with the hub over the Internet, but EIGRP never formed over the tunnel. Once it does, branch 1 still has no route to branch 2.',
        objective: 'On the hub Tunnel0, let NHRP send multicast to registered spokes (ip nhrp map multicast dynamic) so EIGRP 100 forms with both spokes, and disable EIGRP split horizon so each spoke learns the other spoke\'s LAN. h1 must reach h2.',
        ticket: {
          id: 'CCNP-ENT-043',
          from: 'WAN Engineering',
          priority: 'P2',
          symptom: 'show dmvpn on the hub lists both spokes as UP, but show ip eigrp neighbors is empty.'
        },
        diagnose: {
          q: 'Why do spokes register with NHRP but form no EIGRP neighbors?',
          options: [
            'EIGRP hellos are multicast; the hub needs ip nhrp map multicast dynamic to replicate them to registered spokes',
            'NHRP registration requires EIGRP to run first',
            'EIGRP does not run over GRE tunnels'
          ],
          answer: 0,
          because: 'NHRP registration is unicast; routing protocol hellos are multicast and need a multicast mapping across the NBMA network.'
        },
        console: 'hub',
        hints: [
          '`show dmvpn` and `show ip eigrp neighbors` on the hub.',
          'On the hub: `interface tunnel 0`, `ip nhrp map multicast dynamic`.',
          'Then `no ip split-horizon eigrp 100` on the same tunnel, because routes from one spoke must go back out the interface they arrived on.'
        ],
        build: () => {
          const ifc = (a, p, extra = {}) => iface(a, p, extra);
          const tun = (a, src, srcIf, extra) => ({ kind: 'tunnel', up: true, ios: true, ip: ip(a), mask: 24, tunnelSrc: ip(src), tunnelSrcIf: srcIf, tunnelKey: 100, ...extra });
          const eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }, { address: ip('172.16.0.0'), wildcard: ip('0.0.0.255') }] };
          return {
            devices: {
              hq: H('hq', '10.0.0.10', 24, '10.0.0.1'), h1: H('h1', '10.1.0.10', 24, '10.1.0.1'), h2: H('h2', '10.2.0.10', 24, '10.2.0.1'),
              inet: R('inet', 'router', { eth0: ifc('203.0.113.2', 30), eth1: ifc('198.51.100.2', 30), eth2: ifc('192.0.2.2', 30) }),
              hub: { ...R('hub', 'router', { eth0: ifc('203.0.113.1', 30), eth1: ifc('10.0.0.1', 24),
                Tunnel0: tun('172.16.0.1', '203.0.113.1', 'eth0', { tunnelMode: 'mgre', nhrp: { networkId: 1 } }) }, [{ dest: 0, mask: 0, via: ip('203.0.113.2') }]), eigrp: { ...eigrp } },
              s1: { ...R('s1', 'router', { eth0: ifc('198.51.100.1', 30), eth1: ifc('10.1.0.1', 24),
                Tunnel0: tun('172.16.0.2', '198.51.100.1', 'eth0', { tunnelDest: ip('203.0.113.1'), nhrp: { networkId: 1, nhs: [ip('172.16.0.1')] } }) }, [{ dest: 0, mask: 0, via: ip('198.51.100.2') }]), eigrp: { ...eigrp } },
              s2: { ...R('s2', 'router', { eth0: ifc('192.0.2.1', 30), eth1: ifc('10.2.0.1', 24),
                Tunnel0: tun('172.16.0.3', '192.0.2.1', 'eth0', { tunnelDest: ip('203.0.113.1'), nhrp: { networkId: 1, nhs: [ip('172.16.0.1')] } }) }, [{ dest: 0, mask: 0, via: ip('192.0.2.2') }]), eigrp: { ...eigrp } }
            },
            links: [L('hub', 'eth0', 'inet', 'eth0'), L('s1', 'eth0', 'inet', 'eth1'), L('s2', 'eth0', 'inet', 'eth2'), L('hq', 'eth0', 'hub', 'eth1'), L('h1', 'eth0', 's1', 'eth1'), L('h2', 'eth0', 's2', 'eth1')]
          };
        },
        success: [
          { type: 'eigrp_neighbor', dev: 'hub', peer: 's1' },
          { type: 'eigrp_neighbor', dev: 'hub', peer: 's2' },
          { type: 'route_selected', dev: 's1', cidr: '10.2.0.0/24', proto: 'eigrp' },
          { type: 'reachable', a: 'h1', b: 'h2' }
        ],
        solution: [
          ['hub', 'enable'], ['hub', 'configure terminal'], ['hub', 'interface tunnel 0'], ['hub', 'ip nhrp map multicast dynamic'], ['hub', 'no ip split-horizon eigrp 100'], ['hub', 'end'],
          ['h1', 'ping h2']
        ]
      },

      {
        id: 'ccnp-ent-dmvpn-phase3',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["gre-ipsec-tunnels"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["dmvpn-nhrp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Move a DMVPN to phase 3 so spokes talk directly',
        story: 'Voice quality complaint: calls between branch 1 and branch 2 cross the hub and pick up extra delay. The spokes already run mGRE, and the hub must keep advertising itself as the next hop so it can send spokes a summary later.',
        objective: 'Enable DMVPN phase 3: NHRP redirect on the hub tunnel and NHRP shortcut on both spoke tunnels, so traffic from h1 to h2 goes spoke to spoke without crossing the hub.',
        ticket: {
          id: 'CCNP-ENT-044',
          from: 'Collaboration Team',
          priority: 'P3',
          symptom: 'traceroute from h1 to h2 shows the hub tunnel address as a hop.'
        },
        diagnose: {
          q: 'How does phase 3 differ from phase 2?',
          options: [
            'The hub keeps itself as next hop (summaries allowed); NHRP redirect and shortcut then install a direct spoke-to-spoke path',
            'Phase 3 removes NHRP and uses static GRE tunnels',
            'Phase 3 requires the hub to disable next-hop-self'
          ],
          answer: 0,
          because: 'In phase 2 spokes need the other spoke as next hop (no next-hop-self, no summaries); phase 3 resolves the shortcut with NHRP redirects instead.'
        },
        console: 'hub',
        hints: [
          'Check the path with `show ip route eigrp` on s1: the next hop is the hub 172.16.0.1.',
          'On the hub: `interface tunnel 0`, `ip nhrp redirect`.',
          'On s1 and s2: `interface tunnel 0`, `ip nhrp shortcut`.'
        ],
        build: () => {
          const ifc = (a, p) => iface(a, p);
          const tun = (a, src, extra) => ({ kind: 'tunnel', up: true, ios: true, ip: ip(a), mask: 24, tunnelSrc: ip(src), tunnelSrcIf: 'eth0', tunnelKey: 100, tunnelMode: 'mgre', ...extra });
          const spokeNhrp = { networkId: 1, nhs: [ip('172.16.0.1')], maps: [{ tunnelIp: ip('172.16.0.1'), nbma: ip('203.0.113.1') }], mcast: [ip('203.0.113.1')] };
          const eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }, { address: ip('172.16.0.0'), wildcard: ip('0.0.0.255') }] };
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'), h2: H('h2', '10.2.0.10', 24, '10.2.0.1'),
              inet: R('inet', 'router', { eth0: ifc('203.0.113.2', 30), eth1: ifc('198.51.100.2', 30), eth2: ifc('192.0.2.2', 30) }),
              hub: { ...R('hub', 'router', { eth0: ifc('203.0.113.1', 30), Tunnel0: tun('172.16.0.1', '203.0.113.1', { nhrp: { networkId: 1, mcast: ['dynamic'] }, eigrpNoSplitHorizon: true, eigrpNoSplitHorizonAsn: 100 }) }, [{ dest: 0, mask: 0, via: ip('203.0.113.2') }]), eigrp: { ...eigrp } },
              s1: { ...R('s1', 'router', { eth0: ifc('198.51.100.1', 30), eth1: ifc('10.1.0.1', 24), Tunnel0: tun('172.16.0.2', '198.51.100.1', { nhrp: JSON.parse(JSON.stringify(spokeNhrp)) }) }, [{ dest: 0, mask: 0, via: ip('198.51.100.2') }]), eigrp: { ...eigrp } },
              s2: { ...R('s2', 'router', { eth0: ifc('192.0.2.1', 30), eth1: ifc('10.2.0.1', 24), Tunnel0: tun('172.16.0.3', '192.0.2.1', { nhrp: JSON.parse(JSON.stringify(spokeNhrp)) }) }, [{ dest: 0, mask: 0, via: ip('192.0.2.2') }]), eigrp: { ...eigrp } }
            },
            links: [L('hub', 'eth0', 'inet', 'eth0'), L('s1', 'eth0', 'inet', 'eth1'), L('s2', 'eth0', 'inet', 'eth2'), L('h1', 'eth0', 's1', 'eth1'), L('h2', 'eth0', 's2', 'eth1')]
          };
        },
        success: [
          { type: 'reachable_via', a: 'h1', b: 'h2', via: 's2', avoid: 'hub' },
          { type: 'route_selected', dev: 's1', cidr: '10.2.0.0/24', via: '172.16.0.1' }
        ],
        solution: [
          ['hub', 'enable'], ['hub', 'configure terminal'], ['hub', 'interface tunnel 0'], ['hub', 'ip nhrp redirect'], ['hub', 'end'],
          ['s1', 'enable'], ['s1', 'configure terminal'], ['s1', 'interface tunnel 0'], ['s1', 'ip nhrp shortcut'], ['s1', 'end'],
          ['s2', 'enable'], ['s2', 'configure terminal'], ['s2', 'interface tunnel 0'], ['s2', 'ip nhrp shortcut'], ['s2', 'end'],
          ['h1', 'ping h2']
        ]
      },
      {
        id: 'ccnp-ent-vrf-ospf-leak',
        examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["vrf-lite","ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Route a customer VRF with OSPF and leak it to the Internet',
        story: 'Onboarding: customer A joins the shared provider edge pe next to customer B. Both use the same addresses (10.1.0.0/24 and 10.2.0.0/24). Customer B already runs OSPF inside its VRF; customer A\'s sites cannot reach each other or the Internet yet.',
        objective: 'On pe, run OSPF process 10 in VRF A (network 10.0.0.0 0.255.255.255 area 0) so A\'s sites route to each other, then give VRF A Internet access: a VRF default route to 203.0.113.2 resolved in the global table, and a global return route for 10.1.0.0/24 out eth0 to 10.0.1.2. Customer B must stay off the Internet.',
        ticket: {
          id: 'CCNP-ENT-045',
          from: 'Provider Operations',
          priority: 'P2',
          symptom: 'show ip route vrf A on pe shows only connected networks.'
        },
        diagnose: {
          q: 'Why can customer A and customer B both use 10.1.0.0/24 on the same router?',
          options: [
            'Each VRF has its own routing table, so the same prefix can exist once per VRF',
            'The router uses NAT between the customers',
            'OSPF keeps the prefixes apart with different area numbers'
          ],
          answer: 0,
          because: 'A VRF separates routing and forwarding; overlapping prefixes are fine as long as they never share a table, which is why leaking must be done deliberately.'
        },
        console: 'pe',
        hints: [
          '`show ip route vrf A` and `show ip ospf neighbor` on pe.',
          '`router ospf 10 vrf A`, then `network 10.0.0.0 0.255.255.255 area 0`.',
          '`ip route vrf A 0.0.0.0 0.0.0.0 203.0.113.2 global` and `ip route 10.1.0.0 255.255.255.0 eth0 10.0.1.2`.'
        ],
        build: () => {
          const fa = (a, p, extra = {}) => iface(a, p, extra);
          const ceR = (id, wan, lan, dflt) => ({ ...R(id, 'router', { eth0: fa(wan, 30, { ospf: '0' }), eth1: fa(lan, 24, { ospf: '0' }) }, dflt ? [{ dest: 0, mask: 0, via: ip('10.0.1.1') }] : []),
            ospf: { processId: 1, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }], passiveInterfaces: ['eth1'] } });
          return {
            devices: {
              pe: { ...R('pe', 'router', { eth0: fa('10.0.1.1', 30, { vrf: 'A' }), eth1: fa('10.0.2.1', 30, { vrf: 'A' }), eth2: fa('10.0.1.1', 30, { vrf: 'B' }), eth3: fa('10.0.2.1', 30, { vrf: 'B' }), eth4: fa('203.0.113.1', 30) }),
                vrfs: { A: { rd: '65000:1', ipv4: true }, B: { rd: '65000:2', ipv4: true } },
                ospfVrf: { B: { processId: 20, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }], passiveInterfaces: [] } } },
              ceA1: ceR('ceA1', '10.0.1.2', '10.1.0.1', true), ceA2: ceR('ceA2', '10.0.2.2', '10.2.0.1'),
              ceB1: ceR('ceB1', '10.0.1.2', '10.1.0.1', true), ceB2: ceR('ceB2', '10.0.2.2', '10.2.0.1'),
              hA1: H('hA1', '10.1.0.10', 24, '10.1.0.1'), hA2: H('hA2', '10.2.0.10', 24, '10.2.0.1'), hB1: H('hB1', '10.1.0.10', 24, '10.1.0.1'), hB2: H('hB2', '10.2.0.10', 24, '10.2.0.1'),
              isp: R('isp', 'router', { eth0: fa('203.0.113.2', 30), eth1: fa('198.51.100.1', 24) }, [{ dest: ip('10.0.0.0'), mask: 8, via: ip('203.0.113.1') }]),
              web: SRV('web', '198.51.100.10', 24, '198.51.100.1', { 443: 'https' }), sw1: SW2('sw1')
            },
            links: [L('pe', 'eth0', 'ceA1', 'eth0'), L('pe', 'eth1', 'ceA2', 'eth0'), L('pe', 'eth2', 'ceB1', 'eth0'), L('pe', 'eth3', 'ceB2', 'eth0'), L('pe', 'eth4', 'isp', 'eth0'),
              L('hA1', 'eth0', 'ceA1', 'eth1'), L('hA2', 'eth0', 'ceA2', 'eth1'), L('hB1', 'eth0', 'ceB1', 'eth1'), L('hB2', 'eth0', 'ceB2', 'eth1'), L('web', 'eth0', 'sw1', 'p1'), L('isp', 'eth1', 'sw1', 'p2')]
          };
        },
        success: [
          { type: 'reachable_via', a: 'hA1', b: 'hA2', via: 'ceA2' },
          { type: 'reachable_via', a: 'hB1', b: 'hB2', via: 'ceB2' },
          { type: 'reachable_via', a: 'hA1', b: 'web', via: 'isp' },
          { type: 'not_reachable', a: 'hB1', b: 'web' }
        ],
        solution: [
          ['pe', 'enable'], ['pe', 'configure terminal'], ['pe', 'router ospf 10 vrf A'], ['pe', 'network 10.0.0.0 0.255.255.255 area 0'], ['pe', 'exit'],
          ['pe', 'ip route vrf A 0.0.0.0 0.0.0.0 203.0.113.2 global'], ['pe', 'ip route 10.1.0.0 255.255.255.0 eth0 10.0.1.2'], ['pe', 'end'],
          ['hA1', 'ping web']
        ]
      },
      {
        id: 'ccnp-ent-mpls-ldp-core',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["mpls-l3vpn-ldp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Bring LDP up across the MPLS core',
        story: 'Change review: the core router p was replaced last night. Customer A\'s VPNv4 routes are back in both PEs and OSPF is up everywhere, yet the customer\'s two sites still cannot reach each other.',
        objective: 'Make p label-switch again: run LDP on both of its core links so it has LDP sessions with pe1 and pe2, and h1 reaches h2 through p.',
        ticket: {
          id: 'CCNP-ENT-046',
          from: 'Provider NOC',
          priority: 'P1',
          symptom: 'show ip route vrf A on pe1 lists 172.16.2.0/24 via 2.2.2.2, but pings from h1 to h2 fail.'
        },
        diagnose: {
          q: 'p has OSPF routes to both PE loopbacks. Why can it not carry the customer traffic without LDP?',
          options: [
            'p has no customer routes; without a label toward 2.2.2.2, pe1 cannot build the label stack, so there is no LSP',
            'p needs a VRF for customer A',
            'p must run iBGP with both PEs to learn the VPNv4 routes'
          ],
          answer: 0,
          because: 'The core is BGP-free: only the PEs know the customer routes. pe1 pushes an IGP label for the egress PE plus a VPN label; without LDP on p there is no IGP label, so the VPN traffic cannot cross the core.'
        },
        console: 'p',
        hints: [
          '`show mpls ldp neighbor` and `show mpls forwarding-table` on pe1, then on p.',
          '`show mpls interfaces` on p is empty.',
          'On p: `interface eth0`, `mpls ip`, then the same on eth1 (or `mpls ldp autoconfig` under `router ospf 1`).'
        ],
        build: () => mplsLab({ pLdp: false }),
        success: [
          { type: 'ldp_neighbor', dev: 'p', peer: 'pe1' },
          { type: 'ldp_neighbor', dev: 'p', peer: 'pe2' },
          { type: 'reachable_via', a: 'h1', b: 'h2', via: 'p' }
        ],
        solution: [
          ['p', 'enable'], ['p', 'configure terminal'], ['p', 'interface eth0'], ['p', 'mpls ip'], ['p', 'interface eth1'], ['p', 'mpls ip'], ['p', 'end'],
          ['p', 'show mpls ldp neighbor'], ['h1', 'ping h2']
        ]
      },
      {
        id: 'ccnp-ent-mpls-l3vpn-site',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["mpls-l3vpn-ldp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Connect a customer site over MPLS L3VPN',
        story: 'Onboarding: customer A\'s new site hangs off pe1. The CE link is in VRF A and the static route to the site LAN is in place, but pe1 neither exports the site into VPNv4 nor imports A\'s other site. Customer B on pe2 must stay separate.',
        objective: 'On pe1, give VRF A route target 65000:1 (import and export), activate the iBGP neighbor 2.2.2.2 for VPNv4, and export VRF A\'s connected and static routes, so h1 reaches h2 over the core while hb (customer B) stays unreachable.',
        ticket: {
          id: 'CCNP-ENT-047',
          from: 'Provider Provisioning',
          priority: 'P3',
          symptom: 'show bgp vpnv4 unicast all summary on pe1 shows no VPNv4 neighbor.'
        },
        diagnose: {
          q: 'pe2 has VRF A with RD 65000:2 and pe1 has RD 65000:1. Will the routes still meet?',
          options: [
            'Yes: route targets decide which VRF imports a route; the RD only keeps the prefixes unique',
            'No: both PEs must use the same RD',
            'No: the RD must equal the route target'
          ],
          answer: 0,
          because: 'The RD turns an IPv4 prefix into a unique VPNv4 prefix; import is decided by the route-target extended communities, which is why per-PE RDs are common.'
        },
        console: 'pe1',
        hints: [
          '`show running-config` on pe1 and pe2, then `show bgp vpnv4 unicast all summary`.',
          '`vrf definition A`, `address-family ipv4`, `route-target both 65000:1`.',
          '`router bgp 65000`, `address-family vpnv4`, `neighbor 2.2.2.2 activate`, `exit-address-family`, `address-family ipv4 vrf A`, `redistribute connected`, `redistribute static`.'
        ],
        build: () => mplsLab({ pe1Vpn: false }),
        success: [
          { type: 'route_selected', dev: 'pe2', cidr: '172.16.1.0/24', vrf: 'A' },
          { type: 'reachable_via', a: 'h1', b: 'h2', via: 'p' },
          { type: 'not_reachable', a: 'h1', b: 'hb' }
        ],
        solution: [
          ['pe1', 'enable'], ['pe1', 'configure terminal'], ['pe1', 'vrf definition A'], ['pe1', 'address-family ipv4'], ['pe1', 'route-target both 65000:1'], ['pe1', 'exit-address-family'], ['pe1', 'exit'],
          ['pe1', 'router bgp 65000'], ['pe1', 'address-family vpnv4'], ['pe1', 'neighbor 2.2.2.2 activate'], ['pe1', 'exit-address-family'],
          ['pe1', 'address-family ipv4 vrf A'], ['pe1', 'redistribute connected'], ['pe1', 'redistribute static'], ['pe1', 'end'],
          ['pe1', 'show ip route vrf A'], ['h1', 'ping h2']
        ]
      },
      {
        id: 'ccnp-ent-qos-llq-wan',
        examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["qos"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 1.0 Architecture',
        domain: '1.0 Architecture',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Protect voice on a congested branch WAN',
        story: 'Incident: every evening the branch backup to the file server fills the 2 Mbit/s WAN link and phone calls break up. The phones already mark their media EF and video conferencing marks AF41; nothing on r1 acts on the marking.',
        objective: 'On r1, put EF traffic in a 512 kbit/s priority queue, guarantee AF41 800 kbit/s, and fair-queue the rest, as policy-map WAN-EDGE output on eth1. Voice and video must not be dropped, and the backup must keep at least 500 kbit/s.',
        ticket: {
          id: 'CCNP-ENT-048',
          from: 'Branch users',
          priority: 'P2',
          symptom: 'iperf3 -c files -u -b 200K -S 184 from the phone VLAN loses datagrams in the evening.'
        },
        diagnose: {
          q: 'The phones already mark EF. Why are calls still dropped?',
          options: [
            'Marking only labels packets; without a queuing policy the congested interface is FIFO and drops all traffic alike',
            'EF packets are dropped first by default',
            'The marking is lost at the switch'
          ],
          answer: 0,
          because: 'DSCP is a label. Behaviour comes from the per-hop policy at the congested egress: LLQ gives EF a policed strict-priority queue, CBWFQ guarantees the other classes.'
        },
        console: 'r1',
        hints: [
          '`show policy-map interface eth1` is empty; on pc, `iperf3 -c files -u -b 200K -S 184`.',
          '`class-map match-any VOICE` / `match dscp ef`, `class-map match-any VIDEO` / `match dscp af41`.',
          '`policy-map WAN-EDGE`, `class VOICE` / `priority 512`, `class VIDEO` / `bandwidth 800`, `class class-default` / `fair-queue`, then `interface eth1` / `service-policy output WAN-EDGE`.'
        ],
        build: () => qosLab(),
        success: [
          { type: 'flow_quality', flow: 'voice', maxLossPct: 1, lowDelay: true },
          { type: 'flow_quality', flow: 'video', maxLossPct: 1 },
          { type: 'flow_quality', flow: 'backup', minKbps: 500 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'class-map match-any VOICE'], ['r1', 'match dscp ef'], ['r1', 'class-map match-any VIDEO'], ['r1', 'match dscp af41'], ['r1', 'exit'],
          ['r1', 'policy-map WAN-EDGE'], ['r1', 'class VOICE'], ['r1', 'priority 512'], ['r1', 'class VIDEO'], ['r1', 'bandwidth 800'], ['r1', 'class class-default'], ['r1', 'fair-queue'], ['r1', 'exit'], ['r1', 'exit'],
          ['r1', 'interface eth1'], ['r1', 'service-policy output WAN-EDGE'], ['r1', 'end'], ['r1', 'show policy-map interface eth1']
        ]
      },
      {
        id: 'ccnp-ent-qos-hqos-shaper',
        examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["route-policy","qos"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 1.0 Architecture',
        domain: '1.0 Architecture',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Shape to the provider\'s CIR with a hierarchical policy',
        story: 'Migration: the branch moved to a gigabit Ethernet handoff with a 2 Mbit/s contract. WAN-EDGE is still attached to eth1, but calls break up again: the provider\'s router polices everything above 2 Mbit/s, and r1 never sees congestion.',
        objective: 'On r1, create policy-map SHAPE-2M that shapes class-default to 2000000 bit/s and runs WAN-EDGE inside it, and attach it to eth1 instead of WAN-EDGE, so voice and video survive the provider policer.',
        ticket: {
          id: 'CCNP-ENT-049',
          from: 'Network Engineering',
          priority: 'P2',
          symptom: 'show policy-map interface eth1 on r1 shows no drops, yet voice loses datagrams.'
        },
        diagnose: {
          q: 'Why does WAN-EDGE do nothing on the gigabit port?',
          options: [
            'Queuing only acts when the interface is congested; at 1 Gbit/s r1 never queues, so the provider\'s policer drops traffic without regard to class',
            'LLQ needs a serial interface',
            'The provider strips the DSCP marking'
          ],
          answer: 0,
          because: 'A shaper creates the congestion point on your own router at the contracted rate, so the child policy decides what waits and what is dropped before the provider\'s policer sees it.'
        },
        console: 'r1',
        hints: [
          '`show policy-map interface eth1` on r1; on isp, `show policy-map interface eth0`.',
          '`policy-map SHAPE-2M`, `class class-default`, `shape average 2000000`, `service-policy WAN-EDGE`.',
          '`interface eth1`, `no service-policy output WAN-EDGE`, `service-policy output SHAPE-2M`.'
        ],
        build: () => qosLab({ wanKbps: 1000000, ispCir: 2000, edgePolicy: true }),
        success: [
          { type: 'flow_quality', flow: 'voice', maxLossPct: 1, lowDelay: true },
          { type: 'flow_quality', flow: 'video', maxLossPct: 1 },
          { type: 'flow_quality', flow: 'backup', minKbps: 500 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'policy-map SHAPE-2M'], ['r1', 'class class-default'], ['r1', 'shape average 2000000'], ['r1', 'service-policy WAN-EDGE'], ['r1', 'exit'], ['r1', 'exit'],
          ['r1', 'interface eth1'], ['r1', 'no service-policy output WAN-EDGE'], ['r1', 'service-policy output SHAPE-2M'], ['r1', 'end'], ['r1', 'show policy-map interface eth1']
        ]
      },
      {
        id: 'ccnp-ent-netflow-fnf',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["flexible-netflow"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["netflow"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Find the top talker with Flexible NetFlow',
        story: 'Capacity review: the branch WAN runs hot every evening and the NMS team wants per-flow data. The collector nms (10.9.0.10) listens for NetFlow v9 on UDP 2055.',
        objective: 'On r1, build Flexible NetFlow: a record keyed on source and destination address, destination port and DSCP that collects bytes and packets, an exporter to 10.9.0.10 UDP 2055, and a monitor using both, applied to traffic entering eth0. Then read the cache to see which flow fills the link.',
        ticket: {
          id: 'CCNP-ENT-050',
          from: 'NMS team',
          priority: 'P4',
          symptom: 'The collector receives no flow records from r1.'
        },
        diagnose: {
          q: 'In Flexible NetFlow, what decides which packets belong to the same flow?',
          options: [
            'The match fields of the flow record; collect fields are only counted',
            'The exporter destination',
            'The cache timeout'
          ],
          answer: 0,
          because: 'Match (key) fields define a flow; collect (non-key) fields are gathered per flow. The monitor ties a record to a cache and exporters; the interface command decides where and in which direction it collects.'
        },
        console: 'r1',
        hints: [
          '`flow record APP`, `match ipv4 source address`, `match ipv4 destination address`, `match transport destination-port`, `match ipv4 dscp`, `collect counter bytes long`, `collect counter packets long`.',
          '`flow exporter NMS`, `destination 10.9.0.10`, `transport udp 2055`; `flow monitor WAN`, `record APP`, `exporter NMS`.',
          '`interface eth0`, `ip flow monitor WAN input`, then `show flow monitor WAN cache format table`.'
        ],
        build: () => qosLab(),
        success: [
          { type: 'netflow_export', dev: 'r1', collector: '10.9.0.10' },
          { type: 'reachable', a: 'r1', b: 'nms', proto: 'udp', dport: 2055 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'flow record APP'], ['r1', 'match ipv4 source address'], ['r1', 'match ipv4 destination address'], ['r1', 'match transport destination-port'], ['r1', 'match ipv4 dscp'],
          ['r1', 'collect counter bytes long'], ['r1', 'collect counter packets long'], ['r1', 'exit'], ['r1', 'flow exporter NMS'], ['r1', 'destination 10.9.0.10'], ['r1', 'transport udp 2055'], ['r1', 'exit'],
          ['r1', 'flow monitor WAN'], ['r1', 'record APP'], ['r1', 'exporter NMS'], ['r1', 'exit'], ['r1', 'interface eth0'], ['r1', 'ip flow monitor WAN input'], ['r1', 'end'],
          ['r1', 'show flow monitor WAN cache format table']
        ]
      },
      {
        id: 'ccnp-ent-mst-region',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["spanning-tree"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Load-balance VLANs with one MST region',
        story: 'Change: the campus moved from Rapid PVST+ to MST. The design maps VLAN 10 to instance 1, rooted at dsw1, and VLAN 20 to instance 2, rooted at dsw2, so each uplink carries one VLAN. Today the access switch asw is root for everything.',
        objective: 'Make dsw1 the root of MST instance 1 and dsw2 the root of instance 2, and put all three switches in the same region (name CAMPUS, revision 1, instance 1 vlan 10, instance 2 vlan 20).',
        ticket: {
          id: 'CCNP-ENT-051',
          from: 'Campus team',
          priority: 'P3',
          symptom: 'show spanning-tree vlan 20 on asw: the root bridge is asw.'
        },
        diagnose: {
          q: 'Which MST setting, if it differs on one switch, makes it a separate region?',
          options: [
            'Any of the region name, the revision number or the VLAN-to-instance map',
            'Only the bridge priority',
            'The spanning-tree port cost'
          ],
          answer: 0,
          because: 'Switches form one region only when name, revision and the full VLAN map match. Between regions only the CIST runs, so per-instance roots stop working.'
        },
        console: 'asw',
        hints: [
          '`show spanning-tree mst configuration` on each switch; compare name, revision and mapping.',
          'On asw: `spanning-tree mst configuration`, `revision 1`, `exit` (changes apply when you leave the mode).',
          '`spanning-tree mst 1 root primary` on dsw1, `spanning-tree mst 2 root primary` on dsw2.'
        ],
        build: () => {
          const region = rev => ({ stp: { mode: 'mst' }, vlans: [1, 10, 20], mst: { name: 'CAMPUS', revision: rev, instances: { 1: [10], 2: [20] }, priorities: {} } });
          const trunk = [{ n: 'p1', mode: 'trunk' }, { n: 'p2', mode: 'trunk' }];
          return {
            devices: { dsw1: SW('dsw1', trunk, region(1)), dsw2: SW('dsw2', trunk, region(1)), asw: SW('asw', trunk, region(2)) },
            links: [L('dsw1', 'p1', 'dsw2', 'p1'), L('dsw2', 'p2', 'asw', 'p1'), L('asw', 'p2', 'dsw1', 'p2')]
          };
        },
        success: [
          { type: 'stp_root', dev: 'asw', vlan: 10, root: 'dsw1' },
          { type: 'stp_root', dev: 'asw', vlan: 20, root: 'dsw2' }
        ],
        solution: [
          ['dsw1', 'enable'], ['dsw1', 'configure terminal'], ['dsw1', 'spanning-tree mst 1 root primary'], ['dsw1', 'end'],
          ['dsw2', 'enable'], ['dsw2', 'configure terminal'], ['dsw2', 'spanning-tree mst 2 root primary'], ['dsw2', 'end'],
          ['asw', 'enable'], ['asw', 'configure terminal'], ['asw', 'spanning-tree mst configuration'], ['asw', 'revision 1'], ['asw', 'exit'], ['asw', 'end'],
          ['asw', 'show spanning-tree mst 2']
        ]
      },
      {
        id: 'ccnp-ent-pim-sm-iptv',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ip-multicast"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR'],
        title: 'Deliver an IPTV stream with PIM sparse mode',
        story: 'Incident: the training channel 239.1.1.1 from the encoder enc no longer reaches the screens tv1 (behind r3) and tv2 (behind r2) after last night\'s change. PIM sparse mode runs with a static RP on r2 (Loopback0, 2.2.2.2).',
        objective: 'Restore the stream to tv1 and tv2: every router must use the RP 2.2.2.2, and PIM must run on every interface the trees use.',
        ticket: {
          id: 'CCNP-ENT-052',
          from: 'Facilities',
          priority: 'P2',
          symptom: 'show ip mroute 239.1.1.1 on r2 shows no (S,G) entry for the encoder.'
        },
        diagnose: {
          q: 'Why must r1, the encoder\'s first-hop router, know the RP even though no receiver is behind it?',
          options: [
            'The first-hop router registers the source with the RP; without an RP it cannot announce the source to the shared tree',
            'r1 is the RP',
            'Only receivers\' routers need the RP in sparse mode'
          ],
          answer: 0,
          because: 'In PIM-SM receivers join the shared tree toward the RP and sources are registered at the RP by their first-hop router; both sides must agree on the RP for the trees to meet.'
        },
        console: 'r3',
        hints: [
          '`show ip pim neighbor` and `show ip mroute` on each router; `show ip pim rp mapping` on r1.',
          'r3 has no PIM neighbor toward r2: check `show ip pim interface`.',
          'On r3: `interface eth0`, `ip pim sparse-mode`. On r1: `ip pim rp-address 2.2.2.2`.'
        ],
        build: () => {
          const pimIf = (a, p, extra = {}) => iface(a, p, { pim: 'sparse', ...extra });
          const mrt = (id, ifs, routes, extra = {}) => ({ ...R(id, 'router', ifs, routes), multicastRouting: true, ...extra });
          return {
            devices: {
              enc: H('enc', '10.1.0.10', 24, '10.1.0.1'),
              tv1: { ...H('tv1', '10.3.0.10', 24, '10.3.0.1'), mcastJoins: [{ group: '239.1.1.1' }] },
              tv2: { ...H('tv2', '10.2.0.10', 24, '10.2.0.1'), mcastJoins: [{ group: '239.1.1.1' }] },
              r1: mrt('r1', { eth0: pimIf('10.1.0.1', 24), eth1: pimIf('10.0.12.1', 30) }, [{ dest: 0, mask: 0, via: ip('10.0.12.2') }]),
              r2: mrt('r2', { eth0: pimIf('10.0.12.2', 30), eth1: pimIf('10.0.23.1', 30), eth2: pimIf('10.2.0.1', 24), Loopback0: pimIf('2.2.2.2', 32, { kind: 'loopback' }) },
                [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.12.1') }, { dest: ip('10.3.0.0'), mask: 24, via: ip('10.0.23.2') }], { pimRp: ip('2.2.2.2') }),
              r3: mrt('r3', { eth0: iface('10.0.23.2', 30), eth1: pimIf('10.3.0.1', 24) }, [{ dest: 0, mask: 0, via: ip('10.0.23.1') }], { pimRp: ip('2.2.2.2') })
            },
            links: [L('enc', 'eth0', 'r1', 'eth0'), L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'), L('tv1', 'eth0', 'r3', 'eth1'), L('tv2', 'eth0', 'r2', 'eth2')],
            mcastSources: [{ dev: 'enc', group: '239.1.1.1' }]
          };
        },
        success: [
          { type: 'mcast_delivered', source: 'enc', group: '239.1.1.1', receiver: 'tv1' },
          { type: 'mcast_delivered', source: 'enc', group: '239.1.1.1', receiver: 'tv2' }
        ],
        solution: [
          ['r3', 'enable'], ['r3', 'configure terminal'], ['r3', 'interface eth0'], ['r3', 'ip pim sparse-mode'], ['r3', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip pim rp-address 2.2.2.2'], ['r1', 'end'],
          ['r3', 'show ip mroute 239.1.1.1']
        ]
      },
      {
        id: 'ccnp-ent-stp-cost-uplinks',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["spanning-tree"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Steer VLANs across uplinks with port cost',
        story: 'Change request: the access switch asw is dual-homed to dsw1 (root for every VLAN) and dsw2. The design keeps VLAN 10 on the uplink to dsw1 and sends VLAN 20 over the uplink to dsw2, so both links carry traffic. A colleague set a cost on asw p1 and now both VLANs use p2.',
        objective: 'On asw, make p1 the root port for VLAN 10 and p2 the root port for VLAN 20, using spanning-tree port costs (dsw1 stays root for both VLANs).',
        ticket: {
          id: 'CCNP-ENT-053',
          from: 'Campus team',
          priority: 'P3',
          symptom: 'show spanning-tree vlan 10 on asw: root port p2, p1 blocking.'
        },
        diagnose: {
          q: 'All links are gigabit (cost 4). asw\'s path via dsw2 costs 4 + 4 = 8. What cost on asw p1 for VLAN 20 alone moves VLAN 20 to p2?',
          options: [
            'Any cost above 8, set with spanning-tree vlan 20 cost on p1',
            'Any cost above 4, set with spanning-tree cost on p2',
            'A lower port priority on asw p2'
          ],
          answer: 0,
          because: 'The root port has the lowest root path cost: the neighbour\'s cost plus the cost of the receiving port. A per-VLAN cost on p1 above 8 makes the path via dsw2 cheaper for that VLAN only.'
        },
        console: 'asw',
        hints: [
          '`show spanning-tree vlan 10` and `show spanning-tree vlan 20` on asw: compare root path cost and port costs.',
          '`interface p1`, `no spanning-tree cost` removes the cost for every VLAN.',
          '`spanning-tree vlan 20 cost 19` on asw p1.'
        ],
        build: () => {
          const tr = [{ n: 'p1', mode: 'trunk' }, { n: 'p2', mode: 'trunk' }, { n: 'p3', v: 10 }];
          const asw = SW('asw', tr, { vlans: [1, 10, 20] }); asw.ifaces.p1.stpCost = 50;
          return {
            devices: { dsw1: SW('dsw1', tr, { vlans: [1, 10, 20], stpPriorities: { 1: 4096, 10: 4096, 20: 4096 } }), dsw2: SW('dsw2', tr, { vlans: [1, 10, 20], stpPriorities: { 1: 8192, 10: 8192, 20: 8192 } }), asw },
            links: [L('asw', 'p1', 'dsw1', 'p1'), L('asw', 'p2', 'dsw2', 'p1'), L('dsw1', 'p2', 'dsw2', 'p2')]
          };
        },
        success: [
          { type: 'stp_root_port', dev: 'asw', vlan: 10, port: 'p1' },
          { type: 'stp_root_port', dev: 'asw', vlan: 20, port: 'p2' },
          { type: 'stp_root', dev: 'asw', vlan: 20, root: 'dsw1' }
        ],
        solution: [
          ['asw', 'enable'], ['asw', 'configure terminal'], ['asw', 'interface p1'], ['asw', 'no spanning-tree cost'], ['asw', 'spanning-tree vlan 20 cost 19'], ['asw', 'end'],
          ['asw', 'show spanning-tree vlan 20']
        ]
      },
      {
        id: 'ccnp-ent-pece-as-override',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["pece-as-override"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Run BGP to CEs that share one AS',
        story: 'Migration: customer A\'s two sites, ce1 and ce2, now run eBGP to their PEs instead of static routes. Both sites use AS 65100. Site 2 sees site 1, but ce1 has no route to site 2.',
        objective: 'Without changing the customer routers, make ce1 learn 172.16.2.0/24 over BGP so h1 reaches h2 across the MPLS core, while customer B stays separate.',
        ticket: {
          id: 'CCNP-ENT-054',
          from: 'Provider Operations',
          priority: 'P2',
          symptom: 'show ip bgp on ce1 lists only 172.16.1.0/24.'
        },
        diagnose: {
          q: 'pe1 advertises 172.16.2.0/24 to ce1 with AS path 65000 65100. Why does ce1 drop it?',
          options: [
            'eBGP loop prevention: ce1 sees its own AS 65100 in the path',
            'The route has no next hop',
            'ce1 only accepts routes from iBGP neighbors'
          ],
          answer: 0,
          because: 'A router drops an eBGP route whose AS path already contains its own AS. On the PE, as-override replaces the customer AS with the provider AS; allowas-in on the CE is the customer-side alternative.'
        },
        console: 'pe1',
        hints: [
          '`show ip bgp vpnv4 vrf A` on pe1: the route is there; compare with pe2\'s `show running-config`.',
          'pe2 already uses `neighbor 192.168.2.2 as-override` in `address-family ipv4 vrf A`.',
          'On pe1: `router bgp 65000`, `address-family ipv4 vrf A`, `neighbor 192.168.1.2 as-override`.'
        ],
        build: () => {
          const net = mplsLab();
          const d = net.devices, nb = (a, as, over) => [{ ip: ip(a), remoteAs: as, ...(over ? { asOverride: true } : {}) }];
          for (const [pe, n, over] of [['pe1', 1, false], ['pe2', 2, true]]) {
            d[pe].routes = d[pe].routes.filter(r => !(r.vrf === 'A' && r.dest === ip('172.16.' + n + '.0')));
            d[pe].bgp.vrfAf.A = { redistribute: { connected: {} }, neighbors: nb('192.168.' + n + '.2', 65100, over) };
          }
          for (const [ce, n] of [['ce1', 1], ['ce2', 2]]) Object.assign(d[ce], { routes: [], bgp: { asn: 65100, neighbors: nb('192.168.' + n + '.1', 65000), networks: ['172.16.' + n + '.0/24'], prefixLists: {} } });
          return net;
        },
        success: [
          { type: 'route_selected', dev: 'ce1', cidr: '172.16.2.0/24', proto: 'bgp' },
          { type: 'reachable_via', a: 'h1', b: 'h2', via: 'p' },
          { type: 'not_reachable', a: 'h1', b: 'hb' }
        ],
        solution: [
          ['pe1', 'enable'], ['pe1', 'configure terminal'], ['pe1', 'router bgp 65000'], ['pe1', 'address-family ipv4 vrf A'], ['pe1', 'neighbor 192.168.1.2 as-override'], ['pe1', 'end'],
          ['ce1', 'enable'], ['ce1', 'show ip bgp'], ['h1', 'ping h2']
        ]
      },
      {
        id: 'ccnp-ent-autorp-listener',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ip-multicast"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR'],
        title: 'Make Auto-RP work in a sparse-mode network',
        story: 'Change: the static RP was replaced with Auto-RP. r1 is now candidate RP and mapping agent (Loopback0, 1.1.1.1), and every interface runs PIM sparse mode. The encoder\'s channel 239.1.1.1 no longer reaches tv1 or tv2.',
        objective: 'Get the Auto-RP announcements and discovery messages through the sparse-mode network so every router learns RP 1.1.1.1 and both screens receive the stream. Keep the interfaces in sparse mode.',
        ticket: {
          id: 'CCNP-ENT-055',
          from: 'Facilities',
          priority: 'P2',
          symptom: 'show ip pim rp mapping on r3: no RP.'
        },
        diagnose: {
          q: 'Why do routers in a pure sparse-mode network never learn the Auto-RP mapping?',
          options: [
            'Auto-RP uses groups 224.0.1.39 and 224.0.1.40, which are flooded in dense mode; without an RP, sparse interfaces will not forward them',
            'Auto-RP needs a static RP for 224.0.1.40 on every router',
            'Auto-RP only works with IGMPv3'
          ],
          answer: 0,
          because: 'It is a chicken-and-egg problem: the RP is unknown until the messages arrive. ip pim autorp listener lets sparse interfaces flood the two Auto-RP groups in dense mode; sparse-dense-mode or BSR are the alternatives.'
        },
        console: 'r2',
        hints: [
          '`show ip pim autorp` and `show ip pim rp mapping` on r2 and r3.',
          'Routers that must forward the Auto-RP groups over sparse interfaces need `ip pim autorp listener`.',
          'Configure `ip pim autorp listener` on r1 and r2 (global configuration).'
        ],
        build: () => {
          const pimIf = (a, p, extra = {}) => iface(a, p, { pim: 'sparse', ...extra });
          const mrt = (id, ifs, routes, extra = {}) => ({ ...R(id, 'router', ifs, routes), multicastRouting: true, ...extra });
          return {
            devices: {
              enc: H('enc', '10.1.0.10', 24, '10.1.0.1'),
              tv1: { ...H('tv1', '10.3.0.10', 24, '10.3.0.1'), mcastJoins: [{ group: '239.1.1.1' }] },
              tv2: { ...H('tv2', '10.2.0.10', 24, '10.2.0.1'), mcastJoins: [{ group: '239.1.1.1' }] },
              r1: mrt('r1', { eth0: pimIf('10.1.0.1', 24), eth1: pimIf('10.0.12.1', 30), Loopback0: pimIf('1.1.1.1', 32, { kind: 'loopback' }) }, [{ dest: 0, mask: 0, via: ip('10.0.12.2') }],
                { autoRpAnnounce: { iface: 'Loopback0', scope: 16 }, autoRpDiscovery: { iface: 'Loopback0', scope: 16 } }),
              r2: mrt('r2', { eth0: pimIf('10.0.12.2', 30), eth1: pimIf('10.0.23.1', 30), eth2: pimIf('10.2.0.1', 24) },
                [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.12.1') }, { dest: ip('1.1.1.1'), mask: 32, via: ip('10.0.12.1') }, { dest: ip('10.3.0.0'), mask: 24, via: ip('10.0.23.2') }]),
              r3: mrt('r3', { eth0: pimIf('10.0.23.2', 30), eth1: pimIf('10.3.0.1', 24) }, [{ dest: 0, mask: 0, via: ip('10.0.23.1') }])
            },
            links: [L('enc', 'eth0', 'r1', 'eth0'), L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'), L('tv1', 'eth0', 'r3', 'eth1'), L('tv2', 'eth0', 'r2', 'eth2')],
            mcastSources: [{ dev: 'enc', group: '239.1.1.1' }]
          };
        },
        success: [
          { type: 'mcast_delivered', source: 'enc', group: '239.1.1.1', receiver: 'tv1' },
          { type: 'mcast_delivered', source: 'enc', group: '239.1.1.1', receiver: 'tv2' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip pim autorp listener'], ['r1', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'ip pim autorp listener'], ['r2', 'end'],
          ['r3', 'enable'], ['r3', 'show ip pim rp mapping']
        ]
      },
      {
        id: 'ccnp-ent-span-capture',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["span-rspan-erspan"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Configure Local SPAN mirroring to a packet probe',
        story: 'Intermittent microbursts between the application workstation VLAN and the upstream router require a live packet capture without interrupting production traffic forwarding.',
        objective: 'Create Local SPAN session 1 on sw1 mirroring both p1 (workstation) and p2 (uplink) in both directions to packet-capture probe port p4, then verify session state and host reachability.',
        ticket: {
          id: 'CCNP-ENT-056',
          from: 'Enterprise Assurance · NetOps',
          priority: 'P2',
          symptom: 'Capture probe on sw1/p4 receives zero mirrored packets from production ports p1 and p2.'
        },
        diagnose: {
          q: 'Why can a SPAN destination port not simultaneously act as a normal bidirectional access port or source in the same session?',
          options: [
            'The switch ASIC dedicates the SPAN destination port solely to emitting mirrored RX/TX copies toward the sniffer',
            'SPAN destination ports automatically form LACP EtherChannels with probes',
            'Local SPAN encapsulates every mirrored frame in GRE over OSPF Area 0'
          ],
          answer: 0,
          because: 'A SPAN destination interface leaves normal switching forwarding while transmitting copied ingress/egress frames from source ports directly to the capture appliance.'
        },
        console: 'sw1',
        hints: [
          'Check current SPAN sessions using `show monitor session all`.',
          'In global config on sw1, run `monitor session 1 source interface p1` and `monitor session 1 source interface p2`.',
          'Set the destination probe with `monitor session 1 destination interface p4` and verify `h1` reaches `srv`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.40.0.10', 24, '10.40.0.1'),
            probe: H('probe', '10.40.0.99', 24),
            srv: SRV('srv', '10.40.1.10', 24, '10.40.1.1', { 443: 'https' }),
            sw1: SW('sw1', [{ n: 'p1', v: 40 }, { n: 'p2', v: 40 }, { n: 'p4', v: 40 }], { vlans: [1, 40] }),
            r1: R('r1', 'router', { eth0: iface('10.40.0.1', 24), eth1: iface('10.40.1.1', 24) }),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'),
            L('r1', 'eth0', 'sw1', 'p2'),
            L('probe', 'eth0', 'sw1', 'p4'),
            L('srv', 'eth0', 'sw2', 'p1'),
            L('r1', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'span_session', dev: 'sw1', session: 1, sources: ['p1', 'p2'], destination: 'p4' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'monitor session 1 source interface p1'],
          ['sw1', 'monitor session 1 source interface p2'],
          ['sw1', 'monitor session 1 destination interface p4'],
          ['sw1', 'end'],
          ['sw1', 'show monitor session 1'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-urpf-edge',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["urpf"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["urpf"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['300-410 ENARSI'],
        title: 'Block WAN IP spoofing with Strict uRPF',
        story: 'Edge router r1 is accepting inbound packets on WAN interface eth1 bearing spoofed internal LAN source addresses (`10.10.0.50`). Enforce Unicast Reverse Path Forwarding so packets whose best reverse route does not exit eth1 are dropped immediately at ingress.',
        objective: 'Enable strict uRPF (`ip verify unicast source reachable-via rx`) on r1/eth1 so spoofed internal sources from ISP/ext fail ingress verification while legitimate traffic from ext (`203.0.113.2`) reaches srv.',
        ticket: {
          id: 'CCNP-ENT-057',
          from: 'Perimeter Security Operations',
          priority: 'P1',
          symptom: 'Spoofed packets carrying internal 10.10.0.0/24 source IPs enter through WAN interface eth1.'
        },
        diagnose: {
          q: 'How does Strict uRPF (`reachable-via rx`) treat a packet arriving on WAN eth1 with a spoofed source address in 10.10.0.0/24?',
          options: [
            'It looks up the source IP in the FIB; because the best route back to 10.10.0.0/24 points out eth0 rather than eth1, strict uRPF drops the packet',
            'It rewrites the source IP to 198.51.100.2 using PAT',
            'It forwards the packet out eth0 only if loose uRPF is disabled globally'
          ],
          answer: 0,
          because: 'Strict uRPF checks that the receiving interface matches the best FIB exit path back to the source prefix, making it ideal for single-homed edge links.'
        },
        console: 'r1',
        hints: [
          'Inspect `show ip interface eth1` and `show ip route` on r1.',
          'Configure `interface eth1` on r1 with `ip verify unicast source reachable-via rx`.',
          'Verify `ext` can still reach `srv` while spoofed `10.10.0.50` traffic from `ext` is dropped.'
        ],
        build: () => ({
          devices: {
            ext: H('ext', '203.0.113.2', 30, '203.0.113.1'),
            isp: R('isp', 'router', {
              eth0: iface('203.0.113.1', 30),
              eth1: iface('198.51.100.1', 30)
            }, [{ dest: ip('10.10.0.0'), mask: 24, via: ip('198.51.100.2') }]),
            r1: R('r1', 'router', {
              eth0: iface('10.10.0.1', 24),
              eth1: iface('198.51.100.2', 30)
            }, [{ dest: 0, mask: 0, via: ip('198.51.100.1') }]),
            sw1: SW2('sw1'),
            srv: SRV('srv', '10.10.0.10', 24, '10.10.0.1', { 443: 'https' })
          },
          links: [
            L('ext', 'eth0', 'isp', 'eth0'),
            L('isp', 'eth1', 'r1', 'eth1'),
            L('r1', 'eth0', 'sw1', 'p1'),
            L('srv', 'eth0', 'sw1', 'p2')
          ]
        }),
        success: [
          { type: 'urpf_enabled', dev: 'r1', iface: 'eth1', mode: 'rx' },
          { type: 'spoof_blocked', src: 'ext', spoofSrc: '10.10.0.50', dst: '10.10.0.10', proto: 'tcp', dport: 443 },
          { type: 'reachable', a: 'ext', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'interface eth1'],
          ['r1', 'ip verify unicast source reachable-via rx'],
          ['r1', 'end'],
          ['r1', 'show ip interface eth1'],
          ['ext', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-ospf-eigrp-redistribution',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing","eigrp-routing","route-redistribution"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing","eigrp-routing","route-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Fix OSPF and EIGRP boundary redistribution',
        story: 'ASBR r2 sits between the campus OSPF Area 0 core (r1) and a legacy EIGRP AS 100 wing (r3). Someone configured `redistribute ospf 1` under EIGRP without a seed metric, leaving r3 without any OSPF prefixes, and r2 is not advertising the branch prefix `10.3.0.0/24` into OSPF as E1.',
        objective: 'Fix EIGRP redistribution on r2 with explicit seed metric `10000 100 255 1 1500` so r3 learns `10.1.0.0/24` (`D EX`), add a static route on r2 to `10.3.0.0/24` via `10.0.23.2` redistributed into OSPF 1 as `metric-type 1` (`O E1`), and verify end-to-end reachability from h1 to srv.',
        ticket: {
          id: 'CCNP-ENT-058',
          from: 'Core Routing Team',
          priority: 'P1',
          symptom: 'EIGRP router r3 lacks campus routes and OSPF router r1 lacks the EIGRP branch subnet.'
        },
        diagnose: {
          q: 'Why does redistributing OSPF routes into EIGRP without a `metric` or `default-metric` advertise zero external prefixes?',
          options: [
            'EIGRP assigns redistributed non-EIGRP protocols an infinite seed metric by default unless bandwidth, delay, reliability, load, and MTU are specified',
            'OSPF LSAs carry native EIGRP K-values that drop over serial links',
            'EIGRP requires every external prefix to be configured with AD 255 first'
          ],
          answer: 0,
          because: 'Without a seed metric (in `redistribute ospf <pid> metric ...` or `default-metric`), EIGRP treats foreign routes as unreachable (infinite metric).'
        },
        console: 'r2',
        hints: [
          'Check `show ip route` on r1 and r3, plus `show running-config` on r2.',
          'Under `router eigrp 100` on r2, apply `redistribute ospf 1 metric 10000 100 255 1 1500`.',
          'On r2, add `ip route 10.3.0.0 255.255.255.0 10.0.23.2` and under `router ospf 1` configure `redistribute static subnets metric-type 1`.'
        ],
        build: () => {
          const r1 = R('r1', 'router', { eth0: iface('10.1.0.1', 24, { ospf: '0' }), eth1: iface('10.0.12.1', 30, { ospf: '0' }) });
          r1.ospf = {
            processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
            networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.1.0.0'), wildcard: ip('0.0.0.255'), area: '0' }]
          };
          const r2 = R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '0' }), eth1: iface('10.0.23.1', 30) });
          r2.ospf = {
            processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: [],
            networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }]
          };
          r2.eigrp = {
            asn: 100,
            networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.3') }],
            redistribute: { ospf: { pid: 1 } }
          };
          const r3 = R('r3', 'router', { eth0: iface('10.0.23.2', 30), eth1: iface('10.3.0.1', 24) });
          r3.eigrp = {
            asn: 100,
            networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.3') }, { address: ip('10.3.0.0'), wildcard: ip('0.0.0.255') }],
            passiveInterfaces: ['eth1']
          };
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              srv: SRV('srv', '10.3.0.10', 24, '10.3.0.1', { 443: 'https' }),
              sw1: SW2('sw1'),
              sw2: SW2('sw2'),
              r1, r2, r3
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'),
              L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'eigrp_neighbor', dev: 'r2', peer: 'r3' },
          { type: 'route_selected', dev: 'r3', cidr: '10.1.0.0/24', proto: 'eigrp', code: 'D EX' },
          { type: 'route_selected', dev: 'r1', cidr: '10.3.0.0/24', proto: 'ospf', code: 'O E1' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'],
          ['r2', 'router eigrp 100'],
          ['r2', 'redistribute ospf 1 metric 10000 100 255 1 1500'],
          ['r2', 'exit'],
          ['r2', 'ip route 10.3.0.0 255.255.255.0 10.0.23.2'],
          ['r2', 'router ospf 1'],
          ['r2', 'redistribute static subnets metric-type 1'],
          ['r2', 'end'],
          ['r1', 'show ip route ospf'],
          ['r3', 'show ip route eigrp'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-enarsi-eigrp-to-ospf-redistribution',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["route-redistribution","eigrp-to-ospf-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Redistribute EIGRP branch routes into OSPF',
        story: 'A new legacy EIGRP branch is connected to the OSPF campus through ASBR r2. The EIGRP adjacency is healthy and the branch LAN is present in the EIGRP domain, but redistribution is incomplete in both directions: headquarters cannot reach the branch LAN, and the branch has no usable campus route for return traffic.',
        objective: 'On r2, redistribute EIGRP AS 100 into OSPF process 1 with the subnets keyword, and redistribute OSPF process 1 into EIGRP AS 100 with an explicit seed metric. Verify r1 learns the branch LAN as O E2, r3 learns the campus LAN as D EX, and HTTPS works end to end.',
        ticket: { id: 'CCNP-ENT-074', from: 'Enterprise Routing · Branch Integration', priority: 'P1',
          symptom: 'r1 has no route to the EIGRP branch subnet 10.3.0.0/24, while r3 has no EIGRP external route back to the campus LAN 10.1.0.0/24.' },
        diagnose: {
          q: 'Why is the EIGRP branch LAN absent from the OSPF routing table on r1 even though r2 has both protocol adjacencies?',
          options: [
            'The two routing protocols form separate routing domains; r2 needs explicit redistribution policies in both directions, including an EIGRP seed metric',
            'OSPF cannot install routes whose source protocol is EIGRP',
            'The branch LAN must be configured as an OSPF area on r3 before redistribution can work'
          ],
          answer: 0,
          because: 'Routing protocol adjacencies exchange routes only within their own protocol. Bidirectional reachability requires explicit redistribution in both directions, and EIGRP needs a finite seed metric for OSPF routes.'
        },
        console: 'r2',
        hints: [
          'Check show ip route on r1 and r3, then confirm r2 has both an OSPF neighbor and an EIGRP neighbor.',
          'Enter router ospf 1 on r2 and use redistribute eigrp 100 subnets.',
          'On r3, verify 10.1.0.0/24 appears as D EX; on r1, verify 10.3.0.0/24 appears as O E2, then test HTTPS from h1 to srv.'
        ],
        build: () => {
          const r1 = { ...R('r1', 'router', { eth0: iface('10.1.0.1', 24, { ospf: '0' }), eth1: iface('10.0.12.1', 30, { ospf: '0' }) }),
            ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
              networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.1.0.0'), wildcard: ip('0.0.0.255'), area: '0' }] } };
          const r2 = { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '0' }), eth1: iface('10.0.23.1', 30) }),
            ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: [],
              networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] },
            eigrp: { asn: 100, networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.3') }], redistribute: { ospf: { pid: 1 } } } };
          const r3 = { ...R('r3', 'router', { eth0: iface('10.0.23.2', 30), eth1: iface('10.3.0.1', 24) }),
            eigrp: { asn: 100, networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.3') }, { address: ip('10.3.0.0'), wildcard: ip('0.0.0.255') }], passiveInterfaces: ['eth1'] } };
          return {
            devices: { h1: H('h1', '10.1.0.10', 24, '10.1.0.1'), srv: SRV('srv', '10.3.0.10', 24, '10.3.0.1', { 443: 'https' }),
              sw1: SW2('sw1'), sw2: SW2('sw2'), r1, r2, r3 },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'),
              L('r2', 'eth1', 'r3', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'eigrp_neighbor', dev: 'r2', peer: 'r3' },
          { type: 'route_selected', dev: 'r1', cidr: '10.3.0.0/24', proto: 'ospf', code: 'O E2' },
          { type: 'route_selected', dev: 'r3', cidr: '10.1.0.0/24', proto: 'eigrp', code: 'D EX' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 1'],
          ['r2', 'redistribute eigrp 100 subnets'], ['r2', 'exit'],
          ['r2', 'router eigrp 100'],
          ['r2', 'redistribute ospf 1 metric 10000 100 255 1 1500'], ['r2', 'end'],
          ['r1', 'show ip route ospf'], ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-enarsi-static-to-eigrp-redistribution',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["route-redistribution","static-to-eigrp-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Redistribute a static service route into EIGRP',
        story: 'A newly acquired service segment sits behind a non-EIGRP edge router. The EIGRP core has a healthy adjacency to the redistribution router, and the edge has a return route to the campus, but the service prefix is missing from the enterprise routing domain.',
        objective: 'On r2, redistribute the existing static route for 10.30.0.0/24 into EIGRP AS 100 with an explicit five-part seed metric. Verify r1 installs the prefix as an EIGRP external route (D EX) and h1 can reach the HTTPS service.',
        ticket: { id: 'CCNP-ENT-075', from: 'Enterprise Routing · Service Onboarding', priority: 'P1',
          symptom: 'The service edge can return traffic to campus, but EIGRP routers have no route to the newly onboarded 10.30.0.0/24 service segment.' },
        diagnose: {
          q: 'Why does the static service prefix not appear in the EIGRP routing table on r1?',
          options: [
            'Static routes are not injected into EIGRP unless r2 explicitly redistributes them with a finite EIGRP seed metric',
            'EIGRP neighbors cannot learn prefixes that are not configured on a loopback interface',
            'The edge router must join EIGRP AS 100 even when the static route is redistributed by r2'
          ],
          answer: 0,
          because: 'EIGRP does not automatically advertise a router static route to its neighbors. The boundary router must redistribute static routes and provide the bandwidth, delay, reliability, load and MTU seed metric.'
        },
        console: 'r2',
        hints: [
          'Check show ip route on r2 and r1. Confirm r2 already has a static route to 10.30.0.0/24 and the EIGRP adjacency is up.',
          'Under router eigrp 100 on r2, redistribute static with a finite five-part metric.',
          'Verify 10.30.0.0/24 appears on r1 as D EX, then test TCP/443 reachability from h1 to srv.'
        ],
        build: () => {
          const r1 = { ...R('r1', 'router', { eth0: iface('10.10.0.1', 24), eth1: iface('10.0.12.1', 30) }),
            eigrp: { asn: 100, networks: [{ address: ip('10.10.0.0'), wildcard: ip('0.0.0.255') },
              { address: ip('10.0.12.0'), wildcard: ip('0.0.0.3') }] } };
          const r2 = { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30), eth1: iface('10.0.23.1', 30) },
            [{ dest: ip('10.30.0.0'), mask: 24, via: ip('10.0.23.2') }]),
            eigrp: { asn: 100, networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3') }] } };
          const r3 = R('r3', 'router', { eth0: iface('10.0.23.2', 30), eth1: iface('10.30.0.1', 24) },
            [{ dest: ip('10.10.0.0'), mask: 24, via: ip('10.0.23.1') }]);
          return {
            devices: { h1: H('h1', '10.10.0.10', 24, '10.10.0.1'),
              srv: SRV('srv', '10.30.0.10', 24, '10.30.0.1', { 443: 'https' }),
              sw1: SW2('sw1'), sw2: SW2('sw2'), r1, r2, r3 },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'),
              L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'route_selected', dev: 'r1', cidr: '10.30.0.0/24', proto: 'eigrp', code: 'D EX' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router eigrp 100'],
          ['r2', 'redistribute static metric 10000 100 255 1 1500'], ['r2', 'end'],
          ['r1', 'show ip route eigrp'], ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-enarsi-static-to-ospf-redistribution',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["route-redistribution","static-to-ospf-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Redistribute a static service route into OSPF',
        story: 'A service segment has been added behind a non-OSPF edge router. The ASBR r2 already has a valid static route to the service subnet and a healthy OSPF adjacency to campus router r1, but the campus routing table does not contain the service prefix and users cannot reach HTTPS.',
        objective: 'On r2, redistribute the existing static route for 203.0.113.0/24 into OSPF process 1 with the subnets keyword. Verify r1 installs the prefix as an OSPF external type-2 route (O E2), then prove h1 reaches the HTTPS service on srv.',
        ticket: { id: 'CCNP-ENT-077', from: 'Enterprise Routing · Static Service Onboarding', priority: 'P1',
          symptom: 'The ASBR can reach the new service subnet through its static route, but the OSPF campus has no route to 203.0.113.0/24.' },
        diagnose: {
          q: 'r2 has a valid static route to 203.0.113.0/24 and its OSPF adjacency is FULL, but r1 has no route to the service. What is missing?',
          options: [
            'Redistribution of static routes into OSPF process 1 on r2, including the subnets keyword for the classless /24 prefix',
            'An OSPF neighbor statement on the service edge router r3',
            'A default route on r1 pointing directly to the service subnet'
          ],
          answer: 0,
          because: 'A static route in the ASBR routing table is not automatically advertised by OSPF. The boundary router must explicitly redistribute static routes; the subnets keyword includes classless prefixes such as this /24.'
        },
        console: 'r2',
        hints: [
          'Check show ip route on r2 and confirm 203.0.113.0/24 is already installed through next hop 10.0.23.2.',
          'Confirm the r1-r2 OSPF adjacency is FULL; the missing step is route redistribution on r2.',
          'Under router ospf 1 on r2, enter redistribute static subnets. Verify O E2 on r1 and test TCP/443 from h1 to srv.'
        ],
        build: () => {
          const r1 = { ...R('r1', 'router', { eth0: iface('10.1.0.1', 24, { ospf: '0' }), eth1: iface('10.0.12.1', 30, { ospf: '0' }) }),
            ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
              networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.1.0.0'), wildcard: ip('0.0.0.255'), area: '0' }] } };
          const r2 = { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '0' }), eth1: iface('10.0.23.1', 30) },
            [{ dest: ip('203.0.113.0'), mask: 24, via: ip('10.0.23.2') }]),
            ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: [],
              networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] } };
          const r3 = R('r3', 'router', { eth0: iface('10.0.23.2', 30), eth1: iface('203.0.113.1', 24) },
            [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.23.1') }]);
          return {
            devices: { h1: H('h1', '10.1.0.10', 24, '10.1.0.1'), srv: SRV('srv', '203.0.113.10', 24, '203.0.113.1', { 443: 'https' }),
              sw1: SW2('sw1'), sw2: SW2('sw2'), r1, r2, r3 },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'),
              L('r2', 'eth1', 'r3', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'route_selected', dev: 'r1', cidr: '203.0.113.0/24', proto: 'ospf', code: 'O E2' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 1'],
          ['r2', 'redistribute static subnets'], ['r2', 'end'],
          ['r1', 'show ip route ospf'], ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-enarsi-bgp-to-ospf-redistribution',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["route-redistribution","bgp-to-ospf-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Redistribute an external BGP service route into OSPF',
        story: 'A newly connected external provider advertises the 203.0.113.0/24 service network to ASBR r2 over eBGP. The BGP session is established and r2 has selected the provider route, while the OSPF campus adjacency is healthy; however, campus router r1 has no route to the service and users cannot reach the HTTPS endpoint.',
        objective: 'On r2, redistribute the locally configured BGP process (AS 65001) into OSPF process 1 with the subnets keyword. Verify r1 installs 203.0.113.0/24 as an OSPF external type-2 route (O E2), then prove h1 reaches the HTTPS service on srv.',
        ticket: { id: 'CCNP-ENT-076', from: 'Enterprise Routing · Provider Route Onboarding', priority: 'P1',
          symptom: 'The eBGP provider route is present on r2 but is not propagated into the OSPF campus, leaving 203.0.113.0/24 unreachable from h1.' },
        diagnose: {
          q: 'The eBGP peer is established and r2 selects 203.0.113.0/24, but r1 has no route to that service prefix. What is missing?',
          options: [
            'Explicit redistribution of the local BGP process (AS 65001) into OSPF process 1 on r2, including the subnets keyword for the /24 network',
            'An OSPF neighbor statement on the provider router r3',
            'A BGP network statement for the campus LAN on r1'
          ],
          answer: 0,
          because: 'BGP and OSPF maintain separate routing information. The ASBR must explicitly inject the selected BGP route into OSPF; the subnets keyword ensures the classless /24 prefix is included.'
        },
        console: 'r2',
        hints: [
          'Check show ip bgp and show ip route on r2. Confirm the eBGP session to r3 is established and 203.0.113.0/24 is selected.',
          'Confirm r1-r2 OSPF adjacency is already FULL; the missing step is redistribution on r2, not a new neighbor.',
          'Under router ospf 1 on r2, enter redistribute bgp 65001 subnets. Verify O E2 on r1 and test TCP/443 from h1 to srv.'
        ],
        build: () => {
          const r1 = { ...R('r1', 'router', { eth0: iface('10.1.0.1', 24, { ospf: '0' }), eth1: iface('10.0.12.1', 30, { ospf: '0' }) }),
            ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
              networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.1.0.0'), wildcard: ip('0.0.0.255'), area: '0' }] } };
          const r2 = { ...R('r2', 'router', { eth0: iface('10.0.12.2', 30, { ospf: '0' }), eth1: iface('10.0.23.1', 30) }),
            ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: [],
              networks: [{ address: ip('10.0.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] },
            bgp: { asn: 65001, neighbors: [{ ip: ip('10.0.23.2'), remoteAs: 65002 }], networks: [], prefixLists: {} } };
          const r3 = { ...R('r3', 'router', { eth0: iface('10.0.23.2', 30), eth1: iface('203.0.113.1', 24) },
            [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.23.1') }]),
            bgp: { asn: 65002, neighbors: [{ ip: ip('10.0.23.1'), remoteAs: 65001 }], networks: ['203.0.113.0/24'], prefixLists: {} } };
          return {
            devices: { h1: H('h1', '10.1.0.10', 24, '10.1.0.1'), srv: SRV('srv', '203.0.113.10', 24, '203.0.113.1', { 443: 'https' }),
              sw1: SW2('sw1'), sw2: SW2('sw2'), r1, r2, r3 },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('r1', 'eth1', 'r2', 'eth0'),
              L('r2', 'eth1', 'r3', 'eth0'), L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'bgp_session', dev: 'r2', peer: 'r3' },
          { type: 'bgp_route', dev: 'r2', cidr: '203.0.113.0/24' },
          { type: 'route_selected', dev: 'r1', cidr: '203.0.113.0/24', proto: 'ospf', code: 'O E2' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 1'],
          ['r2', 'redistribute bgp 65001 subnets'], ['r2', 'end'],
          ['r1', 'show ip route ospf'], ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-bpdu-guard-errdisable',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["spanning-tree"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Automate BPDU Guard err-disable recovery & port hardening',
        story: 'A user plugged a desk mini-switch into sw1/p1, triggering BPDU Guard err-disable. Facilities already removed the mini-switch and reconnected workstation pc1, yet p1 remains err-disabled because errdisable auto-recovery is disabled. Sibling edge port p2 also lacks PortFast and BPDU Guard.',
        objective: 'Enable `errdisable recovery cause bpduguard` on sw1 so cleared edge port p1 recovers automatically, harden access port p2 with `spanning-tree portfast` and `spanning-tree bpduguard enable`, and verify both pc1 and pc2 reach srv.',
        ticket: {
          id: 'CCNP-ENT-059',
          from: 'Campus Access Engineering',
          priority: 'P2',
          symptom: 'Workstation port p1 stays err-disabled after rogue switch removal and p2 lacks BPDU Guard protection.'
        },
        diagnose: {
          q: 'Why does enabling `errdisable recovery cause bpduguard` safely restore service after the rogue bridge is physically removed?',
          options: [
            'The switch automatically re-enables bpduguard-disabled ports once BPDUs cease arriving, while re-tripping immediately if another switch is attached',
            'It permanently disables STP on every trunk and access port',
            'It turns every access port into a Root Guard uplink'
          ],
          answer: 0,
          because: 'Configuring `errdisable recovery cause bpduguard` automates recovery for cleared edge violations without sacrificing loop protection if BPDUs resume.'
        },
        console: 'sw1',
        hints: [
          'Run `show interfaces status err-disabled` and `show errdisable recovery` on sw1.',
          'Configure global `errdisable recovery cause bpduguard` on sw1 to bring cleared port p1 back online.',
          'Enter `interface p2` and apply `spanning-tree portfast` and `spanning-tree bpduguard enable`.'
        ],
        build: () => ({
          devices: {
            pc1: H('pc1', '10.60.0.10', 24),
            pc2: H('pc2', '10.60.0.20', 24),
            srv: SRV('srv', '10.60.0.50', 24, null, { 443: 'https' }),
            sw1: {
              id: 'sw1',
              kind: 'switch',
              vlans: [1, 10],
              ifaces: {
                p1: { up: true, vlan: 10, accessVlan: 10, portfast: true, bpduGuard: true, errDisabled: true, errReason: 'bpduguard' },
                p2: { up: true, vlan: 10, accessVlan: 10 },
                p3: { up: true, vlan: 10, accessVlan: 10 }
              }
            }
          },
          links: [
            L('pc1', 'eth0', 'sw1', 'p1'),
            L('pc2', 'eth0', 'sw1', 'p2'),
            L('srv', 'eth0', 'sw1', 'p3')
          ]
        }),
        success: [
          { type: 'errdisable_recovery', dev: 'sw1', cause: 'bpduguard' },
          { type: 'portfast', dev: 'sw1', port: 'p2' },
          { type: 'bpdu_guard', dev: 'sw1', port: 'p2' },
          { type: 'reachable', a: 'pc1', b: 'srv', proto: 'tcp', dport: 443 },
          { type: 'reachable', a: 'pc2', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'errdisable recovery cause bpduguard'],
          ['sw1', 'interface p2'],
          ['sw1', 'spanning-tree portfast'],
          ['sw1', 'spanning-tree bpduguard enable'],
          ['sw1', 'end'],
          ['sw1', 'show errdisable recovery'],
          ['pc1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-storm-control-access',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ip-multicast","layer2-security"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Harden access edges with broadcast and multicast storm control',
        story: 'Multicast video test tools and buggy virtual NICs on floor switch sw1 caused CPU/link saturation across the server VLAN. Apply dual broadcast (<=15%) and multicast (<=20%) storm thresholds with `shutdown` action on edge ports p1 and p2.',
        objective: 'Configure `storm-control broadcast level 15`, `storm-control multicast level 20`, and `storm-control action shutdown` on sw1 ports p1 and p2 while keeping pc1 and pc2 able to reach srv.',
        ticket: {
          id: 'CCNP-ENT-060',
          from: 'Campus Switching Standards',
          priority: 'P2',
          symptom: 'Unbounded broadcast and multicast bursts on edge ports overwhelm shared uplinks.'
        },
        diagnose: {
          q: 'Why combine both broadcast and multicast `storm-control` thresholds with `action shutdown` on edge ports?',
          options: [
            'It caps both BUM flood vectors independently and isolates misbehaving edge hosts cleanly by shutting down offending access ports',
            'It turns edge ports into private VLAN promiscuous trunks',
            'It disables ARP resolution on downstream workstations'
          ],
          answer: 0,
          because: 'Independent broadcast/multicast rising thresholds protect campus uplinks from both ARP storms and unintended multicast floods.'
        },
        console: 'sw1',
        hints: [
          'Enter `interface p1` and `interface p2` on `sw1`.',
          'Configure `storm-control broadcast level 15`, `storm-control multicast level 20`, and `storm-control action shutdown` on each.',
          'Check status with `show storm-control`.'
        ],
        build: () => ({
          devices: {
            pc1: H('pc1', '10.65.0.10', 24),
            pc2: H('pc2', '10.65.0.20', 24),
            srv: SRV('srv', '10.65.0.50', 24, null, { 443: 'https' }),
            sw1: SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 10 }, { n: 'p3', v: 10 }], { vlans: [1, 10] })
          },
          links: [
            L('pc1', 'eth0', 'sw1', 'p1'),
            L('pc2', 'eth0', 'sw1', 'p2'),
            L('srv', 'eth0', 'sw1', 'p3')
          ]
        }),
        success: [
          { type: 'storm_control', dev: 'sw1', port: 'p1', kind: 'broadcast', maxLevel: 15, action: 'shutdown' },
          { type: 'storm_control', dev: 'sw1', port: 'p1', kind: 'multicast', maxLevel: 20, action: 'shutdown' },
          { type: 'storm_control', dev: 'sw1', port: 'p2', kind: 'broadcast', maxLevel: 15, action: 'shutdown' },
          { type: 'storm_control', dev: 'sw1', port: 'p2', kind: 'multicast', maxLevel: 20, action: 'shutdown' },
          { type: 'reachable', a: 'pc1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'interface p1'], ['sw1', 'storm-control broadcast level 15'], ['sw1', 'storm-control multicast level 20'], ['sw1', 'storm-control action shutdown'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'storm-control broadcast level 15'], ['sw1', 'storm-control multicast level 20'], ['sw1', 'storm-control action shutdown'], ['sw1', 'end'],
          ['sw1', 'show storm-control'], ['pc1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-aaa-ssh-policy',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["route-policy","secure-device-access"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["aaa"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Enforce AAA authentication list and SSHv2 management lockdown',
        story: 'Core router r1 was deployed out-of-box with a shared VTY Telnet line password, default hostname, and no `aaa new-model`. Standardize device access using a named AAA login method list (`MGMT`) and SSHv2-only transport.',
        objective: 'Configure `hostname CORE-R1`, `ip domain-name corp.local`, 2048-bit RSA keys, `ip ssh version 2`, `aaa new-model`, `aaa authentication login MGMT local`, local admin `secops` with `secret Str0ngSec!`, and apply `login authentication MGMT` + `transport input ssh` to `line vty 0 4`.',
        ticket: {
          id: 'CCNP-ENT-061',
          from: 'Infrastructure Hardening Audit',
          priority: 'P1',
          symptom: 'Core router accepts unauthenticated/legacy Telnet line logins and lacks AAA method-list control.'
        },
        diagnose: {
          q: 'Why must `aaa new-model` be enabled before binding `login authentication MGMT` under `line vty 0 4`?',
          options: [
            'Named AAA authentication method lists require `aaa new-model` globally before VTY lines can reference them instead of legacy `login` / `login local`',
            '`aaa new-model` automatically unlocks cleartext Telnet on port 23',
            'SSHv2 replaces `username` credentials with SNMPv2c community strings'
          ],
          answer: 0,
          because: 'Enabling `aaa new-model` switches IOS from legacy line passwords to centralized named AAA authentication lists like `MGMT`.'
        },
        console: 'r1',
        hints: [
          'Set `hostname CORE-R1`, `ip domain-name corp.local`, `crypto key generate rsa modulus 2048`, and `ip ssh version 2`.',
          'Enable `aaa new-model`, `aaa authentication login MGMT local`, and `username secops privilege 15 secret Str0ngSec!`.',
          'Under `line vty 0 4`, configure `login authentication MGMT` and `transport input ssh`.'
        ],
        build: () => {
          const r1 = R('r1', 'router', { eth0: iface('10.50.0.1', 24) });
          r1.hostname = 'Router';
          r1.vty = { range: [0, 4], login: 'line', password: 'cisco', transportInput: ['telnet'] };
          return {
            devices: {
              secjump: H('secjump', '10.50.0.10', 24, '10.50.0.1'),
              r1,
              sw1: SW2('sw1')
            },
            links: [L('secjump', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2')]
          };
        },
        success: [
          { type: 'login', from: 'secjump', ip: '10.50.0.1', proto: 'ssh', user: 'secops', expect: true },
          { type: 'login', from: 'secjump', ip: '10.50.0.1', proto: 'telnet', user: 'secops', expect: false }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'hostname CORE-R1'],
          ['r1', 'ip domain-name corp.local'],
          ['r1', 'crypto key generate rsa modulus 2048'],
          ['r1', 'ip ssh version 2'],
          ['r1', 'aaa new-model'],
          ['r1', 'aaa authentication login MGMT local'],
          ['r1', 'username secops privilege 15 secret Str0ngSec!'],
          ['r1', 'line vty 0 4'],
          ['r1', 'login authentication MGMT'],
          ['r1', 'transport input ssh'],
          ['r1', 'end'],
          ['r1', 'show ip ssh']
        ]
      },
      {
        id: 'ccnp-ent-bgp-community-tag',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-routing","route-policy"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Prevent internal BGP prefix leaks with no-export communities',
        story: 'Production BGP Leak Pattern (ENARSI 1.11.e): branch router r1 advertises internal management network 10.92.0.0/24 alongside public block 198.51.100.0/24 over iBGP to aggregation hub r2. Route-map TAG-INTERNAL on r1 already stamps 10.92.0.0/24 with `set community no-export`, yet upstream ISP r3 still sees 10.92.0.0/24 in its BGP table because communities were never transmitted.',
        objective: 'Enable community propagation (`neighbor 10.92.12.2 send-community`) on r1 toward iBGP hub r2 so r2 retains internal prefix 10.92.0.0/24 while withholding it from eBGP ISP r3. Verify 198.51.100.0/24 stays reachable end-to-end.',
        ticket: {
          id: 'CCNP-ENT-062',
          from: 'WAN Routing Engineering · BGP Leak',
          priority: 'P1',
          symptom: 'Upstream ISP r3 receives internal prefix 10.92.0.0/24 even though route-map TAG-INTERNAL sets no-export.'
        },
        diagnose: {
          q: 'Why is ISP r3 still learning 10.92.0.0/24 even though r1 applies `set community no-export` in its outbound route-map?',
          options: [
            'Cisco IOS strips BGP communities by default until `neighbor <ip> send-community` is explicitly configured on the advertising speaker',
            'iBGP peers automatically drop `198.51.100.0/24` unless OSPF area 0 carries all communities',
            'The `no-export` community only suppresses routes between iBGP peers in the same AS'
          ],
          answer: 0,
          because: 'BGP community attributes are NOT sent to neighbors by default in IOS; `neighbor ... send-community` must be configured so `r2` receives `no-export` and blocks re-advertising the prefix across eBGP.'
        },
        console: 'r1',
        hints: [
          'Inspect `show ip bgp 10.92.0.0` on r2 and r3, then check `show running-config` on r1.',
          'Under `router bgp 65100` on r1, configure `neighbor 10.92.12.2 send-community`.',
          'Re-check `show ip bgp` on r2 (still learns 10.92.0.0/24) and r3 (10.92.0.0/24 absent, 198.51.100.0/24 present).'
        ],
        build: () => ({
          devices: {
            pub_srv: SRV('pub_srv', '198.51.100.10', 24, '198.51.100.1', { 443: 'https' }),
            isp_host: H('isp_host', '203.0.113.10', 24, '203.0.113.1'),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.92.0.1', 24), eth1: iface('198.51.100.1', 24), eth2: iface('10.92.12.1', 30) }),
              bgp: {
                asn: 65100,
                neighbors: [{ ip: ip('10.92.12.2'), remoteAs: 65100, outRouteMap: 'TAG-INTERNAL' }],
                networks: ['10.92.0.0/24', '198.51.100.0/24'],
                prefixLists: {
                  'INTERNAL-PFX': [{ seq: 10, action: 'permit', dest: ip('10.92.0.0'), mask: 24 }]
                }
              },
              routeMaps: {
                'TAG-INTERNAL': [
                  { seq: 10, action: 'permit', match: { prefixList: 'INTERNAL-PFX' }, set: { community: { values: ['no-export'], additive: false } } },
                  { seq: 20, action: 'permit', match: {}, set: {} }
                ]
              }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.92.12.2', 30), eth1: iface('10.92.23.1', 30) }),
              bgp: {
                asn: 65100,
                neighbors: [{ ip: ip('10.92.12.1'), remoteAs: 65100, nextHopSelf: true }, { ip: ip('10.92.23.2'), remoteAs: 65000 }],
                networks: [],
                prefixLists: {}
              }
            },
            r3: {
              ...R('r3', 'router', { eth0: iface('10.92.23.2', 30), eth1: iface('203.0.113.1', 24) }),
              bgp: {
                asn: 65000,
                neighbors: [{ ip: ip('10.92.23.1'), remoteAs: 65100 }],
                networks: ['203.0.113.0/24'],
                prefixLists: {}
              }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('pub_srv', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'),
            L('r1', 'eth2', 'r2', 'eth0'),
            L('r2', 'eth1', 'r3', 'eth0'),
            L('isp_host', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'bgp_route', dev: 'r2', cidr: '10.92.0.0/24' },
          { type: 'bgp_route', dev: 'r3', cidr: '198.51.100.0/24' },
          { type: 'bgp_route_absent', dev: 'r3', cidr: '10.92.0.0/24' },
          { type: 'reachable', a: 'pub_srv', b: 'isp_host' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'router bgp 65100'],
          ['r1', 'neighbor 10.92.12.2 send-community'],
          ['r1', 'end'],
          ['r3', 'show ip bgp'],
          ['pub_srv', 'ping isp_host']
        ]
      },
      {
        id: 'ccnp-ent-copp-acl-policing',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["copp","access-control-lists"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["copp","ipv4-acls"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Shield management plane from ICMP flood via ACL policing',
        story: 'Edge router r1 sits in front of core control server ctrl_srv across a constrained 2 Mbit/s transit link (r1 eth1). A 4 Mbit/s ICMP probe flood from the access subnet saturates the link and starves critical SSH management sessions (`mgmt` flow loses over 50% of traffic).',
        objective: 'On r1, match ICMP traffic via extended ACL `ICMP-FLOOD` and class-map `CM-ICMP-FLOOD`, rate-limit it to `500000` bps (`exceed-action drop`) inside policy-map `PM-EDGE-POLICE`, and attach it as an ingress service-policy on `eth0` so SSH management passes cleanly with zero delay.',
        ticket: {
          id: 'CCNP-ENT-063',
          from: 'SecOps · Infrastructure Policing',
          priority: 'P1',
          symptom: 'SSH management sessions to ctrl_srv drop packets during an unthrottled ICMP flood.'
        },
        diagnose: {
          q: 'Why does an ingress MQC policer matching an ICMP ACL restore SSH management health?',
          options: [
            'Policing ICMP at ingress `eth0` discards excess flood datagrams at 500 kbps before they ever compete for buffer/serialization on congested egress `eth1`',
            'Policing disables all IPv4 routing on `eth1`',
            'An extended ACL automatically encrypts SSH sessions without policing'
          ],
          answer: 0,
          because: 'Applying CoPP-style ACL classification and ingress policing drops abusive flood classes early so legitimate control/management traffic has unobstructed egress capacity.'
        },
        console: 'r1',
        hints: [
          'Check `show policy-map interface eth0` and `eth1` on r1.',
          'Create `ip access-list extended ICMP-FLOOD` -> `permit icmp any any`, and `class-map match-any CM-ICMP-FLOOD` -> `match access-group name ICMP-FLOOD`.',
          'Under `policy-map PM-EDGE-POLICE` -> `class CM-ICMP-FLOOD`: `police 500000 conform-action transmit exceed-action drop`, then apply `service-policy input PM-EDGE-POLICE` on `eth0`.'
        ],
        build: () => ({
          devices: {
            ops_pc: H('ops_pc', '10.93.0.10', 24, '10.93.0.1'),
            probe: H('probe', '10.93.0.20', 24, '10.93.0.1'),
            ctrl_srv: SRV('ctrl_srv', '10.93.2.10', 24, '10.93.2.1', { 22: 'ssh', 514: 'syslog' }),
            r1: R('r1', 'router', { eth0: iface('10.93.0.1', 24), eth1: iface('10.93.12.1', 30, { rateKbps: 2000 }) },
              [{ dest: ip('10.93.2.0'), mask: 24, via: ip('10.93.12.2') }]),
            r2: R('r2', 'router', { eth0: iface('10.93.12.2', 30), eth1: iface('10.93.2.1', 24) },
              [{ dest: ip('10.93.0.0'), mask: 24, via: ip('10.93.12.1') }]),
            sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw2: SW2('sw2')
          },
          links: [
            L('ops_pc', 'eth0', 'sw1', 'p1'), L('probe', 'eth0', 'sw1', 'p2'), L('r1', 'eth0', 'sw1', 'p3'),
            L('r1', 'eth1', 'r2', 'eth0'),
            L('ctrl_srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
          ],
          traffic: [
            { id: 'mgmt', src: 'ops_pc', dst: 'ctrl_srv', proto: 'tcp', dport: 22, dscp: 24, kbps: 400 },
            { id: 'icmp_flood', src: 'probe', dst: 'ctrl_srv', proto: 'icmp', dscp: 0, kbps: 4000 }
          ]
        }),
        success: [
          { type: 'flow_quality', flow: 'mgmt', maxLossPct: 1, lowDelay: true },
          { type: 'reachable', a: 'ops_pc', b: 'ctrl_srv', proto: 'tcp', dport: 22 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended ICMP-FLOOD'],
          ['r1', 'permit icmp any any'],
          ['r1', 'exit'],
          ['r1', 'class-map match-any CM-ICMP-FLOOD'],
          ['r1', 'match access-group name ICMP-FLOOD'],
          ['r1', 'exit'],
          ['r1', 'policy-map PM-EDGE-POLICE'],
          ['r1', 'class CM-ICMP-FLOOD'],
          ['r1', 'police 500000 conform-action transmit exceed-action drop'],
          ['r1', 'exit'],
          ['r1', 'exit'],
          ['r1', 'interface eth0'],
          ['r1', 'service-policy input PM-EDGE-POLICE'],
          ['r1', 'end'],
          ['r1', 'show policy-map interface eth0']
        ]
      },
      {
        id: 'ccnp-ent-netops-telemetry-intent',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["snmp","ntp","syslog"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["snmp","ntp","syslog"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Reconcile NetOps SNMP, NTP & Syslog telemetry drift',
        story: 'Post-Playbook Assurance Audit (ENCOR 4.0 / ENARSI 4.1): an automated provisioning pipeline brought up OSPFv2 between r1 and r2, but closed-loop telemetry verification flagged three configuration drifts on r1: default community `public` was left exposed without an NMS ACL, NTP points to decommissioned host `10.94.2.99`, and Syslog logging stops at severity `errors` (3) instead of `informational` (6).',
        objective: 'On r1, replace `public` with ACL-restricted `netops-ro` (`access-list 10 permit host 10.94.2.10` + `snmp-server community netops-ro RO 10`), point NTP and Syslog (`trap informational`) to NMS `10.94.2.10`, save the config (`write memory`), and confirm rogue LAN hosts cannot poll SNMP.',
        ticket: {
          id: 'CCNP-ENT-064',
          from: 'Catalyst Center · Telemetry Assurance',
          priority: 'P2',
          symptom: 'Intent compliance check reports weak SNMP community `public`, unsynchronized NTP clock, and missing informational Syslog events.'
        },
        diagnose: {
          q: 'Why does closed-loop NetOps assurance assert both ACL-scoped SNMP access and `informational` syslog severity after config push?',
          options: [
            'Leaving default `public` exposes device MIBs to arbitrary LAN hosts, while severity `errors` (3) drops link/config notifications (severity 5–6) needed for telemetry correlation',
            'Setting `logging trap informational` disables NTP time synchronization automatically',
            'YANG telemetry requires removing OSPF router-IDs'
          ],
          answer: 0,
          because: 'Closed-loop automation checks operational telemetry state and least-privilege MIB access—requiring an ACL-bound community string, valid NTP server, and severity 6 (informational) event export.'
        },
        console: 'r1',
        hints: [
          'Remove `no snmp-server community public`, add `access-list 10 permit host 10.94.2.10`, and set `snmp-server community netops-ro RO 10`.',
          'Fix time and events: `no ntp server 10.94.2.99`, `ntp server 10.94.2.10`, `no logging host 10.94.2.99`, `logging host 10.94.2.10`, `logging trap informational`.',
          'Finish with `write memory` so syslog records configuration intent cleanly.'
        ],
        build: () => ({
          devices: {
            rogue_lan: H('rogue_lan', '10.94.1.50', 24, '10.94.1.1'),
            nms: Object.assign(SRV('nms', '10.94.2.10', 24, '10.94.2.1', { 123: 'ntp', 161: 'snmp', 514: 'syslog', 443: 'https' }), {
              ntp: { master: true, stratum: 2 },
              syslogCollector: true
            }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.94.1.1', 24, { ospf: '0' }), eth1: iface('10.94.12.1', 30, { ospf: '0' }) }),
              hostname: 'EDGE-R1',
              ospf: {
                processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
                networks: [{ address: ip('10.94.1.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.94.12.0'), wildcard: ip('0.0.0.3'), area: '0' }]
              },
              snmp: { communities: { public: { mode: 'ro', acl: null } } },
              ntp: { servers: [ip('10.94.2.99')] },
              syslog: { hosts: [ip('10.94.2.99')], severity: 3, enabled: true, local: [], forwarded: 0 }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.94.2.1', 24, { ospf: '0' }), eth1: iface('10.94.12.2', 30, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'],
                networks: [{ address: ip('10.94.2.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.94.12.0'), wildcard: ip('0.0.0.3'), area: '0' }]
              }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('rogue_lan', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth1'),
            L('nms', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'snmp_poll', from: 'nms', ip: '10.94.1.1', community: 'netops-ro' },
          { type: 'snmp_poll', from: 'nms', ip: '10.94.1.1', community: 'public', expect: false },
          { type: 'snmp_poll', from: 'rogue_lan', ip: '10.94.1.1', community: 'netops-ro', expect: false },
          { type: 'ntp_sync', dev: 'r1' },
          { type: 'syslog_received', collector: 'nms', source: 'r1' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'no snmp-server community public'],
          ['r1', 'access-list 10 permit host 10.94.2.10'],
          ['r1', 'snmp-server community netops-ro RO 10'],
          ['r1', 'no ntp server 10.94.2.99'],
          ['r1', 'ntp server 10.94.2.10'],
          ['r1', 'no logging host 10.94.2.99'],
          ['r1', 'logging host 10.94.2.10'],
          ['r1', 'logging trap informational'],
          ['r1', 'end'],
          ['r1', 'write memory'],
          ['nms', 'snmpget -v 2c -c netops-ro 10.94.1.1 sysName.0']
        ]
      },
      {
        id: 'ccnp-ent-ad-conflict-redistribution',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing","eigrp-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["admin-distance","ospf-routing","eigrp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Resolve Administrative Distance conflict between OSPF and EIGRP',
        story: 'Edge router r1 has a direct high-speed OSPF Area 0 circuit to campus core r2 (`10.95.12.0/30`), plus a low-bandwidth backup EIGRP AS 100 path via r3 (`10.95.13.0/30`). Because internal EIGRP carries an administrative distance of 90 vs OSPF 110, r1 sends all traffic for `10.95.0.0/24` through legacy router r3.',
        objective: 'On r1 under `router eigrp 100`, adjust EIGRP administrative distance (`distance eigrp 120 170`) so OSPF (`AD 110`) wins for `10.95.0.0/24` via `10.95.12.2` (`r2`) while retaining EIGRP as backup, bypassing `r3`.',
        ticket: {
          id: 'CCNP-ENT-065',
          from: 'Core Routing · Path Optimization',
          priority: 'P2',
          symptom: 'show ip route on r1 shows D 10.95.0.0/24 [90/...] via 10.95.13.2 instead of O via 10.95.12.2.'
        },
        diagnose: {
          q: 'Why does r1 prefer the slow EIGRP path through r3 even though the direct OSPF link to r2 has far better bandwidth?',
          options: [
            'Cisco IOS selects the routing source with the lowest Administrative Distance first—internal EIGRP (90) always beats OSPF (110) regardless of protocol metric',
            'OSPF Area 0 routes always carry a higher administrative distance than static routes (255)',
            'EIGRP automatically drops OSPF hello packets across Ethernet links'
          ],
          answer: 0,
          because: 'Metrics are only compared within the same routing protocol; across different protocols, lowest Administrative Distance wins (EIGRP internal 90 < OSPF 110).'
        },
        console: 'r1',
        hints: [
          'Inspect `show ip route` and `show ip protocols` on r1.',
          'Under `router eigrp 100` on r1, run `distance eigrp 120 170` so OSPF (110) beats internal EIGRP (120).',
          'Verify `show ip route` now installs `O 10.95.0.0/24` via `10.95.12.2` and `h1` reaches `srv` avoiding `r3`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.95.1.10', 24, '10.95.1.1'),
            srv: SRV('srv', '10.95.0.10', 24, '10.95.0.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', {
                eth0: iface('10.95.1.1', 24, { ospf: '0' }),
                eth1: iface('10.95.12.1', 30, { ospf: '0' }),
                eth2: iface('10.95.13.1', 30)
              }),
              ospf: {
                processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.95.1.0'), wildcard: ip('0.0.0.255'), area: '0' },
                  { address: ip('10.95.12.0'), wildcard: ip('0.0.0.3'), area: '0' }
                ]
              },
              eigrp: { asn: 100, networks: [{ address: ip('10.95.13.0'), wildcard: ip('0.0.0.3') }] }
            },
            r2: {
              ...R('r2', 'router', {
                eth0: iface('10.95.0.1', 24, { ospf: '0' }),
                eth1: iface('10.95.12.2', 30, { ospf: '0' }),
                eth2: iface('10.95.23.1', 30)
              }),
              ospf: {
                processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.95.0.0'), wildcard: ip('0.0.0.255'), area: '0' },
                  { address: ip('10.95.12.0'), wildcard: ip('0.0.0.3'), area: '0' }
                ]
              },
              eigrp: {
                asn: 100, passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.95.0.0'), wildcard: ip('0.0.0.255') },
                  { address: ip('10.95.23.0'), wildcard: ip('0.0.0.3') }
                ]
              }
            },
            r3: {
              ...R('r3', 'router', {
                eth0: iface('10.95.13.2', 30),
                eth1: iface('10.95.23.2', 30)
              }),
              eigrp: {
                asn: 100,
                networks: [
                  { address: ip('10.95.13.0'), wildcard: ip('0.0.0.3') },
                  { address: ip('10.95.23.0'), wildcard: ip('0.0.0.3') }
                ]
              }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth1'),
            L('r1', 'eth2', 'r3', 'eth0'),
            L('r2', 'eth2', 'r3', 'eth1'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r3' },
          { type: 'route_selected', dev: 'r1', cidr: '10.95.0.0/24', proto: 'ospf', via: '10.95.12.2' },
          { type: 'reachable_via', a: 'h1', b: 'srv', via: 'r2', avoid: 'r3' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'router eigrp 100'],
          ['r1', 'distance eigrp 120 170'],
          ['r1', 'end'],
          ['r1', 'show ip route'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-ipsec-gre-psk-recovery',
        examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["gre-ipsec-tunnels"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["ipsec-vpn","gre-tunnels"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Restore IPsec-protected site-to-site tunnel after PSK drift',
        story: 'During a WAN key rotation, branch gateway r1 received an outdated IKE pre-shared key (`WRONG-PSK` instead of `CCNP-IKEV2-PSK`) and lost its static route pointing remote subnet `10.96.2.0/24` across `Tunnel0`. HQ router r2 is already configured properly.',
        objective: 'On r1, align the ISAKMP pre-shared key (`crypto isakmp key CCNP-IKEV2-PSK address 198.51.100.1`), route `10.96.2.0/24` through `Tunnel0`, and verify tunnel establishment plus `h1` -> `srv` reachability.',
        ticket: {
          id: 'CCNP-ENT-066',
          from: 'WAN Security · Site-to-Site Overlay',
          priority: 'P1',
          symptom: 'Encrypted Tunnel0 between r1 and r2 fails IKE authentication and branch LAN traffic drops.'
        },
        diagnose: {
          q: 'Why does `show crypto isakmp sa` fail to establish even though `r1` can ping `198.51.100.1` across the ISP underlay?',
          options: [
            'Mismatched pre-shared keys reject Phase 1 IKE authentication, and without a route toward `Tunnel0` private branch packets never enter encryption',
            'IPsec tunnels refuse to establish unless BGP AS 65000 runs across the public ISP',
            'Tunnel interfaces require identical MAC addresses on both endpoints'
          ],
          answer: 0,
          because: 'Both VPN gateways must share matching authentication credentials (`crypto isakmp key`) and valid routing/crypto selectors steering protected LAN prefixes into `Tunnel0`.'
        },
        console: 'r1',
        hints: [
          'Inspect `show crypto isakmp sa` and `show running-config` on r1 and r2.',
          'On r1: `crypto isakmp key CCNP-IKEV2-PSK address 198.51.100.1`.',
          'Add `ip route 10.96.2.0 255.255.255.0 Tunnel0` on r1 and test `h1` -> `srv`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.96.1.10', 24, '10.96.1.1'),
            srv: SRV('srv', '10.96.2.10', 24, '10.96.2.1', { 443: 'https' }),
            inet: R('inet', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
            r1: {
              ...R('r1', 'router', {
                eth0: iface('10.96.1.1', 24),
                eth1: iface('203.0.113.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), key: 'WRONG-PSK' }
              }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
              isakmpKeys: { '198.51.100.1': 'WRONG-PSK' }
            },
            r2: {
              ...R('r2', 'router', {
                eth0: iface('10.96.2.1', 24),
                eth1: iface('198.51.100.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), key: 'CCNP-IKEV2-PSK', remote: { net: ip('10.96.1.0'), prefix: 24 } }
              }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]),
              isakmpKeys: { '203.0.113.1': 'CCNP-IKEV2-PSK' }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'inet', 'eth0'), L('r2', 'eth1', 'inet', 'eth1'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' },
          { type: 'vpn_up', dev: 'r2', iface: 'Tunnel0' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'crypto isakmp key CCNP-IKEV2-PSK address 198.51.100.1'],
          ['r1', 'ip route 10.96.2.0 255.255.255.0 Tunnel0'],
          ['r1', 'end'],
          ['r1', 'show crypto isakmp sa'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-loose-urpf-asymmetric',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["urpf"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["urpf"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Fix asymmetric routing outage caused by Strict uRPF',
        story: 'Dual-homed partner traffic (`10.97.0.0/24`) arrives at core router r1 on backup link `eth1` (`198.51.100.1`), while r1 returns traffic over preferred link `eth0` (`203.0.113.2`). Strict uRPF (`reachable-via rx`) on `r1/eth1` drops legitimate partner packets as spoofed.',
        objective: 'Switch `r1/eth1` from Strict uRPF to Loose uRPF (`ip verify unicast source reachable-via any`) so asymmetric partner traffic reaches `app_srv` while unroutable bogon spoofs (`192.0.2.99`) remain blocked.',
        ticket: {
          id: 'CCNP-ENT-067',
          from: 'SecOps · Multi-Homed Edge',
          priority: 'P1',
          symptom: 'Partner host traffic entering r1/eth1 fails during asymmetric WAN steering while return path uses eth0.'
        },
        diagnose: {
          q: 'Why does Strict uRPF (`rx`) drop valid partner packets on `r1/eth1` when asymmetric routing is active, and why does Loose uRPF (`any`) fix it safely?',
          options: [
            'Strict uRPF requires the best return FIB route for the source IP to point back out the exact ingress interface (`eth1`), whereas Loose uRPF only requires the source prefix to exist somewhere in the FIB (still dropping unroutable bogons)',
            'Loose uRPF disables the routing table lookup on `r1` completely',
            'Strict uRPF only inspects outbound traffic leaving toward the LAN'
          ],
          answer: 0,
          because: 'Strict mode checks exact ingress-interface symmetry (`rx`), causing false drops on multi-homed asymmetric topologies; Loose mode (`any`) checks general FIB existence, retaining bogon anti-spoofing.'
        },
        console: 'r1',
        hints: [
          'Inspect `show running-config` and `show ip route` on r1.',
          'Under `interface eth1` on r1, replace Strict uRPF with `ip verify unicast source reachable-via any`.',
          'Confirm `partner` reaches `app_srv` while spoofed source `192.0.2.99` is dropped.'
        ],
        build: () => ({
          devices: {
            partner: H('partner', '10.97.0.10', 24, '10.97.0.1'),
            app_srv: SRV('app_srv', '10.97.1.10', 24, '10.97.1.1', { 443: 'https' }),
            partner_gw: R('partner_gw', 'router', {
              eth0: iface('10.97.0.1', 24),
              eth1: iface('198.51.100.2', 30),
              eth2: iface('203.0.113.2', 30)
            }, [{ dest: ip('10.97.1.0'), mask: 24, via: ip('198.51.100.1') }]),
            r1: R('r1', 'router', {
              eth0: iface('203.0.113.1', 30),
              eth1: iface('198.51.100.1', 30, { urpf: 'rx' }),
              eth2: iface('10.97.1.1', 24)
            }, [{ dest: ip('10.97.0.0'), mask: 24, via: ip('203.0.113.2') }]),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('partner', 'eth0', 'sw1', 'p1'), L('partner_gw', 'eth0', 'sw1', 'p2'),
            L('partner_gw', 'eth1', 'r1', 'eth1'),
            L('partner_gw', 'eth2', 'r1', 'eth0'),
            L('app_srv', 'eth0', 'sw2', 'p1'), L('r1', 'eth2', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'urpf_enabled', dev: 'r1', iface: 'eth1', mode: 'any' },
          { type: 'reachable', a: 'partner', b: 'app_srv', proto: 'tcp', dport: 443 },
          { type: 'spoof_blocked', src: 'partner_gw', spoofSrc: '192.0.2.99', dst: '10.97.1.10', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'interface eth1'],
          ['r1', 'ip verify unicast source reachable-via any'],
          ['r1', 'end'],
          ['partner', 'ping app_srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-dhcp-snooping-dai',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["layer2-security"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: null,
        exams: ['350-401 ENCOR'],
        title: 'Deploy DHCP Snooping & Dynamic ARP Inspection on access VLAN 10',
        story: 'Campus security audit flagged VLAN 10 on access switch sw1 for lacking Layer 2 anti-spoofing defenses. Uplink `p3` connects to trusted DHCP gateway r1, while untrusted access ports `p1` and `p2` serve workstations `ws1` and `ws2`.',
        objective: 'On sw1, enable `ip dhcp snooping`, `ip dhcp snooping vlan 10`, and `ip arp inspection vlan 10`, trust uplink `p3` for both features, then renew DHCP leases (`dhclient eth0`) on `ws1` and `ws2` to populate the snooping binding database.',
        ticket: {
          id: 'CCNP-ENT-068',
          from: 'Campus Switching · L2 Defense',
          priority: 'P2',
          symptom: 'Access VLAN 10 is unprotected against rogue DHCP servers and ARP cache poisoning.'
        },
        diagnose: {
          q: 'Why must uplink port `p3` be explicitly configured as trusted for both DHCP Snooping and DAI before renewing client leases?',
          options: [
            'By default every port is untrusted: DHCP Snooping drops DHCP server replies from untrusted ports, and DAI drops ARP replies lacking a matching binding entry',
            'Trusted ports strip IEEE 802.1Q VLAN tags from DHCPDISCOVER broadcasts',
            'DAI automatically disables Spanning Tree on access ports unless trusted'
          ],
          answer: 0,
          because: 'Only the legitimate DHCP server/gateway uplink should be trusted (`ip dhcp snooping trust` / `ip arp inspection trust`) so untrusted client ports must match recorded bindings.'
        },
        console: 'sw1',
        hints: [
          'Enable `ip dhcp snooping`, `ip dhcp snooping vlan 10`, and `ip arp inspection vlan 10` globally on sw1.',
          'Under `interface p3`, apply `ip dhcp snooping trust` and `ip arp inspection trust`.',
          'Run `dhclient eth0` on both `ws1` and `ws2`, then verify `show running-config` on sw1 and ping `r1`.'
        ],
        build: () => ({
          devices: {
            ws1: H('ws1', null, 24, null),
            ws2: H('ws2', null, 24, null),
            r1: Object.assign(R('r1', 'router', { eth0: iface('10.98.10.1', 24) }), {
              services: { 67: 'dhcp' },
              dhcp: { network: { net: ip('10.98.10.0'), prefix: 24 }, gateway: ip('10.98.10.1'), dns: ip('10.98.10.1') }
            }),
            sw1: SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', v: 10 }, { n: 'p3', v: 10 }], { vlans: [1, 10] })
          },
          links: [
            L('ws1', 'eth0', 'sw1', 'p1'),
            L('ws2', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth0', 'sw1', 'p3')
          ]
        }),
        success: [
          { type: 'dhcp_snooping', dev: 'sw1', vlan: 10 },
          { type: 'dai', dev: 'sw1' },
          { type: 'dhcp_binding', dev: 'sw1', host: 'ws1' },
          { type: 'dhcp_binding', dev: 'sw1', host: 'ws2' },
          { type: 'reachable', a: 'ws1', b: 'r1' },
          { type: 'reachable', a: 'ws2', b: 'r1' }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'ip dhcp snooping'],
          ['sw1', 'ip dhcp snooping vlan 10'],
          ['sw1', 'ip arp inspection vlan 10'],
          ['sw1', 'interface p3'],
          ['sw1', 'ip dhcp snooping trust'],
          ['sw1', 'ip arp inspection trust'],
          ['sw1', 'end'],
          ['ws1', 'dhclient eth0'],
          ['ws2', 'dhclient eth0'],
          ['sw1', 'show running-config'],
          ['ws1', 'ping r1']
        ]
      },
      {
        id: 'ccnp-ent-ospf-dr-broadcast-tuning',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Control OSPF DR/BDR election on a shared broadcast segment',
        story: 'Three routers (`r1`, `r2`, `r3`) share an Ethernet VLAN transit segment (`10.99.10.0/24`). Because branch router `r3` holds the highest Router ID (`3.3.3.3`) with default priority 1, `r3` became the Designated Router (DR) instead of campus core router `r1`.',
        objective: 'Force deterministic DR placement on `10.99.10.0/24`: configure `ip ospf priority 255` on `r1/eth0` and `ip ospf priority 0` on `r3/eth0` (ineligible for DR/BDR), verifying `r1` becomes DR across all peers and `h1` reaches `srv`.',
        ticket: {
          id: 'CCNP-ENT-069',
          from: 'Core Routing · OSPF Topology',
          priority: 'P2',
          symptom: 'show ip ospf neighbor reports branch router r3 (3.3.3.3) acting as DR on core Ethernet segment.'
        },
        diagnose: {
          q: 'How does OSPFv2 determine the Designated Router (DR) on a multi-access broadcast interface?',
          options: [
            'Highest configured `ip ospf priority` (1–255) wins; priority `0` excludes a router from DR/BDR election; ties break by highest OSPF Router ID',
            'Lowest MAC address on the Ethernet segment automatically preempts the DR every 10 seconds',
            'Passive interfaces always win DR election ahead of transit ports'
          ],
          answer: 0,
          because: 'Priority outranks Router ID during DR/BDR election, and setting priority `0` guarantees an edge router remains DROther.'
        },
        console: 'r1',
        hints: [
          'Check `show ip ospf interface eth0` and `show ip ospf neighbor` on r1.',
          'On `r1/eth0`, set `ip ospf priority 255`.',
          'On `r3/eth0`, set `ip ospf priority 0` so `r3` yields DR/BDR status cleanly.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.99.1.10', 24, '10.99.1.1'),
            srv: SRV('srv', '10.99.2.10', 24, '10.99.2.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.99.10.10', 24, { ospf: '0' }), eth1: iface('10.99.1.1', 24, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth1'],
                networks: [{ address: ip('10.99.10.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.99.1.0'), wildcard: ip('0.0.0.255'), area: '0' }]
              }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.99.10.20', 24, { ospf: '0' }), eth1: iface('10.99.2.1', 24, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth1'],
                networks: [{ address: ip('10.99.10.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.99.2.0'), wildcard: ip('0.0.0.255'), area: '0' }]
              }
            },
            r3: {
              ...R('r3', 'router', { eth0: iface('10.99.10.30', 24, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('3.3.3.3'), passiveInterfaces: [],
                networks: [{ address: ip('10.99.10.0'), wildcard: ip('0.0.0.255'), area: '0' }]
              }
            },
            sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw2: SW2('sw2'),
            sw3: SW2('sw3')
          },
          links: [
            L('r1', 'eth0', 'sw1', 'p1'),
            L('r2', 'eth0', 'sw1', 'p2'),
            L('r3', 'eth0', 'sw1', 'p3'),
            L('h1', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2'),
            L('srv', 'eth0', 'sw3', 'p1'), L('r2', 'eth1', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'ospf_dr', dev: 'r1', iface: 'eth0', dr: 'r1' },
          { type: 'ospf_dr', dev: 'r2', iface: 'eth0', dr: 'r1' },
          { type: 'ospf_dr', dev: 'r3', iface: 'eth0', dr: 'r1' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'interface eth0'], ['r1', 'ip ospf priority 255'], ['r1', 'end'],
          ['r3', 'enable'], ['r3', 'configure terminal'],
          ['r3', 'interface eth0'], ['r3', 'ip ospf priority 0'], ['r3', 'end'],
          ['r1', 'show ip ospf interface eth0'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },
      {
        id: 'ccnp-ent-enarsi-route-map-redistribution-policy',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["route-policy","route-redistribution","route-map-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Filter and tag redistributed routes with a route map',
        story: 'The branch router r3 redistributes static routes into EIGRP AS 100. A retired partner aggregate (172.16.0.0/16) is tagged 65010 and must never enter the enterprise routing domain. The approved services aggregate (198.51.100.0/24) must be advertised, tagged for downstream policy, and remain reachable alongside the branch LAN.',
        objective: 'Build route-map EDGE-POLICY with a deny sequence matching tag 65010, followed by a permit sequence that sets tag 65020. Apply it to static-route redistribution under EIGRP 100. Verify the retired aggregate is filtered, the approved aggregate is learned as an external EIGRP route, and branch service connectivity remains intact.',
        ticket: {
          id: 'CCNP-ENT-071',
          from: 'Enterprise Routing Policy',
          priority: 'P1',
          symptom: 'A retired partner aggregate is leaking into EIGRP while the approved services aggregate is missing its required route tag.'
        },
        diagnose: {
          q: 'How should a route map both prevent a tagged route from being redistributed and tag the permitted routes?',
          options: [
            'Use an earlier deny sequence matching tag 65010, then a later permit sequence with set tag 65020',
            'Use one permit sequence with set tag 65020; set commands implicitly filter tagged routes',
            'Apply the route map inbound on every EIGRP interface instead of under redistribution'
          ],
          answer: 0,
          because: 'Route maps are evaluated in sequence order. A matching deny prevents redistribution; a later permit sequence can set attributes on routes that pass the policy.'
        },
        console: 'r3',
        hints: [
          'Inspect show ip route and show ip protocols on r1 before changing the redistribution policy.',
          'Create route-map EDGE-POLICY deny 10 with match tag 65010, then route-map EDGE-POLICY permit 20 with set tag 65020.',
          'Under router eigrp 100, apply redistribute static route-map EDGE-POLICY, then verify the external routes on r1.'
        ],
        build: () => {
          const r1 = R('r1', 'router', { eth0: iface('10.1.0.1', 24), eth1: iface('10.0.12.1', 30) });
          r1.eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          const r2 = R('r2', 'router', { eth0: iface('10.0.12.2', 30), eth1: iface('10.0.23.1', 30) });
          r2.eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          const r3 = R('r3', 'router', {
            eth0: iface('10.0.23.2', 30),
            eth1: iface('10.4.0.1', 24)
          }, [
            { dest: ip('172.16.0.0'), mask: 16, via: ip('10.0.23.1'), tag: 65010 },
            { dest: ip('198.51.100.0'), mask: 24, via: ip('10.0.23.1') }
          ]);
          r3.eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              srv: SRV('srv', '10.4.0.10', 24, '10.4.0.1', { 443: 'https' }),
              r1, r2, r3
            },
            links: [
              L('h1', 'eth0', 'r1', 'eth0'),
              L('r1', 'eth1', 'r2', 'eth0'),
              L('r2', 'eth1', 'r3', 'eth0'),
              L('srv', 'eth0', 'r3', 'eth1')
            ]
          };
        },
        success: [
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'eigrp_neighbor', dev: 'r2', peer: 'r3' },
          { type: 'route_selected', dev: 'r1', cidr: '198.51.100.0/24', proto: 'eigrp', code: 'D EX' },
          { type: 'route_selected', dev: 'r1', cidr: '172.16.0.0/16', proto: 'eigrp', absent: true },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r3', 'enable'], ['r3', 'configure terminal'],
          ['r3', 'route-map EDGE-POLICY deny 10'],
          ['r3', 'match tag 65010'], ['r3', 'exit'],
          ['r3', 'route-map EDGE-POLICY permit 20'],
          ['r3', 'set tag 65020'], ['r3', 'exit'],
          ['r3', 'router eigrp 100'],
          ['r3', 'redistribute static route-map EDGE-POLICY'],
          ['r3', 'end'],
          ['r1', 'show ip route eigrp'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-enarsi-route-tag-loop-prevention',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["route-tag-loop-prevention"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Prevent route feedback with redistribution tags',
        story: 'A dual-protocol boundary is feeding OSPF external routes back into EIGRP. The retired partner aggregate 172.16.0.0/16 was tagged at its source, but the boundary redistribution policy does not reject that tag. A legitimate OSPF loopback prefix must still cross into EIGRP and receive a new domain tag.',
        objective: 'On r3, tag static routes redistributed into OSPF with 65010. On r2, deny OSPF routes carrying tag 65010 before permitting and retagging other OSPF routes with 65020 during EIGRP redistribution. Verify the retired aggregate is not fed back, the legitimate loopback is learned as D EX, and the branch service remains reachable.',
        ticket: {
          id: 'CCNP-ENT-072',
          from: 'Enterprise Routing · Redistribution Boundary',
          priority: 'P1',
          symptom: 'A previously redistributed static aggregate is being reintroduced into EIGRP, creating a route-feedback risk between routing domains.'
        },
        diagnose: {
          q: 'How do route tags prevent a route from looping through a second redistribution point?',
          options: [
            'Tag routes as they enter the first protocol, then deny that tag at the reverse redistribution boundary while permitting and retagging legitimate routes',
            'Increase administrative distance so the route is never advertised by either protocol',
            'Disable all redistribution on the boundary router'
          ],
          answer: 0,
          because: 'Route tags carry provenance across protocol boundaries. A route-map deny sequence can reject routes previously injected from the other domain while a later permit sequence handles eligible routes.'
        },
        console: 'r2',
        hints: [
          'Inspect show ip route and show ip protocols on r1, r2 and r3 to identify the route that is being fed back.',
          'On r3, use route-map TAG-STATIC permit 10 with set tag 65010, then apply it to redistribute static subnets under OSPF 1.',
          'On r2, deny tag 65010 in BLOCK-RETURN, then permit sequence 20 with set tag 65020; apply it to OSPF-to-EIGRP redistribution with the required EIGRP seed metric.'
        ],
        build: () => {
          const r1 = R('r1', 'router', {
            eth0: iface('10.0.12.1', 24),
            eth1: iface('10.0.13.1', 24),
            eth2: iface('10.1.0.1', 24)
          });
          r1.eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          const r2 = R('r2', 'router', {
            eth0: iface('10.0.12.2', 24),
            eth1: iface('10.0.23.2', 24, { ospf: '0' }),
            eth2: iface('10.2.0.1', 24)
          });
          r2.eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          r2.ospf = {
            processId: 1,
            routerId: ip('2.2.2.2'),
            passiveInterfaces: [],
            networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.255'), area: '0' }]
          };
          const r3 = R('r3', 'router', {
            eth0: iface('10.0.13.3', 24),
            eth1: iface('10.0.23.3', 24, { ospf: '0' }),
            eth2: iface('10.3.0.1', 24),
            Loopback1: iface('172.17.1.1', 32, { kind: 'loopback', ospf: '0' })
          }, [{ dest: ip('172.16.0.0'), mask: 16, via: ip('10.0.23.2') }]);
          r3.eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          r3.ospf = {
            processId: 1,
            routerId: ip('3.3.3.3'),
            passiveInterfaces: [],
            networks: [{ address: ip('10.0.23.0'), wildcard: ip('0.0.0.255'), area: '0' },
              { address: ip('172.17.1.1'), wildcard: ip('0.0.0.0'), area: '0' }]
          };
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              srv: SRV('srv', '10.3.0.10', 24, '10.3.0.1', { 443: 'https' }),
              r1, r2, r3
            },
            links: [
              L('r1', 'eth0', 'r2', 'eth0'),
              L('r1', 'eth1', 'r3', 'eth0'),
              L('r2', 'eth1', 'r3', 'eth1'),
              L('h1', 'eth0', 'r1', 'eth2'),
              L('srv', 'eth0', 'r3', 'eth2')
            ]
          };
        },
        success: [
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'eigrp_neighbor', dev: 'r2', peer: 'r3' },
          { type: 'ospf_neighbor', dev: 'r2', peer: 'r3' },
          { type: 'route_selected', dev: 'r1', cidr: '172.16.0.0/16', proto: 'eigrp', absent: true },
          { type: 'route_selected', dev: 'r1', cidr: '172.17.1.1/32', proto: 'eigrp', code: 'D EX' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r3', 'enable'], ['r3', 'configure terminal'],
          ['r3', 'route-map TAG-STATIC permit 10'], ['r3', 'set tag 65010'], ['r3', 'exit'],
          ['r3', 'router ospf 1'], ['r3', 'redistribute static subnets route-map TAG-STATIC'], ['r3', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'],
          ['r2', 'route-map BLOCK-RETURN deny 10'], ['r2', 'match tag 65010'], ['r2', 'exit'],
          ['r2', 'route-map BLOCK-RETURN permit 20'], ['r2', 'set tag 65020'], ['r2', 'exit'],
          ['r2', 'router eigrp 100'],
          ['r2', 'redistribute ospf 1 metric 100000 10 255 1 1500 route-map BLOCK-RETURN'],
          ['r2', 'end'],
          ['r1', 'show ip route eigrp'], ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-enarsi-rip-route-poisoning',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["rip-route-poisoning"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Withdraw a retired prefix with RIPv2 route poisoning',
        story: 'A branch subnet at 192.168.30.0/24 has been permanently decommissioned, but the routing team needs evidence that its withdrawal propagates cleanly through the RIPv2 domain. The surviving branch service subnet must remain reachable. Confirm the current route, shut the retired LAN interface on r3, inspect the triggered metric-16 poison at r3 and r2, and verify that r1 removes the obsolete route without losing the live service.',
        objective: 'Use RIPv2 route poisoning to withdraw the retired 192.168.30.0/24 prefix. Trigger the connected-route failure on r3, verify metric 16 advertisements from r3 and the intermediate r2 toward r1, confirm the stale RIP route is removed at r1, and preserve HTTPS reachability to the live service.',
        ticket: {
          id: 'CCNP-ENT-073',
          from: 'Enterprise Routing · Branch Decommission',
          priority: 'P2',
          symptom: 'A branch LAN is being retired. Confirm its prefix is poisoned and withdrawn across the RIPv2 domain without disrupting the remaining branch service.'
        },
        diagnose: {
          q: 'When a RIP-connected network is permanently removed, how should the originating router inform its neighbors that the prefix is no longer reachable?',
          options: [
            'Advertise the invalidated prefix with the RIP infinity metric of 16 so downstream routers withdraw it',
            'Keep advertising the last valid metric until the route ages out',
            'Install a static route to the retired subnet on every router'
          ],
          answer: 0,
          because: 'RIP uses metric 16 as infinity. When a route becomes invalid, the router advertises that prefix with metric 16 so neighbors can mark it unreachable and remove the stale route instead of continuing to forward traffic toward the retired network.'
        },
        console: 'r3',
        hints: [
          'Inspect show ip route rip and show ip rip on r1, r2 and r3. The retired 192.168.30.0/24 prefix is currently learned through the chain.',
          'The subnet is permanently decommissioned on r3 eth2. Enter enable and configuration mode, select interface eth2, and issue shutdown.',
          'Inspect show ip rip on r3 and r2 for triggered-poison advertisements with metric 16. Confirm r1 no longer has the RIP route, then test HTTPS from h1 to the surviving srv.'
        ],
        build: () => {
          const r1 = R('r1', 'router', {
            eth0: iface('10.0.12.1', 30),
            eth1: iface('192.168.1.1', 24)
          });
          r1.rip = { version: 2, networks: [
            { address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') },
            { address: ip('192.168.1.0'), wildcard: ip('0.0.0.255') }
          ] };
          const r2 = R('r2', 'router', {
            eth0: iface('10.0.12.2', 30),
            eth1: iface('10.0.23.2', 30)
          });
          r2.rip = { version: 2, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }] };
          const r3 = R('r3', 'router', {
            eth0: iface('10.0.23.3', 30),
            eth1: iface('192.168.3.1', 24),
            eth2: iface('192.168.30.1', 24)
          });
          r3.rip = { version: 2, networks: [
            { address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') },
            { address: ip('192.168.3.0'), wildcard: ip('0.0.0.255') },
            { address: ip('192.168.30.0'), wildcard: ip('0.0.0.255') }
          ] };
          return {
            devices: {
              h1: H('h1', '192.168.1.10', 24, '192.168.1.1'),
              srv: SRV('srv', '192.168.3.10', 24, '192.168.3.1', { 443: 'https' }),
              legacy: H('legacy', '192.168.30.10', 24, '192.168.30.1'),
              r1, r2, r3
            },
            links: [
              L('h1', 'eth0', 'r1', 'eth1'),
              L('r1', 'eth0', 'r2', 'eth0'),
              L('r2', 'eth1', 'r3', 'eth0'),
              L('srv', 'eth0', 'r3', 'eth1'),
              L('legacy', 'eth0', 'r3', 'eth2')
            ]
          };
        },
        success: [
          { type: 'rip_poison', dev: 'r3', cidr: '192.168.30.0/24', iface: 'eth0' },
          { type: 'rip_poison', dev: 'r2', cidr: '192.168.30.0/24', iface: 'eth0' },
          { type: 'route_selected', dev: 'r1', cidr: '192.168.30.0/24', proto: 'rip', absent: true },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'show ip route rip'],
          ['r3', 'enable'], ['r3', 'show ip rip'],
          ['r3', 'configure terminal'], ['r3', 'interface eth2'], ['r3', 'shutdown'], ['r3', 'end'],
          ['r3', 'show ip rip'],
          ['r2', 'enable'], ['r2', 'show ip rip'],
          ['r1', 'show ip route rip'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-bfd-ospf-bgp-failover',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bfd-timers"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bfd-timers"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Enable sub-second BFD failover for OSPF and eBGP',
        story: 'Edge WAN routers r1 and r2 run OSPFv2 (area 0) and eBGP across a dark-fiber transit link. During a silent optical transport outage, routing timers took over 40 seconds to react. Standardize sub-second BFD liveness detection (100 ms / 100 ms / multiplier 3) across both protocols.',
        objective: 'Configure `bfd interval 100 min_rx 100 multiplier 3` on r1 and r2 transit `eth0`, enable `bfd all-interfaces` under `router ospf 1`, add `fall-over bfd` on both eBGP peers, and confirm BFD `Up` sessions for both OSPF and BGP plus end-to-end reachability.',
        ticket: {
          id: 'CCNP-ENT-078',
          from: 'Enterprise Core · Convergence Engineering',
          priority: 'P1',
          symptom: 'Silent optical carrier drops wait for OSPF 40s dead timer and BGP 180s holddown because BFD is unconfigured.'
        },
        diagnose: {
          q: 'Why does Bidirectional Forwarding Detection (BFD) outperform tuning routing protocol hellos to milliseconds?',
          options: [
            'BFD offloads lightweight sub-second link-liveness probing and notifies all registered protocols (OSPF, BGP, static) simultaneously on failure',
            'BFD encrypts OSPF LSA payloads with AES-GCM',
            'BFD replaces TCP/179 for BGP prefix exchange'
          ],
          answer: 0,
          because: 'BFD provides fast, protocol-independent forwarding-plane failure detection so OSPF and BGP react in milliseconds without flooding the control-plane CPU with aggressive hellos.'
        },
        console: 'r1',
        hints: [
          'Check `show bfd neighbors details` on r1.',
          'On both r1 and r2 `interface eth0`: set `bfd interval 100 min_rx 100 multiplier 3`.',
          'Under `router ospf 1` run `bfd all-interfaces`; under `router bgp 65001` (r1) and `65002` (r2) set `neighbor <peer> fall-over bfd`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.78.1.10', 24, '10.78.1.1'),
            srv: SRV('srv', '10.78.2.10', 24, '10.78.2.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.78.12.1', 30, { ospf: '0' }), eth1: iface('10.78.1.1', 24, { ospf: '0' }) }),
              ospf: { processId: 1, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth1'], networks: [{ address: ip('10.78.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.78.1.0'), wildcard: ip('0.0.0.255'), area: '0' }] },
              bgp: { asn: 65001, neighbors: [{ ip: ip('10.78.12.2'), remoteAs: 65002 }], networks: [{ net: ip('10.78.1.0'), mask: 24 }], prefixLists: {} }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.78.12.2', 30, { ospf: '0' }), eth1: iface('10.78.2.1', 24, { ospf: '0' }) }),
              ospf: { processId: 1, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth1'], networks: [{ address: ip('10.78.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.78.2.0'), wildcard: ip('0.0.0.255'), area: '0' }] },
              bgp: { asn: 65002, neighbors: [{ ip: ip('10.78.12.1'), remoteAs: 65001 }], networks: [{ net: ip('10.78.2.0'), mask: 24 }], prefixLists: {} }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth1', 'sw1', 'p2'),
            L('r1', 'eth0', 'r2', 'eth0'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'bfd_neighbor', dev: 'r1', peer: 'r2', proto: 'OSPF' },
          { type: 'bfd_neighbor', dev: 'r1', peer: 'r2', proto: 'BGP' },
          { type: 'ospf_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'bgp_session', dev: 'r1', peer: 'r2' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'interface eth0'], ['r1', 'bfd interval 100 min_rx 100 multiplier 3'], ['r1', 'exit'],
          ['r1', 'router ospf 1'], ['r1', 'bfd all-interfaces'], ['r1', 'exit'],
          ['r1', 'router bgp 65001'], ['r1', 'neighbor 10.78.12.2 fall-over bfd'], ['r1', 'end'],
          ['r2', 'enable'], ['r2', 'configure terminal'],
          ['r2', 'interface eth0'], ['r2', 'bfd interval 100 min_rx 100 multiplier 3'], ['r2', 'exit'],
          ['r2', 'router ospf 1'], ['r2', 'bfd all-interfaces'], ['r2', 'exit'],
          ['r2', 'router bgp 65002'], ['r2', 'neighbor 10.78.12.1 fall-over bfd'], ['r2', 'end'],
          ['r1', 'show bfd neighbors details'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-eem-syslog-remediation',
        examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["eem-applet"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 6.0 Automation and Artificial Intelligence',
        domain: '6.0 Automation and Artificial Intelligence',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Automate self-healing uplink recovery with an on-box EEM applet',
        story: 'Remote branch router r1 occasionally suffers accidental `shutdown` changes on critical WAN uplink `eth1` during maintenance windows. Deploy an on-box Embedded Event Manager (EEM) applet that watches Syslog for `LINK-5-CHANGED.*eth1.*administratively down`, logs an audit message, and immediately re-enables `eth1`.',
        objective: 'Create EEM applet `RECOVER-ETH1` on r1 triggered by `event syslog pattern "LINK-5-CHANGED.*eth1.*administratively down"` with syslog and CLI `no shutdown` actions, then test it by shutting down `eth1` and confirming automatic recovery plus `h1 -> srv` connectivity.',
        ticket: {
          id: 'CCNP-ENT-079',
          from: 'NetOps Automation · Event-Driven Assurance',
          priority: 'P2',
          symptom: 'Accidental shutdown on r1 eth1 requires manual console intervention because no EEM event policy is registered.'
        },
        diagnose: {
          q: 'How does an on-box Embedded Event Manager (EEM) applet respond faster than external polling tools during an unplanned interface shutdown?',
          options: [
            'EEM subscribes locally to IOS syslog/track event detectors and executes scripted CLI remediation actions on-box immediately',
            'EEM requires an external Ansible playbook over SSH to run every second',
            'EEM converts Ethernet links into BGP route reflectors'
          ],
          answer: 0,
          because: 'EEM runs inside IOS XE and reacts deterministically to syslog patterns, IP SLA track changes, or CLI events without waiting for external NMS polling cycles.'
        },
        console: 'r1',
        hints: [
          'Enter `event manager applet RECOVER-ETH1` in global configuration mode on r1.',
          'Set `event syslog pattern "LINK-5-CHANGED.*eth1.*administratively down"`, then add actions `action 1.0 syslog msg "Auto-recovering eth1"`, `action 1.5 cli command "configure terminal"`, `action 2.0 cli command "interface eth1"`, `action 3.0 cli command "no shutdown"`.',
          'Trigger and verify the applet by running `interface eth1` -> `shutdown`, then inspect `show event manager policy registered` and `ping srv` from `h1`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.79.1.10', 24, '10.79.1.1'),
            srv: SRV('srv', '10.79.2.10', 24, '10.79.2.1', { 443: 'https' }),
            r1: R('r1', 'router', { eth0: iface('10.79.1.1', 24), eth1: iface('10.79.12.1', 30) }, [{ dest: ip('10.79.2.0'), mask: 24, via: ip('10.79.12.2') }]),
            r2: R('r2', 'router', { eth0: iface('10.79.2.1', 24), eth1: iface('10.79.12.2', 30) }, [{ dest: ip('10.79.1.0'), mask: 24, via: ip('10.79.12.1') }]),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth1'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'eem_applet', dev: 'r1', name: 'RECOVER-ETH1', eventType: 'syslog', pattern: 'LINK-5-CHANGED', actionCmd: 'no shutdown', minRuns: 1 },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'event manager applet RECOVER-ETH1'],
          ['r1', 'event syslog pattern "LINK-5-CHANGED.*eth1.*administratively down"'],
          ['r1', 'action 1.0 syslog msg "Auto-recovering eth1"'],
          ['r1', 'action 1.5 cli command "configure terminal"'],
          ['r1', 'action 2.0 cli command "interface eth1"'],
          ['r1', 'action 3.0 cli command "no shutdown"'],
          ['r1', 'exit'],
          ['r1', 'interface eth1'], ['r1', 'shutdown'], ['r1', 'end'],
          ['r1', 'show event manager policy registered'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-restconf-yang-automation',
        examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["restconf-yang"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 6.0 Automation and Artificial Intelligence',
        domain: '6.0 Automation and Artificial Intelligence',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Provision IOS XE interface state via RESTCONF and YANG JSON APIs',
        story: 'Automation controller `ctrl` (`10.88.1.10`) needs to query and remediate unconfigured WAN interface `eth1` on IOS XE router `r1` using RESTCONF over HTTPS (`ietf-interfaces`). Currently `r1` lacks RESTCONF/YANG services enabled, and `eth1` is shutdown without its `10.88.12.1/30` transit IP.',
        objective: 'On `r1`, create privilege-15 user `netops` (`secret Net0psPass!`), enable `ip http secure-server`, `ip http authentication local`, `restconf`, and `netconf-yang`. Then from `ctrl` inspect `ietf-interfaces:interfaces` via `curl` and send an HTTPS `PATCH` bringing `eth1` up with `10.88.12.1/30` so OSPF converges and `ctrl` reaches `srv`.',
        ticket: {
          id: 'CCNP-ENT-080',
          from: 'NetOps Platform · API Automation',
          priority: 'P1',
          symptom: 'curl -k https://10.88.1.1/restconf/data/ietf-interfaces:interfaces fails with Connection refused; eth1 stays shutdown.'
        },
        diagnose: {
          q: 'Which IOS XE prerequisites and HTTP verb allow a controller to merge updated IPv4 settings onto an existing `ietf-interfaces` YANG resource without replacing other interfaces?',
          options: [
            'Enable `ip http secure-server`, local/AAA auth with privilege 15, `restconf`, and send HTTPS `PATCH` with JSON (`application/yang-data+json`)',
            'Enable Telnet port 23 and send SNMPv1 SET packets',
            'Use HTTP GET to modify interface operational state'
          ],
          answer: 0,
          because: 'RESTCONF uses HTTPS with privilege-15 authorization and YANG JSON payloads; PATCH updates targeted interface fields idempotently without wiping sibling interfaces.'
        },
        console: 'r1',
        hints: [
          'On r1: `username netops privilege 15 secret Net0psPass!`, `ip http secure-server`, `ip http authentication local`, `restconf`, `netconf-yang`.',
          'Test read access from ctrl: `curl -k -u netops:Net0psPass! https://10.88.1.1/restconf/data/ietf-interfaces:interfaces`.',
          'Update eth1 from ctrl with `curl -k -u netops:Net0psPass! -X PATCH -H "Content-Type: application/yang-data+json" -d \'{"ietf-interfaces:interface":{"enabled":true,"description":"WAN-UPLINK","ietf-ip:ipv4":{"address":[{"ip":"10.88.12.1","netmask":"255.255.255.252"}]}}}\' https://10.88.1.1/restconf/data/ietf-interfaces:interfaces/interface=eth1`.'
        ],
        build: () => ({
          devices: {
            ctrl: H('ctrl', '10.88.1.10', 24, '10.88.1.1'),
            srv: SRV('srv', '10.88.2.10', 24, '10.88.2.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.88.1.1', 24, { ospf: '0' }), eth1: { up: false, ospf: '0' } }),
              hostname: 'R1',
              ospf: { processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.88.1.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.88.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.88.2.1', 24, { ospf: '0' }), eth1: iface('10.88.12.2', 30, { ospf: '0' }) }),
              hostname: 'R2',
              ospf: { processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'], networks: [{ address: ip('10.88.2.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.88.12.0'), wildcard: ip('0.0.0.3'), area: '0' }] }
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
          ['r1', 'username netops privilege 15 secret Net0psPass!'],
          ['r1', 'ip http secure-server'],
          ['r1', 'ip http authentication local'],
          ['r1', 'restconf'],
          ['r1', 'netconf-yang'],
          ['r1', 'end'],
          ['ctrl', 'curl -k -u netops:Net0psPass! https://10.88.1.1/restconf/data/ietf-interfaces:interfaces'],
          ['ctrl', 'curl -k -u netops:Net0psPass! -X PATCH -H "Content-Type: application/yang-data+json" -d \'{"ietf-interfaces:interface":{"enabled":true,"description":"WAN-UPLINK","ietf-ip:ipv4":{"address":[{"ip":"10.88.12.1","netmask":"255.255.255.252"}]}}}\' https://10.88.1.1/restconf/data/ietf-interfaces:interfaces/interface=eth1'],
          ['r1', 'show platform software yang-management process'],
          ['ctrl', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-rspan-erspan-capture',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["span-rspan-erspan"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Extend packet capture across trunks and L3 WAN with RSPAN and ERSPAN',
        story: 'Assurance engineers need mirrored packet streams in two places: a Layer 2 capture probe `probeL2` connected to distribution switch `sw2` (across an 802.1Q trunk from `sw1`), and a central SOC collector `capL3` (`10.90.2.10`) across the routed core from `r1`.',
        objective: 'Create RSPAN VLAN `99` (`remote-span`) on `sw1` and `sw2`, mirror `sw1/p1` into `remote vlan 99` (`session 1`), forward `source remote vlan 99` to `sw2/p3`, and configure ERSPAN (`session 5 type erspan-source`, `erspan-id 55`, `dst 10.90.2.10`, `origin 10.90.12.1`, `no shutdown`) on `r1` mirroring `eth1`.',
        ticket: {
          id: 'CCNP-ENT-081',
          from: 'Enterprise Assurance · Remote Capture',
          priority: 'P2',
          symptom: 'Distributed probes cannot see remote switchport frames (RSPAN) or routed WAN traffic (ERSPAN).'
        },
        diagnose: {
          q: 'How do RSPAN and ERSPAN differ when the packet analyzer does not sit directly on the source switch?',
          options: [
            'RSPAN transports mirrored frames across Layer 2 trunks using a dedicated `remote-span` VLAN, while ERSPAN encapsulates mirrored frames inside GRE IP packets across routed Layer 3 hops',
            'RSPAN requires BGP VPNv4 while ERSPAN operates exclusively inside one switch VLAN',
            'Both RSPAN and ERSPAN disable IP forwarding on router interfaces'
          ],
          answer: 0,
          because: 'RSPAN relies on an L2 trunked `remote-span` VLAN with MAC learning disabled, whereas ERSPAN uses Type-III GRE tunneling to reach an IP collector anywhere on the routed network.'
        },
        console: 'sw1',
        hints: [
          'On `sw1` and `sw2`: create `vlan 99`, enter `remote-span`, and make sure the inter-switch trunk carries VLAN 99.',
          'On `sw1`: `monitor session 1 source interface p1` and `monitor session 1 destination remote vlan 99`. On `sw2`: `monitor session 1 source remote vlan 99` and `monitor session 1 destination interface p3`.',
          'On `r1`: `monitor session 5 type erspan-source`, `source interface eth1`, `destination`, `erspan-id 55`, `ip address 10.90.2.10`, `origin ip address 10.90.12.1`, `exit`, `no shutdown`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.90.1.10', 24, '10.90.1.1'),
            probeL2: H('probeL2', '10.90.1.99', 24),
            capL3: SRV('capL3', '10.90.2.10', 24, '10.90.2.1', { 443: 'https' }),
            sw1: SW('sw1', [{ n: 'p1', v: 10 }, { n: 'p2', mode: 'trunk', allowedVlans: [10, 99] }], { vlans: [1, 10] }),
            sw2: SW('sw2', [{ n: 'p1', mode: 'trunk', allowedVlans: [10, 99] }, { n: 'p2', v: 10 }, { n: 'p3', v: 10 }], { vlans: [1, 10] }),
            r1: R('r1', 'router', { eth0: iface('10.90.12.1', 30), eth1: iface('10.90.1.1', 24) }, [{ dest: ip('10.90.2.0'), mask: 24, via: ip('10.90.12.2') }]),
            r2: R('r2', 'router', { eth0: iface('10.90.12.2', 30), eth1: iface('10.90.2.1', 24) }, [{ dest: ip('10.90.1.0'), mask: 24, via: ip('10.90.12.1') }]),
            sw3: SW2('sw3')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'),
            L('sw1', 'p2', 'sw2', 'p1'),
            L('r1', 'eth1', 'sw2', 'p2'),
            L('probeL2', 'eth0', 'sw2', 'p3'),
            L('r1', 'eth0', 'r2', 'eth0'),
            L('capL3', 'eth0', 'sw3', 'p1'),
            L('r2', 'eth1', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'span_session', dev: 'sw1', session: 1, sources: ['p1'], remoteVlan: 99 },
          { type: 'span_session', dev: 'sw2', session: 1, sourceRemoteVlan: 99, destination: 'p3' },
          { type: 'span_session', dev: 'r1', session: 5, sources: ['eth1'], erspan: { id: 55, dstIp: '10.90.2.10', originIp: '10.90.12.1' } },
          { type: 'reachable', a: 'h1', b: 'capL3', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'vlan 99'], ['sw1', 'remote-span'], ['sw1', 'exit'],
          ['sw1', 'monitor session 1 source interface p1'],
          ['sw1', 'monitor session 1 destination remote vlan 99'], ['sw1', 'end'],
          ['sw2', 'enable'], ['sw2', 'configure terminal'],
          ['sw2', 'vlan 99'], ['sw2', 'remote-span'], ['sw2', 'exit'],
          ['sw2', 'monitor session 1 source remote vlan 99'],
          ['sw2', 'monitor session 1 destination interface p3'], ['sw2', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'monitor session 5 type erspan-source'],
          ['r1', 'source interface eth1'],
          ['r1', 'destination'], ['r1', 'erspan-id 55'], ['r1', 'ip address 10.90.2.10'], ['r1', 'origin ip address 10.90.12.1'], ['r1', 'exit'],
          ['r1', 'no shutdown'], ['r1', 'end'],
          ['h1', 'ping capL3 -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-ipv6-acl-traffic-filter',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["ipv6-traffic-filter"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["ipv6-traffic-filter"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Filter IPv6 transit exposure with `ipv6 traffic-filter` ACLs',
        story: 'Dual-stack campus edge router `r1` forwards IPv6 traffic between user segment `2001:db8:82:1::/64` and data-center server `srv6` (`2001:db8:82:2::10`). Security audit discovered legacy cleartext Telnet (`23`) is reachable over IPv6 while no `ipv6 traffic-filter` is bound on `r1 eth0`.',
        objective: 'Create named IPv6 ACL `EDGE-V6` on `r1` denying `tcp 2001:db8:82:1::/64 host 2001:db8:82:2::10 eq 23` while permitting remaining IPv6 (`permit ipv6 any any`), bind `ipv6 traffic-filter EDGE-V6 in` on `r1 eth0`, and verify Telnet is blocked while HTTPS (`443`) succeeds.',
        ticket: {
          id: 'CCNP-ENT-082',
          from: 'SecOps · IPv6 Perimeter Audit',
          priority: 'P1',
          symptom: 'IPv6 hosts reach server Telnet (tcp/23) unblocked because only IPv4 ACLs were deployed.'
        },
        diagnose: {
          q: 'Why can IPv6 traffic bypass an interface protected solely by an IPv4 `ip access-group`?',
          options: [
            'IPv4 ACLs evaluate EtherType 0x0800 only; IPv6 (0x86DD) requires a separate `ipv6 access-list` bound with `ipv6 traffic-filter`',
            'IPv6 packets ignore Layer 3 routing tables completely',
            'Extending an IPv4 ACL automatically translates IPv4 masks into /64 prefixes'
          ],
          answer: 0,
          because: 'Dual-stack routers maintain independent IPv4 (`ip access-group`) and IPv6 (`ipv6 traffic-filter`) packet filters; leaving IPv6 unfiltered exposes services on dual-stack hosts.'
        },
        console: 'r1',
        hints: [
          'Check `show ipv6 interface brief` and `show ipv6 access-lists` on r1.',
          'Create `ipv6 access-list EDGE-V6`: `deny tcp 2001:db8:82:1::/64 host 2001:db8:82:2::10 eq 23` then `permit ipv6 any any`.',
          'Apply `ipv6 traffic-filter EDGE-V6 in` under `interface eth0` on r1.'
        ],
        build: () => {
          const h1 = { ...H('h1'), ifaces: { eth0: { up: true, ip6: '2001:db8:82:1::10', mask6: 64 } }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:82:1::1' }] };
          const srv6 = { ...SRV('srv6', null, null, null, { 23: 'telnet', 443: 'https' }), ifaces: { eth0: { up: true, ip6: '2001:db8:82:2::10', mask6: 64 } }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:82:2::1' }] };
          const r1 = { ...R('r1', 'router', { eth0: { up: true, ip6: '2001:db8:82:1::1', mask6: 64 }, eth1: { up: true, ip6: '2001:db8:82:2::1', mask6: 64 } }), ipv6UnicastRouting: true, routes6: [] };
          return {
            devices: { h1, srv6, r1, sw1: SW2('sw1'), sw2: SW2('sw2') },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('srv6', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'ipv6_acl_blocks', src: 'h1', dst: '2001:db8:82:2::10', proto: 'tcp', dport: 23 },
          { type: 'reachable6', a: 'h1', b: 'srv6', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ipv6 access-list EDGE-V6'],
          ['r1', 'deny tcp 2001:db8:82:1::/64 host 2001:db8:82:2::10 eq 23'],
          ['r1', 'permit ipv6 any any'],
          ['r1', 'exit'],
          ['r1', 'interface eth0'],
          ['r1', 'ipv6 traffic-filter EDGE-V6 in'],
          ['r1', 'end'],
          ['r1', 'show ipv6 access-lists'],
          ['h1', 'ping6 2001:db8:82:2::10 -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-ipv6-fhs-guard',
        examAlignment: {"encor":{"domain":"5.0 Security","objectives":["ipv6-first-hop-security"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["ipv6-first-hop-security"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 5.0 Security',
        domain: '5.0 Security',
        enarsiDomain: '3.0 Infrastructure Security',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Block rogue IPv6 RAs and DHCPv6 servers with First-Hop Security',
        story: 'During an IPv6 campus rollout, a misconfigured lab machine on `sw1/p1` began emitting spoofed ICMPv6 Router Advertisements and rogue DHCPv6 replies. Protect host access port `sw1/p1` with RA Guard and DHCPv6 Guard while explicitly trusting the legitimate router (`p2`) and server (`p3`) uplinks.',
        objective: 'On `sw1`, enable `ipv6 nd raguard` and `ipv6 dhcp guard` on host port `p1`, attach trusted role policies (`attach-policy ROUTER-UPLINK` and `attach-policy SERVER-UPLINK`) on `p2` and `p3`, and verify host-port blocking + IPv6 reachability.',
        ticket: {
          id: 'CCNP-ENT-083',
          from: 'Campus SecOps · IPv6 Access Hardening',
          priority: 'P1',
          symptom: 'Access switch sw1 has no IPv6 First-Hop Security policies preventing rogue RA or DHCPv6 server spoofing.'
        },
        diagnose: {
          q: 'Why must IPv6 RA Guard and DHCPv6 Guard trust policies explicitly exempt router/server uplinks when enforced on an access switch?',
          options: [
            'Default RA Guard and DHCPv6 Guard operate in host/client role, dropping Router Advertisements and DHCPv6 server replies unless uplink ports attach router/server policies',
            'RA Guard disables IPv6 routing on upstream routers unless disabled globally',
            'DHCPv6 Guard replaces IPv4 DAI ARP bindings automatically'
          ],
          answer: 0,
          because: 'IPv6 FHS inspects ICMPv6 Type 134 (RA) and UDP/547 DHCPv6 server messages at Layer 2, dropping them on untrusted host ports while permitting them on trusted router/server uplinks.'
        },
        console: 'sw1',
        hints: [
          'Check `show ipv6 nd raguard` and `show ipv6 dhcp guard` on sw1.',
          'On access port `p1`: `ipv6 nd raguard` and `ipv6 dhcp guard`.',
          'On trusted uplinks: `p2` -> `ipv6 nd raguard attach-policy ROUTER-UPLINK` and `p3` -> `ipv6 dhcp guard attach-policy SERVER-UPLINK`.'
        ],
        build: () => {
          const h1 = { ...H('h1'), ifaces: { eth0: { up: true, ip6: '2001:db8:83:1::10', mask6: 64 } }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:83:1::1' }] };
          const dhcp6 = { ...SRV('dhcp6', null, null, null, { 443: 'https' }), ifaces: { eth0: { up: true, ip6: '2001:db8:83:1::50', mask6: 64 } }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:83:1::1' }] };
          const r1 = { ...R('r1', 'router', { eth0: { up: true, ip6: '2001:db8:83:1::1', mask6: 64 }, eth1: { up: true, ip6: '2001:db8:83:2::1', mask6: 64 } }), ipv6UnicastRouting: true, routes6: [] };
          const srv6 = { ...SRV('srv6', null, null, null, { 443: 'https' }), ifaces: { eth0: { up: true, ip6: '2001:db8:83:2::10', mask6: 64 } }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:83:2::1' }] };
          return {
            devices: { h1, dhcp6, r1, srv6, sw1: SW('sw1', [{ n: 'p1', v: 1 }, { n: 'p2', v: 1 }, { n: 'p3', v: 1 }]), sw2: SW2('sw2') },
            links: [L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('dhcp6', 'eth0', 'sw1', 'p3'), L('srv6', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'ipv6_fhs', dev: 'sw1', port: 'p1', kind: 'ra' },
          { type: 'ipv6_fhs', dev: 'sw1', port: 'p1', kind: 'dhcpv6' },
          { type: 'reachable6', a: 'h1', b: 'srv6', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'interface p1'], ['sw1', 'ipv6 nd raguard'], ['sw1', 'ipv6 dhcp guard'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'ipv6 nd raguard attach-policy ROUTER-UPLINK'], ['sw1', 'exit'],
          ['sw1', 'interface p3'], ['sw1', 'ipv6 dhcp guard attach-policy SERVER-UPLINK'], ['sw1', 'end'],
          ['sw1', 'show ipv6 nd raguard'], ['sw1', 'show ipv6 dhcp guard'],
          ['h1', 'ping6 2001:db8:83:2::10 -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-snmpv3-authpriv',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["snmp"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["snmp"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Migrate cleartext SNMPv2c to ACL-restricted SNMPv3 authPriv',
        story: 'Core router `r1` still exposes cleartext SNMPv2c `public` while the enterprise NMS (`10.95.0.50`) requires encrypted SNMPv3 USM (`authPriv` using SHA + AES-128) restricted to the NMS subnet.',
        objective: 'On `r1`, remove `public`, create `access-list 25 permit host 10.95.0.50`, configure `snmp-server group NOC v3 priv access 25` and `snmp-server user monitor NOC v3 auth sha AuthPass1! priv aes 128 PrivPass1!`. Verify authenticated `authPriv` polling succeeds from `nms` while `authNoPriv`, wrong keys, and `user1` fail.',
        ticket: {
          id: 'CCNP-ENT-084',
          from: 'Assurance & Compliance · SNMPv3 Migration',
          priority: 'P2',
          symptom: 'Security compliance flagged cleartext SNMPv2c community strings; SNMPv3 authPriv polling from NMS times out.'
        },
        diagnose: {
          q: 'What security properties distinguish SNMPv3 `authPriv` from SNMPv2c communities and `authNoPriv`?',
          options: [
            'authPriv verifies packet integrity/origin via HMAC-SHA/MD5 AND encrypts variable bindings with AES/DES, whereas v2c sends communities in cleartext',
            'authPriv disables ACL filtering on the SNMP agent',
            'SNMPv3 runs inside ICMP echo packets on port 0'
          ],
          answer: 0,
          because: 'SNMPv3 User-based Security Model (USM) with `priv` (authPriv) enforces both per-user authentication and payload encryption, and pairing the group with an ACL restricts valid NMS sources.'
        },
        console: 'r1',
        hints: [
          'Inspect `show snmp community`, `show snmp group`, and `show snmp user` on r1.',
          'Remove `no snmp-server community public`, add `access-list 25 permit host 10.95.0.50`, and create `snmp-server group NOC v3 priv access 25`.',
          'Add user `snmp-server user monitor NOC v3 auth sha AuthPass1! priv aes 128 PrivPass1!`, then test `snmpget -v 3 -l authPriv -u monitor -a SHA -A AuthPass1! -x AES -X PrivPass1! 10.95.0.1 sysName.0` from `nms`.'
        ],
        build: () => ({
          devices: {
            nms: H('nms', '10.95.0.50', 24, '10.95.0.1'),
            user1: H('user1', '10.95.1.10', 24, '10.95.1.1'),
            r1: { ...R('r1', 'router', { eth0: iface('10.95.0.1', 24), eth1: iface('10.95.1.1', 24) }), hostname: 'R1', snmp: { communities: { public: { mode: 'ro', acl: null } } } },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [L('nms', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('user1', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
        }),
        success: [
          { type: 'snmp_poll', from: 'nms', ip: '10.95.0.1', v3: { version: '3', user: 'monitor', level: 'authPriv', authProto: 'SHA', authPass: 'AuthPass1!', privProto: 'AES', privPass: 'PrivPass1!' } },
          { type: 'snmp_poll', from: 'nms', ip: '10.95.0.1', v3: { version: '3', user: 'monitor', level: 'authNoPriv', authProto: 'SHA', authPass: 'AuthPass1!' }, expect: false },
          { type: 'snmp_poll', from: 'user1', ip: '10.95.1.1', v3: { version: '3', user: 'monitor', level: 'authPriv', authProto: 'SHA', authPass: 'AuthPass1!', privProto: 'AES', privPass: 'PrivPass1!' }, expect: false },
          { type: 'snmp_poll', from: 'user1', ip: '10.95.1.1', community: 'public', expect: false }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'no snmp-server community public'],
          ['r1', 'access-list 25 permit host 10.95.0.50'],
          ['r1', 'snmp-server group NOC v3 priv access 25'],
          ['r1', 'snmp-server user monitor NOC v3 auth sha AuthPass1! priv aes 128 PrivPass1!'],
          ['r1', 'end'],
          ['nms', 'snmpget -v 3 -l authPriv -u monitor -a SHA -A AuthPass1! -x AES -X PrivPass1! 10.95.0.1 sysName.0']
        ]
      },

      {
        id: 'ccnp-ent-named-eigrp-af',
        examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["named-eigrp","eigrp-dual-variance"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["named-eigrp","eigrp-dual-variance"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Deploy EIGRP Named Mode address-family with MD5 auth and variance',
        story: 'Edge router `r1` is migrating to Named-Mode EIGRP (`router eigrp CORP`) while peering with classic AS 100 routers `r2` and `r3` that already enforce MD5 key-chain `EIGRP-KEY`. Configure `r1` Named Mode so it authenticates both WAN links, marks LAN `eth2` passive, and applies `variance 2` in topology base.',
        objective: 'On `r1`, configure `key chain EIGRP-KEY` (`key 1`, `key-string C1scoEIGRP!`), enter `router eigrp CORP` -> `address-family ipv4 unicast autonomous-system 100`, advertise `network 10.85.0.0 0.0.255.255`, make `af-interface default` `passive-interface`, enable `no passive-interface`, `authentication mode md5`, and `authentication key-chain EIGRP-KEY` on `eth0` and `eth1`, and set `variance 2` under `topology base`.',
        ticket: {
          id: 'CCNP-ENT-085',
          from: 'Enterprise Core Routing · EIGRP Modernization',
          priority: 'P1',
          symptom: 'Named-Mode EIGRP process CORP has zero active neighbor adjacencies and sends EIGRP hellos out the user LAN.'
        },
        diagnose: {
          q: 'How does EIGRP Named Mode separate process naming from the autonomous system number and interface settings?',
          options: [
            'The virtual instance name (`CORP`) is locally significant, while `address-family ipv4 unicast autonomous-system <asn>` sets the peering AS and houses `af-interface` and `topology base` submodes',
            'Named Mode drops compatibility with Classic IOS EIGRP neighbors completely',
            'Named Mode replaces EIGRP AS numbers with OSPF area numbers'
          ],
          answer: 0,
          because: 'Named-Mode EIGRP consolidates address-family networks, per-interface timers/auth (`af-interface`), and topology policy (`topology base`) under one hierarchical stanza while interoperating cleanly with Classic mode sharing the same AS.'
        },
        console: 'r1',
        hints: [
          'First create `key chain EIGRP-KEY`, `key 1`, `key-string C1scoEIGRP!`.',
          'Under `router eigrp CORP` -> `address-family ipv4 unicast autonomous-system 100`, add `network 10.85.0.0 0.0.255.255`.',
          'Configure `af-interface default` (`passive-interface`), enable MD5 auth + `no passive-interface` on `af-interface eth0` and `eth1`, and set `variance 2` under `topology base`.'
        ],
        build: () => {
          const eigrpClassic = { asn: 100, networks: [{ address: ip('10.85.0.0'), wildcard: ip('0.0.255.255') }] };
          const authIf = (a, p, extra = {}) => iface(a, p, { eigrpAuthMode: 'md5', eigrpAuthAsn: 100, eigrpKeyChain: 'EIGRP-KEY', eigrpKeyChainAsn: 100, ...extra });
          const chains = { 'EIGRP-KEY': { keys: { 1: { string: 'C1scoEIGRP!' } } } };
          return {
            devices: {
              h1: H('h1', '10.85.1.10', 24, '10.85.1.1'),
              srv: SRV('srv', '10.85.2.10', 24, '10.85.2.1', { 443: 'https' }),
              r1: { ...R('r1', 'router', { eth0: iface('10.85.12.1', 30), eth1: iface('10.85.13.1', 30), eth2: iface('10.85.1.1', 24) }), hostname: 'R1' },
              r2: { ...R('r2', 'router', { eth0: authIf('10.85.12.2', 30), eth1: iface('10.85.2.1', 24) }), eigrp: { ...eigrpClassic, passiveInterfaces: ['eth1'] }, keyChains: JSON.parse(JSON.stringify(chains)) },
              r3: { ...R('r3', 'router', { eth0: authIf('10.85.13.2', 30), eth1: iface('10.85.2.2', 24, { eigrpDelay: 1500 }) }), eigrp: { ...eigrpClassic, passiveInterfaces: ['eth1'] }, keyChains: JSON.parse(JSON.stringify(chains)) },
              sw1: SW2('sw1'),
              sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth2', 'sw1', 'p2'),
              L('r1', 'eth0', 'r2', 'eth0'), L('r1', 'eth1', 'r3', 'eth0'),
              L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2'), L('r3', 'eth1', 'sw2', 'p3')
            ]
          };
        },
        success: [
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r3' },
          { type: 'route_selected', dev: 'r1', cidr: '10.85.2.0/24', code: 'D', via: '10.85.12.2' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'key chain EIGRP-KEY'], ['r1', 'key 1'], ['r1', 'key-string C1scoEIGRP!'], ['r1', 'exit'], ['r1', 'exit'],
          ['r1', 'router eigrp CORP'],
          ['r1', 'address-family ipv4 unicast autonomous-system 100'],
          ['r1', 'network 10.85.0.0 0.0.255.255'],
          ['r1', 'af-interface default'], ['r1', 'passive-interface'], ['r1', 'exit'],
          ['r1', 'af-interface eth0'], ['r1', 'no passive-interface'], ['r1', 'authentication mode md5'], ['r1', 'authentication key-chain EIGRP-KEY'], ['r1', 'exit'],
          ['r1', 'af-interface eth1'], ['r1', 'no passive-interface'], ['r1', 'authentication mode md5'], ['r1', 'authentication key-chain EIGRP-KEY'], ['r1', 'exit'],
          ['r1', 'topology base'], ['r1', 'variance 2'], ['r1', 'end'],
          ['r1', 'show ip eigrp neighbors'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-enarsi-ospf-to-eigrp-seed-metric',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-to-eigrp-redistribution","route-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Resolve missing seed metric in OSPF-to-EIGRP redistribution',
        story: 'Branch EIGRP domain `r1` (`10.86.1.0/24`) relies on border router `r2` to redistribute HQ OSPF subnets (`10.86.3.0/24` behind `r3`). While `r3` sees branch routes cleanly from `redistribute eigrp 100 subnets`, `r1` has zero external `D EX` routes because `r2` omitted a composite seed metric on `redistribute ospf 10`.',
        objective: 'On `r2` under `router eigrp 100`, update OSPF redistribution with a valid EIGRP seed metric (`redistribute ospf 10 metric 100000 10 255 1 1500`) so `r1` installs `10.86.3.0/24` as `D EX` and `h1` reaches `srv`.',
        ticket: {
          id: 'CCNP-ENT-086',
          from: 'WAN Routing Engineering · Redistribution Incident',
          priority: 'P1',
          symptom: 'EIGRP router r1 lacks HQ prefix 10.86.3.0/24 even though redistribute ospf 10 is present on r2.'
        },
        diagnose: {
          q: 'Why does EIGRP fail to advertise OSPF routes when `redistribute ospf <pid>` is entered without `metric` or `default-metric`?',
          options: [
            'OSPF cost does not map automatically into EIGRP K-values; without a 5-part composite seed metric (bandwidth, delay, reliability, load, MTU), EIGRP treats the metric as infinite and drops redistribution',
            'EIGRP refuses to peer over Ethernet interfaces when OSPF runs anywhere on the router',
            'OSPF Type 1 LSAs automatically convert into EIGRP Hello packets'
          ],
          answer: 0,
          because: 'Unlike connected/static interfaces that carry local bandwidth/delay defaults, dynamic protocols redistributed into EIGRP require an explicit seed metric (`metric <bw> <delay> <rel> <load> <mtu>` or `default-metric`).'
        },
        console: 'r2',
        hints: [
          'Inspect `show running-config` and `show ip route` on `r2` and `r1`.',
          'Under `router eigrp 100` on `r2`: configure `redistribute ospf 10 metric 100000 10 255 1 1500`.',
          'Verify `show ip route eigrp` on `r1` shows `D EX 10.86.3.0/24` and ping `srv` from `h1`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.86.1.10', 24, '10.86.1.1'),
            srv: SRV('srv', '10.86.3.10', 24, '10.86.3.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.86.1.1', 24), eth1: iface('10.86.12.1', 30) }),
              eigrp: { asn: 100, passiveInterfaces: ['eth0'], networks: [{ address: ip('10.86.1.0'), wildcard: ip('0.0.0.255') }, { address: ip('10.86.12.0'), wildcard: ip('0.0.0.3') }] }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.86.12.2', 30), eth1: iface('10.86.23.1', 30, { ospf: '0' }) }),
              eigrp: { asn: 100, networks: [{ address: ip('10.86.12.0'), wildcard: ip('0.0.0.3') }], redistribute: { ospf: { pid: 10 } } },
              ospf: { processId: 10, routerId: ip('2.2.2.2'), networks: [{ address: ip('10.86.23.0'), wildcard: ip('0.0.0.3'), area: '0' }], redistribute: { eigrp: { asn: 100, subnets: true } } }
            },
            r3: {
              ...R('r3', 'router', { eth0: iface('10.86.23.2', 30, { ospf: '0' }), eth1: iface('10.86.3.1', 24, { ospf: '0' }) }),
              ospf: { processId: 10, routerId: ip('3.3.3.3'), passiveInterfaces: ['eth1'], networks: [{ address: ip('10.86.23.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.86.3.0'), wildcard: ip('0.0.0.255'), area: '0' }] }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'eigrp_neighbor', dev: 'r1', peer: 'r2' },
          { type: 'route_selected', dev: 'r1', cidr: '10.86.3.0/24', proto: 'eigrp', code: 'D EX' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'],
          ['r2', 'router eigrp 100'],
          ['r2', 'redistribute ospf 10 metric 100000 10 255 1 1500'],
          ['r2', 'end'],
          ['r1', 'show ip route eigrp'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-enarsi-ospf-to-bgp-redistribution',
        examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-to-bgp-redistribution","route-map-redistribution"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 3.0 Infrastructure',
        domain: '3.0 Infrastructure',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['300-410 ENARSI'],
        title: 'Filter OSPF-to-BGP redistribution with a prefix-list route-map',
        story: 'Edge router `r2` peers via eBGP (AS `65001`) with partner gateway `r3` (AS `65002`) while running OSPF Area 0 internally toward `r1`. Security requires advertising only corporate subnet `10.87.10.0/24` into BGP and suppressing internal lab network `10.87.99.0/24`.',
        objective: 'On `r2`, create `ip prefix-list CORP-ONLY seq 5 permit 10.87.10.0/24`, build `route-map OSPF-TO-BGP permit 10` matching `ip address prefix-list CORP-ONLY`, and apply `redistribute ospf 10 route-map OSPF-TO-BGP` under `router bgp 65001`.',
        ticket: {
          id: 'CCNP-ENT-087',
          from: 'Partner Interconnect · BGP Policy',
          priority: 'P1',
          symptom: 'Partner r3 has no BGP route to corporate segment 10.87.10.0/24; internal lab 10.87.99.0/24 must remain private.'
        },
        diagnose: {
          q: 'Why should `redistribute ospf` into eBGP always pass through a `route-map` backed by an explicit prefix-list?',
          options: [
            'Unfiltered redistribution leaks internal transit links and sensitive subnets into BGP; a route-map permits only approved prefixes and implicitly denies the rest',
            'BGP automatically blocks OSPF routes unless a route-map resets the AS number to 0',
            'Prefix-lists encrypt eBGP TCP sessions without needing passwords'
          ],
          answer: 0,
          because: 'Applying a route-map to `redistribute ospf` acts as an outbound export filter so only authorized IGP prefixes enter the BGP Loc-RIB.'
        },
        console: 'r2',
        hints: [
          'Check `show ip ospf route` on `r2` and `show ip bgp` on `r3`.',
          'Define `ip prefix-list CORP-ONLY seq 5 permit 10.87.10.0/24`, then `route-map OSPF-TO-BGP permit 10` -> `match ip address prefix-list CORP-ONLY`.',
          'Under `router bgp 65001`: `redistribute ospf 10 route-map OSPF-TO-BGP`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.87.10.10', 24, '10.87.10.1'),
            srv: SRV('srv', '10.87.3.10', 24, '10.87.3.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.87.10.1', 24, { ospf: '0' }), eth1: iface('10.87.12.1', 30, { ospf: '0' }), Loopback99: iface('10.87.99.1', 24, { kind: 'loopback', ospf: '0' }) }),
              ospf: { processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0', 'Loopback99'], networks: [{ address: ip('10.87.10.0'), wildcard: ip('0.0.0.255'), area: '0' }, { address: ip('10.87.12.0'), wildcard: ip('0.0.0.3'), area: '0' }, { address: ip('10.87.99.0'), wildcard: ip('0.0.0.255'), area: '0' }] }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.87.12.2', 30, { ospf: '0' }), eth1: iface('10.87.23.1', 30) }),
              ospf: { processId: 10, routerId: ip('2.2.2.2'), networks: [{ address: ip('10.87.12.0'), wildcard: ip('0.0.0.3'), area: '0' }], redistribute: { bgp: { asn: 65001, subnets: true } } },
              bgp: { asn: 65001, routerId: ip('2.2.2.2'), neighbors: [{ ip: ip('10.87.23.2'), remoteAs: 65002 }], networks: [] }
            },
            r3: {
              ...R('r3', 'router', { eth0: iface('10.87.23.2', 30), eth1: iface('10.87.3.1', 24) }),
              bgp: { asn: 65002, routerId: ip('3.3.3.3'), neighbors: [{ ip: ip('10.87.23.1'), remoteAs: 65001 }], networks: ['10.87.3.0/24'] }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth0'), L('r2', 'eth1', 'r3', 'eth0'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r3', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'bgp_route', dev: 'r3', cidr: '10.87.10.0/24' },
          { type: 'bgp_route_absent', dev: 'r3', cidr: '10.87.99.0/24' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'],
          ['r2', 'ip prefix-list CORP-ONLY seq 5 permit 10.87.10.0/24'],
          ['r2', 'route-map OSPF-TO-BGP permit 10'],
          ['r2', 'match ip address prefix-list CORP-ONLY'],
          ['r2', 'exit'],
          ['r2', 'router bgp 65001'],
          ['r2', 'redistribute ospf 10 route-map OSPF-TO-BGP'],
          ['r2', 'end'],
          ['r3', 'show ip bgp'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-bgp-vrf-lite-peering',
        examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["vrf-lite","bgp-routing"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["vrf-lite-bgp","vrf-lite","bgp-routing"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '1.0 Layer 3 Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Establish VRF-Lite per-tenant eBGP address-family peering',
        story: 'Multi-tenant distribution hub `pe` (AS `65000`) isolates customer segments `CORP` and `GUEST` into separate VRF instances. Site 1 (`ce1`, AS `65101`) is active in `vrf CORP`, whereas Site 2 (`ce2`, AS `65102`) cannot exchange prefixes because `pe` has a wrong `remote-as 65999` and lacks `activate` under `address-family ipv4 vrf CORP`.',
        objective: 'On `pe`, under `router bgp 65000` -> `address-family ipv4 vrf CORP`, remove or correct neighbor `192.168.2.2` to `remote-as 65102` and `activate` it so both CE sites exchange prefixes while `guestHost` in `vrf GUEST` remains strictly isolated.',
        ticket: {
          id: 'CCNP-ENT-088',
          from: 'Multi-Tenant Edge · VRF BGP Peering',
          priority: 'P1',
          symptom: 'ce1 establishes eBGP in VRF CORP, but ce2 stays Idle and h1 cannot reach h2 while GUEST stays separate.'
        },
        diagnose: {
          q: 'Why must VRF-Lite BGP peers be defined and activated inside `address-family ipv4 vrf <VRF>` rather than the global BGP table?',
          options: [
            'VRF-scoped BGP address-families bind neighbor sockets and NLRI tables to that VRF routing instance, preserving tenant isolation from global and other VRFs',
            'Global BGP peers automatically copy prefixes into every VRF without route-targets',
            'Address-family ipv4 vrf disables TCP port 179 authentication'
          ],
          answer: 0,
          because: 'BGP inside `address-family ipv4 vrf` runs within the dedicated VRF RIB/FIB context so customer prefixes never mix into the global table or sibling tenant VRFs.'
        },
        console: 'pe',
        hints: [
          'Check `show ip bgp vpnv4 vrf CORP summary` and `show running-config` on `pe`.',
          'Enter `router bgp 65000` then `address-family ipv4 vrf CORP`.',
          'Set `neighbor 192.168.2.2 remote-as 65102` and `neighbor 192.168.2.2 activate`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.88.1.10', 24, '10.88.1.1'),
            h2: H('h2', '10.88.2.10', 24, '10.88.2.1'),
            guestHost: H('guestHost', '10.88.9.10', 24, '10.88.9.1'),
            pe: {
              ...R('pe', 'router', {
                eth0: iface('192.168.1.1', 30, { vrf: 'CORP' }),
                eth1: iface('192.168.2.1', 30, { vrf: 'CORP' }),
                eth2: iface('192.168.9.1', 30, { vrf: 'GUEST' })
              }),
              hostname: 'PE-VRF',
              vrfs: { CORP: { rd: '65000:10' }, GUEST: { rd: '65000:90' } },
              bgp: {
                asn: 65000, routerId: ip('1.1.1.1'), noDefaultIpv4: true, neighbors: [], networks: [],
                vrfAf: {
                  CORP: {
                    neighbors: [
                      { ip: ip('192.168.1.2'), remoteAs: 65101, ipv4Activate: true },
                      { ip: ip('192.168.2.2'), remoteAs: 65999, ipv4Activate: false }
                    ],
                    networks: [], redistribute: {}
                  }
                }
              }
            },
            ce1: {
              ...R('ce1', 'router', { eth0: iface('192.168.1.2', 30), eth1: iface('10.88.1.1', 24) }),
              bgp: { asn: 65101, routerId: ip('10.88.1.1'), neighbors: [{ ip: ip('192.168.1.1'), remoteAs: 65000 }], networks: ['10.88.1.0/24'] }
            },
            ce2: {
              ...R('ce2', 'router', { eth0: iface('192.168.2.2', 30), eth1: iface('10.88.2.1', 24) }),
              bgp: { asn: 65102, routerId: ip('10.88.2.1'), neighbors: [{ ip: ip('192.168.2.1'), remoteAs: 65000 }], networks: ['10.88.2.0/24'] }
            },
            guestRtr: R('guestRtr', 'router', { eth0: iface('192.168.9.2', 30), eth1: iface('10.88.9.1', 24) }, [{ dest: 0, mask: 0, via: ip('192.168.9.1') }]),
            sw1: SW2('sw1'),
            sw2: SW2('sw2'),
            sw3: SW2('sw3')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('ce1', 'eth1', 'sw1', 'p2'),
            L('h2', 'eth0', 'sw2', 'p1'), L('ce2', 'eth1', 'sw2', 'p2'),
            L('guestHost', 'eth0', 'sw3', 'p1'), L('guestRtr', 'eth1', 'sw3', 'p2'),
            L('pe', 'eth0', 'ce1', 'eth0'), L('pe', 'eth1', 'ce2', 'eth0'), L('pe', 'eth2', 'guestRtr', 'eth0')
          ]
        }),
        success: [
          { type: 'bgp_session', dev: 'ce1' },
          { type: 'bgp_session', dev: 'ce2' },
          { type: 'route_selected', dev: 'pe', vrf: 'CORP', cidr: '10.88.1.0/24', proto: 'bgp' },
          { type: 'route_selected', dev: 'pe', vrf: 'CORP', cidr: '10.88.2.0/24', proto: 'bgp' },
          { type: 'reachable', a: 'h1', b: 'h2' },
          { type: 'not_reachable', a: 'guestHost', b: 'h2' }
        ],
        solution: [
          ['pe', 'enable'], ['pe', 'configure terminal'],
          ['pe', 'router bgp 65000'],
          ['pe', 'address-family ipv4 vrf CORP'],
          ['pe', 'neighbor 192.168.2.2 remote-as 65102'],
          ['pe', 'neighbor 192.168.2.2 activate'],
          ['pe', 'end'],
          ['pe', 'show ip route vrf CORP'],
          ['h1', 'ping h2']
        ]
      },

      {
        id: 'ccnp-ent-eem-track-failover',
        examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["eem-applet","ip-sla"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 6.0 Automation and Artificial Intelligence',
        domain: '6.0 Automation and Artificial Intelligence',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Automate warm-standby WAN bring-up with IP SLA track and EEM',
        story: 'Branch router `r1` sends traffic across primary link `eth1` (`10.89.12.0/30` -> `r2`) while cold-standby metered uplink `eth2` (`10.89.13.0/30` -> `r3`) stays administratively shutdown. Pair an IP SLA reachability track with an Embedded Event Manager applet so `r1` brings `eth2` up automatically when `eth1` fails.',
        objective: 'On `r1`, configure `ip sla 10` (`icmp-echo 10.89.12.2 source-interface eth1`), schedule `ip sla schedule 10 life forever start-time now`, bind `track 10 ip sla 10 reachability`, create EEM applet `BACKUP-FAILOVER` (`event track 10 state down`, syslog alert + CLI actions bringing `eth2` `no shutdown`), and shut `eth1` to test live failover so `h1` reaches `srv` via `r3`.',
        ticket: {
          id: 'CCNP-ENT-089',
          from: 'Branch Resilience · Event Automation',
          priority: 'P1',
          symptom: 'Standby interface eth2 stays shutdown during primary WAN outages because no IP SLA track or EEM failover policy is configured.'
        },
        diagnose: {
          q: 'Why pair `track <n> ip sla <id> reachability` with an EEM `event track <n> state down` applet?',
          options: [
            'The IP SLA probe monitors end-to-end peer reachability even across intact Layer 1 links, and its Down transition deterministically executes EEM CLI actions to unshut the cold-standby interface',
            'EEM runs BGP hello timers inside Layer 2 spanning-tree frames',
            'IP SLA automatically encrypts EEM syslog messages with AES-256'
          ],
          answer: 0,
          because: 'Combining active IP SLA probing, tracked route withdrawal, and an EEM track event detector lets a router unshut standby WAN circuits on demand during failover.'
        },
        console: 'r1',
        hints: [
          'Configure `ip sla 10` -> `icmp-echo 10.89.12.2 source-interface eth1`, exit, `ip sla schedule 10 life forever start-time now`, and `track 10 ip sla 10 reachability`.',
          'Under `event manager applet BACKUP-FAILOVER`: `event track 10 state down`, `action 1.0 syslog msg "Primary WAN down"`, `action 1.5 cli command "configure terminal"`, `action 2.0 cli command "interface eth2"`, `action 3.0 cli command "no shutdown"`.',
          'Shut `r1 eth1` to verify `track 10` drops Down, `BACKUP-FAILOVER` increments `runs:1`, and `h1` reaches `srv` via `r3`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.89.1.10', 24, '10.89.1.1'),
            srv: SRV('srv', '10.89.2.10', 24, '10.89.2.1', { 443: 'https' }),
            r1: R('r1', 'router', {
              eth0: iface('10.89.1.1', 24),
              eth1: iface('10.89.12.1', 30),
              eth2: iface('10.89.13.1', 30, { up: false })
            }, [
              { dest: ip('10.89.2.0'), mask: 24, via: ip('10.89.12.2'), ad: 1 },
              { dest: ip('10.89.2.0'), mask: 24, via: ip('10.89.13.2'), ad: 20 }
            ]),
            r2: { ...R('r2', 'router', { eth0: iface('10.89.12.2', 30), eth1: iface('10.89.2.1', 24) }, [{ dest: ip('10.89.1.0'), mask: 24, via: ip('10.89.12.1'), track: 1 }, { dest: ip('10.89.1.0'), mask: 24, via: ip('10.89.2.2'), ad: 20 }]), tracks: { 1: { type: 'interface', iface: 'eth0', mode: 'line-protocol' } } },
            r3: R('r3', 'router', { eth0: iface('10.89.13.2', 30), eth1: iface('10.89.2.2', 24) }, [{ dest: ip('10.89.1.0'), mask: 24, via: ip('10.89.13.1') }]),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'r2', 'eth0'), L('r1', 'eth2', 'r3', 'eth0'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2'), L('r3', 'eth1', 'sw2', 'p3')
          ]
        }),
        success: [
          { type: 'track_state', dev: 'r1', track: 10, up: false },
          { type: 'eem_applet', dev: 'r1', name: 'BACKUP-FAILOVER', eventType: 'track', track: 10, state: 'down', actionCmd: 'no shutdown', minRuns: 1 },
          { type: 'reachable_via', a: 'h1', b: 'srv', via: 'r3', avoid: 'r2' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip sla 10'], ['r1', 'icmp-echo 10.89.12.2 source-interface eth1'], ['r1', 'exit'],
          ['r1', 'ip sla schedule 10 life forever start-time now'],
          ['r1', 'track 10 ip sla 10 reachability'], ['r1', 'exit'],
          ['r1', 'event manager applet BACKUP-FAILOVER'],
          ['r1', 'event track 10 state down'],
          ['r1', 'action 1.0 syslog msg "Primary WAN failed; activating backup eth2"'],
          ['r1', 'action 1.5 cli command "configure terminal"'],
          ['r1', 'action 2.0 cli command "interface eth2"'],
          ['r1', 'action 3.0 cli command "no shutdown"'],
          ['r1', 'exit'],
          ['r1', 'interface eth1'], ['r1', 'shutdown'], ['r1', 'end'],
          ['r1', 'show event manager policy registered'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-ent-enarsi-timestamps-logging-vty',
        examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["syslog","ntp"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["logging-timestamps","syslog","ntp","secure-management"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 4.0 Network Assurance',
        domain: '4.0 Network Assurance',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Standardize NTP log timestamps, buffered logging, and VTY ACL security',
        story: 'Audit findings on core router `r1` flagged unsynchronized syslog messages missing millisecond datetime timestamps, disabled local buffered logging, and permissive VTY 0–4 lines allowing cleartext Telnet from any subnet without an idle timeout.',
        objective: 'On `r1`, synchronize clocks via `ntp server 10.90.0.50`, enable `service timestamps log datetime msec`, `logging buffered 16384`, and `logging host 10.90.0.50`, permit only admin subnet `10.90.0.0/24` in `access-list 15`, and harden `line vty 0 4` (`login local`, `transport input ssh`, `access-class 15 in`, `exec-timeout 5 0`).',
        ticket: {
          id: 'CCNP-ENT-090',
          from: 'SOC & Assurance · Management Plane Audit',
          priority: 'P1',
          symptom: 'Logs arrive at 10.90.0.50 with uptime stamps only, local buffer is off, and VTY lines accept Telnet from untrusted subnets.'
        },
        diagnose: {
          q: 'Why must `ntp server` and `service timestamps log datetime msec` be paired together for incident correlation?',
          options: [
            '`datetime msec` formats timestamps with wall-clock time down to milliseconds, and NTP keeps all routers synchronized so multi-device logs align accurately',
            '`datetime msec` turns off syslog forwarding to external collectors',
            'NTP replaces VTY access-class ACLs during SSH sessions'
          ],
          answer: 0,
          because: 'Default IOS `uptime` timestamps cannot be correlated across devices after reboots; synchronized NTP clocks plus `datetime msec` make both local buffered and remote syslog timelines forensic-grade.'
        },
        console: 'r1',
        hints: [
          'Configure `ntp server 10.90.0.50`, `service timestamps log datetime msec`, `logging buffered 16384`, and `logging host 10.90.0.50`.',
          'Add `access-list 15 permit 10.90.0.0 0.0.0.255`.',
          'Under `line vty 0 4`: set `login local`, `transport input ssh`, `access-class 15 in`, and `exec-timeout 5 0`.'
        ],
        build: () => {
          const ops = { ...SRV('ops', '10.90.0.50', 24, '10.90.0.1', { 123: 'ntp', 514: 'syslog' }), ntp: { master: true, stratum: 2 }, syslogCollector: true };
          const r1 = {
            ...R('r1', 'router', { eth0: iface('10.90.0.1', 24), eth1: iface('10.90.1.1', 24) }),
            hostname: 'CORE-90',
            domainName: 'corp.local',
            ssh: { keyBits: 2048, version: 2 },
            users: { netops: { privilege: 15, secret: 'Str0ng90!' } },
            vty: { range: [0, 4], login: 'local', transport: ['all'] },
            syslog: { enabled: true, hosts: [], severity: 6, local: [], forwarded: 0 }
          };
          return {
            devices: { ops, untrusted: H('untrusted', '10.90.1.50', 24, '10.90.1.1'), r1, sw1: SW2('sw1'), sw2: SW2('sw2') },
            links: [L('ops', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'), L('untrusted', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')]
          };
        },
        success: [
          { type: 'ntp_sync', dev: 'r1' },
          { type: 'syslog_options', dev: 'r1', timestamps: 'datetime msec', minBuffer: 16384 },
          { type: 'syslog_received', collector: 'ops', source: 'r1' },
          { type: 'login', from: 'ops', ip: '10.90.0.1', proto: 'ssh', user: 'netops', expect: true },
          { type: 'login', from: 'ops', ip: '10.90.0.1', proto: 'telnet', user: 'netops', expect: false },
          { type: 'login', from: 'untrusted', ip: '10.90.1.1', proto: 'ssh', user: 'netops', expect: false }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ntp server 10.90.0.50'],
          ['r1', 'service timestamps log datetime msec'],
          ['r1', 'logging buffered 16384'],
          ['r1', 'logging host 10.90.0.50'],
          ['r1', 'access-list 15 permit 10.90.0.0 0.0.0.255'],
          ['r1', 'line vty 0 4'],
          ['r1', 'login local'], ['r1', 'transport input ssh'], ['r1', 'access-class 15 in'], ['r1', 'exec-timeout 5 0'],
          ['r1', 'end'],
          ['r1', 'show logging']
        ]
      },

      {
        id: 'ccnp-ent-enarsi-dmvpn-nhrp-phase3',
        examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["gre-ipsec-tunnels","dmvpn-phase3"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["dmvpn-nhrp","dmvpn-phase3"]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 2.0 Virtualization',
        domain: '2.0 Virtualization',
        enarsiDomain: '2.0 VPN Technologies',
        exams: ['350-401 ENCOR', '300-410 ENARSI'],
        title: 'Repair DMVPN NHRP authentication and cut over to Phase 3 shortcuts',
        story: 'Branch 2 (`s2`) vanished from the enterprise DMVPN after a security key update, and traffic between surviving spokes still hair-pins through the hub tunnel interface. Hub and spoke 1 already use `ip nhrp authentication DMVPN3` and `tunnel key 300`, whereas `s2` still holds a mismatched secret/key and none of the routers run Phase 3 NHRP signaling.',
        objective: 'On `s2 Tunnel0`, align `ip nhrp authentication DMVPN3` and `tunnel key 300` so EIGRP forms with the hub, then enable DMVPN Phase 3 (`ip nhrp redirect` on `hub Tunnel0` and `ip nhrp shortcut` on `s1 Tunnel0` and `s2 Tunnel0`) so `h1` reaches `h2` directly spoke-to-spoke.',
        ticket: {
          id: 'CCNP-ENT-091',
          from: 'WAN Overlay Team · DMVPN Phase 3 Cutover',
          priority: 'P1',
          symptom: 'Spoke s2 never forms an EIGRP adjacency over Tunnel0; spoke-to-spoke traffic crosses the hub.'
        },
        diagnose: {
          q: 'Which mismatched parameters prevent NHRP spoke registration, and how does Phase 3 enable direct spoke tunnels?',
          options: [
            'Mismatched `ip nhrp authentication` or `tunnel key` blocks NHRP registration, while hub `ip nhrp redirect` + spoke `ip nhrp shortcut` trigger direct NHRP spoke-to-spoke shortcuts',
            'Phase 3 deletes the hub tunnel interface completely and removes NHRP maps',
            'NHRP authentication only affects OSPF Area 0 routers'
          ],
          answer: 0,
          because: 'Every DMVPN tunnel endpoint must agree on `tunnel key` and `ip nhrp authentication`; once registered, Phase 3 `redirect`/`shortcut` messages bypass the hub on the data plane.'
        },
        console: 's2',
        hints: [
          'Compare `show running-config` on `hub` and `s2` under `interface Tunnel0` (`ip nhrp authentication` and `tunnel key`).',
          'On `s2 Tunnel0`: set `tunnel key 300`, `ip nhrp authentication DMVPN3`, and `ip nhrp shortcut`.',
          'Enable `ip nhrp redirect` on `hub Tunnel0` and `ip nhrp shortcut` on `s1 Tunnel0`.'
        ],
        build: () => {
          const tun = (a, src, extra) => ({ kind: 'tunnel', up: true, ios: true, ip: ip(a), mask: 24, tunnelSrc: ip(src), tunnelSrcIf: 'eth0', tunnelMode: 'mgre', ...extra });
          const spokeNhrp = (auth) => ({ networkId: 1, auth, nhs: [ip('172.16.0.1')], maps: [{ tunnelIp: ip('172.16.0.1'), nbma: ip('203.0.113.1') }], mcast: [ip('203.0.113.1')] });
          const eigrp = { asn: 100, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255') }, { address: ip('172.16.0.0'), wildcard: ip('0.0.0.255') }] };
          return {
            devices: {
              h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
              h2: H('h2', '10.2.0.10', 24, '10.2.0.1'),
              inet: R('inet', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30), eth2: iface('192.0.2.2', 30) }),
              hub: { ...R('hub', 'router', { eth0: iface('203.0.113.1', 30), Tunnel0: tun('172.16.0.1', '203.0.113.1', { tunnelKey: 300, nhrp: { networkId: 1, auth: 'DMVPN3', mcast: ['dynamic'] }, eigrpNoSplitHorizon: true, eigrpNoSplitHorizonAsn: 100 }) }, [{ dest: 0, mask: 0, via: ip('203.0.113.2') }]), eigrp: { ...eigrp } },
              s1: { ...R('s1', 'router', { eth0: iface('198.51.100.1', 30), eth1: iface('10.1.0.1', 24), Tunnel0: tun('172.16.0.2', '198.51.100.1', { tunnelKey: 300, nhrp: spokeNhrp('DMVPN3') }) }, [{ dest: 0, mask: 0, via: ip('198.51.100.2') }]), eigrp: { ...eigrp } },
              s2: { ...R('s2', 'router', { eth0: iface('192.0.2.1', 30), eth1: iface('10.2.0.1', 24), Tunnel0: tun('172.16.0.3', '192.0.2.1', { tunnelKey: 999, nhrp: spokeNhrp('WRONGKEY') }) }, [{ dest: 0, mask: 0, via: ip('192.0.2.2') }]), eigrp: { ...eigrp } }
            },
            links: [L('hub', 'eth0', 'inet', 'eth0'), L('s1', 'eth0', 'inet', 'eth1'), L('s2', 'eth0', 'inet', 'eth2'), L('h1', 'eth0', 's1', 'eth1'), L('h2', 'eth0', 's2', 'eth1')]
          };
        },
        success: [
          { type: 'eigrp_neighbor', dev: 'hub', peer: 's1' },
          { type: 'eigrp_neighbor', dev: 'hub', peer: 's2' },
          { type: 'reachable_via', a: 'h1', b: 'h2', via: 's2', avoid: 'hub' },
          { type: 'route_selected', dev: 's1', cidr: '10.2.0.0/24', via: '172.16.0.1' }
        ],
        solution: [
          ['s2', 'enable'], ['s2', 'configure terminal'], ['s2', 'interface tunnel 0'],
          ['s2', 'tunnel key 300'], ['s2', 'ip nhrp authentication DMVPN3'], ['s2', 'ip nhrp shortcut'], ['s2', 'end'],
          ['hub', 'enable'], ['hub', 'configure terminal'], ['hub', 'interface tunnel 0'], ['hub', 'ip nhrp redirect'], ['hub', 'end'],
          ['s1', 'enable'], ['s1', 'configure terminal'], ['s1', 'interface tunnel 0'], ['s1', 'ip nhrp shortcut'], ['s1', 'end'],
          ['h1', 'ping h2']
        ]
      },

      {
        id: 'ccnp-ent-hsrp-qos-architecture',
        examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["fhrp","qos"]},"enarsi":{"domain":null,"objectives":[]},"supplementary":false},
        track: ENT_TRACK,
        chapter: 'CCNP Enterprise · 1.0 Architecture',
        domain: '1.0 Architecture',
        enarsiDomain: '4.0 Infrastructure Services',
        exams: ['350-401 ENCOR'],
        title: 'Design resilient HSRP gateway HA and MQC LLQ WAN protection',
        story: 'A collapsed-core branch runs voice, video, and bulk SMB backups through `r1` (`eth1` 2 Mbps WAN) while `r2` sits ready as standby gateway (`10.1.0.1`). Both LAN HA and WAN QoS are incomplete: HSRP group 10 is missing on `r1 eth0` (making `r2` active), and bulk SMB floods `r1 eth1` starving real-time voice.',
        objective: 'On `r1`, configure HSRP group 10 on `eth0` (`ip 10.1.0.1`, `priority 110`, `preempt`, `track eth1 decrement 30`) so `r1` takes Active over standby `r2`, and apply MQC policy `WAN-EDGE` (`VOICE` `match dscp ef` -> `priority 512`, `VIDEO` `match dscp af41` -> `bandwidth 800`, `class-default` -> `fair-queue`) outbound on `r1 eth1`.',
        ticket: {
          id: 'CCNP-ENT-092',
          from: 'Enterprise Architecture · Branch Standard',
          priority: 'P1',
          symptom: 'Standby gateway r2 holds HSRP Active role unexpectedly and voice traffic suffers high loss during SMB backups.'
        },
        diagnose: {
          q: 'Why must enterprise branch architecture combine deterministic FHRP gateway election with egress MQC LLQ queuing?',
          options: [
            'FHRP guarantees traffic exits the intended primary WAN router during normal operation while allowing fast failover, and egress LLQ prevents bulk TCP flows on that congested WAN uplink from starving latency-sensitive voice',
            'HSRP preempt disables DSCP markings on Ethernet trunks',
            'LLQ fair-queue forces HSRP standby routers to forward half of all LAN traffic simultaneously'
          ],
          answer: 0,
          because: 'Architecture resiliency requires both symmetric primary gateway control (HSRP priority/preempt/tracking) and per-hop QoS scheduling (LLQ/CBWFQ) on the congested WAN edge.'
        },
        console: 'r1',
        hints: [
          'Check `show standby brief` and `show policy-map interface eth1` on `r1`.',
          'Under `r1 interface eth0`: set `standby 10 ip 10.1.0.1`, `standby 10 priority 110`, `standby 10 preempt`, and `standby 10 track eth1 decrement 30`.',
          'Build `class-map`s (`VOICE`/`VIDEO`) and `policy-map WAN-EDGE`, then apply `service-policy output WAN-EDGE` on `r1 interface eth1`.'
        ],
        build: () => {
          const net = qosLab();
          net.devices.phone.routes = [{ dest: 0, mask: 0, via: ip('10.1.0.1') }];
          net.devices.pc.routes = [{ dest: 0, mask: 0, via: ip('10.1.0.1') }];
          net.devices.r1.ifaces.eth0 = iface('10.1.0.2', 24);
          net.devices.r2.ifaces.eth3 = iface('10.1.0.3', 24, { hsrp: { group: 10, virtualIp: ip('10.1.0.1'), priority: 100, preempt: true } });
          net.links.push(L('sw1', 'p4', 'r2', 'eth3'));
          net.devices.sw1.ifaces.p4 = { up: true };
          return net;
        },
        success: [
          { type: 'hsrp_state', dev: 'r1', iface: 'eth0', state: 'Active' },
          { type: 'hsrp_state', dev: 'r2', iface: 'eth3', state: 'Standby' },
          { type: 'flow_quality', flow: 'voice', maxLossPct: 1, lowDelay: true },
          { type: 'flow_quality', flow: 'video', maxLossPct: 1 },
          { type: 'flow_quality', flow: 'backup', minKbps: 500 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'interface eth0'],
          ['r1', 'standby 10 ip 10.1.0.1'], ['r1', 'standby 10 priority 110'], ['r1', 'standby 10 preempt'], ['r1', 'standby 10 track eth1 decrement 30'], ['r1', 'exit'],
          ['r1', 'class-map match-any VOICE'], ['r1', 'match dscp ef'], ['r1', 'class-map match-any VIDEO'], ['r1', 'match dscp af41'], ['r1', 'exit'],
          ['r1', 'policy-map WAN-EDGE'],
          ['r1', 'class VOICE'], ['r1', 'priority 512'],
          ['r1', 'class VIDEO'], ['r1', 'bandwidth 800'],
          ['r1', 'class class-default'], ['r1', 'fair-queue'], ['r1', 'exit'], ['r1', 'exit'],
          ['r1', 'interface eth1'], ['r1', 'service-policy output WAN-EDGE'], ['r1', 'end'],
          ['r1', 'show standby brief'], ['r1', 'show policy-map interface eth1']
        ]
      },

    ];

    // -----------------------------------------------------------------------
    // CCNP Security: 350-701 SCOR v2.0 (Aug 2026+) / SCOR v1.1 + 300-710 SNCF
    // -----------------------------------------------------------------------
    const SEC_TRACK = 'ccnp-sec';
    const ccnpSecurityChapters = [
      {
        id: 'ccnp-sec-least-privilege-ssh',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        v1Domain: '1.0 Security Concepts',
        concentration: '350-701 SCOR',
        title: 'Enforce Zero-Trust SSH least privilege via ACL order',
        story: 'A legacy perimeter ACL (`ADMIN-IN`) has sequence 10 denying all IP traffic before sequence 20 permitting SSH, blocking ops01 from jump01. Correct the zero-trust management rule so ops01 reaches SSH (22) while Telnet (23) and unauthorized SSH remain blocked.',
        objective: 'Rebuild ADMIN-IN on r1 eth0 inbound so ops01 (10.0.1.10) permits TCP/22 to jump01 (10.0.2.10), explicit denies block guest SSH/Telnet, and default-deny remains enforced.',
        ticket: {
          id: 'CCNP-SEC-001',
          from: 'Zero Trust Architecture · SecOps',
          priority: 'P1',
          symptom: 'Shadowed ACL denies legitimate jump-host SSH while failing to distinguish privileged ops from unapproved hosts.'
        },
        diagnose: {
          q: 'Why does sequence 10 `deny ip any any` break the SSH permit rule at sequence 20?',
          options: [
            'ACLs process rules top-down; the broad deny matches first and shadows every higher sequence number',
            'SSH runs over UDP port 22 instead of TCP',
            'Sequence numbers evaluate highest-to-lowest'
          ],
          answer: 0,
          because: 'Cisco ACLs evaluate lowest sequence number first and exit on the first match. Narrow permits must precede catch-all deny statements.'
        },
        console: 'r1',
        hints: [
          'Inspect `show access-lists ADMIN-IN` on r1.',
          'Remove seq 10 and 20, then add `10 permit tcp host 10.0.1.10 host 10.0.2.10 eq 22` and `20 deny ip any any`.',
          'Verify ops01 reaches tcp/22 and tcp/23 is denied.'
        ],
        build: () => {
          const fw = R('r1', 'router', { eth0: iface('10.0.1.1', 24, { accessGroups: { in: 'ADMIN-IN' } }), eth1: iface('10.0.2.1', 24) });
          fw.acls = [
            { aclName: 'ADMIN-IN', seq: 10, action: 'deny', proto: 'ip', src: null, srcWildcard: null, dst: null, dstWildcard: null },
            { aclName: 'ADMIN-IN', seq: 20, action: 'allow', proto: 'tcp', src: ip('10.0.1.10'), srcWildcard: 0, dst: ip('10.0.2.10'), dstWildcard: 0, dport: 22 }
          ];
          return {
            devices: {
              ops01: H('ops01', '10.0.1.10', 24, '10.0.1.1'),
              guest: H('guest', '10.0.1.50', 24, '10.0.1.1'),
              jump01: SRV('jump01', '10.0.2.10', 24, '10.0.2.1', { 22: 'ssh', 23: 'telnet' }),
              r1: fw, sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]), sw2: SW2('sw2')
            },
            links: [
              L('ops01', 'eth0', 'sw1', 'p1'), L('guest', 'eth0', 'sw1', 'p2'), L('r1', 'eth0', 'sw1', 'p3'),
              L('jump01', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'reachable', a: 'ops01', b: 'jump01', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'guest', dst: '10.0.2.10', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'ops01', dst: '10.0.2.10', proto: 'tcp', dport: 23 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip access-list extended ADMIN-IN'],
          ['r1', 'no 10'], ['r1', 'no 20'],
          ['r1', '10 permit tcp host 10.0.1.10 host 10.0.2.10 eq 22'],
          ['r1', '20 deny ip any any'], ['r1', 'end']
        ]
      },

      {
        id: 'ccnp-sec-contractor-containment',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        v1Domain: '1.0 Security Concepts',
        concentration: '350-701 SCOR',
        title: 'Contain active credential brute-force without service outage',
        story: 'Threat telemetry flagged automated SSH credential stuffing from 198.51.100.200 against bastion jump01. The current edge policy permits SSH from any IP. Contain the attacker precisely while preserving operations SSH and public HTTPS to web01.',
        objective: 'Update INCIDENT-IN on r1 so 198.51.100.200 is denied TCP/22 to jump01, ops01 (10.0.1.0/24) retains SSH to jump01, and public HTTPS (443) to web01 remains reachable.',
        ticket: {
          id: 'CCNP-SEC-002',
          from: 'SOC · Active Threat Containment',
          priority: 'P1',
          symptom: 'External source 198.51.100.200 repeatedly probes SSH on jump01.'
        },
        diagnose: {
          q: 'Which containment policy neutralizes the confirmed attacker without causing a collateral outage to public web users or ops?',
          options: [
            'Deny 198.51.100.200 to jump01 TCP/22 first, permit 10.0.1.0/24 SSH, permit HTTPS to web01, and deny other IP traffic',
            'Drop all traffic entering the public interface',
            'Allow SSH from any source and rotate the router hostname'
          ],
          answer: 0,
          because: 'Targeted containment blocks the confirmed threat vector while preserving approved administrative channels and public services.'
        },
        console: 'r1',
        hints: [
          'Inspect `show access-lists INCIDENT-IN` on r1.',
          'Replace rules 10..30: deny attacker host 198.51.100.200 to jump01 22, permit 10.0.1.0/24 to jump01 22, permit any to web01 443, deny ip any any.',
          'Verify attacker SSH is blocked while ops01 SSH and attacker HTTPS succeed.'
        ],
        build: () => {
          const fw = R('r1', 'router', { eth0: iface('10.0.1.1', 24, { accessGroups: { in: 'INCIDENT-IN' } }), eth1: iface('10.0.2.1', 24), eth2: iface('198.51.100.1', 24, { accessGroups: { in: 'INCIDENT-IN' } }) });
          fw.acls = [
            { aclName: 'INCIDENT-IN', seq: 10, action: 'allow', proto: 'tcp', src: null, srcWildcard: null, dst: ip('10.0.2.10'), dstWildcard: 0, dport: 22 },
            { aclName: 'INCIDENT-IN', seq: 20, action: 'allow', proto: 'tcp', src: null, srcWildcard: null, dst: ip('10.0.2.20'), dstWildcard: 0, dport: 443 },
            { aclName: 'INCIDENT-IN', seq: 30, action: 'deny', proto: 'ip', src: null, srcWildcard: null, dst: null, dstWildcard: null }
          ];
          return {
            devices: {
              ops01: H('ops01', '10.0.1.10', 24, '10.0.1.1'),
              jump01: SRV('jump01', '10.0.2.10', 24, '10.0.2.1', { 22: 'ssh' }),
              web01: SRV('web01', '10.0.2.20', 24, '10.0.2.1', { 443: 'https' }),
              attacker: H('attacker', '198.51.100.200', 24, '198.51.100.1'),
              r1: fw,
              sw1: SW2('sw1'),
              sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
              sw3: SW2('sw3')
            },
            links: [
              L('ops01', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('jump01', 'eth0', 'sw2', 'p1'), L('web01', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3'),
              L('attacker', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
            ]
          };
        },
        success: [
          { type: 'acl_blocks', src: 'attacker', dst: '10.0.2.10', proto: 'tcp', dport: 22 },
          { type: 'reachable', a: 'ops01', b: 'jump01', proto: 'tcp', dport: 22 },
          { type: 'reachable', a: 'attacker', b: 'web01', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip access-list extended INCIDENT-IN'],
          ['r1', 'no 10'], ['r1', 'no 20'], ['r1', 'no 30'],
          ['r1', '10 deny tcp host 198.51.100.200 host 10.0.2.10 eq 22'],
          ['r1', '20 permit tcp 10.0.1.0 0.0.0.255 host 10.0.2.10 eq 22'],
          ['r1', '30 permit tcp any host 10.0.2.20 eq 443'],
          ['r1', '40 deny ip any any'], ['r1', 'end']
        ]
      },

      {
        id: 'ccnp-sec-asa-object-group-policy',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '300-710 SNCF',
        title: 'Build modular ASA object-group firewall policy',
        story: 'Perimeter ASA firewall guards partner portal 10.20.0.10. Only approved partner subnet 203.0.113.0/28 may access HTTPS (443) and diagnostic ICMP; guest hosts (203.0.113.50) and non-HTTPS ports (22, 80) must be blocked.',
        objective: 'Configure ASA nameifs (outside/0 on eth0, inside/100 on eth1), create object-groups APPROVED_PARTNERS, PORTAL_SERVERS, and PORTAL_TCP, apply PARTNER_IN inbound on outside, and save.',
        ticket: {
          id: 'CCNP-SEC-003',
          from: 'Perimeter Firewalls · SNCF Ops',
          priority: 'P1',
          symptom: 'Partner firewall lacks named security zones and modular object-group access policy.'
        },
        diagnose: {
          q: 'Why does firewall security policy group addresses and ports into reusable object-groups?',
          options: [
            'Centralizing hosts and services in object-groups keeps ordered ACLs concise, consistent, and auditable',
            'Object-groups automatically disable stateful packet inspection',
            'ASA ignores ACL sequence numbers when object-groups are defined'
          ],
          answer: 0,
          because: 'Object-groups let operators add or retire partner subnets and server members in one place without duplicating firewall ACL entries.'
        },
        console: 'asa',
        hints: [
          'Set eth0 `nameif outside` / `security-level 0` and eth1 `nameif inside` / `security-level 100`.',
          'Create `object-group network APPROVED_PARTNERS` (`203.0.113.0 255.255.255.240`), `PORTAL_SERVERS` (`host 10.20.0.10`), and `object-group service PORTAL_TCP` (`service-object tcp destination eq 443`).',
          'Build `PARTNER_IN` permitting tcp between the groups with `PORTAL_TCP` plus diagnostic `icmp any any`, then attach `in interface outside`.'
        ],
        build: () => ({
          devices: {
            partner: H('partner', '203.0.113.10', 24, '203.0.113.1'),
            guest: H('guest', '203.0.113.50', 24, '203.0.113.1'),
            portal: SRV('portal', '10.20.0.10', 24, '10.20.0.1', { 443: 'https', 80: 'http', 22: 'ssh' }),
            asa: Object.assign(R('asa', 'firewall', { eth0: iface('203.0.113.1', 24), eth1: iface('10.20.0.1', 24) }), { firewallOS: 'asa' }),
            sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw2: SW2('sw2')
          },
          links: [
            L('partner', 'eth0', 'sw1', 'p1'), L('guest', 'eth0', 'sw1', 'p2'), L('asa', 'eth0', 'sw1', 'p3'),
            L('portal', 'eth0', 'sw2', 'p1'), L('asa', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'reachable', a: 'partner', b: 'portal' },
          { type: 'acl_blocks', src: 'guest', dst: 'portal', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'partner', dst: 'portal', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'partner', dst: 'portal', proto: 'tcp', dport: 80 }
        ],
        solution: [
          ['asa', 'enable'], ['asa', 'configure terminal'],
          ['asa', 'interface eth0'], ['asa', 'nameif outside'], ['asa', 'security-level 0'], ['asa', 'exit'],
          ['asa', 'interface eth1'], ['asa', 'nameif inside'], ['asa', 'security-level 100'], ['asa', 'exit'],
          ['asa', 'object-group network APPROVED_PARTNERS'], ['asa', 'network-object 203.0.113.0 255.255.255.240'], ['asa', 'exit'],
          ['asa', 'object-group network PORTAL_SERVERS'], ['asa', 'network-object host 10.20.0.10'], ['asa', 'exit'],
          ['asa', 'object-group service PORTAL_TCP'], ['asa', 'service-object tcp destination eq 443'], ['asa', 'exit'],
          ['asa', 'access-list PARTNER_IN line 10 extended permit tcp object-group APPROVED_PARTNERS object-group PORTAL_SERVERS object-group PORTAL_TCP'],
          ['asa', 'access-list PARTNER_IN line 20 extended permit icmp any any'],
          ['asa', 'access-group PARTNER_IN in interface outside'], ['asa', 'end'], ['asa', 'write memory']
        ]
      },

      {
        id: 'ccnp-sec-snort3-inline-ips',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '300-710 SNCF',
        title: 'Deploy Snort 3 inline IPS drop rule against HTTP exploit',
        story: 'Cisco Secure Firewall Threat Defense runs Snort 3 inline sensor snort1 in passive IDS detection mode. Unencrypted HTTP exploit probes against TCP/80 are reaching app unblocked, while legitimate HTTPS (443) must continue flowing.',
        objective: 'Create Snort 3 drop rule SID 1000101 for `tcp 80`, switch snort1 into inline prevention mode (`snort mode ips`), validate configuration (`snort -T`), and confirm HTTP/80 is blocked while HTTPS/443 passes.',
        ticket: {
          id: 'CCNP-SEC-004',
          from: 'NGFW / IPS Ops · 300-710 SNCF',
          priority: 'P1',
          symptom: 'Snort sensor logs exploit traffic on port 80 without preventing packet delivery.'
        },
        diagnose: {
          q: 'Why must Snort 3 be switched from IDS mode to IPS mode in addition to adding a `drop` rule?',
          options: [
            'In IDS (passive) mode, drop rules only emit alerts; inline IPS mode actively drops matched packets in the forwarding path',
            'IDS mode inspects HTTPS payloads without certificates',
            'Drop rules automatically delete interface IP addresses in IDS mode'
          ],
          answer: 0,
          because: 'Snort in IDS mode observes and alerts passively; active inline blocking requires IPS mode alongside a matching enabled drop rule.'
        },
        console: 'snort1',
        hints: [
          'Run `show snort status` and `show snort rules` on snort1.',
          'Add rule: `snort rule add 1000101 tcp 80 drop HTTP SQLi Block`.',
          'Switch mode with `snort mode ips` and validate with `snort test`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.10.1.10', 24, '10.10.1.1'),
            app: SRV('app', '10.10.2.10', 24, '10.10.2.1', { 80: 'http', 443: 'https' }),
            snort1: {
              id: 'snort1',
              kind: 'router',
              brand: 'snort3',
              displayType: 'Snort 3 IDS/IPS',
              ifaces: { eth0: iface('10.10.1.1', 24), eth1: iface('10.10.2.1', 24) },
              routes: [],
              acls: [],
              snort3: { enabled: true, mode: 'ids', rules: [], alerts: [] }
            }
          },
          links: [
            L('h1', 'eth0', 'snort1', 'eth0'),
            L('snort1', 'eth1', 'app', 'eth0')
          ]
        }),
        success: [
          { type: 'not_reachable', a: 'h1', b: 'app', proto: 'tcp', dport: 80 },
          { type: 'reachable', a: 'h1', b: 'app', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['snort1', 'snort rule add 1000101 tcp 80 drop HTTP SQLi Block'],
          ['snort1', 'snort mode ips'],
          ['snort1', 'snort test'],
          ['snort1', 'show snort status']
        ]
      },

      {
        id: 'ccnp-sec-svpn-psk-tunnel',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '350-701 SCOR',
        title: 'Troubleshoot site-to-site VPN key mismatch & steering route',
        story: 'Branch gateway r2 awaits HQ peering using pre-shared key SVPN-P2S-8842. A hurried maintenance change on r1 configured a mismatched tunnel key and omitted the branch LAN tunnel route, keeping the site-to-site VPN down.',
        objective: 'Correct r1 Tunnel0 key to SVPN-P2S-8842, add static route 10.2.0.0/24 via dev Tunnel0, and confirm tunnel establishment plus h1-to-srv reachability.',
        ticket: {
          id: 'CCNP-SEC-005',
          from: 'VPN Engineering · 350-701 SCOR',
          priority: 'P1',
          symptom: 'Underlay IP connectivity works across ISP, yet encrypted tunnel never establishes and branch LAN is unreachable.'
        },
        diagnose: {
          q: 'When underlay peering IPs are mutually reachable, what causes an authenticated GRE/IPsec tunnel to stay DOWN?',
          options: [
            'Mismatched pre-shared key or missing tunnel traffic-selection route between endpoints',
            'Different internal switch MAC addresses on the two LANs',
            'HTTPS running on TCP port 443 on the branch server'
          ],
          answer: 0,
          because: 'Both gateways must mirror local/remote endpoints, match authentication credentials, and steer private subnets into the tunnel interface.'
        },
        console: 'r1',
        hints: ["Inspect `show crypto isakmp sa` and `show ip route` on r1.", "Set the matching key with `crypto isakmp key SVPN-P2S-8842 address 198.51.100.1`.", "Route the branch LAN with `ip route 10.2.0.0 255.255.255.0 Tunnel0`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '10.2.0.10', 24, '10.2.0.1', { 443: 'https' }),
            r1: R('r1', 'router', {
              eth0: iface('10.1.0.1', 24),
              eth1: iface('203.0.113.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), key: 'WRONG-OLD-KEY', remote: { net: ip('10.2.0.0'), prefix: 24 } }
            }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
            r2: R('r2', 'router', {
              eth0: iface('10.2.0.1', 24),
              eth1: iface('198.51.100.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), key: 'SVPN-P2S-8842', remote: { net: ip('10.1.0.0'), prefix: 24 } }
            }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]),
            isp: R('isp', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2'),
            L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1')
          ]
        }),
        success: [
          { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "crypto isakmp key SVPN-P2S-8842 address 198.51.100.1"],
      ['r1', "ip route 10.2.0.0 255.255.255.0 Tunnel0"],
      ['r1', "end"],
      ['h1', "ping srv"]
    ]
      },

      {
        id: 'ccnp-sec-svpn-pki-trust',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '350-701 SCOR',
        title: 'Restore certificate trust anchor for IKEv2/PKI VPN',
        story: 'Headquarters migrated site-to-site VPN authentication from static PSK to X.509 certificates signed by SecOps-RootCA. Branch gateway r2 trusts the CA, but HQ router r1 fails peer verification because it has no trustpoint anchor.',
        objective: 'Install trust anchor SecOps-RootCA on r1 (`crypto pki trustpoint SecOps-RootCA`, then `crypto pki authenticate SecOps-RootCA`) and verify valid certificate trust, tunnel up state, and end-to-end reachability.',
        ticket: {
          id: 'CCNP-SEC-006',
          from: 'PKI & VPN · 350-701 SCOR',
          priority: 'P1',
          symptom: 'IKE certificate validation fails on HQ gateway despite valid, non-expired peer certificates.'
        },
        diagnose: {
          q: 'Both peer certificates are valid and issued by SecOps-RootCA. Why does authentication fail on r1?',
          options: [
            'r1 lacks SecOps-RootCA in its trusted CA list and rejects the peer certificate chain',
            'Certificates cannot be used across routed ISP links',
            'Pre-shared keys must still match when PKI fails'
          ],
          answer: 0,
          because: 'Mutual PKI authentication requires each peer to hold a valid local certificate AND explicitly trust the root/issuing CA of its remote peer.'
        },
        console: 'r1',
        hints: ["Check `show crypto pki trustpoints` and `show crypto isakmp sa` on r1.", "Establish trust: `crypto pki trustpoint SecOps-RootCA`, `exit`, then `crypto pki authenticate SecOps-RootCA`.", "Re-run `show crypto isakmp sa` and ping `srv` from `h1`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '10.2.0.10', 24, '10.2.0.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', {
                eth0: iface('10.1.0.1', 24), eth1: iface('203.0.113.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), remote: { net: ip('10.2.0.0'), prefix: 24 } }
              }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
              cert: { issuer: 'SecOps-RootCA', valid: true },
              trustedCAs: []
            },
            r2: {
              ...R('r2', 'router', {
                eth0: iface('10.2.0.1', 24), eth1: iface('198.51.100.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), remote: { net: ip('10.1.0.0'), prefix: 24 } }
              }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]),
              cert: { issuer: 'SecOps-RootCA', valid: true },
              trustedCAs: ['SecOps-RootCA']
            },
            isp: R('isp', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2'),
            L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1')
          ]
        }),
        success: [
          { type: 'cert_valid', dev: 'r2', peer: 'r1' },
          { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "crypto pki trustpoint SecOps-RootCA"],
      ['r1', "enrollment terminal"],
      ['r1', "exit"],
      ['r1', "crypto pki authenticate SecOps-RootCA"],
      ['r1', "end"]
    ]
      },

      {
        id: 'ccnp-sec-cloud-dmz-nat',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 3.0 Cloud Security',
        domain: '3.0 Cloud Security',
        v1Domain: '3.0 Securing the Cloud',
        concentration: '300-710 SNCF',
        title: 'Publish cloud microservice via hardened ASA static PAT',
        story: 'A cloud-edge ASA gateway fronts internal Kubernetes ingress 10.20.0.10. External users must reach HTTPS (443) via public EIP 198.51.100.10 while insecure SSH (22) and plaintext HTTP (80) stay strictly blocked.',
        objective: 'Configure ASA outside/inside nameifs, apply OUTSIDE_IN ACL permitting only TCP/443, create static PAT for object CLOUD-API (10.20.0.10), and verify port forwarding while TCP/22 & 80 remain blocked.',
        ticket: {
          id: 'CCNP-SEC-007',
          from: 'Cloud Edge Security · DMZ Ingress',
          priority: 'P1',
          symptom: 'Public API endpoint 198.51.100.10 fails to forward HTTPS to backend workload 10.20.0.10.'
        },
        diagnose: {
          q: 'Which two ASA configurations must agree to expose only TCP/443 on a public interface IP?',
          options: [
            'An inbound ACL on outside permitting TCP/443 AND object NAT static PAT mapping outside port 443 to inside 10.20.0.10:443',
            'Setting outside security-level 100 and inside security-level 0',
            'Permitting IP any any with no NAT translation'
          ],
          answer: 0,
          because: 'ASA enforces both security policy (inbound ACL) and translation (static PAT object NAT) to isolate cloud workloads behind one public IP.'
        },
        console: 'asa',
        hints: [
          'Assign eth0 `nameif outside` / `security-level 0` and eth1 `nameif inside` / `security-level 100`.',
          'Permit only TCP/443 to `host 198.51.100.10` in `OUTSIDE_IN` applied `in interface outside`.',
          'Configure `object network CLOUD-API`, `host 10.20.0.10`, `nat (inside,outside) static interface service tcp 443 443`.'
        ],
        build: () => ({
          devices: {
            remote: H('remote', '198.51.100.50', 24, '198.51.100.10'),
            api: SRV('api', '10.20.0.10', 24, '10.20.0.1', { 443: 'https', 80: 'http', 22: 'ssh' }),
            asa: Object.assign(R('asa', 'firewall', { eth0: iface('198.51.100.10', 24), eth1: iface('10.20.0.1', 24) }), { firewallOS: 'asa' }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('remote', 'eth0', 'sw1', 'p1'), L('asa', 'eth0', 'sw1', 'p2'),
            L('api', 'eth0', 'sw2', 'p1'), L('asa', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'port_forward', from: 'remote', public: '198.51.100.10', dport: 443, server: 'api', proto: 'tcp' },
          { type: 'acl_blocks', src: 'remote', dst: '198.51.100.10', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'remote', dst: '198.51.100.10', proto: 'tcp', dport: 80 }
        ],
        solution: [
          ['asa', 'enable'], ['asa', 'configure terminal'],
          ['asa', 'interface eth0'], ['asa', 'nameif outside'], ['asa', 'security-level 0'], ['asa', 'exit'],
          ['asa', 'interface eth1'], ['asa', 'nameif inside'], ['asa', 'security-level 100'], ['asa', 'exit'],
          ['asa', 'access-list OUTSIDE_IN extended permit tcp any host 198.51.100.10 eq 443'],
          ['asa', 'access-group OUTSIDE_IN in interface outside'],
          ['asa', 'object network CLOUD-API'], ['asa', 'host 10.20.0.10'],
          ['asa', 'nat (inside,outside) static interface service tcp 443 443'], ['asa', 'end']
        ]
      },

      {
        id: 'ccnp-sec-cloud-bgp-leak',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 3.0 Cloud Security',
        domain: '3.0 Cloud Security',
        v1Domain: '3.0 Securing the Cloud',
        concentration: '350-701 SCOR',
        title: 'Prevent internal workload route leak to cloud transit peer',
        story: 'A hybrid-cloud gateway leaks private internal workload prefix 10.10.0.0/24 across its eBGP peering into public cloud transit AS 64500. Restrict BGP advertisements strictly to public service block 198.51.100.0/24.',
        objective: 'Configure outbound prefix-list CLOUD-OUT on edge permitting 198.51.100.0/24 and denying 10.10.0.0/24, plus inbound TRANSIT-IN on cloud_gw permitting 198.51.100.0/24, confirming private subnet isolation.',
        ticket: {
          id: 'CCNP-SEC-008',
          from: 'Cloud Network Security · Routing Boundary',
          priority: 'P1',
          symptom: 'Cloud transit peer receives RFC 1918 workload block 10.10.0.0/24 over eBGP.'
        },
        diagnose: {
          q: 'Why is filtering private NLRI via BGP prefix-lists critical at hybrid cloud boundaries?',
          options: [
            'It prevents internal workload topology exposure and unauthorized asymmetric transit across shared cloud backbones',
            'Prefix-lists encrypt all BGP TCP/179 packets with AES-256',
            'Denying 10.10.0.0/24 deletes internal interface addresses on edge'
          ],
          answer: 0,
          because: 'Strict ingress/egress BGP route filtering prevents RFC 1918 leaks and routing hijacks between private datacenters and cloud transit ASNs.'
        },
        console: 'edge',
        hints: ["Check `show ip bgp` on cloud_gw to confirm 10.10.0.0/24 is leaked.", "On edge create `CLOUD-OUT` with `ip prefix-list` (permit `198.51.100.0/24`, deny `10.10.0.0/24`) and, under `router bgp 65010`, apply it outbound to `203.0.113.1`.", "On cloud_gw create `TRANSIT-IN` permitting `198.51.100.0/24` and, under `router bgp 64500`, apply it inbound from `203.0.113.2`."],
        build: () => ({
          devices: {
            workload: H('workload', '10.10.0.10', 24, '10.10.0.1'),
            saas: SRV('saas', '198.51.100.10', 24, '198.51.100.1', { 443: 'https' }),
            remote: SRV('remote', '192.0.2.10', 24, '192.0.2.1', { 443: 'https' }),
            edge: Object.assign(R('edge', 'router', { eth0: iface('10.10.0.1', 24), eth1: iface('203.0.113.2', 30), eth2: iface('198.51.100.1', 24) }), {
              bgp: { asn: 65010, neighbors: [{ ip: ip('203.0.113.1'), remoteAs: 64500 }], networks: ['10.10.0.0/24', '198.51.100.0/24'], prefixLists: {} }
            }),
            cloud_gw: Object.assign(R('cloud_gw', 'router', { eth0: iface('203.0.113.1', 30), eth1: iface('192.0.2.1', 24) }, [{ dest: ip('10.10.0.0'), mask: 24, via: ip('203.0.113.2') }]), {
              bgp: { asn: 64500, neighbors: [{ ip: ip('203.0.113.2'), remoteAs: 65010 }], networks: ['192.0.2.0/24'], prefixLists: {} }
            })
          },
          links: [
            L('workload', 'eth0', 'edge', 'eth0'), L('edge', 'eth1', 'cloud_gw', 'eth0'),
            L('edge', 'eth2', 'saas', 'eth0'), L('cloud_gw', 'eth1', 'remote', 'eth0')
          ]
        }),
        success: [
          { type: 'bgp_session', dev: 'edge', peer: 'cloud_gw' },
          { type: 'bgp_route', dev: 'edge', cidr: '192.0.2.0/24' },
          { type: 'bgp_route', dev: 'cloud_gw', cidr: '198.51.100.0/24' },
          { type: 'bgp_route_absent', dev: 'cloud_gw', cidr: '10.10.0.0/24' },
          { type: 'reachable', a: 'workload', b: 'remote' }
        ],
        solution: [
      ['edge', "enable"],
      ['edge', "configure terminal"],
      ['edge', "ip prefix-list CLOUD-OUT seq 5 permit 198.51.100.0/24"],
      ['edge', "ip prefix-list CLOUD-OUT seq 10 deny 10.10.0.0/24"],
      ['edge', "router bgp 65010"],
      ['edge', "neighbor 203.0.113.1 prefix-list CLOUD-OUT out"],
      ['edge', "end"],
      ['cloud_gw', "enable"],
      ['cloud_gw', "configure terminal"],
      ['cloud_gw', "ip prefix-list TRANSIT-IN seq 5 permit 198.51.100.0/24"],
      ['cloud_gw', "router bgp 64500"],
      ['cloud_gw', "neighbor 203.0.113.2 prefix-list TRANSIT-IN in"],
      ['cloud_gw', "end"]
    ]
      },

      {
        id: 'ccnp-sec-sse-egress-content',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 4.0 Secure Service Edge (SSE)',
        domain: '4.0 Secure Service Edge (SSE)',
        v1Domain: '4.0 Content Security',
        concentration: '350-701 SCOR',
        title: 'Enforce SSE DNS security & HTTPS-only web egress',
        story: 'Branch client h1 still queries an unmonitored stale DNS IP (10.10.20.99) instead of approved SSE/Umbrella DNS resolver 10.10.20.53, and branch router r1 still allows cleartext HTTP (80) directly toward the SWG gateway.',
        objective: 'Point h1 resolver to 10.10.20.53 (`swg.sse.local`), apply extended ACL `SSE-EGRESS` inbound on r1 eth0 permitting HTTPS (443) and blocking HTTP (80) toward 10.10.20.10, and verify both name resolution and encrypted web access.',
        ticket: {
          id: 'CCNP-SEC-009',
          from: 'Secure Service Edge · Content Filtering',
          priority: 'P2',
          symptom: 'Workstation fails DNS security resolution for swg.sse.local and plaintext HTTP bypasses TLS policy.'
        },
        diagnose: {
          q: 'How do DNS-layer security and egress web inspection complement each other in an SSE architecture?',
          options: [
            'DNS security blocks malicious domains pre-connection while SWG/TLS policy enforces encrypted HTTPS-only web inspection',
            'Blocking TCP/80 automatically encrypts DNS over BGP',
            'SSE relies on open plaintext HTTP ports to speed up TLS scanning'
          ],
          answer: 0,
          because: 'SSE pairs recursive DNS security enforcement (blocking C2/phishing domains early) with Secure Web Gateway HTTP/HTTPS egress controls.'
        },
        console: 'h1',
        hints: [
          'On h1 update resolver with `resolvectl dns eth0 10.10.20.53` and test `dig swg.sse.local`.',
          'On r1 build `SSE-EGRESS`: permit `tcp 10.10.10.0 0.0.0.255 host 10.10.20.10 eq 443`, deny `tcp 10.10.10.0 0.0.0.255 host 10.10.20.10 eq 80`, permit `ip any any`.',
          'Apply `ip access-group SSE-EGRESS in` on r1 eth0.'
        ],
        build: () => ({
          devices: {
            h1: Object.assign(H('h1', '10.10.10.10', 24, '10.10.10.1'), { resolver: ip('10.10.20.99') }),
            swg: SRV('swg', '10.10.20.10', 24, '10.10.20.1', { 443: 'https', 80: 'http' }),
            dns_sec: Object.assign(SRV('dns_sec', '10.10.20.53', 24, '10.10.20.1', { 53: 'dns' }), {
              dns: { 'swg.sse.local': ip('10.10.20.10') }
            }),
            r1: R('r1', 'router', { eth0: iface('10.10.10.1', 24), eth1: iface('10.10.20.1', 24) }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('swg', 'eth0', 'sw2', 'p1'), L('dns_sec', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3')
          ]
        }),
        success: [
          { type: 'resolves', dev: 'h1', name: 'swg.sse.local', ip: '10.10.20.10' },
          { type: 'reachable', a: 'h1', b: 'swg', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'h1', dst: '10.10.20.10', proto: 'tcp', dport: 80 }
        ],
        solution: [
          ['h1', 'resolvectl dns eth0 10.10.20.53'],
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended SSE-EGRESS'],
          ['r1', '10 permit tcp 10.10.10.0 0.0.0.255 host 10.10.20.10 eq 443'],
          ['r1', '20 deny tcp 10.10.10.0 0.0.0.255 host 10.10.20.10 eq 80'],
          ['r1', '30 permit ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group SSE-EGRESS in'], ['r1', 'end']
        ]
      },

      {
        id: 'ccnp-sec-endpoint-ips-syslog',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 5.0 Endpoint Protection and Detection',
        domain: '5.0 Endpoint Protection and Detection',
        v1Domain: '5.0 Endpoint Protection and Detection',
        concentration: '300-710 SNCF',
        title: 'Contain endpoint lateral SMB spread & forward SIEM telemetry',
        story: 'An endpoint NAC port triggered err-disable after rogue hardware plugged into sw1/p1, while lateral SMB (445) traffic from endpoints still crosses passive Snort sensor snort1 toward srv. Recover the approved workstation port, block lateral SMB via Snort 3 inline IPS, and forward r1 Syslog alerts to SIEM 10.30.2.50.',
        objective: 'Recover sw1 p1 (`no shutdown`), add Snort 3 drop rule SID 1000445 (`tcp 445`) in `ips` mode on snort1, point r1 `logging host` to 10.30.2.50 (`logging trap informational`), and verify SMB is blocked while HTTPS reaches srv.',
        ticket: {
          id: 'CCNP-SEC-010',
          from: 'EDR / XDR & Access Containment',
          priority: 'P1',
          symptom: 'Workstation isolated in err-disabled, lateral SMB/445 unblocked on Snort sensor, and SIEM lacks router telemetry.'
        },
        diagnose: {
          q: 'Why combine L2 port-security recovery, Snort 3 inline SMB prevention, and centralized SIEM syslog forwarding?',
          options: [
            'Defense-in-depth stops rogue L2 access, blocks lateral exploit protocols inline, and streams immutable evidence to SIEM/XDR',
            'Disabling port-security removes the need for IPS signatures',
            'SIEM syslog automatically repairs err-disabled switch interfaces'
          ],
          answer: 0,
          because: 'Coordinating endpoint port control, inline IPS lateral-movement blocking, and centralized telemetry delivers complete containment and detection visibility.'
        },
        console: 'sw1',
        hints: [
          'Recover sw1/p1 with `interface p1` -> `no shutdown`.',
          'On r1 configure `logging host 10.30.2.50` and `logging trap informational`.',
          'On snort1 run `snort rule add 1000445 tcp 445 drop SMB Lateral Spread` and `snort mode ips`.'
        ],
        build: () => {
          const h1 = H('h1', '10.30.1.10', 24, '10.30.1.1');
          h1.mac = '02:00:00:00:30:10';
          const sw1 = SW2('sw1');
          sw1.ifaces.p1.portSecurity = { enabled: true, maximum: 1, sticky: true, violation: 'shutdown', secureMacs: [h1.mac], stickyMacs: [h1.mac], violations: 1 };
          sw1.ifaces.p1.errDisabled = true;
          return {
            devices: {
              h1, sw1, sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
              r1: R('r1', 'router', { eth0: iface('10.30.1.1', 24), eth1: iface('10.30.12.1', 30) }),
              snort1: {
                id: 'snort1', kind: 'router', brand: 'snort3', displayType: 'Snort 3 IDS/IPS',
                ifaces: { eth0: iface('10.30.12.2', 30), eth1: iface('10.30.2.1', 24) },
                routes: [{ dest: ip('10.30.1.0'), mask: 24, via: ip('10.30.12.1') }],
                acls: [], snort3: { enabled: true, mode: 'ids', rules: [], alerts: [] }
              },
              srv: SRV('srv', '10.30.2.10', 24, '10.30.2.1', { 445: 'smb', 443: 'https' }),
              siem: Object.assign(SRV('siem', '10.30.2.50', 24, '10.30.2.1', { 514: 'syslog' }), { syslogCollector: true })
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('r1', 'eth1', 'snort1', 'eth0'),
              L('snort1', 'eth1', 'sw2', 'p1'), L('srv', 'eth0', 'sw2', 'p2'),
              L('siem', 'eth0', 'sw2', 'p3')
            ]
          };
        },
        success: [
          { type: 'mac_entry', dev: 'sw1', device: 'h1', vlan: 1, port: 'p1' },
          { type: 'not_reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 445 },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 },
          { type: 'syslog_received', collector: 'siem', source: 'r1' }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'interface p1'], ['sw1', 'no shutdown'], ['sw1', 'end'],
          ['snort1', 'snort rule add 1000445 tcp 445 drop SMB Lateral Spread'],
          ['snort1', 'snort mode ips'],
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip route 10.30.2.0 255.255.255.0 10.30.12.2'],
          ['r1', 'logging host 10.30.2.50'], ['r1', 'logging trap informational'], ['r1', 'end'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-sec-nac-vlan-isolation',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 6.0 Network Access, Visibility, and Enforcement',
        domain: '6.0 Network Access, Visibility, and Enforcement',
        v1Domain: '6.0 Secure Network Access, Visibility, and Enforcement',
        concentration: '350-701 SCOR',
        title: 'Enforce campus NAC micro-segmentation across trunk VLANs',
        story: 'Post-remediation NAC assigned authenticated endpoint h1 onto quarantine VLAN 99 alongside guest devices, and the inter-switch trunk only allows VLAN 99. Re-admit h1 to secure corporate VLAN 20 and extend VLAN 20 across the trunk while keeping guest isolated in VLAN 99.',
        objective: 'Ensure VLAN 20 exists on sw1 and sw2, assign sw1 p1 to access VLAN 20, permit VLANs 20 and 99 on trunk sw1/p2 and sw2/p1, and verify h1 reaches srv while guest stays isolated.',
        ticket: {
          id: 'CCNP-SEC-011',
          from: 'ISE / Campus NAC · Segmentation',
          priority: 'P2',
          symptom: 'Compliant workstation remains trapped in quarantine VLAN 99 while VLAN 20 is pruned from the uplink.'
        },
        diagnose: {
          q: 'Why must guest remain in VLAN 99 while moving h1 and adding VLAN 20 to the trunk allow-list?',
          options: [
            'L2 VLAN segmentation isolates untrusted guest ports in a separate broadcast domain from authenticated VLAN 20 resources',
            'Placing guest and corporate endpoints in VLAN 20 increases IPS inspection accuracy',
            'Disabling 802.1Q trunking merges all VLANs securely'
          ],
          answer: 0,
          because: '802.1X/NAC dynamically assigns compliant endpoints into authorized VLANs while isolating unauthenticated/guest traffic inside restricted VLANs.'
        },
        console: 'sw1',
        hints: [
          'Create `vlan 20` on sw1 if missing and set `sw1/p1` to `switchport access vlan 20`.',
          'On trunks `sw1/p2` and `sw2/p1` set `switchport trunk allowed vlan 20,99`.',
          'Confirm `h1` reaches `srv` while `guest` cannot.'
        ],
        build: () => {
          const sw1 = SW('sw1', [{ n: 'p1', v: 99 }, { n: 'p2', mode: 'trunk', allowedVlans: [99] }, { n: 'p3', v: 99 }], { vlans: [1, 99] });
          const sw2 = SW('sw2', [{ n: 'p1', mode: 'trunk', allowedVlans: [99] }, { n: 'p2', v: 20 }], { vlans: [1, 20, 99] });
          return {
            devices: {
              h1: H('h1', '10.20.20.10', 24),
              guest: H('guest', '10.20.20.99', 24),
              srv: SRV('srv', '10.20.20.20', 24, null, { 443: 'https' }),
              sw1, sw2
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('guest', 'eth0', 'sw1', 'p3'),
              L('sw1', 'p2', 'sw2', 'p1'), L('srv', 'eth0', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'reachable', a: 'h1', b: 'srv' },
          { type: 'not_reachable', a: 'guest', b: 'srv' }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'vlan 20'], ['sw1', 'exit'],
          ['sw1', 'interface p1'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 20'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'switchport mode trunk'], ['sw1', 'switchport trunk allowed vlan 20,99'], ['sw1', 'end'],
          ['sw2', 'enable'], ['sw2', 'configure terminal'],
          ['sw2', 'interface p1'], ['sw2', 'switchport mode trunk'], ['sw2', 'switchport trunk allowed vlan 20,99'], ['sw2', 'end']
        ]
      },

      {
        id: 'ccnp-sec-flow-visibility-audit',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 6.0 Network Access, Visibility, and Enforcement',
        domain: '6.0 Network Access, Visibility, and Enforcement',
        v1Domain: '6.0 Secure Network Access, Visibility, and Enforcement',
        concentration: '350-701 SCOR',
        title: 'Audit enforcement via flow telemetry & SOC syslog',
        story: 'Security governance requires runtime verification—not just static config review—that border router r1 permits HTTPS (443) to DMZ srv, drops Telnet (23), and exports security audit logs to SOC collector 10.0.2.50.',
        objective: 'Configure r1 `logging host 10.0.2.50` (`logging trap informational`), generate test HTTPS (`443`) and Telnet (`23`) probes from h1 to srv, and prove both FORWARD and DENY actions appear in r1 connection flow logs.',
        ticket: {
          id: 'CCNP-SEC-012',
          from: 'Compliance Audit · Visibility & Telemetry',
          priority: 'P2',
          symptom: 'SOC collector lacks router audit events and quarterly compliance demands flow-log proof of HTTPS permit and Telnet deny.'
        },
        diagnose: {
          q: 'Why must flow logs be generated by live traffic tests alongside syslog forwarding?',
          options: [
            'Per-device flow logs prove actual runtime enforcement (FORWARD vs DENY) while syslog preserves audit trail centrally',
            'Static ACL configuration alone guarantees packets traverse the right interface',
            'Show flows disables ACL evaluation during audits'
          ],
          answer: 0,
          because: 'Testing permitted and denied flows while capturing device logs validates real packet enforcement and ships tamper-evident records to the SOC.'
        },
        console: 'r1',
        hints: [
          'On r1 configure `logging host 10.0.2.50` and `logging trap informational`.',
          'From h1 run `ping srv -p tcp --dport 443` and `ping srv -p tcp --dport 23`.',
          'Inspect `show flows` on r1 to verify FORWARD on 443 and DENY on 23.'
        ],
        build: () => {
          const r1 = R('r1', 'router', { eth0: iface('10.0.1.1', 24, { accessGroups: { in: 'DMZ-AUDIT' } }), eth1: iface('10.0.2.1', 24) });
          r1.acls = [
            { aclName: 'DMZ-AUDIT', seq: 10, action: 'allow', proto: 'tcp', src: ip('10.0.1.0'), srcWildcard: ip('0.0.0.255'), dst: ip('10.0.2.10'), dstWildcard: 0, dport: 443 },
            { aclName: 'DMZ-AUDIT', seq: 20, action: 'deny', proto: 'ip', src: null, srcWildcard: null, dst: null, dstWildcard: null }
          ];
          return {
            devices: {
              h1: H('h1', '10.0.1.10', 24, '10.0.1.1'),
              srv: SRV('srv', '10.0.2.10', 24, '10.0.2.1', { 443: 'https', 23: 'telnet' }),
              soc: Object.assign(SRV('soc', '10.0.2.50', 24, '10.0.2.1', { 514: 'syslog' }), { syslogCollector: true }),
              r1,
              sw1: SW2('sw1'),
              sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('srv', 'eth0', 'sw2', 'p1'), L('soc', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3')
            ]
          };
        },
        success: [
          { type: 'flow_log', dev: 'r1', action: 'FORWARD', proto: 'tcp', dport: 443 },
          { type: 'flow_log', dev: 'r1', action: 'DENY', proto: 'tcp', dport: 23 },
          { type: 'syslog_received', collector: 'soc', source: 'r1' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'logging host 10.0.2.50'], ['r1', 'logging trap informational'], ['r1', 'end'],
          ['h1', 'ping srv -p tcp --dport 443'],
          ['h1', 'ping srv -p tcp --dport 23'],
          ['r1', 'show flows']
        ]
      },

      {
        id: 'ccnp-sec-shadowed-acl-outage',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        v1Domain: '1.0 Security Concepts',
        concentration: '350-701 SCOR',
        title: 'Resolve emergency ACL rule-ordering outage shadowing HTTPS',
        story: 'Production Firewall Postmortem Pattern: while patching a legacy vulnerability, an engineer inserted `10 deny tcp 10.15.1.0 0.0.0.255 any` at the top of `PERIMETER-IN`, shadowing `20 permit tcp ... eq 443` and taking down internal customer web portals.',
        objective: 'Reorder `PERIMETER-IN` on r1 eth0 inbound so `10.15.1.0/24` permits TCP/443 to web01 (`10.15.2.10`) before denying Telnet (`23`) and other unapproved ports.',
        ticket: {
          id: 'CCNP-SEC-013',
          from: 'SecOps Change Postmortem · ACL Order',
          priority: 'P1',
          symptom: 'Production HTTPS fails across the core firewall immediately after emergency deny insertion.'
        },
        diagnose: {
          q: 'Why did inserting sequence 10 `deny tcp 10.15.1.0 0.0.0.255 any` break HTTPS even though sequence 20 explicitly permits eq 443?',
          options: [
            'Sequential top-down ACL matching stops at sequence 10 and shadows every permit rule below it',
            'HTTPS uses ICMP instead of TCP',
            'Sequence 20 only matches outbound interfaces'
          ],
          answer: 0,
          because: 'ACLs evaluate lowest sequence first on first-match-wins; broad denies must always be placed below specific permit entries.'
        },
        console: 'r1',
        hints: [
          'Run `show access-lists PERIMETER-IN` on r1.',
          'Delete seq 10 and re-sequence: permit `10.15.1.0/24 -> host 10.15.2.10 eq 443` at seq 10, `20 deny tcp 10.15.1.0 0.0.0.255 host 10.15.2.10 eq 23`, `30 deny ip any any`.'
        ],
        build: () => {
          const r1 = R('r1', 'router', { eth0: iface('10.15.1.1', 24, { accessGroups: { in: 'PERIMETER-IN' } }), eth1: iface('10.15.2.1', 24) });
          r1.acls = [
            { aclName: 'PERIMETER-IN', seq: 10, action: 'deny', proto: 'tcp', src: ip('10.15.1.0'), srcWildcard: ip('0.0.0.255'), dst: null, dstWildcard: null },
            { aclName: 'PERIMETER-IN', seq: 20, action: 'allow', proto: 'tcp', src: ip('10.15.1.0'), srcWildcard: ip('0.0.0.255'), dst: ip('10.15.2.10'), dstWildcard: 0, dport: 443 }
          ];
          return {
            devices: {
              h1: H('h1', '10.15.1.10', 24, '10.15.1.1'),
              web01: SRV('web01', '10.15.2.10', 24, '10.15.2.1', { 443: 'https', 23: 'telnet' }),
              r1,
              sw1: SW2('sw1'),
              sw2: SW2('sw2')
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('web01', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'reachable', a: 'h1', b: 'web01', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'h1', dst: '10.15.2.10', proto: 'tcp', dport: 23 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip access-list extended PERIMETER-IN'],
          ['r1', 'no 10'], ['r1', 'no 20'],
          ['r1', '10 permit tcp 10.15.1.0 0.0.0.255 host 10.15.2.10 eq 443'],
          ['r1', '20 deny ip any any'], ['r1', 'end'],
          ['h1', 'ping web01 -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-sec-snort3-false-positive',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '300-710 SNCF',
        title: 'Clear Snort 3 IPS false-positive outage & block lateral SMB',
        story: 'Cisco TAC IPS Outage Postmortem: an overnight auto-pushed Snort signature update added overbroad rule SID 1000443 (`tcp 443 drop`), breaking legitimate ERP HTTPS synchronization while leaving SMB/445 lateral movement unguarded.',
        objective: 'Delete false-positive rule SID `1000443` on snort1, install SID `1000445` dropping `tcp 445`, keep `snort mode ips` active, and verify HTTPS reaches srv while SMB/445 drops.',
        ticket: {
          id: 'CCNP-SEC-014',
          from: 'NGIPS Operations · 300-710 SNCF',
          priority: 'P1',
          symptom: 'Production ERP HTTPS stalls on inline Snort sensor with mounting Snort-inline-drop counters.'
        },
        diagnose: {
          q: 'Why is removing SID 1000443 safer than disabling the entire Snort IPS engine during a false-positive outage?',
          options: [
            'Targeted rule removal/tuning restores legitimate HTTPS immediately while keeping inline protection active for real exploit signatures like SMB/445',
            'Disabling Snort converts the sensor into a DHCP relay',
            'IDS mode blocks both HTTPS and SMB automatically'
          ],
          answer: 0,
          because: 'SOC best practice tunes or disables the offending false-positive SID rather than blinding the inline IPS globally.'
        },
        console: 'snort1',
        hints: [
          'Run `show snort rules` and `show snort stats` on snort1.',
          'Delete the false positive (`snort rule delete 1000443`), then add `snort rule add 1000445 tcp 445 drop SMB Lateral Exploit`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.35.1.10', 24, '10.35.1.1'),
            srv: SRV('srv', '10.35.2.10', 24, '10.35.2.1', { 443: 'https', 445: 'smb' }),
            snort1: {
              id: 'snort1', kind: 'router', brand: 'snort3', displayType: 'Snort 3 IDS/IPS',
              ifaces: { eth0: iface('10.35.1.1', 24), eth1: iface('10.35.2.1', 24) },
              routes: [], acls: [],
              snort3: {
                enabled: true, mode: 'ips',
                rules: [{ sid: 1000443, proto: 'tcp', dport: 443, action: 'drop', msg: 'Overbroad HTTPS signature', enabled: true, hits: 12 }],
                alerts: [], stats: { inspected: 12, matched: 12, blocked: 12 }
              }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('snort1', 'eth0', 'sw1', 'p2'),
            L('srv', 'eth0', 'sw2', 'p1'), L('snort1', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 },
          { type: 'not_reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 445 }
        ],
        solution: [
          ['snort1', 'snort rule delete 1000443'],
          ['snort1', 'snort rule add 1000445 tcp 445 drop SMB Lateral Exploit'],
          ['snort1', 'snort mode ips'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-sec-svpn-ca-rotation',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '350-701 SCOR',
        title: 'Restore mutual IKEv2 VPN trust after Root CA rotation',
        story: 'PKI Rollover Postmortem Pattern (CA Migration Outage): HQ and Branch migrated to rotated certificates (`HQ-RootCA-v2` and `Branch-RootCA-v2`), but neither gateway imported the partner’s rotated CA anchor and Branch omitted the `Tunnel0` return route.',
        objective: 'Trust `Branch-RootCA-v2` on r1 and `HQ-RootCA-v2` on r2 (`crypto pki trustpoint` / `crypto pki authenticate`), add `ip route 10.66.1.0 255.255.255.0 Tunnel0` on r2, confirming mutual PKI trust, VPN UP state, and h1 -> srv traffic.',
        ticket: {
          id: 'CCNP-SEC-015',
          from: 'VPN Engineering · PKI Rollover',
          priority: 'P1',
          symptom: 'Site-to-site PKI VPN collapsed simultaneously on both peers immediately after CA rotation window.'
        },
        diagnose: {
          q: 'Why does mutual certificate authentication fail on both gateways after CA rollover even though both local certs are valid?',
          options: [
            'Neither gateway trusts the remote peer’s new issuing Root CA anchor, and r2 also lacks a private subnet route into Tunnel0',
            'PKI requires matching static pre-shared keys in addition to X.509 anchors',
            'Root CA anchors are synced automatically over UDP/514 syslog'
          ],
          answer: 0,
          because: 'After CA rotation, both gateways must install the remote issuing CA in their trust stores and ensure return subnet routes point across `Tunnel0`.'
        },
        console: 'r1',
        hints: ["Run `show crypto pki trustpoints`, `show crypto isakmp sa` and `show ip route` on r1 and r2.", "Trust `Branch-RootCA-v2` on r1 (`crypto pki trustpoint` then `crypto pki authenticate`); trust `HQ-RootCA-v2` on r2 and add `ip route 10.66.1.0 255.255.255.0 Tunnel0`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.66.1.10', 24, '10.66.1.1'),
            srv: SRV('srv', '10.66.2.10', 24, '10.66.2.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', {
                eth0: iface('10.66.1.1', 24), eth1: iface('203.0.113.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), remote: { net: ip('10.66.2.0'), prefix: 24 } }
              }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
              cert: { subject: 'r1.corp.local', issuer: 'HQ-RootCA-v2', valid: true },
              trustedCAs: ['Legacy-RootCA-v1']
            },
            r2: {
              ...R('r2', 'router', {
                eth0: iface('10.66.2.1', 24), eth1: iface('198.51.100.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1') }
              }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]),
              cert: { subject: 'r2.corp.local', issuer: 'Branch-RootCA-v2', valid: true },
              trustedCAs: ['Legacy-RootCA-v1']
            },
            isp: R('isp', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2'),
            L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1')
          ]
        }),
        success: [
          { type: 'cert_valid', dev: 'r1', peer: 'r2' },
          { type: 'cert_valid', dev: 'r2', peer: 'r1' },
          { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "crypto pki trustpoint Branch-RootCA-v2"],
      ['r1', "enrollment terminal"],
      ['r1', "exit"],
      ['r1', "crypto pki authenticate Branch-RootCA-v2"],
      ['r1', "end"],
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "crypto pki trustpoint HQ-RootCA-v2"],
      ['r2', "enrollment terminal"],
      ['r2', "exit"],
      ['r2', "crypto pki authenticate HQ-RootCA-v2"],
      ['r2', "ip route 10.66.1.0 255.255.255.0 Tunnel0"],
      ['r2', "end"],
      ['h1', "ping srv"]
    ]
      },

      {
        id: 'ccnp-sec-cloud-dnat-hardening',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 3.0 Cloud Security',
        domain: '3.0 Cloud Security',
        v1Domain: '3.0 Securing the Cloud',
        concentration: '300-710 SNCF',
        title: 'Repair cloud edge DNAT ingress & lock down exposed WAN SSH',
        story: 'Cloud Edge Security Postmortem: a cloud ingress template omitted the HTTPS (`443`) DNAT forward to DMZ server `dmzWeb`, while leaving TCP/22 (`SSH`) exposed from public internet clients directly toward the DMZ.',
        objective: 'Configure `gw1` NAT (`PREROUTING -i eth1 -p tcp --dport 443 -j DNAT --to-destination 10.110.1.10`), harden `CLOUD-EDGE` inbound on `gw1 eth1` to permit external VIP `198.51.100.10` port `443` while denying WAN SSH (`22`), and validate port forwarding.',
        ticket: {
          id: 'CCNP-SEC-016',
          from: 'Cloud Edge SecOps · Ingress Audit',
          priority: 'P1',
          symptom: 'External users cannot load HTTPS on 198.51.100.10:443 while internet scanners probe SSH tcp/22 on the DMZ.'
        },
        diagnose: {
          q: 'Why did public ingress on 198.51.100.10:443 fail while external probes reached DMZ SSH?',
          options: [
            'The cloud gateway lacks a DNAT PREROUTING rule for tcp/443 and lacks an explicit WAN deny rule for tcp/22',
            'PREROUTING DNAT blocks inbound HTTPS by default',
            'MASQUERADE NAT eliminates the need for inbound firewall ACLs'
          ],
          answer: 0,
          because: 'Public-to-DMZ publishing requires explicit DNAT port-forwarding for allowed services (443) combined with edge ACL rules blocking management ports (22) from untrusted WAN sources.'
        },
        console: 'gw1',
        hints: ["gw1 is a Cisco IOS firewall. Check `show ip nat translations` and `show access-lists CLOUD-EDGE`.", "Mark eth0 `ip nat inside` and eth1 `ip nat outside`, then publish the server: `ip nat inside source static tcp 10.110.1.10 443 interface eth1 443`.", "Update `CLOUD-EDGE` (`10 permit tcp any host 198.51.100.10 eq 443`, `20 deny tcp any any eq 22`, `30 deny ip any any`) applied `in` on `eth1`."],
        build: () => {
          const gw1 = Object.assign(R('gw1', 'firewall', { eth0: iface('10.110.1.1', 24), eth1: iface('198.51.100.10', 24, { accessGroups: { in: 'CLOUD-EDGE' } }) }), { firewallOS: 'ios' });
          gw1.acls = [{ aclName: 'CLOUD-EDGE', seq: 10, action: 'allow', proto: 'ip', src: null, srcWildcard: null, dst: null, dstWildcard: null }];
          gw1.nat = [{ kind: 'snat', oif: 'eth1', srcNet: M.cidr('10.110.1.0/24') }];
          return {
            devices: {
              wanClient: H('wanClient', '198.51.100.50', 24, '198.51.100.10'),
              dmzWeb: SRV('dmzWeb', '10.110.1.10', 24, '10.110.1.1', { 443: 'https', 22: 'ssh' }),
              gw1,
              sw1: SW2('sw1'),
              sw2: SW2('sw2')
            },
            links: [
              L('wanClient', 'eth0', 'sw2', 'p1'), L('gw1', 'eth1', 'sw2', 'p2'),
              L('dmzWeb', 'eth0', 'sw1', 'p1'), L('gw1', 'eth0', 'sw1', 'p2')
            ]
          };
        },
        success: [
          { type: 'port_forward', from: 'wanClient', public: '198.51.100.10', dport: 443, server: 'dmzWeb', proto: 'tcp' },
          { type: 'acl_blocks', src: 'wanClient', dst: '10.110.1.10', proto: 'tcp', dport: 22 }
        ],
        solution: [
      ['gw1', "enable"],
      ['gw1', "configure terminal"],
      ['gw1', "interface eth0"],
      ['gw1', "ip nat inside"],
      ['gw1', "interface eth1"],
      ['gw1', "ip nat outside"],
      ['gw1', "exit"],
      ['gw1', "ip nat inside source static tcp 10.110.1.10 443 interface eth1 443"],
      ['gw1', "ip access-list extended CLOUD-EDGE"],
      ['gw1', "no 10"],
      ['gw1', "10 permit tcp any host 198.51.100.10 eq 443"],
      ['gw1', "20 deny tcp any any eq 22"],
      ['gw1', "30 deny ip any any"],
      ['gw1', "end"]
    ]
      },

      {
        id: 'ccnp-sec-dns-hijack-recovery',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 4.0 Secure Service Edge (SSE)',
        domain: '4.0 Secure Service Edge (SSE)',
        v1Domain: '4.0 Content Security',
        concentration: '350-701 SCOR',
        title: 'Contain unauthorized DNS resolver hijack & restore SSE lookup',
        story: 'DNS Hijacking Incident Pattern ("Sea Turtle" / Resolver Tampering): endpoint h1 was silently pointed at an unapproved external/decoy DNS resolver (`10.45.99.53`), while edge router r1 lacked egress controls blocking rogue UDP/53 destinations.',
        objective: 'Re-point h1 DNS to trusted security resolver `10.45.2.53` (`resolvectl dns eth0 10.45.2.53`), configure `DNS-EGRESS` inbound on r1 eth0 denying UDP/53 to `10.45.99.53` while allowing `10.45.2.53` (DNS) and `10.45.2.10` (HTTPS), and confirm lookup + portal access.',
        ticket: {
          id: 'CCNP-SEC-017',
          from: 'Threat Intel · DNS Security (SSE)',
          priority: 'P1',
          symptom: 'Workstation queries bypass authorized DNS security resolver 10.45.2.53 and attempt UDP/53 connections to decoy 10.45.99.53.'
        },
        diagnose: {
          q: 'Why must SecOps enforce an egress firewall rule in addition to fixing the endpoint DNS setting?',
          options: [
            'Blocking unapproved resolvers at the boundary prevents malware or hijacked DHCP/config changes from bypassing DNS security filtering',
            'Firewall ACLs rewrite A records inside authoritative zones automatically',
            'DNS runs exclusively over TCP/443 when ACLs are absent'
          ],
          answer: 0,
          because: 'SSE DNS security pairs trusted endpoint resolver configuration with network egress controls that block rogue DNS servers on UDP/TCP 53.'
        },
        console: 'h1',
        hints: [
          'Inspect `resolvectl status` on h1 and `show access-lists` on r1.',
          'Run `resolvectl dns eth0 10.45.2.53` on h1.',
          'On r1 add `DNS-EGRESS` in on eth0 denying `udp any host 10.45.99.53 eq 53` and permitting `10.45.2.53:53` + `10.45.2.10:443`.'
        ],
        build: () => ({
          devices: {
            h1: Object.assign(H('h1', '10.45.1.10', 24, '10.45.1.1'), { resolver: ip('10.45.99.53') }),
            dnsSec: Object.assign(SRV('dnsSec', '10.45.2.53', 24, '10.45.2.1', { 53: 'dns' }), { dns: { 'app.corp.internal': ip('10.45.2.10') } }),
            portal: SRV('portal', '10.45.2.10', 24, '10.45.2.1', { 443: 'https' }),
            rogueDns: SRV('rogueDns', '10.45.99.53', 24, '10.45.2.1', { 53: 'dns' }),
            r1: R('r1', 'router', { eth0: iface('10.45.1.1', 24), eth1: iface('10.45.2.1', 24) }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }, { n: 'p4' }])
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('dnsSec', 'eth0', 'sw2', 'p1'), L('portal', 'eth0', 'sw2', 'p2'),
            L('rogueDns', 'eth0', 'sw2', 'p3'), L('r1', 'eth1', 'sw2', 'p4')
          ]
        }),
        success: [
          { type: 'resolves', dev: 'h1', name: 'app.corp.internal', ip: '10.45.2.10' },
          { type: 'reachable', a: 'h1', b: 'portal', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'h1', dst: '10.45.99.53', proto: 'udp', dport: 53 }
        ],
        solution: [
          ['h1', 'resolvectl dns eth0 10.45.2.53'],
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended DNS-EGRESS'],
          ['r1', '10 deny udp any host 10.45.99.53 eq 53'],
          ['r1', '20 permit udp 10.45.1.0 0.0.0.255 host 10.45.2.53 eq 53'],
          ['r1', '30 permit tcp 10.45.1.0 0.0.0.255 host 10.45.2.10 eq 443'],
          ['r1', '40 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group DNS-EGRESS in'], ['r1', 'end'],
          ['h1', 'ping portal -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-sec-sse-split-tunnel-leak',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 4.0 Secure Service Edge (SSE)',
        domain: '4.0 Secure Service Edge (SSE)',
        v1Domain: '4.0 Content Security',
        concentration: '350-701 SCOR',
        title: 'Block split-tunnel direct RDP bypass & verify SSE HTTPS steering',
        story: 'Remote Access Split-Tunnel Incident Pattern (CVE-2024-3661 / Split-Tunnel Blind Spot): branch clients bypassed SSE proxy enforcement and initiated direct uninspected RDP (`3389`) toward external host `extHost` (`198.51.100.88`) instead of routing web workloads cleanly through SSE proxy `sse01` (`10.55.2.10:443`).',
        objective: 'Configure `SSE-STRICT` inbound on r1 eth0 allowing `10.55.1.0/24` to `10.55.2.10` TCP/443 and denying direct external RDP (`3389`), then capture both FORWARD (`443`) and DENY (`3389`) flow proof.',
        ticket: {
          id: 'CCNP-SEC-018',
          from: 'Zero Trust SSE · Split-Tunnel Audit',
          priority: 'P1',
          symptom: 'Branch hosts bypass SSE gateway on direct RDP/3389 sessions without perimeter inspection.'
        },
        diagnose: {
          q: 'What security risk arises when branch traffic bypasses SSE via unrestricted split tunneling?',
          options: [
            'High-risk ports like direct RDP (3389) escape SWG/ZTNA policy enforcement and threat inspection',
            'HTTPS connections automatically downgrade to plaintext HTTP inside the LAN',
            'Switch MAC tables overflow after 10 packets'
          ],
          answer: 0,
          because: 'Uncontrolled split tunneling creates visibility blind spots and lateral paths; zero-trust posture denies direct high-risk bypasses while permitting brokered HTTPS via SSE.'
        },
        console: 'r1',
        hints: [
          'On r1 configure `SSE-STRICT` in on eth0: `10 permit tcp 10.55.1.0 0.0.0.255 host 10.55.2.10 eq 443`, `20 deny tcp any any eq 3389`, `30 deny ip any any`.',
          'From h1 run `ping sse01 -p tcp --dport 443` and `ping extHost -p tcp --dport 3389`, then verify `show flows` on r1.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.55.1.10', 24, '10.55.1.1'),
            sse01: SRV('sse01', '10.55.2.10', 24, '10.55.2.1', { 443: 'https' }),
            extHost: SRV('extHost', '198.51.100.88', 24, '10.55.2.1', { 3389: 'rdp' }),
            r1: R('r1', 'router', { eth0: iface('10.55.1.1', 24), eth1: iface('10.55.2.1', 24) }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('sse01', 'eth0', 'sw2', 'p1'), L('extHost', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3')
          ]
        }),
        success: [
          { type: 'reachable', a: 'h1', b: 'sse01', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'h1', dst: '198.51.100.88', proto: 'tcp', dport: 3389 },
          { type: 'flow_log', dev: 'r1', action: 'FORWARD', proto: 'tcp', dport: 443 },
          { type: 'flow_log', dev: 'r1', action: 'DENY', proto: 'tcp', dport: 3389 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended SSE-STRICT'],
          ['r1', '10 permit tcp 10.55.1.0 0.0.0.255 host 10.55.2.10 eq 443'],
          ['r1', '20 deny tcp any any eq 3389'],
          ['r1', '30 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group SSE-STRICT in'], ['r1', 'end'],
          ['h1', 'ping sse01 -p tcp --dport 443'],
          ['h1', 'ping extHost -p tcp --dport 3389'],
          ['r1', 'show flows']
        ]
      },

      {
        id: 'ccnp-sec-endpoint-mac-spoof',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 5.0 Endpoint Protection and Detection',
        domain: '5.0 Endpoint Protection and Detection',
        v1Domain: '5.0 Endpoint Protection and Detection',
        concentration: '300-710 SNCF',
        title: 'Enforce sticky Port-Security & contain rogue endpoint switchport',
        story: 'Campus Switch Spoofing Incident: after an emergency switch swap, sw1 access ports were left wide open—allowing unapproved endpoint `rogue` on `sw1/p2` to reach internal server `app` while workstation `h1` on `sw1/p1` has no sticky MAC protection.',
        objective: 'Harden `sw1/p1` with `switchport port-security` (`maximum 1`, `mac-address sticky`, `violation shutdown`), administratively `shutdown` unauthorized `sw1/p2`, and verify `h1` MAC learning + `app` reachability while isolating `rogue`.',
        ticket: {
          id: 'CCNP-SEC-019',
          from: 'Endpoint & L2 Defense · Campus Access',
          priority: 'P1',
          symptom: 'Unapproved hardware plugged into sw1/p2 communicates with internal app server and p1 lacks sticky port-security.'
        },
        diagnose: {
          q: 'Why combine sticky Port-Security on approved access ports with shutting down unused/rogue ports?',
          options: [
            'Sticky Port-Security locks approved workstation MACs in hardware and auto-disables spoofed attachments, while unused ports shut down prevent physical tap-in',
            'Port-Security encrypts TCP/443 payloads end-to-end',
            'Shutting down p2 deletes static routes on r1'
          ],
          answer: 0,
          because: 'Hardening unused ports administratively and binding authorized workstations via sticky port-security (`maximum 1`, `violation shutdown`) mitigates rogue device and MAC flooding threats.'
        },
        console: 'sw1',
        hints: [
          'Inspect `show port-security` and `show interfaces status` on sw1.',
          'On `sw1`: `interface p1` -> `switchport port-security`, `switchport port-security maximum 1`, `switchport port-security mac-address sticky`, `switchport port-security violation shutdown`.',
          'Shut down unauthorized `interface p2` (`shutdown`) and verify from `h1`: `ping app`.'
        ],
        build: () => {
          const h1 = H('h1', '10.61.1.10', 24, '10.61.1.1');
          h1.mac = '02:00:00:00:61:10';
          const rogue = H('rogue', '10.61.1.99', 24, '10.61.1.1');
          rogue.mac = '02:00:00:00:61:99';
          return {
            devices: {
              h1, rogue,
              app: SRV('app', '10.61.2.10', 24, '10.61.2.1', { 443: 'https' }),
              sw1: SW('sw1', [{ n: 'p1', v: 1, mode: 'access' }, { n: 'p2', v: 1, mode: 'access' }, { n: 'p3', v: 1, mode: 'access' }]),
              r1: R('r1', 'router', { eth0: iface('10.61.1.1', 24), eth1: iface('10.61.2.1', 24) }),
              sw2: SW2('sw2')
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('rogue', 'eth0', 'sw1', 'p2'), L('r1', 'eth0', 'sw1', 'p3'),
              L('app', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'mac_entry', dev: 'sw1', device: 'h1', vlan: 1, port: 'p1' },
          { type: 'reachable', a: 'h1', b: 'app', proto: 'tcp', dport: 443 },
          { type: 'not_reachable', a: 'rogue', b: 'app', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'interface p1'], ['sw1', 'switchport port-security'],
          ['sw1', 'switchport port-security maximum 1'],
          ['sw1', 'switchport port-security mac-address sticky'],
          ['sw1', 'switchport port-security violation shutdown'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'shutdown'], ['sw1', 'end'],
          ['h1', 'ping app -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-sec-ise-quarantine-dacl',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 6.0 Network Access, Visibility, and Enforcement',
        domain: '6.0 Network Access, Visibility, and Enforcement',
        v1Domain: '6.0 Secure Network Access, Visibility, and Enforcement',
        concentration: '350-701 SCOR',
        title: 'Enforce ISE quarantine VLAN segmentation & remediation-only dACL',
        story: 'NAC 802.1X Policy Postmortem: non-compliant workstation `qhost` (`10.99.0.10/24`) was placed on `sw1/p2` in VLAN 10 instead of Quarantine VLAN 99, while `r1 eth1` (VLAN 99 gateway) lacked a dACL blocking quarantined traffic from core database `db01:5432`.',
        objective: 'Create VLAN `99` on sw1 (`name QUARANTINE`), assign `sw1/p2` to `access vlan 99`, attach `QUARANTINE-DACL` inbound on `r1 eth1` allowing only TCP/443 to `remedy` (`10.200.0.20`) and denying `db01:5432`, and verify segmentation.',
        ticket: {
          id: 'CCNP-SEC-020',
          from: 'Cisco ISE NAC · Posture Enforcement',
          priority: 'P1',
          symptom: 'Non-compliant endpoint lacks Quarantine VLAN isolation and enforcement router lacks dACL protection for core DB.'
        },
        diagnose: {
          q: 'Why must quarantine enforcement apply both VLAN segmentation on the switch and an explicit dACL on the quarantine gateway?',
          options: [
            'VLAN 99 isolates non-compliant hosts at L2 while the dACL restricts L3 traffic exclusively to the remediation server (tcp/443)',
            'VLAN 99 disables all switchports on sw1 automatically',
            'dACLs operate only when hosts have no IP address'
          ],
          answer: 0,
          because: 'Defense-in-depth NAC pairs dynamic/access Quarantine VLAN placement at L2 with strict L3 dACL policies blocking sensitive databases while allowing posture remediation.'
        },
        console: 'sw1',
        hints: [
          'Check `show vlan brief` on sw1 and `show access-lists` on r1.',
          'On sw1: `vlan 99`, `name QUARANTINE`, then `interface p2` -> `switchport access vlan 99`.',
          'On r1: `QUARANTINE-DACL` (`10 permit tcp 10.99.0.0 0.0.0.255 host 10.200.0.20 eq 443`, `20 deny ip any any`) applied `in` on `eth1`.'
        ],
        build: () => ({
          devices: {
            corp1: H('corp1', '10.10.0.10', 24, '10.10.0.1'),
            qhost: H('qhost', '10.99.0.10', 24, '10.99.0.1'),
            db01: SRV('db01', '10.200.0.10', 24, '10.200.0.1', { 5432: 'postgres' }),
            remedy: SRV('remedy', '10.200.0.20', 24, '10.200.0.1', { 443: 'https' }),
            sw1: SW('sw1', [
              { n: 'p1', v: 10, mode: 'access' },
              { n: 'p2', v: 10, mode: 'access' },
              { n: 'p3', v: 10, mode: 'access' },
              { n: 'p4', v: 99, mode: 'access' }
            ], { vlans: [1, 10], vlanNames: { 10: 'CORP' } }),
            r1: R('r1', 'router', {
              eth0: iface('10.10.0.1', 24),
              eth1: iface('10.99.0.1', 24),
              eth2: iface('10.200.0.1', 24)
            }),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
          },
          links: [
            L('corp1', 'eth0', 'sw1', 'p1'),
            L('qhost', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth0', 'sw1', 'p3'),
            L('r1', 'eth1', 'sw1', 'p4'),
            L('db01', 'eth0', 'sw2', 'p1'),
            L('remedy', 'eth0', 'sw2', 'p2'),
            L('r1', 'eth2', 'sw2', 'p3')
          ]
        }),
        success: [
          { type: 'mac_entry', dev: 'sw1', device: 'qhost', vlan: 99, port: 'p2' },
          { type: 'reachable', a: 'qhost', b: 'remedy', proto: 'tcp', dport: 443 },
          { type: 'not_reachable', a: 'qhost', b: 'db01', proto: 'tcp', dport: 5432 },
          { type: 'reachable', a: 'corp1', b: 'db01', proto: 'tcp', dport: 5432 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'vlan 99'], ['sw1', 'name QUARANTINE'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 99'], ['sw1', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'ip access-list extended QUARANTINE-DACL'],
          ['r1', '10 permit tcp 10.99.0.0 0.0.0.255 host 10.200.0.20 eq 443'],
          ['r1', '20 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth1'], ['r1', 'ip access-group QUARANTINE-DACL in'], ['r1', 'end'],
          ['qhost', 'ping remedy -p tcp --dport 443'],
          ['corp1', 'ping db01 -p tcp --dport 5432']
        ]
      },

      {
        id: 'ccnp-sec-restconf-api-rbac',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        v1Domain: '1.0 Security Concepts',
        concentration: '350-701 SCOR',
        title: 'Enforce RESTCONF API privilege-15 RBAC & secure management plane',
        story: 'Security audit on core gateway `r1` flagged two management-plane violations: `restconf` control APIs are unreachable over HTTPS (`ip http secure-server`), while unauthenticated transit subnet `10.121.99.0/24` can still reach administrative SSH (`22`) on `eth1`.',
        objective: 'On `r1`, configure privilege-15 user `secadmin` (`secret SecAdm1n!`), low-privilege read user `auditor` (`privilege 5 secret AuditPass1!`), enable `ip http secure-server`, `ip http authentication local`, `restconf`, and `netconf-yang`, restrict SSH via `MGMT-ONLY` ACL blocking `10.121.99.0/24`, and execute an authorized RESTCONF `PATCH` from `soc_ctrl` enabling `eth1`.',
        ticket: {
          id: 'CCNP-SEC-021',
          from: 'SecOps Architecture · API & Management Plane',
          priority: 'P1',
          symptom: 'Authorized RESTCONF API management fails while untrusted host subnet probes TCP/22.'
        },
        diagnose: {
          q: 'Why must RESTCONF automation endpoints pair HTTPS TLS transport with privilege-level RBAC and edge ACLs?',
          options: [
            'HTTPS protects credentials in transit, privilege 15 restricts write/PATCH authorization to admin accounts, and edge ACLs shrink management exposure to approved SOC jump hosts',
            'RESTCONF sends plaintext credentials inside SNMPv1 traps by default',
            'Privilege 5 users are automatically permitted to PATCH routing interfaces'
          ],
          answer: 0,
          because: 'Defense-in-depth for network APIs combines TLS (`ip http secure-server`), least-privilege authorization (`privilege 15` for changes), and source-restricted management ACLs.'
        },
        console: 'r1',
        hints: [
          'On `r1`: create `username secadmin privilege 15 secret SecAdm1n!`, `username auditor privilege 5 secret AuditPass1!`, `ip http secure-server`, `ip http authentication local`, `restconf`, `netconf-yang`.',
          'Add ACL `MGMT-ONLY` inbound on `eth2` denying `tcp 10.121.99.0 0.0.0.255 any eq 22` and permitting remaining IP.',
          'From `soc_ctrl` run `curl -k -u secadmin:SecAdm1n! -X PATCH -H "Content-Type: application/yang-data+json" -d \'{"ietf-interfaces:interface":{"enabled":true,"description":"DMZ-SYNC"}}\' https://10.121.1.1/restconf/data/ietf-interfaces:interfaces/interface=eth1`.'
        ],
        build: () => ({
          devices: {
            soc_ctrl: H('soc_ctrl', '10.121.1.10', 24, '10.121.1.1'),
            rogue_scan: H('rogue_scan', '10.121.99.50', 24, '10.121.99.1'),
            dmz_app: SRV('dmz_app', '10.121.2.10', 24, '10.121.2.1', { 443: 'https', 22: 'ssh' }),
            r1: {
              ...R('r1', 'router', {
                eth0: iface('10.121.1.1', 24),
                eth1: { ip: ip('10.121.2.1'), mask: 24, up: false },
                eth2: iface('10.121.99.1', 24)
              }),
              services: { 22: 'ssh' }
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2'),
            sw3: SW2('sw3')
          },
          links: [
            L('soc_ctrl', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('dmz_app', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2'),
            L('rogue_scan', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'restconf_call', dev: 'r1', method: 'PATCH', pathIncludes: 'interface=eth1', status: 204, netconfYang: true },
          { type: 'acl_blocks', src: 'rogue_scan', dst: '10.121.2.10', proto: 'tcp', dport: 22 },
          { type: 'reachable', a: 'soc_ctrl', b: 'dmz_app', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'username secadmin privilege 15 secret SecAdm1n!'],
          ['r1', 'username auditor privilege 5 secret AuditPass1!'],
          ['r1', 'ip http secure-server'],
          ['r1', 'ip http authentication local'],
          ['r1', 'restconf'],
          ['r1', 'netconf-yang'],
          ['r1', 'ip access-list extended MGMT-ONLY'],
          ['r1', '10 deny tcp 10.121.99.0 0.0.0.255 any eq 22'],
          ['r1', '20 permit ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth2'], ['r1', 'ip access-group MGMT-ONLY in'], ['r1', 'end'],
          ['soc_ctrl', 'curl -k -u secadmin:SecAdm1n! -X PATCH -H "Content-Type: application/yang-data+json" -d \'{"ietf-interfaces:interface":{"enabled":true,"description":"DMZ-SYNC"}}\' https://10.121.1.1/restconf/data/ietf-interfaces:interfaces/interface=eth1'],
          ['soc_ctrl', 'ping dmz_app -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-sec-copp-control-plane-defense',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        v1Domain: '1.0 Security Concepts',
        concentration: '350-701 SCOR',
        title: 'Protect control-plane availability against ICMP flood via MQC policing',
        story: 'Edge router `r1` shares a 2 Mbit/s upstream link (`eth1`) to core bastion `bastion01`. A 4 Mbit/s volumetric ICMP probe flood from compromised host `probe` saturates the link, causing over 50% packet loss on operator SSH sessions (`ssh_mgmt`).',
        objective: 'On `r1`, match ICMP flood traffic via ACL `FLOOD-ICMP` and class-map `CM-FLOOD-ICMP`, rate-limit it to `400000` bps (`exceed-action drop`) inside policy-map `PM-COPP-EDGE`, and apply `service-policy input PM-COPP-EDGE` on `eth0` so `ssh_mgmt` passes cleanly.',
        ticket: {
          id: 'CCNP-SEC-022',
          from: 'SecOps Availability · Control-Plane Defense',
          priority: 'P1',
          symptom: 'Administrative SSH sessions to bastion01 experience severe packet loss during ICMP volumetric flood.'
        },
        diagnose: {
          q: 'How does ingress MQC policing protect Availability (CIA triad) without dropping legitimate SSH traffic?',
          options: [
            'Matching and rate-limiting flood traffic at ingress drops excess ICMP packets before they fill downstream queues used by SSH',
            'Policing converts all ICMP traffic into encrypted GRE tunnels',
            'Shutting down `eth0` preserves remote administrative SSH'
          ],
          answer: 0,
          because: 'Class-based policing isolates abusive traffic classes and drops excess packets immediately at ingress so control-plane/SSH traffic keeps clean queue headroom.'
        },
        console: 'r1',
        hints: [
          'Inspect `show policy-map interface eth0` on r1.',
          'Create `ip access-list extended FLOOD-ICMP` (`permit icmp any any`) and `class-map match-any CM-FLOOD-ICMP` (`match access-group name FLOOD-ICMP`).',
          'Under `policy-map PM-COPP-EDGE` -> `class CM-FLOOD-ICMP`: `police 400000 conform-action transmit exceed-action drop`, then apply `service-policy input PM-COPP-EDGE` on `eth0`.'
        ],
        build: () => ({
          devices: {
            admin_pc: H('admin_pc', '10.122.0.10', 24, '10.122.0.1'),
            probe: H('probe', '10.122.0.20', 24, '10.122.0.1'),
            bastion01: SRV('bastion01', '10.122.2.10', 24, '10.122.2.1', { 22: 'ssh' }),
            r1: R('r1', 'router', { eth0: iface('10.122.0.1', 24), eth1: iface('10.122.12.1', 30, { rateKbps: 2000 }) },
              [{ dest: ip('10.122.2.0'), mask: 24, via: ip('10.122.12.2') }]),
            r2: R('r2', 'router', { eth0: iface('10.122.12.2', 30), eth1: iface('10.122.2.1', 24) },
              [{ dest: ip('10.122.0.0'), mask: 24, via: ip('10.122.12.1') }]),
            sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw2: SW2('sw2')
          },
          links: [
            L('admin_pc', 'eth0', 'sw1', 'p1'), L('probe', 'eth0', 'sw1', 'p2'), L('r1', 'eth0', 'sw1', 'p3'),
            L('r1', 'eth1', 'r2', 'eth0'),
            L('bastion01', 'eth0', 'sw2', 'p1'), L('r2', 'eth1', 'sw2', 'p2')
          ],
          traffic: [
            { id: 'ssh_mgmt', src: 'admin_pc', dst: 'bastion01', proto: 'tcp', dport: 22, dscp: 24, kbps: 400 },
            { id: 'icmp_flood', src: 'probe', dst: 'bastion01', proto: 'icmp', dscp: 0, kbps: 4000 }
          ]
        }),
        success: [
          { type: 'flow_quality', flow: 'ssh_mgmt', maxLossPct: 1, lowDelay: true },
          { type: 'reachable', a: 'admin_pc', b: 'bastion01', proto: 'tcp', dport: 22 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended FLOOD-ICMP'],
          ['r1', 'permit icmp any any'], ['r1', 'exit'],
          ['r1', 'class-map match-any CM-FLOOD-ICMP'],
          ['r1', 'match access-group name FLOOD-ICMP'], ['r1', 'exit'],
          ['r1', 'policy-map PM-COPP-EDGE'],
          ['r1', 'class CM-FLOOD-ICMP'],
          ['r1', 'police 400000 conform-action transmit exceed-action drop'], ['r1', 'exit'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'service-policy input PM-COPP-EDGE'], ['r1', 'end']
        ]
      },

      {
        id: 'ccnp-sec-asa-multizone-dmz-nat',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '300-710 SNCF',
        title: 'Repair ASA multi-zone DMZ NAT, ACL policy & trace with packet-tracer',
        story: 'Perimeter Cisco ASA `asa1` separates `outside` (eth0, security-level 0), `dmz` (eth1, security-level 50), and `inside` (eth2, security-level 100). After a template migration, external clients cannot reach published DMZ HTTPS portal `web01` (`10.23.50.10:443` via `198.51.100.10:443`), while unapproved TCP/22 must remain blocked.',
        objective: 'On `asa1`, configure `object network WEB_DMZ` (`host 10.23.50.10`, `nat (dmz,outside) static interface service tcp 443 443`), allow only TCP/443 to `198.51.100.10` in `OUTSIDE_IN` inbound on `outside` (plus explicit deny), verify with `packet-tracer`, and confirm `extClient` reaches HTTPS `443` while SSH `22` is denied.',
        ticket: {
          id: 'CCNP-SEC-023',
          from: 'Perimeter Firewalls · 300-710 SNCF',
          priority: 'P1',
          symptom: 'External HTTPS traffic to 198.51.100.10:443 fails due to missing DMZ static PAT and missing outside ingress permit.'
        },
        diagnose: {
          q: 'Why does traffic from `outside` (level 0) to `dmz` (level 50) require both an inbound ACL on `outside` and static NAT translation?',
          options: [
            'ASA blocks lower-to-higher security traffic by default unless permitted by `access-group ... in interface outside`, and static PAT maps the public VIP port 443 to the private DMZ server IP',
            'DMZ interfaces automatically NAT inbound connections without configuration',
            'Setting security-level 50 disables ACL inspection on outside'
          ],
          answer: 0,
          because: 'Traffic traversing from lower security-level (`outside` 0) to higher (`dmz` 50) needs an explicit inbound ACL permit on `outside` paired with `nat (dmz,outside) static interface service tcp 443 443`.'
        },
        console: 'asa1',
        hints: [
          'Inspect `show interface ip brief`, `show nat`, and `show access-list` on `asa1`.',
          'Add `object network WEB_DMZ` -> `host 10.23.50.10` -> `nat (dmz,outside) static interface service tcp 443 443`.',
          'Create `access-list OUTSIDE_IN line 10 extended permit tcp any host 198.51.100.10 eq 443`, `line 20 extended deny ip any any`, bind `access-group OUTSIDE_IN in interface outside`, and test with `packet-tracer input outside tcp 198.51.100.50 12345 198.51.100.10 443`.'
        ],
        build: () => ({
          devices: {
            extClient: H('extClient', '198.51.100.50', 24, '198.51.100.10'),
            web01: SRV('web01', '10.23.50.10', 24, '10.23.50.1', { 443: 'https', 22: 'ssh' }),
            corpUser: H('corpUser', '10.23.100.10', 24, '10.23.100.1'),
            asa1: {
              ...R('asa1', 'firewall', {
                eth0: { ip: ip('198.51.100.10'), mask: 24, up: true, nameif: 'outside', securityLevel: 0 },
                eth1: { ip: ip('10.23.50.1'), mask: 24, up: true, nameif: 'dmz', securityLevel: 50 },
                eth2: { ip: ip('10.23.100.1'), mask: 24, up: true, nameif: 'inside', securityLevel: 100 }
              }),
              firewallOS: 'asa'
            },
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('extClient', 'eth0', 'asa1', 'eth0'),
            L('web01', 'eth0', 'sw1', 'p1'), L('asa1', 'eth1', 'sw1', 'p2'),
            L('corpUser', 'eth0', 'sw2', 'p1'), L('asa1', 'eth2', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'port_forward', from: 'extClient', public: '198.51.100.10', dport: 443, server: 'web01', proto: 'tcp' },
          { type: 'acl_blocks', src: 'extClient', dst: '10.23.50.10', proto: 'tcp', dport: 22 },
          { type: 'reachable', a: 'corpUser', b: 'web01', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['asa1', 'enable'], ['asa1', 'configure terminal'],
          ['asa1', 'object network WEB_DMZ'],
          ['asa1', 'host 10.23.50.10'],
          ['asa1', 'nat (dmz,outside) static interface service tcp 443 443'], ['asa1', 'exit'],
          ['asa1', 'access-list OUTSIDE_IN line 10 extended permit tcp any host 198.51.100.10 eq 443'],
          ['asa1', 'access-list OUTSIDE_IN line 20 extended deny ip any any'],
          ['asa1', 'access-group OUTSIDE_IN in interface outside'], ['asa1', 'end'],
          ['asa1', 'packet-tracer input outside tcp 198.51.100.50 12345 198.51.100.10 443'],
          ['asa1', 'write memory']
        ]
      },

      {
        id: 'ccnp-sec-snort3-multi-vector-ips',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 2.0 Network Security',
        domain: '2.0 Network Security',
        v1Domain: '2.0 Network Security',
        concentration: '300-710 SNCF',
        title: 'Contain multi-vector web exploit and Telnet backdoor in Snort 3 IPS',
        story: 'Cisco Secure Firewall sensor `ftd1` is currently running Snort 3 in passive IDS mode. Attackers are simultaneously probing legacy Telnet (`23`) and cleartext HTTP (`80`) RCE endpoints on `app01`, while legitimate encrypted HTTPS (`443`) API traffic must stay online.',
        objective: 'Add Snort 3 drop rules for TCP/80 (`SID 1000201`) and TCP/23 (`SID 1000202`) on `ftd1`, activate inline prevention (`snort mode ips`), validate syntax (`snort test`), and confirm HTTP/80 + Telnet/23 are blocked while HTTPS/443 works.',
        ticket: {
          id: 'CCNP-SEC-024',
          from: 'NGFW Intrusion Prevention · 300-710 SNCF',
          priority: 'P1',
          symptom: 'Multiple exploit vectors (HTTP/80 and Telnet/23) pass through Snort 3 sensor in non-blocking IDS mode.'
        },
        diagnose: {
          q: 'When transitioning an intrusion policy from passive detection to active prevention, what two conditions must hold for blocking?',
          options: [
            'Targeted signatures must use action `drop` AND the Snort engine must operate in inline IPS mode',
            'Signatures must use `alert` while the sensor sits out-of-band on SPAN',
            'Port 443 must be shut down on the destination server'
          ],
          answer: 0,
          because: 'IPS enforcement requires both an active `drop` rule action for each unwanted signature and inline IPS engine mode (`snort mode ips`).'
        },
        console: 'ftd1',
        hints: [
          'Check `show snort status` and `show snort rules` on ftd1.',
          'Run `snort rule add 1000201 tcp 80 drop HTTP RCE Exploit` and `snort rule add 1000202 tcp 23 drop Telnet Backdoor`.',
          'Enable `snort mode ips` and verify with `snort test`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.24.1.10', 24, '10.24.1.1'),
            app01: SRV('app01', '10.24.2.10', 24, '10.24.2.1', { 80: 'http', 23: 'telnet', 443: 'https' }),
            ftd1: {
              id: 'ftd1',
              kind: 'router',
              brand: 'snort3',
              displayType: 'Snort 3 FTD',
              ifaces: { eth0: iface('10.24.1.1', 24), eth1: iface('10.24.2.1', 24) },
              routes: [],
              acls: [],
              snort3: { enabled: true, mode: 'ids', rules: [], alerts: [] }
            }
          },
          links: [
            L('h1', 'eth0', 'ftd1', 'eth0'),
            L('ftd1', 'eth1', 'app01', 'eth0')
          ]
        }),
        success: [
          { type: 'not_reachable', a: 'h1', b: 'app01', proto: 'tcp', dport: 80 },
          { type: 'not_reachable', a: 'h1', b: 'app01', proto: 'tcp', dport: 23 },
          { type: 'reachable', a: 'h1', b: 'app01', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['ftd1', 'snort rule add 1000201 tcp 80 drop HTTP RCE Exploit'],
          ['ftd1', 'snort rule add 1000202 tcp 23 drop Telnet Backdoor'],
          ['ftd1', 'snort mode ips'],
          ['ftd1', 'snort test'],
          ['h1', 'ping app01 -p tcp --dport 443']
        ]
      },

      {
        id: 'ccnp-sec-cloud-workload-segmentation',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 3.0 Cloud Security',
        domain: '3.0 Cloud Security',
        v1Domain: '3.0 Securing the Cloud',
        concentration: '350-701 SCOR',
        title: 'Enforce hybrid cloud BGP route hygiene & east-west DB segmentation',
        story: 'A cloud transit router `edge` advertises both public SaaS CIDR `198.51.100.0/24` and private internal DB CIDR `10.25.2.0/24` over eBGP to `cloud_gw`. In addition, compromised web pod `webPod` can currently probe SSH (`22`) directly on `dbPod` (`10.25.2.10`) instead of only SQL (`5432`).',
        objective: 'On `edge`, filter outbound eBGP to `cloud_gw` using `CLOUD-PUB` permitting `198.51.100.0/24` and denying `10.25.2.0/24`, AND bind `EAST-WEST-DB` inbound on `eth0` permitting `webPod` only to `dbPod` TCP/5432 + external `saas` 443 while blocking SSH `22`.',
        ticket: {
          id: 'CCNP-SEC-025',
          from: 'Cloud Workload Security · Zero Trust Micro-Segmentation',
          priority: 'P1',
          symptom: 'Private database subnet leaks into transit BGP and web tier reaches DB administrative SSH directly.'
        },
        diagnose: {
          q: 'Why combine BGP prefix filtering at the cloud interconnect with east-west ACLs between application and database tiers?',
          options: [
            'BGP prefix-lists prevent private internal subnets from leaking outside the VPC, while east-west filtering enforces least-privilege lateral segmentation between tiers',
            'Prefix-lists encrypt PostgreSQL queries on TCP/5432',
            'Disabling eBGP automatically segments internal application tiers'
          ],
          answer: 0,
          because: 'Cloud defense-in-depth restricts both north-south routing advertisement scope and east-west inter-tier ports (permitting 5432 while blocking SSH 22).'
        },
        console: 'edge',
        hints: [
          'Create `ip prefix-list CLOUD-PUB seq 5 permit 198.51.100.0/24` and `seq 10 deny 10.25.2.0/24`, then apply outbound to `203.0.113.1` under `router bgp 65025`.',
          'Add ACL `EAST-WEST-DB` on `edge eth0` (`in`): permit TCP `10.25.1.0/24` to `10.25.2.10` eq `5432`, permit TCP `10.25.1.0/24` to `192.0.2.10` eq `443`, deny TCP `any` to `10.25.2.10` eq `22`, and permit remaining IP or explicit deny.',
          'Verify `show ip bgp` on `cloud_gw` no longer contains `10.25.2.0/24`.'
        ],
        build: () => ({
          devices: {
            webPod: H('webPod', '10.25.1.10', 24, '10.25.1.1'),
            dbPod: SRV('dbPod', '10.25.2.10', 24, '10.25.2.1', { 5432: 'postgres', 22: 'ssh' }),
            extApp: SRV('extApp', '192.0.2.10', 24, '192.0.2.1', { 443: 'https' }),
            edge: Object.assign(R('edge', 'router', {
              eth0: iface('10.25.1.1', 24),
              eth1: iface('10.25.2.1', 24),
              eth2: iface('203.0.113.2', 30),
              eth3: iface('198.51.100.1', 24)
            }), {
              bgp: { asn: 65025, neighbors: [{ ip: ip('203.0.113.1'), remoteAs: 64500 }], networks: ['198.51.100.0/24', '10.25.2.0/24', '10.25.1.0/24'], prefixLists: {} }
            }),
            cloud_gw: Object.assign(R('cloud_gw', 'router', {
              eth0: iface('203.0.113.1', 30),
              eth1: iface('192.0.2.1', 24)
            }), {
              bgp: { asn: 64500, neighbors: [{ ip: ip('203.0.113.2'), remoteAs: 65025 }], networks: ['192.0.2.0/24'], prefixLists: {} }
            }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2'),
            sw3: SW2('sw3')
          },
          links: [
            L('webPod', 'eth0', 'sw1', 'p1'), L('edge', 'eth0', 'sw1', 'p2'),
            L('dbPod', 'eth0', 'sw2', 'p1'), L('edge', 'eth1', 'sw2', 'p2'),
            L('edge', 'eth2', 'cloud_gw', 'eth0'),
            L('extApp', 'eth0', 'sw3', 'p1'), L('cloud_gw', 'eth1', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'bgp_route', dev: 'cloud_gw', cidr: '198.51.100.0/24' },
          { type: 'bgp_route_absent', dev: 'cloud_gw', cidr: '10.25.2.0/24' },
          { type: 'acl_blocks', src: 'webPod', dst: '10.25.2.10', proto: 'tcp', dport: 22 },
          { type: 'reachable', a: 'webPod', b: 'dbPod', proto: 'tcp', dport: 5432 },
          { type: 'reachable', a: 'webPod', b: 'extApp', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['edge', 'enable'], ['edge', 'configure terminal'],
          ['edge', 'ip prefix-list CLOUD-PUB seq 5 permit 198.51.100.0/24'],
          ['edge', 'ip prefix-list CLOUD-PUB seq 10 permit 10.25.1.0/24'],
          ['edge', 'ip prefix-list CLOUD-PUB seq 20 deny 10.25.2.0/24'],
          ['edge', 'router bgp 65025'],
          ['edge', 'neighbor 203.0.113.1 prefix-list CLOUD-PUB out'], ['edge', 'exit'],
          ['edge', 'ip access-list extended EAST-WEST-DB'],
          ['edge', '10 deny tcp any host 10.25.2.10 eq 22'],
          ['edge', '20 permit tcp 10.25.1.0 0.0.0.255 host 10.25.2.10 eq 5432'],
          ['edge', '30 permit tcp 10.25.1.0 0.0.0.255 host 192.0.2.10 eq 443'],
          ['edge', '40 deny ip any any'], ['edge', 'exit'],
          ['edge', 'interface eth0'], ['edge', 'ip access-group EAST-WEST-DB in'], ['edge', 'end'],
          ['webPod', 'ping dbPod -p tcp --dport 5432']
        ]
      },

      {
        id: 'ccnp-sec-sse-ztna-app-broker',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 4.0 Secure Service Edge (SSE)',
        domain: '4.0 Secure Service Edge (SSE)',
        v1Domain: '4.0 Content Security',
        concentration: '350-701 SCOR',
        title: 'Enforce ZTNA per-application access & block lateral SMB/SSH',
        story: 'Remote contractors previously accessed internal network `10.26.2.0/24` over legacy full-tunnel VPN, giving them broad visibility to SMB (`445`) and SSH (`22`). Enforce Zero Trust Network Access (ZTNA) policy permitting remote user `remoteUser` exclusively to approved ZTNA app proxy `ztnaApp` (`10.26.2.10:443`) while blocking direct SMB (`445`) and SSH (`22`).',
        objective: 'Configure `ZTNA-APP-ONLY` inbound on `r1 eth0` permitting `10.26.1.0/24` only to `10.26.2.10` TCP/443 and denying SMB/445 + SSH/22 + all other direct traffic, then verify FORWARD (`443`) and DENY (`445`, `22`) flow logs.',
        ticket: {
          id: 'CCNP-SEC-026',
          from: 'Cisco Secure Access · ZTNA Migration',
          priority: 'P1',
          symptom: 'Remote users reach backend fileserver SMB/445 and SSH/22 instead of brokered HTTPS app access only.'
        },
        diagnose: {
          q: 'How does Zero Trust Network Access (ZTNA) reduce blast radius compared to legacy subnet-based remote access VPNs?',
          options: [
            'ZTNA restricts sessions to explicitly authorized per-application endpoints (tcp/443) and blocks broad network-level lateral ports like SMB and SSH',
            'ZTNA places every contractor onto VLAN 1 of the datacenter switch',
            'ZTNA exposes internal RDP and SMB ports directly on public IPs'
          ],
          answer: 0,
          because: 'ZTNA grants least-privilege application access without exposing the underlying corporate LAN subnet or administrative/file-sharing ports.'
        },
        console: 'r1',
        hints: [
          'On `r1`, create `ip access-list extended ZTNA-APP-ONLY` permitting TCP `10.26.1.0 0.0.0.255` to `host 10.26.2.10 eq 443`, explicitly denying SMB (`445`) and SSH (`22`), followed by `deny ip any any`.',
          'Apply `ip access-group ZTNA-APP-ONLY in` on `r1 eth0`.',
          'Test `ping ztnaApp -p tcp --dport 443` and `ping filesrv -p tcp --dport 445` from `remoteUser`.'
        ],
        build: () => ({
          devices: {
            remoteUser: H('remoteUser', '10.26.1.10', 24, '10.26.1.1'),
            ztnaApp: SRV('ztnaApp', '10.26.2.10', 24, '10.26.2.1', { 443: 'https' }),
            filesrv: SRV('filesrv', '10.26.2.20', 24, '10.26.2.1', { 445: 'smb', 22: 'ssh' }),
            r1: R('r1', 'router', { eth0: iface('10.26.1.1', 24), eth1: iface('10.26.2.1', 24) }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
          },
          links: [
            L('remoteUser', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('ztnaApp', 'eth0', 'sw2', 'p1'), L('filesrv', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3')
          ]
        }),
        success: [
          { type: 'reachable', a: 'remoteUser', b: 'ztnaApp', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'remoteUser', dst: '10.26.2.20', proto: 'tcp', dport: 445 },
          { type: 'acl_blocks', src: 'remoteUser', dst: '10.26.2.20', proto: 'tcp', dport: 22 },
          { type: 'flow_log', dev: 'r1', action: 'FORWARD', proto: 'tcp', dport: 443 },
          { type: 'flow_log', dev: 'r1', action: 'DENY', proto: 'tcp', dport: 445 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended ZTNA-APP-ONLY'],
          ['r1', '10 permit tcp 10.26.1.0 0.0.0.255 host 10.26.2.10 eq 443'],
          ['r1', '20 deny tcp any host 10.26.2.20 eq 445'],
          ['r1', '30 deny tcp any host 10.26.2.20 eq 22'],
          ['r1', '40 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group ZTNA-APP-ONLY in'], ['r1', 'end'],
          ['remoteUser', 'ping ztnaApp -p tcp --dport 443'],
          ['remoteUser', 'ping filesrv -p tcp --dport 445']
        ]
      },

      {
        id: 'ccnp-sec-endpoint-xdr-isolation',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 5.0 Endpoint Protection and Detection',
        domain: '5.0 Endpoint Protection and Detection',
        v1Domain: '5.0 Endpoint Protection and Detection',
        concentration: '350-701 SCOR',
        title: 'Contain EDR-flagged endpoint lateral spread & verify SIEM telemetry',
        story: 'Cisco XDR flagged workstation `wkst2` (`10.27.99.10`) attempting east-west SMB (`445`) propagation against finance server `fin_srv` (`10.27.2.10`). Currently `wkst2` sits on `sw1/p2` in CORP VLAN 10 alongside healthy workstation `wkst1`, and `r1` lacks Syslog SIEM forwarding.',
        objective: 'Create VLAN `99` (`ISOLATE`) on `sw1` and move compromised `wkst2` (`p2`) into VLAN `99`, configure `r1` ACL `ISOLATE-EDR` inbound on `eth1` blocking SMB `445` while allowing only HTTPS `443` to `edr_cloud`, forward `r1` Syslog (`logging host 10.27.2.50`, `logging trap informational`), and confirm `fin_srv` is protected + `siem` receives logs.',
        ticket: {
          id: 'CCNP-SEC-027',
          from: 'SOC / Cisco XDR · Host Containment',
          priority: 'P1',
          symptom: 'Compromised endpoint shares CORP VLAN 10 with finance server access and gateway syslog is unconfigured.'
        },
        diagnose: {
          q: 'Why does XDR host containment pair L2 quarantine VLAN isolation with L3 lateral-port blocking and centralized SIEM logging?',
          options: [
            'L2 isolation removes intra-VLAN lateral reachability, L3 ACLs block SMB/445 while permitting EDR remediation check-ins, and SIEM syslog preserves forensic evidence',
            'Moving a port to VLAN 99 automatically patches the endpoint OS',
            'SIEM forwarding disables switch MAC address tables'
          ],
          answer: 0,
          because: 'Rapid EDR/network containment cuts off east-west propagation across both Layer 2 and Layer 3 while keeping management/telemetry visibility alive.'
        },
        console: 'sw1',
        hints: [
          'On `sw1`: `vlan 99`, `name ISOLATE`, and move `interface p2` to `switchport access vlan 99`.',
          'On `r1`: create `ISOLATE-EDR` (`10 deny tcp any host 10.27.2.10 eq 445`, `20 permit tcp 10.27.99.0 0.0.0.255 host 10.27.2.20 eq 443`, `30 deny ip any any`) applied `in` on `eth1`.',
          'On `r1` enable `logging host 10.27.2.50` and `logging trap informational`.'
        ],
        build: () => ({
          devices: {
            wkst1: H('wkst1', '10.27.10.10', 24, '10.27.10.1'),
            wkst2: H('wkst2', '10.27.99.10', 24, '10.27.99.1'),
            fin_srv: SRV('fin_srv', '10.27.2.10', 24, '10.27.2.1', { 445: 'smb', 443: 'https' }),
            edr_cloud: SRV('edr_cloud', '10.27.2.20', 24, '10.27.2.1', { 443: 'https' }),
            siem: Object.assign(SRV('siem', '10.27.2.50', 24, '10.27.2.1', { 514: 'syslog' }), { syslogCollector: true }),
            sw1: SW('sw1', [
              { n: 'p1', v: 10, mode: 'access' },
              { n: 'p2', v: 10, mode: 'access' },
              { n: 'p3', v: 10, mode: 'access' },
              { n: 'p4', v: 99, mode: 'access' }
            ], { vlans: [1, 10], vlanNames: { 10: 'CORP' } }),
            r1: R('r1', 'router', {
              eth0: iface('10.27.10.1', 24),
              eth1: iface('10.27.99.1', 24),
              eth2: iface('10.27.2.1', 24)
            }),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }, { n: 'p4' }])
          },
          links: [
            L('wkst1', 'eth0', 'sw1', 'p1'),
            L('wkst2', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth0', 'sw1', 'p3'),
            L('r1', 'eth1', 'sw1', 'p4'),
            L('fin_srv', 'eth0', 'sw2', 'p1'),
            L('edr_cloud', 'eth0', 'sw2', 'p2'),
            L('siem', 'eth0', 'sw2', 'p3'),
            L('r1', 'eth2', 'sw2', 'p4')
          ]
        }),
        success: [
          { type: 'mac_entry', dev: 'sw1', device: 'wkst2', vlan: 99, port: 'p2' },
          { type: 'not_reachable', a: 'wkst2', b: 'fin_srv', proto: 'tcp', dport: 445 },
          { type: 'reachable', a: 'wkst2', b: 'edr_cloud', proto: 'tcp', dport: 443 },
          { type: 'reachable', a: 'wkst1', b: 'fin_srv', proto: 'tcp', dport: 445 },
          { type: 'syslog_received', collector: 'siem', source: 'r1' }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'vlan 99'], ['sw1', 'name ISOLATE'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'switchport access vlan 99'], ['sw1', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended ISOLATE-EDR'],
          ['r1', '10 deny tcp any host 10.27.2.10 eq 445'],
          ['r1', '20 permit tcp 10.27.99.0 0.0.0.255 host 10.27.2.20 eq 443'],
          ['r1', '30 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth1'], ['r1', 'ip access-group ISOLATE-EDR in'], ['r1', 'exit'],
          ['r1', 'logging host 10.27.2.50'], ['r1', 'logging trap informational'], ['r1', 'end'],
          ['wkst2', 'ping edr_cloud -p tcp --dport 443'],
          ['wkst1', 'ping fin_srv -p tcp --dport 445']
        ]
      },

      {
        id: 'ccnp-sec-nac-l2-fhs-snmpv3',
        track: SEC_TRACK,
        chapter: 'CCNP Security · 6.0 Network Access, Visibility, and Enforcement',
        domain: '6.0 Network Access, Visibility, and Enforcement',
        v1Domain: '6.0 Secure Network Access, Visibility, and Enforcement',
        concentration: '350-701 SCOR',
        title: 'Harden switch access with DAI, DHCP Snooping, IPv6 FHS & SNMPv3 audit',
        story: 'A campus access switch `sw1` carries both IPv4 DHCP clients and IPv6 endpoints (`2001:db8:28::/64`). Currently access port `p1` lacks DHCP Snooping, Dynamic ARP Inspection, and IPv6 RA Guard, while `sw1` exposes cleartext SNMPv2c instead of encrypted SNMPv3 `authPriv` monitoring.',
        objective: 'On `sw1`, enable `ip dhcp snooping` (`vlan 1`), `ip arp inspection vlan 1`, trust uplink `p2` (`ip dhcp snooping trust`, `ip arp inspection trust`, `ipv6 nd raguard attach-policy ROUTER-UPLINK`), block untrusted RAs on `p1` (`ipv6 nd raguard`), and migrate SNMP on `sw1` (`10.28.1.2`) to SNMPv3 user `secmon` (`group SECNOC v3 priv access 25`, `sha AuthPass1!`, `aes 128 PrivPass1!`).',
        ticket: {
          id: 'CCNP-SEC-028',
          from: 'Campus NAC & Visibility · L2 + Telemetry Audit',
          priority: 'P1',
          symptom: 'Access switch lacks L2 anti-spoofing defenses (DAI/RA Guard) and uses unencrypted SNMPv2c.'
        },
        diagnose: {
          q: 'Why do DHCP Snooping, Dynamic ARP Inspection, and IPv6 RA Guard all rely on separating trusted uplinks from untrusted user ports?',
          options: [
            'Trusted uplink designations permit legitimate DHCP servers, gateway ARPs, and router RAs while dropping forged server/gateway frames originating from user access ports',
            'Trusting every access port speeds up ARP poisoning detection',
            'SNMPv3 replaces Layer 2 DHCP Snooping binding tables'
          ],
          answer: 0,
          because: 'First-Hop Security enforces asymmetry at Layer 2: only infrastructure uplinks may source DHCP offers, unverified ARPs, and ICMPv6 Router Advertisements.'
        },
        console: 'sw1',
        hints: [
          'Globally on `sw1`: `ip dhcp snooping`, `ip dhcp snooping vlan 1`, `ip arp inspection vlan 1`, `no snmp-server community public`, `access-list 25 permit host 10.28.1.50`, `snmp-server group SECNOC v3 priv access 25`, `snmp-server user secmon SECNOC v3 auth sha AuthPass1! priv aes 128 PrivPass1!`.',
          'On `sw1 p1`: `ipv6 nd raguard`. On `sw1 p2` (uplink): `ip dhcp snooping trust`, `ip arp inspection trust`, `ipv6 nd raguard attach-policy ROUTER-UPLINK`.',
          'Renew lease with `dhclient eth0` on `h1` so the snooping binding populates.'
        ],
        build: () => ({
          devices: {
            h1: { ...H('h1', null, 24, null), ifaces: { eth0: { up: true, mask: 24, ip6: '2001:db8:28::10', mask6: 64 } }, routes6: [{ dest: '::', prefix: 0, via: '2001:db8:28::1' }] },
            nms: H('nms', '10.28.1.50', 24, '10.28.1.1'),
            sw1: {
              ...SW('sw1', [{ n: 'p1', v: 1 }, { n: 'p2', v: 1 }, { n: 'p3', v: 1 }], { vlans: [1] }),
              hostname: 'SW1',
              mgmtIp: ip('10.28.1.2'),
              ifaces: {
                p1: { up: true, mode: 'access', vlan: 1, accessVlan: 1 },
                p2: { up: true, mode: 'access', vlan: 1, accessVlan: 1 },
                p3: { up: true, mode: 'access', vlan: 1, accessVlan: 1 },
                Vlan1: { kind: 'svi', vlan: 1, up: true, ip: ip('10.28.1.2'), mask: 24 }
              },
              routes: [{ dest: 0, mask: 0, via: ip('10.28.1.1') }],
              snmp: { communities: { public: { mode: 'ro', acl: null } } }
            },
            r1: {
              ...R('r1', 'router', {
                eth0: { ...iface('10.28.1.1', 24), ip6: '2001:db8:28::1', mask6: 64 },
                eth1: iface('10.28.2.1', 24)
              }),
              ipv6UnicastRouting: true,
              routes6: [],
              services: { 67: 'dhcp' },
              dhcp: { network: { net: ip('10.28.1.0'), prefix: 24 }, gw: ip('10.28.1.1'), dns: ip('10.28.2.10'), range: [ip('10.28.1.10'), ip('10.28.1.40')] }
            },
            srv: SRV('srv', '10.28.2.10', 24, '10.28.2.1', { 443: 'https' }),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'),
            L('r1', 'eth0', 'sw1', 'p2'),
            L('nms', 'eth0', 'sw1', 'p3'),
            L('srv', 'eth0', 'sw2', 'p1'),
            L('r1', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'dhcp_snooping', dev: 'sw1', vlan: 1 },
          { type: 'dai', dev: 'sw1' },
          { type: 'dhcp_binding', dev: 'sw1', host: 'h1' },
          { type: 'ipv6_fhs', dev: 'sw1', port: 'p1', kind: 'ra' },
          { type: 'snmp_poll', from: 'nms', ip: '10.28.1.2', v3: { version: '3', user: 'secmon', level: 'authPriv', authProto: 'SHA', authPass: 'AuthPass1!', privProto: 'AES', privPass: 'PrivPass1!' } },
          { type: 'snmp_poll', from: 'nms', ip: '10.28.1.2', community: 'public', expect: false },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'],
          ['sw1', 'ip dhcp snooping'],
          ['sw1', 'ip dhcp snooping vlan 1'],
          ['sw1', 'ip arp inspection vlan 1'],
          ['sw1', 'interface p1'], ['sw1', 'ipv6 nd raguard'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'ip dhcp snooping trust'], ['sw1', 'ip arp inspection trust'], ['sw1', 'ipv6 nd raguard attach-policy ROUTER-UPLINK'], ['sw1', 'exit'],
          ['sw1', 'no snmp-server community public'],
          ['sw1', 'access-list 25 permit host 10.28.1.50'],
          ['sw1', 'snmp-server group SECNOC v3 priv access 25'],
          ['sw1', 'snmp-server user secmon SECNOC v3 auth sha AuthPass1! priv aes 128 PrivPass1!'],
          ['sw1', 'end'],
          ['h1', 'dhclient eth0'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      }
    ];

    return { ccnpEnterpriseChapters, ccnpSecurityChapters };
  }

  global.createCCNPCurriculum = createCCNPCurriculum;

  if (typeof module !== 'undefined' && module.exports) {
    const M = require('./net-model');
    const built = createCCNPCurriculum(M);
    module.exports = { createCCNPCurriculum, ...built };
  }
})(typeof window !== 'undefined' ? window : globalThis);
