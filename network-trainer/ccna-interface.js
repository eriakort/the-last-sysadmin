(function (global) {
  'use strict';

  const CCNA_VERSIONS = {
    'v1.1': {
      id: 'v1.1',
      label: '200-301 v1.1',
      window: 'Current exam · valid through Feb 2, 2027',
      domains: [
        {
          id: '1.0 Network Fundamentals',
          weight: 20,
          focus: 'Topologies, cabling, TCP/UDP, IPv4/IPv6 addressing & VLSM subnetting, switching & wireless concepts',
          summary: 'Establishes the OSI/TCP-IP mental model for how frames and packets move across campus networks. Covers collapsed-core, spine-leaf, SOHO, and cloud architectures; copper vs single/multimode fiber media; TCP reliable windowing vs UDP datagrams; binary IPv4 VLSM subnetting; IPv6 global/link-local addressing; MAC learning; and RF wireless channels/SSIDs.',
          studyUrl: 'https://learningnetwork.cisco.com/s/ccna-exam-topics',
          studyLabel: 'Cisco Learning Network · CCNA Exam Topics'
        },
        {
          id: '2.0 Network Access',
          weight: 20,
          focus: 'VLANs & 802.1Q trunks, EtherChannel (LACP), Rapid PVST+ STP, CDP/LLDP, port security',
          summary: 'Focuses on Layer 2 switching reliability and wireless LAN access. Master configuring access ports and 802.1Q trunks without native-VLAN mismatches, preventing loops via Rapid PVST+ root selection and PortFast/BPDU Guard, bundling redundant links cleanly with LACP EtherChannel, discovering neighbors via CDP/LLDP, and onboarding WLC/AP wireless segments.',
          studyUrl: 'https://www.cisco.com/c/en/us/support/docs/lan-switching/8021q/17056-741-4.html',
          studyLabel: 'Cisco Docs · VLANs, 802.1Q Trunks & Switching'
        },
        {
          id: '3.0 IP Connectivity',
          weight: 25,
          focus: 'Routing tables & longest-prefix match, IPv4/IPv6 static routes, single-area OSPFv2, FHRP (HSRP/VRRP)',
          summary: 'The highest-weighted routing core of the CCNA exam. Explains how routers select paths using longest-prefix match first, then Administrative Distance and metric; configuring IPv4/IPv6 static and default routes; building single-area OSPFv2 neighbor adjacencies with DR/BDR, router-IDs, and passive interfaces; and ensuring default-gateway high availability via HSRP/VRRP.',
          studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/open-shortest-path-first-ospf/7039-1.html',
          studyLabel: 'Cisco Docs · IP Routing & OSPFv2 Design Guide'
        },
        {
          id: '4.0 IP Services',
          weight: 10,
          focus: 'NAT/PAT, NTP, DHCP & DHCP relay, DNS, SNMP, Syslog, QoS PHB, SSH, TFTP/FTP',
          summary: 'Covers essential infrastructure services that keep networks usable and observable. Learn inside/outside NAT and PAT overload translation, DHCP address leasing and ip helper-address relays across VLANs, DNS name resolution, NTP clock alignment, Syslog severity levels (0–7) & SNMP monitoring, SSH device access, and QoS queuing/DSCP marking.',
          studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/network-address-translation-nat/26704-nat-faq-00.html',
          studyLabel: 'Cisco Docs · NAT, DHCP, NTP & IP Services'
        },
        {
          id: '5.0 Security Fundamentals',
          weight: 15,
          focus: 'Threats & hardening, extended ACLs, Layer 2 port security/DAI/DHCP snooping, AAA, VPNs',
          summary: 'Introduces defense-in-depth from Layer 2 jacks to WAN perimeters. Covers CIA triad concepts, password/device hardening, top-down standard and extended IPv4 ACLs, Layer 2 defenses (Port-Security, DHCP Snooping, Dynamic ARP Inspection), RADIUS/TACACS+ AAA, WPA2/WPA3 wireless encryption, and site-to-site/remote-access IPsec VPNs.',
          studyUrl: 'https://www.cisco.com/c/en/us/support/docs/security/ios-firewall/23602-confaccesslists.html',
          studyLabel: 'Cisco Docs · ACLs & Infrastructure Security'
        },
        {
          id: '6.0 Automation and Programmability',
          weight: 10,
          focus: 'SDN/controller architecture, REST APIs, JSON, Ansible/Terraform, generative & predictive AI in NetOps',
          summary: 'Explains how modern controller-led automation replaces fragile manual CLI repetition. Understand northbound/southbound SDN APIs (Cisco Catalyst Center), REST HTTP CRUD methods with JSON encoding, configuration-management tools (Ansible playbooks, Terraform) for idempotency, and how predictive/generative AI supports anomaly detection and NetOps workflows.',
          studyUrl: 'https://developer.cisco.com/learning/tracks/devnet-beginner/',
          studyLabel: 'Cisco DevNet · Programmability & Automation'
        }
      ]
    },
    'v2.0': {
      id: 'v2.0',
      label: '200-301 v2.0',
      window: 'Next revision · first test date Feb 3, 2027 (v1.1 retires Feb 2, 2027)',
      domains: [
        {
          id: '1.0 Network Infrastructure and Connectivity',
          weight: 25,
          focus: 'Diagnose cabling, virtualization, IPv4/IPv6 addressing, wireless RF and DHCPv4 end-host connectivity',
          objectives: [
            { id: '1.1', text: 'Diagnose interface and cable issues: collisions, errors, duplex, speed, distance, interface, signal levels, pin-out and cable types.' },
            { id: '1.2', text: 'Describe the role and function of hypervisors, virtual machines and containers.' },
            { id: '1.3', text: 'Troubleshoot IPv4 address configuration, assignment and subnetting (public versus private).' },
            { id: '1.4', text: 'Troubleshoot IPv6 address configuration, assignment and prefix sizing (unicast, modified EUI-64).' },
            { id: '1.5', text: 'Describe wireless principles: band and channel selection, RF characteristics, security protocols and interference.' },
            { id: '1.6', text: 'Troubleshoot wired and wireless client connectivity, including IP configuration, reachability and wireless security parameters on Windows, macOS and Linux.' },
            { id: '1.7', text: 'Troubleshoot DHCPv4 client, server and relay operation on IOS devices.' }
          ],
          summary: 'The diagnostic foundation of the 2027 exam. Candidates read interface counters to separate physical faults from configuration faults, troubleshoot host IPv4/IPv6 addressing (masks, gateways, EUI-64 and prefix sizing), reason about hypervisors, VMs and containers, and fix DHCPv4 client/server/relay plus wireless association problems from the endpoint up.',
          studyUrl: 'https://learningnetwork.cisco.com/s/ccna-v2-exam-topics',
          studyLabel: 'Cisco Learning Network · CCNA v2.0 Exam Topics'
        },
        {
          id: '2.0 Switching and Network Access',
          weight: 25,
          focus: 'Build and verify access connectivity: trunks, LACP port-channels, SVIs, edge port attributes and Rapid PVST+',
          objectives: [
            { id: '2.1', text: 'Configure infrastructure connectivity: Layer 2/Layer 3 physical interfaces, 802.1Q trunks, Layer 2/Layer 3 LACP port-channels and SVIs.' },
            { id: '2.2', text: 'Configure Layer 2 switch port attributes for edge-host connectivity (VLAN, PoE, port channel, LACP) for desktops, printers, IoT, standalone and controller-managed APs, VoIP phones, virtualized hosts and appliances.' },
            { id: '2.3', text: 'Validate the accuracy of network documentation using CDP and LLDP.' },
            { id: '2.4', text: 'Troubleshoot basic Layer 2/Layer 3 connectivity and device operations using show commands (including show logs), ping, extended ping, traceroute and packet capture output.' },
            { id: '2.5', text: 'Configure Rapid PVST+: root port/root bridge (primary and secondary) and port names, port states and roles, PortFast, root guard, loop guard and BPDU guard.' }
          ],
          summary: 'Moves from describing Layer 2 to building and validating it. Covers switch-to-switch and switch-to-router connectivity through trunks, LACP EtherChannels and SVIs, correct edge-port treatment for phones, APs, IoT and virtualized hosts, documentation checks with CDP/LLDP, structured troubleshooting with logs, extended ping, traceroute and packet captures, and hardening Rapid PVST+ with root placement and guard features.',
          studyUrl: 'https://www.cisco.com/c/en/us/support/docs/lan-switching/spanning-tree-protocol/5234-5.html',
          studyLabel: 'Cisco Docs · Switching, Trunks & STP Troubleshooting'
        },
        {
          id: '3.0 IP Routing',
          weight: 20,
          focus: 'Read routing tables, repair static routes, configure single-area OSPFv2/OSPFv3 and interpret HSRP/VRRP status',
          objectives: [
            { id: '3.1', text: 'Interpret the routing table to identify the next hop: routing protocol, prefix/mask, administrative distance, metric and default route.' },
            { id: '3.2', text: 'Troubleshoot IPv4 and IPv6 static routing: default, network, host and floating static routes.' },
            { id: '3.3', text: 'Configure single-area OSPFv2 for IPv4 and OSPFv3 for IPv6: neighbor adjacencies, point-to-point, broadcast (DR/BDR) and router ID.' },
            { id: '3.4', text: 'Interpret the operational status of FHRP (HSRP and VRRP).' }
          ],
          summary: 'Routing is now judged by correct interpretation and repair rather than breadth. Candidates read administrative distance, metrics and prefix lengths to predict the installed next hop, fix default/network/host/floating static routes for both address families, configure single-area OSPFv2 and OSPFv3 (adjacency, network type, DR/BDR, router ID), and read HSRP/VRRP state to confirm gateway redundancy.',
          studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/open-shortest-path-first-ospf/7039-1.html',
          studyLabel: 'Cisco Docs · IP Routing, OSPF & FHRP Diagnostics'
        },
        {
          id: '4.0 Network Services and Security',
          weight: 20,
          focus: 'AAA for management, SFTP/SCP file handling, NAT/PAT, DNS records, IPsec VPNs, IPv4 ACLs and Layer 2 security',
          objectives: [
            { id: '4.1', text: 'Configure devices with local usernames and as an AAA client (TACACS+ and RADIUS) for management access.' },
            { id: '4.2', text: 'Manage device configuration and software files using SFTP/SCP.' },
            { id: '4.3', text: 'Configure NAT/PAT on IOS XE routers.' },
            { id: '4.4', text: 'Diagnose DNS record issues (A, AAAA, CNAME, MX, NS, PTR).' },
            { id: '4.5', text: 'Describe IPsec remote-access and site-to-site VPNs, including protocols and transport modes.' },
            { id: '4.6', text: 'Configure IPv4 ACLs (standard, extended, numbered, named).' },
            { id: '4.7', text: 'Configure Layer 2 security features: DHCP snooping, dynamic ARP inspection, storm control, RA guard and port security.' }
          ],
          summary: 'Combines management-plane services with edge enforcement. Covers local users plus TACACS+/RADIUS AAA client configuration, transferring configurations and images with SFTP/SCP, NAT/PAT on IOS XE, diagnosing A/AAAA/CNAME/MX/NS/PTR records, describing IPsec remote-access versus site-to-site and transport versus tunnel mode, IPv4 standard/extended/numbered/named ACLs, and Layer 2 protections from DHCP snooping and DAI to storm control, RA guard and port security.',
          studyUrl: 'https://www.cisco.com/c/en/us/support/docs/security/ios-firewall/23602-confaccesslists.html',
          studyLabel: 'Cisco Docs · Services, ACLs & VPN Reference'
        },
        {
          id: '5.0 AI and Network Operations and Management',
          weight: 10,
          focus: 'Agentic and generative AI in operations, management approaches and IaC, SNMP, Ansible and syslog interpretation',
          objectives: [
            { id: '5.1', text: 'Describe the role of agentic AI in network operations.' },
            { id: '5.2', text: 'Select a prompt for a generative AI system: data classification, output format, persona and instructions.' },
            { id: '5.3', text: 'Compare network management approaches: device-based, cloud-based, controller-based, automation-based and infrastructure as code.' },
            { id: '5.4', text: 'Describe the function of SNMP.' },
            { id: '5.5', text: 'Use configuration management mechanisms such as Ansible to execute commands.' },
            { id: '5.6', text: 'Interpret syslog message content, severity levels and facilities.' }
          ],
          summary: 'The smallest domain but entirely rewritten for the AI era. Covers what agentic AI can and cannot do in operations (bounded actions, verification, human approval), how to write a usable generative-AI prompt (data classification, output format, persona, instructions), comparing device-based, cloud-based, controller-based, automation-based and IaC management, SNMP monitoring roles, running commands through Ansible inventories/playbooks, and decoding syslog severity levels and facilities.',
          studyUrl: 'https://developer.cisco.com/learning/tracks/devnet-beginner/',
          studyLabel: 'Cisco DevNet · AI NetOps & Automation'
        }
      ]
    }
  };


  const V2_DOMAIN_MAP = {
    'ccna-subnet-basics': '1.0 Network Infrastructure and Connectivity',
    'ccna-subnet-vlsm-gateway': '1.0 Network Infrastructure and Connectivity',
    'ccna-ipv6-addressing': '1.0 Network Infrastructure and Connectivity',
    'ccna-nat-overload-egress': '1.0 Network Infrastructure and Connectivity',
    'ccna-vlan-access': '2.0 Switching and Network Access',
    'ccna-trunk-allowed-vlan': '2.0 Switching and Network Access',
    'ccna-stp-root-election': '2.0 Switching and Network Access',
    'ccna-etherchannel-lacp': '2.0 Switching and Network Access',
    'ccna-port-security-recovery': '2.0 Switching and Network Access',
    'ccna-static-route': '3.0 IP Routing',
    'ccna-ipv6-static-route': '3.0 IP Routing',
    'ccna-ospf-single-area': '3.0 IP Routing',
    'ccna-hsrp-failover': '3.0 IP Routing',
    'ccna-vrrp-failover': '3.0 IP Routing',
    'ccna-ebgp-peering': '3.0 IP Routing',
    'ccna-bgp-prefix-filtering': '3.0 IP Routing',
    'ccna-dhcp-relay': '4.0 Network Services and Security',
    'ccna-ntp-time-synchronization': '4.0 Network Services and Security',
    'ccna-centralized-syslog': '4.0 Network Services and Security',
    'ccna-dns-resolution': '4.0 Network Services and Security',
    'ccna-extended-acl': '4.0 Network Services and Security',
    'ccna-static-pat-publishing': '4.0 Network Services and Security',
    'ccna-vpn-pki-trust': '4.0 Network Services and Security',
    'ccna-edge-acl-service-policy': '4.0 Network Services and Security',
    'ccna-automation-baseline': '5.0 AI and Network Operations and Management',
    'ccna-ospf-passive-interface-recovery': '3.0 IP Routing',
    'ccna-dhcp-relay-target-recovery': '4.0 Network Services and Security',
    'ccna-trunk-native-vlan-recovery': '2.0 Switching and Network Access',
    'ccna-access-vlan-misassignment-recovery': '2.0 Switching and Network Access',
    'ccna-missing-vlan-database-recovery': '2.0 Switching and Network Access',
    'ccna-trunk-allowed-vlan-recovery': '2.0 Switching and Network Access',
    'ccna-access-port-mode-recovery': '2.0 Switching and Network Access',
    'ccna-etherchannel-member-recovery': '2.0 Switching and Network Access',
    'ccna-admin-down-access-port-recovery': '2.0 Switching and Network Access',
    'ccna-static-route-next-hop-recovery': '3.0 IP Routing',
    'ccna-default-route-recovery': '3.0 IP Routing',
    'ccna-ospf-network-advertisement-recovery': '3.0 IP Routing',
    'ccna-ospf-area-mismatch-recovery': '3.0 IP Routing',
    'ccna-bgp-remote-as-recovery': '3.0 IP Routing',
    'ccna-static-route-prefix-recovery': '3.0 IP Routing',
    'ccna-dhcp-default-gateway-recovery': '4.0 Network Services and Security',
    'ccna-dhcp-dns-server-recovery': '4.0 Network Services and Security',
    'ccna-ntp-server-recovery': '4.0 Network Services and Security',
    'ccna-dhcp-pool-capacity-recovery': '4.0 Network Services and Security',
    'ccna-dhcp-excluded-range-recovery': '4.0 Network Services and Security',
    'ccna-syslog-collector-recovery': '4.0 Network Services and Security',
    'ccna-syslog-severity-threshold-recovery': '4.0 Network Services and Security',
    'ccna-portfast-bpdu-guard': '2.0 Switching and Network Access',
    'ccna-cdp-lldp-discovery': '2.0 Switching and Network Access',
    'ccna-ospf-dr-election': '3.0 IP Routing',
    'ccna-snmp-community': '4.0 Network Services and Security',
    'ccna-root-guard': '2.0 Switching and Network Access',
    'ccna-ospf-passive-interface': '3.0 IP Routing',
    'ccna-ipv6-basic-addressing': '1.0 Network Infrastructure and Connectivity',
    'ccna-dhcp-snooping-dai': '4.0 Network Services and Security',
    'ccna-port-security': '4.0 Network Services and Security',
    'ccna-ospfv3-adjacency': '3.0 IP Routing',
    'ccna-ospf-area-range': '3.0 IP Routing',
    'ccna-standard-acl': '4.0 Network Services and Security',
    'ccna-intervlan-svi-routing': '2.0 Switching and Network Access',
    'ccna-floating-static-route': '3.0 IP Routing',
    'ccna-ssh-management-hardening': '4.0 Network Services and Security',
    'ccna-storm-control-access': '2.0 Switching and Network Access',
    'ccna-automation-drift-remediation': '5.0 AI and Network Operations and Management',
    'ccna-restconf-json-api': '5.0 AI and Network Operations and Management',
    'ccna-speed-duplex-link-recovery': '1.0 Network Infrastructure and Connectivity',
    'ccna-tcp-udp-vlsm-connectivity': '1.0 Network Infrastructure and Connectivity',
    'ccna-aaa-tacacs-local-fallback': '4.0 Network Services and Security'
  };

  // ---- CCNA v2.0 quiz-bank tagging -------------------------------------------
  // The 200-301 v2.0 blueprint (first test date Feb 3, 2027) replaces the six v1.1
  // domains with five. Quiz questions are authored against the v1.1 domain names,
  // so every CCNA question is tagged with the v2.0 domain it belongs to. The
  // default is a straight v1.1 -> v2.0 domain mapping; overrides cover objectives
  // whose home moved (syslog/SNMP into operations, wireless security into 1.5).
  const CCNA_V2_QUIZ_DOMAIN_MAP = {
    '1.0 Network Fundamentals': '1.0 Network Infrastructure and Connectivity',
    '2.0 Network Access': '2.0 Switching and Network Access',
    '3.0 IP Connectivity': '3.0 IP Routing',
    '4.0 IP Services': '4.0 Network Services and Security',
    '5.0 Security Fundamentals': '4.0 Network Services and Security',
    '6.0 Automation and Programmability': '5.0 AI and Network Operations and Management'
  };

  const CCNA_V2_QUIZ_OVERRIDES = {
    'q-ccna-97': '5.0 AI and Network Operations and Management',   // syslog severity -> 5.6
    'q-ccna-112': '5.0 AI and Network Operations and Management',  // syslog source interface -> 5.6
    'q-ccna-130': '5.0 AI and Network Operations and Management',  // syslog severity -> 5.6
    'q-ccna-98': '5.0 AI and Network Operations and Management',   // SNMPv3 security -> 5.4
    'q-ccna-125': '5.0 AI and Network Operations and Management',  // SNMP polling -> 5.4
    'q-ccna-63': '1.0 Network Infrastructure and Connectivity',    // wireless security protocols -> 1.5
    'q-ccna-90': '1.0 Network Infrastructure and Connectivity',    // WPA3 -> 1.5
    'q-ccna-106': '1.0 Network Infrastructure and Connectivity'    // WPA2 Enterprise -> 1.5
  };

  // v1.1 objectives that v2.0 dropped (NTP, QoS, REST/JSON data formats). The
  // questions stay in the bank for practice but are flagged as legacy.
  const CCNA_V2_LEGACY_IDS = [
    'q-ccna-79', 'q-ccna-118',  // NTP client/server roles
    'q-ccna-116',               // QoS classification and marking
    'q-ccna-82', 'q-ccna-91', 'q-ccna-100', 'q-ccna-101' // REST/JSON data formats
  ];

  function ccnaV2QuizDomain(question) {
    if (!question) return null;
    if (question.v2) return question.v2;
    return CCNA_V2_QUIZ_OVERRIDES[question.id] ||
      CCNA_V2_QUIZ_DOMAIN_MAP[question.domain] ||
      '1.0 Network Infrastructure and Connectivity';
  }

  // Delta questions written for v2.0-only objectives. They are excluded from the
  // v1.1 view so a candidate sitting the retiring exam never practises 2027 material.
  const CCNA_V2_DELTA_PREFIX = 'q-ccna2-';

  function tagCCNAv2Questions(bank) {
    const legacy = new Set(CCNA_V2_LEGACY_IDS);
    for (const q of Array.isArray(bank) ? bank : []) {
      if (!q || typeof q !== 'object') continue;
      q.v2 = ccnaV2QuizDomain(q);
      q.v2Legacy = legacy.has(q.id);
      q.v2Only = String(q.id || '').indexOf(CCNA_V2_DELTA_PREFIX) === 0 || !!q.v2Only;
    }
    return bank;
  }

  // Weight alignment report: how the tagged bank distributes against the v2.0
  // domain weights, so the UI and tests can show whether practice matches the exam.
  function ccnaV2QuizCoverage(bank) {
    const buckets = new Map();
    for (const d of CCNA_VERSIONS['v2.0'].domains) {
      buckets.set(d.id, { domain: d.id, weight: d.weight, total: 0, legacy: 0, objectives: {} });
    }
    let total = 0;
    for (const q of Array.isArray(bank) ? bank : []) {
      const bucket = buckets.get(ccnaV2QuizDomain(q));
      if (!bucket) continue;
      total++;
      bucket.total++;
      if (CCNA_V2_LEGACY_IDS.indexOf(q.id) !== -1) bucket.legacy++;
      if (q.objective) bucket.objectives[q.objective] = (bucket.objectives[q.objective] || 0) + 1;
    }
    const domains = [...buckets.values()].map(b => ({
      ...b,
      sharePct: total ? Math.round((b.total / total) * 1000) / 10 : 0,
      deltaPct: total ? Math.round(((b.total / total) * 100 - b.weight) * 10) / 10 : 0
    }));
    return { total, domains };
  }

  if (global.TRACK_QUIZ_BANKS && global.TRACK_QUIZ_BANKS.ccna) tagCCNAv2Questions(global.TRACK_QUIZ_BANKS.ccna);

  const CCNA_DRILLS = [
    {
      id: 'drill-subnet-host-range',
      v1: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      kind: 'Subnetting',
      q: 'What are the network address and broadcast address for host 192.168.42.75/26?',
      options: ['192.168.42.64 and 192.168.42.127', '192.168.42.0 and 192.168.42.127', '192.168.42.64 and 192.168.42.255', '192.168.42.32 and 192.168.42.95'],
      answer: 0,
      because: 'A /26 mask (255.255.255.192) uses a block size of 64 in the 4th octet: .0–.63, .64–.127, .128–.191, .192–.255. Host .75 falls inside 192.168.42.64–127.'
    },
    {
      id: 'drill-tcp-udp-ports',
      v1: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      kind: 'Fundamentals',
      q: 'Which statement accurately contrasts TCP and UDP behavior for CCNA applications?',
      options: ['TCP uses sequence numbers, ACKs, and windowing; UDP provides low-overhead best-effort datagrams', 'UDP performs a 3-way handshake before sending DNS queries', 'TCP is connectionless and faster for voice RTP streams', 'Both TCP and UDP retransmit dropped segments automatically'],
      answer: 0,
      because: 'TCP ensures ordered, reliable delivery via 3-way handshake, sequence/ACK numbers, and flow control; UDP avoids connection setup overhead for real-time and lightweight traffic.'
    },
    {
      id: 'drill-ipv6-types',
      v1: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      kind: 'IPv6',
      q: 'A router interface displays address fe80::1a2b:ff:fe3c:4d5e alongside global address 2001:db8:1::1/64. What is the fe80:: address?',
      options: ['An IPv6 link-local unicast address restricted to the local link', 'A unique local IPv6 address (ULA) equivalent to RFC 1918', 'An IPv6 multicast address used for OSPF hellos', 'An anycast address assigned automatically by DHCPv6'],
      answer: 0,
      because: 'Addresses in fe80::/10 are link-local unicast addresses, required on every IPv6-enabled interface for neighbor discovery and local next-hop routing.'
    },
    {
      id: 'drill-vlan-trunk-native',
      v1: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      kind: 'Show output',
      q: 'What happens when Switch A sets native VLAN 10 on an 802.1Q trunk while Switch B leaves native VLAN 1?',
      code: 'sw1# show interfaces trunk\nPort  Mode  Native VLAN  Vlans allowed\np2    on    10           1,10,20\nsw2# show interfaces trunk\nPort  Mode  Native VLAN  Vlans allowed\np1    on    1            1,10,20',
      options: ['Untagged frames sent from sw1 VLAN 10 are placed into VLAN 1 on sw2, leaking traffic across VLANs', 'The trunk link automatically enters err-disabled shutdown state', 'Both switches insert double 802.1Q tags so traffic stays separated', 'VLAN 20 frames are also dropped across the trunk'],
      answer: 0,
      because: 'Because native VLAN frames cross an 802.1Q trunk untagged, a mismatch causes the receiving switch to assign untagged frames to its own local native VLAN.'
    },
    {
      id: 'drill-stp-root-election',
      v1: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      kind: 'Show output',
      q: 'Based on these three switches in VLAN 10, which switch becomes the STP root bridge?',
      code: 'SW1: Priority 32768  MAC 0010.1111.aaaa\nSW2: Priority 24576  MAC 0010.2222.bbbb\nSW3: Priority 24576  MAC 0010.0000.cccc',
      options: ['SW3, because it ties on lowest priority 24576 and has the lower MAC address', 'SW2, because 24576 beats 32768 and its higher MAC breaks ties', 'SW1, because default priority 32768 is preferred', 'None until PortFast is enabled on trunk ports'],
      answer: 0,
      because: 'STP selects the lowest Bridge ID (Priority + Sys-ID-Ext, then lowest base MAC). SW2 and SW3 tie at 24576, and SW3 has the lower MAC address.'
    },
    {
      id: 'drill-lacp-modes',
      v1: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      kind: 'Switching',
      q: 'Which LACP port mode combination will NOT form an EtherChannel bundle?',
      options: ['Passive on sw1 and Passive on sw2', 'Active on sw1 and Passive on sw2', 'Active on sw1 and Active on sw2', 'On on sw1 and On on sw2 (static EtherChannel)'],
      answer: 0,
      because: 'Passive waits for the peer to initiate LACP negotiation. At least one end must be Active for LACP to form.'
    },
    {
      id: 'drill-routing-lpm',
      v1: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      kind: 'Show output',
      q: 'Which route will router R1 choose when forwarding a packet to destination 10.1.2.50?',
      code: 'R1# show ip route\nS*  0.0.0.0/0 [1/0] via 203.0.113.1\nO   10.1.0.0/16 [110/2] via 10.0.0.2\nO   10.1.2.0/24 [110/20] via 10.0.0.6\nS   10.1.2.0/25 [1/0] via 10.0.0.10',
      options: ['10.1.2.0/25 via 10.0.0.10 (longest prefix match wins)', '10.1.2.0/24 via 10.0.0.6 (OSPF matches the /24 subnet)', '0.0.0.0/0 via 203.0.113.1 (default route has AD 1)', '10.1.0.0/16 via 10.0.0.2 (lowest OSPF metric)'],
      answer: 0,
      because: 'Routers always pick the longest matching prefix (/25 > /24 > /16 > /0) first; Administrative Distance and metric only compare identical prefixes.'
    },
    {
      id: 'drill-ad-tiebreak',
      v1: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      kind: 'Routing',
      q: 'R1 learns the exact prefix 172.16.50.0/24 via OSPF (AD 110), static route (AD 1), and eBGP (AD 20). Which route is installed in the RIB?',
      options: ['The static route (lowest Administrative Distance 1)', 'The eBGP route (lowest path vector)', 'The OSPF route (shortest SPF tree metric)', 'All three are load-balanced equally with ECMP'],
      answer: 0,
      because: 'When multiple sources advertise the identical prefix/mask, the router installs the source with the lowest Administrative Distance (Static = 1 < eBGP = 20 < OSPF = 110).'
    },
    {
      id: 'drill-ospf-passive',
      v1: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      kind: 'Routing',
      q: 'What does configuring `passive-interface eth0` under `router ospf 10` accomplish?',
      options: ['Stops sending/accepting OSPF hellos on eth0 while still advertising eth0’s subnet', 'Prevents eth0 from forwarding IPv4 packets', 'Removes eth0’s network from the OSPF LSDB completely', 'Changes eth0 to OSPF area 1'],
      answer: 0,
      because: 'Passive interfaces suppress OSPF neighbor formation on user-facing ports while still injecting that connected subnet into OSPF updates.'
    },
    {
      id: 'drill-nat-terminology',
      v1: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      kind: 'IP Services',
      q: 'In Cisco NAT terminology, what is the "Inside Global" address?',
      options: ['The public IP representing an internal host as seen from the outside network', 'The RFC 1918 private IP configured on an internal workstation', 'The private IP assigned to a remote internet server', 'The router management loopback address'],
      answer: 0,
      because: 'Inside = our internal host; Global = its external (post-translation) address visible on the outside/internet.'
    },
    {
      id: 'drill-dhcp-dora',
      v1: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      kind: 'IP Services',
      q: 'When `ip helper-address 10.10.20.10` is set on a router LAN interface, how does the router forward a client DHCPDISCOVER?',
      options: ['Converts the broadcast UDP/67 request into a unicast packet toward 10.10.20.10', 'Forwards the Layer 2 broadcast unaltered out all interfaces', 'Converts DHCP into TCP port 443 to traverse VLANs', 'Assigns a link-local 169.254.x.x address itself'],
      answer: 0,
      because: 'Routers drop L2/L3 broadcasts by default; `ip helper-address` relays DHCPDISCOVER as unicast to the configured server with `giaddr` populated.'
    },
    {
      id: 'drill-syslog-severity',
      v1: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      kind: 'IP Services',
      q: 'You configure `logging trap warnings` (severity 4). Which Syslog severity levels are forwarded to the collector?',
      options: ['Levels 0 through 4 (Emergencies down to Warnings)', 'Only level 4 (Warnings)', 'Levels 4 through 7 (Warnings through Debugging)', 'Only levels 5, 6, and 7'],
      answer: 0,
      because: 'Syslog severity runs 0 (Emergency) to 7 (Debug); setting trap severity N sends level N and all more-severe lower numbers (0..N).'
    },
    {
      id: 'drill-acl-placement',
      v1: '5.0 Security Fundamentals',
      v2: '4.0 Network Services and Security',
      kind: 'Security',
      q: 'Where should an extended IPv4 ACL filtering source + destination IP + TCP port be placed according to Cisco best practice?',
      options: ['Inbound on the interface closest to the traffic source', 'Outbound on the interface closest to the traffic source', 'Inbound on the interface closest to the destination server', 'On a Layer 2 access switchport trunk'],
      answer: 0,
      because: 'Extended ACLs match specific source/dest/ports and should sit as close to the source as possible so unwanted traffic is dropped early.'
    },
    {
      id: 'drill-port-security-modes',
      v1: '5.0 Security Fundamentals',
      v2: '4.0 Network Services and Security',
      kind: 'Security',
      q: 'Which port-security violation mode drops unauthorized frames, sends an SNMP/syslog violation notice and increments the counter WITHOUT putting the port into err-disabled?',
      options: ['restrict', 'protect', 'shutdown', 'sticky'],
      answer: 0,
      because: '`protect` drops silently, `shutdown` (default) err-disables the port, and `restrict` drops unauthorized frames while logging/counting violations.'
    },
    {
      id: 'drill-l2-snooping-dai',
      v1: '5.0 Security Fundamentals',
      v2: '4.0 Network Services and Security',
      kind: 'Security',
      q: 'Which two Layer 2 security features work together to stop rogue DHCP servers and ARP spoofing on access ports?',
      options: ['DHCP Snooping (building the binding table) and Dynamic ARP Inspection (DAI)', 'PortFast and BPDU Guard', 'Rapid PVST+ and LACP', 'Extended ACLs and VRRP preempt'],
      answer: 0,
      because: 'DHCP Snooping limits server responses to trusted uplinks and records IP-MAC-VLAN-port bindings; DAI validates ARP packets against that binding database.'
    },
    {
      id: 'drill-rest-http-methods',
      v1: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      kind: 'Automation',
      q: 'In REST APIs for network controllers (CRUD mapping), which HTTP method creates a new resource and which retrieves state without modifying it?',
      options: ['POST creates; GET retrieves', 'GET creates; PUT retrieves', 'PATCH creates; DELETE retrieves', 'PUT retrieves; POST deletes'],
      answer: 0,
      because: 'REST maps Create -> POST, Read -> GET, Update/Replace -> PUT/PATCH, Delete -> DELETE.'
    },
    {
      id: 'drill-ansible-terraform',
      v1: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      kind: 'Automation',
      q: 'Why is an idempotent Ansible playbook preferred over ad-hoc CLI scripts in automated network operations?',
      options: ['Re-running the same playbook on compliant devices produces no unintended duplicate changes', 'Ansible requires proprietary Cisco controller agents installed on every switch', 'Playbooks compile to binary STP frames on the wire', 'Idempotency guarantees faster BGP convergence timers'],
      answer: 0,
      because: 'Idempotency ensures applying the same desired configuration repeatedly leaves the device in the exact target state without duplication or drift.'
    },
    {
      id: 'drill-ai-netops',
      v1: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      kind: 'AI in NetOps',
      q: 'How does predictive AI/ML complement generative AI in modern network operations (CCNA v1.1 / v2.0)?',
      options: ['Predictive ML forecasts anomalies and capacity saturation from telemetry, while generative AI assists with troubleshooting summaries and config/policy synthesis', 'Predictive AI replaces OSPF SPF calculations inside ASICs', 'Generative AI eliminates the need to verify config diffs or run post-change checks', 'ML/AI models run inside 802.1Q frame headers'],
      answer: 0,
      because: 'Predictive ML detects baseline deviations and failure trends in telemetry, whereas generative AI accelerates operator workflows — always paired with human/automated verification.'
    },
    {
      id: 'drill-media-copper-fiber',
      v1: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      kind: 'Physical Layer',
      q: 'An uplink port shows `up/up` with rising CRC errors and late collisions while one side reports `100Mb/s` half-duplex and the peer reports `100Mb/s` full-duplex. What is the root cause and fix?',
      options: [
        'A speed/duplex mismatch occurred because one side was hardcoded full-duplex while the peer autonegotiated half-duplex; enable `duplex auto` / `speed auto` on both sides',
        'Single-mode fiber was plugged into a 1000BASE-SX SFP; replace the patch cord with Cat5e',
        'STP blocked the root port due to superior BPDUs; enable PortFast on the uplink',
        'OSPF hello timers are mismatched; set `ip ospf hello-interval 10`'
      ],
      answer: 0,
      because: 'When one end forces 100/Full and disables autonegotiation, the autonegotiating peer senses speed via parallel detection and defaults to half-duplex, causing late collisions and CRC errors.'
    },
    {
      id: 'drill-virtualization-cloud',
      v1: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      kind: 'Virtualization',
      q: 'In an enterprise campus migrating workloads to virtualized servers, how does a Type-1 hypervisor vSwitch differ from physical access switches?',
      options: [
        'A Type-1 hypervisor runs directly on bare metal and uses an internal vSwitch to bridge VMs onto physical NIC uplinks carrying 802.1Q VLAN trunks',
        'A Type-1 hypervisor runs inside Windows or macOS as a guest application without hardware NIC access',
        'VMs connected to a vSwitch cannot share a VLAN trunk to an upstream Catalyst switch',
        'vSwitches require OSPF Area 0 adjacencies with each guest VM'
      ],
      answer: 0,
      because: 'Bare-metal Type-1 hypervisors (ESXi, KVM) switch frame traffic between vNICs internally and forward tagged 802.1Q frames up trunked pNICs to Top-of-Rack switches.'
    },
    {
      id: 'drill-wireless-wlc-bands',
      v1: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      kind: 'Wireless Fundamentals',
      q: 'Why do enterprise 2.4 GHz wireless deployments restrict AP cells to channels 1, 6, and 11 while favoring 5 GHz / 6 GHz for high-density offices?',
      options: [
        'Channels 1, 6, and 11 are the three non-overlapping 20 MHz channels in 2.4 GHz, whereas 5 GHz/6 GHz offer far more non-overlapping channels and wider bandwidth with less co-channel interference',
        'Channels 2 through 5 are reserved exclusively for CAPWAP control tunnels',
        '2.4 GHz supports 160 MHz bonded channels without adjacent-channel interference',
        '5 GHz signals penetrate concrete walls farther than 2.4 GHz at equal transmit power'
      ],
      answer: 0,
      because: 'Only channels 1, 6, and 11 do not overlap in 2.4 GHz; 5 GHz (UNII bands) and 6 GHz provide dozens of non-overlapping channels for dense enterprise AP cells.'
    },
    {
      id: 'drill-wlc-capwap-splitmac',
      v1: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      kind: 'WLC Architecture',
      q: 'In a Cisco split-MAC lightweight AP deployment, what protocols and UDP ports form the CAPWAP control and data tunnels to the WLC?',
      options: [
        'DTLS-encrypted control on UDP 5246 and CAPWAP data forwarding on UDP 5247',
        'TCP port 22 for RF beacons and TCP port 443 for Ethernet bridging',
        'UDP port 67 for beacons and GRE protocol 47 for management frames',
        'UDP port 161 for lightweight AP association and TCP 179 for roaming'
      ],
      answer: 0,
      because: 'Lightweight APs terminate real-time 802.11 management frames locally while building CAPWAP UDP 5246 (DTLS control) and UDP 5247 (data) tunnels to the WLC.'
    },
    {
      id: 'drill-ospf-dr-routerid',
      v1: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      kind: 'OSPF Election',
      q: 'Router R1 has Loopback0 `1.1.1.1/32` and Ethernet0/0 `10.0.0.10/24` (priority 1). Router R2 has no loopbacks, Ethernet0/0 `10.0.0.20/24`, and `ip ospf priority 100`. Both reboot together. Which router becomes DR and what is R1 Router-ID?',
      options: [
        'R2 becomes DR due to higher interface priority (100 > 1); R1 Router-ID is 1.1.1.1 (highest loopback)',
        'R1 becomes DR because its loopback IP overrides R2 interface priority',
        'R1 becomes DR because 10.0.0.10 is lower than 10.0.0.20',
        'No DR is elected on Ethernet multi-access segments'
      ],
      answer: 0,
      because: 'OSPF selects Router-ID via explicit `router-id`, then highest loopback IP (`1.1.1.1`), then highest active physical IP. DR election checks highest non-zero OSPF interface priority first (R2 = 100), then highest Router-ID.'
    },
    {
      id: 'drill-qos-dscp-phb',
      v1: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      kind: 'QoS Marking',
      q: 'Which DSCP marking represents Expedited Forwarding (EF) for VoIP bearer traffic and should receive strict low-latency queuing?',
      options: [
        'DSCP EF (decimal 46) for voice RTP, distinct from AF41 (34) for interactive video and CS0 (0) best-effort',
        'DSCP CS0 (decimal 0) for voice RTP so routers apply tail-drop',
        'DSCP AF11 (decimal 10) for low-latency voice media',
        'CoS 0 inside Layer 3 IPv4 headers across routed WAN links'
      ],
      answer: 0,
      because: 'RFC 3246 assigns DSCP 46 (EF) to latency-sensitive voice RTP streams so priority queuing (LLQ) services voice ahead of bulk TCP transfers.'
    },
    {
      id: 'drill-aaa-wireless-wpa3',
      v1: '5.0 Security Fundamentals',
      v2: '4.0 Network Services and Security',
      kind: 'AAA & Wireless Security',
      q: 'When hardening enterprise Wi-Fi and switch device access, how do WPA3-Enterprise and TACACS+ complement each other?',
      options: [
        'WPA3-Enterprise uses 802.1X/RADIUS (EAP) with GCMP/PMF to authenticate wireless clients, while TACACS+ encrypts full CLI packets and separates device-admin authentication, authorization, and accounting',
        'WPA3-Personal shares a single PSK while TACACS+ encapsulates 802.11 frames over UDP 49',
        'RADIUS encrypts the entire packet payload while TACACS+ only encrypts the password field',
        'Both WPA3-Enterprise and TACACS+ disable mutual authentication to speed up roaming'
      ],
      answer: 0,
      because: 'RADIUS (UDP 1812/1813) powers 802.1X wireless/wired NAC (WPA2/WPA3-Enterprise), whereas TACACS+ (TCP 49) encrypts the entire payload and supports granular per-command CLI authorization.'
    },
    {
      id: 'drill-json-yang-sdn',
      v1: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      kind: 'REST & Data Models',
      q: 'A controller RESTCONF GET returns `{"ietf-interfaces:interface": [{"name": "Gi0/1", "enabled": true, "ipv4": {"address": [{"ip": "10.1.0.1"}]}}]}`. Which HTTP method updates a single leaf idempotently without overwriting siblings, and what syntax is the payload?',
      options: [
        'HTTP PATCH (or PUT for full resource replacement) carrying structured JSON key-value pairs and arrays',
        'HTTP GET carrying SNMP OIDs in plain CSV lines',
        'HTTP DELETE carrying an XML schema without TLS',
        'HTTP POST carrying raw CLI `show running-config` text'
      ],
      answer: 0,
      because: 'RESTCONF exchanges YANG-modeled data encoded in JSON (arrays `[]`, objects `{}`) over HTTPS, using PUT to replace a resource idempotently or PATCH to merge specific fields.'
    }
  ];

  function domainKeyFor(mission, versionId) {
    if (versionId === 'v2.0') return V2_DOMAIN_MAP[mission.id] || '1.0 Network Infrastructure and Connectivity';
    return mission.domain || mission.chapter || '1.0 Network Fundamentals';
  }

  function drillDomainFor(drill, versionId) {
    return versionId === 'v2.0' ? drill.v2 : drill.v1;
  }

  function computeReadiness(chapters, doneMap, drillResults, versionId) {
    const spec = CCNA_VERSIONS[versionId] || CCNA_VERSIONS['v1.1'];
    const groups = spec.domains.map(meta => {
      const missions = [];
      chapters.forEach((mission, index) => {
        if (domainKeyFor(mission, spec.id) === meta.id) missions.push({ mission, index });
      });
      const drills = CCNA_DRILLS.filter(d => drillDomainFor(d, spec.id) === meta.id);
      const labsDone = missions.filter(x => !!(doneMap && doneMap[x.mission.id])).length;
      const drillsCorrect = drills.filter(d => drillResults && drillResults[d.id] && drillResults[d.id].correct).length;
      const totalItems = missions.length + drills.length;
      const completedItems = labsDone + drillsCorrect;
      const pct = totalItems ? Math.round((completedItems / totalItems) * 100) : 0;
      return {
        id: meta.id,
        name: meta.id,
        weight: meta.weight,
        focus: meta.focus,
        summary: meta.summary || meta.focus,
        studyUrl: meta.studyUrl || '',
        studyLabel: meta.studyLabel || '',
        missions,
        drills,
        labsDone,
        labsTotal: missions.length,
        drillsCorrect,
        drillsTotal: drills.length,
        pct
      };
    });
    const totalWeight = groups.reduce((acc, g) => acc + g.weight, 0) || 100;
    const weightedPct = Math.round(groups.reduce((acc, g) => acc + (g.pct * g.weight) / totalWeight, 0));
    return { version: spec, groups, weightedPct };
  }

  function createCCNAInterface(chapters, PROG, esc, rankFor, reloadMission, showWorkspaceView, $, saveProg) {
    let selectedVersion = PROG.ccnaVersion === 'v2.0' ? 'v2.0' : 'v1.1';
    let selectedDomainFilter = 'all';
    let selectedLabStatus = 'all';
    let labSearchQuery = '';
    let activeDashboardDrillId = CCNA_DRILLS[0].id;

    function persistProgress() {
      if (typeof saveProg === 'function') saveProg();
    }

    function ensureDrillStore() {
      if (!PROG.ccnaDrills || typeof PROG.ccnaDrills !== 'object') PROG.ccnaDrills = {};
      return PROG.ccnaDrills;
    }

    function setExamVersion(ver, rerenderView) {
      selectedVersion = ver === 'v2.0' ? 'v2.0' : 'v1.1';
      PROG.ccnaVersion = selectedVersion;
      selectedDomainFilter = 'all';
      persistProgress();
      if (rerenderView === 'domains') renderCCNADomains();
      else if (rerenderView === 'labs') renderCCNALabs();
      else renderCCNADashboard();
    }

    function ccnaVersionToggleHtml(currentView) {
      return `<div class="ccna-ver-switch" role="group" aria-label="CCNA exam blueprint version">
        ${['v1.1', 'v2.0'].map(v => {
          const spec = CCNA_VERSIONS[v];
          const active = selectedVersion === v;
          return `<button type="button" class="ccna-ver-btn${active ? ' is-active' : ''}" data-ccna-ver="${v}" data-ccna-rerender="${currentView}" aria-pressed="${active}"><b>${esc(spec.label)}</b><small>${esc(v === 'v1.1' ? 'Through Feb 2, 2027' : 'Starts Feb 3, 2027')}</small></button>`;
        }).join('')}
      </div>`;
    }

    function wireVersionToggle(root) {
      root.querySelectorAll('[data-ccna-ver]').forEach(btn => {
        btn.addEventListener('click', () => setExamVersion(btn.dataset.ccnaVer, btn.dataset.ccnaRerender));
      });
    }

    function ccnaMissionCard(item) {
      const mission = item.mission, index = item.index, done = !!PROG.done[mission.id];
      const domainLabel = domainKeyFor(mission, selectedVersion);
      return `<article class="ccna-mission-card">
        <div class="ccna-mission-meta"><span>${esc(mission.ticket && mission.ticket.id || 'PRACTICE')} · ${esc(domainLabel)}</span><span class="ccna-state ${done ? 'is-done' : ''}">${done ? 'Completed' : 'Not completed'}</span></div>
        <h3>${esc(mission.title)}</h3>
        <p>${esc(mission.objective || mission.story || '')}</p>
        <button class="btn sm ${done ? '' : 'primary'}" data-ccna-mission="${index}">${done ? 'Review lab' : 'Start lab'} →</button>
      </article>`;
    }

    function wireCCNAMissionButtons(root) {
      root.querySelectorAll('[data-ccna-mission]').forEach(button => button.addEventListener('click', () => {
        const index = Number(button.dataset.ccnaMission);
        if (Number.isInteger(index) && chapters[index]) reloadMission(index);
      }));
    }

    function drillCardHtml(drill, compact) {
      const drills = ensureDrillStore();
      const recorded = drills[drill.id];
      const answered = !!recorded;
      const domLabel = drillDomainFor(drill, selectedVersion);
      return `<article class="ccna-drill-card" data-drill-id="${esc(drill.id)}">
        <div class="ccna-mission-meta"><span>${esc(drill.kind)} · ${esc(domLabel)}</span><span class="ccna-state ${answered ? (recorded.correct ? 'is-done' : 'is-retry') : ''}">${answered ? (recorded.correct ? 'Correct ✓' : 'Needs review') : 'Unanswered'}</span></div>
        <h3>${esc(drill.q)}</h3>
        ${drill.code ? `<pre class="ccna-drill-code">${esc(drill.code)}</pre>` : ''}
        <div class="ccna-drill-opts">
          ${drill.options.map((opt, idx) => {
            let cls = 'ccna-drill-opt';
            if (answered) {
              if (idx === drill.answer) cls += ' is-correct';
              else if (idx === recorded.selected) cls += ' is-wrong';
            }
            return `<button type="button" class="${cls}" data-drill-pick="${esc(drill.id)}:${idx}">${esc(opt)}</button>`;
          }).join('')}
        </div>
        ${answered ? `<div class="ccna-drill-feedback ${recorded.correct ? 'is-ok' : 'is-bad'}"><strong>${recorded.correct ? '✓ Correct.' : '✗ Review this concept:'}</strong> ${esc(drill.because)}</div>` : ''}
        ${compact ? `<div class="ccna-drill-nav"><button type="button" class="btn sm" data-drill-next="1">Next question →</button><button type="button" class="text-action" data-goto-drills="1">Open all ${CCNA_DRILLS.length} exam drills →</button></div>` : ''}
      </article>`;
    }

    function wireDrillInteractions(root, onAnswered) {
      root.querySelectorAll('[data-drill-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const parts = btn.dataset.drillPick.split(':');
          const idx = Number(parts.pop());
          const id = parts.join(':');
          const drill = CCNA_DRILLS.find(d => d.id === id);
          if (!drill) return;
          const drills = ensureDrillStore();
          const prev = drills[id];
          const correct = idx === drill.answer;
          drills[id] = { correct, selected: idx, answeredAt: new Date().toISOString() };
          if (correct && !(prev && prev.correct)) PROG.xp = (Number(PROG.xp) || 0) + 25;
          persistProgress();
          onAnswered(drill, correct);
        });
      });
    }

    function renderCCNADashboard() {
      const root = $('#overview'); if (!root) return;
      const drills = ensureDrillStore();
      const summary = computeReadiness(chapters, PROG.done, drills, selectedVersion);
      const done = chapters.filter(m => PROG.done[m.id]).length;
      const drillsCorrect = CCNA_DRILLS.filter(d => drills[d.id] && drills[d.id].correct).length;
      const next = chapters.findIndex(m => !PROG.done[m.id]);
      const pct = chapters.length ? Math.round((done / chapters.length) * 100) : 0;
      const activeDrill = CCNA_DRILLS.find(d => d.id === activeDashboardDrillId) || CCNA_DRILLS.find(d => !(drills[d.id] && drills[d.id].correct)) || CCNA_DRILLS[0];
      activeDashboardDrillId = activeDrill.id;

      root.innerHTML = `
        <div class="ccna-page">
          <header class="ccna-hero">
            <div>
              <span class="ccna-kicker">Cisco Certified Network Associate · ${esc(summary.version.label)} · ${esc(summary.version.window)}</span>
              <h1>CCNA Learning Centre</h1>
              <p>Practise subnetting, switching, IP routing, services, security, and network automation against the official CCNA domain blueprint.</p>
              <div class="ccna-hero-controls">${ccnaVersionToggleHtml('dashboard')}</div>
            </div>
            <div class="ccna-hero-mark" aria-hidden="true">CCNA</div>
          </header>

          <section class="ccna-summary ccna-summary-4">
            <article><span>Weighted exam readiness</span><strong>${summary.weightedPct}%</strong><div class="ccna-progress"><i style="width:${summary.weightedPct}%"></i></div><small>${esc(summary.version.label)} blueprint weights</small></article>
            <article><span>Practice labs completed</span><strong>${done}<small> / ${chapters.length}</small></strong><div class="ccna-progress"><i style="width:${pct}%"></i></div><small>${pct}% of simulator labs</small></article>
            <article><span>Exam drills mastered</span><strong>${drillsCorrect}<small> / ${CCNA_DRILLS.length}</small></strong><div class="ccna-progress"><i style="width:${Math.round((drillsCorrect / CCNA_DRILLS.length) * 100)}%"></i></div><small>Output &amp; subnet checks</small></article>
            <article><span>Learning points</span><strong>${PROG.xp} XP</strong><small>${esc(rankFor(PROG.xp))}</small></article>
          </section>

          <div class="ccna-actions">
            <button class="btn primary" id="ccnaContinue">${next >= 0 ? 'Continue next lab →' : 'Review completed labs →'}</button>
            <button class="btn" id="ccnaDomains">Explore exam domains &amp; drills</button>
            <button class="btn" id="ccnaLabs">Browse all ${chapters.length} practice labs</button>
          </div>

          <section class="ccna-section">
            <div class="ccna-section-head">
              <div><span class="ccna-kicker">${esc(summary.version.label)} weighted blueprint</span><h2>Exam domains</h2></div>
              <button class="text-action" id="ccnaAllDomains">View all domains →</button>
            </div>
            <div class="ccna-domain-grid">
              ${summary.groups.map(group => `
                <article class="ccna-domain-card ccna-domain-clickable" data-open-domain="${esc(group.id)}" tabindex="0" role="button" aria-label="Open ${esc(group.name)}">
                  <div class="ccna-domain-top">
                    <span class="ccna-domain-weight">${group.weight}% exam</span>
                    <span class="ccna-domain-count">${group.labsDone}/${group.labsTotal} labs · ${group.drillsCorrect}/${group.drillsTotal} drills</span>
                  </div>
                  <h3>${esc(group.name)}</h3>
                  <div class="ccna-progress"><i style="width:${group.pct}%"></i></div>
                  <p>${esc(group.focus)}</p>
                  <div class="ccna-domain-card-foot">
                    <span class="ccna-domain-link">Notes &amp; labs →</span>
                    ${group.studyUrl ? `<a class="ccna-study-link ccna-study-link-sm" href="${esc(group.studyUrl)}" target="_blank" rel="noopener noreferrer" aria-label="In-depth study for ${esc(group.name)}: ${esc(group.studyLabel || 'Guide')}">Study guide ↗</a>` : ''}
                  </div>
                </article>`).join('')}
            </div>
          </section>

          <div class="ccna-split-grid">
            <section class="ccna-section">
              <div class="ccna-section-head"><div><span class="ccna-kicker">Recommended next lab</span><h2>${next >= 0 ? 'Pick up where you left off' : 'All simulator labs completed'}</h2></div></div>
              ${next >= 0 ? ccnaMissionCard({ mission: chapters[next], index: next }) : '<article class="ccna-mission-card"><h3>Every CCNA lab completed</h3><p>Revisit any domain scenario or test yourself on the exam drills to keep retention sharp.</p></article>'}
            </section>
            <section class="ccna-section">
              <div class="ccna-section-head"><div><span class="ccna-kicker">Quick exam practice</span><h2>Output &amp; subnetting drill</h2></div></div>
              ${drillCardHtml(activeDrill, true)}
            </section>
          </div>
        </div>`;

      wireVersionToggle(root);
      wireCCNAMissionButtons(root);
      wireDrillInteractions(root, () => renderCCNADashboard());
      root.querySelector('#ccnaContinue')?.addEventListener('click', () => reloadMission(next >= 0 ? next : 0));
      ['ccnaDomains', 'ccnaAllDomains'].forEach(id => root.querySelector('#' + id)?.addEventListener('click', () => { selectedDomainFilter = 'all'; showWorkspaceView('ccna-domains'); }));
      root.querySelector('#ccnaLabs')?.addEventListener('click', () => showWorkspaceView('ccna-labs'));
      root.querySelectorAll('[data-open-domain]').forEach(card => {
        const openDomain = () => { selectedDomainFilter = card.dataset.openDomain; showWorkspaceView('ccna-domains'); };
        card.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('a')) return; openDomain(); });
        card.addEventListener('keydown', e => { if (e.target && e.target.closest && e.target.closest('a')) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDomain(); } });
      });
      root.querySelector('[data-drill-next]')?.addEventListener('click', () => {
        const i = CCNA_DRILLS.findIndex(d => d.id === activeDashboardDrillId);
        activeDashboardDrillId = CCNA_DRILLS[(i + 1) % CCNA_DRILLS.length].id;
        renderCCNADashboard();
      });
      root.querySelector('[data-goto-drills]')?.addEventListener('click', () => { selectedDomainFilter = 'all'; showWorkspaceView('ccna-domains'); });
    }

    function renderCCNADomains() {
      const root = $('#ccnaDomainsView'); if (!root) return;
      const drills = ensureDrillStore();
      const summary = computeReadiness(chapters, PROG.done, drills, selectedVersion);
      if (selectedDomainFilter !== 'all' && !summary.groups.some(g => g.id === selectedDomainFilter)) selectedDomainFilter = 'all';
      const visibleGroups = selectedDomainFilter === 'all' ? summary.groups : summary.groups.filter(g => g.id === selectedDomainFilter);

      root.innerHTML = `<div class="ccna-page">
        <header class="ccna-page-heading ccna-head-flex">
          <div>
            <span class="ccna-kicker">CCNA ${esc(summary.version.label)} curriculum · ${esc(summary.version.window)}</span>
            <h1>Exam domains &amp; knowledge drills</h1>
            <p>Each domain pairs simulator configuration labs with CCNA-style routing table, switching output, and subnetting questions.</p>
          </div>
          ${ccnaVersionToggleHtml('domains')}
        </header>

        <div class="ccna-filter-pills" role="tablist" aria-label="Filter by exam domain">
          <button type="button" class="ccna-pill${selectedDomainFilter === 'all' ? ' is-active' : ''}" data-dom-filter="all">All domains (${summary.weightedPct}% ready)</button>
          ${summary.groups.map(g => `<button type="button" class="ccna-pill${selectedDomainFilter === g.id ? ' is-active' : ''}" data-dom-filter="${esc(g.id)}">${esc(g.id.split(' ').slice(0, 2).join(' '))} · ${g.weight}% (${g.pct}%)</button>`).join('')}
        </div>

        ${visibleGroups.map(group => `
          <section class="ccna-section ccna-domain-block">
            <div class="ccna-section-head">
              <div>
                <div class="ccna-domain-top"><span class="ccna-domain-weight">${group.weight}% exam weight</span><span>${group.labsDone}/${group.labsTotal} labs · ${group.drillsCorrect}/${group.drillsTotal} drills</span></div>
                <h2>${esc(group.name)}</h2>
                <p>${esc(group.focus)}</p>
              </div>
              <button type="button" class="btn sm" data-filter-labs-domain="${esc(group.id)}">Filter labs →</button>
            </div>
            <div class="ccna-domain-notes">
              <div class="ccna-domain-notes-head">
                <span class="ccna-kicker">Domain study notes</span>
                ${group.studyUrl ? `<a class="ccna-study-link" href="${esc(group.studyUrl)}" target="_blank" rel="noopener noreferrer">In-depth study: ${esc(group.studyLabel || 'Reference guide')} ↗</a>` : ''}
              </div>
              <p>${esc(group.summary || group.focus)}</p>
            </div>
            <div class="ccna-mission-grid">${group.missions.length ? group.missions.map(ccnaMissionCard).join('') : '<p class="dim">No simulator labs mapped to this domain yet.</p>'}</div>
            ${group.drills.length ? `<div class="ccna-subhead"><span class="ccna-kicker">Exam knowledge &amp; show-output checks</span><h3>Domain drills (${group.drillsCorrect}/${group.drillsTotal} mastered)</h3></div><div class="ccna-drill-grid">${group.drills.map(d => drillCardHtml(d, false)).join('')}</div>` : ''}
          </section>`).join('')}
      </div>`;

      wireVersionToggle(root);
      wireCCNAMissionButtons(root);
      wireDrillInteractions(root, () => renderCCNADomains());
      root.querySelectorAll('[data-dom-filter]').forEach(btn => {
        btn.addEventListener('click', () => { selectedDomainFilter = btn.dataset.domFilter; renderCCNADomains(); });
      });
      root.querySelectorAll('[data-filter-labs-domain]').forEach(btn => {
        btn.addEventListener('click', () => { selectedDomainFilter = btn.dataset.filterLabsDomain; showWorkspaceView('ccna-labs'); });
      });
    }

    function renderCCNALabs() {
      const root = $('#ccnaLabsView'); if (!root) return;
      const summary = computeReadiness(chapters, PROG.done, ensureDrillStore(), selectedVersion);
      const validDomainIds = new Set(summary.groups.map(g => g.id));
      if (selectedDomainFilter !== 'all' && !validDomainIds.has(selectedDomainFilter)) selectedDomainFilter = 'all';

      const items = chapters.map((mission, index) => ({ mission, index, done: !!PROG.done[mission.id], domain: domainKeyFor(mission, selectedVersion) }));
      const query = labSearchQuery.trim().toLowerCase();
      const filtered = items.filter(x => {
        if (selectedDomainFilter !== 'all' && x.domain !== selectedDomainFilter) return false;
        if (selectedLabStatus === 'done' && !x.done) return false;
        if (selectedLabStatus === 'todo' && x.done) return false;
        if (query && !(`${x.mission.title} ${x.mission.objective || ''} ${x.mission.ticket && x.mission.ticket.id || ''} ${x.domain}`).toLowerCase().includes(query)) return false;
        return true;
      });
      const doneCount = items.filter(x => x.done).length;

      root.innerHTML = `<div class="ccna-page">
        <header class="ccna-page-heading ccna-head-flex">
          <div>
            <span class="ccna-kicker">Hands-on simulator practice · ${esc(summary.version.label)}</span>
            <h1>Practice labs</h1>
            <p>Choose an exercise, investigate the topology, configure devices on the CLI, and verify reachability and state.</p>
          </div>
          ${ccnaVersionToggleHtml('labs')}
        </header>

        <div class="ccna-lab-toolbar ccna-lab-filters">
          <div class="ccna-filter-controls">
            <label>Domain <select id="ccnaLabDomain" aria-label="Filter labs by domain"><option value="all">All domains</option>${summary.groups.map(g => `<option value="${esc(g.id)}"${selectedDomainFilter === g.id ? ' selected' : ''}>${esc(g.id)} (${g.weight}%)</option>`).join('')}</select></label>
            <label>Status <select id="ccnaLabStatus" aria-label="Filter labs by completion status"><option value="all"${selectedLabStatus === 'all' ? ' selected' : ''}>All (${items.length})</option><option value="todo"${selectedLabStatus === 'todo' ? ' selected' : ''}>Remaining (${items.length - doneCount})</option><option value="done"${selectedLabStatus === 'done' ? ' selected' : ''}>Completed (${doneCount})</option></select></label>
            <label>Search <input id="ccnaLabSearch" type="search" value="${esc(labSearchQuery)}" placeholder="OSPF, VLAN, IPv6, NAT…"></label>
            ${(selectedDomainFilter !== 'all' || selectedLabStatus !== 'all' || labSearchQuery) ? '<button type="button" class="btn sm" id="ccnaLabReset">Reset filters</button>' : ''}
          </div>
          <span>Showing ${filtered.length} of ${items.length} labs · ${doneCount} completed</span>
        </div>

        <div class="ccna-mission-grid">
          ${filtered.length ? filtered.map(ccnaMissionCard).join('') : '<article class="ccna-mission-card"><h3>No matching labs</h3><p>Clear or adjust your domain, status, or search filter to see available CCNA labs.</p></article>'}
        </div>
      </div>`;

      wireVersionToggle(root);
      wireCCNAMissionButtons(root);
      root.querySelector('#ccnaLabDomain')?.addEventListener('change', e => { selectedDomainFilter = e.target.value; renderCCNALabs(); });
      root.querySelector('#ccnaLabStatus')?.addEventListener('change', e => { selectedLabStatus = e.target.value; renderCCNALabs(); });
      root.querySelector('#ccnaLabSearch')?.addEventListener('input', e => { labSearchQuery = e.target.value; renderCCNALabs(); });
      root.querySelector('#ccnaLabReset')?.addEventListener('click', () => { selectedDomainFilter = 'all'; selectedLabStatus = 'all'; labSearchQuery = ''; renderCCNALabs(); });
    }

    return { renderCCNADashboard, renderCCNADomains, renderCCNALabs };
  }

  const NETWORK_TIER_NOTES = {
    t1: {
      summary: 'Covers IPv4/IPv6 interface addressing, subnet masks, broadcast domains, Ethernet switching (MAC learning, VLANs, 802.1Q trunks, STP loop prevention), access port hardening, and reading syslogs/metrics to establish Layer 1–2 reachability.',
      studyUrl: 'https://www.cisco.com/c/en/us/solutions/small-business/resource-center/networking/networking-basics.html',
      studyLabel: 'Cisco Networking Basics & Layer 2 Switching'
    },
    t2: {
      summary: 'Explains how packets cross subnets using default gateways, longest-prefix static routes, dynamic OSPFv2 adjacencies and cost metrics, and HSRP/VRRP gateway redundancy when links or primary routers fail.',
      studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/open-shortest-path-first-ospf/7039-1.html',
      studyLabel: 'Cisco Docs · IP Routing & OSPF Reference'
    },
    t3: {
      summary: 'Connects essential network services (DHCP leasing & relay, DNS resolution, NAT/PAT) with perimeter firewalls, ASA zones, extended ACLs, and encrypted site-to-site/PKI VPNs so user traffic stays reliable and protected.',
      studyUrl: 'https://www.cisco.com/c/en/us/support/docs/security/ios-firewall/23602-confaccesslists.html',
      studyLabel: 'Cisco Docs · Services, ACLs & Firewall Hardening'
    },
    t4: {
      summary: 'Builds large-scale engineering fluency: eBGP AS-path and prefix filtering, WAN redundancy, architecture design reviews, multi-fault outage triage, and building compliant topologies from written specifications.',
      studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/border-gateway-protocol-bgp/13753-25.html',
      studyLabel: 'Cisco Docs · BGP Best-Path & Enterprise Design'
    },
    t5: {
      summary: 'Combines network diagnostics with Linux host operations under P1 incident command: weighing availability vs security tradeoffs, coordinating stakeholder status updates, and fixing cross-layer DNS/SSH/web outages.',
      studyUrl: 'https://sre.google/sre-book/managing-incidents/',
      studyLabel: 'Google SRE · Managing Incidents'
    }
  };

  global.createCCNAInterface = createCCNAInterface;
  global.NETWORK_TIER_NOTES = NETWORK_TIER_NOTES;
  global.CCNA_BLUEPRINT = {
    CCNA_VERSIONS, CCNA_DRILLS, V2_DOMAIN_MAP, domainKeyFor, drillDomainFor, computeReadiness,
    CCNA_V2_QUIZ_DOMAIN_MAP, CCNA_V2_QUIZ_OVERRIDES, CCNA_V2_LEGACY_IDS, CCNA_V2_DELTA_PREFIX,
    ccnaV2QuizDomain, tagCCNAv2Questions, ccnaV2QuizCoverage
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      createCCNAInterface, CCNA_VERSIONS, CCNA_DRILLS, V2_DOMAIN_MAP, NETWORK_TIER_NOTES,
      domainKeyFor, drillDomainFor, computeReadiness,
      CCNA_V2_QUIZ_DOMAIN_MAP, CCNA_V2_QUIZ_OVERRIDES, CCNA_V2_LEGACY_IDS, CCNA_V2_DELTA_PREFIX,
      ccnaV2QuizDomain, tagCCNAv2Questions, ccnaV2QuizCoverage
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
