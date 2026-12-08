(function (global) {
  'use strict';

  const CCNP_BLUEPRINTS = {
    'ccnp-ent': {
      kickerPrefix: 'Cisco Certified Network Professional · Routing & Switching',
      heading: 'CCNP Enterprise Learning Centre',
      subtitle: 'Master enterprise architecture, overlay virtualization, OSPF/eBGP routing, Rapid PVST+/LACP switching, network assurance, infrastructure security, and NetOps automation.',
      badge: 'ENCOR',
      defaultVersion: 'encor-v1.2',
      versions: {
        'encor-v1.2': {
          id: 'encor-v1.2',
          label: '350-401 ENCOR v1.2',
          shortSub: 'Core Exam · 120 min',
          window: 'Core exam · Enterprise infrastructure, security & AI/NetOps',
          domains: [
            {
              id: '1.0 Architecture',
              weight: 15,
              focus: 'Two/three-tier enterprise LAN, HSRP/VRRP HA, SD-Access & SD-WAN planes, QoS classification & queuing, on-prem vs cloud',
              summary: 'Focuses on end-to-end enterprise campus and WAN design tradeoffs. Covers resilient collapsed-core vs three-tier topologies, HSRP/VRRP gateway tracking and preemption, Cisco SD-Access LISP/VXLAN fabric separation, Catalyst SD-WAN planes (vManage, vBond, vSmart), DiffServ QoS trust boundaries, and on-prem vs cloud connectivity models.',
              studyUrl: 'https://www.cisco.com/c/en/us/solutions/enterprise/design-zone-networking/index.html',
              studyLabel: 'Cisco Design Zone · Enterprise & SD-WAN'
            },
            {
              id: '2.0 Virtualization',
              weight: 10,
              focus: 'Device/VRF-Lite segmentation, GRE & IPsec tunnel overlays, LISP (RLOC/EID) and VXLAN EVPN fabrics',
              summary: 'Explains how modern fabrics decouple virtual tenant topologies from physical underlay routers. Master VRF-Lite route-table isolation, GRE and IPsec point-to-point tunnel encapsulation, LISP mapping between Endpoint IDs (EID) and Routing Locators (RLOC), and VXLAN 24-bit VNI Layer 2 extension over routed spines.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9000/software/cisco_ios_xe/vxlan/configuration/guide/b_vxlan_cg.html',
              studyLabel: 'Cisco Docs · VRF, GRE, LISP & VXLAN'
            },
            {
              id: '3.0 Infrastructure',
              weight: 30,
              focus: 'Rapid PVST+/MST STP, Root/BPDU Guard, LACP, OSPFv2/v3, eBGP neighbor policy, PIM-SM multicast, NTP & FHRP',
              summary: 'The core switching and routing engine of ENCOR (30% weight). Covers scaling STP with Rapid PVST+ and MSTP instances, Root Guard/BPDU Guard/Loop Guard protection, LACP 802.3ad EtherChannels, OSPFv2/v3 multi-area design and passive interfaces, EIGRP concepts, eBGP path selection (Weight, Local_Pref, AS-Path), PIM-SM/Auto-RP multicast, and IP Services (NTP, NAT/PAT, HSRP/VRRP).',
              studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/border-gateway-protocol-bgp/13753-25.html',
              studyLabel: 'Cisco Docs · BGP Best-Path & OSPF Routing'
            },
            {
              id: '4.0 Network Assurance',
              weight: 10,
              focus: 'Syslog, NTP sync, SNMP, SPAN/RSPAN/ERSPAN, Flexible NetFlow, IP SLA & Catalyst Center assurance',
              summary: 'Covers full-stack observability for rapid fault isolation and capacity planning. Learn to correlate synchronized NTP timestamps with Syslog severities, capture packets with Local SPAN, RSPAN, and ERSPAN, export Flexible NetFlow/IPFIX 5-tuple accounting records, verify path SLAs with IP SLA, secure SNMP, and leverage Catalyst Center ML baselines to cut alert fatigue.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/ios-xml/ios/fnetflow/configuration/xe-16/fnf-xe-16-book.html',
              studyLabel: 'Cisco Docs · Flexible NetFlow & Assurance'
            },
            {
              id: '5.0 Security',
              weight: 20,
              focus: 'AAA (TACACS+/RADIUS), infrastructure ACLs & CoPP, REST API & wireless security, TrustSec/MACsec & L2 defense',
              summary: 'Hardens routing, switching, wireless, and programmable planes against abuse. Covers local & TACACS+/RADIUS AAA device access control, infrastructure ACLs, Control Plane Policing (CoPP), REST API token/TLS security, WPA2/WPA3 & 802.1X wireless security, Layer 2 Port-Security/DHCP Snooping/DAI, and campus segmentation via Cisco TrustSec SGTs and 802.1AE MACsec.',
              studyUrl: 'https://www.cisco.com/c/en/us/about/security-center/copp-best-practices.html',
              studyLabel: 'Cisco Docs · CoPP & Infrastructure Security'
            },
            {
              id: '6.0 Automation and Artificial Intelligence',
              weight: 15,
              focus: 'Python, JSON/XML, YANG, NETCONF/RESTCONF, Catalyst Center/SD-WAN APIs, EEM, Ansible & AI/ML NetOps',
              summary: 'Shifts operational workflows from ad-hoc CLI to API-driven automation. Covers interpreting Python scripts and JSON/XML payloads, structured YANG models, NETCONF/SSH vs RESTCONF/HTTPS operations, Catalyst Center and SD-WAN Manager REST APIs/HTTP response codes, Embedded Event Manager (EEM) applets, agent vs agentless Ansible orchestration, and predictive/generative AI in NetOps.',
              studyUrl: 'https://developer.cisco.com/docs/ios-xe/',
              studyLabel: 'Cisco DevNet · NETCONF, RESTCONF & YANG'
            }
          ]
        },
        'enarsi-v1.0': {
          id: 'enarsi-v1.0',
          label: '300-410 ENARSI v1.1',
          shortSub: 'Concentration · 90 min',
          window: 'Implementing Cisco Enterprise Advanced Routing & Services (v1.1)',
          domains: [
            {
              id: '1.0 Layer 3 Technologies',
              weight: 35,
              focus: 'Redistribution, route-maps, summarization, PBR, VRF-Lite, BFD, classic/named EIGRP, OSPFv2/v3 & BGP/RR/communities',
              summary: 'Deep diagnostic dive into enterprise Layer 3 routing outages (35% weight). Covers administrative distance, route-map filtering, redistribution loops, summarization, PBR, VRF-Lite route leaking, BFD fast failover, classic and named EIGRP (IPv4/IPv6, stub, variance), multi-area OSPFv2/v3 (stub/NSSA), and full BGP troubleshooting (eBGP, iBGP, route reflectors, and communities).',
              studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/border-gateway-protocol-bgp/26634-bgp-toc.html',
              studyLabel: 'Cisco Docs · Advanced BGP & OSPF Troubleshooting'
            },
            {
              id: '2.0 VPN Technologies',
              weight: 20,
              focus: 'Troubleshoot MPLS LDP, MPLS L3VPN (RD/RT/MP-BGP), DMVPN Phase 1–3, NHRP, mGRE & IPsec',
              summary: 'Focuses on diagnosing WAN overlay breaks across encrypted and provider-backed tunnels. Covers MPLS LDP label binding across P/PE cores, MPLS L3VPN RD/RT VRF import/export and PE-CE BGP (`as-override`), DMVPN Phase 1–3 NHRP redirect/shortcut signaling, and resolving GRE/IPsec recursive-routing loops.',
              studyUrl: 'https://www.cisco.com/c/en/us/support/docs/security-vpn/ipsec-negotiation-ike-protocols/14106-how-does-ipsec-work.html',
              studyLabel: 'Cisco Docs · MPLS L3VPN, DMVPN & GRE'
            },
            {
              id: '3.0 Infrastructure Security',
              weight: 20,
              focus: 'AAA & CoPP, IPv4/IPv6 ACL traffic filters, Strict/Loose uRPF & IPv6 First-Hop Security',
              summary: 'Targets troubleshooting control-plane and edge-access defenses without breaking legitimate traffic. Covers AAA authentication/authorization troubleshooting, Control Plane Policing (CoPP) drops, IPv4 ACL and IPv6 traffic filter evaluation order, uRPF Strict/Loose asymmetric-routing pitfalls, and IPv6 First-Hop Security (RA Guard, DHCPv6 Guard).',
              studyUrl: 'https://www.cisco.com/c/en/us/support/docs/security/ios-firewall/23602-confaccesslists.html',
              studyLabel: 'Cisco Docs · Infrastructure ACLs & Access Hardening'
            },
            {
              id: '4.0 Infrastructure Services',
              weight: 25,
              focus: 'SNMP, Syslog, Flexible NetFlow, NTP, IP SLA, EEM, DHCP relay/pools, NAT/PAT & Catalyst Center assurance',
              summary: 'Covers repairing the core operational services every branch and campus relies on. Diagnoses SNMP ACL/community failures, Syslog severity/reachability gaps, Flexible NetFlow exporters, drifted NTP peers, IP SLA track failover and EEM applets, DHCP relay/pool starvation, NAT/PAT overload issues, and Catalyst Center assurance workflows.',
              studyUrl: 'https://www.cisco.com/c/en/us/support/docs/ip/dynamic-host-configuration-protocol-dhcp/27470-100.html',
              studyLabel: 'Cisco Docs · DHCP, NAT, NetFlow & Services Triage'
            }
          ]
        }
      },
      drills: [
        {
          id: 'ccnp-ent-drill-hsrp-track',
          examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["hsrp-track"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '1.0 Architecture',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'Architecture',
          q: 'On an HSRP pair where R1 uses priority 110 (preempt) and R2 uses priority 100 (preempt), what decrement ensures R2 becomes Active if R1 loses its tracked uplink?',
          options: [
            'Any decrement strictly greater than 10 (e.g., 15 or 30), dropping R1 priority below 100',
            'A decrement of 5, reducing R1 priority from 110 to 105',
            'Disable preempt on R2 so standby routers ignore tracking drops'
          ],
          answer: 0,
          because: 'R2 only preempts the Active role when R1 decremented priority drops below R2 priority (100). A decrement > 10 pushes R1 below 100.'
        },
        {
          id: 'ccnp-ent-drill-sdwan-planes',
          examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["sdwan-planes"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '1.0 Architecture',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'SD-WAN',
          q: 'In Cisco Catalyst SD-WAN architecture, which component enforces orchestration and distributes OMP routing/policy across WAN Edge routers?',
          options: [
            'vBond orchestrates initial onboarding/NAT traversal; vSmart distributes OMP routes, security keys, and policies',
            'vManage forwards all encrypted IPSec data-plane packets in hardware',
            'CDP replaces BFD for SLA path probing across MPLS and Internet'
          ],
          answer: 0,
          because: 'vBond handles zero-touch orchestration/authentication, vManage acts as the NMS plane, and vSmart serves as the centralized OMP control plane.'
        },
        {
          id: 'ccnp-ent-drill-vrf-vxlan',
          examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["vrf-vxlan"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '2.0 Virtualization',
          secondary: '2.0 VPN Technologies',
          kind: 'Virtualization',
          q: 'How does VXLAN overcome the 4,094-segment ceiling of traditional 802.1Q VLANs across a routed Layer 3 leaf-spine underlay?',
          options: [
            'It encapsulates Layer 2 Ethernet frames inside UDP/IP packets using a 24-bit VXLAN Network Identifier (VNI) supporting ~16M segments',
            'It modifies Spanning Tree BPDUs to carry 32-bit VLAN tags directly on switches',
            'It disables IP routing between spine and leaf switches'
          ],
          answer: 0,
          because: 'VXLAN uses MAC-in-UDP encapsulation over an ECMP L3 underlay with a 24-bit VNI header field.'
        },
        {
          id: 'ccnp-ent-drill-lisp-roles',
          examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["lisp-roles"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '2.0 Virtualization',
          secondary: '2.0 VPN Technologies',
          kind: 'Virtualization',
          q: 'In Cisco SD-Access (LISP control plane), what is the relationship between an EID and an RLOC?',
          options: [
            'The EID identifies the endpoint host IP/MAC, while the RLOC is the routing locator IP of the fabric edge node hosting it',
            'The EID is the public ISP BGP ASN and the RLOC is a switch port speed',
            'RLOCs exist only inside Layer 2 access VLANs without IP routing'
          ],
          answer: 0,
          because: 'LISP separates identity (Endpoint ID) from location (Routing Locator), querying the Map-Server/Resolver instead of flooding ARP campus-wide.'
        },
        {
          id: 'ccnp-ent-drill-bgp-attributes',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bgp-attributes"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-attributes"]}},
          primary: '3.0 Infrastructure',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'BGP Best Path',
          q: 'Assuming valid next-hop reachability, which Cisco BGP path attribute is evaluated FIRST ahead of AS-Path length and MED?',
          code: 'Path A: Weight 0,   Local_Pref 200, AS_Path 65200\nPath B: Weight 100, Local_Pref 100, AS_Path 65200 65300',
          options: [
            'Path B wins because Cisco Weight (locally significant on the router) is checked before Local_Pref',
            'Path A wins because Local_Pref 200 outranks Weight 100',
            'Path A wins because its AS_Path length of 1 is shorter'
          ],
          answer: 0,
          because: 'Cisco BGP best-path order checks Weight (highest, local) -> Local_Pref (highest, AS-wide) -> Locally originated -> AS-Path (shortest).'
        },
        {
          id: 'ccnp-ent-drill-ospf-dr',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["ospf-dr"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["ospf-dr"]}},
          primary: '3.0 Infrastructure',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'OSPF',
          q: 'Two routers connect over a point-to-point fiber circuit configured with `ip ospf network point-to-point`. What is the benefit for OSPFv2 convergence?',
          options: [
            'Eliminates DR/BDR election wait timers and forms FULL adjacency directly',
            'Forces a 40-second Wait timer before sending Type 1 LSAs',
            'Suppresses all OSPF hello packets automatically'
          ],
          answer: 0,
          because: 'Point-to-point OSPF links skip DR/BDR election and Type 2 Network LSAs, speeding adjacency convergence.'
        },
        {
          id: 'ccnp-ent-drill-mst-stp',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["mst-stp"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '3.0 Infrastructure',
          secondary: '4.0 Infrastructure Services',
          kind: 'Switching',
          q: 'Why does a large enterprise campus migrate from Rapid PVST+ (per-VLAN STP) to MSTP (IEEE 802.1s)?',
          options: [
            'MSTP maps hundreds of VLANs onto a small number of spanning-tree instances (MSTIs), reducing switch CPU/BPDU overhead while keeping path diversity',
            'MSTP eliminates Ethernet frames completely on trunk links',
            'MSTP disables BPDU generation on root switches'
          ],
          answer: 0,
          because: 'Instead of running one STP instance per VLAN (Rapid PVST+), MST groups multiple VLANs per instance.'
        },
        {
          id: 'ccnp-ent-drill-netflow-syslog',
          examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["netflow-syslog"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["netflow-syslog"]}},
          primary: '4.0 Network Assurance',
          secondary: '4.0 Infrastructure Services',
          kind: 'Assurance',
          q: 'Which telemetry pair distinguishes control-plane state/configuration alerts from per-conversation traffic volume/5-tuple accounting?',
          options: [
            'Syslog captures state/config event messages (0–7 severity), while Flexible NetFlow exports flow 5-tuples, byte/packet counts, and interfaces',
            'NTP exports packet payloads, while CDP tracks interface utilization',
            'DHCP Snooping records CPU utilization, while VRRP exports Syslog'
          ],
          answer: 0,
          because: 'Syslog reports discrete operational events; NetFlow/IPFIX measures traffic flows, top talkers, and QoS/NAT behavior.'
        },
        {
          id: 'ccnp-ent-drill-ai-assurance',
          examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["ai-assurance"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '4.0 Network Assurance',
          secondary: '4.0 Infrastructure Services',
          kind: 'Telemetry',
          q: 'In Catalyst Center AI Network Analytics, how do dynamic peer/temporal baselines improve assurance over static threshold alerts?',
          options: [
            'ML models learn normal time-of-day and campus baselines to detect anomalies early and cut false-positive noise',
            'AI analytics turns off SNMP and streaming telemetry collectors',
            'Static thresholds automatically adjust BGP Local_Pref'
          ],
          answer: 0,
          because: 'ML-derived baselines compare current telemetry against expected site seasonality rather than brittle static global thresholds.'
        },
        {
          id: 'ccnp-ent-drill-copp-aaa',
          examAlignment: {"encor":{"domain":"5.0 Security","objectives":["copp-aaa"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["copp-aaa"]}},
          primary: '5.0 Security',
          secondary: '3.0 Infrastructure Security',
          kind: 'Infrastructure Security',
          q: 'What is the specific purpose of Control Plane Policing (CoPP) on an enterprise core router?',
          options: [
            'Rate-limits and filters traffic destined to the router CPU (BGP, OSPF, SSH, ICMP) so floods cannot starve routing protocols',
            'Encrypts transit user payloads between host LANs',
            'Replaces extended access lists on Layer 2 access ports'
          ],
          answer: 0,
          because: 'CoPP applies MQC QoS/ACL policies to traffic punted to the route processor control plane without throttling hardware data-plane transit.'
        },
        {
          id: 'ccnp-ent-drill-urpf',
          examAlignment: {"encor":{"domain":"5.0 Security","objectives":["urpf"]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["urpf"]}},
          primary: '5.0 Security',
          secondary: '3.0 Infrastructure Security',
          kind: 'Infrastructure Security',
          q: 'When Unicast Reverse Path Forwarding (uRPF) Strict Mode is enabled on an ingress interface, when is a packet permitted?',
          options: [
            'Only when the source IP has a FIB route pointing back out the exact same ingress interface',
            'Whenever the destination IP matches a default route 0.0.0.0/0',
            'Whenever the TCP checksum equals zero'
          ],
          answer: 0,
          because: 'uRPF Strict checks the CEF FIB for source IP reachability back via the receiving interface to drop spoofed source packets (avoid where asymmetric routing exists).'
        },
        {
          id: 'ccnp-ent-drill-restconf-yang',
          examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["restconf-yang"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '6.0 Automation and Artificial Intelligence',
          secondary: '4.0 Infrastructure Services',
          kind: 'Automation & AI',
          q: 'Which transport, encoding, and data-modeling stack matches RESTCONF vs NETCONF on Cisco IOS XE?',
          options: [
            'Both model state/config via YANG; NETCONF runs over SSH/XML with candidate datastores, while RESTCONF uses HTTPS/HTTP verbs with JSON or XML',
            'RESTCONF runs only over UDP/161 SNMP traps',
            'YANG replaces IP addressing inside BGP update packets'
          ],
          answer: 0,
          because: 'YANG provides the structured schema; NETCONF offers transaction locks/rollbacks over SSH/XML, and RESTCONF exposes HTTP REST operations with JSON/XML.'
        },
        {
          id: 'ccnp-ent-drill-qos-llq-shaper',
          examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["qos-llq-shaper"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '1.0 Architecture',
          secondary: '4.0 Infrastructure Services',
          kind: 'QoS · LLQ & HQoS',
          q: 'An enterprise branch connects via a 1 Gbps Ethernet handoff with a 2 Mbps ISP CIR. Why must a parent `shape average` policy wrap a child LLQ `priority` queue?',
          options: [
            'Shaping creates backpressure at 2 Mbps on the edge router so LLQ prioritizes EF voice before the ISP policer drops packets indiscriminately',
            'LLQ priority commands are ignored on Ethernet ports unless BGP is configured',
            'A parent shaper clears all DSCP markings so the ISP treats every packet equally'
          ],
          answer: 0,
          because: 'Queuing only activates during congestion; shaping on your router forces the bottleneck locally so child LLQ/CBWFQ drops bulk flows instead of voice.'
        },
        {
          id: 'ccnp-ent-drill-vrf-forwarding',
          examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["vrf-forwarding"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["vrf-forwarding"]}},
          primary: '2.0 Virtualization',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'VRF-Lite',
          q: 'When moving an active router interface into a VRF with `vrf forwarding TENANT-A`, why must you re-enter its IPv4 address afterward?',
          options: [
            'Assigning an interface to a VRF strips its existing IP address because the address belongs to a separate routing/forwarding table',
            'VRF interfaces require IPv6 link-local addresses before IPv4 can operate',
            'IOS automatically converts VRF interfaces into Layer 2 switchports'
          ],
          answer: 0,
          because: 'IOS removes existing IPv4 addresses when an interface joins a VRF to prevent accidental route-table leakage before you reassign the IP inside that VRF.'
        },
        {
          id: 'ccnp-ent-drill-dmvpn-phase3',
          examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["dmvpn-phase3"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["dmvpn-phase3"]}},
          primary: '2.0 Virtualization',
          secondary: '2.0 VPN Technologies',
          kind: 'DMVPN · NHRP',
          q: 'How does DMVPN Phase 3 eliminate hub traffic hair-pinning between branch spokes without statically meshing every spoke?',
          options: [
            'The hub sends `ip nhrp redirect` toward spokes, and spokes use `ip nhrp shortcut` to resolve and build dynamic direct spoke-to-spoke tunnels',
            'Phase 3 removes mGRE interfaces and requires dedicated point-to-point leased lines',
            'Phase 3 forces every spoke packet through the hub even after NHRP registration completes'
          ],
          answer: 0,
          because: 'DMVPN Phase 3 uses NHRP Redirect on the hub and NHRP Shortcut on spokes so summarized hub routes still allow direct dynamic spoke-to-spoke tunnels.'
        },
        {
          id: 'ccnp-ent-drill-eigrp-dual-variance',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["eigrp-dual-variance"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["eigrp-dual-variance"]}},
          primary: '3.0 Infrastructure',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'EIGRP · DUAL',
          q: 'Before EIGRP `variance <n>` can load-share traffic over a backup path, what DUAL Feasibility Condition must that backup path satisfy?',
          options: [
            'Its Reported Distance (RD) from the neighbor must be strictly less than the current Successor Feasible Distance (FD)',
            'Its Reported Distance must be exactly double the Successor metric',
            'The backup interface must run OSPF Area 0 simultaneously'
          ],
          answer: 0,
          because: 'Only loop-free Feasible Successors (RD < FD) appear in the topology table as eligible backups and can participate in `variance` unequal-cost load sharing.'
        },
        {
          id: 'ccnp-ent-drill-mpls-ldp-l3vpn',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["mpls-ldp-l3vpn"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["mpls-ldp-l3vpn"]}},
          primary: '3.0 Infrastructure',
          secondary: '2.0 VPN Technologies',
          kind: 'MPLS L3VPN',
          q: 'Across a BGP-free MPLS L3VPN core, what distinct roles do the Route Distinguisher (RD), Route Target (RT), and LDP transport labels play?',
          options: [
            'RD makes overlapping customer IPv4 prefixes unique in VPNv4; RT controls VRF import/export policy; LDP supplies the outer label across P routers',
            'RD switches packets on P routers while LDP translates customer NAT addresses',
            'Every P core router must join all customer VRFs and peer in MP-BGP VPNv4'
          ],
          answer: 0,
          because: 'P routers only inspect the outer LDP label toward the egress PE loopback, while PEs use RD for uniqueness and RT extended communities for VRF membership.'
        },
        {
          id: 'ccnp-ent-drill-pece-as-override',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["pece-as-override"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["pece-as-override"]}},
          primary: '3.0 Infrastructure',
          secondary: '2.0 VPN Technologies',
          kind: 'MPLS PE-CE BGP',
          q: 'Two customer branch sites run eBGP using the same ASN (`65100`) to an MPLS provider (`AS 65000`), and each site rejects the other site’s prefixes. What provider-side PE feature fixes this?',
          options: [
            'Configure `neighbor <ce-ip> as-override` under `address-family ipv4 vrf` on the PE so the customer ASN in AS_PATH is replaced with the provider ASN',
            'Enable `ebgp-multihop 255` on the P core router',
            'Delete the VRF route-target export statements on both PEs'
          ],
          answer: 0,
          because: 'eBGP rejects updates containing its own ASN in AS_PATH; `as-override` on the PE rewrites the peer customer ASN to the provider ASN (alternative: `allowas-in` on CE).'
        },
        {
          id: 'ccnp-ent-drill-pim-rpf-autorp',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["pim-rpf-autorp"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '3.0 Infrastructure',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'IP Multicast',
          q: 'Why do routers running pure `ip pim sparse-mode` fail to discover an Auto-RP Rendezvous Point unless `ip pim autorp listener` is enabled?',
          options: [
            'Auto-RP floods `224.0.1.39` and `224.0.1.40` in dense mode; pure sparse interfaces drop dense-flooded groups when no RP is known yet',
            'Auto-RP requires static routes pointing every multicast group to Null0',
            'PIM sparse mode blocks all unicast RPF lookups automatically'
          ],
          answer: 0,
          because: '`ip pim autorp listener` permits dense-mode flooding solely for `224.0.1.39/40` across sparse-mode interfaces, solving the Auto-RP chicken-and-egg bootstrap problem.'
        },
        {
          id: 'ccnp-ent-drill-fnf-record',
          examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["fnf-record"]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["fnf-record"]}},
          primary: '4.0 Network Assurance',
          secondary: '4.0 Infrastructure Services',
          kind: 'Flexible NetFlow',
          q: 'In a Cisco Flexible NetFlow `flow record`, what separates `match` statements from `collect` statements?',
          options: [
            '`match` defines key fields that uniquely identify each flow entry, while `collect` specifies non-key counters/attributes accumulated per flow',
            '`match` sends UDP packets to the collector while `collect` drops local traffic',
            '`collect` replaces `flow exporter` destination IP configuration'
          ],
          answer: 0,
          because: 'Key (`match`) fields determine flow cache tuple identity; non-key (`collect`) fields record bytes, packets, timestamps, or flags for those flows.'
        },
        {
          id: 'ccnp-ent-drill-span-erspan',
          examAlignment: {"encor":{"domain":"4.0 Network Assurance","objectives":["span-erspan"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '4.0 Network Assurance',
          secondary: '4.0 Infrastructure Services',
          kind: 'SPAN / ERSPAN',
          q: 'Which statement accurately differentiates Local SPAN, RSPAN, and ERSPAN for packet capture across an enterprise campus?',
          options: [
            'Local SPAN mirrors ports on the same switch; RSPAN carries mirrored frames over an intermediate trunk via a dedicated RSPAN VLAN; ERSPAN encapsulates mirrored traffic inside GRE over Layer 3 routed networks',
            'Local SPAN requires MP-BGP VPNv4 peering while ERSPAN only operates within a single switch ASIC',
            'RSPAN encrypts mirrored packets with IKEv2 IPsec tunnels automatically'
          ],
          answer: 0,
          because: 'SPAN stays local, RSPAN extends L2 mirroring using a special `remote-span` VLAN across trunks, and ERSPAN transports mirrored frames across L3 hops using GRE.'
        },
        {
          id: 'ccnp-ent-drill-bfd-timers',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["bfd-timers"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bfd-timers"]}},
          primary: '3.0 Infrastructure',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'BFD Failover',
          q: 'Why do enterprise WAN/core designs enable Bidirectional Forwarding Detection (BFD) alongside OSPF or BGP rather than relying solely on sub-second routing protocol hellos?',
          options: [
            'BFD offloads lightweight sub-second link-liveness detection to the forwarding plane and notifies all registered protocols rapidly when a silent L2/transport failure occurs',
            'BFD replaces TCP 179 for BGP NLRI exchange',
            'BFD automatically summarizes Type-3 OSPF LSAs at every ABR'
          ],
          answer: 0,
          because: 'BFD provides low-overhead sub-second failure detection shared across OSPF, EIGRP, BGP, and static routes without overloading the control-plane CPU.'
        },
        {
          id: 'ccnp-ent-drill-named-eigrp',
          examAlignment: {"encor":{"domain":"3.0 Infrastructure","objectives":["named-eigrp"]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["named-eigrp"]}},
          primary: '3.0 Infrastructure',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'Named EIGRP',
          q: 'How does EIGRP Named Mode (`router eigrp <NAME>`) differ structurally from classic numbered `router eigrp <AS>` configuration?',
          options: [
            'Named Mode centralizes IPv4/IPv6 address-families with `af-interface` and `topology base` submodes and automatically uses 64-bit wide metrics (`rib-scale 128`)',
            'Named Mode removes support for Feasibility Condition loop prevention',
            'Named Mode encapsulates EIGRP updates inside OSPF Area 0 LSAs'
          ],
          answer: 0,
          because: 'EIGRP Named Mode unifies IPv4 and IPv6 instances under named virtual instances, separates interface (`af-interface`) from topology (`topology base`) policies, and scales composite metrics to 64 bits.'
        },
        {
          id: 'ccnp-ent-drill-eem-applet',
          examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["eem-applet"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '6.0 Automation and Artificial Intelligence',
          secondary: '4.0 Infrastructure Services',
          kind: 'EEM Applets',
          q: 'An Embedded Event Manager (EEM) applet defines `event syslog pattern "LINEPROTO-5-UPDOWN.*down"`. What happens when the matching event fires on IOS?',
          options: [
            'The switch/router runs the configured `action` steps (CLI commands, syslog emission, or SNMP traps) locally on-box without waiting for an external controller',
            'The device erases its startup-config and reloads into ROMMON',
            'The EEM daemon converts all syslog hosts to NETCONF over SSH port 830'
          ],
          answer: 0,
          because: 'EEM applets monitor on-box detectors (`event syslog`, `event track`, `event timer`) and execute deterministic remediation or alerting `action` sequences locally.'
        },
        {
          id: 'ccnp-ent-drill-ipsec-ikev2-gre',
          examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["ipsec-ikev2-gre"]},"enarsi":{"domain":"2.0 VPN Technologies","objectives":["ipsec-ikev2-gre"]}},
          primary: '2.0 Virtualization',
          secondary: '2.0 VPN Technologies',
          kind: 'IPsec / DMVPN',
          q: 'When protecting DMVPN or GRE tunnels with IPsec transport mode instead of tunnel mode, why is transport mode preferred?',
          options: [
            'GRE already adds the outer delivery IP header, so IPsec transport mode avoids redundant double IP header overhead and preserves tunnel MTU efficiency',
            'IPsec transport mode eliminates the need for NHRP or dynamic routing protocols',
            'Tunnel mode cannot encrypt multicast OSPF or EIGRP packets inside GRE'
          ],
          answer: 0,
          because: 'Because GRE supplies the outer public IP header, encrypting the GRE payload in IPsec transport mode saves 20 bytes per packet of duplicate outer IP encapsulation.'
        },
        {
          id: 'ccnp-ent-drill-wlan-models',
          examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["wlan-deployment-models"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '1.0 Architecture',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'Wireless Architecture · 1.3',
          q: 'When designing enterprise branch Wi-Fi over a WAN link that must keep local corporate WLAN traffic switched at the site if WAN connectivity drops, which AP deployment mode fits best?',
          options: [
            'FlexConnect mode: CAPWAP control stays centralized on the WLC while designated branch SSIDs switch traffic locally even during WAN outages',
            'Autonomous mode: APs require zero configuration and use BGP to peer with campus distribution switches',
            'Centralized Local mode only: all data traffic is tunneled to HQ even when the WAN link is down'
          ],
          answer: 0,
          because: 'FlexConnect (formerly H-REAP) lets branch APs switch local SSIDs directly to branch VLANs while surviving WAN disconnects, whereas Centralized mode drops data if CAPWAP to the WLC fails.'
        },
        {
          id: 'ccnp-ent-drill-cef-fib',
          examAlignment: {"encor":{"domain":"1.0 Architecture","objectives":["cef-switching"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '1.0 Architecture',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'Packet Switching · 1.7',
          q: 'In Cisco Express Forwarding (CEF), what roles do the FIB and the Adjacency Table play when forwarding IP packets in hardware?',
          options: [
            'The FIB mirrors RIB longest-prefix routing decisions, while the Adjacency Table pre-stores Layer 2 rewrite headers (MAC/encapsulation) per next hop',
            'The FIB runs Spanning Tree BPDUs while the Adjacency Table filters SNMPv3 traps',
            'CEF punts every single packet in a TCP flow to the route-processor CPU'
          ],
          answer: 0,
          because: 'CEF pre-builds the Forwarding Information Base (from the RIB) and Adjacency Table (from ARP/ND) so ASICs rewrite and forward transit packets without per-packet CPU interrupts.'
        },
        {
          id: 'ccnp-ent-drill-hypervisor-vswitch',
          examAlignment: {"encor":{"domain":"2.0 Virtualization","objectives":["hypervisors-vms"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '2.0 Virtualization',
          secondary: '2.0 VPN Technologies',
          kind: 'Virtualization · 2.1',
          q: 'Why do enterprise data centers deploy Type 1 (bare-metal) hypervisors with virtual switches rather than Type 2 hypervisors for production network functions?',
          options: [
            'Type 1 hypervisors run directly on physical server hardware without a host OS layer, giving virtual switches and VNF/VM workloads lower latency and deterministic resource isolation',
            'Type 2 hypervisors replace IEEE 802.1Q VLAN tagging with Token Ring frames',
            'Type 1 hypervisors cannot connect VMs to physical NIC trunks'
          ],
          answer: 0,
          because: 'Bare-metal Type 1 hypervisors (ESXi, KVM) schedule CPU/memory and vSwitch NIC uplinks directly on hardware without general-purpose host OS overhead.'
        },
        {
          id: 'ccnp-ent-drill-trustsec-macsec',
          examAlignment: {"encor":{"domain":"5.0 Security","objectives":["trustsec-macsec"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '5.0 Security',
          secondary: '3.0 Infrastructure Security',
          kind: 'Security Design · 5.4',
          q: 'How do Cisco TrustSec (SGTs) and IEEE 802.1AE MACsec complement each other on an enterprise campus fabric?',
          options: [
            'TrustSec decouples role-based segmentation from IP subnets via Security Group Tags (SGTs), while MACsec encrypts Layer 2 Ethernet frames hop-by-hop on physical links',
            'MACsec replaces BGP ASN routing while TrustSec disables 802.1X authentication',
            'TrustSec runs only on wireless clients and cannot pass inside VXLAN headers'
          ],
          answer: 0,
          because: 'SGTs enforce IP-agnostic micro-segmentation policies (SGACLs), whereas 802.1AE MACsec provides wire-speed Layer 2 AES-GCM confidentiality and integrity on uplinks.'
        },
        {
          id: 'ccnp-ent-drill-wireless-aaa-sec',
          examAlignment: {"encor":{"domain":"5.0 Security","objectives":["wireless-security-aaa"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '5.0 Security',
          secondary: '3.0 Infrastructure Security',
          kind: 'Wireless & AAA · 5.1/5.3',
          q: 'What distinguishes TACACS+ vs RADIUS for enterprise AAA, and how does WPA3-Enterprise strengthen 802.1X wireless access?',
          options: [
            'TACACS+ uses TCP/49 encrypting the entire payload with granular per-command authorization (ideal for device admin), whereas RADIUS uses UDP for 802.1X/network access; WPA3-Enterprise adds PMF (802.11w) and stronger 192-bit CNSA/GCMP crypto',
            'RADIUS runs over TCP/49 to authorize every IOS show command individually, while WPA3 removes EAP authentication',
            'TACACS+ replaces 802.1X supplicants on endpoints with clear-text WEP keys'
          ],
          answer: 0,
          because: 'ENCOR pairs TACACS+ (TCP, full-packet encryption, independent A/A/A command control) for CLI admin with RADIUS (UDP) + 802.1X/EAP and mandatory Protected Management Frames under WPA3-Enterprise.'
        },
        {
          id: 'ccnp-ent-drill-python-json',
          examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["python-json"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '6.0 Automation and Artificial Intelligence',
          secondary: '4.0 Infrastructure Services',
          kind: 'Automation · Python/JSON',
          q: 'A NetOps script queries RESTCONF and receives a JSON body. Which Python snippet parses the response string and extracts the primary interface name?',
          code: 'payload = \'{"ietf-interfaces:interface": [{"name": "GigabitEthernet1", "enabled": true}]}\'',
          options: [
            'data = json.loads(payload); name = data["ietf-interfaces:interface"][0]["name"]',
            'data = json.dumps(payload); name = data["interface"][1]',
            'name = xml.parse(payload).root["name"]'
          ],
          answer: 0,
          because: '`json.loads()` deserializes JSON text into Python dicts/lists; the value under `"ietf-interfaces:interface"` is a list whose first item (`[0]`) is a dict containing `"name"`.'
        },
        {
          id: 'ccnp-ent-drill-rest-http-codes',
          examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["rest-apis"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '6.0 Automation and Artificial Intelligence',
          secondary: '4.0 Infrastructure Services',
          kind: 'REST APIs · Catalyst Center',
          q: 'When automating Cisco Catalyst Center or SD-WAN Manager REST APIs, what distinguishes HTTP `200/201/202` vs `401/403` vs `409` responses?',
          options: [
            '`2xx` confirms accepted/created intent (`202` async task); `401/403` indicates invalid token or RBAC failure; `409` signals resource state conflict',
            '`401` means payload syntax succeeded while `200` means TLS handshake failed',
            '`409` indicates BGP graceful restart is active on the APIC'
          ],
          answer: 0,
          because: 'REST API orchestration checks HTTP status families: `202 Accepted` returns an async task URL, `401/403` fail authentication/authorization, and `409` flags conflicting concurrent edits.'
        },
        {
          id: 'ccnp-ent-drill-ansible-agentless',
          examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["ansible-agentless"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '6.0 Automation and Artificial Intelligence',
          secondary: '4.0 Infrastructure Services',
          kind: 'Ansible · NetOps',
          q: 'Why does Ansible classify as an agentless automation tool for Cisco IOS XE switches compared to Puppet/Chef agent architectures?',
          options: [
            'Ansible pushes idempotent playbooks from a control node directly over SSH/NETCONF/RESTCONF without installing daemon software on managed switches',
            'Ansible requires installing Python agents inside every switch supervisor ROMMON',
            'Ansible transmits raw CLI changes over unauthenticated CDP frames'
          ],
          answer: 0,
          because: 'Agentless tools like Ansible and Terraform interact with network devices over standard APIs or SSH/NETCONF without running persistent onboard agent daemons.'
        },
        {
          id: 'ccnp-ent-drill-ai-ml-netops',
          examAlignment: {"encor":{"domain":"6.0 Automation and Artificial Intelligence","objectives":["ai-ml-netops"]},"enarsi":{"domain":null,"objectives":[]}},
          primary: '6.0 Automation and Artificial Intelligence',
          secondary: '4.0 Infrastructure Services',
          kind: 'AI in NetOps · ENCOR v1.2',
          q: 'Under ENCOR v1.2 Domain 6.0, what separates predictive AI/ML analytics from generative AI assistants in enterprise NetOps, and what safeguard applies before pushing changes?',
          options: [
            'Predictive ML detects telemetry anomalies and capacity trends, while generative AI drafts CLI/API templates or RCA summaries—requiring human-in-the-loop validation and dry-run checks before production commit',
            'Generative AI replaces BGP route reflectors automatically without verification',
            'Predictive ML writes raw IOS XE firmware binaries directly onto switch flash'
          ],
          answer: 0,
          because: 'ENCOR v1.2 distinguishes statistical anomaly forecasting (predictive AI) from LLM-assisted configuration/triage drafting (generative AI), emphasizing pre-commit validation and guardrails.'
        },
        {
          id: 'ccnp-ent-drill-bgp-communities',
          examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"1.0 Layer 3 Technologies","objectives":["bgp-communities"]}},
          primary: '3.0 Infrastructure',
          secondary: '1.0 Layer 3 Technologies',
          kind: 'BGP Communities',
          q: 'A regional router tags prefix `10.92.0.0/24` with `set community no-export` outbound toward a peer in the same AS, yet the route leaks to external eBGP ISPs anyway. What two checks solve this?',
          options: [
            'Verify `neighbor <ip> send-community` is enabled on the iBGP speaker (stripped by default on IOS) and confirm `no-export` suppresses advertisement outside the AS',
            'Change `no-export` to `internet` and disable `route-reflector-client`',
            'Replace BGP with static routes redistributed into RIPv2'
          ],
          answer: 0,
          because: 'Cisco IOS does NOT transmit standard BGP communities unless `neighbor ... send-community` is explicitly configured; once received, `no-export` blocks advertising the route to eBGP peers.'
        },
        {
          id: 'ccnp-ent-drill-ipv6-fhs',
          examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"3.0 Infrastructure Security","objectives":["ipv6-first-hop-security"]}},
          primary: '5.0 Security',
          secondary: '3.0 Infrastructure Security',
          kind: 'IPv6 First-Hop Security',
          q: 'A rogue laptop on an access VLAN sends forged ICMPv6 Router Advertisements, redirecting client IPv6 default gateways. Which ENARSI 3.3 feature blocks this on edge switchports?',
          options: [
            'IPv6 RA Guard (`ipv6 nd raguard`) blocking Router Advertisement messages on untrusted host-facing ports',
            'Enable `ipv6 unicast-routing` globally on every Layer 2 access port',
            'Disable Neighbor Discovery DAD completely across VLAN 1'
          ],
          answer: 0,
          because: 'IPv6 First-Hop Security features—RA Guard and DHCPv6 Guard—inspect ICMPv6/DHCPv6 messages on access ports and drop rogue router or DHCPv6 server advertisements.'
        },
        {
          id: 'ccnp-ent-drill-dhcp-relay-opt82',
          examAlignment: {"encor":{"domain":null,"objectives":[]},"enarsi":{"domain":"4.0 Infrastructure Services","objectives":["dhcp-relay-triage"]}},
          primary: '4.0 Network Assurance',
          secondary: '4.0 Infrastructure Services',
          kind: 'DHCP Relay · ENARSI 4.2',
          q: 'After configuring `ip helper-address 10.10.50.5` on a Layer 3 SVI with DHCP Snooping active on access switches, client DHCPDISCOVER packets are silently dropped by the relay router. What is the classic IOS cause?',
          options: [
            'Access switches insert Option 82 with `giaddr = 0.0.0.0`, and the IOS relay router drops untrusted packets carrying Option 82 + zero giaddr unless `ip dhcp relay information trust-all` or `no ip dhcp snooping information option` is configured',
            'DHCP relays require `ip helper-address` to point to `255.255.255.255`',
            'OSPF Area 0 strips UDP port 67 from unicast relay packets'
          ],
          answer: 0,
          because: 'When a L2 switch runs DHCP Snooping, it injects Option 82 while `giaddr` is still `0.0.0.0`; upstream IOS relay routers drop such frames by default unless configured to trust Option 82.'
        }
      ]
    },

    'ccnp-sec': {
      kickerPrefix: 'Cisco Certified Network Professional · Security',
      heading: 'CCNP Security Learning Centre',
      subtitle: 'Master NGFW/ASA firewalls, Snort 3 inline IPS, site-to-site/PKI VPNs, Zero-Trust SSE, cloud workload defense, endpoint detection, and NAC/flow visibility.',
      badge: 'SCOR',
      defaultVersion: 'scor-v2.0',
      versions: {
        'scor-v2.0': {
          id: 'scor-v2.0',
          label: '350-701 SCOR v2.0',
          shortSub: 'Effective Aug 27, 2026',
          window: 'Current Core Exam · SCOR v2.0 & 300-710 SNCF',
          domains: [
            {
              id: '1.0 Security Concepts',
              weight: 20,
              focus: 'Zero Trust & least-privilege containment, AI-driven threats & defense, post-quantum cryptography (PQC) readiness, attack frameworks',
              summary: 'Establishes modern Zero Trust architecture and threat modeling for SCOR v2.0. Covers least-privilege blast-radius containment, MITRE ATT&CK kill-chain mapping, hybrid post-quantum cryptography (PQC / ML-KEM) against harvest-now-decrypt-later risk, AI-augmented threat detection, and rapid SecOps incident response.',
              studyUrl: 'https://learningnetwork.cisco.com/s/scor-exam-topics',
              studyLabel: 'Cisco Learning Network · 350-701 SCOR Blueprint'
            },
            {
              id: '2.0 Network Security',
              weight: 25,
              focus: 'ASA/FTD firewall object-groups, Snort 3 inline IPS/IDS signatures, site-to-site IPsec/GRE & IKEv2 PKI VPNs (SCOR & 300-710 SNCF)',
              summary: 'Combines perimeter firewalling, intrusion prevention, and encrypted WAN connectivity (SCOR v2.0 + 300-710 SNCF). Covers Cisco ASA/FTD security-levels and object-groups, deploying and tuning Snort 3 inline IPS rules without false-positive outages, IKEv2 PSK/PKI VPN tunnels, and CA rollover trustpoints.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/security/firepower/70/configuration/guide/fpmc-config-guide-v70/snort_3_in_firepower_threat_defense.html',
              studyLabel: 'Cisco Docs · Secure Firewall & Snort 3 IPS'
            },
            {
              id: '3.0 Cloud Security',
              weight: 15,
              focus: 'Cloud DMZ NAT/PAT exposure control, hybrid BGP route-leak hygiene, shared responsibility & workload micro-segmentation',
              summary: 'Secures public cloud and hybrid multi-cloud connectivity under the Shared Responsibility Model. Covers locking down published microservices via service-scoped static PAT and pre-DNAT ingress ACLs, stopping RFC 1918 route leaks on hybrid eBGP interconnects, and micro-segmenting workloads.',
              studyUrl: 'https://www.cisco.com/c/en/us/solutions/hybrid-cloud/what-is-cloud-security.html',
              studyLabel: 'Cisco Security · Cloud & Hybrid Workload Defense'
            },
            {
              id: '4.0 Secure Service Edge (SSE)',
              weight: 10,
              focus: 'Cisco Secure Access SSE (SWG, CASB, ZTNA), DNS-layer security & HTTPS-only outbound web policy',
              summary: 'Shifts perimeter security to cloud-delivered Secure Service Edge (SSE) for hybrid users. Covers Zero Trust Network Access (ZTNA) per-application brokering, Secure Web Gateway (SWG) HTTPS inspection, DNS-layer C2/phishing blocking, CASB SaaS governance, and closing split-tunnel bypasses.',
              studyUrl: 'https://www.cisco.com/c/en/us/products/security/what-is-security-service-edge-sse.html',
              studyLabel: 'Cisco Security · Secure Service Edge (SSE)'
            },
            {
              id: '5.0 Endpoint Protection and Detection',
              weight: 15,
              focus: 'EDR/XDR telemetry, lateral SMB/exploit prevention via IPS, L2 port-security posture & SIEM syslog forwarding',
              summary: 'Links host-level detection with network-enforced containment. Covers correlating EDR/XDR process behavior with inline IPS SMB/445 lateral-movement blocks, stopping endpoint MAC spoofing with sticky Port-Security, and shipping tamper-evident Syslog telemetry to SIEM platforms.',
              studyUrl: 'https://www.cisco.com/c/en/us/products/security/xdr/index.html',
              studyLabel: 'Cisco Security · XDR & Endpoint Detection'
            },
            {
              id: '6.0 Network Access, Visibility, and Enforcement',
              weight: 15,
              focus: '802.1X/ISE/TrustSec VLAN segmentation, per-flow telemetry auditing & SOC visibility',
              summary: 'Provides identity-aware access control and full east-west flow visibility. Master Cisco ISE 802.1X EAPoL/RADIUS onboarding, dynamic quarantine VLANs and downloadable ACLs (dACLs), TrustSec SGT macro/micro-segmentation, and verifying enforcement via flow telemetry.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/security/ise/3-2/admin_guide/b_ise_admin_3_2.html',
              studyLabel: 'Cisco Docs · Cisco ISE 802.1X & Visibility'
            }
          ]
        },
        'scor-v1.1': {
          id: 'scor-v1.1',
          label: '350-701 SCOR v1.1',
          shortSub: 'Legacy Reference',
          window: 'Prior SCOR v1.1 Blueprint + 300-710 SNCF (300-730 SVPN retired Aug 2026)',
          domains: [
            {
              id: '1.0 Security Concepts',
              weight: 25,
              focus: 'Common threat vectors, cryptography/PKI, Cisco security architectures & SOC incident containment',
              summary: 'Foundational security architecture, threat taxonomy, symmetric/asymmetric PKI cryptography, and incident containment patterns across perimeter and internal boundaries.',
              studyUrl: 'https://learningnetwork.cisco.com/s/scor-exam-topics',
              studyLabel: 'Cisco Learning Network · SCOR Reference'
            },
            {
              id: '2.0 Network Security',
              weight: 20,
              focus: 'Cisco FTD/ASA perimeter defense, Snort IPS, site-to-site & remote-access VPN (SCOR / SNCF)',
              summary: 'Perimeter defense with Cisco ASA/FTD firewalls, Snort inline intrusion prevention policies, and IPsec/IKEv2 site-to-site and remote-access VPN architectures.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/security/asa/asa916/configuration/firewall/asa-916-firewall-config.html',
              studyLabel: 'Cisco Docs · ASA/FTD & VPN Engineering'
            },
            {
              id: '3.0 Securing the Cloud',
              weight: 15,
              focus: 'Cloud workload segmentation, API/DMZ NAT publishing & hybrid BGP policy enforcement',
              summary: 'Covers cloud deployment security models, workload micro-segmentation, strict DMZ NAT/PAT exposure control, and preventing private prefix leaks across hybrid cloud interconnects.',
              studyUrl: 'https://www.cisco.com/c/en/us/solutions/hybrid-cloud/what-is-cloud-security.html',
              studyLabel: 'Cisco Security · Securing the Cloud'
            },
            {
              id: '4.0 Content Security',
              weight: 15,
              focus: 'Web & email content security (WSA/ESA/Umbrella), DNS filtering & TLS policy control',
              summary: 'Covers enforcing acceptable use and stopping malware/phishing delivery via Web Security Appliance (WSA), Email Security (ESA), Umbrella DNS security, and TLS decryption/filtering.',
              studyUrl: 'https://docs.umbrella.com/umbrella-user-guide/docs/getting-started-with-umbrella',
              studyLabel: 'Cisco Umbrella · DNS & Web Content Security'
            },
            {
              id: '5.0 Endpoint Protection and Detection',
              weight: 10,
              focus: 'Endpoint posture, malware/lateral movement blocking & centralized SIEM logging',
              summary: 'Focuses on endpoint malware defense, posture checking, blocking east-west lateral movement (SMB/Telnet), and shipping structured Syslog evidence to SOC collectors.',
              studyUrl: 'https://www.cisco.com/c/en/us/products/security/xdr/index.html',
              studyLabel: 'Cisco Security · Endpoint & XDR Telemetry'
            },
            {
              id: '6.0 Secure Network Access, Visibility, and Enforcement',
              weight: 15,
              focus: 'AAA/ISE 802.1X segmentation, NetFlow/flow logs, DHCP snooping & DAI',
              summary: 'Applies Cisco ISE 802.1X/RADIUS dynamic VLAN and dACL policies alongside switch-level DHCP Snooping/DAI and NetFlow/flow-log telemetry auditing.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/security/ise/3-2/admin_guide/b_ise_admin_3_2.html',
              studyLabel: 'Cisco Docs · ISE Access Control & Visibility'
            }
          ]
        }
      },
      drills: [
        {
          id: 'ccnp-sec-drill-pqc-ai',
          primary: '1.0 Security Concepts',
          secondary: '1.0 Security Concepts',
          kind: 'SCOR v2.0 · Threats & Crypto',
          q: 'Why does SCOR v2.0 emphasize hybrid post-quantum cryptography (PQC) alongside automated AI threat detection?',
          options: [
            'Adversaries "harvest now, decrypt later" asymmetric traffic while AI scales phishing and polymorphic exploitation; PQC resists quantum key-exchange breaks',
            'PQC disables AES symmetric encryption completely in favor of cleartext GRE',
            'AI threat engines eliminate the need for access control lists'
          ],
          answer: 0,
          because: 'Lattice-based PQC key encapsulation (e.g., ML-KEM) protects long-lived secrets against future quantum decryption while ML/AI helps SecOps counter machine-speed attacks.'
        },
        {
          id: 'ccnp-sec-drill-containment-acl',
          primary: '1.0 Security Concepts',
          secondary: '1.0 Security Concepts',
          kind: 'Zero Trust / Containment',
          q: 'When containing a brute-force source IP probing SSH on an internal bastion that sits behind a shared firewall with public HTTPS apps, what rule order applies?',
          options: [
            'Deny the confirmed attacker source to TCP/22 above broader administrative/HTTPS permits, while preserving explicit deny ip any any at the bottom',
            'Put `permit tcp any any eq 22` at line 10 and the attacker deny at line 50',
            'Shut down all public HTTP/HTTPS interfaces globally'
          ],
          answer: 0,
          because: 'Specific deny statements must sit ahead of permissive matches in first-match ACL evaluation so attacker traffic drops without disrupting legitimate users.'
        },
        {
          id: 'ccnp-sec-drill-snort-mode',
          primary: '2.0 Network Security',
          secondary: '2.0 Network Security',
          kind: '300-710 SNCF · Snort 3',
          q: 'A Cisco Secure Firewall FTD sensor has Snort 3 rule `1000101 tcp 80 drop` active, yet exploit probes still reach the target web server. Which condition explains this?',
          options: [
            'The Snort sensor is operating in passive IDS mode (alert-only) instead of inline IPS mode',
            'Snort 3 rules only enforce UDP ports in IPS mode',
            'TCP port 80 bypasses Snort inspection automatically'
          ],
          answer: 0,
          because: 'In passive/IDS mode, traffic is copied/inspected out-of-band or non-blocking; switching to inline IPS mode enforces `drop` actions on matched packets.'
        },
        {
          id: 'ccnp-sec-drill-asa-sec-level',
          primary: '2.0 Network Security',
          secondary: '2.0 Network Security',
          kind: '300-710 SNCF · ASA/FTD',
          q: 'On a Cisco ASA firewall with `inside` (security-level 100) and `outside` (security-level 0), how is new inbound traffic from outside to inside handled by default?',
          options: [
            'Denied by default unless an explicit inbound ACL on `outside` permits it (and matching NAT exists if translated)',
            'Permitted automatically because level 0 routes to level 100',
            'Allowed without inspection whenever CDP is enabled'
          ],
          answer: 0,
          because: 'ASA permits outbound (higher-to-lower) by default and denies lower-to-higher unless explicitly permitted by an ACL on the lower-security ingress interface.'
        },
        {
          id: 'ccnp-sec-drill-svpn-ikev2',
          primary: '2.0 Network Security',
          secondary: '2.0 Network Security',
          kind: '350-701 SCOR · IKEv2 / PKI',
          q: 'Both IKEv2 VPN peers hold unexpired certificates issued by `SecOps-RootCA`, Phase 1 routing works, yet authentication fails on HQ. What is the likeliest cause?',
          options: [
            'HQ lacks `SecOps-RootCA` installed in its trustpoint/trusted-CA store to validate the remote peer certificate chain',
            'IKEv2 requires matching OSPF area 1 on ISP routers',
            'Tunnel interfaces must never specify remote endpoint IPs'
          ],
          answer: 0,
          because: 'Certificate-based IKEv2/PKI authentication requires mutual CA trust: both gateways must trust the issuer signing the remote peer identity certificate.'
        },
        {
          id: 'ccnp-sec-drill-cloud-shared-resp',
          primary: '3.0 Cloud Security',
          secondary: '3.0 Securing the Cloud',
          kind: 'Cloud Security',
          q: 'Under the Cloud Shared Responsibility Model for IaaS workloads, which security duties remain strictly the customer’s responsibility?',
          options: [
            'Guest OS patching, virtual firewall/security-group rules, IAM least privilege, data encryption & BGP/ingress filtering',
            'Physical datacenter locks, hypervisor hardware firmware, and utility power redundancy',
            'Replacing top-of-rack provider switches'
          ],
          answer: 0,
          because: 'Cloud providers secure physical facilities and underlying virtualization; customers own workload patching, identity, network policies, and data protection.'
        },
        {
          id: 'ccnp-sec-drill-cloud-nat',
          primary: '3.0 Cloud Security',
          secondary: '3.0 Securing the Cloud',
          kind: 'Cloud Edge',
          q: 'Why expose a cloud microservice behind static PAT (single port 443) rather than 1:1 static NAT without service filtering?',
          options: [
            'Static PAT exposes only TCP/443 while keeping administrative ports (SSH/22, Telnet/23) unreachable from external hosts',
            'Static PAT disables TLS certificate checks on browsers',
            'Static PAT leaks internal RFC 1918 addresses directly into internet BGP tables'
          ],
          answer: 0,
          because: 'Service-scoped static PAT combined with a strict perimeter ACL shrinks the public attack surface to only approved application ports.'
        },
        {
          id: 'ccnp-sec-drill-sse-ztna',
          primary: '4.0 Secure Service Edge (SSE)',
          secondary: '4.0 Content Security',
          kind: 'SSE · ZTNA / SWG',
          q: 'How does Zero Trust Network Access (ZTNA) within Cisco Secure Access (SSE) differ from legacy full-tunnel corporate VPN?',
          options: [
            'ZTNA grants per-application, identity- and posture-verified access without placing the endpoint onto the internal L3 corporate subnet',
            'ZTNA forces all endpoints into VLAN 1 across every branch switch',
            'ZTNA bypasses DNS and TLS inspection altogether'
          ],
          answer: 0,
          because: 'ZTNA brokers least-privilege app-level sessions after verifying user identity + device posture, preventing broad lateral movement across internal LAN subnets.'
        },
        {
          id: 'ccnp-sec-drill-sse-dns',
          primary: '4.0 Secure Service Edge (SSE)',
          secondary: '4.0 Content Security',
          kind: 'SSE · DNS Security',
          q: 'In Content/DNS security (Umbrella / Secure Access), what is the value of resolving endpoint DNS queries through a cloud recursive security resolver?',
          options: [
            'Known malware, C2 callbacks, and phishing domains are intercepted at the DNS query stage before any TCP/TLS socket connects',
            'Recursive DNS encrypts all Layer 2 ARP frames on access switches',
            'It replaces firewall ACLs inside the data center'
          ],
          answer: 0,
          because: 'Enforcing security at the DNS layer blocks malicious destinations across all ports/protocols prior to initial payload exchange.'
        },
        {
          id: 'ccnp-sec-drill-edr-telemetry',
          primary: '5.0 Endpoint Protection and Detection',
          secondary: '5.0 Endpoint Protection and Detection',
          kind: 'EDR / XDR',
          q: 'Why does Cisco XDR correlate endpoint EDR process telemetry with inline IPS alerts and router Syslog/flow logs?',
          options: [
            'Correlating host execution with network lateral movement exposes multi-stage attacks faster than isolated siloed alerts',
            'Correlating logs automatically disables port-security sticky MAC enforcement',
            'SIEM forwarding replaces endpoint malware prevention signatures'
          ],
          answer: 0,
          because: 'XDR connects endpoint behaviors (malicious child processes) with network telemetry (SMB/445 spikes, DNS C2) into actionable incident timelines.'
        },
        {
          id: 'ccnp-sec-drill-ise-8021x',
          primary: '6.0 Network Access, Visibility, and Enforcement',
          secondary: '6.0 Secure Network Access, Visibility, and Enforcement',
          kind: '802.1X & ISE',
          q: 'During Cisco ISE 802.1X onboarding, an authenticated workstation receives a downloadable ACL (dACL) and VLAN assignment. Which protocol carries credentials from switch to ISE?',
          options: [
            'RADIUS (with EAP over LAN / EAPoL between supplicant and switch authenticator)',
            'TACACS+ using OSPF multicast hellos',
            'SNMPv1 community strings over UDP/161'
          ],
          answer: 0,
          because: '802.1X uses EAPoL between client (supplicant) and switch (authenticator), encapsulated in RADIUS between the switch and Cisco ISE.'
        },
        {
          id: 'ccnp-sec-drill-dai-snooping',
          primary: '6.0 Network Access, Visibility, and Enforcement',
          secondary: '6.0 Secure Network Access, Visibility, and Enforcement',
          kind: 'L2 Visibility & Defense',
          q: 'How does Dynamic ARP Inspection (DAI) stop ARP spoofing on enterprise access switches?',
          options: [
            'DAI intercepts ARP packets on untrusted ports and drops any IP-to-MAC mapping that violates the DHCP Snooping binding database',
            'DAI converts all access ports into 802.1Q trunk links',
            'DAI disables Gratuitous ARP from the default gateway router'
          ],
          answer: 0,
          because: 'DAI enforces IP-MAC integrity at Layer 2 by checking ARP requests/replies against trusted DHCP Snooping bindings (or static ARP ACLs).'
        },
        {
          id: 'ccnp-sec-drill-ai-llm-risks',
          primary: '1.0 Security Concepts',
          secondary: '1.0 Security Concepts',
          kind: 'SCOR v2.0 · AI Security',
          q: 'Under SCOR v2.0, which control best mitigates prompt-injection and excessive agency risks when integrating generative AI assistants with network automation APIs?',
          options: [
            'Enforce least-privilege API tokens, human-in-the-loop approval for state-changing PATCH/POST calls, and strict schema validation before execution',
            'Grant every LLM agent unrestricted privilege-15 SSH access across all core routers',
            'Disable HTTPS TLS verification on RESTCONF interfaces'
          ],
          answer: 0,
          because: 'Zero-Trust principles for AI NetOps constrain API credentials to minimal scope, sanitize tool outputs, and gate destructive mutations behind verification.'
        },
        {
          id: 'ccnp-sec-drill-restconf-rbac',
          primary: '1.0 Security Concepts',
          secondary: '1.0 Security Concepts',
          kind: 'API Hardening',
          q: 'A privilege-5 monitoring account tries to send an HTTP PATCH to `/restconf/data/ietf-interfaces:interfaces/interface=eth1` on IOS XE. What response occurs?',
          options: [
            'HTTP 403 Forbidden because modifying configuration via RESTCONF requires privilege level 15',
            'HTTP 200 OK followed by automatic privilege escalation',
            'UDP 161 timeout on the SNMP manager'
          ],
          answer: 0,
          because: 'IOS XE enforces privilege-15 authorization for RESTCONF write/PATCH operations; read-only lower privilege users receive 403 Forbidden.'
        },
        {
          id: 'ccnp-sec-drill-asa-packet-tracer',
          primary: '2.0 Network Security',
          secondary: '2.0 Network Security',
          kind: '300-710 SNCF · ASA Diagnostics',
          q: 'When running `packet-tracer input outside tcp 203.0.113.50 12345 198.51.100.10 443` on a Cisco ASA firewall, what does an `ACTION: drop` at the `ACCESS-LIST` phase indicate?',
          options: [
            'Ingress packet reached the `outside` interface and matched an explicit/implicit deny in the bound inbound `access-group` ACL before forwarding',
            'The internal DMZ switchport has PortFast disabled',
            'The ASA translated the destination IP to 0.0.0.0 successfully'
          ],
          answer: 0,
          because: '`packet-tracer` walks every ASA pipeline stage (ROUTE-LOOKUP, NAT, ACCESS-LIST, IP-OPTIONS); a drop in `ACCESS-LIST` pinpoints missing or mismatched ACL rules.'
        },
        {
          id: 'ccnp-sec-drill-snort-tuning',
          primary: '2.0 Network Security',
          secondary: '2.0 Network Security',
          kind: '300-710 SNCF · Snort 3 Tuning',
          q: 'An inline Snort 3 rule blocks legitimate HTTPS/443 API traffic while an attacker still exploits Cleartext HTTP/80. What surgical remediation restores service without leaving HTTP exposed?',
          options: [
            'Disable or remove the false-positive 443 rule while keeping active inline IPS `drop` rules targeting malicious TCP/80 traffic',
            'Switch the entire FTD sensor permanently to passive IDS mode',
            'Delete all firewall interfaces and disable Snort globally'
          ],
          answer: 0,
          because: 'Effective IPS operations suppress or tune false-positive SIDs cleanly rather than disabling inline prevention globally.'
        },
        {
          id: 'ccnp-sec-drill-cloud-microseg',
          primary: '3.0 Cloud Security',
          secondary: '3.0 Securing the Cloud',
          kind: 'Cloud Micro-Segmentation',
          q: 'In a multi-tier cloud VPC architecture, why should east-west security rules allow web pods to reach database pods only on TCP/5432 rather than permitting `any` between subnets?',
          options: [
            'Restricting east-west ports stops lateral SSH/SMB pivoting if a public-facing web container is compromised',
            'Allowing TCP/5432 disables BGP route advertisements automatically',
            'Security groups only inspect traffic after it leaves the internet gateway'
          ],
          answer: 0,
          because: 'Workload micro-segmentation enforces least-privilege east-west connectivity so compromised front-end nodes cannot exploit administrative services on back-end databases.'
        },
        {
          id: 'ccnp-sec-drill-sse-casb',
          primary: '4.0 Secure Service Edge (SSE)',
          secondary: '4.0 Content Security',
          kind: 'SSE · CASB & SWG',
          q: 'How do Cloud Access Security Broker (CASB) policies and Secure Web Gateway (SWG) TLS inspection complement each other inside SSE?',
          options: [
            'SWG decrypts and inspects inline HTTPS traffic for malware/DLP while CASB governs sanctioned/unsanctioned SaaS app usage and cloud API posture',
            'CASB replaces 802.1X authentication on campus access switches',
            'SWG drops all encrypted TLS 1.3 traffic automatically'
          ],
          answer: 0,
          because: 'Together, SWG inline web inspection and CASB API/inline SaaS governance give visibility and DLP control across cloud applications.'
        },
        {
          id: 'ccnp-sec-drill-xdr-containment',
          primary: '5.0 Endpoint Protection and Detection',
          secondary: '5.0 Endpoint Protection and Detection',
          kind: 'EDR / XDR Containment',
          q: 'After Cisco XDR detects ransomware SMB scanning from workstation `wkst2`, why must containment leave HTTPS/443 to the EDR cloud reachable when moving `wkst2` to Quarantine VLAN 99?',
          options: [
            'Maintaining narrow management reachability lets SecOps keep EDR telemetry, isolate the process, and push remediation without allowing lateral SMB/445',
            'VLAN 99 requires port 445 open to every database server',
            'EDR agents communicate over ICMP echo broadcasts only'
          ],
          answer: 0,
          because: 'Controlled quarantine ACLs cut east-west lateral movement while preserving the narrow control channel required for endpoint triage and remediation.'
        },
        {
          id: 'ccnp-sec-drill-trustsec-coa',
          primary: '6.0 Network Access, Visibility, and Enforcement',
          secondary: '6.0 Secure Network Access, Visibility, and Enforcement',
          kind: 'TrustSec · CoA',
          q: 'How do Cisco ISE Change of Authorization (CoA) and TrustSec Security Group Tags (SGTs) respond when an already-connected endpoint fails a posture check?',
          options: [
            'ISE issues a dynamic RADIUS CoA (`UDP/1700` or `3799`) to re-assign the endpoint’s dACL, quarantine VLAN, or SGT without waiting for re-authentication',
            'The switch waits 30 days until DHCP lease expiration before applying new policy',
            'SGTs force every frame to cross an external BGP internet peer'
          ],
          answer: 0,
          because: 'RADIUS CoA pushes real-time policy updates (quarantine VLAN, dACL, or updated TrustSec SGT) mid-session whenever posture or threat intelligence changes.'
        }
      ]
    },

    'ccna-sec': {
      kickerPrefix: 'Cisco Certified Network Associate · Cybersecurity',
      heading: 'CCNA Cybersecurity Learning Centre',
      subtitle: 'Prepare for 200-201 CCNACBR v1.2: security concepts, security monitoring, host-based analysis, network intrusion analysis, and incident response policies and procedures. Hands-on defence labs remain available as supplementary practice.',
      badge: '200-201',
      defaultVersion: 'ccnacbr-200-201',
      versions: {
        'ccnacbr-200-201': {
          id: 'ccnacbr-200-201',
          label: '200-201 CCNACBR v1.2 Blueprint',
          shortSub: '5 Official Domains · Drills + Quiz',
          window: 'Understanding Cisco Cybersecurity Operations Fundamentals · Exam view (labs not scored)',
          domains: [
            {
              id: '1.0 Security Concepts',
              weight: 20,
              focus: 'CIA triad, security deployments, threat intelligence and hunting terms, risk vs threat vs vulnerability, access control models, CVSS metrics, 5-tuple and detection methods',
              summary: 'Covers the vocabulary of security operations: the CIA triad, how network, endpoint, application, SIEM/SOAR, container and cloud deployments compare, risk and exploit terminology, access control models (DAC, MAC, RBAC, ABAC, rule- and time-based), CVSS v3 metric terms, and rule-based versus behavioural detection.',
              studyUrl: 'https://www.cisco.com/site/us/en/learn/training-certifications/exams/ccnacbr.html',
              studyLabel: 'Cisco · 200-201 CCNACBR exam page'
            },
            {
              id: '2.0 Security Monitoring',
              weight: 25,
              focus: 'Data from tcpdump, NetFlow, NGFW, proxies and email filtering; visibility effects of NAT, Tor, encryption and P2P; network, web, endpoint and social-engineering attacks; certificates',
              summary: 'Explains which telemetry each technology provides and how NAT/PAT, tunnelling, Tor, encryption, P2P and load balancing reduce visibility. Recognises network, web application (SQL injection, command injection, XSS), endpoint and social-engineering attacks, including AI-generated lures, and the role of PKI and certificate components.',
              studyUrl: 'https://www.cisco.com/site/us/en/learn/training-certifications/certifications/cybersecurity/associate/index.html',
              studyLabel: 'Cisco · CCNA Cybersecurity certification'
            },
            {
              id: '3.0 Host-Based Analysis',
              weight: 20,
              focus: 'HIDS, antimalware and host firewalls; Windows and Linux components and logs; IOCs vs IOAs; evidence types; sandbox reports; hashes and URLs',
              summary: 'Builds endpoint investigation skills: how host protection technologies detect threats, where Windows and Linux record evidence, how to read OS, SIEM, SOAR, application and command-line logs, how to interpret malware sandbox reports, and how attribution, chain of custody and evidence types support an investigation.',
              studyUrl: 'https://learn.microsoft.com/en-us/windows/security/threat-protection/auditing/advanced-security-audit-policy-settings',
              studyLabel: 'Microsoft Learn · Windows security auditing'
            },
            {
              id: '4.0 Network Intrusion Analysis',
              weight: 20,
              focus: 'Mapping events to sources, true/false positives and negatives, inline vs tap, NetFlow vs packet capture, Wireshark file extraction, protocol headers, artefacts and regular expressions',
              summary: 'Teaches how to interpret intrusion events: which device produced an alert, how to classify true and false positives and negatives, the trade-offs of inline inspection versus taps and NetFlow, extracting files and intrusion elements from PCAPs, reading protocol header fields, and filtering data with basic regular expressions.',
              studyUrl: 'https://www.wireshark.org/docs/wsug_html_chunked/',
              studyLabel: 'Wireshark User’s Guide'
            },
            {
              id: '5.0 Security Policies and Procedures',
              weight: 15,
              focus: 'Asset, configuration, patch and vulnerability management; NIST SP 800-61 incident handling; NIST SP 800-86 evidence; network and server profiling; protected data; Kill Chain and Diamond Model; SOC metrics',
              summary: 'Frames the SOC process: management disciplines, the incident response life cycle and stakeholders from NIST SP 800-61 (the blueprint references the Rev. 2 phases; Rev. 3 of April 2025 realigns them to CSF 2.0), evidence collection order and integrity from SP 800-86, profiling, protected data types, intrusion classification models, and SOC metrics.',
              studyUrl: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final',
              studyLabel: 'NIST · SP 800-61 incident response'
            }
          ]
        },
        'iins-practical': {
          id: 'iins-practical',
          label: 'Hands-on Defence Labs',
          shortSub: '4 Operational Roles · 24 Labs',
          window: 'Supplementary device-defence practice · not part of the 200-201 blueprint',
          domains: [
            {
              id: '1.0 Perimeter & Firewall Defense',
              weight: 28,
              focus: 'Edge ACL minimization, shadowed ACL remediation, ASA security-levels, DMZ PAT, outbound NAT & ZBFW isolation',
              summary: 'Focuses on edge perimeter operations: reducing exposed services, fixing shadowed ACL drops during live incidents, and configuring stateful ASA zones, object-groups, DMZ static PAT, and outbound NAT safely.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/security/asa/asa916/configuration/firewall/asa-916-firewall-config.html',
              studyLabel: 'Cisco Docs · ASA Perimeter & NAT Operations'
            },
            {
              id: '2.0 Switching & Access Hardening',
              weight: 28,
              focus: 'ISE quarantine VLANs, AAA admin plane, BYOD containment, sticky Port-Security, STP root & native VLAN 999 hardening',
              summary: 'Hardens the campus access layer where endpoints connect: enforcing 802.1X/ISE quarantine policies, TACACS+/SSH management isolation, sticky Port-Security, STP Root Guard, and VLAN hopping defenses.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9300/software/release/17-9/configuration_guide/sec/b_179_sec_9300_cg.html',
              studyLabel: 'Cisco Docs · Campus Access & L2 Hardening'
            },
            {
              id: '3.0 VPN & Routing Protection',
              weight: 24,
              focus: 'Site-to-site IPsec, underlay recursive fixes, PKI CA rotation, remote-access VPN, OSPF passive-interface & eBGP RFC 1918 hygiene',
              summary: 'Keeps encrypted WAN overlays and routing protocols resilient: repairing IPsec selectors and underlay routes, managing PKI Root CA rollovers, configuring split-DNS client tunnels, and filtering rogue OSPF/BGP updates.',
              studyUrl: 'https://www.cisco.com/c/en/us/support/docs/security-vpn/ipsec-negotiation-ike-protocols/14106-how-does-ipsec-work.html',
              studyLabel: 'Cisco Docs · IPsec VPN & Routing Security'
            },
            {
              id: '4.0 IPS, Content & Incident Visibility',
              weight: 20,
              focus: 'Forensic NTP & SIEM syslog, Snort 3 inline IPS, false-positive tuning, DNS resolver security & SWG DLP/HTTPS enforcement',
              summary: 'Equips SecOps responders to detect, correlate, and stop active exploits: maintaining NTP/Syslog forensic accuracy, operating Snort 3 inline IPS, resolving false-positive SIDs, and enforcing DNS/SWG content policies.',
              studyUrl: 'https://www.cisco.com/c/en/us/td/docs/security/firepower/70/configuration/guide/fpmc-config-guide-v70/intrusion_policies_snort_3.html',
              studyLabel: 'Cisco Docs · Snort 3 IPS & Threat Visibility'
            }
          ]
        }
      },
      drills: [
        {
          id: 'ccna-sec-drill-cbr-detection',
          primary: '1.0 Security Concepts',
          secondary: null,
          kind: '1.0 Security Concepts · Detection',
          q: 'A detection fires when a host’s outbound DNS volume deviates sharply from its own recent baseline, even though no known-bad domain is involved. What kind of detection is this?',
          options: [
            'Behavioural (statistical) detection that compares activity with a learned baseline',
            'Rule-based signature detection that matches a known-bad pattern',
            'Static allowlisting of approved applications'
          ],
          answer: 0,
          because: 'Rule-based detection matches known patterns; behavioural and statistical detection flags deviations from normal, which can catch unknown threats but needs tuning.'
        },
        {
          id: 'ccna-sec-drill-cbr-windows-logon',
          primary: '3.0 Host-Based Analysis',
          secondary: null,
          kind: '3.0 Host-Based Analysis · Windows',
          q: 'A Windows Security log shows dozens of event 4625 entries for one account, then event 4624 from the same source address. What is the most likely story?',
          options: [
            'Repeated failed logons followed by a successful logon: a likely password-guessing success',
            'A scheduled task ran and then the audit log was cleared',
            'A service was installed and then started'
          ],
          answer: 0,
          because: 'Event 4625 is a failed logon and 4624 a successful one. Many failures then a success from one source suggests guessed credentials.'
        },
        {
          id: 'ccna-sec-drill-cbr-syn-scan',
          primary: '4.0 Network Intrusion Analysis',
          secondary: null,
          kind: '4.0 Network Intrusion Analysis · PCAP',
          q: 'In a capture, one source sends SYNs to hundreds of ports on a server; the server answers SYN/ACK on 22 and 443 and RST/ACK elsewhere. What does the analyst conclude?',
          options: [
            'A SYN port scan found TCP 22 and 443 open',
            'The server is under a completed brute-force attack on every port',
            'The capture shows normal HTTPS browsing'
          ],
          answer: 0,
          because: 'SYN/ACK means a listening port; RST/ACK means closed. Rapid SYNs to many ports from one host is reconnaissance by port scanning.'
        },
        {
          id: 'ccna-sec-drill-cbr-volatility',
          primary: '5.0 Security Policies and Procedures',
          secondary: null,
          kind: '5.0 Policies & Procedures · Evidence',
          q: 'A responder reaches a running, compromised server. Following NIST SP 800-86, what should be collected first?',
          options: [
            'Volatile data such as memory, running processes and network connections',
            'A full disk image after shutting the server down',
            'Printed copies of the configuration files'
          ],
          answer: 0,
          because: 'Evidence is collected in order of volatility. Memory and live state are lost at power-off, whereas disk contents persist.'
        },
        {
          id: 'ccna-sec-drill-shadowed-acl',
          primary: null,
          secondary: '1.0 Perimeter & Firewall Defense',
          kind: '1.0 Security Concepts',
          q: 'During an incident, you append `deny ip host 198.51.100.77 any` at sequence 30 below `10 permit tcp any any eq 22`. Why does SSH brute-forcing continue?',
          options: [
            'ACLs evaluate top-down first-match; sequence 10 matches and permits the attacker before sequence 30 is ever reached',
            'Extended ACLs only block UDP traffic below sequence 50',
            'The implicit permit ip any any overrides explicit deny entries'
          ],
          answer: 0,
          because: 'Specific deny entries (containment rules) must always sit at lower sequence numbers above broader permit statements.'
        },
        {
          id: 'ccna-sec-drill-ntp-syslog',
          primary: '3.0 Host-Based Analysis',
          secondary: '4.0 IPS, Content & Incident Visibility',
          kind: '1.0 Security Concepts',
          q: 'Why must firewall/router clocks synchronize via authenticated NTP before shipping Syslog records to a SIEM during breach triage?',
          options: [
            'Skewed device clocks break cross-device timeline correlation and undermine forensic evidence admissibility',
            'Syslog packets are dropped by Ethernet switches unless NTP stratum equals 16',
            'NTP encrypts all SSH management payloads automatically'
          ],
          answer: 0,
          because: 'Accurate synchronized timestamps let SecOps correlate firewall denies, IPS signatures, and endpoint alerts across distributed logs.'
        },
        {
          id: 'ccna-sec-drill-8021x-radius',
          primary: null,
          secondary: '2.0 Switching & Access Hardening',
          kind: '2.0 Secure Access',
          q: 'How do TACACS+ and RADIUS split responsibilities in classic Cisco Secure Access designs?',
          options: [
            'TACACS+ excels at device administration (per-command authorization, encrypted TCP/49); RADIUS handles network access control/802.1X & ISE posture (UDP 1812/1813)',
            'RADIUS provides per-command CLI accounting while TACACS+ handles EAPoL supplicants',
            'Both protocols require disabling SSH on management VTY lines'
          ],
          answer: 0,
          because: 'TACACS+ encrypts the entire payload and separates AAA cleanly for network device CLI admin; RADIUS is the standard for 802.1X/NAC endpoint onboarding.'
        },
        {
          id: 'ccna-sec-drill-byod-quarantine',
          primary: null,
          secondary: '2.0 Switching & Access Hardening',
          kind: '2.0 Secure Access',
          q: 'An endpoint fails ISE posture verification and is dynamically placed into Quarantine VLAN 99. Which enforcement keeps remediation viable without exposing corporate assets?',
          options: [
            'Permit only DHCP, DNS, and HTTPS toward remediation/ISE servers while denying all access to internal production and database subnets',
            'Place the endpoint on trunk native VLAN 1 with `permit ip any any`',
            'Disable DHCP snooping so the host can assign itself a server IP'
          ],
          answer: 0,
          because: 'Quarantine dACLs isolate non-compliant endpoints from production LANs while still permitting DHCP/DNS/remediation portal access.'
        },
        {
          id: 'ccna-sec-drill-ipsec-ikev2',
          primary: null,
          secondary: '3.0 VPN & Routing Protection',
          kind: '3.0 VPN · Site-to-Site',
          q: 'Site-to-site IPsec Phase 1 establishes between HQ and Branch, yet private subnets cannot reach each other across `tun0`. Which two conditions are most critical to inspect?',
          options: [
            'Protected traffic selector routes pointing into `tun0` and mutual underlay reachability to the tunnel destination IP',
            'Disabling static routes on the underlay router and enabling Telnet',
            'Converting the tunnel to Layer 2 802.1Q trunking'
          ],
          answer: 0,
          because: 'Even when PSK/IKEv2 parameters match, missing routes pointing interesting traffic through `tun0` or broken underlay next-hop resolution stops tunnel forwarding.'
        },
        {
          id: 'ccna-sec-drill-pki-ca-trust',
          primary: '2.0 Security Monitoring',
          secondary: '3.0 VPN & Routing Protection',
          kind: '3.0 VPN · PKI',
          q: 'After migrating Branch VPN gateways to a new Root CA (`SecOps-RootCA-v2`), tunnels fail until HQ completes a matching change. What must happen on HQ?',
          options: [
            'Install the new CA trust anchor (`SecOps-RootCA-v2`) in HQ’s trusted-CA store so peer certificate validation succeeds',
            'Delete HQ’s own identity certificate completely',
            'Lower HQ’s ASA security-level to 0'
          ],
          answer: 0,
          because: 'Mutual PKI authentication requires each peer to trust the Root/Intermediate CA that issued the remote gateway’s certificate.'
        },
        {
          id: 'ccna-sec-drill-port-security',
          primary: null,
          secondary: '2.0 Switching & Access Hardening',
          kind: '4.0 Secure R&S · L2',
          q: 'Why pair `switchport port-security maximum 1` + `mac-address sticky` with `violation shutdown` on wall jacks in public lobbies?',
          options: [
            'Locks the port to the authorized workstation MAC and immediately err-disables the port if an unauthorized device or hub plugs in',
            'Allows unlimited MAC flooding from rogue hubs without alerting',
            'Forces access ports to negotiate 802.1Q DTP trunks'
          ],
          answer: 0,
          because: 'Strict max-1 sticky Port-Security with shutdown stops MAC CAM-table flooding and blocks unauthorized physical hardware swaps.'
        },
        {
          id: 'ccna-sec-drill-vlan-hopping',
          primary: null,
          secondary: '2.0 Switching & Access Hardening',
          kind: '4.0 Secure R&S · Trunking',
          q: 'Which switch hardening pair mitigates double-tagging and DTP switch-spoofing VLAN hopping attacks?',
          options: [
            'Force user ports to `switchport mode access` (with `nonegotiate`/no trunk) and set trunk native VLAN to an unused dedicated ID like 999',
            'Keep all user ports in `dynamic desirable` and leave native VLAN as VLAN 1',
            'Allow VLAN 1 on every external DMZ access port'
          ],
          answer: 0,
          because: 'Disabling trunk negotiation on user ports prevents switch spoofing, and moving the trunk native VLAN off VLAN 1 prevents double-tag hopping.'
        },
        {
          id: 'ccna-sec-drill-ospf-passive',
          primary: null,
          secondary: '3.0 VPN & Routing Protection',
          kind: '4.0 Secure R&S · Routing',
          q: 'A pentester injects false default routes by connecting a rogue OSPF router to an office workstation jack. What OSPF hardening feature blocks this?',
          options: [
            'Configuring `passive-interface` on user-facing access LAN interfaces so OSPF advertises the subnet without forming adjacencies there',
            'Enabling OSPF Area 0 on all untrusted guest Wi-Fi ports',
            'Removing loopback interfaces from OSPF'
          ],
          answer: 0,
          because: '`passive-interface` stops OSPF Hello transmission and ignores incoming Hellos on LAN access segments while still advertising the connected prefix.'
        },
        {
          id: 'ccna-sec-drill-asa-zones',
          primary: null,
          secondary: '1.0 Perimeter & Firewall Defense',
          kind: '5.0 Firewall · ASA',
          q: 'An ASA firewall has `inside` (`security-level 100`), `dmz` (`security-level 50`), and `outside` (`security-level 0`). Without explicit ACLs, which flows are blocked by default?',
          options: [
            'Any connection initiated from a lower security-level toward a higher one (`outside -> dmz`, `outside -> inside`, and `dmz -> inside`)',
            'Connections from `inside` (100) to `outside` (0)',
            'All stateful return packets for permitted outbound sessions'
          ],
          answer: 0,
          because: 'ASA permits higher-to-lower security-level initiations by default and blocks lower-to-higher unless explicitly allowed by an ACL.'
        },
        {
          id: 'ccna-sec-drill-pre-dnat-acl',
          primary: null,
          secondary: '1.0 Perimeter & Firewall Defense',
          kind: '5.0 Firewall · NAT & ACL',
          q: 'On modern IOS XE / ASA firewalls, why should inbound edge ACLs target the translated server port or public VIP carefully when combined with Static PAT?',
          options: [
            'Static PAT only maps approved public ports (e.g., 443 -> 443) while an explicit inbound ACL blocks unauthorized scanners (SSH/22, Telnet/23) at the edge',
            'NAT overload exposes every internal server port to the Internet automatically',
            'Pre-NAT ACLs inspect only Layer 2 MAC addresses'
          ],
          answer: 0,
          because: 'Combining minimal static PAT translation with explicit perimeter ACL denies keeps administrative ports unreachable externally.'
        },
        {
          id: 'ccna-sec-drill-ips-vs-ids',
          primary: '4.0 Network Intrusion Analysis',
          secondary: '4.0 IPS, Content & Incident Visibility',
          kind: '6.0 IPS · Snort 3',
          q: 'Following a critical Snort 3 signature false positive (`SID 1000443`) dropping valid TLS traffic, why tune/suppress that single SID rather than disabling inline IPS mode globally?',
          options: [
            'Removing or tuning only the faulty SID restores legitimate HTTPS immediately while preserving inline protection against active exploits like SMB/445 worms',
            'Switching IPS to passive IDS continues blocking active exploit packets',
            'Deleting all firewall ACLs replaces the need for IPS'
          ],
          answer: 0,
          because: 'Surgical signature remediation maintains defense-in-depth coverage while eliminating availability disruption.'
        },
        {
          id: 'ccna-sec-drill-dns-security',
          primary: '2.0 Security Monitoring',
          secondary: '4.0 IPS, Content & Incident Visibility',
          kind: '7.0 Content & Endpoint',
          q: 'Workstations are using a rogue external DNS server (`10.77.99.53`) bypassing corporate filtering. Which network control stops DNS-layer C2 callbacks reliably?',
          options: [
            'Deny UDP/TCP 53 to unapproved resolvers on the gateway ACL and permit UDP/53 only toward the approved secure DNS resolver',
            'Allow UDP/53 to any destination so malware domains resolve faster',
            'Block TCP/443 while keeping rogue UDP/53 open'
          ],
          answer: 0,
          because: 'Forcing all DNS lookups through the controlled security resolver blocks phishing/C2 domains before payload connections establish.'
        },
        {
          id: 'ccna-sec-drill-swg-egress',
          primary: null,
          secondary: '4.0 IPS, Content & Incident Visibility',
          kind: '7.0 Content & Endpoint',
          q: 'Why block outbound plaintext HTTP (`80`) and direct external RDP (`3389`) when steering endpoint web traffic through a Secure Web Gateway (SWG) on HTTPS (`443`)?',
          options: [
            'Direct cleartext HTTP and unmanaged RDP bypass proxy DLP/malware inspection and provide covert data-exfiltration channels',
            'SWG requires external RDP/3389 to transport TLS certificates',
            'Plaintext HTTP automatically blocks ransomware payloads'
          ],
          answer: 0,
          because: 'Enforcing proxy-steered HTTPS while denying uninspected protocols closes shadow egress and lateral-exfiltration paths.'
        }
      ]
    }
  };

  function getTrackSpec(trackId) {
    return CCNP_BLUEPRINTS[trackId] || CCNP_BLUEPRINTS['ccnp-ent'];
  }

  function domainKeyFor(trackId, mission, versionId) {
    if (trackId === 'ccnp-ent') {
      const alignment = mission && mission.examAlignment;
      if (alignment) {
        const exam = versionId === 'enarsi-v1.0' ? alignment.enarsi : alignment.encor;
        return alignment.supplementary || !exam || !exam.domain || !Array.isArray(exam.objectives) || !exam.objectives.length
          ? null
          : exam.domain;
      }
      // Legacy missions are intentionally excluded until explicitly audited.
      return null;
    }
    if (trackId === 'ccna-sec') {
      // The 24 device-defence labs are scored only in the Hands-on Defence Labs view;
      // the 200-201 CCNACBR blueprint is a SOC-analysis exam, so they stay unscored there.
      if (versionId === 'iins-practical') return mission.opsDomain || '1.0 Perimeter & Firewall Defense';
      return null;
    }
    if (versionId === 'scor-v1.1') return mission.v1Domain || mission.domain || '1.0 Security Concepts';
    return mission.domain || '1.0 Security Concepts';
  }

  function drillDomainFor(trackId, drill, versionId) {
    if (trackId === 'ccnp-ent') {
      const alignment = drill && drill.examAlignment;
      if (alignment) {
        const exam = versionId === 'enarsi-v1.0' ? alignment.enarsi : alignment.encor;
        return !exam || !exam.domain || !Array.isArray(exam.objectives) || !exam.objectives.length ? null : exam.domain;
      }
      return null;
    }
    if (trackId === 'ccna-sec') {
      return (versionId === 'iins-practical' ? drill.secondary : drill.primary) || null;
    }
    return versionId === 'scor-v1.1' ? drill.secondary : drill.primary;
  }

  function computeCCNPReadiness(trackId, chapters, doneMap, drillResults, versionId) {
    const spec = getTrackSpec(trackId);
    const activeVer = spec.versions[versionId] ? versionId : spec.defaultVersion;
    const version = spec.versions[activeVer];
    const drills = spec.drills;

    const groups = version.domains.map(meta => {
      const missions = [];
      chapters.forEach((mission, index) => {
        if (domainKeyFor(trackId, mission, version.id) === meta.id) missions.push({ mission, index });
      });
      const domDrills = drills.filter(d => drillDomainFor(trackId, d, version.id) === meta.id);
      const labsDone = missions.filter(x => !!(doneMap && doneMap[x.mission.id])).length;
      const drillsCorrect = domDrills.filter(d => drillResults && drillResults[d.id] && drillResults[d.id].correct).length;
      const totalItems = missions.length + domDrills.length;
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
        drills: domDrills,
        labsDone,
        labsTotal: missions.length,
        drillsCorrect,
        drillsTotal: domDrills.length,
        pct
      };
    });
    const totalWeight = groups.reduce((acc, g) => acc + g.weight, 0) || 100;
    const weightedPct = Math.round(groups.reduce((acc, g) => acc + (g.pct * g.weight) / totalWeight, 0));
    return { version, groups, weightedPct, drills };
  }

  function createCCNPInterface(trackId, chapters, PROG, esc, rankFor, reloadMission, showWorkspaceView, $, saveProg) {
    const spec = getTrackSpec(trackId);
    let selectedVersion = (PROG.examVersion && spec.versions[PROG.examVersion]) ? PROG.examVersion : spec.defaultVersion;
    let selectedDomainFilter = 'all';
    let selectedLabStatus = 'all';
    let labSearchQuery = '';
    let activeDashboardDrillId = spec.drills[0].id;

    function persistProgress() {
      if (typeof saveProg === 'function') saveProg();
    }

    function ensureDrillStore() {
      if (!PROG.examDrills || typeof PROG.examDrills !== 'object') PROG.examDrills = {};
      return PROG.examDrills;
    }

    function setExamVersion(ver, rerenderView) {
      selectedVersion = spec.versions[ver] ? ver : spec.defaultVersion;
      PROG.examVersion = selectedVersion;
      selectedDomainFilter = 'all';
      persistProgress();
      if (rerenderView === 'domains') renderCCNADomains();
      else if (rerenderView === 'labs') renderCCNALabs();
      else renderCCNADashboard();
    }

    function versionToggleHtml(currentView) {
      const versionKeys = Object.keys(spec.versions);
      return `<div class="ccna-ver-switch" role="group" aria-label="Exam blueprint version">
        ${versionKeys.map(v => {
          const verSpec = spec.versions[v];
          const active = selectedVersion === v;
          return `<button type="button" class="ccna-ver-btn${active ? ' is-active' : ''}" data-ccna-ver="${esc(v)}" data-ccna-rerender="${esc(currentView)}" aria-pressed="${active}"><b>${esc(verSpec.label)}</b><small>${esc(verSpec.shortSub)}</small></button>`;
        }).join('')}
      </div>`;
    }

    function wireVersionToggle(root) {
      root.querySelectorAll('[data-ccna-ver]').forEach(btn => {
        btn.addEventListener('click', () => setExamVersion(btn.dataset.ccnaVer, btn.dataset.ccnaRerender));
      });
    }

    function missionCardHtml(item) {
      const mission = item.mission, index = item.index, done = !!PROG.done[mission.id];
      const domainLabel = domainKeyFor(trackId, mission, selectedVersion);
      const supplementary = (trackId === 'ccnp-ent' || trackId === 'ccna-sec') && !domainLabel;
      const displayDomain = domainLabel || 'Supplementary practice';
      const enarsiAligned = trackId === 'ccnp-ent' && !!(mission.examAlignment && mission.examAlignment.enarsi && mission.examAlignment.enarsi.domain);
      const badgeExtra = mission.concentration ? ` · ${mission.concentration}` : (enarsiAligned ? ` · ENARSI aligned` : (supplementary ? ' · Not scored' : ''));
      return `<article class="ccna-mission-card">
        <div class="ccna-mission-meta"><span>${esc((mission.ticket && mission.ticket.id) || 'LAB')} · ${esc(displayDomain + badgeExtra)}</span><span class="ccna-state ${done ? 'is-done' : ''}">${done ? 'Completed' : 'Not completed'}</span></div>
        <h3>${esc(mission.title)}</h3>
        <p>${esc(mission.objective || mission.story || '')}</p>
        <button class="btn sm ${done ? '' : 'primary'}" data-ccna-mission="${index}">${done ? 'Review lab' : 'Start lab'} →</button>
      </article>`;
    }

    function wireMissionButtons(root) {
      root.querySelectorAll('[data-ccna-mission]').forEach(button => button.addEventListener('click', () => {
        const index = Number(button.dataset.ccnaMission);
        if (Number.isInteger(index) && chapters[index]) reloadMission(index);
      }));
    }

    function drillCardHtml(drill, compact) {
      const drills = ensureDrillStore();
      const recorded = drills[drill.id];
      const answered = !!recorded;
      const domLabel = drillDomainFor(trackId, drill, selectedVersion);
      const displayDomain = domLabel || ((trackId === 'ccnp-ent' || trackId === 'ccna-sec') ? 'Supplementary practice · not scored' : '');
      return `<article class="ccna-drill-card" data-drill-id="${esc(drill.id)}">
        <div class="ccna-mission-meta"><span>${esc(drill.kind)} · ${esc(displayDomain)}</span><span class="ccna-state ${answered ? (recorded.correct ? 'is-done' : 'is-retry') : ''}">${answered ? (recorded.correct ? 'Correct ✓' : 'Needs review') : 'Unanswered'}</span></div>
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
        ${compact ? `<div class="ccna-drill-nav"><button type="button" class="btn sm" data-drill-next="1">Next question →</button><button type="button" class="text-action" data-goto-drills="1">Open all ${spec.drills.length} exam drills →</button></div>` : ''}
      </article>`;
    }

    function wireDrillInteractions(root, onAnswered) {
      root.querySelectorAll('[data-drill-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const parts = btn.dataset.drillPick.split(':');
          const idx = Number(parts.pop());
          const id = parts.join(':');
          const drill = spec.drills.find(d => d.id === id);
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
      const summary = computeCCNPReadiness(trackId, chapters, PROG.done, drills, selectedVersion);
      const done = chapters.filter(m => PROG.done[m.id]).length;
      const drillsCorrect = spec.drills.filter(d => drills[d.id] && drills[d.id].correct).length;
      const next = chapters.findIndex(m => !PROG.done[m.id]);
      const pct = chapters.length ? Math.round((done / chapters.length) * 100) : 0;
      const activeDrill = spec.drills.find(d => d.id === activeDashboardDrillId) || spec.drills.find(d => !(drills[d.id] && drills[d.id].correct)) || spec.drills[0];
      activeDashboardDrillId = activeDrill.id;

      root.innerHTML = `
        <div class="ccna-page">
          <header class="ccna-hero">
            <div>
              <span class="ccna-kicker">${esc(spec.kickerPrefix)} · ${esc(summary.version.label)} · ${esc(summary.version.window)}</span>
              <h1>${esc(spec.heading)}</h1>
              <p>${esc(spec.subtitle)}</p>
              <div class="ccna-hero-controls">${versionToggleHtml('dashboard')}</div>
            </div>
            <div class="ccna-hero-mark" aria-hidden="true">${esc(spec.badge)}</div>
          </header>

          <section class="ccna-summary ccna-summary-4">
            <article><span>Weighted exam readiness</span><strong>${summary.weightedPct}%</strong><div class="ccna-progress"><i style="width:${summary.weightedPct}%"></i></div><small>${esc(summary.version.label)} weights</small></article>
            <article><span>Practice labs completed</span><strong>${done}<small> / ${chapters.length}</small></strong><div class="ccna-progress"><i style="width:${pct}%"></i></div><small>${pct}% of simulator labs</small></article>
            <article><span>Exam drills mastered</span><strong>${drillsCorrect}<small> / ${spec.drills.length}</small></strong><div class="ccna-progress"><i style="width:${Math.round((drillsCorrect / spec.drills.length) * 100)}%"></i></div><small>Architecture &amp; CLI checks</small></article>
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
              ${next >= 0 ? missionCardHtml({ mission: chapters[next], index: next }) : '<article class="ccna-mission-card"><h3>Every simulator lab completed</h3><p>Revisit any domain scenario or drill to reinforce troubleshooting mastery.</p></article>'}
            </section>
            <section class="ccna-section">
              <div class="ccna-section-head"><div><span class="ccna-kicker">Quick exam practice</span><h2>Professional scenario drill</h2></div></div>
              ${drillCardHtml(activeDrill, true)}
            </section>
          </div>
        </div>`;

      wireVersionToggle(root);
      wireMissionButtons(root);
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
        const i = spec.drills.findIndex(d => d.id === activeDashboardDrillId);
        activeDashboardDrillId = spec.drills[(i + 1) % spec.drills.length].id;
        renderCCNADashboard();
      });
      root.querySelector('[data-goto-drills]')?.addEventListener('click', () => { selectedDomainFilter = 'all'; showWorkspaceView('ccna-domains'); });
    }

    function renderCCNADomains() {
      const root = $('#ccnaDomainsView'); if (!root) return;
      const drills = ensureDrillStore();
      const summary = computeCCNPReadiness(trackId, chapters, PROG.done, drills, selectedVersion);
      if (selectedDomainFilter !== 'all' && !summary.groups.some(g => g.id === selectedDomainFilter)) selectedDomainFilter = 'all';
      const visibleGroups = selectedDomainFilter === 'all' ? summary.groups : summary.groups.filter(g => g.id === selectedDomainFilter);

      root.innerHTML = `<div class="ccna-page">
        <header class="ccna-page-heading ccna-head-flex">
          <div>
            <span class="ccna-kicker">${esc(summary.version.label)} blueprint · ${esc(summary.version.window)}</span>
            <h1>Exam domains &amp; professional drills</h1>
            <p>Each domain pairs multi-device simulator troubleshooting labs with architecture, protocol, and security policy drills.</p>
          </div>
          ${versionToggleHtml('domains')}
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
            <div class="ccna-mission-grid">${group.missions.length ? group.missions.map(missionCardHtml).join('') : '<p class="dim">No simulator labs mapped to this domain yet.</p>'}</div>
            ${group.drills.length ? `<div class="ccna-subhead"><span class="ccna-kicker">Exam knowledge &amp; design checks</span><h3>Domain drills (${group.drillsCorrect}/${group.drillsTotal} mastered)</h3></div><div class="ccna-drill-grid">${group.drills.map(d => drillCardHtml(d, false)).join('')}</div>` : ''}
          </section>`).join('')}
      </div>`;

      wireVersionToggle(root);
      wireMissionButtons(root);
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
      const summary = computeCCNPReadiness(trackId, chapters, PROG.done, ensureDrillStore(), selectedVersion);
      const validDomainIds = new Set(summary.groups.map(g => g.id));
      if (selectedDomainFilter !== 'all' && !validDomainIds.has(selectedDomainFilter)) selectedDomainFilter = 'all';

      const items = chapters.map((mission, index) => ({ mission, index, done: !!PROG.done[mission.id], domain: domainKeyFor(trackId, mission, selectedVersion), supplementary: (trackId === 'ccna-sec' && !domainKeyFor(trackId, mission, selectedVersion)) || trackId === 'ccnp-ent' && (!mission.examAlignment || mission.examAlignment.supplementary || !domainKeyFor(trackId, mission, selectedVersion)) }));
      const query = labSearchQuery.trim().toLowerCase();
      const filtered = items.filter(x => {
        if (selectedDomainFilter !== 'all' && x.domain !== selectedDomainFilter) return false;
        if (selectedLabStatus === 'done' && !x.done) return false;
        if (selectedLabStatus === 'todo' && x.done) return false;
        if (query && !(`${x.mission.title} ${x.mission.objective || ''} ${x.mission.concentration || ''} ${(x.mission.ticket && x.mission.ticket.id) || ''} ${x.domain}`).toLowerCase().includes(query)) return false;
        return true;
      });
      const doneCount = items.filter(x => x.done).length;

      root.innerHTML = `<div class="ccna-page">
        <header class="ccna-page-heading ccna-head-flex">
          <div>
            <span class="ccna-kicker">Hands-on simulator practice · ${esc(summary.version.label)}</span>
            <h1>Practice labs</h1>
            <p>Investigate the topology, configure devices on the CLI, and verify forwarding, security policy, and operational state.</p>
          </div>
          ${versionToggleHtml('labs')}
        </header>

        <div class="ccna-lab-toolbar ccna-lab-filters">
          <div class="ccna-filter-controls">
            <label>Domain <select id="ccnaLabDomain" aria-label="Filter labs by domain"><option value="all">All domains</option>${summary.groups.map(g => `<option value="${esc(g.id)}"${selectedDomainFilter === g.id ? ' selected' : ''}>${esc(g.id)} (${g.weight}%)</option>`).join('')}</select></label>
            <label>Status <select id="ccnaLabStatus" aria-label="Filter labs by completion status"><option value="all"${selectedLabStatus === 'all' ? ' selected' : ''}>All (${items.length})</option><option value="todo"${selectedLabStatus === 'todo' ? ' selected' : ''}>Remaining (${items.length - doneCount})</option><option value="done"${selectedLabStatus === 'done' ? ' selected' : ''}>Completed (${doneCount})</option></select></label>
            <label>Search <input id="ccnaLabSearch" type="search" value="${esc(labSearchQuery)}" placeholder="BGP, Snort, ASA, OSPF…"></label>
            ${(selectedDomainFilter !== 'all' || selectedLabStatus !== 'all' || labSearchQuery) ? '<button type="button" class="btn sm" id="ccnaLabReset">Reset filters</button>' : ''}
          </div>
          <span>Showing ${filtered.length} of ${items.length} labs · ${doneCount} completed</span>
        </div>

        <div class="ccna-mission-grid">
          ${filtered.length ? filtered.map(missionCardHtml).join('') : '<article class="ccna-mission-card"><h3>No matching labs</h3><p>Clear or adjust your domain, status, or search filter to see available labs.</p></article>'}
        </div>
      </div>`;

      wireVersionToggle(root);
      wireMissionButtons(root);
      root.querySelector('#ccnaLabDomain')?.addEventListener('change', e => { selectedDomainFilter = e.target.value; renderCCNALabs(); });
      root.querySelector('#ccnaLabStatus')?.addEventListener('change', e => { selectedLabStatus = e.target.value; renderCCNALabs(); });
      root.querySelector('#ccnaLabSearch')?.addEventListener('input', e => { labSearchQuery = e.target.value; renderCCNALabs(); });
      root.querySelector('#ccnaLabReset')?.addEventListener('click', () => { selectedDomainFilter = 'all'; selectedLabStatus = 'all'; labSearchQuery = ''; renderCCNALabs(); });
    }

    return { renderCCNADashboard, renderCCNADomains, renderCCNALabs };
  }

  global.createCCNPInterface = createCCNPInterface;
  global.CCNP_BLUEPRINTS = CCNP_BLUEPRINTS;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createCCNPInterface, CCNP_BLUEPRINTS, domainKeyFor, drillDomainFor, computeCCNPReadiness };
  }
})(typeof window !== 'undefined' ? window : globalThis);
