(function (global) {
  'use strict';

  // Exam-style question banks for Network Sysadmin, CCNA 200-301, and CCNA 200-301; CCNA Cybersecurity lives in track-quiz-bank-ccna-cyber.js.
  // Minimum 70 realistic CLI, show-output, and scenario questions per track.
  const BANK_CORE = {
    network: [
      {
        id: 'q-net-01',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Show Output',
        command: 'ip -br addr',
        difficulty: 'core',
        q: 'A workstation cannot reach the application server 10.4.20.50 on another subnet. Inspect the host output below. What is the immediate fault?',
        code: '$ ip -br addr\nlo    UNKNOWN   127.0.0.1/8\neth0  UP        10.4.10.25/24\n$ ip route\n10.4.10.0/24 dev eth0 proto kernel scope link src 10.4.10.25',
        options: [
          'The eth0 interface is administratively shut down.',
          'The host lacks a default route (default via <gateway>) for off-subnet traffic.',
          'The subnet mask /24 overlaps with 10.4.20.50.',
          'DNS resolution has timed out on UDP port 53.'
        ],
        answer: 1,
        because: 'eth0 is UP with 10.4.10.25/24, so local subnet delivery works, but `ip route` contains no `default via ...` entry for 10.4.20.0/24.'
      },
      {
        id: 'q-net-02',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Subnetting',
        command: 'ip addr add',
        difficulty: 'core',
        q: 'Host h1 is configured with `10.12.8.70/26` and gateway `10.12.8.65`. Why can h1 NOT reach host h2 at `10.12.8.130/26` directly over the local switch?',
        options: [
          'A /26 mask requires an OSPF adjacency before hosts can ARP.',
          '10.12.8.130 falls inside 10.12.8.128/26, a different subnet from h1 (10.12.8.64/26).',
          '10.12.8.65 is the broadcast address of 10.12.8.64/26.',
          'Hosts on /26 subnets must use point-to-point static routes.'
        ],
        answer: 1,
        because: '/26 blocks increment by 64: .64–.127 is one subnet (usable .65–.126) and .128–.191 is the next subnet. Traffic between them must be routed.'
      },
      {
        id: 'q-net-03',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Show Output',
        command: 'ip neigh show',
        difficulty: 'core',
        q: 'You ping the local default gateway 192.168.10.1 from a Linux server and see the output below. What Layer 2 condition does it prove?',
        code: '$ ip neigh show\n192.168.10.1 dev eth0 FAILED',
        options: [
          'The remote server firewall rejected ICMP Echo Requests.',
          'ARP requests for 192.168.10.1 received no ARP reply on eth0.',
          'The kernel IPv4 forwarding bit is disabled.',
          'TCP port 443 is closed on 192.168.10.1.'
        ],
        answer: 1,
        because: 'A `FAILED` state in `ip neigh` means the host sent ARP Who-Has probes for 192.168.10.1 on eth0 and never received an L2 MAC resolution reply (VLAN mismatch, link/port down, or wrong gateway IP).'
      },
      {
        id: 'q-net-04',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'CLI Syntax',
        command: 'show interfaces trunk',
        difficulty: 'core',
        q: 'Which command on a Cisco IOS switch confirms the native VLAN, encapsulation mode, and allowed VLAN list on an active 802.1Q uplink?',
        options: [
          'show vlan brief',
          'show interfaces trunk',
          'show ip interface brief',
          'show cdp entry *'
        ],
        answer: 1,
        because: '`show interfaces trunk` displays trunk mode, 802.1q encapsulation, native VLAN ID, and which VLANs are allowed and active across the trunk.'
      },
      {
        id: 'q-net-05',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Troubleshooting',
        command: 'switchport trunk allowed vlan',
        difficulty: 'exam',
        q: 'After a technician runs `switchport trunk allowed vlan 30` on an uplink carrying VLANs 10 and 20, all VLAN 10 and 20 workstations lose connectivity. Which command safely restores VLANs 10 and 20 while keeping VLAN 30?',
        options: [
          'switchport trunk allowed vlan add 10,20',
          'switchport access vlan 10,20',
          'switchport trunk native vlan 10',
          'vlan 10,20'
        ],
        answer: 0,
        because: 'Entering `switchport trunk allowed vlan 30` without `add` overwrites the allowed list. `switchport trunk allowed vlan add 10,20` appends without replacing VLAN 30.'
      },
      {
        id: 'q-net-06',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Show Output',
        command: 'show spanning-tree',
        difficulty: 'exam',
        q: 'Inspect the `show spanning-tree` excerpt on Switch sw2. Which port forwards frames toward the root bridge, and is sw2 itself the root?',
        code: 'VLAN0010\n  Root ID    Priority    24586\n             Address     0010.aaaa.1111\n  Bridge ID  Priority    32778\n             Address     0010.bbbb.2222\nInterface  Role  Sts  Cost  Prio.Nbr\neth0       Altn  BLK  19    128.1\neth1       Root  FWD  4     128.2',
        options: [
          'sw2 is the root bridge and eth0 forwards toward clients.',
          'eth1 is the Root Port forwarding toward 0010.aaaa.1111; sw2 is NOT the root.',
          'eth0 is Blocked because PortFast was omitted on the root.',
          'Both eth0 and eth1 are blocked due to a native VLAN mismatch.'
        ],
        answer: 1,
        because: 'Bridge ID (32778) is higher than Root ID (24586), so sw2 is not root; `eth1` has Role `Root` and Status `FWD`, while `eth0` is `Altn BLK`.'
      },
      {
        id: 'q-net-07',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'CLI Syntax',
        command: 'spanning-tree vlan',
        difficulty: 'core',
        q: 'You need switch sw1 to always act as primary Root Bridge for VLAN 20 in Rapid PVST+. Which global configuration command enforces the lowest standard root priority cleanly?',
        options: [
          'spanning-tree vlan 20 root primary',
          'spanning-tree vlan 20 priority 61440',
          'spanning-tree portfast default',
          'interface eth0 -> spanning-tree cost 1'
        ],
        answer: 0,
        because: '`spanning-tree vlan 20 root primary` sets the priority to 24576 (or lower than the current root), whereas 61440 is higher/less preferred.'
      },
      {
        id: 'q-net-08',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Troubleshooting',
        command: 'show interface status',
        difficulty: 'exam',
        q: 'An access port shows `err-disabled` after a user plugged a mini-switch into a wall jack. What caused the port state if PortFast and BPDU Guard are active?',
        options: [
          'Too many ARP replies exceeded the MAC aging timer.',
          'An ingress 802.1D/802.1w BPDU frame triggered BPDU Guard.',
          'The fiber optic transceiver exceeded 1000 Mbps speed.',
          'The port received an untagged frame matching the native VLAN.'
        ],
        answer: 1,
        because: 'BPDU Guard protects PortFast edge ports by immediately putting the interface into `err-disabled` if any BPDU arrives.'
      },
      {
        id: 'q-net-09',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'CLI Syntax',
        command: 'show mac address-table',
        difficulty: 'core',
        q: 'When a switch receives a frame whose destination MAC address is NOT in its CAM table (`show mac address-table`), how does it handle the frame?',
        options: [
          'Drops the frame and sends an ICMP Destination Unreachable back to the sender.',
          'Floods the frame out all active ports in the same VLAN except the ingress port.',
          'Forwards the frame only out the Spanning Tree Root Port.',
          'Replaces the destination MAC with the switch CPU MAC address.'
        ],
        answer: 1,
        because: 'Unknown unicast flooding broadcasts the frame out every forwarding port belonging to that VLAN except the port on which it arrived.'
      },
      {
        id: 'q-net-10',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Show Output',
        command: 'show interfaces',
        difficulty: 'exam',
        q: 'Examine the IOS interface counters below. What physical/link-layer mismatch is indicated?',
        code: 'eth1 is up, line protocol is up (connected)\n  Full-duplex, 100Mb/s, media type is 10/100BaseTX\n  0 runts, 0 giants, 0 throttles\n  4182 input errors, 4180 CRC, 0 frame, 0 overrun',
        options: [
          'The remote peer is hardcoded to half-duplex while eth1 is full-duplex (or failing cable/SFP).',
          'OSPF hello timers do not match across eth1.',
          'The interface access VLAN does not exist in `vlan database`.',
          'NTP has lost stratum synchronization.'
        ],
        answer: 0,
        because: 'High input/CRC errors on a 100Mb/s copper link are classic symptoms of a duplex mismatch (full vs half) or bad physical cabling.'
      },
      {
        id: 'q-net-11',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'CLI Syntax',
        command: 'no shutdown',
        difficulty: 'core',
        q: 'In `show ip interface brief`, interface `eth2` reports Status `administratively down` and Protocol `down`. Which command restores it?',
        options: [
          'interface eth2 -> no shutdown',
          'clear counters eth2',
          'duplex auto',
          'reload'
        ],
        answer: 0,
        because: '`administratively down` means `shutdown` is configured under that interface; `no shutdown` brings it back up operationally if physical link exists.'
      },
      {
        id: 'q-net-12',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Troubleshooting',
        command: 'ip address',
        difficulty: 'core',
        q: 'A junior admin gave host h1 address `192.168.5.31/27` in VLAN 5 (`192.168.5.0/27`). Why do packets from h1 fail across the segment?',
        options: [
          '192.168.5.31 is the directed broadcast address of 192.168.5.0/27, not a valid unicast host IP.',
          '192.168.5.31 belongs to a different /27 block.',
          '/27 subnets cannot pass through 802.1Q trunks.',
          '192.168.5.31 is reserved for HSRP virtual IPs.'
        ],
        answer: 0,
        because: 'In 192.168.5.0/27 (block size 32), .0 is network, .1–.30 are usable host IPs, and .31 is the subnet broadcast address.'
      },
      {
        id: 'q-net-13',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'CLI Syntax',
        command: 'vlan',
        difficulty: 'core',
        q: 'You run `switchport access vlan 40` on port `eth1`, yet clients on VLAN 40 cannot pass traffic and `show vlan brief` omits VLAN 40. What is missing?',
        options: [
          'VLAN 40 was never created globally (`vlan 40` in global config).',
          'PortFast must be disabled before VLAN 40 activates.',
          'You must enable `ip routing` on an L2 access switch.',
          'Access ports require `encapsulation dot1q 40`.'
        ],
        answer: 0,
        because: 'If VLAN 40 does not exist in the switch VLAN database (`vlan 40`), ports assigned to it remain inactive.'
      },
      {
        id: 'q-net-14',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'Show Output',
        command: 'show etherchannel summary',
        difficulty: 'exam',
        q: 'You run `show etherchannel summary` and see `Po1(SD)  LACP  eth0(s)  eth1(I)`. What does flag `(I)` on `eth1` tell you?',
        options: [
          'eth1 is operating independently (stand-alone) because the peer port is not sending compatible LACP PDUs.',
          'eth1 is Inactive because STP placed it in Forwarding.',
          'eth1 is the primary LACP master in Active mode.',
          'eth1 has an IPv6 link-local conflict.'
        ],
        answer: 0,
        because: 'Flag `(I)` stands for stand-alone (not bundled), typically due to both ends set to `passive` or mismatched trunk/speed/duplex settings on one member link.'
      },
      {
        id: 'q-net-15',
        domain: 'Tier 1 · Addressing, ARP & Switching',
        topic: 'CLI Syntax',
        command: 'switchport mode access',
        difficulty: 'core',
        q: 'Which two interface commands guarantee an edge port never negotiates DTP trunking and immediately joins VLAN 10?',
        options: [
          'switchport mode access + switchport access vlan 10',
          'switchport trunk native vlan 10 + channel-group 1 mode on',
          'switchport mode dynamic auto + no shutdown',
          'switchport voice vlan 10 + spanning-tree guard loop'
        ],
        answer: 0,
        because: '`switchport mode access` forces untagged access operation and disables DTP negotiation, while `switchport access vlan 10` sets the VLAN.'
      },
      {
        id: 'q-net-16',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Routing Table',
        command: 'show ip route',
        difficulty: 'exam',
        q: 'A router receives a packet destined for `10.20.4.35`. Based on the table below, which next hop is selected?',
        code: 'r1# show ip route\nS*  0.0.0.0/0 [1/0] via 192.0.2.1\nO   10.20.0.0/16 [110/2] via 172.16.0.2\nO   10.20.4.0/24 [110/20] via 172.16.0.6\nS   10.20.4.32/28 [1/0] via 172.16.0.10',
        options: [
          '192.0.2.1 because AD 1 beats OSPF AD 110.',
          '172.16.0.2 because OSPF metric 2 is lowest.',
          '172.16.0.10 because 10.20.4.32/28 is the longest matching prefix.',
          '172.16.0.6 because /24 matches classful C boundaries.'
        ],
        answer: 2,
        because: 'Longest-prefix match always overrides Administrative Distance and metric. `10.20.4.35` falls within `.32–.47` (`/28`), which is more specific than `/24`, `/16`, or `/0`.'
      },
      {
        id: 'q-net-17',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'CLI Syntax',
        command: 'ip route',
        difficulty: 'exam',
        q: 'Primary WAN link via `10.0.12.2` learns `10.50.0.0/16` via OSPF (AD 110). You want a backup static route via `10.0.99.2` to take over ONLY when OSPF loses that route. Which command is correct?',
        options: [
          'ip route 10.50.0.0 255.255.0.0 10.0.99.2',
          'ip route 10.50.0.0 255.255.0.0 10.0.99.2 120',
          'ip route 10.50.0.0 255.255.0.0 10.0.99.2 1',
          'ip route 10.50.0.0 255.0.0.0 10.0.99.2 100'
        ],
        answer: 1,
        because: 'A floating static route requires an Administrative Distance higher than OSPF (110), such as 120, so OSPF remains active while healthy and the static activates on failure.'
      },
      {
        id: 'q-net-18',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Show Output',
        command: 'show ip ospf neighbor',
        difficulty: 'exam',
        q: 'Router r1 runs `show ip ospf neighbor` and sees peer `2.2.2.2` stuck in `EXSTART/  -`. What is the most common real-world cause?',
        code: 'Neighbor ID  Pri   State       Dead Time  Address     Interface\n2.2.2.2        1   EXSTART/ -  00:00:34   10.0.12.2   eth0',
        options: [
          'OSPF Area IDs do not match between r1 and r2.',
          'An interface IP MTU mismatch prevents DBD packet exchange.',
          'One side has `passive-interface eth0` configured.',
          'Router IDs are identical on both routers.'
        ],
        answer: 1,
        because: 'MTU mismatch allows Hellos (reaching 2-Way/ExStart) but prevents full DBD exchange, leaving neighbors stuck in EXSTART/EXCHANGE.'
      },
      {
        id: 'q-net-19',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Troubleshooting',
        command: 'network',
        difficulty: 'core',
        q: 'Interface `eth1` on r1 has IP `10.10.20.1/24`. Which `router ospf 1` command enables OSPF on `eth1` without accidentally matching `10.10.30.1/24`?',
        options: [
          'network 10.10.0.0 0.0.255.255 area 0',
          'network 10.10.20.0 0.0.0.255 area 0',
          'network 10.10.20.0 255.255.255.0 area 0',
          'network 0.0.0.0 255.255.255.255 area 0'
        ],
        answer: 1,
        because: 'OSPF uses wildcard masks where `0` must match and `255` ignores. `0.0.0.255` restricts matching strictly to `10.10.20.x`.'
      },
      {
        id: 'q-net-20',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'CLI Syntax',
        command: 'passive-interface',
        difficulty: 'core',
        q: 'Why do operators configure `passive-interface default` plus selective `no passive-interface` on WAN/core links under `router ospf 1`?',
        options: [
          'To block all IPv4 user traffic from leaving the router.',
          'To prevent unauthorized devices on user LANs from forming OSPF adjacencies while still advertising those LAN prefixes.',
          'To decrease the OSPF Hello interval from 10s to 1s.',
          'To inject a default `0.0.0.0/0` route into Area 0.'
        ],
        answer: 1,
        because: 'Making LAN interfaces passive stops OSPF hellos/adjacencies on untrusted user segments while still advertising their connected subnets in Router LSAs.'
      },
      {
        id: 'q-net-21',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Show Output',
        command: 'show standby brief',
        difficulty: 'exam',
        q: 'Inspect the HSRP status output on distribution switch DS1. If DS2 currently has priority 110 and `preempt` enabled, what happens when DS1 recovers?',
        code: 'DS1# show standby brief\nInterface  Grp  Pri  P  State    Active    Standby    Virtual IP\nVlan10     1    150  P  Active   local     10.1.10.3  10.1.10.1',
        options: [
          'DS1 stays Active because its priority 150 > 110 and `P` (preempt) is enabled.',
          'DS2 takes over because 10.1.10.3 is numerically higher.',
          'Both DS1 and DS2 become Standby until a reload.',
          'Virtual IP 10.1.10.1 responds only on DS2.'
        ],
        answer: 0,
        because: 'HSRP elects the highest priority router (150 vs 110); with `P` (preempt) configured, DS1 reclaims the Active role immediately upon recovery.'
      },
      {
        id: 'q-net-22',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'CLI Syntax',
        command: 'standby track',
        difficulty: 'exam',
        q: 'Router r1 is HSRP Active with priority 120. Its WAN uplink `eth0` goes down, yet r1 stays HSRP Active because its LAN interface is still up, blackholing traffic. What is missing?',
        options: [
          'standby 1 track eth0 decrement 30 (and preempt on the backup router)',
          'standby 1 timers 1 3',
          'ip helper-address 10.0.0.2',
          'no standby 1 preempt'
        ],
        answer: 0,
        because: 'Tracking the upstream interface lowers HSRP priority (e.g., 120 -> 90, below backup 100) when the WAN drops, allowing the preempt-enabled backup to take over.'
      },
      {
        id: 'q-net-23',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Protocol Behavior',
        command: 'show vrrp brief',
        difficulty: 'exam',
        q: 'Unlike Cisco-proprietary HSRP, which interface IP rule applies in VRRP (RFC 5798) when choosing virtual gateway addresses?',
        options: [
          'The VRRP Master can use the physical interface IP directly as the Virtual IP (giving effective priority 255).',
          'VRRP uses virtual MAC 0000.0c07.acXX.',
          'VRRP disables preemption by default.',
          'VRRP requires TCP port 1985.'
        ],
        answer: 0,
        because: 'VRRP is standards-based (MAC `0000.5e00.01XX`, preempt enabled by default) and permits the Master IP owner to share the real interface IP with priority 255.'
      },
      {
        id: 'q-net-24',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Troubleshooting',
        command: 'ip route',
        difficulty: 'exam',
        q: 'Hosts behind r1 can ping `10.0.12.2` (r2 WAN), and hosts behind r2 can ping `10.0.12.1` (r1 WAN), yet h1 (`10.1.0.10`) cannot reach srv (`10.2.0.10`). r1 has a static route to `10.2.0.0/24 via 10.0.12.2`. What is most likely missing?',
        options: [
          'A return route on r2 for `10.1.0.0/24 via 10.0.12.1`.',
          'NAT overload on switch sw1.',
          'STP Root Guard on r1.',
          'An IPv6 link-local address on h1.'
        ],
        answer: 0,
        because: 'Routing is two-way: packets reach srv via r1’s static route, but srv’s echo replies drop at r2 if r2 lacks a route back to `10.1.0.0/24`.'
      },
      {
        id: 'q-net-25',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'CLI Syntax',
        command: 'auto-cost reference-bandwidth',
        difficulty: 'exam',
        q: 'Both 100 Mbps FastEthernet and 10 Gbps links default to OSPF cost 1 because the default reference bandwidth is 100 Mbps. Which command differentiates 10 Gbps vs 1 Gbps links cleanly?',
        options: [
          'auto-cost reference-bandwidth 10000 (applied consistently on all OSPF routers)',
          'ip ospf priority 100',
          'maximum-paths 2',
          'default-information originate'
        ],
        answer: 0,
        because: 'Setting `auto-cost reference-bandwidth 10000` (10,000 Mbps = 10 Gbps) yields cost 1 for 10G, cost 10 for 1G, and cost 100 for 100M across the OSPF domain.'
      },
      {
        id: 'q-net-26',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Show Output',
        command: 'show ip ospf interface',
        difficulty: 'exam',
        q: 'Two routers connected over Ethernet fail to form an OSPF adjacency. Which field in `show ip ospf interface` explains the mismatch below?',
        code: 'R1 eth0: Area 0, Hello due in 00:00:05, Timer intervals: Hello 10, Dead 40\nR2 eth0: Area 0, Hello due in 00:00:02, Timer intervals: Hello 5, Dead 20',
        options: [
          'Router IDs are different.',
          'Hello and Dead timer intervals do not match (10/40 vs 5/20).',
          'Area 0 is a stub area.',
          'Priority defaults to 1 on both routers.'
        ],
        answer: 1,
        because: 'OSPF requires matching Area ID, subnet mask, authentication, stub flags, AND Hello/Dead timers before two routers form an adjacency.'
      },
      {
        id: 'q-net-27',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'CLI Syntax',
        command: 'ip route replace',
        difficulty: 'core',
        q: 'On a Linux router/host, which `iproute2` command adds a route to `172.16.40.0/24` via next hop `10.0.0.1`?',
        options: [
          'ip route add 172.16.40.0/24 via 10.0.0.1',
          'ifconfig add route 172.16.40.0 gw 10.0.0.1',
          'ip addr add 172.16.40.0/24 dev 10.0.0.1',
          'route enable 172.16.40.0/24'
        ],
        answer: 0,
        because: '`ip route add <prefix>/<len> via <next-hop>` is standard Linux `iproute2` syntax for installing static routes.'
      },
      {
        id: 'q-net-28',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Troubleshooting',
        command: 'ip ospf cost',
        difficulty: 'core',
        q: 'R1 has two equal-bandwidth paths to `10.9.0.0/24`, via `eth0` and `eth1`. You want `eth0` strictly preferred over `eth1`. Which OSPF interface setting achieves this?',
        options: [
          'Lower `ip ospf cost` on eth0 (or raise it on eth1).',
          'Set `ip ospf priority 255` on eth0.',
          'Change `ip ospf dead-interval` to 10 on eth0.',
          'Configure `passive-interface eth1`.'
        ],
        answer: 0,
        because: 'OSPF path selection minimizes cumulative interface cost. `ip ospf priority` affects only DR/BDR election, not SPF route cost.'
      },
      {
        id: 'q-net-29',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'Protocol Behavior',
        command: 'router-id',
        difficulty: 'exam',
        q: 'In what order does Cisco IOS OSPF select its 32-bit Router-ID when the process starts?',
        options: [
          'Manual `router-id` -> highest up Loopback IP -> highest up non-loopback IP',
          'Lowest physical interface IP -> highest VLAN SVI -> manual `router-id`',
          'Highest MAC address -> manual `router-id` -> default gateway',
          'Primary DNS server -> Loopback0 -> eth0'
        ],
        answer: 0,
        because: 'OSPF picks the explicit `router-id` first; if omitted, the highest active Loopback IPv4 address; otherwise the highest active physical/SVI IPv4 address.'
      },
      {
        id: 'q-net-30',
        domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
        topic: 'CLI Syntax',
        command: 'default-information originate',
        difficulty: 'exam',
        q: 'Border router r1 has a static default route `0.0.0.0/0` to the ISP and needs to advertise that default route to all internal OSPF routers. Which command under `router ospf 1` injects the Type-5 External default?',
        options: [
          'network 0.0.0.0 0.0.0.0 area 0',
          'default-information originate',
          'redistribute connected subnets',
          'ip default-gateway 0.0.0.0'
        ],
        answer: 1,
        because: '`default-information originate` instructs OSPF to originate an External Type 5 `0.0.0.0/0` LSA if a default route exists in the local RIB (`always` skips the RIB check).'
      },
      {
        id: 'q-net-31',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'Troubleshooting',
        command: 'ip helper-address',
        difficulty: 'exam',
        q: 'Clients in VLAN 20 (`10.20.0.0/24`) fail to receive DHCP leases from central server `10.99.0.10`. Router r1’s `eth1.20` subinterface has `ip address 10.20.0.1 255.255.255.0`. What config is required on `eth1.20`?',
        options: [
          'ip helper-address 10.99.0.10',
          'ip dhcp excluded-address 10.20.0.1',
          'ip forward-protocol tcp 67',
          'ip nat inside'
        ],
        answer: 0,
        because: '`ip helper-address 10.99.0.10` converts broadcast DHCPDISCOVER frames on VLAN 20 into unicast packets addressed to the central DHCP server with `giaddr = 10.20.0.1`.'
      },
      {
        id: 'q-net-32',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'Troubleshooting',
        command: 'ip dhcp excluded-address',
        difficulty: 'core',
        q: 'New workstations report duplicate IP conflicts with the VLAN gateway `.1` and local printers `.2–.10` right after DHCP deployment. What did the DHCP admin omit?',
        options: [
          'ip dhcp excluded-address 10.10.1.1 10.10.1.10',
          'lease infinite',
          'dns-server 10.10.1.1',
          'service dhcp'
        ],
        answer: 0,
        because: 'Without `ip dhcp excluded-address <low> <high>` configured in global config, an IOS DHCP pool will lease out the router gateway and static device IPs.'
      },
      {
        id: 'q-net-33',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'Show Output',
        command: 'dig',
        difficulty: 'core',
        q: 'A user reports `portal.corp.internal` fails in their browser, while `curl http://10.8.0.15` works immediately. What does the `dig` output below confirm?',
        code: '$ dig portal.corp.internal\n;; connection timed out; no servers could be reached\n$ cat /etc/resolv.conf\nnameserver 10.8.0.254',
        options: [
          'TCP port 80 on the web server is stopped.',
          'The host cannot reach its configured DNS resolver 10.8.0.254 on UDP/TCP 53.',
          'The host lacks a local subnet route to 10.8.0.15.',
          'TLS certificates on portal.corp.internal have expired.'
        ],
        answer: 1,
        because: 'Direct IP access (`10.8.0.15`) proves routing and HTTP work; `dig` timing out points to an unreachable or blocked DNS resolver (`10.8.0.254`).'
      },
      {
        id: 'q-net-34',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'Show Output',
        command: 'show ip nat translations',
        difficulty: 'exam',
        q: 'Based on this NAT translation table, what type of NAT is active for internal host `10.1.1.50`?',
        code: 'Pro  Inside global      Inside local     Outside local    Outside global\ntcp  203.0.113.5:1024   10.1.1.50:51422  93.184.216.34:443 93.184.216.34:443\ntcp  203.0.113.5:1025   10.1.1.51:49811  93.184.216.34:443 93.184.216.34:443',
        options: [
          'Static 1-to-1 inside source NAT',
          'PAT (NAT Overload) sharing 203.0.113.5 across unique source ports',
          'Inside destination round-robin NAT',
          'Stateless NAT64 translation'
        ],
        answer: 1,
        because: 'Multiple Inside Local hosts (`10.1.1.50`, `10.1.1.51`) are multiplexed onto a single Inside Global IP (`203.0.113.5`) distinguished by translated port numbers (:1024, :1025).'
      },
      {
        id: 'q-net-35',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'iptables',
        difficulty: 'exam',
        q: 'You run `iptables -A INPUT -s 10.9.0.0/24 -p tcp --dport 22 -j ACCEPT` on a Linux host whose existing rule #1 is `-A INPUT -p tcp --dport 22 -j DROP`. Why are SSH connections from 10.9.0.5 still blocked?',
        options: [
          '-A appends the ACCEPT rule AFTER rule #1 DROP, which matches and drops first.',
          'iptables uses UDP port 22 for SSH authentication.',
          '-A INPUT only inspects outbound packets.',
          'The -s flag requires a wildcard mask instead of /24.'
        ],
        answer: 0,
        because: '`iptables` evaluates rules top-down and stops on the first match. Use `-I INPUT 1 ...` to insert the `ACCEPT` rule before the broader `DROP` rule.'
      },
      {
        id: 'q-net-36',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'Show Output',
        command: 'show access-lists',
        difficulty: 'exam',
        q: 'After applying `WEB-IN` inbound on `eth0`, users at `10.1.0.10` can reach TCP/443 on `10.2.0.10`, but ALL DNS and ICMP pings fail. Why?',
        code: 'Extended IP access list WEB-IN\n  10 permit tcp 10.1.0.0 0.0.0.255 host 10.2.0.10 eq 443 (18 matches)',
        options: [
          'Cisco ACLs enforce an invisible implicit `deny ip any any` at the end.',
          'Sequence 10 matched only UDP packets.',
          'The wildcard 0.0.0.255 denies the first 254 hosts.',
          'ACLs must be applied outbound on both interfaces.'
        ],
        answer: 0,
        because: 'Every Cisco ACL ends with an implicit `deny ip any any`. Without explicit permit rules for DNS (`udp/53`) or ICMP, those flows are dropped.'
      },
      {
        id: 'q-net-37',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'ip nat outside',
        difficulty: 'core',
        q: 'On an edge router, `ip nat inside source list 1 interface eth1 overload` is configured, yet `show ip nat translations` stays empty when LAN users browse out `eth1`. What interface commands are missing?',
        options: [
          '`ip nat inside` on the LAN interface and `ip nat outside` on eth1.',
          '`ip helper-address` on eth1.',
          '`standby 1 preempt` on the LAN interface.',
          '`no ip routing` in global configuration.'
        ],
        answer: 0,
        because: 'NAT does not translate traffic unless ingress and egress interfaces are explicitly marked `ip nat inside` and `ip nat outside`.'
      },
      {
        id: 'q-net-38',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'show ntp associations',
        difficulty: 'core',
        q: 'In `show ntp associations`, what symbol next to an NTP server IP (`*10.0.0.5`) indicates the router is actively synchronized to that reference clock?',
        options: [
          '~ (tilde)',
          '* (asterisk)',
          '# (hash)',
          'x (falseticker)'
        ],
        answer: 1,
        because: '`*` identifies the selected sys.peer currently synchronizing the system clock, whereas `x` marks an unusable falseticker and `+` marks an eligible candidate.'
      },
      {
        id: 'q-net-39',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'logging trap',
        difficulty: 'core',
        q: 'You need a router to forward `Errors` (3), `Critical` (2), `Alerts` (1), and `Emergencies` (0) to Syslog server `10.5.5.20`, while omitting informational churn. Which commands apply?',
        options: [
          'logging host 10.5.5.20 + logging trap errors',
          'logging host 10.5.5.20 + logging trap debugging',
          'snmp-server host 10.5.5.20 informational',
          'service timestamps log uptime + no logging console'
        ],
        answer: 0,
        because: '`logging trap errors` sets the ceiling at severity 3, forwarding levels 0 through 3 while dropping levels 4–7.'
      },
      {
        id: 'q-net-40',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'Troubleshooting',
        command: 'show crypto isakmp sa',
        difficulty: 'exam',
        q: 'A site-to-site IPsec tunnel between `r1` and `r2` shows `MM_NO_STATE` or fails Phase 1 in `show crypto isakmp sa`. What mismatch occurs in IKE Phase 1?',
        options: [
          'Pre-shared key, IKE encryption/hash/DH group, or peer IP mismatch.',
          'The crypto ACL permits `10.1.0.0/24` instead of `10.2.0.0/24` in Phase 2.',
          'DNS A-record TTL expired.',
          'OSPF Hello interval mismatch on Loopback0.'
        ],
        answer: 0,
        because: 'Phase 1 (`ISAKMP/IKE`) negotiates authentication (PSK/cert) and ISAKMP policy parameters (AES/SHA/DH/lifetime). Phase 2 handles transform-sets and crypto ACLs.'
      },
      {
        id: 'q-net-41',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'dhclient',
        difficulty: 'core',
        q: 'A Linux workstation moved from Building A to Building B still holds a stale lease from the old subnet. Which commands cleanly release and request a fresh DHCP lease?',
        options: [
          'dhclient -r eth0 && dhclient eth0',
          'ip link set eth0 down',
          'arp -d *',
          'systemctl restart sshd'
        ],
        answer: 0,
        because: '`dhclient -r` sends DHCPRELEASE and tears down the stale lease, and `dhclient eth0` triggers a fresh DORA handshake on the new VLAN.'
      },
      {
        id: 'q-net-42',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'ip access-group',
        difficulty: 'exam',
        q: 'To block hosts on `10.1.50.0/24` from reaching TCP/23 (Telnet) anywhere while still permitting everything else, which rule order is mandatory?',
        options: [
          'deny tcp 10.1.50.0 0.0.0.255 any eq 23  THEN  permit ip any any',
          'permit ip any any  THEN  deny tcp 10.1.50.0 0.0.0.255 any eq 23',
          'deny tcp any 10.1.50.0 0.0.0.255 eq 23  (with no permit rule)',
          'permit tcp any any eq 23'
        ],
        answer: 0,
        because: 'Because ACLs evaluate top-down and finish with an implicit `deny ip any any`, specific `deny` entries must precede the broader `permit ip any any`.'
      },
      {
        id: 'q-net-43',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'Protocol Behavior',
        command: 'access-list',
        difficulty: 'exam',
        q: 'Which statement explains the `established` keyword at the end of `permit tcp any 10.2.0.0 0.0.0.255 established` on a stateless router ACL?',
        options: [
          'Matches only return TCP segments that have the ACK or RST flag set (blocking unsolicited inbound SYN segments).',
          'Keeps stateful NAT timeout tables open indefinitely.',
          'Encrypts the TCP payload with AES-256.',
          'Forces UDP DNS replies through TCP port 53.'
        ],
        answer: 0,
        because: 'A stateless IOS ACL with `established` checks for TCP ACK (`0x10`) or RST (`0x04`) bits so outside hosts cannot initiate inbound TCP SYN handshakes.'
      },
      {
        id: 'q-net-44',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'iptables -L -v -n',
        difficulty: 'core',
        q: 'When auditing Linux host firewall rules, why include `-n` and `-v` in `iptables -L -v -n`?',
        options: [
          'Skip slow DNS lookups on IP addresses (`-n`) and display packet/byte hit counters (`-v`).',
          'Automatically flush all rules (`-n`) and turn on NAT (`-v`).',
          'Export rules in JSON format to `/var/log/iptables.json`.',
          'Restrict listing exclusively to IPv6 chains.'
        ],
        answer: 0,
        because: '`-n` prints numeric IPs/ports without reverse-DNS delays and `-v` reveals interface bindings plus live `pkts`/`bytes` hit counters to prove which rule is matching.'
      },
      {
        id: 'q-net-45',
        domain: 'Tier 3 · Services, Firewalls & VPNs',
        topic: 'CLI Syntax',
        command: 'transport input ssh',
        difficulty: 'core',
        q: 'Security audit flags Cleartext Telnet open on router VTY lines `0 4`. Which commands enforce SSH-only administrative access on VTY lines?',
        options: [
          'line vty 0 4 -> transport input ssh',
          'line vty 0 4 -> transport output telnet',
          'line con 0 -> login local',
          'no ip domain-lookup'
        ],
        answer: 0,
        because: '`transport input ssh` restricts incoming VTY terminal connections to SSH only, disabling Telnet.'
      },
      {
        id: 'q-net-46',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Show Output',
        command: 'ss -tulpn',
        difficulty: 'exam',
        q: 'A colleague claims the web app on server01 is listening on HTTPS, yet clients get Connection Refused. Examine `ss -tulpn` below. What is true?',
        code: '$ ss -tulpn\nNetid State  Local Address:Port  Peer Address:Port Process\ntcp   LISTEN 127.0.0.1:443       0.0.0.0:*         users:(("nginx",pid=812,fd=6))\ntcp   LISTEN 0.0.0.0:22          0.0.0.0:*         users:(("sshd",pid=410,fd=3))',
        options: [
          'nginx is bound only to loopback 127.0.0.1:443, so remote clients over eth0 receive TCP RST.',
          'sshd is blocking TCP port 443 on 0.0.0.0.',
          'nginx is listening on UDP instead of TCP.',
          'The Linux firewall `ufw` dropped the SYN packet silently.'
        ],
        answer: 0,
        because: 'Binding to `127.0.0.1:443` accepts local-host connections only; remote traffic arriving on the NIC IP finds no socket listening and returns TCP Reset (Connection Refused).'
      },
      {
        id: 'q-net-47',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Show Output',
        command: 'tcpdump',
        difficulty: 'exam',
        q: 'Interpret this live `tcpdump` capture when client `10.1.0.15` attempts HTTP (`8080`) toward `10.2.0.10`. What is happening?',
        code: '# tcpdump -ni eth0 host 10.2.0.10 and port 8080\n12:01:02.101 IP 10.1.0.15.51234 > 10.2.0.10.8080: Flags [S], seq 1001, win 64240\n12:01:02.103 IP 10.2.0.10.8080 > 10.1.0.15.51234: Flags [R.], seq 0, ack 1002, win 0',
        options: [
          'The server actively rejected the TCP connection (`R.` = RST-ACK) because port 8080 is closed or rejected by policy.',
          'A silent firewall dropped the initial SYN packet.',
          'The three-way handshake succeeded and TLS negotiation started.',
          'Path MTU is too small for the HTTP GET payload.'
        ],
        answer: 0,
        because: '`Flags [R.]` (RST+ACK) means the packet reached a device or host that actively refused port 8080, unlike a silent drop which produces repeated `[S]` retransmissions.'
      },
      {
        id: 'q-net-48',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'CLI Syntax',
        command: 'tcpdump',
        difficulty: 'core',
        q: 'Which `tcpdump` invocation captures ICMP traffic on interface `eth1` without performing slow DNS name lookups?',
        options: [
          'tcpdump -ni eth1 icmp',
          'tcpdump -a eth1 --proto ping',
          'ss -ni eth1 icmp',
          'traceroute -i eth1 icmp'
        ],
        answer: 0,
        because: '`-n` disables host/port name resolution, `-i eth1` selects the capture NIC, and `icmp` is the BPF filter.'
      },
      {
        id: 'q-net-49',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Show Output',
        command: 'show ip bgp summary',
        difficulty: 'exam',
        q: 'You run `show ip bgp summary` on border router `r1` (AS 65001) and see neighbor `198.51.100.2` stuck in `Active`. What does `Active` mean in BGP?',
        code: 'Neighbor       V    AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd\n198.51.100.2   4 65002       0       0        1    0    0 00:12:41 Active',
        options: [
          'The BGP peering is healthy and actively forwarding prefixes.',
          'The router is actively trying to initiate a TCP port 179 session, which has not reached Established.',
          'Route summarization suppressed all received prefixes.',
          'BGP detected a routing loop and shut down the neighbor permanently.'
        ],
        answer: 1,
        because: 'In BGP FSM, `Idle` / `Active` / `Connect` are non-established states (`Active` means actively dialing TCP/179 due to wrong peer IP, ASN mismatch, ACL blocking 179, or missing `ebgp-multihop`). Established shows a numeric `State/PfxRcd`.'
      },
      {
        id: 'q-net-50',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'CLI Syntax',
        command: 'ip prefix-list',
        difficulty: 'exam',
        q: 'Which prefix-list entry permits ONLY `/24` subnets within `192.168.0.0/16` (and rejects `/16` or `/25` prefixes)?',
        options: [
          'ip prefix-list BRANCH permit 192.168.0.0/16 ge 24 le 24',
          'ip prefix-list BRANCH permit 192.168.0.0/16 le 24',
          'ip prefix-list BRANCH permit 192.168.0.0/24',
          'ip prefix-list BRANCH permit 192.168.0.0/16'
        ],
        answer: 0,
        because: '`192.168.0.0/16 ge 24 le 24` checks the first 16 bits match `192.168` AND enforces a prefix length exactly equal to `/24`.'
      },
      {
        id: 'q-net-51',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Troubleshooting',
        command: 'ping -M do -s',
        difficulty: 'exam',
        q: 'Small SSH keystrokes work across a GRE tunnel, yet large `scp` transfers or HTTPS pages stall indefinitely. Which test pinpoints Path MTU blackholing?',
        options: [
          'ping -M do -s 1472 <target> (DF bit set with full payload) to check where oversized frames fail',
          'traceroute -T 22 <target> with default 60-byte packets',
          'arp -a to inspect GRE MAC addresses',
          'ip route get <target>'
        ],
        answer: 0,
        because: 'GRE/IPsec encapsulation shrinks effective tunnel MTU (e.g. 1476 or 1400 bytes). If ICMP Type 3 Code 4 (Fragmentation Needed) is blocked, setting `DF` (`-M do -s 1472`) exposes the PMTUD drop.'
      },
      {
        id: 'q-net-52',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Show Output',
        command: 'traceroute',
        difficulty: 'core',
        q: 'During a `traceroute 10.50.0.10`, hops 1 and 2 reply normally, hops 3–5 print `* * *`, and hop 6 responds from `10.50.0.10` (`21 ms`). What does this indicate?',
        options: [
          'A routing loop exists between hops 3 and 5.',
          'Intermediate devices at hops 3–5 drop or deprioritize TTL-expired ICMP replies, while end-to-end forwarding works.',
          'Packets are dropped permanently at hop 3.',
          'DNS failed on hops 3 through 5.'
        ],
        answer: 1,
        because: 'Because hop 6 (the destination) answered with low latency, packets crossed hops 3–5 successfully; those routers simply rate-limit or block control-plane ICMP Time Exceeded generation.'
      },
      {
        id: 'q-net-53',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'CLI Syntax',
        command: 'network mask',
        difficulty: 'exam',
        q: 'You configure `network 198.51.100.0` under `router bgp 65001`, yet `show ip bgp` stays empty even though `198.51.100.0/25` is in the routing table. Why?',
        options: [
          'BGP `network` requires an exact prefix AND `mask 255.255.255.128` match in the RIB (classful omission defaults to /24 here).',
          'BGP requires `passive-interface` on loopback interfaces.',
          'iBGP cannot advertise /25 prefixes.',
          'BGP drops prefixes unless `no auto-summary` is run on switches.'
        ],
        answer: 0,
        because: 'Without `mask 255.255.255.128`, `198.51.100.0` implies the classful `/24` mask, which does not exactly match the `/25` route in the routing table.'
      },
      {
        id: 'q-net-54',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Protocol Behavior',
        command: 'ss',
        difficulty: 'exam',
        q: 'On a busy proxy server, `ss -tan state syn-recv | wc -l` climbs into the thousands while valid users cannot connect. What attack or failure pattern is shown?',
        options: [
          'A TCP SYN flood leaving half-open handshakes queued waiting for final ACKs.',
          'ARP cache poisoning on the switch management VLAN.',
          'OSPF Area 0 LSA flooding storm.',
          'Normal HTTP/2 connection keepalive behavior.'
        ],
        answer: 0,
        because: 'Large counts of `SYN-RECV` sockets indicate incomplete TCP 3-way handshakes — classic SYN flood exhaustion or asymmetric return routing.'
      },
      {
        id: 'q-net-55',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'CLI Syntax',
        command: 'iperf3',
        difficulty: 'core',
        q: 'Which `iperf3` client command measures bidirectional or UDP throughput at 50 Mbps toward server `10.4.0.10`?',
        options: [
          'iperf3 -c 10.4.0.10 -u -b 50M',
          'iperf3 -s 10.4.0.10 --udp 50M',
          'ping -f 10.4.0.10 -b 50M',
          'netstat -c 10.4.0.10 -u 50M'
        ],
        answer: 0,
        because: '`-c` runs client mode against the server IP, `-u` selects UDP, and `-b 50M` targets 50 Mbps.'
      },
      {
        id: 'q-net-56',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'CLI Syntax',
        command: 'ethtool',
        difficulty: 'core',
        q: 'Which Linux command displays hardware link speed, duplex negotiation, and driver RX/TX ring errors on `eth0`?',
        options: [
          'ethtool eth0 (and ethtool -S eth0)',
          'ip neighbour flush eth0',
          'dig eth0 link',
          'sysctl -a eth0'
        ],
        answer: 0,
        because: '`ethtool <iface>` reports negotiated speed/duplex/link detected, and `-S` outputs NIC driver hardware statistics.'
      },
      {
        id: 'q-net-57',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Troubleshooting',
        command: 'sysctl',
        difficulty: 'exam',
        q: 'You turned a Linux VM into an inline two-NIC router (`eth0` and `eth1`), added static routes, and verified interfaces are UP, yet packets never cross from `eth0` to `eth1`. What kernel parameter must be enabled?',
        options: [
          'net.ipv4.ip_forward = 1 (via `sysctl -w net.ipv4.ip_forward=1`)',
          'net.ipv4.icmp_echo_ignore_all = 1',
          'net.ipv4.tcp_syncookies = 0',
          'net.core.somaxconn = 128'
        ],
        answer: 0,
        because: 'Linux hosts disable IPv4 packet forwarding between interfaces by default (`net.ipv4.ip_forward = 0`).'
      },
      {
        id: 'q-net-58',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Protocol Behavior',
        command: 'ip route get',
        difficulty: 'core',
        q: 'Before editing firewall rules, you want to verify the exact egress interface, source IP, and next-hop gateway the Linux kernel will pick for destination `198.51.100.44`. Which command gives that immediately?',
        options: [
          'ip route get 198.51.100.44',
          'arp -n 198.51.100.44',
          'ss -r 198.51.100.44',
          'host 198.51.100.44'
        ],
        answer: 0,
        because: '`ip route get <dest>` queries the live FIB decision and prints `via <gw> dev <iface> src <local-ip>`.'
      },
      {
        id: 'q-net-59',
        domain: 'Tier 4 · BGP, WAN & Packet Triage',
        topic: 'Show Output',
        command: 'show ip bgp',
        difficulty: 'exam',
        q: 'In `show ip bgp`, prefix `198.51.100.0/24` appears in the BGP table with a valid `*` mark, but lacks the `>` (best) symbol and is NOT in `show ip route`. Why?',
        code: 'Network          Next Hop            Metric LocPrf Weight Path\n*  198.51.100.0  10.255.0.2               0    100      0 65100 i',
        options: [
          'The BGP Next Hop 10.255.0.2 is unreachable in the local routing table (RIB failure / inaccessible next hop).',
          'Weight 0 prevents any prefix from entering the routing table.',
          'Origin code `i` (IGP) disables route installation.',
          'Local Preference 100 is below the Cisco minimum.'
        ],
        answer: 0,
        because: 'BGP never selects a path as best (`>`) or installs it into the RIB unless the router already has a reachable IGP/static route to the BGP Next-Hop IP (`10.255.0.2`).'
      },
      {
        id: 'q-net-60',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Incident Triage',
        command: 'systemctl status',
        difficulty: 'exam',
        q: 'During the P1 portal outage, `ping 10.2.0.10` succeeds from user workstations, `ss -tulpn` on the web server shows nothing on TCP/443, and `curl http://127.0.0.1:443` fails locally. What is your next step?',
        options: [
          'Inspect and restart/fix the web service on the Linux server (`systemctl status nginx` / error logs) rather than editing router ACLs.',
          'Clear OSPF processes on the core router.',
          'Enable `ip nat overload` on the access switch.',
          'Flush the DNS cache on all client laptops.'
        ],
        answer: 0,
        because: 'ICMP reachability proves L2/L3 routing works; nothing listening on local `:443` proves the outage is service-level on the Linux host.'
      },
      {
        id: 'q-net-61',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'CLI Syntax',
        command: 'fail2ban-client',
        difficulty: 'core',
        q: 'An engineer mistyped their SSH password 6 times and got locked out of bastion01, while other admins can SSH in normally. Which command checks and unbans their IP in Fail2Ban?',
        options: [
          'fail2ban-client status sshd && fail2ban-client set sshd unbanip <ip>',
          'iptables -F INPUT',
          'userdel -r <engineer>',
          'systemctl disable sshd'
        ],
        answer: 0,
        because: 'Inspecting the `sshd` jail with `fail2ban-client status sshd` and unbanning only the legitimate IP restores access without disabling the host firewall.'
      },
      {
        id: 'q-net-62',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Incident Triage',
        command: 'show snort',
        difficulty: 'exam',
        q: 'After an IDS/IPS update, legitimate SMB backups between `10.2.0.20` and `10.4.0.20` start failing mid-transfer, and Snort logs drops on SID `1000899`. What is the safest remediation?',
        options: [
          'Disable or suppress only false-positive SID 1000899 (or scope an exception for that trusted backup flow) while keeping inline IPS active for real exploits.',
          'Switch the entire IPS engine off permanently.',
          'Permit `ip any any` at the edge firewall.',
          'Remove VLAN tagging on the storage switch.'
        ],
        answer: 0,
        because: 'Targeted tuning of a single noisy SID preserves IPS protection against malware and exploits while restoring legitimate business traffic.'
      },
      {
        id: 'q-net-63',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Security Policy',
        command: 'usermod -L',
        difficulty: 'exam',
        q: 'Incident Response confirms a contractor account (`temp_ops`) was compromised and is scanning internal subnets from `198.51.100.88`. Which two actions provide cross-track containment?',
        options: [
          'Lock the Linux account (`usermod -L` / strip sudo) AND deny `198.51.100.88` on the perimeter network ACL without interrupting legitimate admins.',
          'Shut down eth0 on the core router serving the entire company.',
          'Disable SSH for all engineering teams.',
          'Delete `/etc/resolv.conf` on the database server.'
        ],
        answer: 0,
        because: 'Defense-in-depth containment neutralizes both the compromised credential on the Linux host and the attacker source IP at the network boundary without causing collateral outage.'
      },
      {
        id: 'q-net-64',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Troubleshooting',
        command: 'sshd -T',
        difficulty: 'core',
        q: 'You edited `/etc/ssh/sshd_config` to set `PermitRootLogin no` and `AllowGroups netops`. Before reloading `sshd` over a remote session, which command checks syntax safety?',
        options: [
          'sshd -t',
          'ssh-keygen -l',
          'iptables -C',
          'kill -9 $(pidof sshd)'
        ],
        answer: 0,
        because: '`sshd -t` parses the configuration and validates syntax without restarting the daemon, avoiding remote lockouts.'
      },
      {
        id: 'q-net-65',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'CLI Syntax',
        command: 'resolvectl status',
        difficulty: 'core',
        q: 'On a modern Ubuntu/systemd Linux host, which command shows active per-interface DNS servers, search domains, and DNSSEC status?',
        options: [
          'resolvectl status',
          'arp -e',
          'route -n',
          'netstat -s'
        ],
        answer: 0,
        because: '`resolvectl status` inspects `systemd-resolved` per-link DNS configuration and active upstream resolvers.'
      },
      {
        id: 'q-net-66',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Troubleshooting',
        command: 'journalctl -u',
        difficulty: 'core',
        q: 'A DHCP/DNS daemon failed to start after a config edit. Which command displays only recent logs for `named` or `isc-dhcp-server`?',
        options: [
          'journalctl -u named -n 50 --no-pager',
          'show logging console',
          'ss -ltnp',
          'df -h /var/log'
        ],
        answer: 0,
        because: '`journalctl -u <unit>` filters systemd journal logs specifically for that service unit.'
      },
      {
        id: 'q-net-67',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Incident Triage',
        command: 'ip route',
        difficulty: 'exam',
        q: 'When fixing a live multi-fault incident, why must an engineer verify BOTH before and after making a single controlled configuration change?',
        options: [
          'A single command returning exit code 0 proves only syntax acceptance, not end-to-end recovery across layers.',
          'Routers delete running-config automatically unless `show run` is typed twice.',
          'OSPF refuses to converge until `ping` is executed.',
          'Linux kernels undo `ip route add` after 30 seconds unless verified.'
        ],
        answer: 0,
        because: 'Inspect -> change -> verify isolates cause and effect: syntax acceptance never proves reachability or that unintended traffic was not broken.'
      },
      {
        id: 'q-net-68',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Security Policy',
        command: 'access-class',
        difficulty: 'exam',
        q: 'On a Cisco router, you created ACL `MGMT-ONLY` permitting `10.10.99.0/24`. How do you restrict SSH administration into the router itself without affecting transit traffic?',
        options: [
          'Apply `access-class MGMT-ONLY in` under `line vty 0 4`.',
          'Apply `ip access-group MGMT-ONLY in` on every routed uplink.',
          'Set `passive-interface default` under OSPF.',
          'Add `no shutdown` on Loopback0.'
        ],
        answer: 0,
        because: '`access-class <acl> in` on VTY lines restricts management-plane logins to the router without blocking transit packets routed across data interfaces.'
      },
      {
        id: 'q-net-69',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Troubleshooting',
        command: 'nc -zv',
        difficulty: 'core',
        q: 'Unlike ICMP `ping`, which Linux command tests whether a specific remote TCP service port (`10.4.0.10:5432`) accepts a 3-way handshake?',
        options: [
          'nc -zv 10.4.0.10 5432',
          'arp -a 10.4.0.10',
          'ip link show 5432',
          'nslookup 10.4.0.10'
        ],
        answer: 0,
        because: 'Netcat `nc -zv <host> <port>` attempts a TCP handshake on the exact application port without sending application payload, proving both firewall pass and daemon listen state.'
      },
      {
        id: 'q-net-70',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Incident Triage',
        command: 'show running-config',
        difficulty: 'exam',
        q: 'You restored HTTPS after an outage caused by a misplaced ACL deny rule on `eth0`. Before closing the P1 ticket, what two checks complete verification?',
        options: [
          'Verify HTTPS succeeds from authorized clients AND verify restricted admin ports (Telnet/unauthorized SSH) remain blocked, then save config (`copy run start` / checkpoint).',
          'Immediately reload the router to test cold boot.',
          'Delete the ACL entirely so future changes cannot break HTTPS.',
          'Clear all syslog buffers so alerts disappear.'
        ],
        answer: 0,
        because: 'Complete verification tests both positive service restoration and negative security policy compliance before saving configuration state.'
      },
      {
        id: 'q-net-71',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'Show Output',
        command: 'ip link show',
        difficulty: 'core',
        q: 'Inspect the Linux NIC output below. What hardware event explains `NO-CARRIER`?',
        code: '2: eth0: <NO-CARRIER,BROADCAST,MULTICAST,UP> mtu 1500 state DOWN mode DEFAULT\n    link/ether 52:54:00:12:34:56 brd ff:ff:ff:ff:ff:ff',
        options: [
          'The NIC is administratively UP, but no physical Layer 1 link/cable signal is detected from the switch.',
          'The NIC lacks an IPv4 address in `/etc/netplan`.',
          'systemd-resolved crashed.',
          'An iptables rule dropped all Ethernet frames.'
        ],
        answer: 0,
        because: '`UP` flag means the admin turned the NIC up, while `NO-CARRIER` / `state DOWN` means Layer 1 physical signal is missing (unplugged cable, dead SFP, or shut switchport).'
      },
      {
        id: 'q-net-72',
        domain: 'Tier 5 · Linux + Network Incident Ops',
        topic: 'CLI Syntax',
        command: 'nmcli',
        difficulty: 'core',
        q: 'Which NetworkManager CLI command shows configured connection profiles alongside active device states on RHEL/Ubuntu systems?',
        options: [
          'nmcli device status && nmcli connection show',
          'nmtui --flush-routes',
          'iwconfig --all',
          'sysctl net.nmcli.status'
        ],
        answer: 0,
        because: '`nmcli device status` displays physical/virtual interface link status and `nmcli connection show` lists saved NetworkManager profiles.'
      }
    ],

    ccna: [
      {
        id: 'q-ccna-01',
        domain: '1.0 Network Fundamentals',
        topic: 'Subnetting',
        command: 'Subnet Calculation',
        difficulty: 'core',
        q: 'A branch requires 58 usable host IPv4 addresses on one VLAN and 12 usable hosts on a second VLAN using VLSM from `192.168.100.0/24`. Which masks minimize wasted addresses?',
        options: [
          '/25 and /27',
          '/26 and /28',
          '/26 and /29',
          '/24 and /30'
        ],
        answer: 1,
        because: 'A `/26` yields `64 - 2 = 62` usable hosts (fits 58), and a `/28` yields `16 - 2 = 14` usable hosts (fits 12). `/29` only provides 6 usable hosts.'
      },
      {
        id: 'q-ccna-02',
        domain: '1.0 Network Fundamentals',
        topic: 'IPv6',
        command: 'show ipv6 interface brief',
        difficulty: 'exam',
        q: 'Inspect the router output below. How does R1 use the `FE80::1` address shown on `Gi0/0`?',
        code: 'R1# show ipv6 interface brief\nGigabitEthernet0/0     [up/up]\n    FE80::1\n    2001:DB8:10:1::1',
        options: [
          'It acts as a private RFC 1918 NAT address for internet egress.',
          'It serves as a link-local address limited strictly to the local wire for NDP and next-hop routing.',
          'It is an anycast address shared across all routers worldwide.',
          'It indicates IPv6 Duplicate Address Detection failed.'
        ],
        answer: 1,
        because: '`FE80::/10` is IPv6 link-local unicast: non-routable across routers, mandatory for Neighbor Discovery, and commonly used as the next-hop in dynamic routing.'
      },
      {
        id: 'q-ccna-03',
        domain: '1.0 Network Fundamentals',
        topic: 'Physical Layer',
        command: 'show interfaces',
        difficulty: 'exam',
        q: 'A 100 Mbps copper link runs for 135 meters over Cat5e between two switches and shows excessive FCS/CRC errors and intermittent drops. What physical standard limit was violated?',
        options: [
          'Maximum 100BASE-TX copper horizontal cable length is 100 meters.',
          'Cat5e supports only half-duplex above 10 Mbps.',
          '100BASE-TX requires single-mode fiber beyond 50 meters.',
          'Copper Ethernet requires identical PoE wattage on both ends.'
        ],
        answer: 0,
        because: 'IEEE 802.3 twisted-pair copper standards (`100BASE-TX` / `1000BASE-T`) specify a maximum 100 m (328 ft) channel distance; longer runs require fiber optics (`1000BASE-SX/LX`).'
      },
      {
        id: 'q-ccna-04',
        domain: '1.0 Network Fundamentals',
        topic: 'Physical Layer',
        command: 'show interfaces',
        difficulty: 'exam',
        q: 'Two buildings are 2.4 km apart. Which Ethernet SFP optic and cabling standard reliably connects the campus cores?',
        options: [
          '1000BASE-T over Cat6A',
          '1000BASE-SX over OM3 multimode fiber',
          '1000BASE-LX over OS2 single-mode fiber',
          '100BASE-FX over straight-through UTP'
        ],
        answer: 2,
        because: '`1000BASE-LX` over single-mode fiber (SMF) reaches up to 5–10 km, whereas `1000BASE-SX` (multimode) tops out around 550 m and copper UTP stops at 100 m.'
      },
      {
        id: 'q-ccna-05',
        domain: '1.0 Network Fundamentals',
        topic: 'Protocol Behavior',
        command: 'TCP vs UDP',
        difficulty: 'core',
        q: 'Which pair of applications relies on UDP for low-latency/stateless transport rather than TCP session windowing?',
        options: [
          'SSH and HTTPS',
          'TFTP and VoIP RTP media streams',
          'BGP and Telnet',
          'FTP control and SMTP'
        ],
        answer: 1,
        because: 'TFTP (UDP/69), DHCP (UDP/67-68), SNMP (UDP/161), and RTP voice/video use UDP; SSH/HTTPS/BGP/Telnet/FTP/SMTP use TCP.'
      },
      {
        id: 'q-ccna-06',
        domain: '1.0 Network Fundamentals',
        topic: 'Virtualization',
        command: 'vSwitch / Hypervisor',
        difficulty: 'core',
        q: 'In an ESXi or KVM virtualization cluster, multiple VMs in VLAN 10 and VLAN 20 sit on one physical host sharing two 10G NIC uplinks. How should the upstream physical switchports be configured?',
        options: [
          'As 802.1Q trunk ports carrying VLANs 10 and 20 (matching the hypervisor vSwitch port groups).',
          'As `switchport access vlan 1` with `shutdown`.',
          'As routed `no switchport` interfaces running OSPF with each VM.',
          'With `duplex half` so the vSwitch avoids collisions.'
        ],
        answer: 0,
        because: 'The virtual switch tags VM frames per port group; physical uplink ports on the Top-of-Rack switch must trunk those VLANs cleanly.'
      },
      {
        id: 'q-ccna-07',
        domain: '1.0 Network Fundamentals',
        topic: 'Architecture',
        command: 'Spine-Leaf vs Three-Tier',
        difficulty: 'exam',
        q: 'Why do modern data centers favor a two-tier Spine-Leaf Clos fabric over traditional three-tier Access-Distribution-Core designs?',
        options: [
          'Every leaf connects to every spine via L3 ECMP, guaranteeing predictable east-west hop count and eliminating blocked STP links.',
          'Spine-Leaf disables IP addressing in favor of Layer 2 hubs.',
          'Leaf switches connect directly to one another in a daisy-chain ring.',
          'Spine switches operate exclusively at 100 Mbps half-duplex.'
        ],
        answer: 0,
        because: 'Spine-Leaf gives uniform two-hop east-west latency and active-active equal-cost multipath bandwidth across all uplinks without STP blocking.'
      },
      {
        id: 'q-ccna-08',
        domain: '1.0 Network Fundamentals',
        topic: 'IPv6',
        command: 'ipv6 address',
        difficulty: 'exam',
        q: 'Compress the IPv6 address `2001:0db8:0000:0000:004a:0000:0000:0001` into valid canonical RFC 5952 notation.',
        options: [
          '2001:db8::4a::1',
          '2001:db8::4a:0:0:1',
          '2001:db8:0:0:4a::1',
          '2001:0db8::4a:0:0:1'
        ],
        answer: 1,
        because: 'Leading zeros are omitted (`0db8` -> `db8`, `004a` -> `4a`, `0001` -> `1`), `::` can appear only ONCE, and RFC 5952 puts `::` on the leftmost longest run (both are 2 hextets, so leftmost wins -> `2001:db8::4a:0:0:1`).'
      },
      {
        id: 'q-ccna-09',
        domain: '1.0 Network Fundamentals',
        topic: 'IPv6',
        command: 'ipv6 unicast-routing',
        difficulty: 'core',
        q: 'You configured `ipv6 address 2001:db8:1::1/64` on R1 `eth0` and `2001:db8:2::1/64` on `eth1`. Hosts on Subnet 1 still cannot ping hosts on Subnet 2 until you run which global command?',
        options: [
          'ipv6 unicast-routing',
          'ipv6 enable',
          'ip routing',
          'ipv6 nd ra suppress'
        ],
        answer: 0,
        because: 'Cisco IOS disables IPv6 packet forwarding and Router Advertisements globally by default until `ipv6 unicast-routing` is configured.'
      },
      {
        id: 'q-ccna-10',
        domain: '1.0 Network Fundamentals',
        topic: 'Subnetting',
        command: 'Broadcast Address',
        difficulty: 'core',
        q: 'Which of the following IPv4 addresses can be assigned to a host interface when the subnet mask is `255.255.255.240` (`/28`)?',
        options: [
          '172.16.4.32',
          '172.16.4.47',
          '172.16.4.46',
          '172.16.4.64'
        ],
        answer: 2,
        because: 'With `/28` (block size 16), subnets start on multiples of 16 (`.0`, `.16`, `.32`, `.48`, `.64`). In `172.16.4.32/28`, `.32` is network, `.47` is broadcast, and `.33`–`.46` are usable host IPs.'
      },
      {
        id: 'q-ccna-11',
        domain: '1.0 Network Fundamentals',
        topic: 'Show Output',
        command: 'show power inline',
        difficulty: 'core',
        q: 'A new Wi-Fi 6E access point requesting 25.5W keeps rebooting when plugged into an older PoE switch port. Which PoE standard must the switch support?',
        options: [
          'IEEE 802.3af (PoE, max 15.4W)',
          'IEEE 802.3at (PoE+, up to 30W)',
          'IEEE 802.1Q (VLAN tagging)',
          'IEEE 802.3ad (LACP)'
        ],
        answer: 1,
        because: '802.3af caps at 15.4W PSE (12.95W PD), while 802.3at (PoE+) supplies up to 30W PSE (~25.5W PD) and 802.3bt supplies 60W–90W.'
      },
      {
        id: 'q-ccna-12',
        domain: '1.0 Network Fundamentals',
        topic: 'Protocol Behavior',
        command: 'ipv6 multicast',
        difficulty: 'exam',
        q: 'Which IPv6 multicast group addresses target all IPv6 nodes vs all IPv6 routers on the local link?',
        options: [
          'FF02::1 (all nodes) and FF02::2 (all routers)',
          'FF02::5 (all nodes) and FF02::6 (all routers)',
          'FE80::1 (all nodes) and FE80::2 (all routers)',
          'FF00::1 (all nodes) and 224.0.0.2 (all routers)'
        ],
        answer: 0,
        because: '`FF02::1` reaches all link-local IPv6 nodes (e.g. Router Advertisements), while `FF02::2` targets all routers on the link (Router Solicitations).'
      },
      {
        id: 'q-ccna-13',
        domain: '1.0 Network Fundamentals',
        topic: 'Troubleshooting',
        command: 'show interfaces',
        difficulty: 'exam',
        q: 'In `show interfaces Gi0/1`, what causes the counter `Runts` to increment steadily?',
        options: [
          'Frames smaller than the 64-byte Ethernet minimum (often due to half-duplex collisions).',
          'Frames larger than 1518 bytes sent without jumbo-frame MTU.',
          'Multicast packets forwarded out an access port.',
          'Packets dropped by an outbound extended ACL.'
        ],
        answer: 0,
        because: 'Runts are frames under 64 bytes with bad FCS (collision fragments or failing hardware), whereas Giants exceed the 1518-byte (or 1522 tagged) max Ethernet size.'
      },
      {
        id: 'q-ccna-14',
        domain: '1.0 Network Fundamentals',
        topic: 'IPv6',
        command: 'ipv6 address autoconfig',
        difficulty: 'exam',
        q: 'When SLAAC builds the 64-bit interface ID via Modified EUI-64 from MAC address `0011.2233.4455`, what is the resulting EUI-64 suffix?',
        options: [
          '0211:22ff:fe33:4455',
          '0011:22ff:fe33:4455',
          '0211:2233:fffe:4455',
          'fe80:22ff:fe33:4455'
        ],
        answer: 0,
        because: 'EUI-64 inserts `FFFE` in the middle (`0011:22ff:fe33:4455`) and flips the 7th U/L bit (`00` -> `02`), yielding `0211:22ff:fe33:4455`.'
      },
      {
        id: 'q-ccna-15',
        domain: '1.0 Network Fundamentals',
        topic: 'Architecture',
        command: 'SOHO / Cloud Connectivity',
        difficulty: 'core',
        q: 'Which statement accurately describes a collapsed-core campus LAN architecture?',
        options: [
          'Distribution and Core functions are combined into a single layer of switches for mid-sized buildings.',
          'Access switches connect directly to the Internet without routers.',
          'Every workstation runs BGP directly to the ISP.',
          'VLANs are prohibited on collapsed-core uplinks.'
        ],
        answer: 0,
        because: 'A two-tier collapsed-core merges Distribution and Core into one resilient L3/L2 switching pair, reducing cost and latency for smaller sites.'
      },
      {
        id: 'q-ccna-16',
        domain: '2.0 Network Access',
        topic: 'Show Output',
        command: 'show interfaces trunk',
        difficulty: 'exam',
        q: 'Inspect the trunk outputs between SW1 and SW2. What warning does CDP/STP emit and what happens to untagged frames?',
        code: 'SW1# show interfaces Gi0/1 trunk\nPort  Mode  Encapsulation  Status    Native vlan\nGi0/1 on    802.1q         trunking  10\nSW2# show interfaces Gi0/1 trunk\nPort  Mode  Encapsulation  Status    Native vlan\nGi0/1 on    802.1q         trunking  99',
        options: [
          'Native VLAN mismatch: CDP reports it, and PVST+ blocks the port as PVID-inconsistent for VLANs 10 and 99, so untagged frames do not leak between them.',
          '802.1Q encapsulation mismatch shuts down Gi0/1.',
          'Both switches add double Q-in-Q tags automatically.',
          'Only VLAN 1 frames can cross Gi0/1.'
        ],
        answer: 0,
        because: 'Native VLAN frames cross 802.1Q trunks untagged, so mismatched native VLANs would leak traffic between VLAN 10 and VLAN 99. CDP logs a native VLAN mismatch, and PVST+ detects the BPDUs arriving in the wrong VLAN and blocks the port for both VLANs (PVID-inconsistent) until the native VLANs match.'
      },
      {
        id: 'q-ccna-17',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'spanning-tree bpduguard',
        difficulty: 'exam',
        q: 'You configure `spanning-tree portfast` and `spanning-tree bpduguard enable` on access switchport `Gi0/5`. A user plugs in an unmanaged switch sending BPDUs. What happens?',
        options: [
          'Gi0/5 enters `err-disabled` immediately to protect the STP topology.',
          'Gi0/5 transitions to Root Port and moves the root bridge to the user switch.',
          'Gi0/5 keeps forwarding frames while stripping the 802.1Q tag.',
          'Gi0/5 drops only CDP packets.'
        ],
        answer: 0,
        because: 'BPDU Guard shuts down (`err-disabled`) any PortFast port that receives a BPDU, blocking accidental loops or rogue root elections.'
      },
      {
        id: 'q-ccna-18',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'spanning-tree guard root',
        difficulty: 'exam',
        q: 'How does Root Guard (`spanning-tree guard root`) differ from BPDU Guard on a distribution switch downlink?',
        options: [
          'Root Guard allows normal BPDUs, but puts the port in `root-inconsistent` blocking only if a SUPERIOR BPDU arrives trying to seize the root bridge.',
          'Root Guard err-disables the port on ANY incoming BPDU.',
          'Root Guard disables Spanning Tree completely on the VLAN.',
          'Root Guard forces the port into LACP Active mode.'
        ],
        answer: 0,
        because: 'Root Guard protects root bridge placement while permitting downstream switches to send normal inferior BPDUs; it blocks (`root-inconsistent`) only on superior BPDUs and recovers automatically once they stop.'
      },
      {
        id: 'q-ccna-19',
        domain: '2.0 Network Access',
        topic: 'Show Output',
        command: 'show cdp neighbors detail',
        difficulty: 'core',
        q: 'A Cisco router connects to a third-party vendor switch. `show cdp neighbors` is empty even though the link is `up/up`. Which command discovers the non-Cisco neighbor?',
        options: [
          'lldp run (globally) followed by `show lldp neighbors`',
          'cdp enable',
          'show arp',
          'show spanning-tree root'
        ],
        answer: 0,
        because: 'CDP is Cisco-proprietary; IEEE 802.1AB LLDP (`lldp run` / `show lldp neighbors`) discovers multi-vendor neighbors at Layer 2.'
      },
      {
        id: 'q-ccna-20',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'channel-group',
        difficulty: 'exam',
        q: 'Which two interface configurations will successfully bundle links into an LACP EtherChannel?',
        options: [
          'SW1: `channel-group 1 mode passive` / SW2: `channel-group 1 mode passive`',
          'SW1: `channel-group 1 mode active` / SW2: `channel-group 1 mode passive`',
          'SW1: `channel-group 1 mode desirable` / SW2: `channel-group 1 mode active`',
          'SW1: `channel-group 1 mode on` / SW2: `channel-group 1 mode active`'
        ],
        answer: 1,
        because: 'LACP requires at least one end in `active` (`active-active` or `active-passive`). `desirable` is PAgP (incompatible with LACP), and `on` sends no negotiation PDUs.'
      },
      {
        id: 'q-ccna-21',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'encapsulation dot1q',
        difficulty: 'exam',
        q: 'When configuring Router-on-a-Stick inter-VLAN routing on `Gi0/0.20` for VLAN 20, which subinterface commands are required?',
        options: [
          'encapsulation dot1Q 20  and  ip address 10.20.0.1 255.255.255.0',
          'switchport trunk allowed vlan 20  and  no shutdown',
          'ip nat inside  and  channel-group 20 mode on',
          'vlan 20  and  ip address dhcp'
        ],
        answer: 0,
        because: 'Router subinterfaces require `encapsulation dot1Q <vlan-id>` before accepting an IPv4 address for that VLAN, plus `no shutdown` on the parent physical port.'
      },
      {
        id: 'q-ccna-22',
        domain: '2.0 Network Access',
        topic: 'Show Output',
        command: 'show spanning-tree',
        difficulty: 'exam',
        q: 'When two ports on a non-root switch have equal root path cost to the root bridge, what is the NEXT tie-breaker STP uses to choose the Root Port?',
        options: [
          'Lowest sending neighbor Bridge ID, then lowest sender Port ID (Port Priority + Port Number).',
          'Highest local interface IPv4 address.',
          'Highest MAC address on the local switch.',
          'Random hash based on VLAN ID.'
        ],
        answer: 0,
        because: 'STP Root Port selection order: 1) Lowest cumulative path cost to root, 2) Lowest upstream sender Bridge ID, 3) Lowest upstream sender Port ID, 4) Lowest local receiver Port ID.'
      },
      {
        id: 'q-ccna-23',
        domain: '2.0 Network Access',
        topic: 'Wireless',
        command: 'WLC Architecture',
        difficulty: 'core',
        q: 'In a Cisco split-MAC lightweight AP deployment, which UDP ports establish the CAPWAP Control (DTLS) and Data tunnels to the WLC?',
        options: [
          'UDP 5246 (control) and UDP 5247 (data)',
          'TCP 22 (control) and UDP 161 (data)',
          'UDP 67 (control) and GRE 47 (data)',
          'TCP 443 (control) and UDP 500 (data)'
        ],
        answer: 0,
        because: 'CAPWAP uses UDP port 5246 for DTLS-encrypted control messages and UDP port 5247 for tunneled wireless client data traffic.'
      },
      {
        id: 'q-ccna-24',
        domain: '2.0 Network Access',
        topic: 'Wireless',
        command: 'WLC FlexConnect',
        difficulty: 'exam',
        q: 'Which lightweight AP mode allows remote branch clients to stay authenticated and bridged locally onto branch VLANs even if the WAN link to the central WLC fails?',
        options: [
          'Local mode',
          'FlexConnect mode (with local switching)',
          'Monitor mode',
          'Sniffer mode'
        ],
        answer: 1,
        because: 'FlexConnect APs can switch client data directly onto local branch VLANs instead of hair-pinning every packet across the WAN CAPWAP tunnel, surviving WLC WAN outages.'
      },
      {
        id: 'q-ccna-25',
        domain: '2.0 Network Access',
        topic: 'Wireless',
        command: '2.4 GHz vs 5 GHz',
        difficulty: 'core',
        q: 'To prevent adjacent-channel interference in a North American 2.4 GHz WLAN cell plan, which three 20 MHz channels are used?',
        options: [
          'Channels 1, 6, and 11',
          'Channels 1, 2, and 3',
          'Channels 3, 6, and 9',
          'Channels 36, 40, and 44'
        ],
        answer: 0,
        because: 'In 2.4 GHz (22 MHz wide per DSSS/OFDM channel spaced 5 MHz apart), only channels 1, 6, and 11 do not overlap. Channels 36/40/44 are in 5 GHz.'
      },
      {
        id: 'q-ccna-26',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'switchport mode',
        difficulty: 'exam',
        q: 'Port A on SW1 is configured with `switchport mode dynamic desirable` and Port B on SW2 has `switchport mode dynamic auto`. What link state forms via DTP?',
        options: [
          'Access port in VLAN 1',
          '802.1Q Trunk link',
          'Err-disabled shutdown',
          'Layer 3 routed port'
        ],
        answer: 1,
        because: '`dynamic desirable` actively sends DTP frames; `dynamic auto` listens and accepts them, so desirable + auto negotiates a trunk. (Only `auto` + `auto` stays access).'
      },
      {
        id: 'q-ccna-27',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'interface vlan',
        difficulty: 'exam',
        q: 'On a Layer 3 Catalyst switch, you configured `interface vlan 30` with `ip address 10.30.0.1 255.255.255.0` and `no shutdown`, yet `show ip interface brief` shows `Vlan30 up/down`. Why is line protocol down?',
        options: [
          'VLAN 30 does not exist in the VLAN database or has zero active up/up access or trunk ports forwarding VLAN 30.',
          'SVIs require `encapsulation dot1q 30`.',
          'SVIs cannot activate unless `passive-interface` is set.',
          'The switch is missing a default gateway.'
        ],
        answer: 0,
        because: 'Switch Autostate keeps an SVI line protocol `down` unless VLAN 30 exists AND at least one L2 port carrying VLAN 30 is up/up (forwarding).'
      },
      {
        id: 'q-ccna-28',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'storm-control',
        difficulty: 'exam',
        q: 'Which interface command limits broadcast storms on access port `Gi0/10` to 20% of interface bandwidth and shuts/blocks excess frames?',
        options: [
          'storm-control broadcast level 20.00',
          'spanning-tree portfast',
          'ip dhcp snooping limit rate 20',
          'switchport port-security maximum 20'
        ],
        answer: 0,
        because: '`storm-control broadcast level <pct>` monitors broadcast traffic against the threshold and filters the excess; multicast and unicast storms use their own `storm-control multicast` and `storm-control unicast` settings.'
      },
      {
        id: 'q-ccna-29',
        domain: '2.0 Network Access',
        topic: 'CLI Syntax',
        command: 'lldp transmit',
        difficulty: 'core',
        q: 'LLDP is enabled globally with `lldp run`, but a security team wants switchport `Gi0/24` (facing an ISP) to neither send nor process LLDP frames. Which commands achieve this?',
        options: [
          'no lldp transmit  and  no lldp receive (under interface Gi0/24)',
          'no lldp run (under interface Gi0/24)',
          'switchport nonegotiate',
          'no cdp run (under interface Gi0/24)'
        ],
        answer: 0,
        because: 'LLDP can be suppressed per-interface with `no lldp transmit` and `no lldp receive` without turning LLDP off globally (`no lldp run`).'
      },
      {
        id: 'q-ccna-30',
        domain: '2.0 Network Access',
        topic: 'Show Output',
        command: 'show spanning-tree',
        difficulty: 'core',
        q: 'How does Rapid PVST+ (802.1w) speed up convergence compared to legacy 802.1D STP on point-to-point switch uplinks?',
        options: [
          'It replaces passive 30-second Listening/Learning timers with an active Proposal/Agreement sync handshake (sub-second failover) and eliminates Blocking/Listening into Discarding.',
          'It disables BPDUs across trunks.',
          'It halves MAC address aging from 300s to 150s.',
          'It relies on ARP broadcasts to discover loops.'
        ],
        answer: 0,
        because: '802.1w uses immediate Proposal/Agreement negotiation on point-to-point links plus Alternate/Backup precomputed ports, bypassing legacy 30–50s timer delays.'
      },
      {
        id: 'q-ccna-31',
        domain: '3.0 IP Connectivity',
        topic: 'Show Output',
        command: 'show ip route',
        difficulty: 'exam',
        q: 'Inspect the routing table below. Router R1 receives a packet for `172.16.2.15`. Which entry forwards it?',
        code: 'R1# show ip route\nD    172.16.0.0/16 [90/28160] via 10.0.0.2\nO    172.16.2.0/24 [110/11] via 10.0.0.6\nB    172.16.2.0/25 [20/0] via 10.0.0.10\nS*   0.0.0.0/0 [1/0] via 10.0.0.14',
        options: [
          '10.0.0.14 (Static AD 1)',
          '10.0.0.2 (EIGRP AD 90)',
          '10.0.0.10 (eBGP 172.16.2.0/25)',
          '10.0.0.6 (OSPF 172.16.2.0/24)'
        ],
        answer: 2,
        because: '`172.16.2.15` falls inside `.0–.127` (`/25`), which is the longest prefix match (`/25 > /24 > /16 > /0`), so `via 10.0.0.10` wins regardless of AD.'
      },
      {
        id: 'q-ccna-32',
        domain: '3.0 IP Connectivity',
        topic: 'Protocol Behavior',
        command: 'Administrative Distance',
        difficulty: 'core',
        q: 'List these Cisco default Administrative Distances from MOST preferred (lowest) to LEAST preferred (highest):',
        options: [
          'Connected (0) -> Static (1) -> eBGP (20) -> Internal EIGRP (90) -> OSPF (110) -> RIP (120)',
          'Static (1) -> Connected (0) -> OSPF (90) -> Internal EIGRP (110) -> eBGP (200)',
          'eBGP (1) -> OSPF (10) -> Static (20) -> Connected (110)',
          'RIP (90) -> OSPF (110) -> Internal EIGRP (120) -> eBGP (170)'
        ],
        answer: 0,
        because: 'Standard Cisco AD order: Connected (0) < Static (1) < eBGP (20) < Internal EIGRP (90) < OSPF (110) < IS-IS (115) < RIP (120) < External EIGRP (170) < iBGP (200).'
      },
      {
        id: 'q-ccna-33',
        domain: '3.0 IP Connectivity',
        topic: 'Show Output',
        command: 'show ip ospf neighbor',
        difficulty: 'exam',
        q: 'In `show ip ospf neighbor` on a shared Ethernet broadcast LAN, router R3 reports neighbor R4 in state `2WAY/DROTHER`. Is this healthy?',
        code: 'Neighbor ID  Pri   State          Dead Time  Address     Interface\n1.1.1.1        1   FULL/DR        00:00:36   10.0.0.1    Gi0/0\n2.2.2.2        1   FULL/BDR       00:00:33   10.0.0.2    Gi0/0\n4.4.4.4        1   2WAY/DROTHER   00:00:38   10.0.0.4    Gi0/0',
        options: [
          'Yes — DROTHER routers stay in 2-Way with other DROTHER peers and form FULL adjacencies only with the DR and BDR.',
          'No — 2WAY means an Area ID mismatch prevents OSPF convergence.',
          'No — R3 must reset `clear ip ospf process` until R4 becomes FULL.',
          'Yes — because `passive-interface` blocks DBD packets.'
        ],
        answer: 0,
        because: 'On multi-access broadcast networks, DROTHERs intentionally maintain `2-Way` relationships with each other while exchanging full LSDB updates with the DR (`224.0.0.6`) and BDR.'
      },
      {
        id: 'q-ccna-34',
        domain: '3.0 IP Connectivity',
        topic: 'CLI Syntax',
        command: 'ip ospf priority',
        difficulty: 'exam',
        q: 'To ensure branch router R3 NEVER becomes DR or BDR on shared VLAN segment `Gi0/0`, what interface command should be configured?',
        options: [
          'ip ospf priority 0',
          'ip ospf cost 65535',
          'ip ospf priority 255',
          'passive-interface Gi0/0'
        ],
        answer: 0,
        because: 'OSPF priority `0` disqualifies an interface from DR/BDR election. Higher priority (1–255) favors becoming DR.'
      },
      {
        id: 'q-ccna-35',
        domain: '3.0 IP Connectivity',
        topic: 'CLI Syntax',
        command: 'ipv6 route',
        difficulty: 'exam',
        q: 'When configuring an IPv6 static route using the peer’s LINK-LOCAL address (`fe80::2`) as next hop, what syntax is mandatory?',
        options: [
          'Specify the outgoing interface alongside the link-local next hop: `ipv6 route 2001:db8:2::/64 Gi0/1 fe80::2`',
          'Omit the outgoing interface because FE80::2 is globally unique.',
          'Replace `/64` with wildcard `0.0.0.255`.',
          'Enable NAT64 before adding the static route.'
        ],
        answer: 0,
        because: 'Every Ethernet interface shares the `fe80::/10` scope; IOS requires an explicit egress interface when the next hop is a link-local address.'
      },
      {
        id: 'q-ccna-36',
        domain: '3.0 IP Connectivity',
        topic: 'Show Output',
        command: 'show ip protocols',
        difficulty: 'exam',
        q: 'Two OSPF routers fail to exchange routes. Inspect `show ip protocols` below on R2. Why did `Gi0/1` never bring up an adjacency with R1?',
        code: 'R2# show ip protocols\nRouting Protocol is "ospf 1"\n  Router ID 2.2.2.2\n  Passive Interface(s):\n    GigabitEthernet0/1\n  Routing for Networks:\n    10.0.12.0 0.0.0.3 area 0',
        options: [
          'Gi0/1 is configured as a passive-interface, suppressing OSPF Hello transmission/reception.',
          'Process ID 1 must match on all OSPF routers globally.',
          'Wildcard 0.0.0.3 fails to match /30 networks.',
          'Router-ID 2.2.2.2 is invalid for Area 0.'
        ],
        answer: 0,
        because: '`passive-interface Gi0/1` disables sending and processing OSPF Hellos on the router-to-router link. Removing it (`no passive-interface Gi0/1`) allows the adjacency to form.'
      },
      {
        id: 'q-ccna-37',
        domain: '3.0 IP Connectivity',
        topic: 'CLI Syntax',
        command: 'ip ospf 1 area 0',
        difficulty: 'core',
        q: 'Which interface-level command activates OSPFv2 process 1 in Area 0 directly on `eth0` without using a `network` statement?',
        options: [
          'ip ospf 1 area 0',
          'router ospf 1 area 0',
          'network eth0 area 0',
          'ipv6 ospf 1 area 0'
        ],
        answer: 0,
        because: 'Entering `ip ospf <process-id> area <area-id>` directly under interface configuration activates OSPF cleanly regardless of IP changes.'
      },
      {
        id: 'q-ccna-38',
        domain: '3.0 IP Connectivity',
        topic: 'Protocol Behavior',
        command: 'show standby',
        difficulty: 'exam',
        q: 'What are the default HSRP Hello and Hold timers, and what multicast destination IP do HSRPv2 routers send Hello messages to?',
        options: [
          'Hello 3s / Hold 10s, multicast 224.0.0.102 (HSRPv2) / 224.0.0.2 (HSRPv1)',
          'Hello 10s / Hold 40s, multicast 224.0.0.5',
          'Hello 1s / Hold 3s, multicast 224.0.0.18',
          'Hello 30s / Hold 180s, broadcast 255.255.255.255'
        ],
        answer: 0,
        because: 'HSRP defaults to 3s Hello / 10s Hold, using `224.0.0.2` in v1 and `224.0.0.102` in v2 (UDP 1985).'
      },
      {
        id: 'q-ccna-39',
        domain: '3.0 IP Connectivity',
        topic: 'Troubleshooting',
        command: 'ip ospf network point-to-point',
        difficulty: 'exam',
        q: 'Two routers are wired directly via Ethernet (`10.0.0.0/30`). Why do engineers often configure `ip ospf network point-to-point` on that interface?',
        options: [
          'To skip the 40-second Wait timer and unnecessary DR/BDR election on a two-router link.',
          'To disable OSPF authentication checks.',
          'To allow mismatched subnet masks to peer.',
          'To convert OSPF into RIPv2.'
        ],
        answer: 0,
        because: 'Configuring `ip ospf network point-to-point` on a `/30` or `/31` Ethernet link eliminates DR/BDR election overhead and speeds initial adjacency convergence.'
      },
      {
        id: 'q-ccna-40',
        domain: '3.0 IP Connectivity',
        topic: 'CLI Syntax',
        command: 'ip route',
        difficulty: 'core',
        q: 'What is the meaning of the `S*` gateway of last resort entry in `show ip route`?',
        code: 'Gateway of last resort is 198.51.100.1 to network 0.0.0.0\nS*   0.0.0.0/0 [1/0] via 198.51.100.1',
        options: [
          'A static default route (`0.0.0.0/0`) matching any destination lacking a more specific route.',
          'An automatically learned OSPF summary route.',
          'A floating route that is currently inactive.',
          'A loopback management interface route.'
        ],
        answer: 0,
        because: '`S` means static and `*` marks a candidate default route (`0.0.0.0/0`) used when no longer prefix matches.'
      },
      {
        id: 'q-ccna-41',
        domain: '3.0 IP Connectivity',
        topic: 'Troubleshooting',
        command: 'show ip route',
        difficulty: 'exam',
        q: 'Why does a recursive static route `ip route 10.9.0.0 255.255.255.0 172.16.1.2` vanish from `show ip route` when the router has NO route to `172.16.1.2`?',
        options: [
          'IOS removes static routes whose next-hop IP is unreachable in the RIB.',
          'Recursive routes require EIGRP variance 2.',
          '172.16.1.2 must belong to Loopback0.',
          'Static routes ignore interface down state.'
        ],
        answer: 0,
        because: 'A static route enters the routing table only if its exit interface is up/up OR its next-hop IP resolves via an active route in the RIB.'
      },
      {
        id: 'q-ccna-42',
        domain: '3.0 IP Connectivity',
        topic: 'Routing Table',
        command: 'Equal-Cost Multipath',
        difficulty: 'exam',
        q: 'R1 sees two OSPF paths to `10.88.0.0/24` with identical prefix length and identical cumulative metric `20`. What happens in the routing table by default?',
        options: [
          'Both paths are installed simultaneously (ECMP load balancing, default max 4 paths).',
          'Only the path from the lowest neighbor Router-ID is installed.',
          'The router drops both routes until `variance 2` is added.',
          'HSRP chooses one path at random.'
        ],
        answer: 0,
        because: 'Cisco IOS OSPF installs up to 4 (`maximum-paths`) equal-cost routes automatically for ECMP forwarding.'
      },
      {
        id: 'q-ccna-43',
        domain: '3.0 IP Connectivity',
        topic: 'CLI Syntax',
        command: 'standby version 2',
        difficulty: 'core',
        q: 'On an interface running HSRP, what error prevents two routers from seeing each other if R1 runs default HSRPv1 while R2 was configured with `standby version 2`?',
        options: [
          'Version mismatch: HSRPv1 uses 224.0.0.2 / MAC 0000.0c07.acXX while HSRPv2 uses 224.0.0.102 / MAC 0000.0c9f.fXXX.',
          'HSRPv2 only supports IPv6.',
          'HSRPv1 cannot use group number 1.',
          'HSRPv2 disables preempt permanently.'
        ],
        answer: 0,
        because: 'HSRPv1 and HSRPv2 use different packet formats, multicast addresses, and virtual MAC ranges, so both peers on the VLAN must match versions.'
      },
      {
        id: 'q-ccna-44',
        domain: '3.0 IP Connectivity',
        topic: 'IPv6',
        command: 'show ipv6 route',
        difficulty: 'exam',
        q: 'Inspect the IPv6 route entry below. What does code `L` represent alongside `C`?',
        code: 'R1# show ipv6 route\nC   2001:DB8:10::/64 [0/0]\n     via GigabitEthernet0/0, directly connected\nL   2001:DB8:10::1/128 [0/0]\n     via GigabitEthernet0/0, receive',
        options: [
          'Local host route (`/128`) pointing to the router’s own interface IP for control-plane reception.',
          'Link-local multicast route.',
          'LISP EID mapping.',
          'Legacy IPv4 mapped route.'
        ],
        answer: 0,
        because: 'Code `L` represents the `/128` Local host route automatically installed for the router’s own configured IPv6 address (equivalent to `/32` `L` in IPv4).'
      },
      {
        id: 'q-ccna-45',
        domain: '3.0 IP Connectivity',
        topic: 'Show Output',
        command: 'show ip route',
        difficulty: 'exam',
        q: 'An `O IA` route appears in `show ip route` on a branch router. What does `IA` signify?',
        options: [
          'OSPF Inter-Area route (Type 3 LSA advertised by an ABR from another OSPF area).',
          'OSPF Intra-Area route inside Area 0.',
          'Internal Autonomous BGP route.',
          'Inaccessible Adjacent next hop.'
        ],
        answer: 0,
        because: '`O` = Intra-area, `O IA` = Inter-area (across areas via an ABR), `O E1/E2` = External redistributed routes, `O N1/N2` = NSSA external.'
      },
      {
        id: 'q-ccna-46',
        domain: '3.0 IP Connectivity',
        topic: 'Protocol Behavior',
        command: 'OSPF Router-ID',
        difficulty: 'exam',
        q: 'You add `router-id 9.9.9.9` under an ALREADY running `router ospf 1` process whose neighbors are FULL with ID `10.0.0.1`. When does `9.9.9.9` take effect?',
        options: [
          'Only after running `clear ip ospf process` (or reloading the router).',
          'Immediately without dropping any neighbor adjacency.',
          'Only after shutting down Loopback0.',
          'After the Dead timer expires automatically.'
        ],
        answer: 0,
        because: 'An active OSPF process locks its Router-ID until `clear ip ospf process` resets and renegotiates neighbor adjacencies.'
      },
      {
        id: 'q-ccna-47',
        domain: '3.0 IP Connectivity',
        topic: 'CLI Syntax',
        command: 'ipv6 route',
        difficulty: 'core',
        q: 'Which global configuration command sets an IPv6 default route forwarding all unknown IPv6 traffic toward ISP next hop `2001:db8:ffff::1`?',
        options: [
          'ipv6 route ::/0 2001:db8:ffff::1',
          'ipv6 route 0.0.0.0/0 2001:db8:ffff::1',
          'ip default-gateway 2001:db8:ffff::1',
          'ipv6 address ::/0 2001:db8:ffff::1'
        ],
        answer: 0,
        because: '`::/0` is the IPv6 default prefix representing all zeros and length 0.'
      },
      {
        id: 'q-ccna-48',
        domain: '3.0 IP Connectivity',
        topic: 'Troubleshooting',
        command: 'show ip ospf neighbor',
        difficulty: 'exam',
        q: 'R1 and R2 connect over `10.0.12.0/30`. R1 is configured as `Area 0` and R2 as `Area 1`. Neither shows the other in `show ip ospf neighbor`. What is the symptom in `debug ip ospf adj` / syslog?',
        options: [
          'Area mismatch warning on received Hello packets (`Mismatch Area ID`).',
          'Both form `EXSTART` and immediately install routes.',
          'R1 elects R2 as BDR in Area 1.',
          'R2 changes its own area to 0 automatically.'
        ],
        answer: 0,
        because: 'Directly connected interfaces must belong to the same OSPF area (`area 0` on both ends); mismatched areas discard Hellos before reaching `INIT`.'
      },
      {
        id: 'q-ccna-49',
        domain: '4.0 IP Services',
        topic: 'CLI Syntax',
        command: 'ip nat inside source',
        difficulty: 'exam',
        q: 'You need internal web server `10.10.2.50` published externally on `203.0.113.10` TCP/443 ONLY (port translation), without exposing SSH/22. Which command configures Static PAT?',
        options: [
          'ip nat inside source static tcp 10.10.2.50 443 203.0.113.10 443',
          'ip nat inside source list 10 interface Gi0/1 overload',
          'ip nat inside source static 10.10.2.50 203.0.113.10',
          'ip nat pool WEB 203.0.113.10 203.0.113.10 netmask 255.255.255.255'
        ],
        answer: 0,
        because: 'Adding `tcp <local-ip> <local-port> <global-ip> <global-port>` publishes only port 443 rather than mapping all ports 1-to-1.'
      },
      {
        id: 'q-ccna-50',
        domain: '4.0 IP Services',
        topic: 'CLI Syntax',
        command: 'snmp-server',
        difficulty: 'exam',
        q: 'Your NMS polls router telemetry with SNMPv2c read-only community `NetMon24` restricted to ACL `15`. Which command enforces this?',
        options: [
          'snmp-server community NetMon24 RO 15',
          'snmp-server community NetMon24 RW 15',
          'snmp-server host 15 version 2c NetMon24',
          'snmp-server user NetMon24 v3 noauth'
        ],
        answer: 0,
        because: '`snmp-server community <string> RO <acl>` grants read-only polling only to sources permitted by ACL 15 (avoid `RW` unless SNMP writes are needed).'
      },
      {
        id: 'q-ccna-51',
        domain: '4.0 IP Services',
        topic: 'Show Output',
        command: 'show ntp status',
        difficulty: 'core',
        q: 'Router R1 polls an NTP Stratum-2 server (`10.0.0.5`). Once synchronized, what stratum does R1 advertise to downstream switches?',
        code: 'R1# show ntp status\nClock is synchronized, stratum 3, reference is 10.0.0.5',
        options: [
          'Stratum 3 (one higher than its Stratum-2 upstream reference)',
          'Stratum 1 (atomic reference clock)',
          'Stratum 0 (GPS oscillator)',
          'Stratum 16 (unsynchronized)'
        ],
        answer: 0,
        because: 'Each NTP hop increments stratum by 1 (`Stratum 2 -> Stratum 3`). Stratum 16 means unsynchronized.'
      },
      {
        id: 'q-ccna-52',
        domain: '4.0 IP Services',
        topic: 'CLI Syntax',
        command: 'ip domain-name',
        difficulty: 'core',
        q: 'When enabling SSHv2 on a fresh Cisco IOS switch, you type `crypto key generate rsa` and IOS responds `% Please define a hostname and domain-name`. Which two global commands are required first?',
        options: [
          'hostname SW1  and  ip domain-name corp.local',
          'username admin + transport input ssh',
          'service password-encryption + enable secret cisco',
          'ip ssh version 2 + line vty 0 4'
        ],
        answer: 0,
        because: 'IOS names the RSA keypair `<hostname>.<domain-name>`, so both a non-default `hostname` and `ip domain-name` must exist before `crypto key generate rsa` succeeds.'
      },
      {
        id: 'q-ccna-53',
        domain: '4.0 IP Services',
        topic: 'Protocol Behavior',
        command: 'DHCP DORA',
        difficulty: 'core',
        q: 'In what sequence are the four DHCPv4 messages exchanged during initial IP acquisition, and which are broadcast when no relay is used?',
        options: [
          'Discover (Client->Bcast), Offer (Server), Request (Client->Bcast), Ack (Server)',
          'Offer, Discover, Ack, Request',
          'Solicit, Advertise, Request, Reply',
          'Request, Discover, Offer, Release'
        ],
        answer: 0,
        because: 'IPv4 follows DORA (Discover, Offer, Request, Ack). Notice Solicit/Advertise/Request/Reply (`SARR`) belongs to DHCPv6.'
      },
      {
        id: 'q-ccna-54',
        domain: '4.0 IP Services',
        topic: 'CLI Syntax',
        command: 'dscp ef',
        difficulty: 'exam',
        q: 'In QoS Per-Hop Behavior (PHB), which DSCP value should be applied to real-time VoIP audio so routers schedule it into strict Priority Queuing (LLQ)?',
        options: [
          'EF (Expedited Forwarding, decimal 46)',
          'CS0 / Best Effort (decimal 0)',
          'AF11 (decimal 10)',
          'CS1 Scavenger (decimal 8)'
        ],
        answer: 0,
        because: 'RFC 3246 defines DSCP EF (46) for minimal delay/jitter voice bearer traffic, while AF41 (34) is typically used for interactive video.'
      },
      {
        id: 'q-ccna-55',
        domain: '4.0 IP Services',
        topic: 'CLI Syntax',
        command: 'service timestamps log',
        difficulty: 'core',
        q: 'During security forensics across multiple routers, syslog timestamps currently show boot uptime (`*Mar 1 00:12:41`) instead of real UTC time. Which command corrects the log format?',
        options: [
          'service timestamps log datetime msec',
          'logging buffered 65536',
          'ntp master 4',
          'logging console informational'
        ],
        answer: 0,
        because: '`service timestamps log datetime msec` stamps wall-clock date and millisecond precision (aligned via NTP) onto every syslog entry.'
      },
      {
        id: 'q-ccna-56',
        domain: '4.0 IP Services',
        topic: 'Protocol Behavior',
        command: 'SNMPv3',
        difficulty: 'exam',
        q: 'Why does SNMPv3 `authPriv` meet enterprise compliance standards where SNMPv2c fails?',
        options: [
          'authPriv adds cryptographic authentication (SHA) AND encrypts the SNMP PDU payload (AES) using per-user credentials instead of plaintext community strings.',
          'SNMPv3 replaces UDP with HTTP POST requests.',
          'authPriv disables all MIB read operations.',
          'SNMPv3 runs at Layer 2 inside CDP frames.'
        ],
        answer: 0,
        because: 'SNMPv2c sends community strings in cleartext; SNMPv3 `authPriv` verifies user identity via HMAC-SHA/MD5 and encrypts payloads via AES/DES.'
      },
      {
        id: 'q-ccna-57',
        domain: '5.0 Security Fundamentals',
        topic: 'CLI Syntax',
        command: 'ip access-list extended',
        difficulty: 'exam',
        q: 'Block `10.1.20.0/24` from reaching `10.9.50.10` on TCP/3389 (RDP), while allowing all other traffic to `10.9.50.0/24`. What is the exact ACL syntax?',
        code: 'ip access-list extended BLOCK-RDP\n 10 ???\n 20 permit ip any any',
        options: [
          'deny tcp 10.1.20.0 0.0.0.255 host 10.9.50.10 eq 3389',
          'deny ip 10.1.20.0 255.255.255.0 10.9.50.10 0.0.0.0',
          'permit tcp host 10.9.50.10 10.1.20.0 0.0.0.255 eq 3389',
          'deny udp 10.1.20.0 0.0.0.255 host 10.9.50.10 eq 3389'
        ],
        answer: 0,
        because: 'Extended ACL syntax: `deny <proto> <src> <src-wildcard> <dst> <dst-wildcard> eq <port>`. Wildcard for `/24` is `0.0.0.255`, and RDP uses TCP 3389.'
      },
      {
        id: 'q-ccna-58',
        domain: '5.0 Security Fundamentals',
        topic: 'CLI Syntax',
        command: 'switchport port-security',
        difficulty: 'exam',
        q: 'You configure `switchport port-security` on `Gi0/4`, yet IOS rejects the command with `Command rejected: Gi0/4 is a dynamic port`. What must be configured first?',
        options: [
          'switchport mode access (static L2 access or trunk mode)',
          'spanning-tree portfast',
          'shutdown',
          'ip dhcp snooping trust'
        ],
        answer: 0,
        because: 'Port Security cannot run on a DTP `dynamic auto` or `dynamic desirable` port; set `switchport mode access` first.'
      },
      {
        id: 'q-ccna-59',
        domain: '5.0 Security Fundamentals',
        topic: 'Show Output',
        command: 'show port-security interface',
        difficulty: 'exam',
        q: 'Review `show port-security interface Gi0/8` below. If a user plugs a second laptop into the jack, what happens to the port?',
        code: 'Port Security              : Enabled\nPort Status                : Secure-up\nViolation Mode             : Restrict\nMaximum MAC Addresses      : 1\nTotal MAC Addresses        : 1\nSecurity Violation Count   : 0',
        options: [
          'Unauthorized frames are dropped and `Security Violation Count` increments with a syslog alert, while the first host stays connected (not err-disabled).',
          'The port immediately transitions to `err-disabled`.',
          'The switch deletes the first MAC and learns the new laptop.',
          'Both laptops share traffic normally.'
        ],
        answer: 0,
        because: '`Restrict` drops unauthorized source MAC frames, emits a syslog/SNMP trap, and increments the violation counter without shutting down the port (`Shutdown` err-disables; `Protect` drops silently).'
      },
      {
        id: 'q-ccna-60',
        domain: '5.0 Security Fundamentals',
        topic: 'CLI Syntax',
        command: 'ip dhcp snooping trust',
        difficulty: 'exam',
        q: 'After enabling `ip dhcp snooping` and `ip dhcp snooping vlan 10` globally, ALL legitimate clients in VLAN 10 stop getting IP addresses from the upstream router/server on uplink `Gi0/24`. Why?',
        options: [
          'All switch ports default to `untrusted`; `Gi0/24` (toward the DHCP server/relay) needs `ip dhcp snooping trust`.',
          'DHCP Snooping disables UDP 67 on every VLAN permanently.',
          'Clients require `no ip dhcp snooping information option` on their NICs.',
          'Dynamic ARP Inspection must be disabled first.'
        ],
        answer: 0,
        because: 'DHCP Snooping drops DHCP server messages (DHCPOFFER/ACK/NAK) arriving on untrusted ports; the uplink to the legitimate DHCP server or relay MUST be trusted.'
      },
      {
        id: 'q-ccna-61',
        domain: '5.0 Security Fundamentals',
        topic: 'CLI Syntax',
        command: 'ip arp inspection',
        difficulty: 'exam',
        q: 'How does Dynamic ARP Inspection (`ip arp inspection vlan 10`) validate ARP replies arriving on an untrusted access port?',
        options: [
          'Checks the sender IP-to-MAC pair against the DHCP Snooping binding table (or static `arp access-list`).',
          'Forwards every ARP packet to a central RADIUS server.',
          'Encrypts ARP requests inside IPsec ESP headers.',
          'Matches ARP headers against extended IPv4 ACLs.'
        ],
        answer: 0,
        because: 'DAI compares ARP sender IP and MAC on untrusted ports against the DHCP Snooping binding database (or configured ARP ACLs for static hosts), dropping spoofed ARP packets.'
      },
      {
        id: 'q-ccna-62',
        domain: '5.0 Security Fundamentals',
        topic: 'Protocol Behavior',
        command: 'TACACS+ vs RADIUS',
        difficulty: 'core',
        q: 'Why do network teams prefer TACACS+ over RADIUS for Cisco switch/router CLI device administration?',
        options: [
          'TACACS+ uses TCP/49, encrypts the ENTIRE packet body, and separates Authentication, Authorization (per-command control), and Accounting.',
          'TACACS+ is built into WPA3 wireless endpoints natively.',
          'RADIUS runs over TCP/80 and encrypts only usernames.',
          'TACACS+ requires zero pre-shared keys.'
        ],
        answer: 0,
        because: 'TACACS+ (TCP 49) encrypts the full payload and supports granular per-command CLI authorization, whereas RADIUS (UDP 1812/1813) encrypts only the password field and bundles auth+authz.'
      },
      {
        id: 'q-ccna-63',
        domain: '5.0 Security Fundamentals',
        topic: 'Wireless Security',
        command: 'WPA3-Personal vs WPA3-Enterprise',
        difficulty: 'exam',
        q: 'What security improvement does WPA3-Personal introduce over WPA2-PSK to defeat offline dictionary attacks on the 4-way handshake?',
        options: [
          'Simultaneous Authentication of Equals (SAE / Dragonfly key exchange) plus mandatory Protected Management Frames (PMF).',
          'TKIP RC4 key rotation every 60 seconds.',
          'Cleartext MAC filtering lists on the AP.',
          'Disabling AES-CCMP encryption on 5 GHz.'
        ],
        answer: 0,
        because: 'WPA3-Personal replaces vulnerable WPA2 PSK with SAE (forward-secret password-authenticated key exchange) and mandates 802.11w PMF.'
      },
      {
        id: 'q-ccna-64',
        domain: '5.0 Security Fundamentals',
        topic: 'CLI Syntax',
        command: 'service password-encryption',
        difficulty: 'core',
        q: 'What is the difference between `enable secret <pw>` and `enable password <pw>` protected by `service password-encryption`?',
        options: [
          '`enable secret` uses strong cryptographic hashing (Type 8/9 PBKDF2/scrypt or Type 5 MD5), whereas Type 7 `service password-encryption` is easily reversible obfuscation.',
          '`enable password` overrides `enable secret` automatically.',
          'Type 7 uses SHA-512 hardware encryption.',
          '`enable secret` works only over Telnet.'
        ],
        answer: 0,
        because: 'Cisco Type 7 (`service password-encryption`) is weak Vigenère obfuscation meant only against shoulder-surfing; always use `enable secret` / `username ... algorithm-type scrypt secret ...`.'
      },
      {
        id: 'q-ccna-65',
        domain: '5.0 Security Fundamentals',
        topic: 'CLI Syntax',
        command: 'ip access-group',
        difficulty: 'core',
        q: 'Where should a STANDARD IPv4 ACL (matching source IP only) be placed compared to an EXTENDED ACL?',
        options: [
          'Standard ACLs belong as close to the DESTINATION as possible; Extended ACLs belong as close to the SOURCE as possible.',
          'Standard ACLs belong at the source; Extended ACLs at the destination.',
          'Both belong strictly outbound on Loopback0.',
          'Standard ACLs apply only to Layer 2 switchports.'
        ],
        answer: 0,
        because: 'Because a Standard ACL checks ONLY source IP, placing it near the source would block that host from reaching unrelated legitimate destinations.'
      },
      {
        id: 'q-ccna-66',
        domain: '5.0 Security Fundamentals',
        topic: 'CLI Syntax',
        command: 'ip access-list resequence',
        difficulty: 'exam',
        q: 'Your named ACL has rules numbered 10, 11, 12 and you need room to insert a rule between 10 and 11. Which global command restores increments of 10?',
        options: [
          'ip access-list resequence EDGE-ACL 10 10',
          'clear access-list counters EDGE-ACL',
          'no ip access-list extended EDGE-ACL',
          'ip access-list log-update threshold 10'
        ],
        answer: 0,
        because: '`ip access-list resequence <name> <start> <increment>` renumbers existing ACEs cleanly (10, 20, 30...) without deleting or disrupting filtering.'
      },
      {
        id: 'q-ccna-67',
        domain: '6.0 Automation and Programmability',
        topic: 'Automation/API',
        command: 'JSON Parsing',
        difficulty: 'core',
        q: 'Inspect the REST API response below. Which syntax error makes it INVALID JSON?',
        code: '{\n  "device": "core-r1",\n  "interfaces": [\n    {"name": "Gi0/0", "up": true},\n    {"name": "Gi0/1", "up": false},\n  ]\n}',
        options: [
          'Boolean values (`true`/`false`) must be quoted strings.',
          'A trailing comma appears after the second object inside `"interfaces"` array.',
          'Arrays cannot hold JSON objects.',
          'Single quotes must replace double quotes.'
        ],
        answer: 1,
        because: 'JSON prohibits trailing commas after the final element of an object or array (`{"name": "Gi0/1", "up": false},` before `]`).'
      },
      {
        id: 'q-ccna-68',
        domain: '6.0 Automation and Programmability',
        topic: 'Automation/API',
        command: 'REST HTTP Methods',
        difficulty: 'core',
        q: 'When automating Cisco Catalyst Center via REST API, which HTTP status code confirms a new site or template was successfully created (`POST`), versus rejected due to invalid authentication token?',
        options: [
          '201 Created vs 401 Unauthorized',
          '404 Not Found vs 200 OK',
          '500 Internal Error vs 301 Moved',
          '204 No Content vs 403 Bad Gateway'
        ],
        answer: 0,
        because: '2xx indicates success (`200 OK`, `201 Created`, `204 No Content`), whereas `401 Unauthorized` indicates missing/invalid auth token and `403` means insufficient permissions.'
      },
      {
        id: 'q-ccna-69',
        domain: '6.0 Automation and Programmability',
        topic: 'Automation/API',
        command: 'Controller Planes',
        difficulty: 'exam',
        q: 'In controller-based SDN architectures (Cisco Catalyst Center), what do the Northbound API and Southbound API connect?',
        options: [
          'Northbound connects external scripts/ITSM apps to the controller via REST/JSON; Southbound connects the controller to network switches/routers via NETCONF, RESTCONF, SSH, or OpenFlow.',
          'Northbound handles Ethernet MAC forwarding; Southbound runs HTML pages.',
          'Southbound uses REST/Postman from operator laptops directly to end-user PCs.',
          'Northbound replaces BGP between ISPs.'
        ],
        answer: 0,
        because: 'Controllers expose RESTful Northbound APIs "upward" to orchestration/applications and push intent "downward" via Southbound protocols (NETCONF/RESTCONF/SSH/SNMP) to devices.'
      },
      {
        id: 'q-ccna-70',
        domain: '6.0 Automation and Programmability',
        topic: 'Automation/API',
        command: 'Ansible vs Terraform',
        difficulty: 'exam',
        q: 'How does Ansible operate against Cisco IOS XE switches compared to agent-based tools like Puppet?',
        options: [
          'Ansible is agentless (push model using YAML playbooks over SSH/NETCONF/HTTPS directly from a control node), whereas Puppet typically uses pull agents on managed nodes.',
          'Ansible requires compiling a binary C agent onto every Catalyst switch flash.',
          'Ansible manages only Layer 1 cabling.',
          'Terraform cannot work with APIs unless OSPF is disabled.'
        ],
        answer: 0,
        because: 'Ansible uses agentless push execution over SSH or APIs from YAML playbooks and inventories without installing agents onto network OS platforms.'
      },
      {
        id: 'q-ccna-71',
        domain: '6.0 Automation and Programmability',
        topic: 'Automation/API',
        command: 'Data Serialization',
        difficulty: 'core',
        q: 'Which three data serialization formats appear on the CCNA blueprint for APIs and configuration templates?',
        options: [
          'JSON, YAML, and XML',
          'JPEG, CSV, and ELF',
          'ICMP, GRE, and ARP',
          'BGP, OSPF, and STP'
        ],
        answer: 0,
        because: 'RESTCONF/REST commonly use JSON/XML, NETCONF uses XML, and Ansible/Kubernetes playbooks use YAML.'
      },
      {
        id: 'q-ccna-72',
        domain: '6.0 Automation and Programmability',
        topic: 'AI in NetOps',
        command: 'Predictive & Generative AI',
        difficulty: 'exam',
        q: 'An AI NetOps assistant proposes three CLI changes on a core switch after spotting interface queue drops. What operational practice is mandatory per CCNA v1.1/v2.0?',
        options: [
          'Treat AI suggestions as draft hypotheses: review diffs against golden baselines, validate in staging/read-only checks, and keep human approval before pushing to production.',
          'Grant the LLM direct unreviewed root SSH access to all cores.',
          'Disable Syslog and SNMP once AI analytics are turned on.',
          'Replace OSPF SPF algorithms with generative text prompts.'
        ],
        answer: 0,
        because: 'AI accelerates anomaly baselining (predictive ML) and troubleshooting summaries (generative AI), but engineering governance requires golden-baseline validation and human verification before applying changes.'
      }
    ]
  };

  global.TRACK_QUIZ_BANKS = global.TRACK_QUIZ_BANKS || {};
  Object.assign(global.TRACK_QUIZ_BANKS, BANK_CORE);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BANK_CORE;
  }
})(typeof window !== 'undefined' ? window : globalThis);
