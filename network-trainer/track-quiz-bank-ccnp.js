(function (global) {
  'use strict';

  // Exam-style question banks for CCNP Enterprise (ENCOR 350-401 v1.2 + ENARSI 300-410 v1.1)
  // and CCNP Security (SCOR 350-701 v2.0/v1.1 + SNCF 300-710).
  // Minimum 70 realistic CLI, show-output, and troubleshooting questions per track.
  const BANK_CCNP = {
  "ccnp-ent": [
    {
      "id": "q-ent-01",
      "domain": "1.0 Architecture",
      "topic": "Campus Design",
      "command": "show etherchannel summary",
      "difficulty": "core",
      "q": "In a three-tier Cisco Enterprise campus design, why do modern deployments use Layer 3 routed links between Distribution and Core switches instead of Layer 2 trunks?",
      "options": [
        "Layer 3 links eliminate spanning-tree loops, prevent broadcast domain extension, and support Equal-Cost Multi-Path (ECMP) load balancing",
        "Layer 3 links run spanning-tree faster across VLAN 1",
        "Distribution switches cannot tag 802.1Q frames toward Core switches",
        "Core switches only support static routes without dynamic protocols"
      ],
      "answer": 0,
      "because": "Routing at the Distribution-to-Core boundary isolates L2 failure domains, removes STP blocked uplinks, and uses all ECMP paths simultaneously."
    },
    {
      "id": "q-ent-02",
      "domain": "1.0 Architecture",
      "topic": "SD-Access",
      "command": "show lisp session",
      "difficulty": "exam",
      "q": "In Cisco SD-Access fabric architecture, what distinct roles do LISP and VXLAN serve?",
      "options": [
        "VXLAN elects the STP root bridge while LISP computes BGP AS-path prepending",
        "LISP encrypts frames with IPsec while VXLAN assigns DHCPv6 leases",
        "Both protocols only operate over serial T1/E1 WAN circuits",
        "LISP provides the control-plane EID-to-RLOC endpoint mapping database, while VXLAN provides the data-plane encapsulation carrying SGT and VNID"
      ],
      "answer": 3,
      "because": "SD-Access separates identity/location control (LISP) from overlay encapsulation (VXLAN-GPO carrying Security Group Tags and Virtual Network IDs)."
    },
    {
      "id": "q-ent-03",
      "domain": "1.0 Architecture",
      "topic": "SD-WAN",
      "command": "show sdwan control connections",
      "difficulty": "exam",
      "q": "Which Cisco Catalyst SD-WAN controller distributes OMP routing, security keys, and centralized policies to WAN Edge routers without passing user data-plane packets?",
      "options": [
        "SD-WAN Validator (formerly vBond)",
        "Catalyst Center Assurance collector",
        "SD-WAN Controller (formerly vSmart)",
        "SD-WAN Manager (formerly vManage)"
      ],
      "answer": 2,
      "because": "The SD-WAN Controller acts as the centralized SD-WAN control plane propagating OMP routes, TLOCs, and IPsec key material over DTLS/TLS."
    },
    {
      "id": "q-ent-04",
      "domain": "1.0 Architecture",
      "topic": "High Availability",
      "command": "show redundancy",
      "difficulty": "core",
      "q": "What is the operational advantage of Stateful Switchover (SSO) paired with Non-Stop Forwarding (NSF) on a dual-supervisor Catalyst core switch?",
      "options": [
        "It doubles the raw backplane throughput when both supervisors forward frames simultaneously",
        "It keeps Layer 2/Layer 3 forwarding state synchronized so the standby supervisor assumes control seamlessly while neighbors maintain adjacencies",
        "It eliminates the need for redundant power supplies",
        "It converts HSRP gateways into active/active ANYCAST gateways automatically"
      ],
      "answer": 1,
      "because": "SSO syncs supervisor control state while NSF uses graceful-restart extensions so routing peers do not tear down adjacencies during failover."
    },
    {
      "id": "q-ent-05",
      "domain": "1.0 Architecture",
      "topic": "QoS Architecture",
      "command": "show policy-map interface",
      "difficulty": "exam",
      "q": "Inspect the MQC WAN egress policy output below. Why are interactive SSH/control packets experiencing high latency spikes despite having dedicated bandwidth?",
      "code": "policy-map WAN-OUT\n class EF-VOICE\n  priority percent 20\n class AF31-SIGNAL\n  bandwidth remaining percent 30\n class class-default\n  fair-queue\n  random-detect",
      "options": [
        "priority percent 20 creates a strict low-latency queue for EF-VOICE, while AF31-SIGNAL uses CBWFQ (bandwidth) without low-latency priority scheduling",
        "random-detect drops EF-VOICE frames before class-default",
        "fair-queue disables QoS on all physical interfaces",
        "CBWFQ requires disabling CEF on ingress"
      ],
      "answer": 0,
      "because": "In LLQ, only the `priority` class receives strict-priority scheduling; `bandwidth` guarantees minimum rate under congestion but not zero queuing delay."
    },
    {
      "id": "q-ent-06",
      "domain": "5.0 Security",
      "topic": "REST API Security",
      "command": "curl -H \"Authorization: Bearer ...\"",
      "difficulty": "exam",
      "q": "An automation script calls a controller REST API. Which practice best protects the API credentials and data in transit?",
      "options": [
        "Use plain HTTP inside the data centre because it is trusted",
        "Use HTTPS with certificate validation and short-lived token-based authentication sent in a header",
        "Put the username and password in the URL query string",
        "Disable certificate validation to avoid errors"
      ],
      "answer": 1,
      "because": "TLS protects credentials and payloads, and certificate validation prevents man-in-the-middle attacks. Short-lived tokens in headers limit exposure, whereas credentials in URLs leak into logs and browser history."
    },
    {
      "id": "q-ent-07",
      "domain": "1.0 Architecture",
      "topic": "Multicast",
      "command": "show ip mroute",
      "difficulty": "exam",
      "q": "In PIM Sparse Mode (PIM-SM), which router initiates the Shortest-Path Tree (SPT, or source tree) switchover (`SPT threshold = 0`) once multicast traffic flows from the Rendezvous Point?",
      "options": [
        "The Designated Router (DR) attached to the multicast source",
        "The Rendezvous Point (RP) itself",
        "The Last-Hop Router (LHR) directly connected to the receiver",
        "The IGMPv2 non-querier access switch"
      ],
      "answer": 2,
      "because": "Once traffic arrives down the (*,G) shared tree, the LHR learns the source IP and sends an (S,G) PIM Join toward the source to build the optimal SPT."
    },
    {
      "id": "q-ent-08",
      "domain": "2.0 Virtualization",
      "topic": "VRF-Lite",
      "command": "show ip route vrf",
      "difficulty": "core",
      "q": "An engineer assigns `vrf forwarding CORP` to `GigabitEthernet0/1` on a router without re-entering its IP address. What happens immediately in IOS?",
      "options": [
        "IOS preserves the existing IPv4 address and migrates connected routes automatically",
        "IOS removes all IPv4/IPv6 addresses from that interface until they are reconfigured inside the VRF",
        "IOS converts the physical interface into a GRE tunnel",
        "The global OSPF process automatically joins VRF CORP"
      ],
      "answer": 1,
      "because": "Applying `vrf forwarding` clears existing IP addresses on the interface as a safety measure so prefixes are not leaked into the wrong routing instance."
    },
    {
      "id": "q-ent-09",
      "domain": "2.0 Virtualization",
      "topic": "MPLS L3VPN",
      "command": "show mpls forwarding-table",
      "difficulty": "exam",
      "q": "Inspect the LFIB output on provider P router `P1` for destination `10.99.99.1/32` (PE2 loopback). Which operation does `Pop Label` perform?",
      "code": "P1# show mpls forwarding-table\nLocal  Outgoing   Prefix            Bytes Label  Outgoing   Next Hop\nTag    Tag or VC  or Tunnel Id      Switched     interface\n104    Pop Label  10.99.99.1/32     482910       Gi0/1      10.0.23.2",
      "options": [
        "It strips the outer transport label at the penultimate hop (PHP) so egress PE2 receives only the inner VPN label to inspect once",
        "It drops all MPLS frames and converts them back to OSPF Hellos",
        "It pushes a third VLAN tag onto the Ethernet header",
        "It resets the LDP TCP/646 session after every packet"
      ],
      "answer": 0,
      "because": "Penultimate Hop Popping (PHP) removes the outer LDP transport label one hop before egress PE2, avoiding a double label lookup at PE2."
    },
    {
      "id": "q-ent-10",
      "domain": "2.0 Virtualization",
      "topic": "MPLS L3VPN",
      "command": "show ip bgp vpnv4 all",
      "difficulty": "exam",
      "q": "In an MPLS L3VPN, Customer A and Customer B both use `10.10.0.0/24`. Which BGP attribute allows PE routers to distinguish the prefixes in MP-BGP, and which attribute controls VRF import/export?",
      "options": [
        "Route Target (RT) makes prefixes unique, and BGP MED imports them into VRFs",
        "OSPF Area ID distinguishes prefixes, and BGP Local Preference controls import",
        "LDP Router ID distinguishes overlapping customer prefixes",
        "Route Distinguisher (RD) creates unique 96-bit VPNv4 prefixes, while Route Targets (RT) control which VRFs import and export routes"
      ],
      "answer": 3,
      "because": "RD + IPv4 prefix forms a unique VPNv4 NLRI; Extended Community Route Targets (`route-target export/import`) govern VRF route sharing policy."
    },
    {
      "id": "q-ent-11",
      "domain": "2.0 Virtualization",
      "topic": "MPLS L3VPN",
      "command": "neighbor as-override",
      "difficulty": "exam",
      "q": "Two customer CE sites both run BGP AS 65100 across a carrier MPLS L3VPN backbone (AS 65000). Why does CE2 drop routes originated by CE1 by default, and which PE-to-CE command fixes it?",
      "options": [
        "CE1 lacks an OSPF virtual-link across the MPLS core",
        "LDP blocks identical private ASNs unless `no ip split-horizon` is configured",
        "CE2 drops routes seeing AS 65100 in AS_PATH due to BGP loop prevention; configuring `neighbor <ce-ip> as-override` on the PE replaces 65100 with 65000",
        "Configuring `next-hop-self` on CE1 removes the customer ASN from the header"
      ],
      "answer": 2,
      "because": "eBGP rejects prefixes containing the local ASN in AS_PATH. PE routers configured with `as-override` rewrite the customer ASN to the provider ASN."
    },
    {
      "id": "q-ent-12",
      "domain": "2.0 Virtualization",
      "topic": "DMVPN",
      "command": "show dmvpn",
      "difficulty": "exam",
      "q": "Inspect `show dmvpn` on Spoke-1 below. What do the `S` and `D` attribute flags tell you about how Spoke-1 reaches the hub and Spoke-2?",
      "code": "Spoke1# show dmvpn\nPeer NBMA Addr    Peer Tunnel Addr  State  UpDn Time  Attrb\n198.51.100.1      172.16.0.1        UP     02:14:09   S\n192.0.2.20        172.16.0.20       UP     00:04:12   D",
      "options": [
        "S = Dynamic Spoke, D = Default route; Hub lacks an IPsec certificate",
        "S = Static NHRP mapping to the Hub, D = Dynamic NHRP tunnel directly to Spoke-2 (meaning Phase 2/3 dynamic spoke-to-spoke IS working)",
        "S = Suspended NHRP state, D = Down tunnel",
        "S = Split horizon enabled, D = Duplicate NBMA IP"
      ],
      "answer": 1,
      "because": "Flag `S` marks the static NHRP mapping to the NHS Hub, while `D` confirms a dynamically negotiated direct NHRP tunnel to the peer spoke."
    },
    {
      "id": "q-ent-13",
      "domain": "2.0 Virtualization",
      "topic": "DMVPN",
      "command": "ip nhrp redirect",
      "difficulty": "exam",
      "q": "When deploying DMVPN Phase 3 with summarized routes advertised from Hub to Spokes, which two interface commands enable direct spoke-to-spoke shortcut switching?",
      "options": [
        "`ip nhrp redirect` on the Hub tunnel and `ip nhrp shortcut` on each Spoke tunnel",
        "`ip split-horizon` on the Hub and `passive-interface Tunnel0` on Spokes",
        "`tunnel mode gre ip` on the Hub and `tunnel destination` on each Spoke",
        "`ip ospf priority 0` on the Hub and `bfd all-interfaces` on Spokes"
      ],
      "answer": 0,
      "because": "DMVPN Phase 3 Hubs send NHRP Traffic Indication (`ip nhrp redirect`) and Spokes install CEF override entries (`ip nhrp shortcut`) bypassing Hub."
    },
    {
      "id": "q-ent-14",
      "domain": "2.0 Virtualization",
      "topic": "GRE / IPsec",
      "command": "show interface Tunnel0",
      "difficulty": "core",
      "q": "A GRE tunnel interface (`Tunnel0`) flips repeatedly between UP and DOWN (`%TUN-5-RECURDOWN: Tunnel0 temporarily disabled due to recursive routing`). What caused it?",
      "options": [
        "MTU on Tunnel0 is configured as 1400 bytes",
        "The remote router runs OSPFv3 instead of OSPFv2",
        "tunnel key does not match the BGP AS number",
        "The tunnel destination IP is being learned THROUGH the Tunnel0 interface itself"
      ],
      "answer": 3,
      "because": "Recursive routing happens when the routing protocol inside the tunnel advertises a better path to the underlay `tunnel destination` via `Tunnel0`."
    },
    {
      "id": "q-ent-15",
      "domain": "2.0 Virtualization",
      "topic": "GRE / IPsec",
      "command": "ip tcp adjust-mss",
      "difficulty": "core",
      "q": "Why do engineers commonly apply `ip mtu 1400` and `ip tcp adjust-mss 1360` on a GRE-over-IPsec `Tunnel0` interface?",
      "options": [
        "To increase Ethernet frame size to 9000 jumbo frames across the public Internet",
        "To allow NHRP registration without a valid tunnel source IP",
        "To accommodate extra GRE + IPsec header overhead without causing underlay IP fragmentation or PMTUD blackholes",
        "To force UDP DNS queries to switch to TCP port 53"
      ],
      "answer": 2,
      "because": "Setting MTU 1400 and TCP MSS 1360 leaves headroom for outer IP + IPsec + GRE headers inside a standard 1500-byte WAN link."
    },
    {
      "id": "q-ent-16",
      "domain": "2.0 Virtualization",
      "topic": "VXLAN / Overlay",
      "command": "show nve peers",
      "difficulty": "exam",
      "q": "In a VXLAN EVPN fabric, what problem does an Anycast Gateway (same virtual IP and MAC configured across all leaf switches for a subnet) solve?",
      "options": [
        "It eliminates the need for an underlay IP routing protocol between spine and leaf",
        "It allows virtual machines to live-migrate across leaf switches without changing default gateway IP or re-ARPing",
        "It forces all east-west Layer 2 traffic through a centralized HSRP standby switch",
        "It disables MAC address learning on access ports"
      ],
      "answer": 1,
      "because": "Distributed Anycast Gateways provide identical default-gateway IP/MAC at every leaf, enabling seamless VM mobility and optimal east-west routing."
    },
    {
      "id": "q-ent-17",
      "domain": "2.0 Virtualization",
      "topic": "VRF-Lite Routing",
      "command": "router ospf 10 vrf",
      "difficulty": "core",
      "q": "When running OSPF inside a non-default VRF on an edge router acting as CE to a service provider, which IOS configuration rule applies?",
      "options": [
        "Use `router ospf <pid> vrf <NAME>` to bind a dedicated OSPF process to that VRF routing table",
        "Only one global `router ospf 1` process can ever run across all VRFs simultaneously",
        "VRF interfaces automatically join Area 0 without `network` or `ip ospf area` commands",
        "OSPF inside a VRF sets `capability vrf-lite` automatically ONLY on switches, never routers"
      ],
      "answer": 0,
      "because": "Each VRF requires its own OSPF process bound with `router ospf <id> vrf <name>` (with `capability vrf-lite` when not connected to an MPLS PE superbackbone)."
    },
    {
      "id": "q-ent-18",
      "domain": "3.0 Infrastructure",
      "topic": "BFD (ENARSI 1.8)",
      "command": "show bfd neighbors details",
      "difficulty": "exam",
      "q": "Two routers negotiate single-hop BFD timers: R1 configures `bfd interval 100 min_rx 150 multiplier 3` and R2 configures `bfd interval 80 min_rx 120 multiplier 4`. What is R1’s negotiated TX interval and local detection time?",
      "options": [
        "R1 TX interval = 80 ms, Detection time = 240 ms",
        "R1 TX interval = 150 ms, Detection time = 300 ms",
        "BFD refuses to come up whenever TX and min_rx timers differ between peers",
        "R1 TX interval = 120 ms (max(100, 120)), RX interval = 150 ms (max(80, 150)), Detection time = 150 × 4 = 600 ms"
      ],
      "answer": 3,
      "because": "RFC 5880 sets TX = max(local.interval, peer.min_rx) = max(100,120) = 120 ms; RX = max(peer.interval, local.min_rx) = max(80,150) = 150 ms; detection = RX × peer.multiplier = 600 ms."
    },
    {
      "id": "q-ent-19",
      "domain": "3.0 Infrastructure",
      "topic": "BFD + Routing",
      "command": "bfd all-interfaces",
      "difficulty": "exam",
      "q": "Why can an OSPF or BGP session fail to tear down immediately on a physical link failure across an intermediate L2 media converter, and how does BFD solve it?",
      "options": [
        "BFD replaces TCP port 179 for BGP route advertisements",
        "BFD lowers OSPF Hello timers below 1 second globally without peer negotiation",
        "Without BFD, the router waits 40s (OSPF Dead) or 180s (BGP Hold) because the physical port stays line-protocol up; BFD detects sub-second control-packet loss and triggers immediate withdrawal",
        "BFD keeps stale routes installed permanently during interface flaps"
      ],
      "answer": 2,
      "because": "Single-hop BFD decouples sub-second forwarding-plane liveness detection from heavy routing-protocol timers and notifies OSPF/BGP/EIGRP clients instantly."
    },
    {
      "id": "q-ent-20",
      "domain": "3.0 Infrastructure",
      "topic": "RIPv2 & Loop Prevention",
      "command": "show ip rip database",
      "difficulty": "exam",
      "q": "In RIPv2, a connected subnet goes down on R3 (`interface eth2` -> `shutdown`). What triggered advertisement does R3 emit toward R2, and why?",
      "options": [
        "R3 sends metric 0 so R2 treats the prefix as directly connected",
        "R3 sends a triggered poison update carrying metric 16 (infinity) so R2 and upstream routers withdraw the unreachable route immediately instead of waiting for holddown/flush timers",
        "R3 switches the prefix to Administrative Distance 90 temporarily",
        "R3 increases the hop count to 15 so traffic loops once before dropping"
      ],
      "answer": 1,
      "because": "Metric 16 represents infinity in RIPv2; triggered poisoning accelerates convergence by marking invalidated routes unreachable immediately."
    },
    {
      "id": "q-ent-21",
      "domain": "3.0 Infrastructure",
      "topic": "RIPv2 Split Horizon",
      "command": "ip rip poison-reverse",
      "difficulty": "core",
      "q": "How does Poison Reverse differ from standard Split Horizon on a RIPv2 interface?",
      "options": [
        "Split Horizon omits routes learned on that interface, whereas Poison Reverse explicitly advertises them back on the same interface with metric 16 (unreachable)",
        "Poison Reverse disables all outbound RIP advertisements across every router interface",
        "Split Horizon uses metric 16 while Poison Reverse resets metric to 1",
        "Poison Reverse is only valid in RIPv1 classful networks"
      ],
      "answer": 0,
      "because": "Poison Reverse overrides simple omission by actively sending metric 16 back out the ingress interface to reinforce loop prevention."
    },
    {
      "id": "q-ent-22",
      "domain": "3.0 Infrastructure",
      "topic": "Route Redistribution & Tags",
      "command": "route-map",
      "difficulty": "exam",
      "q": "Dual boundary routers R2 and R3 perform mutual redistribution between EIGRP (AS 100) and OSPF (Area 0). Why can OSPF routes redistributed into EIGRP loop back into OSPF as suboptimal external routes, and how do route tags prevent it?",
      "options": [
        "Because OSPF Area 0 has AD 90 by default",
        "Setting `redistribute static subnets` automatically deletes all EIGRP external routes",
        "Enabling `no auto-summary` disables dual-boundary redistribution loops automatically",
        "Because EIGRP External AD is 170 and OSPF External AD is 110; tagging routes entering one domain and denying that tag at the return boundary breaks the feedback loop"
      ],
      "answer": 3,
      "because": "AD mismatches across mutual redistribution points (e.g., AD 110 OSPF vs AD 170 EIGRP EX or vice versa) let routes re-enter their origin domain; route-map `set tag` + `deny`/`match tag` stops feedback."
    },
    {
      "id": "q-ent-23",
      "domain": "3.0 Infrastructure",
      "topic": "Administrative Distance",
      "command": "distance eigrp",
      "difficulty": "exam",
      "q": "Router R1 learns `10.95.0.0/24` simultaneously from OSPF (cost 2) and internal EIGRP AS 100 (FD 28160). Which route is installed in the RIB, and which command makes OSPF preferred without deleting EIGRP?",
      "options": [
        "OSPF wins because cost 2 < 28160; `ip ospf priority 255` raises EIGRP priority",
        "Both routes install as ECMP because IOS compares metrics across protocols",
        "Internal EIGRP (AD 90) wins over OSPF (AD 110); `distance eigrp 120 170` under `router eigrp 100` lets OSPF win while keeping EIGRP as backup",
        "Configuring `passive-interface` on OSPF lowers OSPF AD to 80"
      ],
      "answer": 2,
      "because": "Router RIB selection checks Administrative Distance first (EIGRP 90 < OSPF 110); raising internal EIGRP AD to 120 lets OSPF (110) take primary forwarding."
    },
    {
      "id": "q-ent-24",
      "domain": "3.0 Infrastructure",
      "topic": "EIGRP Redistribution",
      "command": "redistribute ospf metric",
      "difficulty": "exam",
      "q": "Why do OSPF routes fail to appear on EIGRP peers after entering `redistribute ospf 1` under `router eigrp 100` without a `metric` clause or `default-metric`?",
      "options": [
        "IOS requires OSPF Area 0 to be renamed to Area 100 first",
        "EIGRP uses a composite vector metric and assigns an infinite seed metric (no routes advertised) unless explicit seed values (BW, DLY, Rel, Load, MTU) are supplied",
        "EIGRP automatically drops all Type-1 LSAs during redistribution",
        "EIGRP seed metric defaults to hop count 16"
      ],
      "answer": 1,
      "because": "Unlike OSPF (which defaults redistributed routes to cost 20), EIGRP requires an explicit seed `metric <bw> <dly> <rel> <load> <mtu>` or `default-metric`."
    },
    {
      "id": "q-ent-25",
      "domain": "3.0 Infrastructure",
      "topic": "Named EIGRP",
      "command": "router eigrp NAME",
      "difficulty": "core",
      "q": "In Named EIGRP configuration mode (`router eigrp ENT`), under which hierarchy level is `eigrp stub connected summary` configured?",
      "options": [
        "Inside `address-family ipv4 unicast autonomous-system <asn>`",
        "Inside `af-interface <intf>`",
        "Inside `topology base`",
        "Directly in global configuration mode"
      ],
      "answer": 0,
      "because": "Named EIGRP splits configuration into `address-family` (global/router behaviors like `eigrp stub`), `af-interface` (timers/passive/summary), and `topology base` (redistribution/variance/offset-list)."
    },
    {
      "id": "q-ent-26",
      "domain": "3.0 Infrastructure",
      "topic": "EIGRP Feasible Successor",
      "command": "show ip eigrp topology",
      "difficulty": "exam",
      "q": "Inspect the EIGRP topology output below. Why does `10.12.2.2` NOT appear as a Feasible Successor when `variance 2` is configured?",
      "code": "P 10.50.0.0/24, 1 successors, FD is 307200\n   via 10.12.1.2 (307200/256000), Gi0/0\n   via 10.12.2.2 (384000/307200), Gi0/1",
      "options": [
        "Its Reported Distance (307200) exceeds variance 2 × 307200",
        "Gi0/1 is configured with `ip bandwidth-percent eigrp 50`",
        "EIGRP only installs feasible successors on /30 point-to-point links",
        "Its Reported Distance (307200) is NOT strictly less than the Successor Feasible Distance (307200), failing the Feasibility Condition"
      ],
      "answer": 3,
      "because": "The Feasibility Condition requires RD < FD strictly (`307200 < 307200` is false); equal RD/FD ties do not qualify as loop-free Feasible Successors."
    },
    {
      "id": "q-ent-27",
      "domain": "3.0 Infrastructure",
      "topic": "OSPF Stub & NSSA",
      "command": "area nssa",
      "difficulty": "exam",
      "q": "An OSPF non-backbone area needs to block Type-4 and Type-5 external LSAs coming from the rest of the domain while still allowing an internal ASBR inside that area to redistribute static partner routes. Which area type meets this?",
      "options": [
        "Stub area (`area 10 stub`)",
        "Totally Stubby area (`area 10 stub no-summary`)",
        "Not-So-Stubby Area (`area 10 nssa`)",
        "Backbone transit area (`area 0`)"
      ],
      "answer": 2,
      "because": "NSSA blocks incoming Type-5 LSAs from the backbone while letting local ASBRs originate Type-7 LSAs, which the ABR translates to Type-5."
    },
    {
      "id": "q-ent-28",
      "domain": "3.0 Infrastructure",
      "topic": "OSPF Summarization",
      "command": "area range",
      "difficulty": "core",
      "q": "An engineer configures `area 10 range 10.20.0.0 255.255.252.0` on an OSPF router, yet OSPF external routes (`O E2 10.20.1.0/24`) inside Area 10 are NOT summarized. Why?",
      "options": [
        "The mask `255.255.252.0` must be written as a wildcard `0.0.3.255` in `area range`",
        "`area range` on an ABR summarizes only intra-area (Type 1/2 -> Type 3) prefixes; summarizing external routes requires `summary-address` on the ASBR",
        "OSPF summarization only works inside Area 0",
        "SPF timers must be set to zero before `area range` takes effect"
      ],
      "answer": 1,
      "because": "ABR `area <id> range <net> <mask>` aggregates Type-3 Inter-Area summaries; ASBR `summary-address <net> <mask>` aggregates Type-5/7 external routes."
    },
    {
      "id": "q-ent-29",
      "domain": "3.0 Infrastructure",
      "topic": "OSPF DR/BDR Election",
      "command": "show ip ospf interface",
      "difficulty": "core",
      "q": "On a shared broadcast VLAN segment, Router A (`RID 1.1.1.1`, `priority 255`) boots 5 minutes AFTER Router C (`RID 3.3.3.3`, `priority 1`) has already become DR. What happens immediately?",
      "options": [
        "Nothing changes until DR/BDR fail or OSPF processes reset, because OSPF DR/BDR election is non-preemptive",
        "Router A immediately preempts Router C as DR without dropping any neighbor states",
        "Both routers transition to `2-WAY/DROTHER` indefinitely",
        "Router C converts the segment to point-to-point network type"
      ],
      "answer": 0,
      "because": "OSPF DR/BDR roles do NOT preempt once elected on a live segment; `clear ip ospf process` or failover is required for the higher-priority router to claim DR."
    },
    {
      "id": "q-ent-30",
      "domain": "3.0 Infrastructure",
      "topic": "OSPFv3 Address Families",
      "command": "router ospfv3 1",
      "difficulty": "exam",
      "q": "Inspect the OSPFv3 router configuration below. What IPv4 requirement must still exist on the router before `address-family ipv4 unicast` under OSPFv3 activates cleanly?",
      "code": "router ospfv3 1\n address-family ipv4 unicast\n  router-id 10.1.1.1",
      "options": [
        "An IPv4 BGP peer must exist on Loopback0",
        "IPv4 CEF must be disabled globally",
        "The interface must run RIPv2 simultaneously",
        "At least one IPv6 link-local address must be active (`ipv6 enable`) on participating interfaces because OSPFv3 always uses IPv6 link-local transport"
      ],
      "answer": 3,
      "because": "OSPFv3 AF runs all protocol packets over IPv6 link-local addresses (`FE80::/10`), even when carrying IPv4 unicast prefixes."
    },
    {
      "id": "q-ent-31",
      "domain": "3.0 Infrastructure",
      "topic": "BGP Path Selection",
      "command": "show ip bgp",
      "difficulty": "exam",
      "q": "Compare the two valid eBGP paths for `198.51.100.0/24` below. Which path wins the Cisco BGP best-path algorithm and why?",
      "code": "Network          Next Hop       Metric LocPrf Weight Path\n*  198.51.100.0/24  10.0.12.2        50    100      0 65200 65300 i\n*  198.51.100.0/24  10.0.13.2       100    150      0 65400 65500 65600 i",
      "options": [
        "10.0.12.2 wins because its AS_PATH length is shorter (2 vs 3)",
        "10.0.12.2 wins because MED 50 is lower than 100",
        "10.0.13.2 wins because higher LOCAL_PREF (150 vs 100) outranks AS_PATH length",
        "Neither path can win because Weight is 0 on both"
      ],
      "answer": 2,
      "because": "BGP evaluates Weight -> Local Preference -> Locally Originated -> AS_PATH -> Origin -> MED. Higher Local Preference (150 > 100) wins before AS_PATH."
    },
    {
      "id": "q-ent-32",
      "domain": "3.0 Infrastructure",
      "topic": "BGP Route Reflector",
      "command": "neighbor route-reflector-client",
      "difficulty": "exam",
      "q": "An iBGP Route Reflector `RR1` receives a prefix from a NON-client iBGP peer `R4`. To which peers will `RR1` advertise this route?",
      "options": [
        "To all iBGP peers including other non-clients",
        "Only to its Route Reflector Clients and eBGP peers—NOT to other non-client iBGP peers",
        "Only back to `R4` with `next-hop-self`",
        "Only to peers sharing the same CLUSTER_ID"
      ],
      "answer": 1,
      "because": "A Route Reflector reflects client routes everywhere (clients, non-clients, eBGP), reflects eBGP routes everywhere, and reflects non-client routes ONLY to clients and eBGP."
    },
    {
      "id": "q-ent-33",
      "domain": "3.0 Infrastructure",
      "topic": "BGP Communities",
      "command": "neighbor send-community",
      "difficulty": "core",
      "q": "Branch router R1 sets `set community no-export` via an outbound route-map toward iBGP Hub R2, yet upstream eBGP ISP R3 still receives the prefix. Why?",
      "options": [
        "IOS strips BGP communities by default until `neighbor <ip> send-community` is configured on R1 toward R2",
        "`no-export` only suppresses routes toward iBGP peers, never eBGP peers",
        "Community values require `set additive` or R3 ignores them",
        "eBGP peers automatically remove `no-export` unless `local-as` is configured"
      ],
      "answer": 0,
      "because": "Cisco IOS does not transmit standard or extended BGP communities to neighbors unless `neighbor <ip> send-community [both]` is explicitly enabled."
    },
    {
      "id": "q-ent-34",
      "domain": "3.0 Infrastructure",
      "topic": "Policy-Based Routing",
      "command": "ip policy route-map",
      "difficulty": "exam",
      "q": "An engineer applies an interface `ip policy route-map PBR-WEB` to steer guest traffic to a backup WAN next-hop `198.51.100.2`. Traffic matching ACL `WEB-GUEST` enters the router and works, but locally originated pings from the router itself ignore PBR. Why?",
      "options": [
        "PBR only evaluates UDP traffic unless `ip route-cache` is disabled",
        "Route-map sequence numbers for PBR must begin at 100",
        "CEF disables interface PBR on FastEthernet and GigabitEthernet links",
        "Interface `ip policy route-map` only matches transit packets arriving ingress on that interface; locally generated traffic requires `ip local policy route-map`"
      ],
      "answer": 3,
      "because": "Inbound `ip policy` inspects transit packets received on the interface; traffic originated by the router control plane bypasses it unless `ip local policy` is applied globally."
    },
    {
      "id": "q-ent-35",
      "domain": "3.0 Infrastructure",
      "topic": "Spanning Tree Enhancements",
      "command": "spanning-tree guard root",
      "difficulty": "exam",
      "q": "Where should `spanning-tree guard root` vs `spanning-tree bpduguard enable` be deployed in an enterprise switched campus?",
      "options": [
        "Apply Root Guard on all server PortFast ports and BPDU Guard on core-to-core uplinks",
        "Apply both simultaneously on the primary Root Bridge uplinks",
        "Apply Root Guard on distribution downlink trunks toward edge/partner switches to block superior BPDUs (`root-inconsistent`), and BPDU Guard on PortFast access ports (`err-disable`)",
        "Apply Loop Guard on access ports with PortFast enabled"
      ],
      "answer": 2,
      "because": "BPDU Guard shuts down (`err-disable`) unexpected BPDUs on access edge ports; Root Guard protects root topology on inter-switch ports by blocking superior BPDUs until they stop."
    },
    {
      "id": "q-ent-36",
      "domain": "3.0 Infrastructure",
      "topic": "MST (802.1s)",
      "command": "show spanning-tree mst configuration",
      "difficulty": "exam",
      "q": "Two Catalyst switches run MST (`spanning-tree mode mst`) over an 802.1Q trunk, yet they form two separate MST regions treating the link as an IST boundary. Which three configuration parameters MUST match exactly?",
      "options": [
        "Bridge priority, VTP domain name, and native VLAN MTU",
        "Region name, configuration revision number, and the exact VLAN-to-instance mapping table",
        "System MAC address, PortFast default, and root guard timers",
        "LACP system priority, port-channel load-balance hash, and DTP mode"
      ],
      "answer": 1,
      "because": "MST compares a configuration digest derived from Region Name, Revision Number, and every VLAN-to-MST instance mapping."
    },
    {
      "id": "q-ent-37",
      "domain": "3.0 Infrastructure",
      "topic": "EtherChannel Troubleshooting",
      "command": "show etherchannel port-channel",
      "difficulty": "core",
      "q": "One member port `Gi0/2` in a 2-link LACP Port-Channel stays in `(I) stand-alone` or `(s) suspended` state while `Gi0/1` is `(P) bundled`. What is the most common cause?",
      "options": [
        "Interface parameter mismatch (speed/duplex, trunk allowed VLANs, or native VLAN) or LACP passive-passive mode between peers",
        "The switch CPU exceeded 20% utilization during CDP negotiation",
        "Both switches share identical MST revision numbers",
        "Port-Channel interface lacks an IPv4 address on a Layer 2 trunk"
      ],
      "answer": 0,
      "because": "All physical ports bundled into an EtherChannel must share identical speed, duplex, switchport mode, allowed VLANs, native VLAN, and compatible LACP mode."
    },
    {
      "id": "q-ent-38",
      "domain": "3.0 Infrastructure",
      "topic": "BGP Weight & Next-Hop",
      "command": "neighbor next-hop-self",
      "difficulty": "core",
      "q": "Router R2 learns an eBGP prefix from ISP R1 (`198.51.100.1`) and reflects it over iBGP to R3. R3 shows the route in `show ip bgp` WITHOUT the `>` (best) symbol and marks next-hop `198.51.100.1` inaccessible. How do you resolve this cleanly?",
      "options": [
        "Increase BGP Weight to 65000 on R3",
        "Enable `no synchronization` on R1",
        "Add `default-information originate` under R3 BGP",
        "Configure `neighbor <R3-ip> next-hop-self` under BGP on R2 (or advertise the eBGP transit link passively in the IGP)"
      ],
      "answer": 3,
      "because": "By default eBGP NEXT_HOP is preserved across iBGP; if internal routers lack an IGP route to the external link, R2 must set `next-hop-self`."
    },
    {
      "id": "q-ent-39",
      "domain": "3.0 Infrastructure",
      "topic": "First Hop Redundancy",
      "command": "show standby brief",
      "difficulty": "core",
      "q": "In HSRPv2, Router A has priority 110 with `preempt` enabled and tracks WAN interface `Gi0/0` (`standby 10 track 1 decrement 25`). Router B has priority 100. When `Gi0/0` on Router A goes down, what happens?",
      "options": [
        "Router A stays Active forever because 110 was configured statically",
        "Both routers transition to `Init` state until `clear standby` runs",
        "Router A drops to priority 85; Router B (100) preempts to Active if `preempt` is configured on B",
        "HSRP changes the virtual MAC to `0000.5e00.010a` (VRRP MAC)"
      ],
      "answer": 2,
      "because": "Decrementing Router A by 25 lowers its effective priority to 85 < 100; provided Router B has `preempt` configured, Router B assumes Active forwarding."
    },
    {
      "id": "q-ent-40",
      "domain": "3.0 Infrastructure",
      "topic": "Route Maps",
      "command": "route-map",
      "difficulty": "core",
      "q": "What happens to routes that fail to match any `match` clause in a route map consisting solely of `route-map FILTER permit 10` (`match ip address prefix-list ALLOWED`)?",
      "options": [
        "They are permitted automatically with default MED 0",
        "They hit the implicit `deny any` at the end of the route map and are dropped unless an empty trailing `permit 20` clause is added",
        "They are redistributed with Administrative Distance 255",
        "IOS returns a syntax error unless `deny 999` is explicitly typed"
      ],
      "answer": 1,
      "because": "Like ACLs and prefix-lists, every route map ends with an implicit deny all; add an empty `permit` sequence at the end to pass unmatched routes."
    },
    {
      "id": "q-ent-41",
      "domain": "3.0 Infrastructure",
      "topic": "Prefix-List Syntax",
      "command": "ip prefix-list",
      "difficulty": "exam",
      "q": "Which `ip prefix-list` entry matches ONLY `/24`, `/25`, and `/26` subnets falling inside `10.10.0.0/16` (excluding `/16` itself)?",
      "options": [
        "`ip prefix-list SUBS permit 10.10.0.0/16 ge 24 le 26`",
        "`ip prefix-list SUBS permit 10.10.0.0/24 le 26`",
        "`ip prefix-list SUBS permit 10.10.0.0/16 le 26`",
        "`ip prefix-list SUBS permit 10.0.0.0/8 ge 16 le 24`"
      ],
      "answer": 0,
      "because": "The prefix `10.10.0.0/16` checks the first 16 bits, and `ge 24 le 26` restricts the subnet mask length strictly between `/24` and `/26` inclusive."
    },
    {
      "id": "q-ent-42",
      "domain": "3.0 Infrastructure",
      "topic": "EIGRP Variance",
      "command": "variance",
      "difficulty": "exam",
      "q": "In EIGRP, the Successor path has FD = 200,000. A Feasible Successor path has FD = 380,000 (RD = 150,000 < 200,000). What is the minimum `variance` value needed for unequal-cost load balancing across both?",
      "options": [
        "`variance 1`",
        "`variance 3`",
        "`variance 4`",
        "`variance 2`"
      ],
      "answer": 3,
      "because": "Multiplying FD 200,000 by `variance 2` gives 400,000, which exceeds the Feasible Successor’s 380,000 metric while satisfying the Feasibility Condition."
    },
    {
      "id": "q-ent-43",
      "domain": "3.0 Infrastructure",
      "topic": "BGP Soft Reconfiguration",
      "command": "clear ip bgp",
      "difficulty": "core",
      "q": "After updating an inbound BGP route-map on a production core router, why is `clear ip bgp * soft in` strongly preferred over `clear ip bgp *`?",
      "options": [
        "`clear ip bgp *` deletes all static routes on the chassis",
        "Soft reset bypasses all inbound prefix-lists permanently",
        "Soft reset uses Route Refresh (or stored Adj-RIB-In) to re-evaluate policy without tearing down TCP/179 sessions or dropping forwarding",
        "Hard reset clears only OSPF Area 0 LSAs"
      ],
      "answer": 2,
      "because": "Route Refresh (`clear ip bgp * soft`) requests a fresh policy pass over the existing established TCP session, avoiding BGP table flaps."
    },
    {
      "id": "q-ent-44",
      "domain": "3.0 Infrastructure",
      "topic": "OSPF External Types",
      "command": "show ip route ospf",
      "difficulty": "exam",
      "q": "Router R1 learns `172.16.50.0/24` as `O E2` via ASBR-1 (seed cost 20, internal cost to ASBR-1 = 10) and as `O E2` via ASBR-2 (seed cost 20, internal cost to ASBR-2 = 30). Which path does R1 install?",
      "options": [
        "ASBR-2, because higher internal cost increases path stability",
        "ASBR-1, because when E2 external metrics tie (both 20), OSPF breaks the tie using lowest internal forward cost to the ASBR (10 < 30)",
        "Both install as ECMP because O E2 ignores internal cost completely",
        "Neither installs until changed to `O E1`"
      ],
      "answer": 1,
      "because": "For equal O E2 seed metrics, OSPF breaks the tie using the lowest forward metric (cost to reach the advertising ASBR/forwarding address)."
    },
    {
      "id": "q-ent-45",
      "domain": "3.0 Infrastructure",
      "topic": "DHCPv6 Relay",
      "command": "ipv6 dhcp relay destination",
      "difficulty": "exam",
      "q": "Branch client LAN uses stateful DHCPv6 served from central HQ server `2001:db8:99::10`. What command is configured on the branch router LAN interface (`Gi0/0`) to forward Solicit messages across routed hops?",
      "options": [
        "`ipv6 dhcp relay destination 2001:db8:99::10`",
        "`ip helper-address 2001:db8:99::10`",
        "`ipv6 nd other-config-flag` alone without a relay target",
        "`ipv6 dhcp snooping trust`"
      ],
      "answer": 0,
      "because": "Unlike IPv4 `ip helper-address`, IOS IPv6 relays use `ipv6 dhcp relay destination <server-ipv6>` on the client-facing interface (with Managed M-flag if stateful)."
    },
    {
      "id": "q-ent-46",
      "domain": "4.0 Network Assurance",
      "topic": "Flexible NetFlow",
      "command": "show flow monitor",
      "difficulty": "exam",
      "q": "Which three components must be assembled and attached to an interface to activate Flexible NetFlow export?",
      "options": [
        "Class-Map, Policy-Map, and SPAN Session",
        "IP SLA Responder, Track Object, and HSRP Group",
        "Syslog Trap, SNMPv3 View, and EEM Applet",
        "Flow Record (match/collect fields), Flow Exporter (collector IP/UDP port/source), and Flow Monitor (binding Record + Exporter)"
      ],
      "answer": 3,
      "because": "Flexible NetFlow modularizes what fields to capture (flow record), where to ship UDP/IPFIX packets (flow exporter), and combines them into an interface-bound `flow monitor`."
    },
    {
      "id": "q-ent-47",
      "domain": "4.0 Network Assurance",
      "topic": "RSPAN & ERSPAN",
      "command": "monitor session",
      "difficulty": "exam",
      "q": "A security probe sits across three Layer 3 routed hops from the access switch hosting suspicious server `eth0`. Which mirroring technology encapsulates mirrored frames into GRE so they traverse routed hops?",
      "options": [
        "Local SPAN",
        "RSPAN (Remote SPAN over Layer 2 trunks)",
        "ERSPAN (Encapsulated Remote SPAN)",
        "CDP Neighbor Discovery"
      ],
      "answer": 2,
      "because": "Local SPAN stays on one switch, RSPAN carries mirrored frames in a dedicated RSPAN VLAN over L2 trunks, and ERSPAN wraps mirrored frames in GRE for L3 routed reach."
    },
    {
      "id": "q-ent-48",
      "domain": "4.0 Network Assurance",
      "topic": "RSPAN Configuration",
      "command": "remote-span",
      "difficulty": "core",
      "q": "Why does RSPAN fail between two trunked switches even when the source/destination monitor sessions point to `remote vlan 900`?",
      "options": [
        "RSPAN requires `bfd all-interfaces` on VLAN 900 SVIs",
        "VLAN 900 was not configured with `remote-span` (`vlan 900` -> `remote-span`) and/or pruned from the trunk allowed VLAN list",
        "PortFast must be disabled on the destination analyzer port",
        "MAC address learning must be forced ON inside VLAN 900"
      ],
      "answer": 1,
      "because": "Both switches must mark the transport VLAN with `remote-span` (which disables MAC learning on it) and permit it across intervening trunks."
    },
    {
      "id": "q-ent-49",
      "domain": "4.0 Network Assurance",
      "topic": "IP SLA & Object Tracking",
      "command": "show ip sla statistics",
      "difficulty": "core",
      "q": "Inspect the IOS tracking snippet below. What does `track 1 ip sla 10 reachability` monitor so static/HSRP failover reacts to brownouts beyond physical link up/down?",
      "code": "ip sla 10\n icmp-echo 198.51.100.2 source-interface Gi0/0\n threshold 500\n timeout 1000\n frequency 5\nip sla schedule 10 life forever start-time now\ntrack 1 ip sla 10 reachability",
      "options": [
        "It polls `198.51.100.2` via ICMP echo every 5 seconds and switches track state to Down if probes exceed 1000 ms timeout",
        "It installs a BGP default route inside VRF MGMT automatically",
        "It mirrors all ICMP traffic out GigabitEthernet0/1",
        "It forces `ip sla responder` to start on remote host `198.51.100.2` for simple `icmp-echo`"
      ],
      "answer": 0,
      "because": "Scheduled `icmp-echo` probes verify true end-to-end reachability (no remote IP SLA responder required for ICMP echo) and drive static-route or FHRP tracking objects."
    },
    {
      "id": "q-ent-50",
      "domain": "4.0 Network Assurance",
      "topic": "SNMPv3 Security",
      "command": "snmp-server user",
      "difficulty": "core",
      "q": "Which SNMPv3 security level provides BOTH HMAC-SHA packet authentication and AES-128 payload encryption?",
      "options": [
        "noAuthNoPriv",
        "authNoPriv",
        "community-ro-v2c",
        "authPriv"
      ],
      "answer": 3,
      "because": "SNMPv3 defines `noAuthNoPriv` (username only), `authNoPriv` (MD5/SHA integrity), and `authPriv` (authentication + DES/AES confidentiality)."
    },
    {
      "id": "q-ent-51",
      "domain": "4.0 Network Assurance",
      "topic": "Conditional Debug & Logging",
      "command": "debug condition interface",
      "difficulty": "exam",
      "q": "Before running `debug ip ospf adj` on a busy production aggregation router with 80 OSPF interfaces, which safeguard restricts debug output strictly to peer link `Gi0/4`?",
      "options": [
        "`logging trap debugging`",
        "`no logging console` alone",
        "`debug condition interface Gi0/4`",
        "`terminal no monitor`"
      ],
      "answer": 2,
      "because": "Conditional debugging (`debug condition interface` or `username`/`ip`) filters debug generation at the source to minimize CPU impact on busy routers."
    },
    {
      "id": "q-ent-52",
      "domain": "4.0 Network Assurance",
      "topic": "Syslog & Timestamps",
      "command": "service timestamps log datetime",
      "difficulty": "core",
      "q": "An engineer correlates outage logs across three routers via Syslog, but event times differ by several hours and lack millisecond precision. Which two IOS global configurations fix this?",
      "options": [
        "`logging trap warnings` and `snmp-server enable traps`",
        "`ntp server <ip>` for synchronized time and `service timestamps log datetime msec` for precise log headers",
        "`service timestamps debug uptime` and `clock summer-time`",
        "`logging buffered 4096` and `no ip domain-lookup`"
      ],
      "answer": 1,
      "because": "Synchronizing clocks with NTP and enabling `service timestamps log datetime msec` ensures consistent millisecond log correlation across devices."
    },
    {
      "id": "q-ent-53",
      "domain": "4.0 Network Assurance",
      "topic": "IP SLA Jitter",
      "command": "udp-jitter",
      "difficulty": "exam",
      "q": "Unlike basic `icmp-echo`, why does IP SLA `udp-jitter` (VoIP MOS/latency/packet-loss measurement) require `ip sla responder` on the target Cisco device?",
      "options": [
        "The responder stamps ingress and egress timestamps inside test payloads to separate one-way delay, jitter, and unidirectional packet loss accurately",
        "ICMP echo cannot cross UDP port 123 NAT gateways",
        "Cisco routers block UDP traffic above port 1024 without a responder",
        "`udp-jitter` uses TCP three-way handshakes between peers"
      ],
      "answer": 0,
      "because": "One-way delay and inter-packet jitter measurements depend on precision responder timestamps to subtract server processing overhead."
    },
    {
      "id": "q-ent-54",
      "domain": "4.0 Network Assurance",
      "topic": "Catalyst Center Assurance",
      "command": "show telemetry ietf subscription all",
      "difficulty": "exam",
      "q": "How does Model-Driven Telemetry (MDT) used by Cisco Catalyst Center Assurance improve over traditional SNMPv2c/v3 polling?",
      "options": [
        "MDT replaces Ethernet frames with Token Ring broadcasts",
        "SNMP polling compresses every syslog message using AES-256 while MDT uses cleartext community strings",
        "MDT requires disconnecting all syslog and NetFlow collectors",
        "Devices push structured YANG/Protobuf operational metrics over gRPC/NETCONF subscriptions at high frequency or on-change rather than waiting for pull polling cycles"
      ],
      "answer": 3,
      "because": "Streaming MDT uses push subscriptions anchored on YANG data models, reducing polling overhead while delivering near-real-time client/device health telemetry."
    },
    {
      "id": "q-ent-55",
      "domain": "4.0 Network Assurance",
      "topic": "Terminal & SSH Access",
      "command": "transport input ssh",
      "difficulty": "core",
      "q": "Inspect the VTY configuration below. Why can legitimate NetOps administrators SSH to the router, yet Telnet remains silently accepted on TCP/23?",
      "code": "line vty 0 4\n login local\n transport input all",
      "options": [
        "`login local` automatically enables Telnet on all GigabitEthernet ports",
        "Telnet runs inside SSH unless `ip ssh version 2` is disabled",
        "`transport input all` permits both SSH and cleartext Telnet; change it to `transport input ssh` to enforce SSH-only access",
        "VTY lines 0–4 only inspect SSH when `exec-timeout 0 0` is set"
      ],
      "answer": 2,
      "because": "`transport input all` (or legacy default on older IOS) admits Telnet; explicitly configure `transport input ssh` along with `ip ssh version 2`."
    },
    {
      "id": "q-ent-56",
      "domain": "5.0 Security",
      "topic": "Control Plane Policing (CoPP)",
      "command": "control-plane",
      "difficulty": "exam",
      "q": "An engineer deploys CoPP (`service-policy input COPP-POLICY` under `control-plane`) and immediately notices OSPF and BGP adjacencies flapping during an ICMP ping flood. Why did CoPP break routing protocols?",
      "options": [
        "CoPP cannot match extended ACLs in class-maps",
        "Either CoPP policed routing protocols too tightly, or they fell into `class-default` alongside the ICMP flood with a low shared rate limit",
        "Applying a service-policy to `control-plane` disables hardware switching for transit traffic",
        "OSPF Hello packets do not traverse the router control plane"
      ],
      "answer": 1,
      "because": "Well-designed CoPP explicitly matches critical routing/management protocols (BGP/OSPF/SSH) into higher-priority permitted classes BEFORE policing ICMP/unknown traffic or `class-default`."
    },
    {
      "id": "q-ent-57",
      "domain": "5.0 Security",
      "topic": "uRPF (ENARSI 3.2)",
      "command": "ip verify unicast source reachable-via",
      "difficulty": "exam",
      "q": "Multi-homed edge router R1 receives legitimate partner packets (`src 10.97.0.10`) on backup interface `eth1`, while R1’s best return route to `10.97.0.0/24` exits `eth0`. Which uRPF mode blocks bogon spoofs (`192.0.2.99`) without dropping asymmetric partner traffic?",
      "options": [
        "Loose uRPF (`ip verify unicast source reachable-via any`)",
        "Strict uRPF (`ip verify unicast source reachable-via rx`)",
        "Strict uRPF with `allow-default` on an ISP uplink carrying `0.0.0.0/0`",
        "Removing CEF globally (`no ip cef`)"
      ],
      "answer": 0,
      "because": "Strict mode (`rx`) demands symmetric ingress/egress FIB adjacency; Loose mode (`any`) passes any source prefix present in the FIB while still blocking unroutable spoofed prefixes."
    },
    {
      "id": "q-ent-58",
      "domain": "5.0 Security",
      "topic": "IOS AAA (ENARSI 3.1)",
      "command": "aaa authentication login",
      "difficulty": "exam",
      "q": "Inspect the AAA configuration below. Why are engineers locked out immediately when TACACS+ server `10.50.0.10` goes unreachable even though a local admin user exists?",
      "code": "username netadmin privilege 15 secret Str0ngPass\naaa new-model\naaa authentication login default group tacacs+",
      "options": [
        "TACACS+ requires UDP port 1812 instead of TCP port 49",
        "IOS deletes local usernames whenever `aaa new-model` is active",
        "Privilege 15 accounts cannot log in over VTY lines",
        "The method list omits `local` at the end (`group tacacs+ local`), so when TACACS+ times out there is no local fallback method"
      ],
      "answer": 3,
      "because": "IOS evaluates AAA method lists left-to-right and only falls back to the next method (`local`) if the server is unreachable AND `local` is appended."
    },
    {
      "id": "q-ent-59",
      "domain": "5.0 Security",
      "topic": "IPv6 First Hop Security (ENARSI 3.4)",
      "command": "ipv6 nd raguard policy",
      "difficulty": "exam",
      "q": "A rogue host connected to switch access port `Gi0/5` broadcasts unauthorized IPv6 Router Advertisements (ICMPv6 Type 134), hijacking default gateways. Which Cisco FHS configuration stops this on `Gi0/5` while permitting valid RAs from router uplink `Gi0/24`?",
      "options": [
        "Configure `ip dhcp snooping trust` on `Gi0/5`",
        "Apply `ipv6 nd suppress-ra` on the workstation NIC",
        "Attach an `ipv6 nd raguard` host-role policy on access ports (default drops RAs) and a `device-role router` policy on trusted uplink `Gi0/24`",
        "Enable `spanning-tree guard root` on `Gi0/5`"
      ],
      "answer": 2,
      "because": "IPv6 RA Guard enforces `device-role host` (drops RAs) on untrusted client ports and `device-role router` on trusted router uplinks."
    },
    {
      "id": "q-ent-60",
      "domain": "5.0 Security",
      "topic": "IPv6 Traffic Filters",
      "command": "ipv6 traffic-filter",
      "difficulty": "exam",
      "q": "An engineer writes `ipv6 access-list EDGE-V6` that denies TCP/23 toward `2001:db8:2::/64`, permits `2001:db8:1::/64`, and ends with an explicit `deny ipv6 any any log`. After `ipv6 traffic-filter EDGE-V6 in` is applied on `eth0`, Neighbor Discovery (NS/NA) fails on the local link. Why?",
      "options": [
        "IPv6 uses ARP on port 546 instead of ICMPv6",
        "The explicit `deny ipv6 any any` matches NS/NA before the implicit `permit icmp any any nd-ns`/`nd-na` entries at the end of the ACL are reached, so ND must be permitted explicitly above the deny",
        "`ipv6 traffic-filter` only applies to loopback interfaces",
        "SLAAC requires disabling IPv6 ACLs permanently"
      ],
      "answer": 1,
      "because": "Every IOS IPv6 ACL ends with implicit `permit icmp any any nd-na`, `permit icmp any any nd-ns` and `deny ipv6 any any`, so an ordinary ACL does not break Neighbor Discovery. An explicit `deny ipv6 any any` (often added for logging) is evaluated first and overrides those implicit permits; add `permit icmp any any nd-ns` and `permit icmp any any nd-na` above it."
    },
    {
      "id": "q-ent-61",
      "domain": "5.0 Security",
      "topic": "DHCP Snooping & DAI",
      "command": "ip arp inspection vlan",
      "difficulty": "core",
      "q": "Dynamic ARP Inspection (DAI) drops legitimate ARP replies from the default gateway router on VLAN 10 immediately after being enabled. What was forgotten?",
      "options": [
        "Marking the gateway/DHCP uplink interface trusted (`ip arp inspection trust` and `ip dhcp snooping trust`), since routers do not acquire their own IP via DHCP",
        "Disabling PortFast on client access ports",
        "Enabling OSPF on the access Layer 2 switch",
        "Assigning an SVI IP address to every access switch"
      ],
      "answer": 0,
      "because": "All ports default to untrusted under DHCP Snooping and DAI; static-IP router/server uplinks must be trusted or bound via static ARP ACLs."
    },
    {
      "id": "q-ent-62",
      "domain": "5.0 Security",
      "topic": "TrustSec & MACsec",
      "command": "cts role-based permissions",
      "difficulty": "exam",
      "q": "What key security capability distinguishes 802.1AE MACsec from Cisco TrustSec SGACLs?",
      "options": [
        "MACsec enforces BGP route-maps while TrustSec encrypts SNMPv3 polling",
        "MACsec requires GRE tunnels while TrustSec disables 802.1X",
        "Both protocols operate strictly at TCP Layer 4 above TLS",
        "MACsec provides hop-by-hop Layer 2 encryption and integrity on Ethernet links, while TrustSec enforces role-based access policy using inline Security Group Tags (SGT)"
      ],
      "answer": 3,
      "because": "MACsec protects L2 wire confidentiality/integrity (GCM-AES), whereas TrustSec classifies endpoints into SGTs and enforces SGACL matrix policies independent of IP addresses."
    },
    {
      "id": "q-ent-63",
      "domain": "5.0 Security",
      "topic": "IPv6 DHCPv6 Guard",
      "command": "ipv6 dhcp guard policy",
      "difficulty": "exam",
      "q": "What packet types does `ipv6 dhcp guard` (`device-role client`) block on an untrusted switch access port?",
      "options": [
        "IPv6 Router Solicitation messages sent by dual-stack laptops",
        "OSPFs Type-1 Hello packets",
        "Unauthorized DHCPv6 Server Advertise and Reply packets originated by rogue hosts",
        "Valid HTTPS TCP/443 client handshakes"
      ],
      "answer": 2,
      "because": "DHCPv6 Guard stops rogue DHCPv6 servers by dropping server-side messages (Advertise/Reply/Reconfigure) arriving on untrusted client ports."
    },
    {
      "id": "q-ent-64",
      "domain": "5.0 Security",
      "topic": "TACACS+ vs RADIUS",
      "command": "tacacs server",
      "difficulty": "core",
      "q": "Why do network engineering teams typically choose TACACS+ over RADIUS for router/switch CLI administration?",
      "options": [
        "RADIUS encrypts the entire packet payload over TCP/49 while TACACS+ uses cleartext UDP",
        "TACACS+ separates Authentication, Authorization, and Accounting, supports per-command CLI authorization, and encrypts the entire packet body over TCP/49",
        "TACACS+ is the mandatory protocol for wireless 802.1X EAP-TLS authentication",
        "RADIUS allows granular per-command CLI authorization out of the box without VSAs"
      ],
      "answer": 1,
      "because": "TACACS+ encrypts the full payload (not just password), runs reliably on TCP/49, and performs granular per-command authorization."
    },
    {
      "id": "q-ent-65",
      "domain": "5.0 Security",
      "topic": "Time-Based ACLs",
      "command": "time-range",
      "difficulty": "core",
      "q": "How do you restrict a contractor extended ACL rule so SSH access works strictly weekdays 08:00–17:00?",
      "options": [
        "Define `time-range WORK_HOURS` with `periodic weekdays 08:00 to 17:00` and append `time-range WORK_HOURS` to the `permit tcp` ACE",
        "Attach an EEM cron applet that deletes the ACL at 17:00 every Friday only",
        "Configure `ntp access-group peer` matching TCP port 22",
        "Set `exec-timeout 540` on `line vty 0 4`"
      ],
      "answer": 0,
      "because": "IOS `time-range` objects reference the device NTP-synchronized clock to activate/deactivate specific ACEs during defined windows."
    },
    {
      "id": "q-ent-66",
      "domain": "6.0 Automation and Artificial Intelligence",
      "topic": "NETCONF & RESTCONF",
      "command": "restconf",
      "difficulty": "exam",
      "q": "Compare NETCONF and RESTCONF transport, default port, and native data encoding formats:",
      "options": [
        "NETCONF uses HTTP/80 with YAML while RESTCONF uses Telnet/23 with ASN.1",
        "Both protocols transport JSON exclusively over UDP port 161",
        "RESTCONF supports candidate datastores (`<lock>`/`<commit>`) while NETCONF is read-only",
        "NETCONF uses SSH (default port 830) with XML encoding, whereas RESTCONF uses HTTPS (port 443) supporting JSON or XML"
      ],
      "answer": 3,
      "because": "NETCONF runs over SSH/830 with XML RPCs and candidate-config locking; RESTCONF wraps YANG datastores into RESTful HTTPS/443 calls using JSON or XML."
    },
    {
      "id": "q-ent-67",
      "domain": "6.0 Automation and Artificial Intelligence",
      "topic": "REST API Status Codes",
      "command": "curl -X POST",
      "difficulty": "core",
      "q": "A Python automation script pushes a new VLAN payload via RESTCONF (`POST`) to a Catalyst 9300 and receives HTTP `401 Unauthorized` vs `409 Conflict`. What does each code indicate?",
      "options": [
        "401 = Config applied successfully; 409 = Server CPU overloaded",
        "401 = Malformed YANG JSON syntax; 409 = DNS lookup timeout",
        "401 = Invalid or missing authentication credentials/token; 409 = Target resource already exists or datastore lock conflict",
        "401 = HTTPS certificate expired; 409 = SSH port 830 closed"
      ],
      "answer": 2,
      "because": "HTTP 401 indicates auth failure; 400 indicates bad request syntax; 404 resource not found; 409 indicates data/resource state conflict."
    },
    {
      "id": "q-ent-68",
      "domain": "6.0 Automation and Artificial Intelligence",
      "topic": "EEM Applets (On-Box Automation)",
      "command": "event manager applet",
      "difficulty": "exam",
      "q": "Inspect the IOS Embedded Event Manager (EEM) applet below. What automated action triggers when `GigabitEthernet0/1` goes down?",
      "code": "event manager applet RESTORE-GI01\n event syslog pattern \"Interface GigabitEthernet0/1, changed state to administratively down\"\n action 1.0 cli command \"enable\"\n action 2.0 cli command \"configure terminal\"\n action 3.0 cli command \"interface GigabitEthernet0/1\"\n action 4.0 cli command \"no shutdown\"\n action 5.0 syslog msg \"Auto-restored Gi0/1 via EEM\"",
      "options": [
        "It shuts down `Gi0/1` every 60 seconds via an IP SLA probe",
        "Whenever that syslog string appears, IOS runs CLI commands to execute `no shutdown` on `Gi0/1` and logs `Auto-restored Gi0/1 via EEM`",
        "It pushes the syslog line to an external Ansible Tower webhook over RESTCONF",
        "It disables syslog forwarding on all VTY lines"
      ],
      "answer": 1,
      "because": "EEM reacts locally on-box to events (`syslog`, `timer`, `interface`, `cli`) by executing ordered `action` CLI/syslog/SNMP responses."
    },
    {
      "id": "q-ent-69",
      "domain": "6.0 Automation and Artificial Intelligence",
      "topic": "YANG Data Models",
      "command": "show yang-interfaces",
      "difficulty": "exam",
      "q": "Why do OpenConfig and IETF YANG models separate `config` containers from read-only `state` containers?",
      "options": [
        "To distinguish intended configuration pushed by engineers/controllers from live operational telemetry (counters, interface status, neighbor uptime)",
        "Because XML forbids numerical integers inside `config` blocks",
        "To prevent RESTCONF `GET` requests from reading interface names",
        "Because NETCONF cannot lock `state` datastores"
      ],
      "answer": 0,
      "because": "Separating intended `config` leaves from `state` telemetry lets automation compare operational reality against intent cleanly (closed-loop assurance)."
    },
    {
      "id": "q-ent-70",
      "domain": "6.0 Automation and Artificial Intelligence",
      "topic": "Python / JSON Automation",
      "command": "python3",
      "difficulty": "core",
      "q": "A Python script parses a RESTCONF response stored in variable `resp` (`{\"ietf-interfaces:interface\": [{\"name\": \"Loopback0\", \"enabled\": true}]}`). Which expression extracts `\"Loopback0\"`?",
      "options": [
        "`resp.ietf-interfaces:interface.name`",
        "`resp[0][\"Loopback0\"]`",
        "`json.dumps(resp[\"name\"])`",
        "`resp[\"ietf-interfaces:interface\"][0][\"name\"]`"
      ],
      "answer": 3,
      "because": "Key `\"ietf-interfaces:interface\"` holds a JSON array (Python list), so index `[0]` followed by key `[\"name\"]` retrieves `\"Loopback0\"`."
    },
    {
      "id": "q-ent-71",
      "domain": "6.0 Automation and Artificial Intelligence",
      "topic": "Agentless vs Agent-Based",
      "command": "ansible-playbook",
      "difficulty": "core",
      "q": "Why is Ansible considered agentless when automating Cisco IOS XE switches, unlike traditional Puppet or Chef configurations?",
      "options": [
        "Ansible requires compiling a C agent binary inside bootflash on every IOS XE switch",
        "Puppet uses SSH only while Ansible requires SNMPv1 write strings",
        "Ansible pushes plays over SSH/NETCONF/RESTCONF using Python on the control node with no daemon installed on the switch",
        "Ansible only modifies Windows servers and cannot configure routers"
      ],
      "answer": 2,
      "because": "Ansible orchestrates network nodes remotely from a control node via SSH/APIs without requiring an on-device agent process."
    },
    {
      "id": "q-ent-72",
      "domain": "6.0 Automation and Artificial Intelligence",
      "topic": "AI & ML in Network Operations",
      "command": "show platform software telemetry",
      "difficulty": "exam",
      "q": "In modern AIOps / Catalyst Center workflows, how does unsupervised machine learning baselining reduce false-positive alerts compared to static threshold monitoring?",
      "options": [
        "It replaces OSPF SPF calculation with neural networks inside every router ASIC",
        "It learns normal time-of-day traffic, latency, and onboarding baselines per site/AP and flags statistically significant deviations rather than fixed static limits",
        "It disables all SNMP traps whenever CPU stays under 95%",
        "It converts all JSON payloads into raw ICMP pings"
      ],
      "answer": 1,
      "because": "Dynamic baselining compares live telemetry against historical site-specific baselines (seasonal/hour-of-day patterns) to surface real anomalies."
    }
  ],
  "ccnp-sec": [
    {
      "id": "q-sec2-01",
      "domain": "1.0 Security Concepts",
      "topic": "Zero Trust Architecture",
      "command": "show access-lists ADMIN-IN",
      "difficulty": "core",
      "q": "Which core principle of Zero Trust Network Access (ZTNA) replaces traditional implicit trust based on being physically connected inside the corporate LAN?",
      "options": [
        "Permit RFC 1918 subnets unconditionally once authenticated at the perimeter VPN",
        "Never trust, always verify: authenticate user identity, validate device posture, and enforce least-privilege micro-segmentation per session",
        "Disable internal firewalls so IDS sensors inspect faster",
        "Rely solely on static VLAN IDs without identity or posture validation"
      ],
      "answer": 1,
      "because": "Zero Trust removes implicit network-location trust, verifying identity, device health, and application context on every access request."
    },
    {
      "id": "q-sec2-02",
      "domain": "1.0 Security Concepts",
      "topic": "ACL Rule Ordering",
      "command": "show access-lists",
      "difficulty": "core",
      "q": "Inspect the extended ACL below. After an emergency change inserted sequence 10, production HTTPS to `10.15.2.10:443` broke completely. Why?",
      "code": "Extended IP access list PERIMETER-IN\n 10 deny tcp 10.15.1.0 0.0.0.255 any\n 20 permit tcp 10.15.1.0 0.0.0.255 host 10.15.2.10 eq 443",
      "options": [
        "Sequence 10 matches all TCP traffic from `10.15.1.0/24` first and drops HTTPS before sequence 20 is ever evaluated (rule shadowing)",
        "Sequence 20 lacks `log` keyword",
        "Extended ACLs evaluate highest sequence numbers first",
        "HTTPS runs over UDP port 443 instead of TCP"
      ],
      "answer": 0,
      "because": "ACLs evaluate top-down on first-match-wins; broad `deny` entries placed above narrow `permit` rules shadow them completely."
    },
    {
      "id": "q-sec2-03",
      "domain": "1.0 Security Concepts",
      "topic": "Threat Modeling & Attack Chain",
      "command": "Lateral movement triage",
      "difficulty": "exam",
      "q": "In the MITRE ATT&CK / Cyber Kill Chain framework, an attacker compromises a workstation and probes internal shares over TCP/445 to find domain controllers. Which phase is occurring?",
      "options": [
        "Reconnaissance",
        "Weaponization",
        "Data Exfiltration over DNS",
        "Discovery / Lateral Movement"
      ],
      "answer": 3,
      "because": "Internal SMB/445 probing from a foothold endpoint represents internal Discovery and Lateral Movement before privilege escalation or exfiltration."
    },
    {
      "id": "q-sec2-04",
      "domain": "1.0 Security Concepts",
      "topic": "Cryptography & TLS 1.3",
      "command": "show crypto pki certificates",
      "difficulty": "exam",
      "q": "Why does TLS 1.3 mandate Ephemeral Diffie-Hellman (ECDHE) key exchange and eliminate static RSA key transport?",
      "options": [
        "Static RSA only encrypts UDP DNS queries",
        "ECDHE allows cleartext HTTP inspection without certificates",
        "ECDHE provides Perfect Forward Secrecy (PFS), ensuring past recorded sessions cannot be decrypted even if the server private key is later compromised",
        "TLS 1.3 disables server X.509 certificates completely"
      ],
      "answer": 2,
      "because": "Ephemeral session keys generated via ECDHE disappear after the session ends, preserving confidentiality against future server-key compromise."
    },
    {
      "id": "q-sec2-05",
      "domain": "1.0 Security Concepts",
      "topic": "Post-Quantum Readiness",
      "command": "show crypto isakmp policy",
      "difficulty": "exam",
      "q": "SCOR v2.0 lists post-quantum cryptography among its exam topics. Why do organizations add Postquantum Preshared Keys (PPK, RFC 8784) or ML-KEM alongside IKEv2 ECDH?",
      "options": [
        "To shrink IPsec ESP header size to 4 bytes",
        "To defend long-lived VPN traffic against \"harvest now, decrypt later\" attacks by future fault-tolerant quantum computers running Shor’s algorithm",
        "To let firewalls inspect TLS 1.3 without certificate trust",
        "To eliminate IKE Phase 1 authentication entirely"
      ],
      "answer": 1,
      "because": "Shor’s algorithm threatens classical RSA/ECC asymmetric exchanges; PPK/ML-KEM protects recorded IKEv2 sessions from future quantum decryption."
    },
    {
      "id": "q-sec2-06",
      "domain": "1.0 Security Concepts",
      "topic": "Targeted Incident Containment",
      "command": "ip access-list extended INCIDENT-IN",
      "difficulty": "core",
      "q": "External host `198.51.100.200` is brute-forcing bastion SSH (`TCP/22`). Public users still need HTTPS (`TCP/443`) to `web01`, and ops (`10.0.1.0/24`) needs SSH. Which ACL update safely contains the threat?",
      "options": [
        "Add `deny tcp host 198.51.100.200 host <bastion> eq 22` at the top while keeping specific permits for ops SSH and public HTTPS",
        "Apply `deny ip any any` at sequence 10 on the outside interface",
        "Disable SSH on `ops01` and reboot the bastion server without blocking `198.51.100.200`",
        "Permit SSH from `any` and enable `logging buffered`"
      ],
      "answer": 0,
      "because": "Surgical containment blocks the confirmed attacker vector (`host 198.51.100.200 eq 22`) while avoiding a self-inflicted production outage."
    },
    {
      "id": "q-sec2-07",
      "domain": "1.0 Security Concepts",
      "topic": "SIEM & Syslog Correlation",
      "command": "logging host",
      "difficulty": "core",
      "q": "Why must firewalls and routers export logs centrally (`logging host <SIEM>`) at `informational` (6) or `notifications` (5) rather than relying purely on local DRAM `logging buffered`?",
      "options": [
        "Sending logs to SIEM increases ASA interface bandwidth from 1G to 10G",
        "Local logging disables TCP stateful inspection",
        "`logging host` automatically blocks ransomware over port 445",
        "Local RAM buffers wrap quickly and vanish on reboot or attacker tampering, whereas centralized SIEM retains immutable timelines for cross-device correlation"
      ],
      "answer": 3,
      "because": "Centralized SIEM syslog preserves off-box audit evidence and correlates endpoint, firewall, and NAC events across the kill chain."
    },
    {
      "id": "q-sec2-08",
      "domain": "1.0 Security Concepts",
      "topic": "Threat Intelligence (STIX/TAXII)",
      "command": "show threat-defense telemetry",
      "difficulty": "exam",
      "q": "Which standardized pair enables security platforms like Cisco Secure Firewall and XDR to represent and exchange structured Indicators of Compromise (IoCs) automatically?",
      "options": [
        "YANG format transported over SNMPv2c",
        "SNMP MIBs transported over Telnet",
        "STIX (Structured Threat Information Expression) format transported over TAXII",
        "LLDP TLVs transported over OSPF Type-7 LSAs"
      ],
      "answer": 2,
      "because": "STIX standardizes threat intelligence schema (IPs, hashes, TTPs) and TAXII provides the HTTPS application protocol to share STIX feeds."
    },
    {
      "id": "q-sec2-09",
      "domain": "1.0 Security Concepts",
      "topic": "NetFlow Security Telemetry",
      "command": "Flow log review",
      "difficulty": "core",
      "q": "When investigating a suspected DNS tunneling or C2 beacon host without full packet capture (PCAP), what does NetFlow / IPFIX reveal immediately?",
      "options": [
        "Decrypted TLS application cookies and HTTP POST form bodies",
        "Flow tuples, periodic timing intervals, byte/packet ratios, and unusual destination ports/IPs across internal and egress links",
        "Local Windows registry edits inside the workstation",
        "The user’s Active Directory password hash"
      ],
      "answer": 1,
      "because": "NetFlow records metadata (src/dst IP, ports, protocol, bytes, packets, timestamps, TCP flags)—ideal for spotting beaconing and anomalous transfers at scale."
    },
    {
      "id": "q-sec2-10",
      "domain": "1.0 Security Concepts",
      "topic": "AI-Assisted SecOps",
      "command": "show analytics",
      "difficulty": "exam",
      "q": "How can Encrypted Traffic Analytics (ETA) detect malware C2 inside TLS traffic WITHOUT breaking end-to-end encryption via TLS proxy decryption?",
      "options": [
        "By analyzing Initial Data Packet (IDP) TLS handshake metadata plus Sequence of Packet Lengths and Times (SPLT) telemetry with ML classifiers",
        "By brute-forcing 2048-bit RSA keys in real time on access switches",
        "By stripping TLS headers at the access switch",
        "By downgrading every HTTPS flow to plaintext HTTP port 80"
      ],
      "answer": 0,
      "because": "Cisco ETA inspects unencrypted TLS ClientHello/ServerHello metadata and packet size/timing cadence (SPLT) to spot malware behavior without decrypting payloads."
    },
    {
      "id": "q-sec2-11",
      "domain": "1.0 Security Concepts",
      "topic": "Asymmetric vs Symmetric Crypto",
      "command": "crypto key generate rsa",
      "difficulty": "core",
      "q": "Why does IPsec ESP use symmetric ciphers (AES-GCM) for bulk user data encryption while IKEv2 uses asymmetric PKI/ECDH during session setup?",
      "options": [
        "Asymmetric RSA cannot encrypt TCP packets above 64 bytes because of BGP limits",
        "Symmetric AES requires X.509 certificates for every IP packet",
        "IKEv2 runs inside ESP payload headers",
        "Symmetric AES encrypts gigabits/sec with low CPU latency, while asymmetric crypto securely authenticates peers and exchanges symmetric session keys"
      ],
      "answer": 3,
      "because": "Asymmetric cryptography solves key distribution and identity authentication; fast symmetric AEAD ciphers (AES-GCM) protect high-speed data packets."
    },
    {
      "id": "q-sec2-12",
      "domain": "1.0 Security Concepts",
      "topic": "Vulnerability Management",
      "command": "show version",
      "difficulty": "core",
      "q": "A critical CVE (CVSS 9.8) affects the HTTPS web UI (`ip http secure-server`) on perimeter IOS XE routers, and immediate firmware patching must wait 48 hours for change approval. What compensating control reduces risk immediately?",
      "options": [
        "Switch VTY lines from SSH to Telnet temporarily",
        "Enable `ip directed-broadcast` on WAN interfaces",
        "Disable `ip http server`/`ip http secure-server` on untrusted WAN interfaces or restrict access strictly to a dedicated management ACL/VRF",
        "Change the SNMPv2c community string from `public` to `public123`"
      ],
      "answer": 2,
      "because": "Reducing exposed management plane attack surface via ACL/VRF isolation or disabling unused HTTP management services mitigates exploitation before patching."
    },
    {
      "id": "q-sec2-13",
      "domain": "2.0 Network Security",
      "topic": "ASA Security Levels",
      "command": "show nameif",
      "difficulty": "core",
      "q": "On a Cisco ASA firewall without explicit interface ACLs applied, `inside` has `security-level 100`, `dmz` has `security-level 50`, and `outside` has `security-level 0`. Which traffic flows are allowed by default?",
      "options": [
        "All traffic between all interfaces is allowed until an outbound ACL is configured",
        "Higher-to-lower (`inside -> dmz`, `inside -> outside`, `dmz -> outside`) is allowed; lower-to-higher (`outside -> dmz`) and equal-level (`dmz1 -> dmz2`) are denied",
        "Lower-to-higher is allowed while higher-to-lower is blocked",
        "Only TCP traffic is stateful while ICMP bypasses all security levels"
      ],
      "answer": 1,
      "because": "Default ASA behavior permits traffic moving from strictly higher security-level to lower security-level and drops traffic going low-to-high or same-to-same."
    },
    {
      "id": "q-sec2-14",
      "domain": "2.0 Network Security",
      "topic": "ASA Object-Groups",
      "command": "object-group network",
      "difficulty": "core",
      "q": "Review the Cisco ASA object-group configuration snippet below. Why do firewall engineers structure partner policies this way?",
      "code": "object-group network APPROVED_PARTNERS\n network-object 203.0.113.0 255.255.255.240\nobject-group service PORTAL_TCP\n service-object tcp destination eq 443\naccess-list PARTNER_IN line 10 extended permit tcp object-group APPROVED_PARTNERS object-group PORTAL_SERVERS object-group PORTAL_TCP",
      "options": [
        "Grouping partner sources, server hosts, and `service-object tcp destination eq 443` lets operators maintain one modular ACE instead of duplicating rules per IP/port",
        "ASA forbids `line 10` inside extended access lists without object-groups",
        "ASA requires `permit ip` whenever `object-group service` is referenced",
        "`security-level` must be `0` on `inside` before `object-group` parses"
      ],
      "answer": 0,
      "because": "ASA object-groups centralize source/destination subnets and service definitions so one readable ACE enforces policy across all group members."
    },
    {
      "id": "q-sec2-15",
      "domain": "2.0 Network Security",
      "topic": "Snort 3 IDS vs IPS",
      "command": "Snort 3 inline IPS mode",
      "difficulty": "core",
      "q": "An engineer adds a custom Snort 3 rule with the `drop` action (SID 1000101) for an HTTP SQL-injection pattern, runs traffic, and sees alerts logged, yet the TCP/80 exploit packets still reach the backend server. Why?",
      "options": [
        "Snort 3 drops packets only when SID numbers are below 100",
        "Drop rules require disabling TCP port 443 on the server first",
        "Drop rules take effect only after the sensor reboots twice",
        "The sensor is deployed passively (for example on a SPAN port or tap, without an inline DAQ) instead of inline in IPS mode"
      ],
      "answer": 3,
      "because": "A passive sensor only sees copies of the traffic, so a `drop` rule can raise an alert but cannot stop the original packet. Blocking requires the sensor to sit inline in the forwarding path in IPS mode."
    },
    {
      "id": "q-sec2-16",
      "domain": "2.0 Network Security",
      "topic": "Snort 3 False Positives",
      "command": "Snort 3 rule tuning",
      "difficulty": "exam",
      "q": "An overnight signature update installed rule SID `1000443 (tcp 443 drop)`, breaking legitimate ERP HTTPS synchronization while inline Snort protects against SMB/445 lateral movement. What is the safest remediation?",
      "options": [
        "Switch the entire sensor back to passive IDS mode globally",
        "Unplug the inline firewall bypass cable permanently",
        "Disable, suppress, or tune only the false-positive SID 1000443 while keeping inline IPS protection active for real exploit rules",
        "Add an `allow` rule for `tcp 445` to balance the hit counters"
      ],
      "answer": 2,
      "because": "Disabling or tuning the specific noisy SID restores production HTTPS immediately without blinding the IPS against active SMB exploits."
    },
    {
      "id": "q-sec2-17",
      "domain": "2.0 Network Security",
      "topic": "IKEv2 / IPsec PSK & Steering",
      "command": "show crypto isakmp sa",
      "difficulty": "core",
      "q": "Underlay pings between HQ `198.51.100.1` and Branch `203.0.113.1` succeed, yet `Tunnel0` stays down and branch traffic never reaches HQ LAN `10.2.0.0/24`. Which two faults cause this together?",
      "options": [
        "Wrong DNS resolver IP on branch laptops AND OSPF passive-interface on Tunnel0",
        "Mismatched pre-shared key (`crypto isakmp key`) failing IKE authentication AND missing route (`ip route 10.2.0.0 255.255.255.0 Tunnel0`) steering private traffic into the tunnel",
        "Mismatched switch native VLANs on ISP routers",
        "Missing `ip http secure-server` on the branch router"
      ],
      "answer": 1,
      "because": "Site-to-site VPN forwarding requires matching tunnel parameters/authentication credentials AND a route directing interesting private traffic into `Tunnel0`."
    },
    {
      "id": "q-sec2-18",
      "domain": "2.0 Network Security",
      "topic": "PKI Root CA Rollover",
      "command": "crypto pki authenticate",
      "difficulty": "exam",
      "q": "HQ (`HQ-RootCA-v2`) and Branch (`Branch-RootCA-v2`) rotated to separate internal CAs. Both local device certificates are valid, yet mutual IKEv2 certificate auth fails simultaneously on both peers. Why?",
      "options": [
        "Neither gateway imported and authenticated the partner’s new issuing Root CA into its local trustpoint store (`trustedCAs`)",
        "PKI tunnels require identical static PSKs on every interface",
        "X.509 certificates expire after 60 seconds unless renewed via BGP",
        "Trustpoints only inspect UDP port 500 when `no crypto isakmp` is set"
      ],
      "answer": 0,
      "because": "Mutual X.509 validation requires each peer to verify its partner’s signature against an explicitly trusted Root/Issuing CA anchor (`crypto pki authenticate`)."
    },
    {
      "id": "q-sec2-19",
      "domain": "2.0 Network Security",
      "topic": "Zone-Based Policy Firewall (ZBFW)",
      "command": "zone-pair security",
      "difficulty": "exam",
      "q": "In an IOS Zone-Based Policy Firewall (ZBFW), `eth0` is in `INSIDE` and `eth1` is in `OUTSIDE`, with an un-zoned management port `eth2`. Which statement is true about inter-zone traffic by default?",
      "options": [
        "Traffic between `INSIDE` and `OUTSIDE` flows freely until an explicit `drop` class is added",
        "Traffic between two interfaces inside the SAME zone (`INSIDE -> INSIDE`) is dropped by default",
        "ZBFW uses `ip access-group` instead of `class-map type inspect`",
        "Traffic between two different zones (`INSIDE <-> OUTSIDE`) is dropped unless explicitly permitted by a `zone-pair` `service-policy type inspect`; traffic between zoned and un-zoned interfaces is ALSO blocked"
      ],
      "answer": 3,
      "because": "ZBFW allows intra-zone traffic by default, denies all inter-zone traffic lacking a `zone-pair inspect` policy, and isolates zoned ports from un-zoned ports."
    },
    {
      "id": "q-sec2-20",
      "domain": "2.0 Network Security",
      "topic": "IKEv2 NAT-Traversal (NAT-T)",
      "command": "show crypto ipsec sa",
      "difficulty": "exam",
      "q": "When an IPsec VPN router sits behind a carrier/branch NAT gateway, how does IKEv2 NAT-Traversal (NAT-T) ensure ESP traffic crosses the NAT device safely?",
      "options": [
        "Peers downgrade encryption to plaintext GRE protocol 47",
        "Peers move IKE negotiations to TCP port `443` without UDP",
        "Both peers detect NAT during IKE (`NAT-D`) and encapsulate ESP inside UDP port `4500` so PAT/NAT can track and forward encrypted flows",
        "NAT-T disables replay protection on ESP sequence numbers"
      ],
      "answer": 2,
      "because": "Raw IP protocol 50 (ESP) lacks Layer 4 ports for PAT translation; NAT-T wraps ESP inside UDP/4500 automatically when NAT is detected."
    },
    {
      "id": "q-sec2-21",
      "domain": "2.0 Network Security",
      "topic": "Secure Firewall Decryption",
      "command": "show ssl decryption",
      "difficulty": "exam",
      "q": "Why must enterprise Secure Firewall TLS Decrypt policies explicitly exclude regulated categories such as healthcare (`Health and Medicine`) and financial banking?",
      "options": [
        "Because bank servers run on TCP port 80 without TLS",
        "For legal/privacy compliance and because sensitive mobile/banking apps often enforce certificate pinning that breaks under MitM inspection",
        "Because TLS 1.3 forbids inspecting non-financial HTTP flows",
        "Because Snort 3 drops all HTTPS traffic unless financial flows are bypassed"
      ],
      "answer": 1,
      "because": "Privacy regulations and certificate-pinned client applications require targeted \"Do Not Decrypt\" rules alongside general TLS inspection."
    },
    {
      "id": "q-sec2-22",
      "domain": "2.0 Network Security",
      "topic": "IKEv1 vs IKEv2 Differences",
      "command": "crypto ikev2 proposal",
      "difficulty": "exam",
      "q": "Which statement accurately describes an operational difference between IKEv2 and legacy IKEv1?",
      "options": [
        "IKEv2 supports asymmetric authentication (e.g., hub uses certificate while spoke uses PSK), built-in EAP authentication, and fewer initial message exchanges (4 messages)",
        "IKEv2 requires Aggressive Mode 3-packet exchanges for all remote-access clients",
        "IKEv2 uses TCP port 500 instead of UDP port 500",
        "IKEv2 eliminates Phase 2 Child SAs completely"
      ],
      "answer": 0,
      "because": "IKEv2 streamlines negotiation (`IKE_SA_INIT` + `IKE_AUTH`), integrates NAT-T/DPD/EAP natively, and permits asymmetric peer auth methods."
    },
    {
      "id": "q-sec2-23",
      "domain": "2.0 Network Security",
      "topic": "Cisco FMC / Secure Firewall NAT",
      "command": "show nat detail",
      "difficulty": "exam",
      "q": "On Cisco ASA / Secure Firewall Threat Defense, in what order are NAT sections evaluated against traffic?",
      "options": [
        "Section 1: Object NAT -> Section 2: Manual NAT -> Section 3: Routing Table",
        "Static PAT runs after dynamic PAT inside Section 3 always",
        "Outbound ACLs execute before NAT lookup on ingress interfaces",
        "Section 1: Manual NAT (Twice NAT) -> Section 2: Auto NAT (Object NAT) -> Section 3: After-Auto Manual NAT"
      ],
      "answer": 3,
      "because": "ASA/FTD evaluates Manual NAT (Section 1), then Auto/Object NAT (Section 2 sorted by specificity), then After-Auto Manual NAT (Section 3)."
    },
    {
      "id": "q-sec2-24",
      "domain": "2.0 Network Security",
      "topic": "CRL & OCSP Revocation",
      "command": "revocation-check crl",
      "difficulty": "exam",
      "q": "A peer VPN certificate was compromised and revoked by the CA, yet the HQ router still accepts tunnels from it. What trustpoint setting should be verified?",
      "options": [
        "`enrollment terminal` must be switched to `preshared-key`",
        "`crypto pki export` must be run every hour manually",
        "`revocation-check crl` (or `ocsp`) must not be set to `none`, and the router must be able to reach the CDP/OCSP URL to check revocation",
        "The peer hostname must match its DNS reverse PTR record"
      ],
      "answer": 2,
      "because": "Configuring `revocation-check none` skips certificate revocation validation; active `crl` or `ocsp` checks block compromised certs before expiry."
    },
    {
      "id": "q-sec2-25",
      "domain": "2.0 Network Security",
      "topic": "FlexVPN / Virtual-Template",
      "command": "interface Virtual-Template1 type tunnel",
      "difficulty": "exam",
      "q": "In Cisco FlexVPN hub designs supporting dynamic spoke-to-spoke or remote-access IKEv2 peers, why is `interface Virtual-Template1 type tunnel` used?",
      "options": [
        "It bridges Layer 2 VLANs over MPLS pseudowires only",
        "It dynamically spawns per-session `Virtual-Access` tunnel interfaces cloned with uniform IP, routing, and protection settings for each connecting peer",
        "It replaces BGP Route Reflectors inside OSPF Area 0",
        "It forces all spokes to share the same static destination IP address"
      ],
      "answer": 1,
      "because": "FlexVPN Dynamic Virtual Tunnel Interfaces (DVTIs) clone Virtual-Template parameters on demand per authenticated IKEv2 peer."
    },
    {
      "id": "q-sec2-26",
      "domain": "2.0 Network Security",
      "topic": "ICMP & Stateful Firewalls",
      "command": "fixup protocol icmp",
      "difficulty": "core",
      "q": "An ASA has `inside` (100) and `outside` (0) configured properly. TCP web browsing works from inside to outside, yet inside `ping 198.51.100.5` receives no reply until `inspect icmp` is enabled under global `policy-map`. Why?",
      "options": [
        "By default, ASA does not track ICMP echo transactions in its stateful connection table unless `inspect icmp` is active in the MPF service policy",
        "ASA drops all outbound ICMP unless `outside` is set to `security-level 100`",
        "ICMP uses TCP port 7 which is blocked by default",
        "PAT cannot translate ICMP unless `inspect dns` is disabled"
      ],
      "answer": 0,
      "because": "Modular Policy Framework (`inspect icmp`) enables stateful inspection for ICMP echo requests/replies so returning echo-replies pass back to `inside`."
    },
    {
      "id": "q-sec2-27",
      "domain": "2.0 Network Security",
      "topic": "GETVPN Concepts",
      "command": "show crypto gdoi",
      "difficulty": "exam",
      "q": "When would a network architect select Cisco GETVPN (GDOI) over hub-and-spoke DMVPN?",
      "options": [
        "Across untrusted public Internet links requiring NAT traversal per branch",
        "To encrypt Layer 2 frames over a 10-meter access switch stack",
        "When spokes have dynamically changing public DHCP addresses behind PAT",
        "Over private MPLS/carrier Layer 3 WAN backbones where any-to-any direct IP header preservation (no overlay tunnel headers) and single group keys are desired"
      ],
      "answer": 3,
      "because": "GETVPN preserves original source/destination IP headers (Tunnel Header Preservation) using shared GDOI TEK/KEK keys—built for private MPLS/WAN overlays."
    },
    {
      "id": "q-sec2-28",
      "domain": "2.0 Network Security",
      "topic": "Snort 3 Rule Anatomy",
      "command": "Snort 3 rule syntax",
      "difficulty": "core",
      "q": "In Snort 3 rule syntax, which two header/option fields uniquely identify a custom signature and decide whether matching traffic is logged only or dropped inline?",
      "options": [
        "BGP `asn` and `route-target` options",
        "`nameif` and `security-level` keywords",
        "Action (`alert` vs `drop`/`block`) in the rule header and `sid` (Snort ID >= 1,000,000 for local rules) in rule options",
        "`wildcard-mask` and `ospf-area` tokens"
      ],
      "answer": 2,
      "because": "Custom local Snort signatures use unique `sid` >= 1,000,000 and an action (`alert`, `drop`, `reject`, `pass`) governing inline enforcement."
    },
    {
      "id": "q-sec2-29",
      "domain": "2.0 Network Security",
      "topic": "AAA Command Accounting",
      "command": "aaa accounting commands",
      "difficulty": "core",
      "q": "A post-incident forensic audit shows who logged into the firewall, but NOT which `configure terminal` commands were typed. Which IOS AAA line was missing?",
      "options": [
        "`aaa authentication login default local`",
        "`aaa accounting commands 15 default start-stop group tacacs+`",
        "`aaa authorization exec default none`",
        "`username admin privilege 1`"
      ],
      "answer": 1,
      "because": "`aaa accounting commands <priv> default start-stop group tacacs+` records every executed configuration command to the TACACS+ server."
    },
    {
      "id": "q-sec2-30",
      "domain": "2.0 Network Security",
      "topic": "Anti-Spoofing & Bogons",
      "command": "ip verify unicast",
      "difficulty": "exam",
      "q": "When applying `ip verify unicast source reachable-via rx` on an Internet edge interface facing a default route, why can `allow-default` defeat strict anti-spoofing?",
      "options": [
        "Because every spoofed source IP matches `0.0.0.0/0` exiting that same ISP uplink, allowing spoofed packets to pass the FIB check",
        "Because `allow-default` forces uRPF to inspect destination MAC addresses instead of IPs",
        "Because `rx` drops BGP TCP/179 keepalives whenever a default route exists",
        "Because `allow-default` converts IPv4 packets into IPv6"
      ],
      "answer": 0,
      "because": "If `0.0.0.0/0` points out the checked interface and `allow-default` is enabled, even bogon/spoofed IPs find a matching FIB entry via that interface."
    },
    {
      "id": "q-sec2-31",
      "domain": "3.0 Cloud Security",
      "topic": "Cloud DMZ Static PAT",
      "command": "nat (inside,outside) static interface",
      "difficulty": "core",
      "q": "Inspect the ASA cloud-edge configuration below. What two requirements must hold so Internet clients reach backend workload `10.20.0.10` ONLY on HTTPS (`443`) while SSH (`22`) stays blocked?",
      "code": "access-list OUTSIDE_IN extended permit tcp any host 10.20.0.10 eq 443\naccess-group OUTSIDE_IN in interface outside\nobject network CLOUD-API\n host 10.20.0.10\n nat (inside,outside) static interface service tcp 443 443",
      "options": [
        "Only `OUTSIDE_IN` ACL is needed; PAT happens automatically across `nameif outside`",
        "`outside` must be configured with `security-level 100`",
        "Static NAT without `service tcp 443 443` blocks port 22 automatically",
        "The inbound `OUTSIDE_IN` ACL must permit only TCP/443 (implicit deny drops 22/80) AND `object network` static PAT maps public port 443 to `10.20.0.10:443`"
      ],
      "answer": 3,
      "because": "Since ASA 8.3, NAT un-translates the destination before the ACL check, so the inbound ACL must reference the real address (10.20.0.10), not the mapped public address. Combining that least-privilege ACL with a single-port static PAT means management ports are neither translated nor permitted."
    },
    {
      "id": "q-sec2-32",
      "domain": "3.0 Cloud Security",
      "topic": "Hybrid BGP Route Leaks",
      "command": "ip prefix-list CLOUD-OUT",
      "difficulty": "exam",
      "q": "A hybrid-cloud gateway advertises `10.10.0.0/24` (internal workload subnet) alongside public `198.51.100.0/24` over eBGP to cloud transit AS 64500. How should the engineer stop the RFC 1918 leak?",
      "options": [
        "Delete the `10.10.0.1` IP address from the internal workload gateway interface",
        "Configure `neighbor <peer> send-community` without any prefix-list",
        "Create an outbound prefix-list permitting `198.51.100.0/24` and denying `10.10.0.0/24`, attach `neighbor <peer> prefix-list CLOUD-OUT out`, and enforce matching inbound filtering on the transit peer",
        "Enable `no auto-summary` under `router ospf 1`"
      ],
      "answer": 2,
      "because": "Explicit outbound and inbound BGP prefix-lists prevent private RFC 1918 NLRI leaks and unintended transit between private datacenters and cloud backbones."
    },
    {
      "id": "q-sec2-33",
      "domain": "3.0 Cloud Security",
      "topic": "Shared Responsibility Model",
      "command": "aws ec2 authorize-security-group-ingress",
      "difficulty": "core",
      "q": "In the Cloud Shared Responsibility Model for IaaS (e.g., virtual machines / VPCs), who is responsible for guest OS patching, firewall/security-group rules, and identity IAM permissions?",
      "options": [
        "The cloud provider manages guest OS patching and SSH ACLs automatically on all IaaS VMs",
        "The customer, while the cloud provider secures physical datacenters, hardware, and the underlying hypervisor/fabric",
        "The customer is responsible for physical cabling inside the cloud provider datacenter",
        "Nobody patches guest OSes in IaaS because VPC NAT blocks all CVEs"
      ],
      "answer": 1,
      "because": "Under IaaS, the provider handles security OF the cloud (physical/hypervisor), whereas the customer owns security IN the cloud (OS, apps, IAM, network ACLs, data)."
    },
    {
      "id": "q-sec2-34",
      "domain": "3.0 Cloud Security",
      "topic": "Cloud Edge DNAT & WAN SSH",
      "command": "ip nat inside source static tcp",
      "difficulty": "exam",
      "q": "An IOS cloud edge firewall forwards external VIP `198.51.100.10:443` (`eth1` outside) to DMZ `10.110.1.10:443` (`eth0` inside). Public HTTPS times out while scanners hit DMZ port 22. Which IOS config fixes both?",
      "options": [
        "Mark `eth0` `ip nat inside` & `eth1` `ip nat outside`, configure `ip nat inside source static tcp 10.110.1.10 443 interface eth1 443`, and update `CLOUD-EDGE` in on `eth1` to permit 443 while denying 22",
        "Remove `ip nat outside` from `eth1` so all traffic enters DMZ transparently",
        "Use `ip nat inside source list 1 interface eth1 overload` without static TCP forwarding",
        "Enable Telnet on `eth1` to verify port 443 reachability"
      ],
      "answer": 0,
      "because": "IOS static port-forwarding NAT publishes only the intended service port while edge ingress ACLs drop exposed administrative ports from WAN."
    },
    {
      "id": "q-sec2-35",
      "domain": "3.0 Cloud Security",
      "topic": "DevSecOps & CI/CD Security",
      "command": "git diff",
      "difficulty": "exam",
      "q": "Why must cloud/automation pipelines incorporate Secrets Scanning and Infrastructure-as-Code (IaC) policy checks before `terraform apply`?",
      "options": [
        "To convert Terraform HCL files into Cisco IOS startup-config automatically",
        "To replace HTTPS TLS certificates on S3 buckets with SNMPv2c strings",
        "To allow root IAM access keys inside public Git repositories safely",
        "To catch leaked API keys, open `0.0.0.0/0` security groups, and unencrypted storage buckets BEFORE vulnerable cloud infrastructure is provisioned"
      ],
      "answer": 3,
      "because": "Shifting security left catches hardcoded secrets and misconfigured cloud ingress rules in pull requests prior to deployment."
    },
    {
      "id": "q-sec2-36",
      "domain": "3.0 Cloud Security",
      "topic": "Container & Microservices Security",
      "command": "kubectl get networkpolicy",
      "difficulty": "exam",
      "q": "In Kubernetes / cloud-native workloads, why are CNI NetworkPolicies deployed alongside perimeter cloud firewalls?",
      "options": [
        "NetworkPolicies encrypt BGP sessions between AWS Direct Connect and corporate routers",
        "Perimeter firewalls block pods from resolving ClusterIP DNS unless NetworkPolicies disable DNS",
        "Perimeter firewalls only see north-south ingress/egress, whereas NetworkPolicies enforce zero-trust east-west segmentation between pods inside the cluster",
        "Kubernetes pods share one MAC address so L3 IPs cannot be filtered"
      ],
      "answer": 2,
      "because": "Without pod-level NetworkPolicies, all pods within a cluster typically reach each other freely once inside the perimeter firewall."
    },
    {
      "id": "q-sec2-37",
      "domain": "3.0 Cloud Security",
      "topic": "CASB (API vs Proxy Mode)",
      "command": "show policy-map",
      "difficulty": "core",
      "q": "Compare API-driven CASB integration vs inline reverse/forward-proxy CASB for securing SaaS applications like Microsoft 365 or Salesforce:",
      "options": [
        "API mode blocks TCP/443 packets at Layer 2 switches while proxy mode edits BGP routes",
        "API mode inspects data at rest retroactively and applies DLP quarantine across unmanaged devices, while inline proxy blocks risky uploads/downloads in real time",
        "Inline proxy requires full administrative access to every employee’s personal SaaS tenant",
        "API mode only supports FTP port 21 transfers"
      ],
      "answer": 1,
      "because": "API mode hooks directly into SaaS tenants (scanning at-rest files and sharing permissions); inline proxy inspects live sessions in transit."
    },
    {
      "id": "q-sec2-38",
      "domain": "3.0 Cloud Security",
      "topic": "VPC Security Groups vs NACLs",
      "command": "show access-lists",
      "difficulty": "core",
      "q": "In public cloud VPC networking (e.g., AWS), how do Security Groups differ from Network ACLs (NACLs)?",
      "options": [
        "Security Groups are stateful and allow rules only (attached to ENIs/instances), whereas NACLs are stateless and evaluate ordered Allow/Deny rules at the subnet boundary",
        "Security Groups are stateless at the subnet edge while NACLs are stateful per VM",
        "NACLs ignore return ephemeral port traffic (`1024-65535`) automatically",
        "Security Groups operate at BGP AS boundaries while NACLs run OSPF"
      ],
      "answer": 0,
      "because": "Because NACLs are stateless, explicit outbound/inbound rules must allow return ephemeral TCP ports, unlike stateful Security Groups."
    },
    {
      "id": "q-sec2-39",
      "domain": "3.0 Cloud Security",
      "topic": "Cloud Identity & IAM",
      "command": "aws sts get-caller-identity",
      "difficulty": "core",
      "q": "Why should workloads running inside cloud VMs use short-lived IAM Instance Roles / Workload Identity Federation instead of long-lived static API key pairs?",
      "options": [
        "Static API keys cannot authenticate over HTTPS port 443",
        "IAM Roles disable firewall rules on the VPC edge",
        "Instance Roles embed private RSA keys inside DNS TXT records",
        "Short-lived STS tokens rotate automatically and remain scoped to that workload, preventing permanent credential theft from config files"
      ],
      "answer": 3,
      "because": "Ephemeral metadata-issued role tokens eliminate static credential sprawl on disk and limit blast radius if leaked."
    },
    {
      "id": "q-sec2-40",
      "domain": "3.0 Cloud Security",
      "topic": "OAuth 2.0 / OIDC Federation",
      "command": "curl -H \"Authorization: Bearer ...\"",
      "difficulty": "exam",
      "q": "In modern SSO architectures (SAML 2.0 / OIDC), which entity issues the signed identity assertion or ID token after validating user MFA?",
      "options": [
        "The Service Provider issues the IdP password directly in plaintext URL parameters",
        "The recursive DNS resolver signs the OAuth token",
        "The Identity Provider (IdP, e.g., Duo / Okta / Entra ID) signs the assertion trusted by the Service Provider (SP)",
        "The L2 access switch issues SAML assertions over EAPoL"
      ],
      "answer": 2,
      "because": "The IdP authenticates the user (plus MFA) and returns a cryptographically signed SAML assertion or OIDC JWT to the relying Service Provider."
    },
    {
      "id": "q-sec2-41",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "DNS Layer Security",
      "command": "resolvectl dns",
      "difficulty": "core",
      "q": "Branch client `h1` resolves `swg.sse.local` via stale IP `10.10.20.99` instead of Umbrella/SSE resolver `10.10.20.53`, and cleartext HTTP/80 still traverses edge `r1`. Why are both DNS security and HTTPS egress ACLs enforced together?",
      "options": [
        "Blocking TCP/80 forces DNS queries over BGP AS 65000",
        "DNS security blocks C2/phishing domains BEFORE a TCP handshake starts, while egress policy stops plaintext HTTP from bypassing encrypted SWG/TLS inspection",
        "SSE DNS resolvers encrypt Ethernet LAN frames between switches",
        "Allowing TCP/80 improves TLS decryption accuracy"
      ],
      "answer": 1,
      "because": "SSE combines pre-connection recursive DNS enforcement with Secure Web Gateway TLS/HTTPS web policy."
    },
    {
      "id": "q-sec2-42",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "Secure Web Gateway (SWG)",
      "command": "show running-config | include http",
      "difficulty": "exam",
      "q": "How can an organization steer remote laptop HTTP/HTTPS traffic cleanly through a cloud Secure Web Gateway (Cisco Secure Access / Umbrella SIG) without hair-pinning traffic back to HQ?",
      "options": [
        "Using IPsec/GRE tunnels from branch routers OR an endpoint roaming client / PAC forwarding traffic directly to the nearest SSE cloud PoP",
        "Requiring every remote laptop to run OSPF Area 0 over cellular hotspots",
        "Configuring static NAT on home routers back to HQ ASA",
        "Disabling DNS resolution on remote endpoints"
      ],
      "answer": 0,
      "because": "SSE PoPs inspect web/cloud traffic close to the user via branch IPsec tunnels or lightweight endpoint steering agents, avoiding HQ backhaul."
    },
    {
      "id": "q-sec2-43",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "ZTNA vs Traditional VPN",
      "command": "show vpn-sessiondb",
      "difficulty": "exam",
      "q": "What security advantage does clientless/brokered ZTNA offer over a traditional full-subnet remote-access VPN for contractors accessing one internal web app?",
      "options": [
        "Traditional VPN restricts users to TCP/443 while ZTNA assigns an unrestricted /16 LAN route",
        "ZTNA transmits credentials in plaintext over Telnet port 23",
        "Traditional VPN validates continuous device posture on every HTTP GET request automatically",
        "ZTNA proxies access strictly to that single authorized application after identity/posture verification, hiding the rest of the internal network from scanning"
      ],
      "answer": 3,
      "because": "ZTNA brokers per-application access through identity/posture checks without placing the contractor directly onto the internal L3 network."
    },
    {
      "id": "q-sec2-44",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "Split Tunnel Risk",
      "command": "split-tunnel-policy",
      "difficulty": "core",
      "q": "Why can enabling unrestricted VPN `split-tunnel-all` WITHOUT cloud SWG/DNS protection introduce enterprise risk on remote endpoints?",
      "options": [
        "Split tunneling doubles the MTU of IPsec ESP packets above 1500 bytes",
        "Split tunneling breaks IPv4 ARP on the laptop Wi-Fi interface",
        "Direct Internet traffic bypasses corporate firewall, IPS, and web filtering controls, exposing the dual-homed laptop as a pivot bridge into the corporate VPN",
        "Full tunneling drops local home printer traffic inside IKE Phase 1"
      ],
      "answer": 2,
      "because": "Uninspected direct-to-Internet traffic can pull malware onto an endpoint holding a live VPN tunnel to corporate servers unless SSE/SWG shields Internet egress."
    },
    {
      "id": "q-sec2-45",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "Umbrella Intelligent Proxy",
      "command": "dig",
      "difficulty": "exam",
      "q": "In Cisco Umbrella DNS security, what happens when a user queries a \"gray\" / newly observed suspicious domain rather than a confirmed malicious or benign domain?",
      "options": [
        "Umbrella replies `NXDOMAIN` to every uncategorized domain immediately",
        "Umbrella returns the IP of the cloud Intelligent Proxy so only risky HTTP/HTTPS URLs undergo deeper URL/file inspection without proxying all trusted Internet traffic",
        "Umbrella forwards the query to public `8.8.8.8` without logging",
        "Umbrella switches the client to an MPLS L3VPN VRF"
      ],
      "answer": 1,
      "because": "Selective routing via the Intelligent Proxy gives deep inspection for uncertain/gray domains while keeping known benign traffic fast."
    },
    {
      "id": "q-sec2-46",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "Data Loss Prevention (DLP)",
      "command": "show threat-defense policy",
      "difficulty": "exam",
      "q": "Where does an SSE platform enforce Real-Time Inline DLP vs SaaS API DLP?",
      "options": [
        "Inline DLP inspects SWG/CASB HTTP POST uploads in transit; API DLP scans existing files and public sharing links stored inside sanctioned cloud apps",
        "Inline DLP inspects SNMPv3 MIBs while API DLP blocks ARP requests",
        "API DLP requires installing hardware taps on SaaS provider datacenters",
        "Inline DLP only matches source MAC addresses"
      ],
      "answer": 0,
      "because": "Combining inline SWG inspection (stopping unsanctioned uploads in motion) with API DLP (remediating shared files at rest) closes both leakage paths."
    },
    {
      "id": "q-sec2-47",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "Email Security (DMARC/SPF/DKIM)",
      "command": "dig txt _dmarc.corp.example",
      "difficulty": "core",
      "q": "Which email authentication trio prevents attackers from spoofing your organization’s domain in phishing campaigns?",
      "options": [
        "SNMPv3, NetFlow v9, and TACACS+",
        "WPA3-Enterprise, 802.1X, and DAI",
        "BFD, LACP, and RSPAN",
        "SPF (authorized sending IPs), DKIM (cryptographic header/body signature), and DMARC (alignment + reject/quarantine policy)"
      ],
      "answer": 3,
      "because": "DMARC validates domain alignment against SPF and/or DKIM and instructs receiving mail servers to quarantine or reject forged emails."
    },
    {
      "id": "q-sec2-48",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "Remote Browser Isolation (RBI)",
      "command": "show policy-map",
      "difficulty": "exam",
      "q": "When an employee clicks a risky uncategorized web link permitted for business lookup, how does Remote Browser Isolation (RBI) protect the endpoint?",
      "options": [
        "RBI disables HTTPS encryption so the switch ASIC parses JavaScript directly",
        "RBI places the laptop into quarantine VLAN 99 permanently",
        "Active web code (JavaScript/DOM/downloads) executes inside a disposable cloud container and streams safe rendered pixels/DOM elements to the user browser",
        "RBI strips all DNS records except AAAA records"
      ],
      "answer": 2,
      "because": "RBI decouples untrusted web execution from the local browser/OS, neutralizing zero-day drive-by exploits and malicious scripts."
    },
    {
      "id": "q-sec2-49",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "Cloud Firewall & SaaS Control",
      "command": "show access-lists",
      "difficulty": "core",
      "q": "Why does a legacy port-based firewall rule (`permit tcp any any eq 443`) fail to control modern SaaS/Shadow IT usage?",
      "options": [
        "Legacy firewalls block TCP/443 automatically when NAT is enabled",
        "Nearly all approved apps, personal file-sharing, and C2 channels share TCP/443 HTTPS, requiring L7 AppID/CASB/SWG inspection rather than port filtering alone",
        "HTTPS apps change their destination port to UDP/53 after 30 seconds",
        "Port 443 bypasses Layer 3 routing tables"
      ],
      "answer": 1,
      "because": "Application-aware visibility (SNI/TLS/CASB) is required to distinguish sanctioned enterprise SaaS from personal storage or tunneling on port 443."
    },
    {
      "id": "q-sec2-50",
      "domain": "4.0 Secure Service Edge (SSE)",
      "topic": "SSE Telemetry & Risk Scoring",
      "command": "logging host",
      "difficulty": "core",
      "q": "If SSE logs reveal high-volume uploads from an executive laptop to a newly registered personal cloud domain at 03:00 AM, which integrated control reduces blast radius fastest?",
      "options": [
        "Correlate SSE + Identity/EDR telemetry in XDR to revoke active SSO tokens, block the destination domain globally via DNS/SWG, and isolate the host",
        "Wait 30 days for the quarterly static ACL review cycle",
        "Turn off syslog export to save SIEM disk space",
        "Change the corporate SSID name across branch APs"
      ],
      "answer": 0,
      "because": "Automated XDR/SSE correlation pairs session revocation, domain-wide DNS/SWG blocking, and endpoint containment before full exfiltration completes."
    },
    {
      "id": "q-sec2-51",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "Lateral SMB Containment",
      "command": "Snort 3 drop rule (TCP 445)",
      "difficulty": "core",
      "q": "During an active ransomware outbreak spreading laterally via SMB (`TCP/445`), an engineer clears port-security err-disable on a remediated host, adds a Snort 3 drop rule for `tcp 445` in `ips` mode, and forwards `logging host` to SIEM. Why keep `TCP/445` blocked inline even after host cleanup?",
      "options": [
        "Because HTTPS (`443`) cannot establish until SMB (`445`) is dropped",
        "Because SIEM syslog collectors listen on TCP port 445",
        "Because port-security sticky MACs expire whenever SMB runs",
        "Preventive inline IPS on `tcp 445` stops any remaining unpatched or re-infected endpoint from propagating laterally while SIEM records blocked attempts"
      ],
      "answer": 3,
      "because": "Combining host remediation, inline east-west IPS blocking of lateral exploit ports, and centralized telemetry breaks propagation chains reliably."
    },
    {
      "id": "q-sec2-52",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "EDR vs Traditional AV",
      "command": "show endpoints",
      "difficulty": "core",
      "q": "Why can \"fileless\" PowerShell/WMI living-off-the-land attacks bypass signature-only legacy antivirus, and how does EDR (e.g., Cisco Secure Endpoint) detect them?",
      "options": [
        "EDR disables PowerShell TCP/443 sockets on the switch port",
        "Legacy AV runs only on Linux servers while EDR inspects ARP tables",
        "Legacy AV scans static files on disk, whereas EDR continuously records process trees, memory injections, command-line arguments, and behavioral indicators in real time",
        "EDR prevents users from opening any web browser"
      ],
      "answer": 2,
      "because": "Behavioral EDR monitors parent-child process spawning (e.g., `winword.exe -> powershell.exe -enc`), memory tampering, and registry persistence regardless of on-disk signatures."
    },
    {
      "id": "q-sec2-53",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "Endpoint Posture Assessment",
      "command": "show authentication sessions interface",
      "difficulty": "exam",
      "q": "Before granting a corporate laptop full access via ISE 802.1X or Secure Client VPN to Finance servers, what does Posture Assessment validate?",
      "options": [
        "Only that the user entered a 6-character local password",
        "Endpoint compliance criteria—active EDR/AV, up-to-date OS patches, full-disk encryption, and valid corporate certificate—before switching from quarantine to authorized access",
        "Only that the switch link negotiated 1000Mbps full-duplex",
        "Whether Telnet TCP/23 is open on the laptop"
      ],
      "answer": 1,
      "because": "Posture agents report endpoint security hygiene to ISE/VPN headends, triggering CoA to upgrade or restrict network access dynamically."
    },
    {
      "id": "q-sec2-54",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "Host-Based Microsegmentation",
      "command": "iptables -L -n -v",
      "difficulty": "core",
      "q": "Why do server security baselines pair host-based firewalls (`nftables`/`iptables`/Windows Firewall) with switch VLANs?",
      "options": [
        "VLANs group servers sharing a common subnet, while host-based firewalls stop infected peers inside the SAME VLAN/subnet from attacking each other laterally",
        "Host firewalls replace ARP resolution across L2 switches",
        "Switch VLANs encrypt intra-VLAN SMB frames by default",
        "Host firewalls allow external scanners to bypass perimeter ASAs"
      ],
      "answer": 0,
      "because": "Devices in the same VLAN switch directly at Layer 2 without crossing an L3 router ACL; host firewalls enforce same-subnet isolation."
    },
    {
      "id": "q-sec2-55",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "XDR Cross-Domain Correlation",
      "command": "show alerts",
      "difficulty": "exam",
      "q": "How does XDR (Extended Detection and Response) accelerate SOC triage compared to isolated single-tool alerts?",
      "options": [
        "XDR replaces all network switches with SaaS load balancers",
        "XDR deletes duplicate firewall logs before sending them to SIEM",
        "XDR operates exclusively inside local BIOS firmware",
        "XDR correlates telemetry across Email, Endpoint, Network/Firewall, and Identity into one unified incident timeline with automated containment playbooks"
      ],
      "answer": 3,
      "because": "By stitching phishing email delivery, endpoint process execution, and network C2 beacons together, XDR exposes the full attack story immediately."
    },
    {
      "id": "q-sec2-56",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "Multifactor Authentication Fatigue",
      "command": "show aaa sessions",
      "difficulty": "exam",
      "q": "Attackers who steal a password sometimes flood the victim’s phone with push notifications (\"MFA push bombing\"). Which Duo/MFA control prevents this?",
      "options": [
        "Lowering password complexity to 6 characters",
        "Switching authentication back to PAP cleartext",
        "Number-matching Verified Push or phishing-resistant FIDO2/WebAuthn tokens requiring active user interaction with a displayed code",
        "Allowing unlimited failed logins before lockout"
      ],
      "answer": 2,
      "because": "Verified Push (number matching) and FIDO2 hardware keys stop accidental blind-tap approvals and protect against AiTM phishing."
    },
    {
      "id": "q-sec2-57",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "Port-Security Err-Disable",
      "command": "show port-security interface",
      "difficulty": "core",
      "q": "An access switchport (`p1`) entered `err-disabled` after an unauthorized hub was plugged in. After removing the rogue hub, what CLI sequence cleanly restores `p1` without erasing sticky MAC bindings?",
      "options": [
        "Delete VLAN 10 from the global switch database",
        "Under `interface p1`, issue `shutdown` followed by `no shutdown` (or rely on configured `errdisable recovery`)",
        "Run `no switchport port-security` permanently so future violations pass",
        "Reboot the core router `r1`"
      ],
      "answer": 1,
      "because": "Toggling `shutdown` / `no shutdown` (after verifying rogue hardware removal) clears an `err-disabled` port state cleanly while preserving security policy."
    },
    {
      "id": "q-sec2-58",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "Ransomware Isolation Response",
      "command": "clear authentication sessions",
      "difficulty": "exam",
      "q": "An EDR console flags active file encryption on host `ws-42`. What is the immediate priority containment action?",
      "options": [
        "Enable EDR Host Isolation (blocking all network sockets except management channel to EDR cloud) and quarantine the switchport via ISE CoA/shutdown without powering off memory prematurely if forensics are needed",
        "Immediately reformat the disk before capturing volatile indicators",
        "Add `ws-42` to the trusted DHCP snooping uplink list",
        "Disable Syslog forwarding to reduce SIEM alert noise"
      ],
      "answer": 0,
      "because": "Network isolation halts lateral spread and C2 control instantaneously while keeping volatile forensic artifacts alive for investigation."
    },
    {
      "id": "q-sec2-59",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "DNS-over-HTTPS (DoH) Blind Spot",
      "command": "show access-lists",
      "difficulty": "exam",
      "q": "Why can browser-enabled DNS-over-HTTPS (DoH) bypass enterprise Umbrella DNS security on managed endpoints, and how do teams address it?",
      "options": [
        "DoH uses UDP port 53 in plaintext so standard ACLs already block it",
        "DoH automatically sends copies of every query to Cisco ISE over RADIUS",
        "Disabling IPv6 completely blocks DoH over IPv4",
        "DoH hides DNS queries inside standard port 443 connections to third-party resolvers; block known DoH resolver IPs/domains and enforce enterprise policy disabling unmanaged browser DoH"
      ],
      "answer": 3,
      "because": "Because DoH uses HTTPS/443, organizations use Canary domains, Group Policy/MDM, and SWG/Firewall blocks on public DoH endpoints to retain DNS visibility."
    },
    {
      "id": "q-sec2-60",
      "domain": "5.0 Endpoint Protection and Detection",
      "topic": "Endpoint Patch vs Virtual Patching",
      "command": "Snort 3 inline IPS mode",
      "difficulty": "core",
      "q": "What does \"virtual patching\" using an IPS (like Snort 3) accomplish on legacy medical or OT systems that cannot immediately accept OS vendor patches?",
      "options": [
        "The IPS compiles kernel updates and pushes them over SMB/445",
        "The IPS rewrites endpoint BIOS settings over DHCP Option 150",
        "Inline IPS signatures inspect and drop network exploit payloads targeting that vulnerability in transit without modifying the fragile endpoint OS",
        "Virtual patching eliminates all need for physical VLAN segmentation"
      ],
      "answer": 2,
      "because": "IPS virtual patching buys safe maintenance time by blocking known network exploit vectors upstream of unpatchable hosts."
    },
    {
      "id": "q-sec2-61",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "NAC VLAN Micro-Segmentation",
      "command": "switchport access vlan",
      "difficulty": "core",
      "q": "Compliant workstation `h1` was quarantined in VLAN 99 alongside guest devices, while corporate VLAN 20 was pruned from the inter-switch trunk. What two switch changes restore corporate access while preserving guest isolation?",
      "options": [
        "Move both `h1` and `guest` into VLAN 1 and disable trunking",
        "Assign `h1`’s access port to VLAN 20 (leaving guest in VLAN 99) AND permit VLAN 20 alongside 99 on `switchport trunk allowed vlan`",
        "Delete VLAN 99 so guest traffic switches onto VLAN 20",
        "Enable `ip split-horizon` on the access switch trunk"
      ],
      "answer": 1,
      "because": "Keeping untrusted guests in restricted VLAN 99 while returning compliant `h1` to VLAN 20 and allowing VLAN 20 on trunks restores segmented access."
    },
    {
      "id": "q-sec2-62",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "802.1X EAPoL Flow",
      "command": "show dot1x all",
      "difficulty": "exam",
      "q": "In IEEE 802.1X Port-Based Network Access Control, which device acts as the Authenticator and translates Layer 2 EAPoL frames into RADIUS packets toward Cisco ISE?",
      "options": [
        "The Network Access Device (access switch or WLC)",
        "The endpoint laptop (Supplicant)",
        "The core BGP route reflector",
        "The backend Active Directory domain controller"
      ],
      "answer": 0,
      "because": "The Supplicant (endpoint) speaks EAPoL to the Authenticator (switch/WLC), which relays EAP inside RADIUS (UDP 1812/1813) to the Authentication Server (ISE)."
    },
    {
      "id": "q-sec2-63",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "ISE CoA (Change of Authorization)",
      "command": "aaa server radius dynamic-author",
      "difficulty": "exam",
      "q": "An already-connected endpoint turns non-compliant mid-session (EDR stopped). Which protocol mechanism lets Cisco ISE dynamically push a quarantine dACL or bounce the port immediately without waiting for re-auth timers?",
      "options": [
        "SNMPv1 community string `public` read-only GET",
        "802.1Q DTP trunk renegotiation",
        "OSPF Type-3 Summary LSA refresh",
        "RADIUS Change of Authorization (CoA, UDP port `1700` or `3799` via `aaa server radius dynamic-author`)"
      ],
      "answer": 3,
      "because": "RADIUS CoA allows ISE to update authorization attributes, push a quarantine dACL/SGT, or reinitialize a live session immediately upon posture/threat change."
    },
    {
      "id": "q-sec2-64",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "MAB (MAC Authentication Bypass)",
      "command": "authentication order dot1x mab",
      "difficulty": "core",
      "q": "Why do access switches configure `authentication order dot1x mab` with `mab` second on printer/badge-reader ports?",
      "options": [
        "MAB encrypts Ethernet frames using 256-bit AES keys",
        "MAB blocks 802.1X laptops from authenticating with certificates",
        "Switches attempt stronger cryptographic 802.1X first; only if the headless device fails to respond to EAPoL does the switch fall back to MAB using the endpoint MAC address",
        "Running MAB first disables RADIUS accounting"
      ],
      "answer": 2,
      "because": "Trying 802.1X before MAB ensures supplicant-capable devices use full cryptographic auth while headless IoT devices fall back to profiled MAB."
    },
    {
      "id": "q-sec2-65",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "Downloadable ACLs (dACL)",
      "command": "ip device tracking",
      "difficulty": "exam",
      "q": "Why must IP Device Tracking (SISF / `device-tracking`) be operational on Catalyst access switches when Cisco ISE pushes per-user Downloadable ACLs (dACLs)?",
      "options": [
        "Because dACLs only inspect Layer 2 MAC addresses in CAM tables",
        "Because dACLs are compiled dynamically per user onto the port using the endpoint’s learned IP address; without IP binding tracking, dACL installation fails",
        "Because IP Device Tracking turns off DHCP Snooping automatically",
        "Because RADIUS CoA runs over TCP port 443"
      ],
      "answer": 1,
      "because": "A dACL downloaded from ISE substitutes `any` source with the host’s tracked IP address tracked via SISF/ARP/DHCP snooping."
    },
    {
      "id": "q-sec2-66",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "Flow Telemetry & Compliance Audit",
      "command": "Flow log review",
      "difficulty": "core",
      "q": "During a compliance audit, why must operators capture live permitted (`443`) and denied (`23`) test probes in flow or connection logs and SOC syslog, rather than showing the `show access-lists` configuration alone?",
      "options": [
        "Runtime flow logs prove packets actually traversed the enforcement interface and hit permit/deny rules rather than sitting on an unattached or overridden ACL",
        "ACLs only become active after the flow log has been viewed once",
        "`show access-lists` hides sequence numbers below 100",
        "Syslog automatically disables Telnet ports without an ACL"
      ],
      "answer": 0,
      "because": "Live connection/flow logs verify runtime enforcement (`FORWARD` vs `DENY`) on actual packet paths and preserve immutable audit proof at the SOC."
    },
    {
      "id": "q-sec2-67",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "Cisco TrustSec (SXP & Inline SGT)",
      "command": "cts sxp enable",
      "difficulty": "exam",
      "q": "A core switch cannot parse inline CMD Security Group Tag (SGT) Ethernet headers on an intermediate legacy WAN link. Which Cisco TrustSec protocol propagates IP-to-SGT mappings over TCP (`64999`) around non-TrustSec hops?",
      "options": [
        "LDP (Label Distribution Protocol)",
        "PAGP (Port Aggregation Protocol)",
        "HSRP (Hot Standby Router Protocol)",
        "SXP (Security Group Tag Exchange Protocol)"
      ],
      "answer": 3,
      "because": "SXP transports IP-to-SGT binding tables across switches/firewalls where inline L2 SGT tagging is not supported in hardware."
    },
    {
      "id": "q-sec2-68",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "802.1AE MACsec Switch-to-Host vs Switch-to-Switch",
      "command": "cts manual",
      "difficulty": "exam",
      "q": "On a Campus Switch-to-Switch uplink encrypted with 802.1AE MACsec (`mka`), which protocol negotiates cipher suites and rotates SAK session keys between peer switches?",
      "options": [
        "IKEv2 UDP/500",
        "CDP version 2",
        "MKA (MACsec Key Agreement, running over EAPoL)",
        "TACACS+ over TCP/49"
      ],
      "answer": 2,
      "because": "MKA operates at Layer 2 using Pre-Shared Key (CKN/CAK) or 802.1X-derived keys to establish and rekey MACsec Encryption Keys (SAKs)."
    },
    {
      "id": "q-sec2-69",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "pxGrid Ecosystem Integration",
      "command": "show pxgrid status",
      "difficulty": "exam",
      "q": "What role does Cisco pxGrid serve inside a security enforcement ecosystem connecting ISE, Secure Firewall (FMC), and Stealthwatch/Secure Network Analytics?",
      "options": [
        "A Layer 2 spanning-tree replacement protocol for access switches",
        "A unified publish/subscribe context broker sharing real-time identity, SGT, posture, and threat intelligence so firewalls enforce user/group policies and trigger quarantine",
        "An IGP routing protocol replacing OSPF inside VRFs",
        "A CLI macro tool for editing `line vty 0 4` passwords"
      ],
      "answer": 1,
      "because": "pxGrid shares rich session context (user, IP, AD group, SGT, MAC, posture) from ISE to firewalls and analytics tools and enables Rapid Threat Containment."
    },
    {
      "id": "q-sec2-70",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "Multi-Auth vs Multi-Domain",
      "command": "authentication host-mode",
      "difficulty": "core",
      "q": "An IP phone and a corporate PC share one Catalyst switchport (`switchport voice vlan 50`, `access vlan 10`). Which `authentication host-mode` permits ONE device in the voice domain and ONE device in the data domain while blocking daisy-chained PCs?",
      "options": [
        "`authentication host-mode multi-domain`",
        "`authentication host-mode single-host`",
        "`authentication host-mode multi-host`",
        "`authentication host-mode open`"
      ],
      "answer": 0,
      "because": "`multi-domain` enforces independent authentication for exactly one MAC in the voice VLAN and one MAC in the data VLAN; `multi-host` opens the port to any MAC after the first succeeds."
    },
    {
      "id": "q-sec2-71",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "802.1X Closed vs Monitor Mode",
      "command": "authentication open",
      "difficulty": "exam",
      "q": "During a phased 802.1X deployment, why do engineers start in Monitor Mode (`authentication open` with no pre-auth ACL) before moving to Low-Impact or Closed Mode?",
      "options": [
        "Monitor Mode disables all RADIUS packets between switch and ISE",
        "Monitor Mode forces every laptop onto guest VLAN 999 immediately",
        "Closed Mode disables DHCP Snooping globally",
        "It runs full 802.1X/MAB/RADIUS accounting and profiles connected endpoints in ISE visibility logs without causing outages for legacy devices lacking policies yet"
      ],
      "answer": 3,
      "because": "Monitor Mode lets operators observe real ISE auth successes/failures and profile headless endpoints prior to enforcing strict deny/quarantine rules."
    },
    {
      "id": "q-sec2-72",
      "domain": "6.0 Network Access, Visibility, and Enforcement",
      "topic": "Control Plane Management Security",
      "command": "snmp-server group",
      "difficulty": "core",
      "q": "Why does security compliance require migrating legacy `snmp-server community RW` strings to `snmp-server user ... v3 auth sha ... priv aes 128 ...` scoped with a NMS ACL?",
      "options": [
        "SNMPv3 runs over TCP port 22 SSH tunnels automatically",
        "AES-128 community strings disable NetFlow export",
        "SNMPv2c sends communities in plaintext across the wire, whereas SNMPv3 `authPriv` authenticates and encrypts MIB exchanges while ACL scoping restricts polling sources",
        "SNMPv2c RW strings ignore IP routing tables"
      ],
      "answer": 2,
      "because": "Plaintext v1/v2c community strings leak credentials to packet sniffers; SNMPv3 `authPriv` + source ACL protects visibility and config security."
    }
  ]
};

  global.TRACK_QUIZ_BANKS = global.TRACK_QUIZ_BANKS || {};
  Object.assign(global.TRACK_QUIZ_BANKS, BANK_CCNP);

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BANK_CCNP;
  }
})(typeof window !== 'undefined' ? window : globalThis);
