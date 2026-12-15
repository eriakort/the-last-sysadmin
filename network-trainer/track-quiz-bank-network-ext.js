(function (global) {
  'use strict';

  // Extended exam-worthy Network Sysadmin bank (110 questions, 22 per tier).
  const NETWORK_EXT = [
    // ---------- Tier 1 · Addressing, ARP & Switching (22) ----------
    {
      id: 'q-net-193',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Subnetting',
      command: 'ip addr',
      difficulty: 'exam',
      q: 'A point-to-point transit link uses 10.254.12.248/30. What is the valid peer IPv4 address if one router already uses 10.254.12.249?',
      options: ['10.254.12.248', '10.254.12.250', '10.254.12.251', '10.254.12.252'],
      answer: 1,
      because: 'A /30 block starting at .248 spans .248 (network) through .251 (broadcast), leaving .249 and .250 as the two usable host addresses.'
    },
    {
      id: 'q-net-194',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Subnetting',
      command: 'ipcalc',
      difficulty: 'exam',
      q: 'You must allocate one subnet that supports at least 500 concurrent hosts without wasting excessive IPv4 space. Which prefix length fits best?',
      options: ['/24', '/23', '/22', '/25'],
      answer: 1,
      because: 'A /24 holds 254 hosts (too small), whereas a /23 yields 510 usable host addresses (2^9 - 2 = 510), cleanly accommodating 500 hosts.'
    },
    {
      id: 'q-net-195',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'VLANs & Trunks',
      command: 'show interfaces trunk',
      difficulty: 'exam',
      q: 'Switch SW1 sets native VLAN 99 on trunk Gi0/1 while SW2 leaves native VLAN 1 on its peer Gi0/1. What symptom typically occurs for untagged frames?',
      options: ['CDP/STP native VLAN mismatch warnings and traffic leaking between VLAN 1 and VLAN 99', 'Both switches immediately disable 802.1Q tagging on all VLANs', 'Only IPv6 traffic stops crossing the trunk', 'The physical link drops to half-duplex 10 Mbps'],
      answer: 0,
      because: 'Untagged frames egressing SW1 on VLAN 99 arrive untagged at SW2 and get placed into VLAN 1, causing VLAN hopping/leakage and CDP/STP mismatch alerts.'
    },
    {
      id: 'q-net-196',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Spanning Tree',
      command: 'show spanning-tree',
      difficulty: 'exam',
      q: 'Two switches are connected by two parallel links. Neither link uses EtherChannel. How does Rapid PVST+ elect which port becomes the Root Port on the non-root switch?',
      options: ['Lowest path cost to root, then lowest upstream bridge ID, then lowest upstream port priority/number', 'Highest MAC address on the local switch', 'Highest interface bandwidth value only', 'The port configured last in running-config'],
      answer: 0,
      because: 'STP tie-breakers follow: lowest root path cost, lowest sender bridge ID, lowest sender port ID (priority.port), then lowest local port ID.'
    },
    {
      id: 'q-net-197',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Spanning Tree',
      command: 'spanning-tree bpduguard',
      difficulty: 'core',
      q: 'Why should BPDU Guard be paired with PortFast on user-facing access ports?',
      options: ['To speed up DHCP lease renewal on access switches', 'To automatically aggregate two wall jacks into LACP', 'To err-disable the port immediately if someone plugs in an unauthorized switch sending BPDUs', 'To allow 802.1Q trunk negotiation on desktop ports'],
      answer: 2,
      because: 'PortFast skips listening/learning delays for end hosts. If a switch is plugged in and sends a BPDU, BPDU Guard shuts down the port to prevent topology loops.'
    },
    {
      id: 'q-net-198',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'ARP & L2 Forwarding',
      command: 'show mac address-table',
      difficulty: 'exam',
      q: 'A host sends an ARP Request for 192.168.10.1 on VLAN 10. Which switch ports receive that Ethernet frame?',
      options: ['Only the port connected to the default gateway router', 'All active ports in VLAN 10 except the port on which the frame arrived', 'Every trunk and access port across all VLANs', 'Only ports running LACP'],
      answer: 1,
      because: 'ARP Requests use the Ethernet broadcast destination ff:ff:ff:ff:ff:ff, which a switch floods out all forwarding ports in the same broadcast domain (VLAN 10) except the ingress port.'
    },
    {
      id: 'q-net-199',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'MAC Flapping',
      command: 'show logging',
      difficulty: 'exam',
      q: 'Switch logs repeatedly warn `%SW_MATM-4-MACFLAP_NOTIF: Host 0050.56ab.1122 in vlan 20 is flapping between port Gi0/3 and port Gi0/7`. What is the most likely cause?',
      options: ['An IPv4 subnet mask mismatch on the SVI', 'A Layer 2 forwarding loop or duplicate MAC address reachable via two switch ports', 'An expired NTP stratum synchronization', 'DNS TTL expiration on the distribution switch'],
      answer: 1,
      because: 'MAC flapping means frames with the same source MAC arrive alternately on two ports within seconds—classic signs of an STP loop, miswired unmanaged hub, or cloned VM MAC.'
    },
    {
      id: 'q-net-200',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'EtherChannel',
      command: 'show etherchannel summary',
      difficulty: 'exam',
      q: 'In `show etherchannel summary`, Port-channel1 shows `(SD)` and member Gi0/1 shows `(I)`. What do those flags indicate?',
      options: ['Port-channel1 is Layer 2 and up; Gi0/1 is suspended', 'Port-channel1 is Layer 3 and down; Gi0/1 is hot-standby', 'Port-channel1 is suspended due to STP; Gi0/1 is active', 'Port-channel1 is Layer 2 and down; Gi0/1 is operating stand-alone (not bundled)'],
      answer: 3,
      because: 'In Cisco EtherChannel summary flags, `S` = Layer 2, `D` = down, and `I` = stand-alone (individual), usually indicating the peer is not sending LACP/PAgP negotiations.'
    },
    {
      id: 'q-net-201',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Cabling & Duplex',
      command: 'show interfaces',
      difficulty: 'exam',
      q: 'An access port shows rising `late collisions` and `runts` while connected to a legacy server locked at `100/full`. What is the cause?',
      options: ['A duplex mismatch where the switch fell back to half-duplex while the server is forced full-duplex', 'An 802.1Q native VLAN mismatch', 'Insufficient memory in the MAC address table', 'An ACL blocking ICMP echo replies'],
      answer: 0,
      because: 'When one side forces full-duplex (disabling autonegotiation) and the switch autonegotiates to half-duplex, frames collide late on the wire because the full-duplex side transmits without CSMA/CD deferral.'
    },
    {
      id: 'q-net-202',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'IPv6 Addressing',
      command: 'ip -6 addr',
      difficulty: 'core',
      q: 'Which IPv6 address type is automatically assigned on every IPv6-enabled Ethernet interface and used as the next-hop in OSPFv3/RIPng routes?',
      options: ['Unique Local (fc00::/7)', 'Global Unicast (2000::/3)', 'Link-Local (fe80::/10)', 'Multicast (ff00::/8)'],
      answer: 2,
      because: 'Link-local addresses (`fe80::/10`) are mandatory on IPv6 interfaces, never routed off-link, and serve as next-hops for dynamic routing and Neighbor Discovery.'
    },
    {
      id: 'q-net-203',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'IPv6 EUI-64',
      command: 'show ipv6 interface',
      difficulty: 'exam',
      q: 'Using Modified EUI-64, a router derives an interface ID from MAC `0011.2233.4455`. Which 64-bit interface ID results?',
      options: ['0011:22ff:fe33:4455', '0211:22ff:fe33:4455', 'fe80:22ff:fe33:4455', '0211:2233:fffe:4455'],
      answer: 1,
      because: 'EUI-64 inserts `fffe` in the middle (`0011:22ff:fe33:4455`) and flips the 7th (U/L) bit of the first byte: `0x00` becomes `0x02`, giving `0211:22ff:fe33:4455`.'
    },
    {
      id: 'q-net-204',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'STP Loop Prevention',
      command: 'spanning-tree guard root',
      difficulty: 'exam',
      q: 'You want an uplink to a customer or downstream switch to accept BPDUs normally, yet prevent that downstream switch from ever winning the Root Bridge election. Which STP feature achieves this?',
      options: ['PortFast', 'BPDU Filter', 'Root Guard', 'UplinkFast'],
      answer: 2,
      because: 'Root Guard monitors a port for superior BPDUs; if a downstream switch attempts to become root, the port transitions to `root-inconsistent` (blocking) until superior BPDUs cease.'
    },
    {
      id: 'q-net-205',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'DTP & Trunk Negotiation',
      command: 'switchport nonegotiate',
      difficulty: 'core',
      q: 'What happens when one switch port is configured as `switchport mode trunk` + `switchport nonegotiate` and the peer is left at default `dynamic auto`?',
      options: ['Both sides negotiate an 802.1Q trunk via DTP', 'One side trunks while the peer remains an access port, breaking tagged VLANs', 'The link automatically enters LACP suspended state', 'Both ports revert to VLAN 1 access ports'],
      answer: 1,
      because: 'Disabling DTP (`nonegotiate`) stops trunk negotiation frames, so a `dynamic auto` peer stays in access mode and drops tagged VLAN frames.'
    },
    {
      id: 'q-net-206',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'CDP & LLDP',
      command: 'show lldp neighbors detail',
      difficulty: 'core',
      q: 'In a multi-vendor campus with Cisco switches and Linux/Arista hosts, which Layer 2 discovery protocol should you enable to map neighbor ports and management IPs across vendors?',
      options: ['CDP', 'VTP', 'LLDP (IEEE 802.1AB)', 'DTP'],
      answer: 2,
      because: 'LLDP (802.1AB) is vendor-neutral and supported across Cisco, Linux (`lldpd`), Juniper, Arista, and VoIP phones, whereas CDP is Cisco-proprietary.'
    },
    {
      id: 'q-net-207',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Switch Virtual Interface',
      command: 'show ip interface brief',
      difficulty: 'exam',
      q: 'On a Layer 3 switch, `Vlan 50` exists in the VLAN database and `interface Vlan50` has an IP and `no shutdown`, yet `show ip interface brief` shows `Vlan50 up/down`. Why?',
      options: ['The switch lacks a default gateway', 'No physical access or trunk port carrying active VLAN 50 is currently up/up (forwarding)', 'HSRP is not configured on VLAN 50', 'PortFast is enabled on VLAN 50 ports'],
      answer: 1,
      because: 'Per Cisco SVI autostate rules, an SVI stays line-protocol `down` until at least one Layer 2 port belonging to that VLAN is up/up and in STP forwarding state.'
    },
    {
      id: 'q-net-208',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Voice VLAN',
      command: 'switchport voice vlan',
      difficulty: 'exam',
      q: 'An IP phone and a desktop PC daisy-chain into one switch access port configured with `switchport access vlan 10` and `switchport voice vlan 20`. How are frames tagged on the wire?',
      options: ['Both PC and phone traffic arrive untagged in VLAN 10', 'Phone frames carry an 802.1Q tag for VLAN 20 while PC frames remain untagged (assigned to VLAN 10)', 'Both devices share a single IP subnet across both VLANs', 'The port disables STP and PortFast'],
      answer: 1,
      because: 'A voice-enabled access port acts as a multi-VLAN access port: the phone learns VLAN 20 via CDP/LLDP-MED and tags voice frames, while PC data passes untagged into access VLAN 10.'
    },
    {
      id: 'q-net-209',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Subnetting',
      command: 'ip route',
      difficulty: 'exam',
      q: 'Which CIDR block summarizes the four contiguous networks 192.168.16.0/24, 192.168.17.0/24, 192.168.18.0/24, and 192.168.19.0/24 without covering extra ranges?',
      options: ['192.168.16.0/21', '192.168.16.0/23', '192.168.16.0/22', '192.168.0.0/16'],
      answer: 2,
      because: 'Combining 4 contiguous /24 subnets removes 2 prefix bits (24 - 2 = /22). In the third octet, 16..19 align cleanly on a multiple of 4 (`000100xx`).'
    },
    {
      id: 'q-net-210',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'ARP Proxy / Gratuitous ARP',
      command: 'arping',
      difficulty: 'exam',
      q: 'During an HA failover, a standby Linux firewall promotes a VIP on eth0 and immediately emits a Gratuitous ARP. What problem does this prevent?',
      options: ['BGP route dampening on upstream peers', 'Upstream switches and hosts continuing to send frames to the old active node’s MAC address until ARP timers expire', 'DHCPv6 prefix delegation loops', 'TCP SYN flood amplification'],
      answer: 1,
      because: 'Gratuitous ARP announces the VIP-to-new-MAC binding so connected switches update their CAM tables and neighboring hosts overwrite stale ARP cache entries right away.'
    },
    {
      id: 'q-net-211',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'MST Spanning Tree',
      command: 'show spanning-tree mst',
      difficulty: 'exam',
      q: 'Why do large campuses migrate from Rapid PVST+ (100+ VLANs) to Multiple Spanning Tree (MST / 802.1s)?',
      options: ['MST maps groups of VLANs to a small number of STP instances, slashing CPU and BPDU overhead', 'MST eliminates the need for Root Bridges completely', 'MST automatically encrypts inter-switch BPDUs', 'MST disables blocking ports so all links forward simultaneously'],
      answer: 0,
      because: 'Rapid PVST+ runs a separate STP instance per VLAN. MST groups multiple VLANs into shared instances (e.g., Instance 1 and Instance 2) to reduce switch control-plane load.'
    },
    {
      id: 'q-net-212',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Layer 2 MTU & Jumbo Frames',
      command: 'ping -M do -s 8972',
      difficulty: 'exam',
      q: 'You want to test 9000-byte jumbo frame forwarding end-to-end from a Linux host using ICMP echo without fragmentation. Which payload size `-s` produces a 9000-byte IP packet?',
      options: ['9000', '8972', '8950', '9028'],
      answer: 1,
      because: 'IPv4 header (20 bytes) + ICMP header (8 bytes) = 28 bytes overhead, so `8972 + 28 = 9000` bytes inside the Ethernet payload.'
    },
    {
      id: 'q-net-213',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Broadcast & Multicast Domains',
      command: 'ip link',
      difficulty: 'core',
      q: 'Which layer of the OSI model stops Layer 2 broadcast traffic by default unless explicitly configured to relay it?',
      options: ['Layer 1 hub', 'Layer 2 unmanaged switch', 'Layer 3 router interface', '802.1Q trunk port'],
      answer: 2,
      because: 'Routers separate broadcast domains at Layer 3 and do not forward local Layer 2 broadcasts unless configured with a relay such as `ip helper-address`.'
    },
    {
      id: 'q-net-214',
      domain: 'Tier 1 · Addressing, ARP & Switching',
      topic: 'Errdisable Recovery',
      command: 'show interfaces status err-disabled',
      difficulty: 'core',
      q: 'An access switch port entered `err-disabled` due to `psecure-violation`. After replacing the rogue device, how do you bring the port back manually without waiting for recovery timers?',
      options: ['Run `clear mac address-table dynamic` in global config', 'Run `shutdown` followed by `no shutdown` on that interface', 'Change the port to `switchport mode trunk`', 'Reload the entire switch stack'],
      answer: 1,
      because: 'Clearing the condition and bouncing the port with `shutdown` / `no shutdown` restores an `err-disabled` interface (or configure `errdisable recovery cause psecure-violation`).'
    },

    // ---------- Tier 2 · IP Routing, OSPF & Redundancy (22) ----------
    {
      id: 'q-net-215',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'Administrative Distance',
      command: 'show ip route',
      difficulty: 'core',
      q: 'A router learns 10.40.0.0/24 via OSPF (AD 110, metric 20) and has a floating static route for 10.40.0.0/24 with AD 150. Which route is active in the RIB?',
      options: ['The floating static route because static routes always beat dynamic protocols', 'The OSPF route because AD 110 is lower (more believable) than AD 150', 'Both routes load-balance equally', 'Neither route until BGP redistributes them'],
      answer: 1,
      because: 'For identical prefixes, IOS compares Administrative Distance first (lowest wins). AD 110 < AD 150, so OSPF stays installed until it disappears.'
    },
    {
      id: 'q-net-216',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'Static Routing',
      command: 'ip route',
      difficulty: 'exam',
      q: 'Why should an Ethernet multi-access static route specify a next-hop IP address (`ip route 10.9.0.0 255.255.0.0 172.16.1.2`) rather than only an exit interface (`Gi0/0`)?',
      options: ['Exit-interface-only routes on broadcast Ethernet cause the router to ARP for every individual destination IP, risking ARP/CEF exhaustion', 'Exit-interface static routes have an Administrative Distance of 255', 'Cisco IOS rejects exit interfaces on GigabitEthernet ports', 'Next-hop IP routes bypass the routing table entirely'],
      answer: 0,
      because: 'Pointing a static route solely to a broadcast interface makes the router treat the destination network as directly connected and ARP for every host (relying on upstream Proxy ARP).'
    },
    {
      id: 'q-net-217',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF Adjacency',
      command: 'show ip ospf interface',
      difficulty: 'exam',
      q: 'Two routers fail to form an OSPF adjacency across a broadcast link. `debug ip ospf adj` shows `Mismatched hello parameters`. Which parameters MUST match in OSPF Hello packets?',
      options: ['Router ID and OSPF process ID', 'Hello interval, Dead interval, Area ID, subnet mask, and stub flag', 'Hostname and system uptime', 'Interface bandwidth and reference bandwidth'],
      answer: 1,
      because: 'Neighbors must share Area ID, Hello/Dead timers, subnet mask (on multi-access links), stub area flag, and authentication settings. Process ID is locally significant.'
    },
    {
      id: 'q-net-218',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF Reference Bandwidth',
      command: 'auto-cost reference-bandwidth',
      difficulty: 'exam',
      q: 'By default in OSPFv2 (reference bandwidth 100 Mbps), what OSPF cost do both a 1 Gbps interface and a 10 Gbps interface receive?',
      options: ['10 and 1 respectively', 'Both receive cost 1, preventing OSPF from preferring the 10 Gbps path', '100 and 10 respectively', 'Both receive cost 10'],
      answer: 1,
      because: 'Since `100 / 1000 = 0.1` and `100 / 10000 = 0.01` both round up to minimum cost `1`, update `auto-cost reference-bandwidth 100000` (100 Gbps) consistently on every router.'
    },
    {
      id: 'q-net-219',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF Passive Interface',
      command: 'passive-interface',
      difficulty: 'core',
      q: 'What does `passive-interface GigabitEthernet0/1` do inside `router ospf 1`?',
      options: ['Removes GigabitEthernet0/1’s subnet from OSPF LSAs completely', 'Stops sending and receiving OSPF Hellos on Gi0/1 while still advertising its connected subnet into OSPF', 'Forces Gi0/1 to become the DR unconditionally', 'Shuts down IPv4 forwarding on Gi0/1'],
      answer: 1,
      because: 'Passive interfaces advertise their connected network into OSPF without sending Hellos or forming neighbor adjacencies on untrusted user/access LANs.'
    },
    {
      id: 'q-net-220',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF Router ID',
      command: 'show ip ospf',
      difficulty: 'exam',
      q: 'You configure `router-id 1.1.1.1` on an already running OSPF router with active adjacencies, yet `show ip ospf neighbor` on peers still shows the old RID. Why?',
      options: ['Loopback interfaces always override manual `router-id` commands', 'OSPF uses a new manual Router ID only after `clear ip ospf process` (or reload)', 'Area 0 refuses numeric Router IDs below 10.0.0.0', 'The peer routers must also run `router-id 1.1.1.1`'],
      answer: 1,
      because: 'Changing the OSPF RID does not disrupt existing adjacencies automatically; you must reset the process (`clear ip ospf process`) for the new RID to take effect.'
    },
    {
      id: 'q-net-221',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'HSRP Preempt & Tracking',
      command: 'show standby',
      difficulty: 'exam',
      q: 'R1 has HSRP priority 120 with `standby 1 preempt` and `standby 1 track 10 decrement 30`. R2 has priority 105 with `standby 1 preempt`. If R1’s tracked WAN link fails and later recovers, what happens?',
      options: ['R2 stays Active forever because HSRP never preempts back', 'R1 drops to 90 so R2 preempts to Active; when object 10 recovers, R1 returns to 120 and preempts back to Active', 'Both routers enter Speak state simultaneously', 'HSRP drops the virtual MAC address until manually cleared'],
      answer: 1,
      because: 'When tracked object 10 goes down, R1 drops from 120 to 90 (< 105), allowing R2 (with `preempt`) to take over; once object 10 recovers, R1 returns to 120 and preempts back.'
    },
    {
      id: 'q-net-222',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'HSRP vs VRRP',
      command: 'show vrrp brief',
      difficulty: 'core',
      q: 'What is the standard virtual MAC address format for VRRPv2 group 25 (0x19) compared with HSRPv1 group 25?',
      options: ['VRRP uses 0000.5e00.0119; HSRPv1 uses 0000.0c07.ac19', 'VRRP uses 0000.0c07.ac19; HSRPv1 uses 0000.5e00.0119', 'Both protocols share 0000.0c9f.f019', 'Neither uses a virtual MAC address; they rewrite host ARP caches'],
      answer: 0,
      because: 'IANA assigned `0000.5e00.01xx` to VRRP (group `0x19` = 25), whereas Cisco HSRPv1 uses `0000.0c07.acxx` (HSRPv2 uses `0000.0c9f.fxxx`).'
    },
    {
      id: 'q-net-223',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF Multi-Area',
      command: 'show ip ospf border-routers',
      difficulty: 'exam',
      q: 'In a multi-area OSPF network, Area 1 connects to Area 2 through an ABR, with neither area touching Area 0. What happens to inter-area routes between Area 1 and Area 2?',
      options: ['They propagate normally using Type 3 Summary LSAs', 'They fail to exchange across the ABR unless connected via Area 0 or a Virtual Link', 'OSPF converts them automatically into Type 5 External LSAs', 'The ABR promotes Area 1 to become a second backbone area'],
      answer: 1,
      because: 'All non-backbone OSPF areas must connect directly to Area 0 (or be bridged with a virtual link/GRE tunnel) so ABRs can exchange Type 3 Summary LSAs safely without loops.'
    },
    {
      id: 'q-net-224',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF Default Route',
      command: 'default-information originate',
      difficulty: 'exam',
      q: 'A hub router runs `default-information originate` (without `always`) under OSPF, yet branch routers do not see `O*E2 0.0.0.0/0`. What is the most likely reason?',
      options: ['The hub router does not currently have a default route (`0.0.0.0/0`) in its own routing table', 'Branch routers require `default-information originate` as well', 'OSPF only injects default routes into Area 0, never into other areas', 'The `always` keyword is required for Area 0'],
      answer: 0,
      because: 'Without `always`, OSPF advertises an external default LSA only if the ASBR already holds an active `0.0.0.0/0` route in its local RIB.'
    },
    {
      id: 'q-net-225',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'EIGRP Variance & Feasibility',
      command: 'show ip eigrp topology',
      difficulty: 'exam',
      q: 'For an alternate EIGRP path to qualify as a Feasible Successor (loop-free backup route), which condition must hold?',
      options: ['Its Reported Distance (RD) must be strictly less than the Successor’s Feasible Distance (FD)', 'Its Feasible Distance must be equal to the Successor’s Feasible Distance', 'Its hop count must be smaller than 3', 'Its interface bandwidth must exceed 1 Gbps'],
      answer: 0,
      because: 'EIGRP’s Feasibility Condition states that a neighbor’s Advertised/Reported Distance (`RD < FD_successor`) guarantees the neighbor is not looping back through us.'
    },
    {
      id: 'q-net-226',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'Policy-Based Routing',
      command: 'show route-map',
      difficulty: 'exam',
      q: 'An engineer applies an inbound `route-map PBR` on Gi0/0 to send subnet 10.5.0.0/24 via `set ip next-hop 172.16.9.2`. When does normal RIB lookup occur for packets matching that route-map?',
      options: ['Never; PBR drops packets if 172.16.9.2 goes down unless `default` next-hop is used', 'Only if the matched next-hop 172.16.9.2 becomes unreachable (not in ARP/connected RIB) and no drop policy applies', 'Before the route-map is evaluated', 'Only for UDP traffic'],
      answer: 1,
      because: 'With `set ip next-hop` (non-default), the router uses the policy next-hop if up/reachable and falls back to normal destination-based RIB routing if that next-hop goes down.'
    },
    {
      id: 'q-net-227',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'BFD Failover',
      command: 'show bfd neighbors',
      difficulty: 'exam',
      q: 'Why do operators enable BFD (Bidirectional Forwarding Detection) alongside OSPF or BGP instead of lowering protocol Hello timers to sub-second values?',
      options: ['BFD offloads lightweight sub-second liveness checks (often in hardware) and notifies multiple routing protocols on failure without overloading the control plane', 'BFD encrypts OSPF LSAs between peers', 'BFD replaces the need for Layer 3 IP addresses on interfaces', 'BFD automatically repairs fiber cuts'],
      answer: 0,
      because: 'Aggressive OSPF/BGP timers strain router CPUs at scale; BFD detects forwarding-plane drops in tens of milliseconds and triggers immediate neighbor teardown.'
    },
    {
      id: 'q-net-228',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'ECMP Load Balancing',
      command: 'show ip cef',
      difficulty: 'exam',
      q: 'Under default Cisco CEF per-destination load sharing across two equal-cost paths, why might a single large SCP transfer between Server A and Server B saturate only one link?',
      options: ['CEF hashes source/destination IP (and L4 ports) so a single 5-tuple flow stays pinned to one path to avoid out-of-order packets', 'CEF disables the second path whenever TCP port 22 is used', 'OSPF only installs one equal-cost route unless `maximum-paths 1` is configured', 'Equal-cost links must run different routing protocols'],
      answer: 0,
      because: 'Per-flow / per-destination CEF hashing preserves packet order within each flow, meaning a single stream only uses one member link while diverse traffic spreads across links.'
    },
    {
      id: 'q-net-229',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'Linux Policy Routing',
      command: 'ip rule show',
      difficulty: 'exam',
      q: 'A dual-homed Linux host has two NICs (`eth0` ISP-A, `eth1` ISP-B). Traffic arriving on `eth1` tries to reply via `eth0`’s default gateway and fails asymmetric checks. How do you keep replies on `eth1`?',
      options: ['Disable `lo` interface routing', 'Create a secondary routing table (`rt_tables`) for `eth1` and add an `ip rule from <eth1-IP> lookup <table_id>`', 'Configure two default routes with identical metrics in `main`', 'Enable `ip_forward = 0`'],
      answer: 1,
      because: 'Source-based policy routing (`ip rule add from <eth1_ip> table isp2`) forces replies sourced from `eth1` to consult `isp2`’s dedicated default route instead of `main`.'
    },
    {
      id: 'q-net-230',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF Network Types',
      command: 'ip ospf network point-to-point',
      difficulty: 'exam',
      q: 'What benefits come from setting `ip ospf network point-to-point` on a routed Ethernet link carrying only two OSPF routers?',
      options: ['It eliminates DR/BDR election and waiting timers so adjacency reaches FULL faster and omits Type 2 Network LSAs', 'It disables Hello packets completely', 'It allows mismatched subnet masks between neighbors', 'It converts the link into an Area 0 virtual link'],
      answer: 0,
      because: 'Two-router Ethernet transit links do not need a DR/BDR or Wait timer (40s); switching to `point-to-point` cuts convergence delay and shrinks the LSDB.'
    },
    {
      id: 'q-net-231',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'Route Redistribution',
      command: 'redistribute',
      difficulty: 'exam',
      q: 'When redistributing static or connected routes into OSPF without `subnets`, what silently fails in IOS?',
      options: ['Only classful major network boundaries (/8, /16, /24) are redistributed; VLSM subnets are skipped', 'All OSPF neighbors reset back to INIT', 'Every redistributed route gets AD 200', 'The router stops advertising Area 0 routes'],
      answer: 0,
      because: 'IOS `redistribute ...` into OSPF omits non-classful subnets unless the `subnets` keyword is appended (`redistribute static subnets`).'
    },
    {
      id: 'q-net-232',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'IPv6 OSPFv3',
      command: 'show ipv6 ospf neighbor',
      difficulty: 'exam',
      q: 'Why can OSPFv3 form neighbor adjacencies even when `ipv6 unicast-routing` is verified and interfaces only have link-local addresses configured?',
      options: ['OSPFv3 peers communicate directly over IPv6 link-local addresses (`fe80::`) and multicast `ff02::5` / `ff02::6`', 'OSPFv3 encapsulates packets inside IPv4 headers', 'OSPFv3 uses MAC broadcast frames instead of IP', 'OSPFv3 assigns temporary global addresses during Hello exchange'],
      answer: 0,
      because: 'OSPFv3 exchanges protocol packets using source link-local addresses (`fe80::`), decoupled from the global prefixes advertised inside Intra-Area Prefix LSAs.'
    },
    {
      id: 'q-net-233',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'Asymmetric Routing',
      command: 'traceroute',
      difficulty: 'exam',
      q: 'Packets from Branch to HQ follow R1 → R3, while return packets from HQ to Branch travel R3 → R2 → Firewall → R1. Which issue does this cause most often?',
      options: ['Ethernet ARP entries expire every 5 seconds', 'A stateful firewall on the return path drops TCP packets for flows whose SYN was never seen', 'OSPF rejects the asymmetric path in its SPF tree', 'DNS switches automatically from UDP to TCP'],
      answer: 1,
      because: 'Stateless routers tolerate asymmetric paths, but stateful firewalls inspect the initial SYN and drop mid-session return traffic arriving on an unexpected path.'
    },
    {
      id: 'q-net-234',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'TTL Expiration',
      command: 'traceroute -n',
      difficulty: 'core',
      q: 'A forwarding loop exists between R1 and R2 for prefix 10.88.0.0/24. Which symptom appears in `traceroute 10.88.0.10`?',
      options: ['Single hop timeout followed by destination unreachable', 'Repeating alternating hops between R1 and R2 until TTL hits max hops (30)', 'Immediate ICMP Echo Reply from R1', 'An NXDOMAIN error from the local resolver'],
      answer: 1,
      because: 'A routing loop bounces packets back and forth between R1 and R2, decrementing IP TTL by 1 per hop until TTL reaches 0 and traceroute exhausts max hops.'
    },
    {
      id: 'q-net-235',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'VRRP Priority & Preemption',
      command: 'show vrrp',
      difficulty: 'core',
      q: 'In VRRP (RFC 5798), what is true about preemption and priority 255?',
      options: ['Preemption is off by default, and priority 255 means the router shuts down its interface', 'Preemption is enabled by default, and priority 255 is reserved for the router that owns the physical IP equal to the virtual IP', 'VRRP requires all routers to share priority 100', 'VRRP only supports IPv6 networks'],
      answer: 1,
      because: 'Unlike HSRP (preempt off by default), VRRP defaults to preempt enabled, and priority 255 designates the IP address owner.'
    },
    {
      id: 'q-net-236',
      domain: 'Tier 2 · IP Routing, OSPF & Redundancy',
      topic: 'OSPF NSSA',
      command: 'area nssa',
      difficulty: 'exam',
      q: 'A branch area must block external Type 5 LSAs from the core, yet still redistribute a local static/BGP branch prefix into OSPF. Which OSPF area type fits?',
      options: ['Standard Stub Area', 'Totally Stubby Area', 'Not-So-Stubby Area (NSSA)', 'Backbone Area 0'],
      answer: 2,
      because: 'An NSSA blocks Type 5 LSAs from entering while permitting a local ASBR to inject Type 7 LSAs, which the ABR translates into Type 5 toward Area 0.'
    },

    // ---------- Tier 3 · Services, Firewalls & VPNs (22) ----------
    {
      id: 'q-net-237',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'DHCP DORA',
      command: 'show ip dhcp binding',
      difficulty: 'core',
      q: 'In the DHCPv4 DORA exchange, which message is sent first by a client booting with no IP address, and to which destination?',
      options: ['DHCPREQUEST to the gateway unicast IP', 'DHCPDISCOVER as a broadcast (255.255.255.255) from 0.0.0.0:68 to UDP port 67', 'DHCPOFFER from UDP port 68 to 67', 'DHCPACK from the relay agent'],
      answer: 1,
      because: 'Clients broadcast DHCPDISCOVER from `0.0.0.0` UDP/68 to `255.255.255.255` UDP/67 to locate reachable DHCP servers or relays.'
    },
    {
      id: 'q-net-238',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'DHCP Snooping & DAI',
      command: 'show ip dhcp snooping binding',
      difficulty: 'exam',
      q: 'Dynamic ARP Inspection (DAI) drops valid ARP replies from a server configured with a static IP address on an untrusted port. Why, and how do you permit it safely?',
      options: ['DAI checks ARP packets against the DHCP snooping table; configure an `arp access-list` mapped with `ip arp inspection filter ... static` for that static server', 'DAI requires turning off PortFast on the server port', 'Static servers must use UDP instead of ARP', 'Enable `ip helper-address` on the server access port'],
      answer: 0,
      because: 'Static hosts never generate DHCP snooping bindings, so DAI drops their ARPs unless an ARP ACL is bound to the VLAN (`ip arp inspection filter <acl> vlan <id>`).'
    },
    {
      id: 'q-net-239',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'NAT / PAT',
      command: 'show ip nat translations',
      difficulty: 'exam',
      q: 'Two internal hosts (`10.1.1.10` and `10.1.1.11`) open HTTPS connections simultaneously through a router using PAT (`overload`) on public IP `203.0.113.5`. How does the router separate return traffic?',
      options: ['It assigns each host a unique public /32 IP from a dynamic pool', 'It tracks unique source TCP port translations mapped to each inside local IP and port', 'It inspects HTTP Host headers inside the encrypted TLS payload', 'It blocks the second host until the first finishes'],
      answer: 1,
      because: 'Port Address Translation (PAT / NAPT) rewrites and records unique outside source ports so returning packets map back to the exact internal socket.'
    },
    {
      id: 'q-net-240',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'NAT Order of Operations',
      command: 'show ip nat statistics',
      difficulty: 'exam',
      q: 'On a Cisco IOS router, an inside host accesses an external server. Which occurs FIRST for an inside-to-outside packet: routing lookup or inside-to-outside NAT translation?',
      options: ['NAT always translates before routing in both directions', 'Inside-to-outside performs routing lookup before NAT translation; outside-to-inside translates NAT before routing lookup', 'Routing never inspects translated addresses', 'ACLs only match outside global addresses on inside interfaces'],
      answer: 1,
      because: 'Inside → outside: input ACL → routing → NAT inside-to-outside. Outside → inside: input ACL → NAT outside-to-inside → routing.'
    },
    {
      id: 'q-net-241',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'Extended ACL Placement',
      command: 'show access-lists',
      difficulty: 'core',
      q: 'Where should an extended IPv4 ACL blocking a specific workstation from reaching one remote database server normally be placed?',
      options: ['As close to the destination server as possible, outbound', 'As close to the traffic source as possible, inbound, to drop unwanted packets early', 'Only on loopback interfaces', 'On every trunk link in the core'],
      answer: 1,
      because: 'Extended ACLs match both source and destination, so placing them near the source saves core bandwidth and CPU; standard ACLs go near the destination.'
    },
    {
      id: 'q-net-242',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'ACL Established / Stateful',
      command: 'ip access-list extended',
      difficulty: 'exam',
      q: 'A stateless router ACL on the WAN interface uses `permit tcp any 10.20.0.0 0.0.255.255 established`. Which packets does `established` match?',
      options: ['Only packets matching an active firewall state table', 'TCP packets with the ACK or RST flag set (not pure initial SYN packets)', 'All UDP and ICMP return packets', 'Only packets using TLS 1.3'],
      answer: 1,
      because: 'IOS `established` checks TCP flags for ACK or RST. While it blocks unsolicited inbound `SYN` packets, it is stateless and weaker than Zone-Based Firewall or nftables conntrack.'
    },
    {
      id: 'q-net-243',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'DNS Record Types',
      command: 'dig',
      difficulty: 'core',
      q: 'An internal web service fails over to a new IPv4 address. Why might a CNAME record pointing `portal.example.com` to `lb01.example.com` NOT be valid at the zone apex (`example.com`)?',
      options: ['CNAME records cannot coexist with other records (like SOA and NS) at the same domain name', 'CNAME records only resolve IPv6 AAAA addresses', 'DNS forbids CNAME targets inside the same domain', 'CNAME TTLs are fixed at 24 hours'],
      answer: 0,
      because: 'RFC 1034/1912 prohibits a CNAME from sharing a node name with SOA/NS/MX records, which is why zone apexes require A/AAAA or provider ALIAS/ANAME records.'
    },
    {
      id: 'q-net-244',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'DNS Over TCP',
      command: 'dig +tcp',
      difficulty: 'exam',
      q: 'Small DNS lookups work across a firewall, while large DNSSEC-signed responses (`dig +dnssec`) time out. Which firewall rule is likely missing?',
      options: ['ICMPv6 Echo Request', 'TCP port 53 alongside UDP port 53', 'UDP port 123 for NTP', 'TCP port 853 only'],
      answer: 1,
      because: 'When a UDP DNS response exceeds buffer size (TC bit set, common with DNSSEC or large TXT records), clients retry over TCP/53; blocking TCP/53 breaks large replies.'
    },
    {
      id: 'q-net-245',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'NTP Stratum & Sync',
      command: 'show ntp status',
      difficulty: 'exam',
      q: 'A router runs `show ntp associations` and lists its upstream server with a `*` prefix and `stratum 3`, while a second peer has `+`. What do `*` and `+` signify?',
      options: ['`*` is rejected; `+` is unreachable', '`*` is the currently selected system synchronization peer; `+` is a valid candidate included in the combine set', '`*` means stratum 16 unsynchronized', '`+` means hardware GPS clock attached locally'],
      answer: 1,
      because: 'In `show ntp associations` / `ntpq -p`, `*` denotes the active sys.peer, `+` denotes an acceptable candidate, and `x`/`-` denote falsetickers or outliers.'
    },
    {
      id: 'q-net-246',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'Syslog Severities',
      command: 'logging trap',
      difficulty: 'core',
      q: 'An engineer configures `logging trap warnings` (severity 4). Which syslog severity levels will the router forward to the syslog server?',
      options: ['Only level 4 messages', 'Levels 4, 5, 6, and 7 (informational and debug)', 'Levels 0 through 4 (emergencies, alerts, critical, errors, warnings)', 'Levels 1 through 3 only'],
      answer: 2,
      because: 'Syslog logs the configured level and all numerically lower (more severe) levels: `0=emerg` .. `4=warning` .. `7=debug`.'
    },
    {
      id: 'q-net-247',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'IPsec IKEv2 Phases',
      command: 'show crypto ikev2 sa',
      difficulty: 'exam',
      q: 'During an IPsec site-to-site tunnel setup across a NAT router, which port carries IKE negotiation initially and which port carries ESP after NAT-T detection?',
      options: ['UDP 500 initially, switching to UDP 4500 (NAT-Traversal) with ESP encapsulated in UDP', 'TCP 443 initially, switching to IP protocol 47', 'UDP 161 initially, switching to TCP 500', 'IP protocol 50 initially, switching to UDP 500'],
      answer: 0,
      because: 'IKE starts on UDP/500; when NAT-T detects a NAT device along the path, IKE and ESP encapsulate inside UDP/4500 so NAT routers can translate port headers.'
    },
    {
      id: 'q-net-248',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'IPsec Crypto ACL Match',
      command: 'show crypto session detail',
      difficulty: 'exam',
      q: 'An IPsec policy-based site-to-site tunnel drops traffic after an internal subnet expansion. Peer Phase 1 is UP (`QM_IDLE`), yet Phase 2 fails with `TS_UNACCEPTABLE` / proxy-ID mismatch. What is wrong?',
      options: ['The pre-shared keys differ on both gateways', 'The interesting-traffic crypto ACL / traffic selectors on the two peers do not mirror each other exactly', 'NAT-T is disabled on UDP 4500', 'The router clock is off by 2 minutes'],
      answer: 1,
      because: 'Policy-based IPsec negotiates Phase 2 Child SAs using traffic selectors; if Site A permits `10.1.0.0/23` and Site B expects `10.1.0.0/24`, peers reject with `TS_UNACCEPTABLE`.'
    },
    {
      id: 'q-net-249',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'WireGuard / Tunnel Interfaces',
      command: 'wg show',
      difficulty: 'exam',
      q: 'A WireGuard peer shows `latest handshake: 2 minutes ago`, yet traffic to `10.99.5.0/24` across `wg0` is silently dropped locally with `Required key not available`. What is missing?',
      options: ['`10.99.5.0/24` is not listed in the remote peer’s `AllowedIPs` stanza', 'TCP port 51820 is blocked by nftables', 'The kernel lacks IPv6 support', 'MTU on `wg0` is set to 1420'],
      answer: 0,
      because: 'WireGuard uses cryptokey routing: `AllowedIPs` acts as both the outbound routing selector and inbound source-IP ACL for each peer’s public key.'
    },
    {
      id: 'q-net-250',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'nftables Hook & Priority',
      command: 'nft list ruleset',
      difficulty: 'exam',
      q: 'In Linux `nftables`, a host acts as a router forwarding packets between `eth0` and `eth1`. Which netfilter hook sees transit packets that neither originate from nor terminate on the router itself?',
      options: ['`hook input`', '`hook output`', '`hook forward`', '`hook prerouting` only'],
      answer: 2,
      because: 'Transit packets routed through a Linux box traverse `prerouting` → `forward` → `postrouting`, whereas `input` and `output` apply only to host-terminated/originated traffic.'
    },
    {
      id: 'q-net-251',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'SNMPv3 Security Levels',
      command: 'show snmp user',
      difficulty: 'core',
      q: 'Which SNMPv3 security level provides both packet authentication (HMAC-SHA) and payload encryption (AES), rather than plaintext payloads?',
      options: ['`noAuthNoPriv`', '`authNoPriv`', '`authPriv`', '`v2c-priv`'],
      answer: 2,
      because: '`authPriv` enables both authentication (`auth` with SHA/SHA-2) and privacy/encryption (`priv` with AES-128/256).'
    },
    {
      id: 'q-net-252',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'RADIUS vs TACACS+',
      command: 'show aaa sessions',
      difficulty: 'core',
      q: 'Why do network engineering teams typically choose TACACS+ over RADIUS for router/switch CLI administration?',
      options: ['TACACS+ runs over UDP so it uses less firewall state', 'TACACS+ encrypts the entire payload and supports granular per-command authorization and accounting', 'RADIUS cannot authenticate SSH users', 'TACACS+ assigns IP addresses to DHCP clients'],
      answer: 1,
      because: 'TACACS+ encrypts the full TCP/49 body (not just the password) and separates authentication, per-command authorization, and command accounting.'
    },
    {
      id: 'q-net-253',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'GRE over IPsec',
      command: 'show interface tunnel 0',
      difficulty: 'exam',
      q: 'Why do enterprises wrap GRE tunnels inside IPsec (`tunnel protection ipsec profile`) instead of using plain policy-based IPsec alone?',
      options: ['GRE supports multicast/broadcast packets required by OSPF/EIGRP dynamic routing, while IPsec encrypts the GRE transport', 'GRE doubles the link physical bandwidth', 'Plain IPsec cannot carry TCP traffic', 'GRE eliminates IP MTU overhead completely'],
      answer: 0,
      because: 'Pure crypto-map IPsec only encapsulates unicast IP traffic matching ACLs; GRE carries dynamic routing protocols and non-IP/multicast frames inside an encrypted IPsec wrapper.'
    },
    {
      id: 'q-net-254',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'DHCP Option 43 / 150',
      command: 'ip dhcp pool',
      difficulty: 'core',
      q: 'Which DHCP option tells Cisco IP phones the IPv4 addresses of their TFTP configuration servers, and which option commonly tells lightweight APs their WLC address?',
      options: ['Option 150 for IP phones (TFTP list) and Option 43 for APs (WLC vendor-specific)', 'Option 3 for phones and Option 6 for APs', 'Option 82 for phones and Option 120 for APs', 'Option 66 for WLCs and Option 1 for phones'],
      answer: 0,
      because: 'Option 150 supplies an array of TFTP servers to Cisco IP phones; Option 43 delivers vendor-specific sub-options (WLC management IP) to access points.'
    },
    {
      id: 'q-net-255',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'Zone-Based Firewall',
      command: 'show policy-map type inspect zone-pair',
      difficulty: 'exam',
      q: 'In Cisco Zone-Based Policy Firewall (ZBFW), Interface A is in zone `INSIDE`, Interface B is in zone `OUTSIDE`, and Interface C has NO zone assigned. What traffic passes between `INSIDE` and Interface C?',
      options: ['All traffic passes because Interface C is unzoned', 'All traffic between a zoned interface and an unzoned interface is dropped by default', 'Only ICMP passes', 'Traffic passes in one direction only'],
      answer: 1,
      because: 'ZBFW enforces strict zone isolation: traffic cannot pass between a zoned interface and an unzoned interface, nor between two different zones without an explicit `zone-pair` policy.'
    },
    {
      id: 'q-net-256',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'NAT Overload Pool Exhaustion',
      command: 'show ip nat translations',
      difficulty: 'exam',
      q: 'A single outside PAT IP (`203.0.113.10`) handles 80,000 concurrent NAT sessions during peak load and new outbound connections fail. What resolves NAT port exhaustion?',
      options: ['Decrease the OSPF hello timer', 'Add a small NAT pool of multiple public IPs with `overload` (or increase port allocation / shorten stale timeouts)', 'Switch from PAT to static 1:1 NAT for one workstation', 'Enable `ip proxy-arp` on the WAN interface'],
      answer: 1,
      because: 'A single public IP has ~64k TCP/UDP ports per protocol. Configuring a multi-IP pool with `overload` multiplies available translation sockets.'
    },
    {
      id: 'q-net-257',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'DNS Split-Horizon',
      command: 'dig',
      difficulty: 'exam',
      q: 'External users resolve `app.halcyon.internal` to a public WAF IP (`198.51.100.20`), while corporate VPN users resolving the same FQDN receive its private VIP (`10.20.4.20`). Which DNS architecture provides this?',
      options: ['DNSSEC NSEC3 chaining', 'Split-horizon DNS (views serving different answers by client source subnet)', 'Reverse PTR delegation', 'Round-robin DNS TTL=0'],
      answer: 1,
      because: 'Split-horizon DNS (BIND views / internal vs public authoritative zones) returns internal RFC 1918 addresses to corporate clients and public edge IPs externally.'
    },
    {
      id: 'q-net-258',
      domain: 'Tier 3 · Services, Firewalls & VPNs',
      topic: 'uRPF Asymmetric Caveat',
      command: 'ip verify unicast',
      difficulty: 'exam',
      q: 'A multihomed edge router connects to ISP-A and ISP-B with asymmetric routing. Enabling Strict uRPF (`reachable-via rx`) drops valid customer traffic. What should you switch to?',
      options: ['Loose uRPF (`ip verify unicast source reachable-via any`)', 'Disable all IP routing on ISP-B', 'Set `no ip route-cache` on both WAN ports', 'Replace BGP with RIPv2'],
      answer: 0,
      because: 'Loose uRPF checks only that the source IP has *some* valid non-null0 route in the FIB (regardless of ingress interface), making it safe for asymmetric multihomed edges.'
    },

    // ---------- Tier 4 · BGP, WAN & Packet Triage (22) ----------
    {
      id: 'q-net-259',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP Neighbor States',
      command: 'show ip bgp summary',
      difficulty: 'exam',
      q: 'In `show ip bgp summary`, a peer’s `State/PfxRcd` column toggles continuously between `Idle` and `Active`. What does `Active` mean in BGP?',
      options: ['The BGP session is established and actively exchanging routes', 'The local router is actively trying to initiate a TCP port 179 connection to the peer and has not succeeded', 'The peer sent 0 prefixes because of a route-map', 'The peer hit its `maximum-prefix` limit and shut down'],
      answer: 1,
      because: 'In BGP FSM, `Active` is NOT healthy—it means TCP port 179 open attempts are failing or resetting (check reachability, ACLs on TCP/179, `update-source`, or `ebgp-multihop`).'
    },
    {
      id: 'q-net-260',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP Best Path Selection',
      command: 'show ip bgp',
      difficulty: 'exam',
      q: 'A Cisco BGP speaker has two valid paths with reachable next-hops, equal Weight (0), equal LOCAL_PREF (100), and both originated remotely (not locally). Which attribute breaks the tie next?',
      options: ['Lowest MED', 'Shortest AS_PATH length', 'Lowest Origin code (`i` < `e` < `?`)', 'Lowest BGP Router ID'],
      answer: 1,
      because: 'Cisco BGP best-path order: Weight → LOCAL_PREF → Locally originated → Shortest AS_PATH → Origin (`i` < `e` < `?`) → Lowest MED → eBGP over iBGP.'
    },
    {
      id: 'q-net-261',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'iBGP Split Horizon & Next-Hop-Self',
      command: 'neighbor next-hop-self',
      difficulty: 'exam',
      q: 'R1 learns prefix `203.0.113.0/24` over eBGP and reflects/forwards it via iBGP to R2. R2 sees the route in `show ip bgp` without a `>` best marker. Why, and what fixes it?',
      options: ['iBGP does not overwrite NEXT_HOP by default so R2 lacks a route to the eBGP peer’s transit IP; configure `neighbor <R2> next-hop-self` on R1', 'iBGP halves the AS_PATH length automatically', 'R2 needs `ebgp-multihop 2` toward R1', 'R1 must advertise `203.0.113.0/24` with `origin incomplete`'],
      answer: 0,
      because: 'iBGP preserves the external next-hop IP. Unless the external WAN link is inside your IGP, R1 must apply `next-hop-self` so R2 resolves the next hop to R1’s loopback.'
    },
    {
      id: 'q-net-262',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'iBGP Full Mesh vs Route Reflector',
      command: 'neighbor route-reflector-client',
      difficulty: 'exam',
      q: 'Why does an iBGP speaker refuse to advertise routes learned from one iBGP peer to a second iBGP peer by default?',
      options: ['To save TCP sockets', 'Because iBGP routes carry no AS_PATH updates inside the AS, split-horizon prevents intra-AS routing loops unless Route Reflectors or Confederations are used', 'Because BGP only advertises eBGP routes', 'Because iBGP requires OSPF Area 0 on every interface'],
      answer: 1,
      because: 'Inside an AS, AS_PATH does not grow, so iBGP enforces loop prevention by prohibiting re-advertising iBGP-learned paths to other iBGP peers without an RR/confederation.'
    },
    {
      id: 'q-net-263',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP AS_PATH Prepending',
      command: 'set as-path prepend',
      difficulty: 'exam',
      q: 'An enterprise with AS 65100 peers with two ISPs and wants inbound Internet return traffic to prefer ISP-1 over ISP-2. What outbound BGP change influences ISP-2 toward a less preferred path?',
      options: ['Raise LOCAL_PREF on routes received from ISP-1', 'Prepend `65100 65100` to AS_PATH on announcements advertised outbound toward ISP-2', 'Lower Weight on ISP-2 neighbors', 'Enable `bgp deterministic-med` locally'],
      answer: 1,
      because: 'Weight and LOCAL_PREF only affect *outbound* traffic within your own AS; prepending your own AS number outbound to ISP-2 makes that path longer for external ASes sending *inbound* traffic.'
    },
    {
      id: 'q-net-264',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP Update Source & eBGP Multihop',
      command: 'neighbor update-source Loopback0',
      difficulty: 'exam',
      q: 'You peer eBGP between two routers’ Loopback0 interfaces over parallel physical links. Both `update-source Loopback0` and static routes are configured, yet the peer stays Active. What is missing?',
      options: ['`neighbor <ip> ebgp-multihop 2` (or higher), because eBGP defaults to IP TTL=1', '`neighbor <ip> next-hop-self`', '`no auto-summary`', '`bgp log-neighbor-changes`'],
      answer: 0,
      because: 'Standard eBGP sets IP TTL=1; reaching a peer’s Loopback requires decrementing TTL at the ingress router (`ttl=0` drop) unless `ebgp-multihop` (or `ttl-security`) increases TTL.'
    },
    {
      id: 'q-net-265',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP Communities',
      command: 'neighbor send-community',
      difficulty: 'exam',
      q: 'You attach a standard BGP community `65100:200` via an outbound route-map, yet the ISP router receives no community tags on your prefixes. Why?',
      options: ['IOS strips BGP communities on outbound updates unless `neighbor <ip> send-community` (or `both`) is enabled', 'Standard communities must be configured inside OSPF', 'Communities only work over iBGP', 'The community value exceeds 16 bits'],
      answer: 0,
      because: 'Cisco IOS does not transmit BGP communities by default; you must configure `neighbor <peer> send-community` (standard/extended/both) under the address-family.'
    },
    {
      id: 'q-net-266',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP Network Statement',
      command: 'show ip bgp',
      difficulty: 'exam',
      q: 'You configure `network 10.50.0.0 mask 255.255.0.0` under BGP, but BGP does not advertise the prefix. The RIB only holds `10.50.1.0/24` and `10.50.2.0/24`. Why?',
      options: ['BGP `network` requires an exact prefix/mask match present in the local RIB (e.g., via a Null0 summary route)', 'BGP refuses RFC 1918 networks', 'BGP needs `redistribute connected` to advertise any summary', 'The mask must be a wildcard mask like `0.0.255.255`'],
      answer: 0,
      because: 'Unlike OSPF `network`, BGP `network` does not enable interfaces—it pulls an exact matching prefix/mask from the RIB (add `ip route 10.50.0.0 255.255.0.0 Null0` or `aggregate-address`).'
    },
    {
      id: 'q-net-267',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP Maximum Prefix',
      command: 'neighbor maximum-prefix',
      difficulty: 'exam',
      q: 'What protection does `neighbor 198.51.100.1 maximum-prefix 5000 80` provide on an edge eBGP session?',
      options: ['It filters prefixes longer than /24 automatically', 'It logs a warning at 80% (4,000 prefixes) and tears down the session if the peer leaks more than 5,000 prefixes', 'It limits outbound advertisements to 5 Mbps', 'It caps the AS_PATH length at 80 hops'],
      answer: 1,
      because: '`maximum-prefix` protects router RIB/FIB memory against accidental full-table leaks or BGP hijack floods from a customer/peer.'
    },
    {
      id: 'q-net-268',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'MPLS L3VPN RD vs RT',
      command: 'show bgp vpnv4 unicast all',
      difficulty: 'exam',
      q: 'In MPLS Layer 3 VPNs, what is the distinct role of the Route Distinguisher (RD) versus the Route Target (RT)?',
      options: ['RD makes overlapping customer IPv4 prefixes globally unique inside MP-BGP (`VPNv4`); RT controls VRF import/export membership', 'RT makes prefixes unique; RD controls VRF import/export', 'Both are only used inside OSPF Area 0', 'RD replaces the MPLS transport label on P routers'],
      answer: 0,
      because: 'RD prepends a 64-bit value to turn customer IPv4 routes into unique VPNv4 prefixes; RT extended communities determine which VRFs import or export those routes.'
    },
    {
      id: 'q-net-269',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'DMVPN Phase 3',
      command: 'show dmvpn',
      difficulty: 'exam',
      q: 'In DMVPN Phase 3, what happens after Spoke-1 sends its first packet to Spoke-2 via the Hub?',
      options: ['All traffic remains permanently hairpinned through the Hub', 'The Hub sends an NHRP Traffic Indication (`ip nhrp redirect`), prompting Spoke-1 to resolve Spoke-2 and build a direct spoke-to-spoke tunnel (`ip nhrp shortcut`)', 'Spoke-1 disables BGP and switches to RIPv2', 'Spoke-2 rewrites its public WAN IP address'],
      answer: 1,
      because: 'DMVPN Phase 3 uses Hub `redirect` and Spoke `shortcut` mechanisms so spokes form direct dynamic tunnels even when the Hub summarizes spoke routes.'
    },
    {
      id: 'q-net-270',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'TCP MSS Clamping',
      command: 'ip tcp adjust-mss',
      difficulty: 'exam',
      q: 'Across a GRE+IPsec tunnel with 1400-byte interface MTU, ICMP ping tests pass yet HTTPS sessions hang after the TLS ClientHello. Applying `ip tcp adjust-mss 1360` fixes it. Why?',
      options: ['It compresses TLS certificates down to 1360 bytes', 'It rewrites the TCP SYN/SYN-ACK MSS option to 1360 bytes so endpoints send 1400-byte IP packets (1360 + 20 IP + 20 TCP) without needing PMTUD', 'It changes TCP traffic to UDP port 443', 'It raises the WAN physical MTU to 1540 bytes'],
      answer: 1,
      because: 'Clamping TCP MSS during the 3-way handshake caps segment sizes below tunnel overhead (1400 - 40 = 1360), bypassing broken PMTUD/ICMP black holes.'
    },
    {
      id: 'q-net-271',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'QoS LLQ vs CBWFQ',
      command: 'show policy-map interface',
      difficulty: 'exam',
      q: 'In a Cisco MQC policy-map, why does a `voice` class use `priority percent 20` instead of `bandwidth percent 20`?',
      options: ['`priority` creates a strict-priority Low Latency Queue (LLQ) serviced ahead of other queues (policed at 20% during congestion), minimizing voice jitter', '`bandwidth` drops all TCP packets automatically', '`priority` disables DSCP classification', '`bandwidth` applies only to IPv6 traffic'],
      answer: 0,
      because: 'CBWFQ `bandwidth` gives a minimum bandwidth guarantee subject to queuing delays behind other packets; LLQ `priority` drains latency-sensitive EF packets first with a built-in ceiling policer.'
    },
    {
      id: 'q-net-272',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'QoS DSCP EF & AF',
      command: 'show mls qos',
      difficulty: 'core',
      q: 'Which DiffServ DSCP value is the industry standard for strict-priority real-time voice payload traffic?',
      options: ['CS0 (DSCP 0)', 'AF11 (DSCP 10)', 'EF (Expedited Forwarding, DSCP 46)', 'CS6 (DSCP 48)'],
      answer: 2,
      because: 'RFC 3246 defines Expedited Forwarding (`EF`, DSCP 46 / binary `101110`) for low-loss, low-jitter voice media; CS6/CS7 are typically network control.'
    },
    {
      id: 'q-net-273',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'Packet Triage: TCP Handshake',
      command: 'tcpdump -nn',
      difficulty: 'exam',
      q: 'A packet capture on the server shows `SYN` arriving from the client and `SYN, ACK` leaving the server, followed by repeated client `SYN` retransmissions. What is the likeliest explanation?',
      options: ['The server process is crashed and not listening', 'The return `SYN, ACK` is being dropped on the path back to the client (firewall/routing/asymmetry)', 'The client rejected the server TLS certificate', 'DNS failed to resolve the server hostname'],
      answer: 1,
      because: 'If the server replies `SYN, ACK` yet the client keeps retransmitting initial `SYN`s, the client never received the `SYN, ACK` (return path drop or stateful firewall).'
    },
    {
      id: 'q-net-274',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'Packet Triage: TCP RST vs Timeout',
      command: 'nc -zv',
      difficulty: 'core',
      q: 'When running `nc -zv 10.20.30.40 8443`, `Connection refused` returns instantaneously, whereas `Connection timed out` hangs. What is the packet-level difference?',
      options: ['`Connection refused` means an active host/firewall sent TCP RST (or ICMP Unreachable); timeout means packets were silently dropped', 'Timeout means port 8443 is open and waiting for TLS', '`Connection refused` always indicates a broken Ethernet cable', 'Both mean the local DNS server is down'],
      answer: 0,
      because: 'A closed socket (or explicit `REJECT` firewall rule) actively returns TCP RST/ICMP Unreachable immediately; silent `DROP` ACLs return nothing until client SYN retries time out.'
    },
    {
      id: 'q-net-275',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'NetFlow / IPFIX Export',
      command: 'show flow exporter statistics',
      difficulty: 'core',
      q: 'What telemetry does Flexible NetFlow export to a collector compared with packet captures (`tcpdump` / SPAN)?',
      options: ['Full decrypted application payloads for every TLS session', 'Aggregated flow metadata records (5-tuple, byte/packet counters, timestamps, interfaces) rather than full packet payloads', 'Only STP BPDU topology changes', 'Only BGP routing updates'],
      answer: 1,
      because: 'NetFlow/IPFIX exports compact metadata summaries per unidirectional flow—ideal for top-talker, anomaly, and capacity analysis without pcap storage overhead.'
    },
    {
      id: 'q-net-276',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'WAN SLA & Jitter',
      command: 'show ip sla statistics',
      difficulty: 'exam',
      q: 'Packet loss is 0% and average latency is 22 ms, yet VoIP calls sound robotic and choppy. An IP SLA UDP-jitter probe measures 48 ms jitter. What is happening?',
      options: ['DNS queries are taking 48 ms', 'Inter-packet arrival delay varies widely (bufferbloat/queuing bursts), overflowing the phone’s jitter buffer', 'The VoIP phones lack IPv6 addresses', 'ARP entries are timing out mid-call'],
      answer: 1,
      because: 'Jitter is variance in one-way delay. Even with 0% network loss, high jitter causes voice packets to arrive late past the de-jitter playout buffer, causing late drops.'
    },
    {
      id: 'q-net-277',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'SD-WAN Control vs Data Plane',
      command: 'show sdwan control connections',
      difficulty: 'exam',
      q: 'In Cisco Catalyst SD-WAN, if all WAN edges lose DTLS/TLS control connections to SD-WAN Controller (vSmart) and SD-WAN Manager, what happens to existing user data traffic?',
      options: ['All WAN tunnels drop immediately across every branch', 'Existing IPsec data-plane tunnels keep forwarding traffic using the last received OMP routing/policy state (headless survival)', 'WAN routers revert to factory defaults', 'Branches fall back to RIPv1'],
      answer: 1,
      because: 'Because control and data planes are decoupled, branches continue forwarding over established data-plane BFD/IPsec tunnels during temporary controller outages.'
    },
    {
      id: 'q-net-278',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP Soft Reconfiguration / Route Refresh',
      command: 'clear ip bgp * soft in',
      difficulty: 'exam',
      q: 'You modify an inbound BGP route-map on a production ISP peering session. Which command applies the updated policy without tearing down the TCP/179 BGP adjacency?',
      options: ['`clear ip bgp <peer-ip>`', '`clear ip bgp <peer-ip> soft in` (triggers Route Refresh)', '`shutdown` followed by `no shutdown` on the WAN interface', '`reload in 1`'],
      answer: 1,
      because: 'A hard reset tears down TCP/179 and drops traffic. `soft in` uses BGP Route Refresh (RFC 2918) or stored `soft-reconfiguration inbound` updates cleanly without disruption.'
    },
    {
      id: 'q-net-279',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'BGP MED Attribute',
      command: 'show ip bgp',
      difficulty: 'exam',
      q: 'A dual-homed enterprise sends two paths for the same prefix to a single upstream ISP AS via two border routers. Which BGP attribute hints which link the ISP should prefer for inbound traffic?',
      options: ['Weight', 'LOCAL_PREF', 'MED (Multi-Exit Discriminator, lowest wins)', 'Originator ID'],
      answer: 2,
      because: 'MED is a non-transitive metric exchanged between two neighboring ASes to suggest the preferred entry point into an AS; lower MED is preferred.'
    },
    {
      id: 'q-net-280',
      domain: 'Tier 4 · BGP, WAN & Packet Triage',
      topic: 'SPAN vs RSPAN vs ERSPAN',
      command: 'monitor session',
      difficulty: 'core',
      q: 'You need to mirror traffic from a branch access switch port across a Layer 3 routed MPLS/OSPF backbone to a packet-capture server in HQ. Which SPAN technology works across Layer 3?',
      options: ['Local SPAN', 'RSPAN', 'ERSPAN (Encapsulated Remote SPAN over GRE)', 'CDP mirroring'],
      answer: 2,
      because: 'Local SPAN stays on one switch and RSPAN crosses only Layer 2 trunks via an RSPAN VLAN; ERSPAN wraps mirrored frames inside GRE IP packets to cross routed networks.'
    },

    // ---------- Tier 5 · Linux + Network Incident Ops (22) ----------
    {
      id: 'q-net-281',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Socket Diagnostics',
      command: 'ss -tlpn',
      difficulty: 'core',
      q: 'What does `ss -tlpn` display on a Linux server?',
      options: ['All historical TCP connections from the past 24 hours', 'Listening TCP sockets with numeric ports (`-n`) and owning process names/PIDs (`-p`)', 'Only UDP DNS queries leaving `eth0`', 'Kernel routing table entries and metrics'],
      answer: 1,
      because: '`-t` = TCP, `-l` = listening, `-p` = owning process/PID (with sufficient privilege), `-n` = numeric addresses/ports without slow DNS lookups.'
    },
    {
      id: 'q-net-282',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Linux Routing Resolution',
      command: 'ip route get',
      difficulty: 'core',
      q: 'When triaging outbound reachability on a multihomed Linux box, what does `ip route get 10.77.4.15` show?',
      options: ['Every BGP path stored on upstream switches', 'The exact outgoing interface, source IP, and next-hop gateway the kernel selects for `10.77.4.15`', 'An ARP scan of the `10.77.4.0/24` subnet', 'The DNS PTR record for `10.77.4.15`'],
      answer: 1,
      because: '`ip route get <dst>` exercises kernel routing and policy rules (`ip rule`) to reveal the concrete interface, `src` address, and `via` gateway.'
    },
    {
      id: 'q-net-283',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'systemd-resolved & DNS',
      command: 'resolvectl query',
      difficulty: 'exam',
      q: 'A host using `systemd-resolved` shows `127.0.0.53` in `/etc/resolv.conf`. Where should you check the real upstream DNS servers and per-link split-DNS domains?',
      options: ['`resolvectl status`', '`cat /etc/hosts` only', '`ip neigh show`', '`ss -u`'],
      answer: 0,
      because: '`/etc/resolv.conf` points to the local stub listener `127.0.0.53`; `resolvectl status` reveals active per-interface DNS servers, search domains, and DNSSEC state.'
    },
    {
      id: 'q-net-284',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Linux IP Forwarding',
      command: 'sysctl net.ipv4.ip_forward',
      difficulty: 'exam',
      q: 'A Linux host acts as a WireGuard/OpenVPN gateway between LAN `eth0` and tunnel `wg0`. Clients ping `eth0` and `wg0` IPs, yet traffic never crosses between them. What kernel knob is likely `0`?',
      options: ['`net.ipv4.tcp_syncookies`', '`net.ipv4.ip_forward`', '`net.ipv4.icmp_echo_ignore_all`', '`fs.file-max`'],
      answer: 1,
      because: 'By default Linux servers drop transit packets destined for non-local IPs unless `net.ipv4.ip_forward = 1` (and the firewall `forward` chain permits them).'
    },
    {
      id: 'q-net-285',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'TLS Verification & SNI',
      command: 'openssl s_client -connect',
      difficulty: 'exam',
      q: 'A web server hosts multiple HTTPS sites on one IP via SNI. Running `openssl s_client -connect 10.10.2.50:443` returns the wrong default certificate unless which flag is added?',
      options: ['`-servername portal.halcyon.local`', '`-verify_quiet`', '`-tls1_2`', '`-crlf`'],
      answer: 0,
      because: 'Without `-servername <fqdn>`, OpenSSL omits the TLS SNI extension, causing reverse proxies like Nginx/HAProxy to fall back to a default vhost certificate.'
    },
    {
      id: 'q-net-286',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'HTTP & Proxy Debugging',
      command: 'curl -vkI',
      difficulty: 'core',
      q: 'Which `curl` command inspects DNS resolution, TCP connect, TLS handshake/certificate details, and HTTP response headers without downloading the full response body?',
      options: ['`curl -s https://portal.halcyon.local`', '`curl -vI https://portal.halcyon.local`', '`curl -X POST https://portal.halcyon.local`', '`curl -O https://portal.halcyon.local`'],
      answer: 1,
      because: '`-v` prints verbose connection, TLS handshake, and header details; `-I` sends a HEAD request so only headers are fetched.'
    },
    {
      id: 'q-net-287',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Packet Capture Filtering',
      command: 'tcpdump',
      difficulty: 'exam',
      q: 'You are SSHed into a production Linux server (`10.0.4.12`) and want to capture all traffic on `eth0` EXCEPT your own SSH management session so the capture stays readable. Which filter works?',
      options: ['`tcpdump -ni eth0 host 10.0.4.12`', '`tcpdump -ni eth0 not port 22`', '`tcpdump -ni lo port 22`', '`tcpdump -ni eth0 icmp`'],
      answer: 1,
      because: 'Excluding `not port 22` prevents your SSH terminal output from generating an endless feedback loop of captured SSH packets.'
    },
    {
      id: 'q-net-288',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'ICMP & MTR Diagnostics',
      command: 'mtr -r -c 50',
      difficulty: 'exam',
      q: 'An `mtr` report shows 35% packet loss at Hop 4 (`core-rtr-02`), while Hops 5, 6, and the final destination Hop 7 all show 0% loss and steady latency. What does this indicate?',
      options: ['Hop 4 is dropping 35% of all transit customer traffic', 'Hop 4 is rate-limiting control-plane ICMP TTL-exceeded replies; transit forwarding through Hop 4 is healthy', 'Hop 7 is unreachable via BGP', 'The client’s local NIC has a duplex mismatch'],
      answer: 1,
      because: 'Routers prioritize transit forwarding in hardware over generating ICMP TTL-exceeded replies on the CPU. Loss that does NOT persist through downstream hops is control-plane rate limiting, not transit loss.'
    },
    {
      id: 'q-net-289',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Ephemeral Port Exhaustion',
      command: 'ss -tan state time-wait',
      difficulty: 'exam',
      q: 'An API gateway opens thousands of short-lived HTTP connections per second to a single backend `10.10.5.20:8080` and starts failing with `Cannot assign requested address`. `ss` shows ~28,000 `TIME-WAIT` sockets to that backend. Why?',
      options: ['The backend ran out of disk space', 'The gateway exhausted the local `ip_local_port_range` ephemeral ports on that single `(local_ip, dst_ip, dst_port)` tuple', 'DNS queries timed out', 'The switch MAC table overflowed'],
      answer: 1,
      because: 'Every outbound connection uses one ephemeral port from `net.ipv4.ip_local_port_range`. Use HTTP keep-alive/connection pooling (or additional backend/local IPs) to stop port exhaustion.'
    },
    {
      id: 'q-net-290',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'VLAN Subinterface on Linux',
      command: 'ip link add',
      difficulty: 'exam',
      q: 'A Linux host connects to an 802.1Q trunk on `eth0`. Which `ip` command creates a tagged VLAN 120 subinterface `eth0.120`?',
      options: ['`ip link add link eth0 name eth0.120 type vlan id 120`', '`ip addr add 10.120.0.10/24 dev eth0 vlan 120`', '`ip route add vlan 120 dev eth0`', '`ethtool -K eth0 vlan 120`'],
      answer: 0,
      because: '`ip link add link <parent> name <iface> type vlan id <vid>` creates an 802.1Q kernel VLAN interface; then bring it up (`ip link set eth0.120 up`) and assign its IP.'
    },
    {
      id: 'q-net-291',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'NIC Ring Buffer & Drops',
      command: 'ip -s link show',
      difficulty: 'exam',
      q: 'In `ip -s link show eth0`, RX `dropped` counters climb steadily during bursts while `errors` stay 0 and `ethtool -S eth0` reports `rx_missed_errors`. What is occurring?',
      options: ['Bad fiber optic cable CRC errors', 'NIC/kernel ring buffers (`rx` descriptors) are filling faster than the host CPU/NAPI polls them, dropping burst packets', 'Upstream OSPF hello timers mismatched', 'TLS handshake failures on port 443'],
      answer: 1,
      because: '`rx_missed` / `rx_dropped` with zero CRC `errors` points to host buffer/CPU saturation rather than physical cabling faults; tune ring size (`ethtool -G`) or RSS queues.'
    },
    {
      id: 'q-net-292',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Fail2Ban & SSH Incident Containment',
      command: 'fail2ban-client status sshd',
      difficulty: 'core',
      q: 'During an active SSH brute-force alert, you want to see which external IP addresses are currently banned by Fail2Ban without editing firewall chains manually. Which command reports this?',
      options: ['`fail2ban-client status sshd`', '`systemctl list-unit-files ssh`', '`cat /etc/ssh/sshd_config`', '`lastb -n 5`'],
      answer: 0,
      because: '`fail2ban-client status <jail>` displays currently failed counts, total banned, and the exact list of banned IP addresses.'
    },
    {
      id: 'q-net-293',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Socket State: CLOSE-WAIT',
      command: 'ss -tanp',
      difficulty: 'exam',
      q: 'Hundreds of sockets on an application server stay stuck in `CLOSE-WAIT` state indefinitely, eventually hitting the file-descriptor limit. Which component is at fault?',
      options: ['The remote client crashed before sending FIN', 'The local Linux application received FIN from the peer, acknowledged it, and leaked the socket by failing to call `close()`', 'An upstream router ACL blocked TCP RST packets', 'Kernel `net.ipv4.tcp_fin_timeout` is too short'],
      answer: 1,
      because: '`CLOSE-WAIT` means the remote peer already closed its side (`FIN` received) and the kernel is waiting for the *local* process to close the file descriptor (an application bug/leak).'
    },
    {
      id: 'q-net-294',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'SSH Tunneling / Port Forwarding',
      command: 'ssh -L',
      difficulty: 'core',
      q: 'An internal admin dashboard listens only on `127.0.0.1:9000` on `db01` (reachable via SSH). Which command from your workstation forwards local `localhost:19000` securely to `db01`’s `127.0.0.1:9000`?',
      options: ['`ssh -R 19000:127.0.0.1:9000 ops@db01`', '`ssh -L 19000:127.0.0.1:9000 ops@db01`', '`ssh -D 19000 ops@db01`', '`scp -P 9000 ops@db01`'],
      answer: 1,
      because: '`-L localPort:targetHost:targetPort` establishes local port forwarding so traffic to your `localhost:19000` exits `db01` toward `127.0.0.1:9000` inside the encrypted SSH channel.'
    },
    {
      id: 'q-net-295',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'DNS Search Domains & Trailing Dot',
      command: 'getent hosts',
      difficulty: 'exam',
      q: 'A container queries `api.internal` inside Kubernetes/Linux with `ndots:5` in `/etc/resolv.conf`. Why do logs show unexpected queries for `api.internal.corp.local` before `api.internal`?',
      options: ['The hostname has fewer than 5 dots, so the stub resolver appends every `search` domain before trying the bare name', 'Linux reverses DNS labels automatically on TCP queries', '`ndots:5` disables `/etc/hosts` completely', 'UDP port 53 truncates names with fewer than 5 dots'],
      answer: 0,
      because: 'With `ndots:5`, names containing fewer than 5 dots are treated as relative first, iterating through all `search` suffixes before attempting an absolute lookup (use a trailing dot `api.internal.` to skip).'
    },
    {
      id: 'q-net-296',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Change Management Rollback',
      command: 'nft -c -f',
      difficulty: 'core',
      q: 'Before reloading `/etc/nftables.conf` on a remote cloud firewall over SSH, how do you verify syntax without applying a broken ruleset that could drop your SSH session?',
      options: ['Run `nft flush ruleset` first, then edit the file', 'Run `nft -c -f /etc/nftables.conf` (dry-run check) and verify explicit `tcp dport 22 accept` before applying', 'Disable `sshd` during the firewall reload', 'Reboot the server with `at now + 1 minute`'],
      answer: 1,
      because: '`nft -c -f` validates syntax and semantics cleanly without mutating the active kernel ruleset; always pair dry-run validation with an explicit management allow rule and rollback plan.'
    },
    {
      id: 'q-net-297',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'TCP Window Scaling & Throughput',
      command: 'ss -ti',
      difficulty: 'exam',
      q: 'A 10 Gbps WAN link with 80 ms RTT transfers data at only ~6.5 Mbps per TCP stream despite zero packet loss. `ss -ti` shows `wscale:0,0` and `rcv_space:65535`. What is limiting throughput?',
      options: ['Optical fiber attenuation', 'TCP Window Scaling is disabled or capped at 64 KiB, limiting Bandwidth-Delay Product (`65,535 B / 0.08 s ≈ 6.55 Mbps`)', 'DNS TTL is set below 60 seconds', 'ARP cache timeout is 300 seconds'],
      answer: 1,
      because: 'Maximum single-stream TCP throughput equals `Window Size / RTT`. Without RFC 7323 Window Scaling (or with small socket buffers), a 64 KiB window stalls high-BDP WAN links.'
    },
    {
      id: 'q-net-298',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Service Dependency & Ordering',
      command: 'systemctl status',
      difficulty: 'exam',
      q: 'After a reboot, `nginx` fails with `bind() to 10.0.4.12:443 failed (99: Cannot assign requested address)` even though `10.0.4.12` works when restarted manually 10 seconds later. Why?',
      options: ['Nginx started before `network-online.target` finished assigning `10.0.4.12` via DHCP/netplan (or lacks `ip_nonlocal_bind`)', 'Nginx cannot bind to port 443 on Linux', 'TLS certificates cannot be read during boot', 'The firewall deletes static IPs at shutdown'],
      answer: 0,
      because: '`network.target` only signals network stack initialization, not configured IPs; services binding specific non-wildcard IPs need `After=network-online.target` / `Wants=network-online.target`.'
    },
    {
      id: 'q-net-299',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Certificate Expiry Triage',
      command: 'openssl x509 -noout -dates',
      difficulty: 'core',
      q: 'Internal microservices suddenly reject TLS calls at 00:05 UTC with `certificate has expired` or `certificate is not yet valid`. Which two checks confirm the root cause fastest?',
      options: ['Check `timedatectl` (NTP clock accuracy) and `openssl s_client` / `x509 -dates` on the served certificate', 'Restart the core Ethernet switch', 'Flush the Linux ARP neighbor cache', 'Run `ip route flush cache`'],
      answer: 0,
      because: 'TLS validity depends on both the certificate’s `notBefore`/`notAfter` window and an accurate system clock synced via NTP.'
    },
    {
      id: 'q-net-300',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Linux Bridge vs Bond',
      command: 'cat /proc/net/bonding/bond0',
      difficulty: 'exam',
      q: 'On a Linux hypervisor using 802.3ad LACP (`mode=4`), `cat /proc/net/bonding/bond0` shows one slave interface in `Aggregator ID: 1` and the second in `Aggregator ID: 2`. What does this indicate?',
      options: ['Both links are actively aggregated in one Port-Channel', 'The two switch ports do not share the same LACP aggregator/Port-Channel on the switch peer', 'The Linux kernel lacks `bonding` module support', 'Half-duplex negotiation succeeded on `bond0`'],
      answer: 1,
      because: 'Matching Aggregator IDs mean both links belong to the same LACP bundle; mismatched IDs mean the upstream switch ports are misconfigured or split across unclustered switches.'
    },
    {
      id: 'q-net-301',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'tcpdump Save & Read Workflow',
      command: 'tcpdump -w',
      difficulty: 'core',
      q: 'Why should incident responders capture raw packets with `tcpdump -ni eth0 -s 0 -w incident.pcap` rather than piping live ASCII output during a burst outage?',
      options: ['`-w` stores full binary frames reliably for offline Wireshark/tshark inspection without packet loss from terminal rendering or truncation', '`-w` automatically decrypts TLS 1.3 traffic', '`-w` skips kernel ring buffers completely', '`-w` repairs TCP checksums automatically'],
      answer: 0,
      because: 'Writing full-snaplen (`-s 0`) pcaps directly to disk minimizes CPU/stdout bottleneck drops and preserves exact timestamps and headers for deep protocol analysis.'
    },
    {
      id: 'q-net-302',
      domain: 'Tier 5 · Linux + Network Incident Ops',
      topic: 'Incident Evidence Preservation',
      command: 'journalctl -u',
      difficulty: 'core',
      q: 'You discover an unauthorized SSH daemon listener on port 2222 during a security incident. What is the correct operational sequence?',
      options: ['Reboot immediately to wipe RAM and memory sockets', 'Capture volatile network/process evidence (`ss -tlpn`, `ps`, `journalctl`, `/var/log/auth.log`) before isolating/stopping the process per IR policy', 'Run `rm -rf /var/log/*` to clean up space before restarting SSH', 'Disable the firewall temporarily to test external connectivity'],
      answer: 1,
      because: 'Volatile socket, process, and auth logs vanish on reboot; preserve forensic evidence first, then contain network access and remediate.'
    }
  ];

  global.TRACK_QUIZ_BANKS = global.TRACK_QUIZ_BANKS || {};
  if (Array.isArray(global.TRACK_QUIZ_BANKS.network)) {
    global.TRACK_QUIZ_BANKS.network.push(...NETWORK_EXT);
  } else {
    global.TRACK_QUIZ_BANKS.network = NETWORK_EXT.slice();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NETWORK_EXT;
  }
})(typeof window !== 'undefined' ? window : globalThis);
