// Topic guide notes for the Network Sysadmin workspace (scenario campaign, CCNA, CCNA Security, CCNP).
// Format: see topic-guide.js. Every source link was opened or found in search results and checked when the note was written.
(function (g) {
  'use strict';
  const RFC = (n, title) => ({ title: `RFC ${n}: ${title}`, url: `https://www.rfc-editor.org/rfc/rfc${n}` });
  const XE = { title: 'Cisco IOS XE 17 configuration guides (index)', url: 'https://www.cisco.com/c/en/us/support/ios-nx-os-software/ios-xe-17/products-installation-and-configuration-guides-list.html' };
  const ZT = { title: 'NIST SP 800-207: Zero Trust Architecture', url: 'https://csrc.nist.gov/pubs/sp/800/207/final' };
  const ASA = { title: 'Cisco Secure Firewall ASA configuration guides (index)', url: 'https://www.cisco.com/c/en/us/support/security/adaptive-security-appliance-asa-software/products-installation-and-configuration-guides-list.html' };
  const T = [
  // ---------------- Fundamentals ----------------
  {
    id: 'net-ipv4-subnetting', group: 'Fundamentals', title: 'IPv4 addresses, masks and subnetting (CIDR and VLSM)',
    summary: 'How a mask splits an address into network and host, and how to size subnets without overlaps.',
    keywords: ['ip address', 'ipv4', 'subnet', 'subnetting', 'subnet mask', 'mask', 'cidr', 'prefix', '/24', '/25', '/30', 'vlsm', 'network address', 'broadcast', 'hosts', 'rfc 1918', 'private address'],
    what: [
      'An IPv4 address is 32 bits, written as four decimal octets. The **mask** (or prefix length, `/24`) says how many leading bits identify the network; the rest identify the host. Devices with the same network part are on the same subnet and talk directly; everything else goes through a router.'
    ],
    how: [
      '- `/24` = 255.255.255.0: 8 host bits, 256 addresses, 254 usable (the first is the network address, the last the broadcast).',
      '- Each extra prefix bit halves the block: `/25` = 128 addresses (126 hosts), `/26` = 64 (62), `/27` = 32 (30), `/30` = 4 (2), commonly used on point-to-point links.',
      '- Block boundaries are multiples of the block size: a `/26` starts at .0, .64, .128 or .192.',
      '- **VLSM** (variable-length subnet masking) gives each subnet the size it needs: allocate the largest first, then carve the rest.',
      '- RFC 1918 reserves 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16 for private networks.',
      'Two hosts with different masks can disagree about whether they are on the same subnet, which breaks communication in one direction.'
    ],
    steps: [
      'Is 10.1.1.130/25 on the same subnet as 10.1.1.120/25? A /25 splits at 128: .0–.127 and .128–.255, so no; traffic between them must be routed.',
      '```',
      'interface GigabitEthernet0/1',
      ' ip address 10.1.1.129 255.255.255.128',
      'show ip interface brief',
      '```'
    ],
    why: [
      'Most "it cannot reach anything" tickets at the edge are a wrong mask, an address in the wrong subnet, or overlapping subnets. Subnetting is also the base of every routing and ACL decision.'
    ],
    pitfalls: [
      'The network and broadcast addresses cannot be assigned to hosts (except on /31 point-to-point links).',
      'A gateway must be inside the host’s own subnet.',
      'Overlapping subnets on two interfaces of one router are rejected or cause wrong routing.'
    ],
    related: ['net-default-gateway', 'net-ipv6', 'net-static-routes'],
    links: ['ch:Subnetting', 'id:first-contact', '~subnet', '~vlsm', 'id:design-two-subnet'],
    sources: [RFC(4632, 'Classless Inter-domain Routing (CIDR)'), RFC(1918, 'Address Allocation for Private Internets')]
  },
  {
    id: 'net-default-gateway', group: 'Fundamentals', title: 'Default gateway and ARP',
    summary: 'How a host decides to send traffic to its gateway, and how ARP finds the next MAC address.',
    keywords: ['default gateway', 'gateway', 'arp', 'mac address', 'next hop', 'local vs remote', 'wrong gateway', 'cannot leave subnet', 'arp table', 'show arp'],
    what: [
      'A host sends traffic for its own subnet directly. For any other destination it sends the frame to its **default gateway**, the router interface on its subnet. **ARP** (Address Resolution Protocol) finds the MAC address that belongs to an IPv4 address on the local link.'
    ],
    how: [
      '1. The host compares destination and own address using its mask.',
      '2. Same subnet: it ARPs for the destination’s MAC. Different subnet: it ARPs for the **gateway’s** MAC and sends the packet there.',
      '3. The router forwards it on, rewriting the layer-2 header at every hop while the IP addresses stay the same.',
      'A wrong gateway (an address that is not a router, or outside the subnet) leaves local traffic working and everything remote failing. `show arp` / `arp -a` show learned mappings.'
    ],
    steps: [
      'On a client: check address, mask and gateway, ping the gateway, then a remote address. On the router: `show ip interface brief` (is the gateway interface up with the right address?) and `show arp`.'
    ],
    why: [
      '"I can reach the printer but not the internet" is almost always the gateway. Knowing the decision a host makes tells you exactly where to look.'
    ],
    pitfalls: [
      'DHCP can hand out a wrong gateway to every client at once; check the pool’s `default-router`.',
      'A duplicate IP address makes ARP answers flip between two machines.',
      'Ping to the gateway can work while routing beyond it fails; test both.'
    ],
    related: ['net-ipv4-subnetting', 'net-dhcp', 'net-static-routes'],
    links: ['ch:Routing', 'id:dhcp-correct-the-default-gateway', 'id:ccna-dhcp-default-gateway-recovery', 'id:ccna-subnet-vlsm-gateway'],
    sources: [RFC(826, 'An Ethernet Address Resolution Protocol')]
  },
  {
    id: 'net-tcp-udp', group: 'Fundamentals', title: 'TCP, UDP and ports',
    summary: 'Connections versus datagrams, well-known ports, and what "connection refused" means.',
    keywords: ['tcp', 'udp', 'port', 'ports', 'three-way handshake', 'syn', 'ack', 'well-known port', 'telnet', 'ssh 22', 'https 443', 'dns 53', 'connection refused', 'timeout'],
    what: [
      'Above IP, applications use **TCP** (a reliable, ordered connection) or **UDP** (individual datagrams with no delivery guarantee). A **port number** identifies the application on each host.'
    ],
    how: [
      '- TCP opens a connection with a three-way handshake (SYN, SYN-ACK, ACK), retransmits lost data and closes cleanly. Web (80/443), SSH (22), Telnet (23), BGP (179) use TCP.',
      '- UDP just sends: DNS queries (53), DHCP (67/68), NTP (123), SNMP (161/162) and Syslog (514) commonly use it.',
      '- A firewall or ACL usually matches protocol plus destination port.',
      '- "Connection refused" means a host answered but nothing listens on that port; a timeout usually means something dropped the packets.'
    ],
    steps: [
      'When an application fails but ping works, test the actual port (for example `telnet host 443` from a router, or `nc -zv host 443` from Linux) and read the ACLs for that port.'
    ],
    why: [
      'Ping only proves ICMP gets through. Users care about specific ports, and every filter in the path decides by port.'
    ],
    pitfalls: [
      'Telnet sends passwords in clear text; use SSH for management.',
      'Some services use both TCP and UDP (DNS uses TCP for large answers).',
      'Return traffic needs to be allowed too unless the firewall is stateful.'
    ],
    related: ['net-acls', 'net-asa', 'net-troubleshooting'],
    links: ['id:ccna-tcp-udp-vlsm-connectivity', 'id:lock-the-door'],
    sources: [RFC(9293, 'Transmission Control Protocol (TCP)'), RFC(768, 'User Datagram Protocol')]
  },
  {
    id: 'net-interfaces', group: 'Fundamentals', title: 'Interface status, speed and duplex',
    summary: 'up/up, down/down and administratively down, and why a duplex mismatch makes a link slow.',
    keywords: ['interface', 'show ip interface brief', 'show interfaces', 'up up', 'down down', 'administratively down', 'shutdown', 'no shutdown', 'speed', 'duplex', 'duplex mismatch', 'crc', 'late collisions', 'errors', 'err-disabled'],
    what: [
      'Every interface has two states: **status** (layer 1, is there a working link?) and **protocol** (layer 2, is the line protocol up?). Both must be up for traffic to flow.'
    ],
    how: [
      '`show ip interface brief` lists them:',
      '- `up / up`: working.',
      '- `administratively down / down`: someone typed `shutdown`; fix with `no shutdown`.',
      '- `down / down`: no link (cable, far end off, speed mismatch, or the port is err-disabled by a security feature).',
      '- `up / down`: physical link but a layer-2 problem (for example encapsulation mismatch on a serial link).',
      '`show interfaces` adds counters. A **duplex mismatch** (one side full, the other half) leaves the link up but slow, with late collisions and CRC/input errors climbing. Both ends should auto-negotiate, or both be set the same.'
    ],
    steps: [
      '```',
      'show ip interface brief',
      'show interfaces GigabitEthernet0/1',
      'configure terminal',
      ' interface GigabitEthernet0/1',
      '  speed auto',
      '  duplex auto',
      '  no shutdown',
      '```'
    ],
    why: [
      'Checking the interface first rules out layer 1 and 2 in seconds before you start debugging routing.'
    ],
    pitfalls: [
      'Hard-coding speed/duplex on one end only causes the mismatch you were trying to avoid.',
      'An err-disabled port stays down until the cause is fixed and the port is reset (or auto-recovery is configured).',
      'Rising error counters matter more than the totals; clear counters and watch.'
    ],
    related: ['net-troubleshooting', 'net-port-security'],
    links: ['ch:Interfaces', 'id:ccna-speed-duplex-link-recovery', 'id:ccna-admin-down-access-port-recovery'],
    sources: [XE]
  },
  {
    id: 'net-ios-basics', group: 'Fundamentals', title: 'Working in the Cisco IOS CLI',
    summary: 'Modes, running versus startup configuration, show commands and saving your work.',
    keywords: ['ios', 'cli', 'enable', 'configure terminal', 'conf t', 'running-config', 'startup-config', 'copy run start', 'write memory', 'show run', 'do', 'exec mode', 'global configuration', 'interface mode'],
    what: [
      'Cisco IOS has nested **modes**: user EXEC (`>`), privileged EXEC (`#`, reached with `enable`), global configuration (`(config)#`, from `configure terminal`) and sub-modes such as interface configuration.'
    ],
    how: [
      '- `show` commands run in privileged EXEC; inside configuration mode prefix them with `do` (`do show ip route`).',
      '- Changes apply immediately to the **running-config** in memory.',
      '- The **startup-config** is what loads at boot. `copy running-config startup-config` (or `write memory`) saves.',
      '- `no <command>` removes a setting. `?` lists what you can type next; Tab completes.',
      '- `show running-config | section ospf` (or `| include`) filters long output.'
    ],
    steps: [
      '```',
      'enable',
      'configure terminal',
      ' interface GigabitEthernet0/1',
      '  description Uplink to core',
      ' end',
      'show running-config interface GigabitEthernet0/1',
      'copy running-config startup-config',
      '```'
    ],
    why: [
      'Every network task here is done through the CLI. Knowing the modes and the running/startup distinction avoids changes that vanish after a reload.'
    ],
    pitfalls: [
      'An unsaved fix disappears at the next reboot.',
      'A typo in an ACL or route can cut off your own access; on remote devices schedule a fallback (for example `reload in 10`) before risky changes.',
      'Some commands need a sub-mode; read the prompt.'
    ],
    related: ['net-troubleshooting', 'net-interfaces'],
    links: ['id:first-contact', '~review-', 'ch:Design review'],
    sources: [XE]
  },
  {
    id: 'net-troubleshooting', group: 'Fundamentals', title: 'A method for network troubleshooting',
    summary: 'Work up the layers: link, addressing, gateway, routing, filtering, services.',
    keywords: ['troubleshooting', 'method', 'osi', 'layers', 'ping', 'traceroute', 'show ip route', 'multi-fault', 'incident', 'outage', 'root cause', 'design review', 'tradeoff', 'bottleneck', 'saturated'],
    what: [
      'A repeatable order of checks that turns "the branch is down" into a specific fault, even when several things are wrong at once.'
    ],
    how: [
      '1. **Scope**: who is affected, since when, what changed?',
      '2. **Layer 1–2**: interface status, errors, VLAN and trunk membership.',
      '3. **Layer 3 local**: address, mask, gateway; ping the gateway.',
      '4. **Routing**: `show ip route DEST` on each hop; `traceroute` shows where packets stop.',
      '5. **Filtering**: ACLs, firewall rules, NAT along the path, in both directions.',
      '6. **Services**: DNS, DHCP, the application port itself.',
      '7. **Verify and record**: test from the user’s side, then write down cause and fix.',
      'When several faults overlap, fix and re-test one at a time; one symptom can hide the next.'
    ],
    steps: [
      '```',
      'show ip interface brief',
      'show ip route 10.20.0.0',
      'ping 10.20.0.10 source GigabitEthernet0/1',
      'traceroute 10.20.0.10',
      'show access-lists',
      '```'
    ],
    why: [
      'Guessing wastes outage minutes and often "fixes" the wrong thing. A layered method finds the real fault and proves the fix.'
    ],
    pitfalls: [
      'A successful ping does not prove an application works (different protocol and port).',
      'Routing must work in both directions; check the return path.',
      'Under pressure, write down each change so you can undo it.'
    ],
    related: ['net-interfaces', 'net-static-routes', 'net-acls', 'net-dns'],
    links: ['ch:Multi-fault', 'ch:Incident command', 'ch:Decision · tradeoff', 'ch:Integrated Operations · Cross-discipline case', 'id:branch-services-restoration', 'ch:Design review'],
    sources: [RFC(792, 'Internet Control Message Protocol (ICMP)'), XE]
  },
  // ---------------- Routing ----------------
  {
    id: 'net-static-routes', group: 'Routing', title: 'Static, default and floating static routes',
    summary: 'Tell a router exactly where a network is, set a gateway of last resort, and add a backup path.',
    keywords: ['static route', 'ip route', 'default route', '0.0.0.0', 'gateway of last resort', 'floating static', 'administrative distance', 'next hop', 'exit interface', 'backup route', 'missing route', 'ipv6 route'],
    what: [
      'A **static route** is a manual entry: "to reach this network, send to that next hop". A **default route** (`0.0.0.0/0`) matches everything not otherwise known. A **floating static** is a backup with a higher administrative distance, used only when the preferred route disappears.'
    ],
    how: [
      '- `ip route 10.20.0.0 255.255.0.0 192.168.1.2` (network, mask, next hop).',
      '- `ip route 0.0.0.0 0.0.0.0 203.0.113.1` default route.',
      '- Static routes have administrative distance 1; adding a number at the end raises it: `ip route 0.0.0.0 0.0.0.0 198.51.100.1 200` is a floating backup that loses to any route with lower AD (static, OSPF 110, …).',
      '- IPv6: `ipv6 route 2001:db8:20::/48 2001:db8:1::2` (and `ipv6 unicast-routing` enabled).',
      'The next hop must be reachable (on a connected subnet). Both directions need routes: the far side must know the way back.'
    ],
    steps: [
      '```',
      'ip route 10.20.0.0 255.255.0.0 192.168.1.2',
      'ip route 0.0.0.0 0.0.0.0 203.0.113.1',
      'ip route 0.0.0.0 0.0.0.0 198.51.100.1 200',
      'show ip route static',
      '```'
    ],
    why: [
      'Small sites and stub branches often run on a few static routes, and a missing or wrong one is a frequent cause of "only some networks are reachable".'
    ],
    pitfalls: [
      'A wrong mask in the route (`255.255.255.0` instead of `255.255.0.0`) covers only part of the remote network.',
      'A floating static only takes over if the primary route actually leaves the table; a dead next hop that still looks reachable can keep it there (use tracking).',
      'Forgetting the return route makes traffic go out but never come back.'
    ],
    related: ['net-routing-decisions', 'net-ip-sla', 'net-ospf'],
    links: ['ch:Static routing', '~static-route', 'id:ccna-default-route-recovery', '~floating-static', 'id:link-died'],
    sources: [RFC(1812, 'Requirements for IP Version 4 Routers'), XE]
  },
  {
    id: 'net-routing-decisions', group: 'Routing', title: 'How a router chooses: longest match, administrative distance and metric',
    summary: 'Three rules decide which route is used when several could match.',
    keywords: ['routing table', 'longest prefix match', 'administrative distance', 'ad', 'metric', 'route selection', 'show ip route', 'connected', 'best path', 'trust', 'route preference'],
    what: [
      'A router can learn several routes towards the same destination. It decides in a fixed order: most specific prefix first, then the most trusted source, then the best metric.'
    ],
    how: [
      '1. **Longest prefix match**: for each packet, the most specific matching route wins (a /24 beats a /16 beats the default /0), whatever the source.',
      '2. **Administrative distance** (AD) chooses between sources offering the **same** prefix. Cisco defaults: connected 0, static 1, eBGP 20, EIGRP internal 90, OSPF 110, RIP 120, EIGRP external 170, iBGP 200. Lower is preferred.',
      '3. **Metric** chooses between routes from the **same** protocol (OSPF cost, EIGRP composite metric, RIP hop count). Equal metrics can load-share (ECMP).',
      'In `show ip route`, `[110/20]` means AD 110, metric 20.'
    ],
    steps: [
      '```',
      'show ip route 10.20.5.7',
      'show ip route | include 10.20',
      '```',
      'When two protocols advertise a prefix and the "wrong" one wins, compare their AD, and check whether a more specific prefix is pulling traffic elsewhere.'
    ],
    why: [
      'Redistribution loops, backup links that never take over, and traffic taking a surprising path are all explained by these three rules.'
    ],
    pitfalls: [
      'AD only compares identical prefixes; a more specific route always wins regardless of AD.',
      'Changing AD on one router changes only that router’s choice.',
      'Redistributed routes may look better or worse than intended; check AD and metric after redistributing.'
    ],
    related: ['net-static-routes', 'net-redistribution', 'net-ospf', 'net-bgp'],
    links: ['id:add-a-route', 'id:ccnp-ent-ad-conflict-redistribution', 'id:restore-ospf-branch-connectivity'],
    sources: [RFC(1812, 'Requirements for IP Version 4 Routers (route selection)'), XE]
  },
  {
    id: 'net-ospf', group: 'Routing', title: 'OSPF: neighbors, areas, cost and DR/BDR',
    summary: 'The link-state protocol most networks use internally, and why neighbors refuse to come up.',
    keywords: ['ospf', 'ospfv2', 'ospfv3', 'neighbor', 'adjacency', 'area', 'area 0', 'backbone', 'hello', 'dead interval', 'router id', 'cost', 'reference bandwidth', 'dr', 'bdr', 'priority', 'passive-interface', 'network statement', 'full', 'init', '2-way', 'exstart', 'lsa'],
    what: [
      'OSPF (Open Shortest Path First) routers exchange link-state information, build the same map of their area, and each computes shortest paths. It converges quickly and is an open standard (OSPFv2 for IPv4, OSPFv3 for IPv6).'
    ],
    how: [
      '- Routers discover neighbors with **hello** packets. To become neighbors they must agree on: area, subnet and mask, hello/dead timers, authentication, and area type (stub flags); MTU must also match for the database exchange to finish (otherwise they stick in EXSTART/EXCHANGE). Router IDs must be unique.',
      '- Interfaces join OSPF through `network` statements (or `ip ospf PID area A` on the interface). A **passive interface** advertises its subnet but sends no hellos, so no neighbor forms there: right for user LANs, wrong for links to other routers.',
      '- **Cost** = reference bandwidth / interface bandwidth. The Cisco default reference is 100 Mbps, so every link of 100 Mbps or faster gets cost 1; set `auto-cost reference-bandwidth` the same on every router to tell 1G and 10G apart.',
      '- On broadcast segments a **DR** and **BDR** are elected (highest interface priority, then highest router ID; priority 0 never becomes DR). The election is not pre-emptive: a better router joining later does not take over until the DR fails.',
      '- **Areas** limit how far detailed information spreads; all areas must connect to area 0, the backbone.'
    ],
    steps: [
      '```',
      'router ospf 1',
      ' router-id 1.1.1.1',
      ' network 10.1.12.0 0.0.0.3 area 0',
      ' passive-interface GigabitEthernet0/2',
      'show ip ospf neighbor',
      'show ip ospf interface brief',
      'show ip route ospf',
      '```'
    ],
    why: [
      'OSPF carries most enterprise routing. Most outages are a neighbor that will not form, and the mismatch rules tell you exactly what to compare on both ends.'
    ],
    pitfalls: [
      'A `network` statement with the wrong wildcard or area silently leaves an interface out.',
      'Making a router-to-router link passive drops the adjacency.',
      'Changing the router ID needs `clear ip ospf process` to take effect.',
      'OSPFv3 still needs a 32-bit router ID; on an IPv6-only router set it by hand.'
    ],
    related: ['net-ospf-areas', 'net-routing-decisions', 'net-redistribution', 'net-bfd'],
    links: ['~ospf', 'ch:OSPF'],
    sources: [RFC(2328, 'OSPF Version 2'), RFC(5340, 'OSPF for IPv6 (OSPFv3)')]
  },
  {
    id: 'net-ospf-areas', group: 'Routing', title: 'OSPF multi-area design: summarization, stub and NSSA',
    summary: 'Keep areas small and stable with ABR summaries and stub area types.',
    keywords: ['multi-area', 'abr', 'asbr', 'area range', 'summarization', 'summary', 'stub', 'totally stubby', 'nssa', 'type 7', 'virtual link', 'area partition', 'lsa types'],
    what: [
      'Large OSPF networks are split into areas joined by **area border routers (ABRs)** to area 0. ABRs can summarize, and special area types block external routes to keep small areas simple.'
    ],
    how: [
      '- `area 10 range 10.10.0.0 255.255.0.0` on an ABR advertises one summary instead of many internal routes; it must cover only that area’s networks.',
      '- **Stub** areas do not receive external (redistributed) routes; the ABR injects a default instead. **Totally stubby** (Cisco: `area X stub no-summary` on the ABR) blocks inter-area routes too.',
      '- **NSSA** (not-so-stubby area) is a stub area that still needs to import external routes locally (for example a partner link); they travel as type-7 LSAs and the ABR translates them to type 5.',
      '- Every router in an area must agree on its type, or neighbors will not form.',
      '- An area must be contiguous and touch area 0; an area split in two (a partition) loses routes between its halves unless reconnected (or bridged with a virtual link as a temporary fix).'
    ],
    steps: [
      '```',
      'router ospf 1',
      ' area 10 range 10.10.0.0 255.255.0.0',
      ' area 20 stub',
      ' area 30 nssa',
      'show ip ospf border-routers',
      'show ip ospf database summary',
      '```'
    ],
    why: [
      'Summaries and stub areas shrink routing tables and stop a flapping link in one branch from making every router recalculate.'
    ],
    pitfalls: [
      'A summary that covers addresses outside the area can black-hole traffic.',
      'Configuring `stub` on only some routers of an area breaks adjacencies.',
      'External routes cannot enter a plain stub area; use NSSA if they must.'
    ],
    related: ['net-ospf', 'net-redistribution'],
    links: ['~area-range', '~ospf-summary', '~nssa', '~area-partition', '~ospf-area'],
    sources: [RFC(2328, 'OSPF Version 2 (areas)'), RFC(3101, 'The OSPF Not-So-Stubby Area (NSSA) Option')]
  },
  {
    id: 'net-eigrp', group: 'Routing', title: 'EIGRP',
    summary: 'Cisco’s advanced distance-vector protocol: feasible successors, stubs, variance and summarization.',
    keywords: ['eigrp', 'named eigrp', 'feasible successor', 'successor', 'dual', 'variance', 'unequal cost', 'stub', 'auto-summary', 'k values', 'eigrp authentication', 'eigrpv6', 'address family', 'as number'],
    what: [
      'EIGRP (Enhanced Interior Gateway Routing Protocol) was developed by Cisco and later published as informational RFC 7868. Neighbors exchange routes and the DUAL algorithm keeps loop-free backup paths (**feasible successors**) ready for instant failover.'
    ],
    how: [
      '- Neighbors must share the same **autonomous system number**, K-values and authentication, and be on the same subnet.',
      '- The composite metric uses bandwidth and delay by default. The **successor** is the best path; a **feasible successor** is a backup that is guaranteed loop-free.',
      '- `variance N` allows unequal-cost load sharing over feasible successors whose metric is within N times the best.',
      '- `eigrp stub` on spoke routers tells the hub not to query them, which keeps convergence fast and stops hubs sending transit traffic through spokes.',
      '- Automatic summarization at classful boundaries is off by default in current IOS releases; if it is on, discontiguous networks break.',
      '- **Named mode** (`router eigrp NAME`, with `address-family ipv4|ipv6`) configures IPv4 and IPv6 together. Admin distance: 90 internal, 170 external.'
    ],
    steps: [
      '```',
      'router eigrp 100',
      ' network 10.0.0.0',
      ' variance 2',
      ' eigrp stub connected summary   ! on spokes',
      'show ip eigrp neighbors',
      'show ip eigrp topology',
      '```'
    ],
    why: [
      'Many Cisco networks still run EIGRP. Stubs, variance and summarization are the knobs that keep it fast and predictable at scale.'
    ],
    pitfalls: [
      'Mismatched AS numbers or K-values: no neighbors, and little in the logs.',
      'Auto-summary with discontiguous subnets sends traffic to the wrong place.',
      'Authentication keys must match exactly, including the key ID.'
    ],
    related: ['net-redistribution', 'net-routing-decisions', 'net-ipv6'],
    links: ['~eigrp'],
    sources: [RFC(7868, 'Cisco’s Enhanced Interior Gateway Routing Protocol (EIGRP)')]
  },
  {
    id: 'net-rip', group: 'Routing', title: 'RIP and distance-vector loop prevention',
    summary: 'Hop-count routing, and how split horizon and route poisoning stop counting to infinity.',
    keywords: ['rip', 'ripv2', 'distance vector', 'hop count', 'split horizon', 'poison reverse', 'route poisoning', 'count to infinity', '16 hops'],
    what: [
      'RIP (Routing Information Protocol) is a simple distance-vector protocol: routers periodically send their routes to neighbors, with the metric being the hop count. 16 hops means unreachable.'
    ],
    how: [
      'Distance-vector protocols can loop when a route fails and neighbors keep advertising stale copies back and forth. Defences:',
      '- **split horizon**: never advertise a route back out the interface it was learned on;',
      '- **route poisoning**: advertise a failed route with an infinite metric (16) so everyone removes it quickly;',
      '- **poison reverse**: advertise routes back towards their source with an infinite metric;',
      '- hold-down timers ignore possibly stale updates for a while.',
      'RIP’s administrative distance is 120.'
    ],
    steps: [
      '```',
      'router rip',
      ' version 2',
      ' no auto-summary',
      ' network 10.0.0.0',
      'show ip rip database',
      '```'
    ],
    why: [
      'RIP is still found on old or small equipment, and its loop-prevention ideas explain behaviour in every distance-vector protocol, including EIGRP and BGP.'
    ],
    pitfalls: [
      'The 15-hop limit makes RIP unsuitable for large networks.',
      'Slow convergence (tens of seconds) is normal for RIP.',
      'Redistributing into RIP needs an explicit seed metric.'
    ],
    related: ['net-redistribution', 'net-eigrp'],
    links: ['id:ccnp-ent-enarsi-rip-route-poisoning'],
    sources: [RFC(2453, 'RIP Version 2')]
  },
  {
    id: 'net-bgp', group: 'Routing', title: 'BGP basics: eBGP, iBGP and neighbors',
    summary: 'The protocol between organisations: TCP 179 sessions, AS numbers, next hops and route reflectors.',
    keywords: ['bgp', 'ebgp', 'ibgp', 'autonomous system', 'as number', 'remote-as', 'neighbor', 'peering', 'tcp 179', 'established', 'idle', 'active', 'next-hop-self', 'route reflector', 'full mesh', 'network statement', 'update-source'],
    what: [
      'BGP (Border Gateway Protocol) exchanges routes between autonomous systems (ASes): your network and your ISPs, or cloud providers. **eBGP** runs between different ASes, **iBGP** inside one AS.'
    ],
    how: [
      '- Peers form a TCP session on port 179; both sides must name each other with the right `remote-as`. `show ip bgp summary` shows the state: **Established** means up; Idle or Active means the session is not forming.',
      '- `network 10.20.0.0 mask 255.255.0.0` advertises a prefix only if that **exact** prefix is in the routing table.',
      '- iBGP does not change the next hop of routes learned from eBGP; internal routers then cannot reach it unless the edge router uses `neighbor X next-hop-self` (or the external link is in the IGP).',
      '- iBGP routers do not pass iBGP-learned routes to other iBGP peers, so iBGP needs a full mesh, or **route reflectors** that are allowed to reflect them.',
      '- iBGP between loopbacks needs `update-source Loopback0` (and eBGP across multiple hops needs `ebgp-multihop`).',
      '- Administrative distance: eBGP 20, iBGP 200.'
    ],
    steps: [
      '```',
      'router bgp 65010',
      ' neighbor 203.0.113.1 remote-as 64500',
      ' network 198.51.100.0 mask 255.255.255.0',
      ' neighbor 10.0.0.2 remote-as 65010',
      ' neighbor 10.0.0.2 next-hop-self',
      'show ip bgp summary',
      'show ip bgp',
      '```'
    ],
    why: [
      'Internet edges, multi-homing and cloud connectivity run on BGP. A wrong AS number or an unreachable next hop silently removes whole networks from the internet.'
    ],
    pitfalls: [
      'A `network` statement whose mask does not exactly match a route in the table advertises nothing.',
      'Received routes with an unreachable next hop are not used.',
      'Changing policies usually needs a soft reset (`clear ip bgp * soft`) to apply.'
    ],
    related: ['net-bgp-policy', 'net-routing-decisions', 'net-redistribution'],
    links: ['ch:BGP', '~ebgp', '~ibgp', '~bgp-remote-as', '~bgp-route-reflector', '~bgp-vrf', '~bgp-neighbor'],
    sources: [RFC(4271, 'A Border Gateway Protocol 4 (BGP-4)'), RFC(4456, 'BGP Route Reflection')]
  },
  {
    id: 'net-bgp-policy', group: 'Routing', title: 'BGP policy: prefix lists, route maps, communities and route leaks',
    summary: 'Control what you announce and accept, so you never leak routes or accept hijacked ones.',
    keywords: ['bgp policy', 'prefix-list', 'route-map', 'filter', 'route leak', 'leak', 'transit', 'hijack', 'bogon', 'community', 'no-export', 'local preference', 'as-path prepend', 'med', 'weight', 'dual-homed', 'best path'],
    what: [
      'BGP accepts and announces everything by default. **Policy** decides which prefixes you send to and accept from each neighbor, and which path you prefer.'
    ],
    how: [
      '- **Outbound**: announce only your own prefixes (`neighbor X prefix-list OWN out`). Announcing routes learned from one ISP to another makes you a **transit** for them: a route leak.',
      '- **Inbound**: reject bogons (private, reserved and unallocated ranges, see the IANA special-purpose registry), your own prefixes, and anything you do not expect from that peer.',
      '- **Route maps** match prefixes and set attributes: **local preference** (higher is preferred, chooses your exit across the AS), **AS-path prepending** (makes your path look longer to influence inbound traffic), MED, weight (Cisco-only, local to one router).',
      '- **Communities** are tags on routes (`65010:100`); well-known ones such as `no-export` keep a route inside the receiving AS. They must be sent explicitly (`neighbor X send-community`).',
      'Simplified best-path order on Cisco: highest weight, highest local preference, locally originated, shortest AS path, lowest origin, lowest MED, eBGP over iBGP, nearest IGP next hop.'
    ],
    steps: [
      '```',
      'ip prefix-list OWN seq 10 permit 198.51.100.0/24',
      'router bgp 65010',
      ' neighbor 203.0.113.1 prefix-list OWN out',
      ' neighbor 203.0.113.1 route-map FROM-ISP-A in',
      'route-map FROM-ISP-A permit 10',
      ' set local-preference 200',
      'clear ip bgp 203.0.113.1 soft',
      '```'
    ],
    why: [
      'One missing outbound filter can turn an office into a transit path for the internet; one missing inbound filter can accept a hijacked prefix. Policies are how you stay safe and steer traffic.'
    ],
    pitfalls: [
      'A route map or prefix list ends with an implicit deny: forgetting a final permit drops everything else.',
      'Policy changes do not apply to existing routes until a soft reset.',
      'Communities are not sent unless `send-community` is configured.'
    ],
    related: ['net-bgp', 'net-redistribution'],
    links: ['~bgp-prefix', '~bgp-stop', '~bgp-hijack', '~transit-leak', '~bogon', '~bgp-community', '~ebgp-route-policy', '~bgp-dual-homed', '~cloud-bgp', 'id:bgp-stop-the-route-leak'],
    sources: [RFC(4271, 'BGP-4 (decision process)'), RFC(1997, 'BGP Communities Attribute'), RFC(6890, 'Special-Purpose IP Address Registries')]
  },
  {
    id: 'net-redistribution', group: 'Routing', title: 'Route redistribution, seed metrics and route tags',
    summary: 'Pass routes between protocols safely: metrics, filtering and tags that stop loops.',
    keywords: ['redistribution', 'redistribute', 'seed metric', 'default-metric', 'route tag', 'tag', 'mutual redistribution', 'routing loop', 'subnets', 'external route', 'e2', 'route-map redistribution'],
    what: [
      'Redistribution copies routes learned by one source (static, connected, OSPF, EIGRP, BGP, RIP) into another protocol, usually on a router that runs both.'
    ],
    how: [
      '- Each protocol needs a starting (**seed**) metric for imported routes. OSPF assigns a default (type E2) if you give none; EIGRP and RIP need an explicit metric (`metric` or `default-metric`) for routes from other routing protocols, or the routes are not advertised.',
      '- Older IOS releases need the `subnets` keyword when redistributing into OSPF, or only classful networks are taken.',
      '- With **two-way redistribution at more than one point**, routes can be re-imported into the protocol they came from and loop. Prevent it by **tagging** routes as they enter (`set tag 100`) and denying that tag on the way back (`match tag 100` → deny), or with prefix filters.',
      '- Imported routes get the receiving protocol’s external AD (e.g. EIGRP external 170), which can make a router prefer an unexpected path; check AD after redistributing.'
    ],
    steps: [
      '```',
      'route-map EIGRP-TO-OSPF deny 10',
      ' match tag 110',
      'route-map EIGRP-TO-OSPF permit 20',
      ' set tag 90',
      'router ospf 1',
      ' redistribute eigrp 100 subnets route-map EIGRP-TO-OSPF',
      'router eigrp 100',
      ' redistribute ospf 1 metric 100000 100 255 1 1500 route-map OSPF-TO-EIGRP',
      'show ip route | include EX|E2',
      '```'
    ],
    why: [
      'Mergers, migrations and partner links mix protocols. Careless redistribution causes routing loops and suboptimal paths that are hard to trace.'
    ],
    pitfalls: [
      'Redistributing everything (including defaults) can create loops and leaks; filter.',
      'Mutual redistribution at two points without tags or filters loops.',
      'BGP into an IGP can flood it with internet routes; redistribute selectively.'
    ],
    related: ['net-routing-decisions', 'net-ospf', 'net-eigrp', 'net-bgp-policy'],
    links: ['~redistribution', '~route-tag', '~seed-metric'],
    sources: [XE, RFC(2328, 'OSPF Version 2 (AS-external routes)')]
  },
  {
    id: 'net-ipv6', group: 'Routing', title: 'IPv6 addressing and dual stack',
    summary: '128-bit addresses, /64 subnets, link-local addresses, SLAAC and running IPv4 and IPv6 side by side.',
    keywords: ['ipv6', 'dual stack', 'dual-stack', 'link-local', 'fe80', 'slaac', 'eui-64', 'global unicast', '/64', 'ipv6 unicast-routing', 'ipv6 route', 'ospfv3', 'neighbor discovery', 'ra', 'router advertisement', 'ipv6 address'],
    what: [
      'IPv6 uses 128-bit addresses written as eight groups of hex (`2001:db8:10:1::1`). Every interface has a **link-local** address (`fe80::/10`) for the local link, plus usually one or more global addresses. **Dual stack** runs IPv4 and IPv6 at the same time.'
    ],
    how: [
      '- LAN subnets are normally `/64`. Leading zeros in a group can be dropped and one run of zero groups written as `::`.',
      '- Hosts can configure themselves with **SLAAC** from the prefix in router advertisements, or use DHCPv6.',
      '- Neighbor Discovery replaces ARP.',
      '- A Cisco router only routes IPv6 after `ipv6 unicast-routing`; interfaces get `ipv6 address 2001:db8:10:1::1/64`.',
      '- Routing: static (`ipv6 route`), OSPFv3, EIGRP for IPv6, MP-BGP. Next hops are often link-local addresses, which then need the exit interface too.'
    ],
    steps: [
      '```',
      'ipv6 unicast-routing',
      'interface GigabitEthernet0/1',
      ' ipv6 address 2001:db8:10:1::1/64',
      'ipv6 route ::/0 2001:db8:ffff::1',
      'show ipv6 interface brief',
      'show ipv6 route',
      '```'
    ],
    why: [
      'IPv6 is enabled by default on modern operating systems and increasingly required by providers. A half-configured IPv6 path can break applications that prefer it.'
    ],
    pitfalls: [
      'Forgetting `ipv6 unicast-routing` leaves the router acting as a host.',
      'ACLs and firewall rules must be written separately for IPv6.',
      'A host with an IPv6 default route but no working IPv6 path may hang before falling back to IPv4.'
    ],
    related: ['net-ipv4-subnetting', 'net-ospf', 'net-l2-security'],
    links: ['~ipv6', '~ospfv3', '~eigrpv6'],
    sources: [RFC(8200, 'Internet Protocol, Version 6 (IPv6) Specification'), RFC(4291, 'IP Version 6 Addressing Architecture'), RFC(4862, 'IPv6 Stateless Address Autoconfiguration')]
  },
  {
    id: 'net-fhrp', group: 'Routing', title: 'Gateway redundancy: HSRP and VRRP',
    summary: 'Two routers share one virtual gateway address so hosts keep working when one fails.',
    keywords: ['fhrp', 'hsrp', 'vrrp', 'glbp', 'virtual ip', 'virtual gateway', 'active', 'standby', 'master', 'backup', 'priority', 'preempt', 'tracking', 'gateway redundancy', 'failover'],
    what: [
      'Hosts have one default gateway. A **first-hop redundancy protocol** lets two or more routers share a **virtual IP (and MAC)** that hosts use as their gateway; if the active router fails, another takes over the same address.'
    ],
    how: [
      '- **HSRP** (Cisco, documented in RFC 2281): one **active** and one **standby** router per group; the higher priority wins (Cisco IOS default 100). On IOS **preemption is off by default**, so a higher-priority router coming back does not take over unless `standby N preempt` is set.',
      '- **VRRP** (open standard, RFC 5798 for v3): one **master**, others **backup**; default priority 100; preemption is on by default.',
      '- **Interface tracking**: lower the priority when an uplink fails (`standby 1 track ...` / VRRP `track`), so the router with a working uplink becomes active. Without it, a router whose WAN is dead can stay active and black-hole traffic.'
    ],
    steps: [
      '```',
      'interface Vlan10',
      ' ip address 10.10.0.2 255.255.255.0',
      ' standby 10 ip 10.10.0.1',
      ' standby 10 priority 110',
      ' standby 10 preempt',
      ' standby 10 track 1 decrement 20',
      'show standby brief',
      '```'
    ],
    why: [
      'A single gateway is a single point of failure for every host on the VLAN. FHRP removes it without changing any client.'
    ],
    pitfalls: [
      'Hosts must use the virtual IP, not a router’s own address, as their gateway.',
      'Group numbers, virtual IP and (for HSRP) version must match on both routers.',
      'Without tracking, failover only happens when the whole router or LAN interface fails.'
    ],
    related: ['net-ip-sla', 'net-static-routes', 'net-bfd'],
    links: ['~hsrp', '~vrrp', 'ch:Redundancy', 'id:wan-gateway-failover'],
    sources: [RFC(5798, 'Virtual Router Redundancy Protocol (VRRP) Version 3 for IPv4 and IPv6'), RFC(2281, 'Cisco Hot Standby Router Protocol (HSRP)')]
  },
  {
    id: 'net-ip-sla', group: 'Routing', title: 'IP SLA, object tracking and EEM',
    summary: 'Test a path continuously, and change routing or run actions when the test fails.',
    keywords: ['ip sla', 'track', 'object tracking', 'reachability', 'icmp-echo', 'eem', 'embedded event manager', 'applet', 'event syslog', 'failover', 'remediation', 'automation on device'],
    what: [
      '**IP SLA** runs probes from the router (ping, HTTP, jitter) on a schedule. **Object tracking** turns a probe result (or an interface or route state) into up/down. **EEM** (Embedded Event Manager) runs actions on the router when events happen.'
    ],
    how: [
      '- `ip sla 1` / `icmp-echo 8.8.8.8 source-interface Gi0/0` / `frequency 10`, then `ip sla schedule 1 life forever start-time now`.',
      '- `track 1 ip sla 1 reachability` follows it.',
      '- Tie routes to it: `ip route 0.0.0.0 0.0.0.0 203.0.113.1 track 1` disappears when the probe fails, letting a floating backup take over. HSRP/VRRP priorities can track it too.',
      '- EEM applets react to syslog messages, tracked objects or timers: `event syslog pattern "LINEPROTO-5-UPDOWN.*Gi0/1"` then `action` lines that run CLI commands or send messages.'
    ],
    steps: [
      '```',
      'ip sla 1',
      ' icmp-echo 203.0.113.1 source-interface GigabitEthernet0/0',
      ' frequency 10',
      'ip sla schedule 1 life forever start-time now',
      'track 1 ip sla 1 reachability',
      'ip route 0.0.0.0 0.0.0.0 203.0.113.1 track 1',
      'ip route 0.0.0.0 0.0.0.0 198.51.100.1 250',
      'show track 1',
      '```'
    ],
    why: [
      'A link can stay "up" while the provider behind it is down. Probing the real path makes failover react to what users experience.'
    ],
    pitfalls: [
      'Probe a target beyond the provider edge, or you only test the first hop.',
      'Too frequent probes or too short timeouts cause flapping; add delays to tracking if needed.',
      'EEM actions run with the router’s authority; test them carefully.'
    ],
    related: ['net-static-routes', 'net-fhrp', 'net-bfd', 'net-automation'],
    links: ['~ip-sla', '~eem'],
    sources: [XE]
  },
  {
    id: 'net-bfd', group: 'Routing', title: 'BFD: fast failure detection',
    summary: 'Detect a dead neighbor in under a second so OSPF, BGP or static routes fail over quickly.',
    keywords: ['bfd', 'bidirectional forwarding detection', 'fast failover', 'convergence', 'hello timers', 'subsecond'],
    what: [
      '**BFD** (Bidirectional Forwarding Detection) is a lightweight hello protocol between two routers that detects a broken path much faster than routing-protocol timers, then tells the routing protocols to react.'
    ],
    how: [
      '- Configure intervals on the interface: `bfd interval 300 min_rx 300 multiplier 3` declares the neighbor down after about 900 ms without packets.',
      '- Register protocols as clients: `ip ospf bfd` (or `bfd all-interfaces` under OSPF), `neighbor X fall-over bfd` for BGP, `ip route static bfd` for static routes.',
      '- Both ends must run BFD with compatible settings.'
    ],
    steps: [
      '```',
      'interface GigabitEthernet0/1',
      ' bfd interval 300 min_rx 300 multiplier 3',
      'router ospf 1',
      ' bfd all-interfaces',
      'router bgp 65010',
      ' neighbor 10.0.0.2 fall-over bfd',
      'show bfd neighbors',
      '```'
    ],
    why: [
      'Default OSPF dead intervals are tens of seconds and BGP hold times minutes; voice calls and transactions fail long before. BFD shrinks failover to around a second.'
    ],
    pitfalls: [
      'Very aggressive timers on unstable links cause flapping.',
      'BFD detects failure; it does not choose a new path by itself.',
      'BFD packets must not be blocked by ACLs or CoPP.'
    ],
    related: ['net-ospf', 'net-bgp', 'net-ip-sla'],
    links: ['~bfd'],
    sources: [RFC(5880, 'Bidirectional Forwarding Detection (BFD)')]
  },
  {
    id: 'net-pbr', group: 'Routing', title: 'Policy-based routing (PBR)',
    summary: 'Route some traffic by source or application instead of only by destination.',
    keywords: ['pbr', 'policy based routing', 'policy-based routing', 'route-map', 'set ip next-hop', 'ip policy', 'guest traffic', 'source routing'],
    what: [
      'Normal routing looks only at the destination. **Policy-based routing** applies a route map to packets arriving on an interface and can send matching traffic to a different next hop (for example, guest traffic out a separate internet line).'
    ],
    how: [
      '- An ACL selects the traffic; a route map `match ip address ACL` / `set ip next-hop X`.',
      '- `ip policy route-map NAME` on the **incoming** interface applies it.',
      '- Traffic not matched by the route map is routed normally.',
      '- `set ip next-hop verify-availability` (with tracking) avoids sending to a dead next hop.'
    ],
    steps: [
      '```',
      'ip access-list extended GUEST',
      ' permit ip 10.50.0.0 0.0.0.255 any',
      'route-map GUEST-OUT permit 10',
      ' match ip address GUEST',
      ' set ip next-hop 198.51.100.1',
      'interface Vlan50',
      ' ip policy route-map GUEST-OUT',
      'show route-map GUEST-OUT',
      '```'
    ],
    why: [
      'Separating guest or bulk traffic onto another link protects business traffic without a separate router.'
    ],
    pitfalls: [
      'PBR applies to traffic entering the interface it is configured on, not leaving it.',
      'A dead PBR next hop black-holes traffic unless verified.',
      'PBR does not affect traffic the router itself generates (that needs `ip local policy`).'
    ],
    related: ['net-acls', 'net-routing-decisions'],
    links: ['~pbr'],
    sources: [XE]
  },
  // ---------------- Switching ----------------
  {
    id: 'net-vlans', group: 'Switching', title: 'VLANs and access ports',
    summary: 'Split one switch into separate broadcast domains, and put each port in the right one.',
    keywords: ['vlan', 'vlans', 'access port', 'switchport mode access', 'switchport access vlan', 'vlan database', 'show vlan brief', 'broadcast domain', 'wrong vlan', 'missing vlan', 'segmentation'],
    what: [
      'A **VLAN** is a separate layer-2 network (broadcast domain) on shared switches. Hosts in different VLANs cannot talk without a router or layer-3 switch, which is how departments, voice and guests are kept apart.'
    ],
    how: [
      '- Create the VLAN: `vlan 20` / `name FINANCE`. A port assigned to a VLAN that does not exist in the switch’s VLAN database does not forward.',
      '- An **access port** carries one VLAN, untagged: `switchport mode access` and `switchport access vlan 20`.',
      '- `show vlan brief` lists VLANs and their access ports; `show interfaces Gi1/0/5 switchport` shows a port’s mode and VLANs.',
      'Each VLAN normally maps to one IP subnet.'
    ],
    steps: [
      '```',
      'vlan 20',
      ' name FINANCE',
      'interface GigabitEthernet1/0/5',
      ' switchport mode access',
      ' switchport access vlan 20',
      'show vlan brief',
      '```'
    ],
    why: [
      'A host in the wrong VLAN gets the wrong subnet (or none) and cannot reach its servers. VLANs are also the first layer of segmentation for security.'
    ],
    pitfalls: [
      'Deleting a VLAN leaves its ports inactive until reassigned.',
      'A port left as `dynamic` or `trunk` toward a PC is a security risk; set access mode explicitly.',
      'VLAN 1 is the default for everything; do not use it for users or management.'
    ],
    related: ['net-trunks', 'net-intervlan', 'net-port-security'],
    links: ['ch:Switching · VLANs', 'id:access-vlan-repair', 'id:ccna-vlan-access', '~access-vlan', '~missing-vlan', '~access-port-mode'],
    sources: [XE]
  },
  {
    id: 'net-trunks', group: 'Switching', title: 'Trunks, 802.1Q tags, native VLAN and DTP',
    summary: 'Carry many VLANs over one link, keep the allowed list right, and avoid native VLAN tricks.',
    keywords: ['trunk', 'trunking', '802.1q', 'dot1q', 'tag', 'native vlan', 'allowed vlan', 'switchport trunk allowed vlan', 'switchport trunk allowed vlan add', 'dtp', 'dynamic desirable', 'dynamic auto', 'nonegotiate', 'vlan hopping', 'native vlan mismatch'],
    what: [
      'A **trunk** carries several VLANs between switches (or to a router or server), adding an **802.1Q tag** to each frame that says which VLAN it belongs to.'
    ],
    how: [
      '- `switchport mode trunk` and `switchport trunk allowed vlan 10,20,30` limit which VLANs cross it. **`switchport trunk allowed vlan add 40`** adds one; without `add`, the list is replaced.',
      '- The **native VLAN** is carried untagged; it must match on both ends, or traffic leaks between VLANs (CDP reports a native VLAN mismatch).',
      '- **DTP** negotiates trunking automatically (`dynamic desirable`/`auto`). Turn it off on edge and inter-switch links: fixed mode plus `switchport nonegotiate`.',
      '- **VLAN hopping** abuses DTP or the native VLAN (double tagging). Defences: no DTP on user ports, a native VLAN that carries no users (an unused VLAN), and not allowing the native VLAN where not needed.',
      '`show interfaces trunk` lists trunks, allowed VLANs, and VLANs actually forwarding.'
    ],
    steps: [
      '```',
      'interface GigabitEthernet1/0/48',
      ' switchport mode trunk',
      ' switchport nonegotiate',
      ' switchport trunk native vlan 999',
      ' switchport trunk allowed vlan 10,20,30',
      ' switchport trunk allowed vlan add 40',
      'show interfaces trunk',
      '```'
    ],
    why: [
      '"The new VLAN works on one switch but not the next" is almost always the trunk’s allowed list. Trunk hardening also closes classic layer-2 attacks.'
    ],
    pitfalls: [
      'Forgetting `add` replaces the whole allowed list and drops every other VLAN.',
      'A VLAN must exist on every switch along the path, not just be allowed on the trunk.',
      'Native VLAN mismatches silently merge two VLANs.'
    ],
    related: ['net-vlans', 'net-stp', 'net-etherchannel', 'net-l2-security'],
    links: ['~trunk', '~dtp', '~vlan-hopping'],
    sources: [XE]
  },
  {
    id: 'net-intervlan', group: 'Switching', title: 'Inter-VLAN routing: SVIs and router-on-a-stick',
    summary: 'How hosts in different VLANs reach each other through a layer-3 switch or a router.',
    keywords: ['inter-vlan routing', 'intervlan', 'svi', 'switched virtual interface', 'interface vlan', 'ip routing', 'layer 3 switch', 'router on a stick', 'subinterface', 'encapsulation dot1q'],
    what: [
      'Traffic between VLANs must be routed. On a **layer-3 switch** each VLAN gets an **SVI** (`interface Vlan20`) acting as the gateway; on a router, **router-on-a-stick** uses one trunk with a subinterface per VLAN.'
    ],
    how: [
      '- L3 switch: `ip routing` enables routing; `interface Vlan20` / `ip address 10.20.0.1 255.255.255.0` / `no shutdown`. An SVI is up only if the VLAN exists and at least one port in it (or a trunk carrying it) is up.',
      '- Router: `interface Gi0/0.20` / `encapsulation dot1Q 20` / `ip address 10.20.0.1 255.255.255.0`, with the switch port configured as a trunk.',
      'Hosts use the SVI or subinterface address as their default gateway.'
    ],
    steps: [
      '```',
      'ip routing',
      'interface Vlan20',
      ' ip address 10.20.0.1 255.255.255.0',
      ' no shutdown',
      'show ip interface brief | include Vlan',
      'show ip route connected',
      '```'
    ],
    why: [
      'VLANs separate traffic; inter-VLAN routing (plus ACLs) decides which of them may still talk.'
    ],
    pitfalls: [
      'Forgetting `ip routing` on a layer-3 switch: SVIs answer pings, but nothing is forwarded between VLANs.',
      'An SVI stays down when its VLAN has no active ports.',
      'Subinterface VLAN numbers must match the switch’s tags.'
    ],
    related: ['net-vlans', 'net-trunks', 'net-acls'],
    links: ['~intervlan', '~l3-switch'],
    sources: [XE]
  },
  {
    id: 'net-stp', group: 'Switching', title: 'Spanning Tree: root bridge, PortFast and the guards',
    summary: 'How STP stops switching loops, and the features that keep the topology where you designed it.',
    keywords: ['stp', 'spanning tree', 'rstp', 'rapid pvst', 'mst', 'mstp', 'root bridge', 'bridge priority', 'root port', 'designated port', 'blocking', 'portfast', 'bpdu guard', 'root guard', 'loop guard', 'err-disabled', 'switching loop', 'broadcast storm', 'path cost', 'mst region'],
    what: [
      'Redundant switch links create **loops**, and Ethernet frames have no time-to-live, so a loop becomes a broadcast storm. **Spanning Tree** elects a **root bridge** and blocks just enough ports to leave a loop-free tree.'
    ],
    how: [
      '- The root is the switch with the lowest **bridge ID** (priority, default 32768, then MAC). Set it deliberately: `spanning-tree vlan 10 root primary` or `priority 4096`.',
      '- Each switch picks a **root port** (lowest path cost to the root); each segment has a **designated port**; the rest block. Path cost depends on link speed and can be tuned.',
      '- **PortFast** lets edge ports (to PCs) start forwarding at once. **BPDU guard** err-disables a PortFast port that receives a BPDU (someone plugged in a switch).',
      '- **Root guard** on ports towards downstream switches puts the port into root-inconsistent state if a superior BPDU arrives, so a rogue switch cannot become root.',
      '- **Loop guard** stops a port moving to forwarding if BPDUs stop arriving (for example one-way links).',
      '- **MST** maps many VLANs to a few instances; switches are in the same region only if region name, revision and VLAN-to-instance mapping all match.',
      '`show spanning-tree vlan 10` shows the root, port roles and states.'
    ],
    steps: [
      '```',
      'spanning-tree mode rapid-pvst',
      'spanning-tree vlan 10,20 root primary',
      'interface range GigabitEthernet1/0/1 - 40',
      ' spanning-tree portfast',
      ' spanning-tree bpduguard enable',
      'interface GigabitEthernet1/0/48',
      ' spanning-tree guard root',
      'show spanning-tree vlan 10',
      '```'
    ],
    why: [
      'A loop can take down a whole site in seconds, and an accidental root bridge in a wiring closet sends all traffic the long way round. STP settings decide which.'
    ],
    pitfalls: [
      'Never enable PortFast on ports to other switches.',
      'An err-disabled port stays down until fixed and reset (or errdisable recovery is configured).',
      'MST regions that differ in any of name, revision or mapping act as separate regions.'
    ],
    related: ['net-etherchannel', 'net-trunks', 'net-l2-security'],
    links: ['~stp', '~root-guard', '~portfast', '~bpdu', '~mst-region', 'id:break-the-switching-loop', 'ch:Switching · STP & MAC learning'],
    sources: [{ title: 'Meraki documentation: Configuring Spanning Tree (root, BPDU and loop guard explained)', url: 'https://documentation.meraki.com/MS/Port_and_VLAN_Configuration/Configuring_Spanning_Tree_on_Meraki_Switches_(MS)' }, XE]
  },
  {
    id: 'net-etherchannel', group: 'Switching', title: 'EtherChannel and LACP',
    summary: 'Bundle several links into one logical link for bandwidth and redundancy.',
    keywords: ['etherchannel', 'port-channel', 'lacp', 'pagp', 'channel-group', 'active', 'passive', 'mode on', 'bundle', 'link aggregation', 'suspended', 'show etherchannel summary'],
    what: [
      'An **EtherChannel** (port-channel) combines several physical links into one logical link. STP sees one link, so all members forward, and traffic continues if one fails.'
    ],
    how: [
      '- **LACP** (IEEE standard): `channel-group 1 mode active` or `passive`; at least one side must be active.',
      '- **PAgP** (Cisco): `desirable` / `auto`. **mode on** forces a bundle with no negotiation (risky: a misconfigured far side can loop).',
      '- Members must match: speed, duplex, access VLAN or trunk mode and allowed VLANs, native VLAN. A mismatched member is suspended (`(s)` in the summary).',
      '- Configure the logical `interface Port-channel1` for trunk settings; they are applied to members.',
      '- Traffic is spread per flow by a hash (source/destination MAC or IP), so one flow uses one member link.'
    ],
    steps: [
      '```',
      'interface range GigabitEthernet1/0/49 - 50',
      ' channel-group 1 mode active',
      'interface Port-channel1',
      ' switchport mode trunk',
      'show etherchannel summary',
      '```',
      'In `show etherchannel summary`, `P` means bundled, `s` suspended, `I` stand-alone.'
    ],
    why: [
      'Uplinks are the busiest and most critical links in a campus; bundling doubles bandwidth and survives a cable failure.'
    ],
    pitfalls: [
      'A single large flow cannot exceed one member’s speed.',
      '`passive` on both ends: no bundle forms.',
      'Configuration differences between members suspend them silently.'
    ],
    related: ['net-stp', 'net-trunks'],
    links: ['~etherchannel', '~lacp'],
    sources: [XE]
  },
  {
    id: 'net-port-security', group: 'Switching', title: 'Port security',
    summary: 'Limit which and how many MAC addresses may use an access port, and recover err-disabled ports.',
    keywords: ['port security', 'port-security', 'mac address', 'maximum', 'sticky', 'violation', 'shutdown', 'restrict', 'protect', 'err-disabled', 'errdisable recovery', 'rogue device', 'mac spoofing'],
    what: [
      '**Port security** limits the MAC addresses allowed on an access port, stopping unknown devices and simple MAC flooding.'
    ],
    how: [
      '- `switchport port-security` enables it (the port must be access or trunk, not dynamic); the default maximum is 1 MAC address.',
      '- `switchport port-security maximum 2` allows more (for example a phone and a PC).',
      '- `mac-address sticky` learns the current addresses into the running configuration.',
      '- Violation modes: **shutdown** (default: the port goes err-disabled), **restrict** (drops and logs), **protect** (drops silently).',
      '- An err-disabled port recovers after the cause is removed, with `shutdown` then `no shutdown`, or automatically with `errdisable recovery cause psecure-violation`.'
    ],
    steps: [
      '```',
      'interface GigabitEthernet1/0/10',
      ' switchport mode access',
      ' switchport port-security',
      ' switchport port-security maximum 2',
      ' switchport port-security mac-address sticky',
      ' switchport port-security violation restrict',
      'show port-security interface GigabitEthernet1/0/10',
      'show interfaces status err-disabled',
      '```'
    ],
    why: [
      'It stops someone plugging an unknown switch or laptop into a desk port, and turns "the port died" into a clear log message.'
    ],
    pitfalls: [
      'Re-enabling an err-disabled port without removing the cause shuts it down again.',
      'MAC addresses are easy to spoof; port security is a basic control, not authentication (use 802.1X for that).',
      'Sticky addresses are lost on reboot unless the configuration is saved.'
    ],
    related: ['net-l2-security', 'net-nac', 'net-interfaces'],
    links: ['~port-security', '~mac-spoof', '~rogue'],
    sources: [XE]
  },
  {
    id: 'net-l2-security', group: 'Switching', title: 'DHCP snooping, Dynamic ARP Inspection and IPv6 first-hop security',
    summary: 'Stop rogue DHCP servers, ARP spoofing and rogue IPv6 router advertisements at the access switch.',
    keywords: ['dhcp snooping', 'trusted port', 'binding table', 'dai', 'dynamic arp inspection', 'arp spoofing', 'ip source guard', 'rogue dhcp', 'ra guard', 'dhcpv6 guard', 'first hop security', 'fhs', 'ipv6 snooping'],
    what: [
      '**DHCP snooping** lets only trusted ports answer DHCP and records which IP each client received (the binding table). **Dynamic ARP Inspection (DAI)** uses that table to drop forged ARP replies. IPv6 **first-hop security** (RA guard, DHCPv6 guard, source guard) does the same jobs for IPv6.'
    ],
    how: [
      '- `ip dhcp snooping` and `ip dhcp snooping vlan 10`; mark the uplink towards the real DHCP server `ip dhcp snooping trust`. All other ports are untrusted: DHCP server messages arriving there are dropped.',
      '- `ip arp inspection vlan 10` enables DAI. Cisco documents that DAI validates ARP packets against the IP-to-MAC bindings in the DHCP snooping database; trust uplinks with `ip arp inspection trust`. Static hosts need ARP ACLs or static bindings.',
      '- Rate limits on untrusted ports stop DHCP starvation floods.',
      '- IPv6: RA guard blocks router advertisements from host ports; DHCPv6 guard blocks rogue DHCPv6 servers.'
    ],
    steps: [
      '```',
      'ip dhcp snooping',
      'ip dhcp snooping vlan 10',
      'interface GigabitEthernet1/0/48',
      ' ip dhcp snooping trust',
      ' ip arp inspection trust',
      'ip arp inspection vlan 10',
      'show ip dhcp snooping binding',
      'show ip arp inspection statistics',
      '```'
    ],
    why: [
      'A rogue DHCP server or an ARP-spoofing laptop can redirect a whole VLAN’s traffic through an attacker. These features stop it at the first switch.'
    ],
    pitfalls: [
      'Forgetting to trust the uplink blocks all legitimate DHCP.',
      'Enabling DAI before the binding table is populated (or with static hosts) drops legitimate ARP.',
      'If a relay inserts option 82 differently, snooping may drop requests; check the option-82 settings.'
    ],
    related: ['net-dhcp', 'net-port-security', 'net-trunks'],
    links: ['~dhcp-snooping', '~fhs', '~port-security-dhcp-relay', '~nac-l2'],
    sources: [{ title: 'Cisco: Operate and troubleshoot DHCP snooping on Catalyst 9000', url: 'https://www.cisco.com/c/en/us/support/docs/ip/dynamic-host-configuration-protocol-dhcp-dhcpv6/217055-operate-and-troubleshoot-dhcp-snooping.html' }, { title: 'Cisco: Troubleshoot Dynamic ARP Inspection and IP Source Guard', url: 'https://www.cisco.com/c/en/us/support/docs/switches/lan-switch-software/222274-troubleshoot-dynamic-arp-inspection-dai.html' }]
  },
  {
    id: 'net-storm-control', group: 'Switching', title: 'Storm control',
    summary: 'Cap broadcast, multicast or unknown-unicast traffic on a port so one fault cannot flood the VLAN.',
    keywords: ['storm control', 'storm-control', 'broadcast storm', 'multicast', 'unicast', 'threshold', 'level', 'action shutdown', 'action trap'],
    what: [
      '**Storm control** measures broadcast, multicast and unknown-unicast traffic on an interface and drops (or shuts the port) when it exceeds a threshold.'
    ],
    how: [
      '- `storm-control broadcast level 1.00` limits broadcasts to 1 % of the port’s bandwidth (thresholds can also be packets or bits per second; a rising and a falling level can be given).',
      '- `storm-control action shutdown` err-disables the port; `action trap` sends an SNMP trap. Without an action, excess traffic is simply dropped.',
      '- `show storm-control GigabitEthernet1/0/5` shows levels and current rates.'
    ],
    steps: [
      '```',
      'interface range GigabitEthernet1/0/1 - 40',
      ' storm-control broadcast level 1.00',
      ' storm-control multicast level 2.00',
      ' storm-control action trap',
      'show storm-control broadcast',
      '```'
    ],
    why: [
      'A looping hub or a faulty NIC can flood a VLAN with broadcasts; storm control contains it to one port.'
    ],
    pitfalls: [
      'Thresholds set too low drop legitimate traffic (DHCP, ARP bursts, multicast video).',
      'Storm control is not a substitute for STP.',
      'Apply it to access ports; be careful on uplinks that legitimately carry lots of broadcast.'
    ],
    related: ['net-stp', 'net-port-security'],
    links: ['~storm-control'],
    sources: [XE]
  },
  {
    id: 'net-cdp-lldp', group: 'Switching', title: 'Neighbor discovery with CDP and LLDP',
    summary: 'Find out what is connected to each port, and when to turn discovery off.',
    keywords: ['cdp', 'lldp', 'show cdp neighbors', 'show lldp neighbors', 'neighbor discovery', 'topology', 'native vlan mismatch', '802.1ab'],
    what: [
      '**CDP** (Cisco Discovery Protocol, Cisco-proprietary) and **LLDP** (Link Layer Discovery Protocol, IEEE 802.1AB) let directly connected devices announce their name, model, port and addresses to each other.'
    ],
    how: [
      '- `show cdp neighbors [detail]` / `show lldp neighbors [detail]` list what is on the other end of each port, including IP addresses and software versions.',
      '- CDP is on by default on Cisco devices; LLDP is enabled with `lldp run`.',
      '- Disable discovery on ports facing untrusted networks or users (`no cdp enable`, `no lldp transmit`), because the details it announces help attackers.',
      '- CDP also warns about native VLAN and duplex mismatches between neighbors.'
    ],
    steps: [
      '```',
      'show cdp neighbors detail',
      'lldp run',
      'show lldp neighbors',
      'interface GigabitEthernet0/0',
      ' no cdp enable',
      '```'
    ],
    why: [
      'Undocumented networks are mapped quickly by walking CDP/LLDP neighbors, and IP phones use them to learn their voice VLAN.'
    ],
    pitfalls: [
      'Only directly connected neighbors appear; an unmanaged switch in between hides devices.',
      'Leaving CDP on internet-facing interfaces leaks device details.',
      'Third-party devices usually speak LLDP, not CDP.'
    ],
    related: ['net-troubleshooting', 'net-trunks'],
    links: ['~cdp-lldp'],
    sources: [XE]
  },
// ---------------- IP services ----------------
  {
    id: 'net-dhcp', group: 'IP services', title: 'DHCP: pools, exclusions and relay (ip helper-address)',
    summary: 'How clients get addresses, and how a relay forwards their requests to a server on another subnet.',
    keywords: ['dhcp', 'dhcp pool', 'ip dhcp pool', 'default-router', 'dns-server', 'excluded-address', 'lease', 'dora', 'discover', 'offer', 'request', 'ack', 'relay', 'ip helper-address', 'helper', 'pool exhausted', 'no address', '169.254', 'apipa'],
    what: [
      'DHCP gives clients an IP address, mask, default gateway, DNS servers and other options automatically. Clients find a server by broadcast, so a server on another subnet needs a **relay**.'
    ],
    how: [
      '- The exchange is **Discover, Offer, Request, Acknowledge** (DORA). Discover is a broadcast, which routers do not forward.',
      '- On the client VLAN’s gateway interface, `ip helper-address SERVER` turns those broadcasts into unicasts to the DHCP server (and tells it which subnet the client is on).',
      '- A Cisco router can be the server: `ip dhcp pool LAN10` / `network 10.10.0.0 255.255.255.0` / `default-router 10.10.0.1` / `dns-server 10.0.5.53`; `ip dhcp excluded-address 10.10.0.1 10.10.0.20` keeps addresses for static devices.',
      '- A pool that is too small or full of stale leases runs out; clients then fall back to a self-assigned 169.254.x.x address (on most operating systems).',
      '`show ip dhcp binding`, `show ip dhcp pool` and `show ip dhcp conflict` show the server’s view.'
    ],
    steps: [
      '```',
      'ip dhcp excluded-address 10.10.0.1 10.10.0.20',
      'ip dhcp pool LAN10',
      ' network 10.10.0.0 255.255.255.0',
      ' default-router 10.10.0.1',
      ' dns-server 10.0.5.53',
      'interface Vlan20',
      ' ip helper-address 10.0.5.10    ! relay for a central server',
      'show ip dhcp pool',
      '```'
    ],
    why: [
      'When DHCP fails, every new or rebooted device on a VLAN loses connectivity at once. A wrong pool option (gateway, DNS) breaks all of them in the same way.'
    ],
    pitfalls: [
      'The helper address goes on the interface where clients are, not on the server side.',
      'A wrong `default-router` or `dns-server` in the pool is handed to every client.',
      'DHCP snooping without a trusted uplink drops all server replies.'
    ],
    related: ['net-default-gateway', 'net-dns', 'net-l2-security'],
    links: ['ch:DHCP', '~dhcp-relay', '~dhcp-pool', '~dhcp-excluded', '~dhcp-default', '~dhcp-dns', '~dhcp-correct', '~dhcp-exhaustion', 'id:branch-services-restoration'],
    sources: [RFC(2131, 'Dynamic Host Configuration Protocol'), XE]
  },
  {
    id: 'net-dns', group: 'IP services', title: 'DNS on the network',
    summary: 'How names resolve, what clients and routers need configured, and how DNS hijacking works.',
    keywords: ['dns', 'name resolution', 'resolver', 'dns server', 'ip name-server', 'ip domain lookup', 'a record', 'ptr', 'nslookup', 'name will not resolve', 'dns hijack', 'split dns', 'udp 53'],
    what: [
      'DNS translates names into addresses. Clients ask a **resolver** (from DHCP or static settings), which queries authoritative servers and caches answers.'
    ],
    how: [
      '- Queries normally use UDP port 53 (TCP for large responses and zone transfers); ACLs must allow both directions.',
      '- Clients get resolver addresses from the DHCP pool’s `dns-server` option; a wrong address there breaks names for everyone while IP-address access still works.',
      '- A router resolves names itself with `ip name-server` and `ip domain lookup`.',
      '- **Split DNS** answers internal names differently for internal users (or VPN users) than for the internet.',
      '- **DNS hijacking** changes where clients send queries (rogue DHCP, changed resolver settings, malware) so attackers can return false answers; DNS-layer security services and controlled resolvers counter it.'
    ],
    steps: [
      'Test in order: can the client reach the resolver’s IP? Does `nslookup name RESOLVER` answer? Does the answer match the expected address? Is UDP/TCP 53 allowed through ACLs and firewalls?'
    ],
    why: [
      'When "the internet is down" but IP addresses still respond, it is DNS. Checking resolver settings first saves a long hunt through routing.'
    ],
    pitfalls: [
      'Caches keep old answers until the TTL expires.',
      'Blocking TCP 53 breaks large responses even if small queries work.',
      'Internal names leaking into public DNS reveal your network layout.'
    ],
    related: ['net-dhcp', 'net-troubleshooting', 'net-sse'],
    links: ['ch:DNS / naming', '~dns'],
    sources: [RFC(1034, 'Domain Names: Concepts and Facilities'), RFC(1035, 'Domain Names: Implementation and Specification')]
  },
  {
    id: 'net-nat', group: 'IP services', title: 'NAT and PAT',
    summary: 'Translate private addresses to public ones: static NAT for servers, PAT so many hosts share one address.',
    keywords: ['nat', 'pat', 'overload', 'static nat', 'port forwarding', 'inside', 'outside', 'inside local', 'inside global', 'ip nat inside source', 'publish server', 'share one ip', 'dnat', 'snat', 'translation'],
    what: [
      '**NAT** rewrites addresses as packets cross a router or firewall, usually turning private (RFC 1918) addresses into public ones. **PAT** (NAT overload) lets many inside hosts share one public address by also translating ports.'
    ],
    how: [
      '- Mark interfaces: `ip nat inside` on the LAN, `ip nat outside` on the internet side.',
      '- PAT for outbound traffic: `ip nat inside source list 10 interface Gi0/0 overload` (ACL 10 selects inside sources).',
      '- Static NAT for a server: `ip nat inside source static 10.0.5.20 203.0.113.20`; static PAT publishes one port: `ip nat inside source static tcp 10.0.5.20 443 203.0.113.20 443`.',
      '- Terms: inside local (private address), inside global (its public address).',
      '- `show ip nat translations` and `show ip nat statistics` show what is being translated.',
      'Publishing a server also needs an ACL or firewall rule allowing the traffic in.'
    ],
    steps: [
      '```',
      'access-list 10 permit 10.10.0.0 0.0.255.255',
      'interface GigabitEthernet0/1',
      ' ip nat inside',
      'interface GigabitEthernet0/0',
      ' ip nat outside',
      'ip nat inside source list 10 interface GigabitEthernet0/0 overload',
      'ip nat inside source static tcp 10.0.5.20 443 203.0.113.20 443',
      'show ip nat translations',
      '```'
    ],
    why: [
      'Almost every office reaches the internet through PAT, and published services depend on static NAT. A wrong inside/outside label or ACL breaks all of it.'
    ],
    pitfalls: [
      'Swapping `inside` and `outside` on interfaces: nothing translates.',
      'The NAT ACL must match the real inside sources.',
      'NAT is not a firewall: it hides addresses but does not filter by itself.'
    ],
    related: ['net-acls', 'net-asa', 'net-cloud-security'],
    links: ['ch:NAT', '~nat-overload', '~-nat-acl', '~dmz-nat', '~pat', '~dnat'],
    sources: [RFC(3022, 'Traditional IP Network Address Translator (Traditional NAT)'), XE]
  },
  {
    id: 'net-ntp', group: 'IP services', title: 'NTP: keeping device clocks right',
    summary: 'Accurate, consistent time on every device, for logs, certificates and authentication.',
    keywords: ['ntp', 'time', 'clock', 'ntp server', 'stratum', 'show ntp status', 'show ntp associations', 'clock drift', 'time synchronization', 'udp 123', 'authentication', 'timestamps'],
    what: [
      '**NTP** (Network Time Protocol) keeps clocks synchronised with time servers. Devices form a hierarchy by **stratum**: the lower the number, the closer to a reference clock.'
    ],
    how: [
      '- `ntp server 10.0.5.123` (add `prefer` for the main one); use at least two or three servers.',
      '- NTP uses UDP port 123; ACLs must allow it.',
      '- `show ntp status` says whether the clock is synchronised and to what stratum; `show ntp associations` lists servers (`*` marks the one in use).',
      '- NTP authentication (`ntp authenticate`, keys) stops devices accepting time from rogue servers.',
      '- Set the time zone (`clock timezone`) and add `service timestamps log datetime msec` so log entries carry real times.'
    ],
    steps: [
      '```',
      'ntp server 10.0.5.123 prefer',
      'ntp server 10.0.6.123',
      'clock timezone CET 1',
      'service timestamps log datetime msec localtime show-timezone',
      'show ntp status',
      'show ntp associations',
      '```'
    ],
    why: [
      'Correlating logs across devices during an incident is impossible if clocks disagree, and certificate checks (VPN, HTTPS) fail on a device whose clock is wrong.'
    ],
    pitfalls: [
      'A server that is unreachable or blocked leaves the device unsynchronised with no obvious error.',
      'Pointing everything at one server makes it a single point of failure.',
      'Large clock jumps can take time to settle; check status after a while.'
    ],
    related: ['net-syslog', 'net-pki'],
    links: ['~ntp'],
    sources: [RFC(5905, 'Network Time Protocol Version 4')]
  },
  {
    id: 'net-syslog', group: 'IP services', title: 'Syslog: logging levels and central collectors',
    summary: 'Send device messages to a central server at the right severity, with timestamps you can trust.',
    keywords: ['syslog', 'logging', 'logging host', 'logging trap', 'severity', 'emergencies', 'alerts', 'critical', 'errors', 'warnings', 'notifications', 'informational', 'debugging', 'log levels', 'udp 514', 'show logging', 'timestamps'],
    what: [
      'Network devices report events (interfaces going down, neighbors changing, logins, ACL hits) as **syslog** messages, each with a severity from 0 to 7.'
    ],
    how: [
      '- Severities (RFC 5424): 0 emergencies, 1 alerts, 2 critical, 3 errors, 4 warnings, 5 notifications, 6 informational, 7 debugging. A level setting includes that level and everything more severe (lower number).',
      '- `logging host 10.0.5.50` sends messages to a collector (traditionally UDP 514); `logging trap informational` sets which levels go there.',
      '- `logging buffered` keeps recent messages in memory: `show logging`.',
      '- `service timestamps log datetime msec` plus NTP gives accurate timestamps; `logging source-interface Loopback0` makes the source address stable.'
    ],
    steps: [
      '```',
      'logging host 10.0.5.50',
      'logging trap informational',
      'logging source-interface Loopback0',
      'service timestamps log datetime msec',
      'show logging',
      '```'
    ],
    why: [
      'Logs on the device are lost on reload and are the first thing an attacker clears; a central collector keeps the evidence and lets you correlate events across devices.'
    ],
    pitfalls: [
      'Setting the trap level too low (e.g. `errors`) hides interface and neighbor changes at level 5.',
      'Debugging-level logging to the console can overload a busy device.',
      'UDP syslog can be lost or spoofed; protect the path and the collector.'
    ],
    related: ['net-ntp', 'net-snmp', 'net-netflow'],
    links: ['~syslog', '~logging', 'ch:Observability · logs & metrics', '~forensic'],
    sources: [RFC(5424, 'The Syslog Protocol'), XE]
  },
  {
    id: 'net-snmp', group: 'IP services', title: 'SNMP monitoring and SNMPv3',
    summary: 'How monitoring systems poll devices, and why v3 with authPriv replaces community strings.',
    keywords: ['snmp', 'snmpv2c', 'snmpv3', 'community', 'community string', 'authpriv', 'authnopriv', 'mib', 'oid', 'trap', 'poll', 'udp 161', 'udp 162', 'monitoring'],
    what: [
      '**SNMP** lets a monitoring system read counters and status from devices (polling, UDP 161) and receive alerts (traps/informs, UDP 162). Values are identified by OIDs described in MIBs.'
    ],
    how: [
      '- **SNMPv2c** authenticates with a **community string**, sent in clear text. `public`/`private` defaults are well known; read-write communities are especially dangerous.',
      '- **SNMPv3** adds users with authentication and encryption (RFC 3414 user-based security model). Security levels: `noAuthNoPriv`, `authNoPriv`, `authPriv` (authenticated and encrypted, the one to use).',
      '- Limit which hosts may query with an ACL on the community or group.'
    ],
    steps: [
      '```',
      'ip access-list standard NMS',
      ' permit host 10.0.5.60',
      'snmp-server group MONITOR v3 priv access NMS',
      'snmp-server user nms MONITOR v3 auth sha <auth-pass> priv aes 128 <priv-pass>',
      'snmp-server host 10.0.5.60 version 3 priv nms',
      'show snmp user',
      '```'
    ],
    why: [
      'Monitoring needs SNMP, but a readable community string can expose the whole configuration and a writable one can change it.'
    ],
    pitfalls: [
      'Never leave `public` or `private` configured.',
      'v3 user passwords are not shown in the running configuration; record them securely.',
      'Polling too many OIDs too often loads the device CPU.'
    ],
    related: ['net-syslog', 'net-netflow', 'net-device-access'],
    links: ['~snmp'],
    sources: [RFC(3414, 'User-based Security Model (USM) for SNMPv3'), RFC(3411, 'An Architecture for Describing SNMP Management Frameworks')]
  },
  {
    id: 'net-netflow', group: 'IP services', title: 'NetFlow and flow telemetry',
    summary: 'Record who talked to whom, how much and on which ports, without capturing payloads.',
    keywords: ['netflow', 'flexible netflow', 'fnf', 'ipfix', 'flow', 'flows', 'flow record', 'flow exporter', 'flow monitor', 'telemetry', 'top talkers', 'connection log', 'visibility'],
    what: [
      'A **flow** is a set of packets sharing the same key fields (source and destination address and port, protocol, interface). **NetFlow**/**IPFIX** exports flow records (bytes, packets, timestamps) to a collector for analysis.'
    ],
    how: [
      'Cisco Flexible NetFlow has three parts:',
      '- `flow record` which fields are keys and which are collected;',
      '- `flow exporter` where to send records (collector address, UDP port, version 9 or IPFIX);',
      '- `flow monitor` ties record and exporter together and is applied to interfaces (`ip flow monitor NAME input`).',
      '`show flow monitor NAME cache` shows current flows on the device.'
    ],
    steps: [
      '```',
      'flow record REC',
      ' match ipv4 source address',
      ' match ipv4 destination address',
      ' match transport destination-port',
      ' collect counter bytes',
      'flow exporter EXP',
      ' destination 10.0.5.70',
      ' transport udp 2055',
      'flow monitor MON',
      ' record REC',
      ' exporter EXP',
      'interface GigabitEthernet0/1',
      ' ip flow monitor MON input',
      '```'
    ],
    why: [
      'Flows show who is using the bandwidth, which hosts talked to a suspicious address, and whether segmentation rules are really being followed.'
    ],
    pitfalls: [
      'Flows have no payload; they show that a connection happened, not what was sent.',
      'Sampling or cache timeouts can hide short flows.',
      'Export can be blocked by ACLs between device and collector.'
    ],
    related: ['net-syslog', 'net-span', 'net-segmentation'],
    links: ['~flow', '~telemetry'],
    sources: [RFC(7011, 'IPFIX Protocol Specification'), RFC(3954, 'Cisco Systems NetFlow Services Export Version 9')]
  },
  {
    id: 'net-span', group: 'IP services', title: 'Traffic capture: SPAN, RSPAN and ERSPAN',
    summary: 'Copy traffic from ports or VLANs to an analyzer, locally, across switches or over IP.',
    keywords: ['span', 'rspan', 'erspan', 'port mirroring', 'mirror', 'monitor session', 'packet capture', 'analyzer', 'wireshark'],
    what: [
      '**SPAN** (Switched Port Analyzer) copies traffic from source ports or VLANs to a destination port where a capture tool listens. **RSPAN** carries the copy across switches in a dedicated VLAN; **ERSPAN** encapsulates it in GRE over a routed network.'
    ],
    how: [
      '- Local: `monitor session 1 source interface Gi1/0/5 both` / `monitor session 1 destination interface Gi1/0/24`.',
      '- RSPAN: create a VLAN marked `remote-span`, use it as destination on the source switch and as source on the analyzer’s switch.',
      '- ERSPAN: a `monitor session N type erspan-source` with a destination IP and ID.',
      '- `show monitor session 1` verifies.'
    ],
    steps: [
      '```',
      'monitor session 1 source interface GigabitEthernet1/0/5 both',
      'monitor session 1 destination interface GigabitEthernet1/0/24',
      'show monitor session 1',
      '```'
    ],
    why: [
      'When logs and flows are not enough, a packet capture shows exactly what is on the wire.'
    ],
    pitfalls: [
      'Mirroring more traffic than the destination port can carry drops copies.',
      'The destination port stops acting as a normal port.',
      'Captures contain sensitive data; handle and store them carefully.'
    ],
    related: ['net-netflow', 'net-gre-dmvpn'],
    links: ['~span'],
    sources: [XE]
  },
  // ---------------- Security ----------------
  {
    id: 'net-acls', group: 'Security', title: 'Access control lists (ACLs)',
    summary: 'Standard and extended ACLs, wildcard masks, first-match order, the implicit deny and placement.',
    keywords: ['acl', 'access list', 'access-list', 'standard acl', 'extended acl', 'named acl', 'wildcard mask', 'implicit deny', 'permit', 'deny', 'ip access-group', 'in', 'out', 'first match', 'shadowed', 'order', 'default deny', 'segmentation', 'telnet'],
    what: [
      'An **ACL** is an ordered list of permit and deny rules. Applied to an interface direction, it filters packets; ACLs also select traffic for NAT, QoS, routing policy and more.'
    ],
    how: [
      '- Rules are checked **top-down; the first match wins**. Every ACL ends with an **implicit `deny any`**.',
      '- **Standard** ACLs match only the source address; **extended** ACLs match protocol, source, destination and ports: `permit tcp 10.10.0.0 0.0.0.255 host 10.0.5.20 eq 443`.',
      '- **Wildcard masks** are inverted masks: 0 bits must match, 1 bits are ignored (`0.0.0.255` for a /24; `host X` = `X 0.0.0.0`).',
      '- Apply with `ip access-group NAME in|out` on an interface (one ACL per interface, direction and protocol). Rules for return traffic are needed unless the device inspects state.',
      '- Common placement guidance: extended ACLs close to the source, standard ACLs close to the destination.',
      '- A broad rule above a specific one **shadows** it: the specific rule never matches. Named ACLs let you insert rules by sequence number.'
    ],
    steps: [
      '```',
      'ip access-list extended WEB-ONLY',
      ' 10 permit tcp 10.10.0.0 0.0.0.255 host 10.0.5.20 eq 443',
      ' 20 deny   ip 10.10.0.0 0.0.0.255 10.0.5.0 0.0.0.255 log',
      ' 30 permit ip any any',
      'interface Vlan10',
      ' ip access-group WEB-ONLY in',
      'show access-lists WEB-ONLY',
      '```',
      'Hit counters in `show access-lists` show which rule actually matched.'
    ],
    why: [
      'ACLs enforce segmentation (guests away from servers), protect management access and block attackers. One rule in the wrong order can open or close access for everyone.'
    ],
    pitfalls: [
      'An ACL with only deny rules blocks everything because of the implicit deny.',
      'Applying a new ACL remotely can cut your own session; include your access first.',
      'Wildcard masks are not subnet masks (`0.0.0.255`, not `255.255.255.0`).'
    ],
    related: ['net-asa', 'net-tcp-udp', 'net-segmentation', 'net-device-access'],
    links: ['~acl', 'ch:Firewalls', 'ch:Network security', 'ch:Cisco firewall operations', '~segment', 'id:default-deny', 'id:stop-the-pivot'],
    sources: [XE]
  },
  {
    id: 'net-asa', group: 'Security', title: 'Cisco ASA firewalls: interfaces, security levels, objects and NAT',
    summary: 'How the ASA decides what may pass: security levels, access rules, object groups and object NAT.',
    keywords: ['asa', 'firewall', 'security level', 'nameif', 'access-group', 'object', 'object-group', 'object network', 'nat', 'static pat', 'dmz', 'stateful', 'inspection', 'packet-tracer', 'zones', 'zone-based firewall', 'egress'],
    what: [
      'The Cisco ASA is a stateful firewall. Each interface has a name and a **security level** (0 to 100); access rules, object groups and NAT decide which connections are allowed and how addresses are translated.'
    ],
    how: [
      '- Interfaces: `nameif inside` with `security-level 100`, `nameif outside` with `0`, a DMZ in between. Without an access rule, traffic from a higher to a lower level is allowed; from lower to higher it is denied.',
      '- Because it is **stateful**, replies to an allowed connection return automatically.',
      '- Access rules: `access-list OUTSIDE_IN extended permit tcp any object WEB eq https` and `access-group OUTSIDE_IN in interface outside`. On current ASA versions the rule uses the server’s **real (inside)** address, not the translated one.',
      '- **Objects** and **object groups** name hosts, networks and services so one rule covers a set (all partner networks).',
      '- **Object NAT**: inside `object network WEB`, `nat (dmz,outside) static 203.0.113.20 service tcp 443 443` publishes a server.',
      '- `packet-tracer input outside tcp 198.51.100.7 40000 203.0.113.20 443` simulates a packet and shows which rule or NAT step allows or drops it.',
      'Zone-based firewalls (IOS ZBFW, Secure Firewall) use the same idea with named zones and policies between zone pairs.'
    ],
    steps: [
      '```',
      'object network WEB',
      ' host 10.0.20.10',
      ' nat (dmz,outside) static 203.0.113.20 service tcp 443 443',
      'object-group network PARTNERS',
      ' network-object 198.51.100.0 255.255.255.0',
      'access-list OUTSIDE_IN extended permit tcp object-group PARTNERS object WEB eq https',
      'access-group OUTSIDE_IN in interface outside',
      'packet-tracer input outside tcp 198.51.100.7 40000 203.0.113.20 443',
      '```'
    ],
    why: [
      'Firewalls guard the edges between trust levels. Knowing how levels, rules and NAT interact explains why a published service does or does not work.'
    ],
    pitfalls: [
      'Writing the rule for the public (mapped) address instead of the real address.',
      'Overly broad object groups (any port, any partner) undo the segmentation.',
      'Connection limits and NAT pool exhaustion can block new sessions while existing ones keep working.'
    ],
    related: ['net-acls', 'net-nat', 'net-segmentation'],
    links: ['~asa', '~zone', '~firewall-egress', '~inc-nat-acl'],
    sources: [ASA]
  },
  {
    id: 'net-device-access', group: 'Security', title: 'Secure device management: SSH, VTY lines and management access',
    summary: 'Replace Telnet with SSH, restrict who can reach the management plane, and keep a fallback.',
    keywords: ['ssh', 'telnet', 'vty', 'line vty', 'transport input ssh', 'crypto key generate rsa', 'ip ssh version 2', 'login local', 'access-class', 'management', 'management plane', 'jump host', 'remote admin', 'exec-timeout'],
    what: [
      'Network devices are managed over their **VTY** (virtual terminal) lines. Hardening means: SSH only, named accounts, and access allowed only from management networks.'
    ],
    how: [
      '- SSH needs a hostname, a domain name and an RSA key: `ip domain-name corp.example`, `crypto key generate rsa modulus 2048`, `ip ssh version 2`.',
      '- On `line vty 0 4` (and higher lines): `transport input ssh` (no Telnet), `login local` or AAA, `exec-timeout 10 0`.',
      '- `access-class MGMT in` on the VTY lines limits which source addresses may connect.',
      '- `username admin privilege 15 secret ...` creates a local account (use `secret`, which is hashed, not `password`).',
      'Test a new SSH session before closing the one you have.'
    ],
    steps: [
      '```',
      'ip domain-name corp.example',
      'crypto key generate rsa modulus 2048',
      'ip ssh version 2',
      'ip access-list standard MGMT',
      ' permit 10.99.0.0 0.0.0.255',
      'line vty 0 15',
      ' transport input ssh',
      ' login local',
      ' access-class MGMT in',
      ' exec-timeout 10 0',
      'show ip ssh',
      '```'
    ],
    why: [
      'Telnet sends passwords in clear text, and an unrestricted management plane lets anyone on the network try to log in to every router.'
    ],
    pitfalls: [
      'Restricting VTY access before your own address is allowed locks you out remotely.',
      'Lines 5–15 exist on most platforms; secure all of them.',
      'Generating a new RSA key changes the device’s SSH host key; clients will warn.'
    ],
    related: ['net-aaa', 'net-copp', 'net-acls'],
    links: ['~ssh', '~mgmt', '~remote-admin', '~least-privilege', '~timestamps-logging-vty'],
    sources: [RFC(4251, 'The Secure Shell (SSH) Protocol Architecture'), XE]
  },
  {
    id: 'net-aaa', group: 'Security', title: 'AAA, TACACS+ and RADIUS',
    summary: 'Central authentication, authorization and accounting for device logins, with a local fallback.',
    keywords: ['aaa', 'aaa new-model', 'tacacs', 'tacacs+', 'radius', 'authentication', 'authorization', 'accounting', 'local fallback', 'method list', 'privilege level', 'command authorization', 'ise'],
    what: [
      '**AAA** sends device logins to central servers: **authentication** (who are you?), **authorization** (what may you do?) and **accounting** (what did you do?). **TACACS+** is typical for device administration; **RADIUS** for network access (802.1X, VPN).'
    ],
    how: [
      '- `aaa new-model` enables AAA; method lists say which sources to try in order: `aaa authentication login default group TACACS local` tries the TACACS+ servers, then the local user database **only if the servers do not respond** (not if they reject the password).',
      '- TACACS+ (TCP 49) encrypts the whole payload and supports per-command authorization; RADIUS (UDP 1812/1813) encrypts only the password.',
      '- `aaa authorization exec` and `aaa authorization commands 15` control privilege and individual commands; `aaa accounting commands 15` logs them.',
      '- Keep at least one local emergency account and test the fallback.'
    ],
    steps: [
      '```',
      'aaa new-model',
      'tacacs server ISE1',
      ' address ipv4 10.0.5.80',
      ' key <shared-secret>',
      'aaa group server tacacs+ TACACS',
      ' server name ISE1',
      'aaa authentication login default group TACACS local',
      'aaa authorization exec default group TACACS local',
      'aaa accounting commands 15 default start-stop group TACACS',
      '```'
    ],
    why: [
      'Central accounts can be disabled in one place when someone leaves, and command accounting answers "who changed this router?".'
    ],
    pitfalls: [
      'Typing `aaa new-model` without a working method list can change how console and VTY logins behave; configure and test in one session.',
      'The shared key must match on device and server.',
      'Without a local fallback, a server outage locks everyone out.'
    ],
    related: ['net-device-access', 'net-nac'],
    links: ['~aaa', '~tacacs'],
    sources: [RFC(8907, 'The TACACS+ Protocol'), RFC(2865, 'Remote Authentication Dial In User Service (RADIUS)')]
  },
  {
    id: 'net-copp', group: 'Security', title: 'Protecting the router itself: CoPP and uRPF',
    summary: 'Rate-limit traffic to the control plane and drop packets with spoofed source addresses.',
    keywords: ['copp', 'control plane policing', 'control-plane', 'service-policy', 'urpf', 'unicast reverse path forwarding', 'ip verify unicast source reachable-via', 'strict', 'loose', 'spoofing', 'anti-spoofing', 'ddos'],
    what: [
      '**Control Plane Policing (CoPP)** rate-limits traffic destined to the router’s own CPU (routing protocols, SSH, SNMP, ICMP) so floods cannot starve it. **uRPF** drops packets whose source address would not be routed back out the interface they arrived on, a basic anti-spoofing check.'
    ],
    how: [
      '- CoPP: classify traffic with ACLs and class maps, give each class a policer, then `control-plane` / `service-policy input COPP`. Routing protocols get generous limits, management traffic moderate, everything else little.',
      '- uRPF **strict** (`ip verify unicast source reachable-via rx`): the source must be reachable via **the same** interface; correct on single-homed edges, but drops legitimate traffic where routing is asymmetric.',
      '- uRPF **loose** (`reachable-via any`): the source just needs to exist in the routing table; safe with asymmetric routing, weaker protection. RFC 3704 discusses both.'
    ],
    steps: [
      '```',
      'interface GigabitEthernet0/0',
      ' ip verify unicast source reachable-via rx',
      'class-map match-any COPP-MGMT',
      ' match access-group name MGMT-PROTOCOLS',
      'policy-map COPP',
      ' class COPP-MGMT',
      '  police 256000 conform-action transmit exceed-action drop',
      'control-plane',
      ' service-policy input COPP',
      'show policy-map control-plane',
      '```'
    ],
    why: [
      'If the CPU is overwhelmed, routing adjacencies drop and the whole site goes dark. Spoofed sources are the raw material of many attacks.'
    ],
    pitfalls: [
      'A CoPP policy that is too tight drops routing protocol packets and breaks adjacencies.',
      'Strict uRPF on a multi-homed or asymmetric link drops valid traffic; use loose there.',
      'Test policers under normal load before tightening.'
    ],
    related: ['net-device-access', 'net-acls', 'net-qos'],
    links: ['~copp', '~urpf'],
    sources: [RFC(3704, 'Ingress Filtering for Multihomed Networks'), XE]
  },
  {
    id: 'net-ipsec-vpn', group: 'Security', title: 'IPsec site-to-site and remote-access VPNs',
    summary: 'Encrypted tunnels between sites or for remote users, and the settings both ends must agree on.',
    keywords: ['vpn', 'ipsec', 'ike', 'ikev1', 'ikev2', 'phase 1', 'phase 2', 'psk', 'pre-shared key', 'transform set', 'proposal', 'crypto map', 'interesting traffic', 'esp', 'udp 500', 'udp 4500', 'remote access', 'split tunnel', 'tunnel down'],
    what: [
      '**IPsec** encrypts and authenticates IP traffic between two endpoints. A **site-to-site VPN** joins two networks over the internet; a **remote-access VPN** connects individual users.'
    ],
    how: [
      '- **IKE** (IKEv2 today, IKEv1 on older setups) authenticates the peers (pre-shared key or certificates) and negotiates keys. IKE uses UDP 500, and UDP 4500 when NAT is detected; the protected traffic itself uses ESP (IP protocol 50) or ESP inside UDP 4500.',
      '- Both ends must agree on: peer addresses, authentication (same PSK or trusted certificates), encryption and integrity algorithms, Diffie-Hellman group, lifetimes, and **which traffic** is protected (crypto ACLs or tunnel interfaces). The traffic selectors must mirror each other.',
      '- The **underlay** must work first: each peer needs a route to the other’s public address.',
      '- Remote-access VPNs can use **split tunnelling** (only corporate prefixes through the tunnel) or full tunnelling; split DNS sends internal names to internal resolvers.',
      'Useful commands: `show crypto ikev2 sa`, `show crypto ipsec sa` (are packets being encrypted and decrypted?).'
    ],
    steps: [
      'Troubleshoot in order: can the peers reach each other (underlay)? Does IKE come up (authentication and proposals)? Do IPsec SAs exist? Do the encrypt/decrypt counters both increase? If only one increases, check the other side’s routing, NAT exemption or selectors.'
    ],
    why: [
      'Branches, partners and remote staff depend on VPNs. Nearly every failure is a mismatch between the two ends, so knowing the list of things that must match finds it quickly.'
    ],
    pitfalls: [
      'NAT applied to traffic that should enter the tunnel stops it matching the VPN; exempt it.',
      'Weak or legacy algorithms may be disabled by default in newer software.',
      'Split tunnelling sends non-corporate traffic outside your security controls; decide deliberately.'
    ],
    related: ['net-pki', 'net-gre-dmvpn', 'net-sse'],
    links: ['id:vpn-site-to-site', 'id:vpn-pki-trust', '~ccna-vpn', '~sec-vpn', '~remote-access-vpn', '~ipsec', '~svpn'],
    sources: [RFC(4301, 'Security Architecture for the Internet Protocol'), RFC(7296, 'Internet Key Exchange Protocol Version 2 (IKEv2)')]
  },
  {
    id: 'net-pki', group: 'Security', title: 'Certificates and PKI for VPNs',
    summary: 'Trust chains, validity dates, revocation and planning a CA rollover.',
    keywords: ['pki', 'certificate', 'ca', 'certificate authority', 'trustpoint', 'enrollment', 'crl', 'ocsp', 'expired certificate', 'rollover', 'root ca', 'chain', 'x.509', 'vpn won’t authenticate'],
    what: [
      'With certificate authentication, each VPN peer proves its identity with an X.509 **certificate** signed by a **certificate authority (CA)** that the other peer trusts.'
    ],
    how: [
      '- Each device stores its own certificate and the CA certificates it trusts (on IOS, in a **trustpoint**).',
      '- Validation checks the signature chain up to a trusted root, the validity dates (so the device clock must be right), the name or identity, and revocation (CRL or OCSP), if configured.',
      '- Common failures: CA not trusted on one side, certificate expired or not yet valid (wrong clock), revocation check that cannot reach the CRL server, identity mismatch.',
      '- **CA rollover**: install the new CA certificate on every peer **before** devices get certificates from it, then re-enrol, then retire the old CA.'
    ],
    steps: [
      '```',
      'show crypto pki certificates',
      'show crypto pki trustpoints',
      'show clock',
      '```',
      'Compare issuer, subject and validity dates on both peers, and confirm both clocks via NTP.'
    ],
    why: [
      'Certificates scale better and are harder to steal than shared keys, but they expire and chains change. Most certificate VPN outages are predictable and avoidable.'
    ],
    pitfalls: [
      'A wrong clock makes valid certificates look expired or not yet valid.',
      'Unreachable CRL servers can make validation fail; know your revocation-check setting.',
      'Track expiry dates; certificates expire on schedule, often on a weekend.'
    ],
    related: ['net-ipsec-vpn', 'net-ntp'],
    links: ['~pki', '~ca-rotation', '~ca-trust'],
    sources: [RFC(5280, 'Internet X.509 Public Key Infrastructure Certificate and CRL Profile')]
  },
  {
    id: 'net-ips', group: 'Security', title: 'Intrusion prevention (IPS) and Snort 3',
    summary: 'Inspect traffic against signatures, block attacks inline, and tune false positives without going blind.',
    keywords: ['ips', 'ids', 'intrusion prevention', 'intrusion detection', 'snort', 'snort 3', 'signature', 'rule', 'sid', 'inline', 'passive', 'false positive', 'tuning', 'suppress', 'threshold', 'alert', 'drop'],
    what: [
      'An **IDS** watches a copy of traffic and alerts; an **IPS** sits **inline** and can drop matching traffic. **Snort** (now Snort 3, used in Cisco Secure Firewall) matches packets and streams against rules (signatures).'
    ],
    how: [
      '- A rule has an action (alert, drop, block), a header (protocol, addresses, ports) and options (content matches, flow state), and is identified by GID:SID:revision.',
      '- Policies group rules by risk and performance trade-off; rule states can be set to alert only or to drop.',
      '- **False positives** (legitimate traffic matching a rule) are tuned narrowly: suppress the rule for a specific source or destination, add a threshold, or change one rule’s state. Disabling whole categories hides real attacks.',
      '- Inline deployments need a fail-open or fail-closed decision for when the inspection engine is overloaded or down.'
    ],
    steps: [
      '1. Confirm what was blocked from the event (rule SID, source, destination).',
      '2. Decide: true positive (keep blocking, investigate the host) or false positive (tune narrowly).',
      '3. Record the reason for every suppression and review it later.'
    ],
    why: [
      'An IPS stops known attacks such as SMB exploits or Telnet brute force on the wire, but only if it is tuned well enough that people trust its alerts.'
    ],
    pitfalls: [
      'Running everything in alert-only mode for months gives detection but no prevention.',
      'Broad suppressions create blind spots.',
      'Encrypted traffic cannot be inspected without decryption.'
    ],
    related: ['net-segmentation', 'net-endpoint', 'net-asa'],
    links: ['~sec-ips-', '~inline-ips', '~endpoint-ips', '~vector-ips', '~snort'],
    sources: [{ title: 'Cisco: Understand Snort 3 rules', url: 'https://www.cisco.com/c/en/us/support/docs/security/ios-intrusion-prevention-system-ips/218349-understand-snort3-rules.html' }, { title: 'Snort 3 (official site)', url: 'https://www.snort.org/snort3' }]
  },
  {
    id: 'net-nac', group: 'Security', title: 'Network access control: 802.1X, MAB and ISE',
    summary: 'Authenticate devices before they get network access, and quarantine the ones that fail.',
    keywords: ['nac', 'network access control', '802.1x', 'dot1x', 'mab', 'mac authentication bypass', 'ise', 'identity services engine', 'radius', 'dacl', 'downloadable acl', 'quarantine', 'vlan assignment', 'coa', 'change of authorization', 'posture', 'byod', 'guest'],
    what: [
      '**Network access control** decides at the switch port or Wi-Fi what each device may reach. **802.1X** authenticates users or devices with credentials or certificates; **MAB** uses the MAC address for devices that cannot do 802.1X (printers, cameras). Cisco **ISE** is the policy server (RADIUS) that makes the decisions.'
    ],
    how: [
      '- The switch (authenticator) relays the device’s credentials to ISE over RADIUS. ISE returns an authorization result: allow, a **VLAN**, a **downloadable ACL (dACL)**, or a security group tag.',
      '- Failing or unknown devices can be placed in a **quarantine** or guest VLAN with limited access.',
      '- **Change of Authorization (CoA)** lets ISE change a session’s access later (for example after a posture check fails or an EDR raises an alert).',
      '- BYOD and guest flows give personal devices internet access only, segmented from corporate networks.'
    ],
    steps: [
      '```',
      'aaa authentication dot1x default group ISE',
      'aaa authorization network default group ISE',
      'dot1x system-auth-control',
      'interface GigabitEthernet1/0/10',
      ' authentication port-control auto',
      ' dot1x pae authenticator',
      ' mab',
      'show access-session interface GigabitEthernet1/0/10 details',
      '```'
    ],
    why: [
      'An open network port lets anyone plug in. NAC ties access to identity and health, and can isolate a compromised device automatically.'
    ],
    pitfalls: [
      'Enforcing 802.1X everywhere at once locks out devices that cannot do it; start in monitor mode.',
      'MAB alone is weak because MAC addresses can be spoofed; combine it with profiling and limited access.',
      'RADIUS server outages need a defined fallback (critical VLAN) or nobody can connect.'
    ],
    related: ['net-aaa', 'net-port-security', 'net-segmentation', 'net-endpoint'],
    links: ['~-ise-', '~nac', '~byod'],
    sources: [{ title: 'Cisco Identity Services Engine configuration guides (index)', url: 'https://www.cisco.com/c/en/us/support/security/identity-services-engine/products-installation-and-configuration-guides-list.html' }, RFC(5176, 'Dynamic Authorization Extensions to RADIUS (CoA)')]
  },
  {
    id: 'net-segmentation', group: 'Security', title: 'Segmentation, least privilege and zero trust',
    summary: 'Separate users, servers and partners so one compromised device cannot reach everything.',
    keywords: ['segmentation', 'microsegmentation', 'least privilege', 'zero trust', 'ztna', 'lateral movement', 'pivot', 'containment', 'contractor', 'guest network', 'dmz', 'flow audit', 'trust zones'],
    what: [
      '**Segmentation** divides the network into zones (users, servers, management, guests, partners) and only allows the flows each one needs. **Zero trust**, as described by NIST, grants no implicit trust based on network location: every access is authenticated and authorised.'
    ],
    how: [
      '- Start from required flows: who needs which service on which port. Allow those, deny the rest (default deny).',
      '- Enforce with VLANs plus ACLs, firewalls between zones, NAC/dACLs per device, and identity-aware proxies (ZTNA) for applications.',
      '- **Containment**: when a host or contractor account misbehaves, narrow its access quickly (block its address, change its NAC result) while keeping evidence.',
      '- Verify with flow data that only the intended flows actually happen.'
    ],
    steps: [
      '1. List the zones and the flows between them.',
      '2. Implement allow rules for those flows and a logged deny for the rest.',
      '3. Review flow telemetry and deny logs; remove rules nobody uses.'
    ],
    why: [
      'Attackers rarely land where the valuable data is; they move sideways. Segmentation turns one compromised laptop into one incident instead of a company-wide breach.'
    ],
    pitfalls: [
      '"Temporary" any-any rules become permanent.',
      'Management interfaces in user VLANs undo the separation.',
      'Segmentation without monitoring cannot tell you when it is bypassed.'
    ],
    related: ['net-acls', 'net-asa', 'net-nac', 'net-netflow', 'net-sse'],
    links: ['~segment', '~containment', '~contractor', '~guest', '~stop-the-pivot', '~least-privilege', '~flow-audit', 'ch:Network security'],
    sources: [{ title: 'NIST SP 800-207: Zero Trust Architecture', url: 'https://csrc.nist.gov/pubs/sp/800/207/final' }]
  },
  {
    id: 'net-sse', group: 'Security', title: 'Security Service Edge: SWG, DNS security, CASB, DLP and ZTNA',
    summary: 'Cloud-delivered security for users wherever they are, and what each part inspects.',
    keywords: ['sse', 'security service edge', 'sase', 'swg', 'secure web gateway', 'dns security', 'dns-layer security', 'casb', 'dlp', 'data loss prevention', 'ztna', 'zero trust network access', 'content filtering', 'umbrella', 'secure access', 'split tunnel', 'egress'],
    what: [
      '**Security Service Edge (SSE)** delivers security controls from the cloud instead of from a central data-centre firewall. Cisco’s offering is Cisco Secure Access (which grew out of Umbrella).'
    ],
    how: [
      'Typical components:',
      '- **DNS-layer security**: blocks lookups of malicious or unwanted domains before a connection starts.',
      '- **Secure web gateway (SWG)**: proxies and inspects web traffic, applies URL and content policies.',
      '- **CASB**: visibility and control over SaaS application use.',
      '- **DLP**: detects sensitive data leaving the organisation.',
      '- **ZTNA**: gives users access to specific private applications after identity and device checks, instead of a full network-level VPN.',
      'Traffic reaches the service through client software, tunnels from branch routers, or DNS settings. What is not steered there (for example traffic excluded by split tunnelling) is not protected.'
    ],
    steps: [
      'When a site is blocked or allowed unexpectedly, check in order: is the traffic reaching the SSE service at all (DNS settings, tunnel, client)? Which policy matched? Is it an allow-list or category decision?'
    ],
    why: [
      'Remote and branch users no longer pass through the head-office firewall. SSE applies the same policy wherever they are.'
    ],
    pitfalls: [
      'Split-tunnel exceptions can quietly bypass inspection and DLP.',
      'Changing resolvers on a client (or DNS hijacking) bypasses DNS-layer security.',
      'TLS inspection has privacy and compatibility implications; plan exceptions.'
    ],
    related: ['net-dns', 'net-segmentation', 'net-endpoint', 'net-ipsec-vpn'],
    links: ['~sse', '~ztna', '~content-security', '~swg', '~dns-hijack'],
    sources: [{ title: 'Cisco Secure Access documentation', url: 'https://docs.sse.cisco.com' }, ZT]
  },
  {
    id: 'net-endpoint', group: 'Security', title: 'Endpoint protection, EDR/XDR and isolation',
    summary: 'Detect threats on the devices themselves, and cut a compromised host off the network quickly.',
    keywords: ['endpoint', 'edr', 'xdr', 'antivirus', 'endpoint protection', 'isolation', 'quarantine', 'host isolation', 'mac spoofing', 'endpoint ips', 'secure endpoint', 'telemetry'],
    what: [
      'Endpoint protection runs on laptops and servers: it blocks malware and records behaviour. **EDR** (endpoint detection and response) lets responders investigate and act on a host; **XDR** correlates endpoint, network, e-mail and identity signals.'
    ],
    how: [
      '- Agents report process, file and network activity to a central console.',
      '- **Isolation** cuts a host’s network access except to the management console, so it can be investigated without spreading the problem. The network can do the same through NAC (CoA to a quarantine VLAN or dACL) or ACLs.',
      '- Network and endpoint evidence complement each other: flows and IPS events show the traffic, EDR shows which process created it.'
    ],
    steps: [
      '1. Confirm the alert (which host, which process, which destination).',
      '2. Isolate the host (EDR isolation or NAC quarantine) and preserve evidence.',
      '3. Look for the same indicators on other hosts and in flow logs.',
      '4. Remediate, then restore access deliberately.'
    ],
    why: [
      'Most attacks start on an endpoint. Fast isolation limits the blast radius while you work out what happened.'
    ],
    pitfalls: [
      'Isolating before capturing volatile evidence can lose it; follow the response plan.',
      'Unmanaged devices have no agent; network controls must cover them.',
      'A spoofed MAC address can impersonate a trusted device; do not rely on MAC alone.'
    ],
    related: ['net-nac', 'net-ips', 'net-segmentation'],
    links: ['~endpoint'],
    sources: [ZT, RFC(5176, 'Dynamic Authorization Extensions to RADIUS (CoA)')]
  },
  {
    id: 'net-cloud-security', group: 'Security', title: 'Cloud network security',
    summary: 'Security groups, NAT gateways, published services and route leaks in cloud networks.',
    keywords: ['cloud', 'vpc', 'vnet', 'security group', 'network security group', 'nat gateway', 'dnat', 'cloud dmz', 'workload segmentation', 'shared responsibility', 'cloud bgp', 'transit gateway'],
    what: [
      'Cloud networks (VPCs/VNets) use the same ideas as on-premises networks (subnets, routing, NAT, firewalls), configured through the provider’s APIs, with the provider securing the underlying infrastructure and you securing your configuration (shared responsibility).'
    ],
    how: [
      '- **Security groups** are stateful filters attached to workloads or interfaces; they implement segmentation between tiers (web, app, database).',
      '- Publishing a service uses a load balancer or destination NAT (DNAT); outbound internet access for private workloads uses a NAT gateway.',
      '- Hybrid connectivity often runs BGP between on-premises routers and the cloud; filter what you announce and accept, exactly as with an ISP.',
      '- Expose only what must be public: management ports (SSH, RDP) should never be open to the internet.'
    ],
    steps: [
      'Review in order: which resources have public addresses or published ports? What do the security groups allow, and from where? Which prefixes are exchanged over BGP?'
    ],
    why: [
      'A single over-permissive rule in a cloud security group exposes a server to the whole internet immediately; scanners find it within minutes.'
    ],
    pitfalls: [
      'Rules allowing `0.0.0.0/0` to management ports.',
      'Accepting all routes from a cloud or partner peering can leak or hijack traffic.',
      'Configuration drift between environments; manage cloud networks as code.'
    ],
    related: ['net-nat', 'net-bgp-policy', 'net-segmentation'],
    links: ['~cloud'],
    sources: [ZT, RFC(4271, 'A Border Gateway Protocol 4 (BGP-4)')]
  },
  // ---------------- WAN, overlays and services ----------------
  {
    id: 'net-gre-dmvpn', group: 'WAN and overlays', title: 'GRE tunnels and DMVPN',
    summary: 'Overlay tunnels between sites, the recursive-routing trap, and DMVPN phases with NHRP.',
    keywords: ['gre', 'tunnel', 'interface tunnel', 'tunnel source', 'tunnel destination', 'recursive routing', 'dmvpn', 'mgre', 'nhrp', 'phase 1', 'phase 2', 'phase 3', 'spoke to spoke', 'hub', 'spoke', 'ipsec over gre', 'overlay', 'underlay'],
    what: [
      '**GRE** (Generic Routing Encapsulation, IP protocol 47) wraps packets in a new IP header, creating a point-to-point tunnel across another network. **DMVPN** builds many such tunnels dynamically between a hub and spokes using multipoint GRE and **NHRP**, usually protected with IPsec.'
    ],
    how: [
      '- `interface Tunnel0` / `tunnel source Gi0/0` / `tunnel destination 203.0.113.2` / an IP address on the tunnel. Routing protocols can run over it (GRE carries multicast, unlike plain IPsec).',
      '- **Recursive routing**: if the route to the tunnel destination is learned **through the tunnel itself**, the tunnel flaps ("temporarily disabled due to recursive routing"). The underlay route to the destination must stay outside the tunnel.',
      '- **DMVPN**: spokes register their public (NBMA) address with the hub (the NHRP server). Phase 1: all traffic via the hub. Phase 2: spokes build direct spoke-to-spoke tunnels. Phase 3: the hub sends NHRP redirects and spokes install shortcuts, allowing summarised routing (`ip nhrp redirect` on the hub, `ip nhrp shortcut` on spokes).',
      '- GRE adds overhead (24 bytes, more with IPsec): lower the tunnel MTU and TCP MSS to avoid fragmentation.'
    ],
    steps: [
      '```',
      'interface Tunnel0',
      ' ip address 172.16.0.2 255.255.255.0',
      ' ip mtu 1400',
      ' ip tcp adjust-mss 1360',
      ' tunnel source GigabitEthernet0/0',
      ' tunnel mode gre multipoint',
      ' ip nhrp network-id 1',
      ' ip nhrp nhs 172.16.0.1 nbma 203.0.113.1 multicast',
      ' ip nhrp shortcut',
      'show dmvpn',
      'show ip nhrp',
      '```'
    ],
    why: [
      'Overlays connect branches over any internet connection with full routing. DMVPN scales that to hundreds of sites without configuring every pair.'
    ],
    pitfalls: [
      'Advertising the tunnel destination’s network into the tunnel causes recursive routing.',
      'MTU problems show up as "small pings work, web pages hang".',
      'NHRP network IDs and authentication must match.'
    ],
    related: ['net-ipsec-vpn', 'net-vrf', 'net-ospf'],
    links: ['~-gre-', '~dmvpn'],
    sources: [RFC(2784, 'Generic Routing Encapsulation (GRE)'), RFC(2332, 'NBMA Next Hop Resolution Protocol (NHRP)')]
  },
  {
    id: 'net-vrf', group: 'WAN and overlays', title: 'VRF-lite and route leaking',
    summary: 'Several separate routing tables on one router, and controlled leaking between them.',
    keywords: ['vrf', 'vrf-lite', 'vrf definition', 'vrf forwarding', 'route leaking', 'route leak', 'route target', 'separate routing table', 'multi-tenant', 'show ip route vrf'],
    what: [
      'A **VRF** (virtual routing and forwarding instance) is an independent routing table on a router. Interfaces in different VRFs cannot reach each other unless routes are deliberately leaked, so one router can serve several isolated networks (guests, tenants, management).'
    ],
    how: [
      '- `vrf definition GUEST` / `address-family ipv4`; then `vrf forwarding GUEST` on an interface (this removes its IP address, so re-enter it).',
      '- Every command that deals with routes or tests needs the VRF: `show ip route vrf GUEST`, `ping vrf GUEST 10.50.0.1`, `router ospf 2 vrf GUEST`.',
      '- **Route leaking** shares selected routes between VRFs: static routes pointing to another VRF’s next hop/interface, or route targets with BGP.',
      '- VRF-lite (without MPLS) keeps the separation hop by hop, with a subinterface or link per VRF between routers.'
    ],
    steps: [
      '```',
      'vrf definition GUEST',
      ' address-family ipv4',
      'interface GigabitEthernet0/1.50',
      ' encapsulation dot1Q 50',
      ' vrf forwarding GUEST',
      ' ip address 10.50.0.1 255.255.255.0',
      'show ip route vrf GUEST',
      'ping vrf GUEST 10.50.0.10',
      '```'
    ],
    why: [
      'VRFs give strong separation without separate hardware, and controlled leaking allows exactly the shared services (DNS, internet) each segment needs.'
    ],
    pitfalls: [
      'A ping without `vrf` uses the global table and fails misleadingly.',
      'Adding `vrf forwarding` to an interface deletes its IP address.',
      'Leaking too much undoes the isolation.'
    ],
    related: ['net-mpls', 'net-gre-dmvpn', 'net-segmentation'],
    links: ['~vrf'],
    sources: [RFC(4364, 'BGP/MPLS IP Virtual Private Networks (VPNs)'), XE]
  },
  {
    id: 'net-mpls', group: 'WAN and overlays', title: 'MPLS, LDP and L3VPN',
    summary: 'Label switching in provider cores, and how customer routes travel separately in BGP/MPLS VPNs.',
    keywords: ['mpls', 'label', 'ldp', 'lsp', 'pe', 'ce', 'p router', 'l3vpn', 'vpnv4', 'route distinguisher', 'rd', 'route target', 'rt', 'as-override', 'mpls ip', 'show mpls ldp neighbor'],
    what: [
      '**MPLS** forwards packets by short labels instead of IP lookups at every hop. **LDP** distributes labels for IGP routes. **BGP/MPLS L3VPNs** let a provider carry many customers’ routes separately, using VRFs on the provider edge (PE) routers.'
    ],
    how: [
      '- `mpls ip` on core interfaces (with an IGP running) starts LDP; `show mpls ldp neighbor` and `show mpls forwarding-table` verify.',
      '- Each customer has a VRF on the PE. A **route distinguisher (RD)** makes overlapping customer prefixes unique as VPNv4 routes; **route targets (RT)** say which VRFs import which routes.',
      '- PEs exchange VPNv4 routes with MP-BGP; the core (P) routers only switch labels and do not know customer routes.',
      '- When a customer uses the same AS number at several sites, BGP loop prevention rejects routes containing its own AS; the PE can rewrite it with `as-override` (or the CE can use `allowas-in`).'
    ],
    steps: [
      '```',
      'interface GigabitEthernet0/1',
      ' mpls ip',
      'vrf definition CUST-A',
      ' rd 65000:1',
      ' address-family ipv4',
      '  route-target both 65000:1',
      'router bgp 65000',
      ' address-family ipv4 vrf CUST-A',
      '  neighbor 192.0.2.2 remote-as 65010',
      '  neighbor 192.0.2.2 as-override',
      'show bgp vpnv4 unicast all',
      '```'
    ],
    why: [
      'Most enterprise WANs bought from a provider are MPLS L3VPNs. Understanding RDs, RTs and as-override explains why a site does or does not see the others.'
    ],
    pitfalls: [
      'RD and RT are different things: the RD makes routes unique, the RT controls import and export.',
      'LDP needs the IGP to reach each router’s LDP router-ID (usually a loopback).',
      'Missing route-target import means the routes arrive at the PE but never enter the VRF.'
    ],
    related: ['net-vrf', 'net-bgp'],
    links: ['~mpls', '~pece'],
    sources: [RFC(3031, 'Multiprotocol Label Switching Architecture'), RFC(5036, 'LDP Specification'), RFC(4364, 'BGP/MPLS IP Virtual Private Networks (VPNs)')]
  },
  {
    id: 'net-qos', group: 'WAN and overlays', title: 'QoS: classification, LLQ, shaping and policing',
    summary: 'Protect voice and critical traffic on busy links: mark, queue, shape and police.',
    keywords: ['qos', 'quality of service', 'dscp', 'ef', 'cos', 'classification', 'marking', 'class-map', 'policy-map', 'service-policy', 'llq', 'priority', 'cbwfq', 'bandwidth', 'shaping', 'policing', 'hqos', 'shaper', 'voice', 'congestion', 'saturated uplink'],
    what: [
      'QoS decides which traffic suffers when a link is congested. Voice and video need low delay and loss; backups can wait.'
    ],
    how: [
      '- **Classify and mark**: identify traffic (ACLs, NBAR, existing markings) and set **DSCP** in the IP header (EF, value 46, for voice; AF classes for others) as close to the source as possible.',
      '- **Queue** on the congested egress interface with the MQC model: `class-map` → `policy-map` → `service-policy output`. `priority` gives a strict-priority (LLQ) queue with a policed limit; `bandwidth` guarantees a share (CBWFQ) to other classes.',
      '- **Shaping** buffers traffic to a rate below the interface speed (for example when the provider sells 50 Mbps on a 1 Gbps port), so queuing happens where you control it.',
      '- **Hierarchical QoS**: a parent policy shapes to the contracted rate and a child policy queues inside it.',
      '- **Policing** drops or re-marks traffic above a rate instead of buffering it.'
    ],
    steps: [
      '```',
      'class-map match-any VOICE',
      ' match dscp ef',
      'policy-map CHILD',
      ' class VOICE',
      '  priority percent 20',
      ' class class-default',
      '  fair-queue',
      'policy-map WAN-SHAPE',
      ' class class-default',
      '  shape average 50000000',
      '  service-policy CHILD',
      'interface GigabitEthernet0/0',
      ' service-policy output WAN-SHAPE',
      'show policy-map interface GigabitEthernet0/0',
      '```'
    ],
    why: [
      'Without QoS, a large download makes calls choppy. With it, the business decides what wins during congestion.'
    ],
    pitfalls: [
      'Queuing on a 1 Gbps interface does nothing if the real bottleneck is the provider’s 50 Mbps; shape first.',
      'Too much priority traffic starves everything else (that is why LLQ is policed).',
      'Markings from untrusted endpoints should be re-marked at the edge.'
    ],
    related: ['net-copp', 'net-troubleshooting'],
    links: ['~qos', 'id:decide-saturated-uplink'],
    sources: [RFC(2474, 'Definition of the Differentiated Services Field (DS Field)'), RFC(3246, 'An Expedited Forwarding PHB')]
  },
  {
    id: 'net-multicast', group: 'WAN and overlays', title: 'Multicast: PIM sparse mode, RPs and Auto-RP',
    summary: 'Deliver one stream to many receivers, and why sparse mode needs a rendezvous point.',
    keywords: ['multicast', 'pim', 'pim sparse mode', 'pim-sm', 'rp', 'rendezvous point', 'auto-rp', 'bsr', 'igmp', 'iptv', 'ip multicast-routing', 'rpf', 'group address', '224.0.0.0'],
    what: [
      '**Multicast** sends one stream to many receivers (IPTV, market data, software distribution), replicated by routers only where receivers exist. **PIM** builds the distribution trees; **IGMP** tells routers which hosts want which group.'
    ],
    how: [
      '- `ip multicast-routing` globally and `ip pim sparse-mode` on every interface in the path.',
      '- In sparse mode, receivers’ routers join towards a **rendezvous point (RP)** and sources register with it; traffic can then switch to the shortest path. Every router must agree on the RP for a group: static (`ip pim rp-address`), Auto-RP or BSR.',
      '- With **Auto-RP**, RP announcements go to the groups 224.0.1.39 and 224.0.1.40; on sparse-mode-only interfaces routers need `ip pim autorp listener` to pass them.',
      '- **RPF check**: multicast is accepted only on the interface the router would use to reach the source (or RP); a unicast routing mismatch silently drops streams.'
    ],
    steps: [
      '```',
      'ip multicast-routing',
      'ip pim autorp listener',
      'interface GigabitEthernet0/1',
      ' ip pim sparse-mode',
      'show ip pim neighbor',
      'show ip pim rp mapping',
      'show ip mroute',
      '```'
    ],
    why: [
      'Sending a TV stream separately to 500 viewers would need 500 times the bandwidth; multicast sends it once per link.'
    ],
    pitfalls: [
      'One interface without PIM in the path breaks the tree.',
      'Routers that disagree on the RP never join source and receivers.',
      'RPF failures come from unicast routing, not from multicast configuration.'
    ],
    related: ['net-ospf', 'net-routing-decisions'],
    links: ['~pim', '~autorp'],
    sources: [RFC(7761, 'Protocol Independent Multicast - Sparse Mode (PIM-SM)'), RFC(3376, 'Internet Group Management Protocol, Version 3')]
  },
  {
    id: 'net-automation', group: 'WAN and overlays', title: 'Network automation: golden configs, drift, RESTCONF and CI/CD',
    summary: 'Push the same reviewed baseline to every device, detect drift, and roll back safely.',
    keywords: ['automation', 'network automation', 'golden config', 'baseline', 'drift', 'remediation', 'restconf', 'yang', 'netconf', 'ansible', 'ci/cd', 'rollback', 'intent', 'telemetry', 'api', 'rbac', 'eem', 'programmability'],
    what: [
      'Network automation replaces hand-typed changes with reviewed, repeatable ones: a **golden configuration** (baseline) defines how every device should look, tools push it, and **drift detection** finds devices that differ.'
    ],
    how: [
      '- Store intended configuration (or data that templates render into it) in version control; changes go through review and automated tests (CI).',
      '- Push with APIs (RESTCONF/NETCONF with YANG models) or tools such as Ansible; prefer idempotent operations so re-running is safe.',
      '- Compare running state with intent regularly; remediate drift automatically or open a ticket.',
      '- Plan rollback: keep the previous version, and on IOS use `configure replace` or archive-based rollback when a deployment fails its checks.',
      '- Restrict API accounts with role-based access control; an automation account with full rights is a high-value target.',
      'The Automation Sysadmin workspace covers the Python and API side of this in depth.'
    ],
    steps: [
      '```',
      'curl -k -u admin:**** -H "Accept: application/yang-data+json" \\',
      '  https://router1/restconf/data/ietf-interfaces:interfaces',
      '```',
      'On the device: `restconf` and an HTTPS server must be enabled; `show running-config | include ntp|logging` compared with the baseline shows drift by hand.'
    ],
    why: [
      'Manual changes drift and repeat mistakes across hundreds of devices. Automation makes every device consistent and every change reviewable.'
    ],
    pitfalls: [
      'An automation bug is deployed everywhere at once; test and stage changes.',
      'Out-of-band manual fixes reappear as drift and may be "fixed" back by the tool.',
      'Store credentials for automation in a vault, not in scripts.'
    ],
    related: ['net-ip-sla', 'net-device-access', 'net-netflow'],
    links: ['~automation', '~restconf', '~netops-telemetry', '~eem-syslog'],
    sources: [RFC(8040, 'RESTCONF Protocol'), RFC(7950, 'The YANG 1.1 Data Modeling Language')]
  }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = T; else g.TopicGuide.register('network', T);
})(typeof window !== 'undefined' ? window : globalThis);
