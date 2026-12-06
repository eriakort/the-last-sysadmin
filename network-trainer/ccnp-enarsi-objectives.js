// Cisco 300-410 ENARSI v1.1 objective traceability.
// Objective IDs and domain weights follow Cisco's July 2025 public exam-topics PDF.
// Coverage describes the current authored assessment content, not exam guarantees.
// Readiness remains a weighted completion measure for mapped labs/drills; it is not
// a percentage of every blueprint subtopic mastered.

const ENARSI_DOMAINS = [
  { id: '1.0 Layer 3 Technologies', weight: 35 },
  { id: '2.0 VPN Technologies', weight: 20 },
  { id: '3.0 Infrastructure Security', weight: 20 },
  { id: '4.0 Infrastructure Services', weight: 25 }
];

const ENARSI_OBJECTIVES = [
  { id: '1.1', domain: ENARSI_DOMAINS[0].id, title: 'Administrative distance', coverage: 'covered', slugs: ['admin-distance'] },
  { id: '1.2', domain: ENARSI_DOMAINS[0].id, title: 'Route maps: attributes, tagging and filtering', coverage: 'covered', slugs: ['route-policy', 'route-redistribution', 'route-map-redistribution'] },
  { id: '1.3', domain: ENARSI_DOMAINS[0].id, title: 'Loop prevention: filtering, tagging, split horizon and route poisoning', coverage: 'partial', slugs: ['route-policy', 'route-redistribution', 'route-tag-loop-prevention', 'eigrp-split-horizon', 'rip-route-poisoning'] },
  { id: '1.4', domain: ENARSI_DOMAINS[0].id, title: 'Redistribution between routing protocols or sources', coverage: 'partial', slugs: ['route-redistribution', 'eigrp-to-ospf-redistribution', 'ospf-to-eigrp-redistribution', 'static-to-eigrp-redistribution', 'bgp-to-ospf-redistribution', 'ospf-to-bgp-redistribution', 'static-to-ospf-redistribution', 'connected-to-ospf-redistribution'] },
  { id: '1.5', domain: ENARSI_DOMAINS[0].id, title: 'Manual and automatic route summarization', coverage: 'covered', slugs: ['route-summarization', 'eigrp-auto-summarization'] },
  { id: '1.6', domain: ENARSI_DOMAINS[0].id, title: 'Policy-based routing', coverage: 'covered', slugs: ['policy-based-routing'] },
  { id: '1.7', domain: ENARSI_DOMAINS[0].id, title: 'VRF-Lite', coverage: 'covered', slugs: ['vrf-lite', 'vrf-forwarding'] },
  { id: '1.8', domain: ENARSI_DOMAINS[0].id, title: 'Bidirectional Forwarding Detection', coverage: 'covered', slugs: ['bfd-timers'] },
  { id: '1.9', domain: ENARSI_DOMAINS[0].id, title: 'EIGRP: classic/named, VRF/global, neighbors, path selection, stubs, load balancing and metrics', coverage: 'partial', slugs: ['eigrp-routing', 'named-eigrp', 'eigrp-dual-variance'] },
  { id: '1.10', domain: ENARSI_DOMAINS[0].id, title: 'OSPFv2/v3: address families, neighbors, network/area/router types and path preference', coverage: 'partial', slugs: ['ospf-routing', 'ospf-dr'] },
  { id: '1.11', domain: ENARSI_DOMAINS[0].id, title: 'BGP: internal/external, unicast/VRF-Lite, neighbors, path preference, route reflectors and policy', coverage: 'partial', slugs: ['bgp-routing', 'vrf-lite-bgp', 'bgp-attributes', 'bgp-communities'] },
  { id: '2.1', domain: ENARSI_DOMAINS[1].id, title: 'MPLS operations: LSR, LDP, label switching and LSP', coverage: 'partial', slugs: ['mpls-l3vpn-ldp', 'mpls-ldp-l3vpn'] },
  { id: '2.2', domain: ENARSI_DOMAINS[1].id, title: 'MPLS Layer 3 VPN', coverage: 'covered', slugs: ['mpls-l3vpn-ldp', 'mpls-ldp-l3vpn', 'pece-as-override'] },
  { id: '2.3', domain: ENARSI_DOMAINS[1].id, title: 'DMVPN: GRE/mGRE, NHRP, IPsec, dynamic neighbors and spoke-to-spoke', coverage: 'partial', slugs: ['gre-tunnels', 'dmvpn-nhrp', 'dmvpn-phase3', 'ipsec-vpn', 'ipsec-ikev2-gre'] },
  { id: '3.1', domain: ENARSI_DOMAINS[2].id, title: 'IOS AAA: TACACS+, RADIUS and local database', coverage: 'covered', slugs: ['aaa', 'copp-aaa'] },
  { id: '3.2', domain: ENARSI_DOMAINS[2].id, title: 'Router security: IPv4 ACLs, IPv6 traffic filters and uRPF', coverage: 'covered', slugs: ['ipv4-acls', 'ipv6-traffic-filter', 'urpf'] },
  { id: '3.3', domain: ENARSI_DOMAINS[2].id, title: 'Control Plane Policing', coverage: 'covered', slugs: ['copp', 'copp-aaa'] },
  { id: '3.4', domain: ENARSI_DOMAINS[2].id, title: 'IPv6 First Hop Security', coverage: 'covered', slugs: ['ipv6-first-hop-security'] },
  { id: '4.1', domain: ENARSI_DOMAINS[3].id, title: 'Device management: console/VTY, Telnet, HTTP(S), SSH, SCP and (T)FTP', coverage: 'partial', slugs: ['secure-management'] },
  { id: '4.2', domain: ENARSI_DOMAINS[3].id, title: 'SNMP v2c and v3', coverage: 'covered', slugs: ['snmp'] },
  { id: '4.3', domain: ENARSI_DOMAINS[3].id, title: 'Logging: local/syslog, debugs, timestamps and telemetry', coverage: 'partial', slugs: ['syslog', 'ntp', 'logging-timestamps'] },
  { id: '4.4', domain: ENARSI_DOMAINS[3].id, title: 'IPv4/IPv6 DHCP client, IOS server, relay and options', coverage: 'partial', slugs: ['dhcp', 'dhcp-relay-triage'] },
  { id: '4.5', domain: ENARSI_DOMAINS[3].id, title: 'IP SLA: jitter, tracking, delay and connectivity', coverage: 'covered', slugs: ['ip-sla'] },
  { id: '4.6', domain: ENARSI_DOMAINS[3].id, title: 'NetFlow v9, Flexible NetFlow and IPFIX', coverage: 'covered', slugs: ['netflow', 'fnf-record', 'netflow-syslog'] },
  { id: '4.7', domain: ENARSI_DOMAINS[3].id, title: 'Cisco Catalyst Center Assurance', coverage: 'gap', slugs: [] }
];

const ENARSI_SLUG_TO_OBJECTIVE_CODES = {
  'admin-distance': ['1.1'],
  'route-policy': ['1.2', '1.3'],
  'route-redistribution': ['1.2', '1.3', '1.4'],
  'eigrp-to-ospf-redistribution': ['1.4'],
  'ospf-to-eigrp-redistribution': ['1.4'],
  'static-to-eigrp-redistribution': ['1.4'],
  'static-to-ospf-redistribution': ['1.4'],
  'connected-to-ospf-redistribution': ['1.4'],
  'bgp-to-ospf-redistribution': ['1.4'],
  'ospf-to-bgp-redistribution': ['1.4'],
  'route-map-redistribution': ['1.2'],
  'route-tag-loop-prevention': ['1.3'],
  'eigrp-split-horizon': ['1.3'],
  'rip-route-poisoning': ['1.3'],
  'route-summarization': ['1.5'],
  'eigrp-auto-summarization': ['1.5'],
  'policy-based-routing': ['1.6'],
  'vrf-lite': ['1.7'],
  'vrf-forwarding': ['1.7'],
  'bfd-timers': ['1.8'],
  'eigrp-routing': ['1.9'],
  'named-eigrp': ['1.9'],
  'eigrp-dual-variance': ['1.9'],
  'ospf-routing': ['1.10'],
  'ospf-dr': ['1.10'],
  'bgp-routing': ['1.11'],
  'vrf-lite-bgp': ['1.11'],
  'bgp-attributes': ['1.11'],
  'bgp-communities': ['1.11'],
  'mpls-l3vpn-ldp': ['2.1', '2.2'],
  'mpls-ldp-l3vpn': ['2.1', '2.2'],
  'pece-as-override': ['2.2'],
  'gre-tunnels': ['2.3'],
  'dmvpn-nhrp': ['2.3'],
  'dmvpn-phase3': ['2.3'],
  'ipsec-vpn': ['2.3'],
  'ipsec-ikev2-gre': ['2.3'],
  'aaa': ['3.1'],
  'copp-aaa': ['3.1', '3.3'],
  'ipv4-acls': ['3.2'],
  'ipv6-traffic-filter': ['3.2'],
  'urpf': ['3.2'],
  'copp': ['3.3'],
  'ipv6-first-hop-security': ['3.4'],
  'secure-management': ['4.1'],
  'snmp': ['4.2'],
  'syslog': ['4.3'],
  'ntp': ['4.3'],
  'logging-timestamps': ['4.3'],
  'dhcp': ['4.4'],
  'dhcp-relay-triage': ['4.4'],
  'ip-sla': ['4.5'],
  'netflow': ['4.6'],
  'fnf-record': ['4.6'],
  'netflow-syslog': ['4.6']
};

module.exports = {
  ENARSI_DOMAINS,
  ENARSI_OBJECTIVES,
  ENARSI_SLUG_TO_OBJECTIVE_CODES
};
