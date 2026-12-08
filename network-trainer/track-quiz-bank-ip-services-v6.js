(function (global) {
  'use strict';

  // Dual-stack counterparts for CCNA v1.1 4.0 IP Services.
  // The v1.1 bank answered every service question on IPv4 only (34 questions, 0 IPv6),
  // so each service that exists in that domain gets an IPv6 sibling here.
  // No v2Only flag: these are valid for both the v1.1 and v2.0 blueprints.
  const BANK_IP_SERVICES_V6 = {
    ccna: [
      {
        id: 'q-ccna3-01',
        domain: '4.0 IP Services',
        topic: 'DHCPv6 Stateful vs SLAAC',
        command: 'show ipv6 routers',
        difficulty: 'exam',
        stack: 'v6',
        service: 'dhcp',
        q: 'A router advertises an IPv6 prefix with the Managed (M) flag set to 1 and the Other (O) flag set to 0. How do hosts on that link obtain addresses?',
        code: '$ show ipv6 routers\nPrefix 2001:DB8:10:20::/64  Valid, Preferred\n  Flags: Managed address configuration = 1, Other configuration = 0',
        options: [
          'They build addresses from the advertised prefix with SLAAC and ignore DHCPv6 entirely.',
          'They request addresses from a DHCPv6 server, because the M flag directs stateful DHCPv6 addressing.',
          'They fall back to DHCPv4, since DHCPv6 cannot assign addresses.',
          'They require static addresses because M=1 disables IPv6 autoconfiguration.'
        ],
        answer: 1,
        because: 'In IPv6 router advertisements the M (Managed Address Configuration) flag tells hosts to obtain addresses from DHCPv6, which is stateful DHCPv6. O=0 means no additional stateless parameters are requested. The common alternative is M=0/O=1: SLAAC addressing plus stateless DHCPv6 for options such as DNS servers.'
      },
      {
        id: 'q-ccna3-02',
        domain: '4.0 IP Services',
        topic: 'DHCPv6 Message Flow',
        command: 'show ipv6 dhcp binding',
        difficulty: 'exam',
        stack: 'v6',
        service: 'dhcp',
        q: 'A DHCPv6 client sends a Solicit on a segment. Which UDP port pair carries DHCPv6 client and server messages?',
        options: [
          'Client 546, server 547',
          'Client 67, server 68',
          'Client 68, server 67',
          'Client 547, server 546'
        ],
        answer: 0,
        because: 'DHCPv6 servers listen on UDP 547 and clients use UDP 546 — the reverse of DHCPv4, where servers use 67 and clients 68. The four-message exchange Solicit, Advertise, Request, Reply mirrors DHCPv4 DORA over IPv6, and replies are unicast to the client link-local address.'
      },
      {
        id: 'q-ccna3-03',
        domain: '4.0 IP Services',
        topic: 'NTP over IPv6',
        command: 'ntp server 2001:db8:100::5',
        difficulty: 'exam',
        stack: 'v6',
        service: 'ntp',
        q: 'R1 must synchronize to the Stratum-2 time source 2001:db8:100::5. Which configuration enables that over IPv6?',
        options: [
          'ntp server 2001:db8:100::5',
          'ntp ipv6 enable 2001:db8:100::5',
          'clock source ipv6 2001:db8:100::5',
          'ntp v6 host 2001:db8:100::5'
        ],
        answer: 0,
        because: 'IOS accepts an IPv6 literal directly in `ntp server`. NTP is transport-agnostic and still uses UDP 123, so what matters is a route to the peer and, if the peer authenticates, matching keys. `show ntp associations` then lists the peer by its IPv6 address.'
      },
      {
        id: 'q-ccna3-04',
        domain: '4.0 IP Services',
        topic: 'Syslog over IPv6',
        command: 'logging host ipv6 2001:db8:100::10',
        difficulty: 'exam',
        stack: 'v6',
        service: 'syslog',
        q: 'A collector listens on 2001:db8:100::10 and routers must forward syslog there over IPv6. Which command pair is correct?',
        options: [
          'logging host ipv6 2001:db8:100::10 with logging trap 6',
          'logging host 2001:db8:100::10 with logging trap informational',
          'logging server 6 2001:db8:100::10 with logging ipv6',
          'logging console 2001:db8:100::10 with logging monitor'
        ],
        answer: 0,
        because: 'On IOS an IPv6 syslog collector is configured with the `ipv6` keyword: `logging host ipv6 2001:db8:100::10`. Without it, `logging host` expects an IPv4 address or a hostname. `logging trap 6` (the same as `logging trap informational`) sends severities 0 to 6 to the collector. Syslog uses UDP 514 by default whichever IP version carries it.'
      },
      {
        id: 'q-ccna3-05',
        domain: '4.0 IP Services',
        topic: 'SNMP over IPv6',
        command: 'snmp-server user NetMon NETMON v3 auth sha <auth-key> priv aes 128 <priv-key>',
        difficulty: 'exam',
        stack: 'v6',
        service: 'snmp',
        q: 'The NMS at 2001:db8:100::20 polls the router with an SNMPv3 authPriv user named NetMon. Which configuration lets the router accept that poll?',
        options: [
          'snmp-server group NETMON v3 priv, then snmp-server user NetMon NETMON v3 auth sha <auth-key> priv aes 128 <priv-key>',
          'snmp-server host 2001:db8:100::20 version 3 priv NetMon',
          'snmp-server community public RO',
          'snmp ipv6 enable 2001:db8:100::20 authPriv'
        ],
        answer: 0,
        because: 'Polling needs the SNMPv3 user to exist on the agent: `snmp-server group ... v3 priv` sets the authPriv security level, and `snmp-server user ... auth ... priv ...` creates NetMon with its authentication and encryption keys. `snmp-server host` only names where the router sends traps or informs; it grants no polling access. A v2c community provides neither authentication nor encryption. IOS SNMP runs over IPv6 transport, and an IPv6 access list (`access ipv6 <acl>` on the user) can optionally limit which managers may poll.'
      },
      {
        id: 'q-ccna3-06',
        domain: '4.0 IP Services',
        topic: 'DNS AAAA and ip6.arpa',
        command: 'dig AAAA',
        difficulty: 'exam',
        stack: 'v6',
        service: 'dns',
        q: 'Users must reach portal.example.com over IPv6 and must reverse-resolve 2001:db8:200::80. Which records provide this?',
        options: [
          'An A record for forward lookup and a PTR in in-addr.arpa for reverse',
          'An AAAA record for forward lookup and a PTR in ip6.arpa for reverse',
          'A CNAME for forward lookup and an MX in ip6.arpa for reverse',
          'A TXT record for forward lookup and an SRV in ip6.arpa for reverse'
        ],
        answer: 1,
        because: 'AAAA maps a name to an IPv6 address, and IPv6 reverse zones live under ip6.arpa using the nibble-reversed address. A records and in-addr.arpa are the IPv4 equivalents, which is why a working A/PTR pair does not make the IPv6 path resolve.'
      },
      {
        id: 'q-ccna3-07',
        domain: '4.0 IP Services',
        topic: 'SCP Transfer over IPv6',
        command: 'copy running-config scp:',
        difficulty: 'exam',
        stack: 'v6',
        service: 'transfer',
        q: 'R1 must back up its running configuration to the server at 2001:db8:100::10 over IPv6, and the transfer must be authenticated and encrypted. Which command starts it?',
        options: [
          'copy running-config scp:',
          'copy running-config tftp:',
          'copy scp: running-config',
          'copy running-config ftp:'
        ],
        answer: 0,
        because: '`copy running-config scp:` uses Secure Copy, which runs over SSH, so the transfer is authenticated and encrypted. IOS then prompts for the remote host (the IPv6 address can be entered there), the username and the destination filename. TFTP has no authentication or encryption, and FTP sends credentials and data in clear text. `copy scp: running-config` copies in the opposite direction, merging a file from the server into the running configuration.'
      },
      {
        id: 'q-ccna3-08',
        domain: '4.0 IP Services',
        topic: 'NAT64 vs NPTv6',
        command: 'nat64 prefix',
        difficulty: 'exam',
        stack: 'v6',
        service: 'nat',
        q: 'An IPv6-only client segment must reach an IPv4-only application server. Which mechanism performs the translation?',
        options: [
          'NPTv6, which rewrites the IPv6 prefix statelessly',
          'Stateful NAT64 paired with DNS64, mapping IPv6 flows onto IPv4 addresses and ports',
          'Static NAT of each client to a public IPv4 address',
          'DHCPv6 prefix delegation'
        ],
        answer: 1,
        because: 'Stateful NAT64, usually with DNS64 synthesizing AAAA records, maps IPv6 client flows to IPv4 destinations while keeping state and translating ports. NPTv6 only rewrites prefixes between two IPv6 domains and cannot cross address families; NAT44/PAT is IPv4-only, and prefix delegation only hands out prefixes.'
      },
      {
        id: 'q-ccna3-09',
        domain: '4.0 IP Services',
        topic: 'IPv6 ACL and ICMPv6',
        command: 'ipv6 traffic-filter',
        difficulty: 'exam',
        stack: 'v6',
        service: 'acl',
        q: 'An IPv6 ACL applied inbound on a client VLAN now leaves hosts with no addresses and no DHCPv6 leases. Which permits are missing?',
        options: [
          'permit ipv6 any any, because IPv6 ACLs track connection state',
          'permit udp any any eq 547 for DHCPv6 client messages, plus permit icmp any any router-solicitation',
          'permit udp any eq 547 any eq 546 for DHCPv6 replies, plus permit icmp any any router-advertisement',
          'No change is needed, because IPv6 ACLs do not filter ICMPv6'
        ],
        answer: 1,
        because: 'An inbound filter on the client VLAN sees traffic arriving from the hosts. Clients send DHCPv6 Solicit and Request messages to servers and relay agents on UDP 547, and send ICMPv6 router solicitations to find the router, so both must be permitted. Router advertisements and DHCPv6 replies travel from the router to the hosts, the opposite direction. Neighbour solicitation and advertisement are already allowed by the implicit `permit icmp any any nd-na` and `nd-ns` entries that IOS places before the implicit `deny ipv6 any any`.'
      },
      {
        id: 'q-ccna3-10',
        domain: '4.0 IP Services',
        topic: 'DSCP Marking Across Stacks',
        command: 'show policy-map interface',
        difficulty: 'exam',
        stack: 'v6',
        service: 'qos',
        q: 'A voice endpoint is marked DSCP EF on an IPv4 segment and must receive the same per-hop treatment on an IPv6 segment. What is required?',
        options: [
          'A separate IPv6-only policy-map with a different DSCP value',
          'The same DSCP EF marking, carried in the IPv6 traffic class field, so one policy-map can match both families',
          'DSCP cannot be carried in IPv6 headers, so queueing must be redone per prefix',
          'Translating DSCP into the IPv6 flow label'
        ],
        answer: 1,
        because: 'IPv6 carries DSCP in the 8-bit Traffic Class field, so a class-map matching dscp ef and its attached policy-map apply unchanged to IPv4 and IPv6 traffic. Per-hop behaviour is defined by the DSCP value, not by the IP version, which is why dual-stack voice designs reuse the same marking policy.'
      }
    ]
  };

  global.TRACK_QUIZ_BANKS = global.TRACK_QUIZ_BANKS || {};
  for (const [track, questions] of Object.entries(BANK_IP_SERVICES_V6)) {
    if (Array.isArray(global.TRACK_QUIZ_BANKS[track])) global.TRACK_QUIZ_BANKS[track].push(...questions);
    else global.TRACK_QUIZ_BANKS[track] = questions.slice();
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = BANK_IP_SERVICES_V6;
})(typeof window !== 'undefined' ? window : globalThis);
