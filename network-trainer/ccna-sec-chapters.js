(function (global) {
  'use strict';

  function createCCNASecurityCurriculum(M) {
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
        up: x.up !== false,
        ...(x.v != null ? { vlan: x.v, accessVlan: x.v } : {}),
        ...(x.mode ? { mode: x.mode } : {}),
        ...(x.nativeVlan != null ? { nativeVlan: x.nativeVlan } : {}),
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

    const TRACK = 'ccna-sec';

    // -----------------------------------------------------------------------
    // CCNA Cybersecurity track: 24 hands-on defence labs. They originate from the retired 210-260 IINS
    // blueprint (see `domain`) and are scored only in the Hands-on Defence Labs view (`opsDomain`).
    // -----------------------------------------------------------------------
    const ccnaSecurityChapters = [
      // === 1.0 Security Concepts (12%) ===
      {
        id: 'ccna-sec-mgmt-surface-containment',
        track: TRACK,
        chapter: 'Hands-on defence lab · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        opsDomain: '1.0 Perimeter & Firewall Defense',
        title: 'Minimize attack surface: block cleartext Telnet/HTTP & enforce HTTPS',
        story: 'Real-World Breach Finding: an external penetration test discovered an edge router permitting cleartext Telnet (TCP/23) and HTTP (TCP/80) directly toward management host srv01, violating Confidentiality and least-privilege principles.',
        objective: 'Replace `EDGE-MGMT` on r1 eth0 inbound to permit admin01 (`10.10.1.10`) HTTPS (`443`) and SSH (`22`) to `srv01` (`10.10.2.10`), deny Telnet (`23`) and HTTP (`80`), and prove enforcement in `show flows`.',
        ticket: {
          id: 'CCNA-SEC-001',
          from: 'SecOps Audit · Attack Surface',
          priority: 'P1',
          symptom: 'Cleartext management protocols (Telnet/23, HTTP/80) reach srv01 without perimeter filtering.'
        },
        diagnose: {
          q: 'Which core CIA security principle is violated when administrative logins traverse unencrypted Telnet and HTTP?',
          options: [
            'Confidentiality — credentials and session data can be passively sniffed on the wire in cleartext',
            'Availability — HTTPS cannot run over routed subnets',
            'Non-repudiation — switch MAC tables erase encrypted frames'
          ],
          answer: 0,
          because: 'Cleartext protocols expose credentials and data in transit; attack-surface minimization removes Telnet/HTTP and restricts management to SSH/HTTPS.'
        },
        console: 'r1',
        hints: [
          'Inspect `show access-lists` and `show running-config` on r1.',
          'Configure extended ACL `EDGE-MGMT` allowing TCP/443 and TCP/22 from `10.10.1.10` to `10.10.2.10`, then `deny ip any any`.',
          'Bind `ip access-group EDGE-MGMT in` on r1 `eth0` and test from `admin01` with `ping srv01 -p tcp --dport 443` and `--dport 23`.'
        ],
        build: () => {
          const r1 = R('r1', 'router', { eth0: iface('10.10.1.1', 24, { accessGroups: { in: 'EDGE-MGMT' } }), eth1: iface('10.10.2.1', 24) });
          r1.acls = [{ aclName: 'EDGE-MGMT', seq: 10, action: 'allow', proto: 'ip', src: null, srcWildcard: null, dst: null, dstWildcard: null }];
          return {
            devices: {
              admin01: H('admin01', '10.10.1.10', 24, '10.10.1.1'),
              guest01: H('guest01', '10.10.1.50', 24, '10.10.1.1'),
              srv01: SRV('srv01', '10.10.2.10', 24, '10.10.2.1', { 443: 'https', 22: 'ssh', 23: 'telnet', 80: 'http' }),
              r1,
              sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
              sw2: SW2('sw2')
            },
            links: [
              L('admin01', 'eth0', 'sw1', 'p1'), L('guest01', 'eth0', 'sw1', 'p2'), L('r1', 'eth0', 'sw1', 'p3'),
              L('srv01', 'eth0', 'sw2', 'p1'), L('r1', 'eth1', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'reachable', a: 'admin01', b: 'srv01', proto: 'tcp', dport: 443 },
          { type: 'reachable', a: 'admin01', b: 'srv01', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'admin01', dst: '10.10.2.10', proto: 'tcp', dport: 23 },
          { type: 'acl_blocks', src: 'guest01', dst: '10.10.2.10', proto: 'tcp', dport: 80 },
          { type: 'flow_log', dev: 'r1', action: 'FORWARD', proto: 'tcp', dport: 443 },
          { type: 'flow_log', dev: 'r1', action: 'DENY', proto: 'tcp', dport: 23 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended EDGE-MGMT'],
          ['r1', 'no 10'],
          ['r1', '10 permit tcp host 10.10.1.10 host 10.10.2.10 eq 443'],
          ['r1', '20 permit tcp host 10.10.1.10 host 10.10.2.10 eq 22'],
          ['r1', '30 deny ip any any'], ['r1', 'end'],
          ['admin01', 'ping srv01 -p tcp --dport 443'],
          ['admin01', 'ping srv01 -p tcp --dport 23'],
          ['r1', 'show flows']
        ]
      },

      {
        id: 'ccna-sec-brute-force-shadowed-acl',
        track: TRACK,
        chapter: 'Hands-on defence lab · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        opsDomain: '1.0 Perimeter & Firewall Defense',
        title: 'Contain active SSH brute-force & fix shadowed emergency deny',
        story: 'Real-World Incident Postmortem: during a P1 brute-force wave from `198.51.100.222`, an on-call engineer inserted `10 deny ip any any` at the top of `PERIMETER-IN`, taking legitimate HTTPS and operations SSH offline while intending to block only the scanner.',
        objective: 'Reorder `PERIMETER-IN` on r1 eth0 inbound so attacker `198.51.100.222` is denied TCP/22 to bastion (`10.11.2.10`), operations (`10.11.1.0/24`) reaches bastion SSH (`22`), public HTTPS (`443`) to `web01` works, and default deny holds.',
        ticket: {
          id: 'CCNA-SEC-002',
          from: 'SOC Tier 2 · Brute-Force Containment',
          priority: 'P1',
          symptom: 'Catch-all seq 10 deny on r1 blocks production HTTPS and ops SSH alongside the attacker.'
        },
        diagnose: {
          q: 'Why must specific deny statements for a threat IP sit above general permit rules in Cisco IOS ACLs?',
          options: [
            'ACLs match top-down from lowest sequence number; placing a catch-all deny at seq 10 shadows every rule below it',
            'Sequence numbers process bottom-up starting at 65535',
            'Extended ACLs evaluate UDP before TCP regardless of sequence number'
          ],
          answer: 0,
          because: 'IOS evaluates ACLs sequentially by ascending sequence number and halts at first match; deny the threat actor narrowly at the top, permit legitimate traffic next, and end with deny ip any any.'
        },
        console: 'r1',
        hints: [
          'Inspect `show access-lists PERIMETER-IN` on r1.',
          'Remove seq 10 and 20; add `10 deny tcp host 198.51.100.222 host 10.11.2.10 eq 22`, `20 permit tcp 10.11.1.0 0.0.0.255 host 10.11.2.10 eq 22`, `30 permit tcp any host 10.11.2.20 eq 443`, `40 deny ip any any`.',
          'Also bind `PERIMETER-IN in` on `eth2` (internet interface) so external attacker probes hit the same hardened policy.'
        ],
        build: () => {
          const r1 = R('r1', 'router', {
            eth0: iface('10.11.1.1', 24, { accessGroups: { in: 'PERIMETER-IN' } }),
            eth1: iface('10.11.2.1', 24),
            eth2: iface('198.51.100.1', 24, { accessGroups: { in: 'PERIMETER-IN' } })
          });
          r1.acls = [
            { aclName: 'PERIMETER-IN', seq: 10, action: 'deny', proto: 'ip', src: null, srcWildcard: null, dst: null, dstWildcard: null },
            { aclName: 'PERIMETER-IN', seq: 20, action: 'allow', proto: 'tcp', src: null, srcWildcard: null, dst: ip('10.11.2.20'), dstWildcard: 0, dport: 443 }
          ];
          return {
            devices: {
              ops01: H('ops01', '10.11.1.10', 24, '10.11.1.1'),
              attacker: H('attacker', '198.51.100.222', 24, '198.51.100.1'),
              bastion: SRV('bastion', '10.11.2.10', 24, '10.11.2.1', { 22: 'ssh' }),
              web01: SRV('web01', '10.11.2.20', 24, '10.11.2.1', { 443: 'https' }),
              r1,
              sw1: SW2('sw1'),
              sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
              sw3: SW2('sw3')
            },
            links: [
              L('ops01', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
              L('bastion', 'eth0', 'sw2', 'p1'), L('web01', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3'),
              L('attacker', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
            ]
          };
        },
        success: [
          { type: 'acl_blocks', src: 'attacker', dst: '10.11.2.10', proto: 'tcp', dport: 22 },
          { type: 'reachable', a: 'ops01', b: 'bastion', proto: 'tcp', dport: 22 },
          { type: 'reachable', a: 'attacker', b: 'web01', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended PERIMETER-IN'],
          ['r1', 'no 10'], ['r1', 'no 20'],
          ['r1', '10 deny tcp host 198.51.100.222 host 10.11.2.10 eq 22'],
          ['r1', '20 permit tcp 10.11.1.0 0.0.0.255 host 10.11.2.10 eq 22'],
          ['r1', '30 permit tcp any host 10.11.2.20 eq 443'],
          ['r1', '40 deny ip any any'], ['r1', 'end']
        ]
      },

      {
        id: 'ccna-sec-forensic-ntp-syslog',
        track: TRACK,
        chapter: 'Hands-on defence lab · 1.0 Security Concepts',
        domain: '1.0 Security Concepts',
        opsDomain: '4.0 IPS, Content & Incident Visibility',
        title: 'Restore forensic NTP time sync & SIEM Syslog chain-of-custody',
        story: 'Real-World Forensic Audit Finding: during breach reconstruction, investigators could not correlate edge router logs with SOC firewall timelines because r1 pointed to a decommissioned NTP server (`10.12.2.99`), logged only severity 3 (`errors`), and lacked a SIEM collector.',
        objective: 'Remove stale NTP server `10.12.2.99`, point r1 NTP and Syslog (`logging trap informational`) to SIEM/Time server `10.12.2.50`, generate live flow traffic, and confirm NTP synchronization plus Syslog ingestion.',
        ticket: {
          id: 'CCNA-SEC-003',
          from: 'DFIR / Forensics · Telemetry Integrity',
          priority: 'P2',
          symptom: 'Router clocks drift and security event logs fail to arrive at central SIEM.'
        },
        diagnose: {
          q: 'Why are synchronized NTP clocks and informational-level Syslog shipping mandatory for incident forensics?',
          options: [
            'Accurate timestamps correlate multi-device attack timelines and syslog preserves audit records off-box against local tampering',
            'NTP automatically blocks brute-force SSH attempts',
            'Severity 3 (errors) captures all successful ACL flow completions'
          ],
          answer: 0,
          because: 'Without NTP synchronization, log correlation across routers, firewalls, and endpoints breaks; off-box Syslog at informational severity preserves evidence.'
        },
        console: 'r1',
        hints: [
          'Check `show ntp status` and `show logging` on r1.',
          'Run `no ntp server 10.12.2.99`, `ntp server 10.12.2.50`, `logging host 10.12.2.50`, and `logging trap informational`.',
          'Save with `write memory` and ping `app` from `h1`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.12.1.10', 24, '10.12.1.1'),
            app: SRV('app', '10.12.2.10', 24, '10.12.2.1', { 443: 'https' }),
            siem: Object.assign(SRV('siem', '10.12.2.50', 24, '10.12.2.1', { 123: 'ntp', 514: 'syslog' }), {
              ntp: { master: true, stratum: 2 },
              syslogCollector: true
            }),
            r1: Object.assign(R('r1', 'router', { eth0: iface('10.12.1.1', 24), eth1: iface('10.12.2.1', 24) }), {
              ntp: { servers: [ip('10.12.2.99')] },
              syslog: { enabled: true, hosts: [], severity: 3, local: [], forwarded: 0 }
            }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('app', 'eth0', 'sw2', 'p1'), L('siem', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3')
          ]
        }),
        success: [
          { type: 'ntp_sync', dev: 'r1' },
          { type: 'syslog_received', collector: 'siem', source: 'r1' },
          { type: 'reachable', a: 'h1', b: 'app', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'no ntp server 10.12.2.99'], ['r1', 'ntp server 10.12.2.50'],
          ['r1', 'logging host 10.12.2.50'], ['r1', 'logging trap informational'],
          ['r1', 'end'], ['r1', 'write memory'],
          ['h1', 'ping app -p tcp --dport 443']
        ]
      },

      // === 2.0 Secure Access (14%) ===
      {
        id: 'ccna-sec-ise-quarantine-vlan-dacl',
        track: TRACK,
        chapter: 'Hands-on defence lab · 2.0 Secure Access',
        domain: '2.0 Secure Access',
        opsDomain: '2.0 Switching & Access Hardening',
        title: 'Isolate non-compliant 802.1X host into Quarantine VLAN + dACL',
        story: 'Campus NAC Incident: non-compliant workstation `qhost` failed endpoint AV posture yet remained in Corporate VLAN 10 on `sw1/p2` with unrestricted routing to database `db01:5432`.',
        objective: 'Create VLAN `99` (`name QUARANTINE`) on sw1, move `sw1/p2` into VLAN 99, enforce `QUARANTINE-DACL` inbound on r1 eth1 permitting only TCP/443 to `remedy` (`10.200.0.20`) while blocking `db01:5432`, and verify isolation.',
        ticket: {
          id: 'CCNA-SEC-004',
          from: 'Secure Access · 802.1X / ISE Posture',
          priority: 'P1',
          symptom: 'Failed-posture endpoint retains full corporate VLAN 10 database access.'
        },
        diagnose: {
          q: 'Why pair a Quarantine VLAN assignment on the access switch with a downloadable/gateway ACL on VLAN 99?',
          options: [
            'Quarantine VLAN 99 separates non-compliant L2 traffic while the gateway dACL restricts L3 reachability exclusively to remediation servers',
            'VLAN 99 encrypts Postgres frames automatically',
            'Placing qhost in VLAN 10 disables 802.1X globally'
          ],
          answer: 0,
          because: 'Defense-in-depth NAC isolates unpatched endpoints into a restricted VLAN at Layer 2 and permits only patch/remediation ports at Layer 3.'
        },
        console: 'sw1',
        hints: [
          'Check `show vlan brief` on sw1 and `show access-lists` on r1.',
          'Create `vlan 99`, `name QUARANTINE`, then set `interface p2` -> `switchport access vlan 99`.',
          'On r1 attach `QUARANTINE-DACL` in on eth1 permitting `10.99.0.0/24` to `10.200.0.20 eq 443` and denying `ip any any`.'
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
        id: 'ccna-sec-aaa-tacacs-plane-lockdown',
        track: TRACK,
        chapter: 'Hands-on defence lab · 2.0 Secure Access',
        domain: '2.0 Secure Access',
        opsDomain: '1.0 Perimeter & Firewall Defense',
        title: 'Lock down AAA TACACS+/RADIUS & bastion SSH to admin VLAN',
        story: 'Production AAA Security Incident: regular employee hosts on `10.22.1.0/24` were able to probe TACACS+ (TCP/49), RADIUS (UDP/1812), and bastion SSH (TCP/22) on the security infrastructure subnet because `AAA-PLANE` ACL was missing from the user-facing gateway.',
        objective: 'Create extended ACL `AAA-PLANE` on r1 `eth0` inbound blocking user subnet `10.22.1.0/24` from TACACS+ (`49`), RADIUS (`1812`), and bastion SSH (`22`) while permitting corporate HTTPS (`443`) to `app` (`10.22.2.20`) and permitting admin `10.22.3.10` full AAA/SSH access.',
        ticket: {
          id: 'CCNA-SEC-005',
          from: 'Identity & AAA Team · Management Plane',
          priority: 'P1',
          symptom: 'Non-privileged user hosts scan AAA/TACACS+ server ports and management SSH directly.'
        },
        diagnose: {
          q: 'How do TACACS+ and RADIUS complement perimeter management ACLs in Cisco AAA?',
          options: [
            'AAA enforces centralized authentication, command authorization, and accounting while ACLs restrict control-plane reachability strictly to authorized admin networks',
            'TACACS+ uses UDP/161 to replace extended ACLs automatically',
            'RADIUS forbids SSH encryption on management interfaces'
          ],
          answer: 0,
          because: 'Secure access pairs centralized AAA servers (TACACS+ port 49 / RADIUS port 1812) with strict management-plane ACLs so user VLANs cannot probe identity servers.'
        },
        console: 'r1',
        hints: [
          'On r1 configure `AAA-PLANE` permitting `10.22.1.0/24` only to `10.22.2.20 eq 443`, denying `49`, `1812`, `22`, and `ip any any`.',
          'Apply `ip access-group AAA-PLANE in` on r1 `eth0` (user VLAN) so `admin01` on `eth2` retains full access to `ise01` and `app`.'
        ],
        build: () => ({
          devices: {
            emp01: H('emp01', '10.22.1.10', 24, '10.22.1.1'),
            admin01: H('admin01', '10.22.3.10', 24, '10.22.3.1'),
            ise01: SRV('ise01', '10.22.2.10', 24, '10.22.2.1', { 49: 'tacacs', 1812: 'radius', 22: 'ssh' }),
            app: SRV('app', '10.22.2.20', 24, '10.22.2.1', { 443: 'https' }),
            r1: R('r1', 'router', {
              eth0: iface('10.22.1.1', 24),
              eth1: iface('10.22.2.1', 24),
              eth2: iface('10.22.3.1', 24)
            }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw3: SW2('sw3')
          },
          links: [
            L('emp01', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('ise01', 'eth0', 'sw2', 'p1'), L('app', 'eth0', 'sw2', 'p2'), L('r1', 'eth1', 'sw2', 'p3'),
            L('admin01', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'reachable', a: 'admin01', b: 'ise01', proto: 'tcp', dport: 49 },
          { type: 'reachable', a: 'emp01', b: 'app', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'emp01', dst: '10.22.2.10', proto: 'tcp', dport: 49 },
          { type: 'acl_blocks', src: 'emp01', dst: '10.22.2.10', proto: 'udp', dport: 1812 },
          { type: 'acl_blocks', src: 'emp01', dst: '10.22.2.10', proto: 'tcp', dport: 22 }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended AAA-PLANE'],
          ['r1', '10 permit tcp 10.22.1.0 0.0.0.255 host 10.22.2.20 eq 443'],
          ['r1', '20 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group AAA-PLANE in'], ['r1', 'end']
        ]
      },

      {
        id: 'ccna-sec-byod-guest-segmentation',
        track: TRACK,
        chapter: 'Hands-on defence lab · 2.0 Secure Access',
        domain: '2.0 Secure Access',
        opsDomain: '2.0 Switching & Access Hardening',
        title: 'Contain BYOD guest access while restoring guest portal & DNS',
        story: 'BYOD Policy Breach: contractor/BYOD host `byod01` receives no DHCP lease because `sw1/p1` is shutdown and its helper IP points to `.99`, while guest router `r1` allows BYOD traffic straight into internal finance DB `fin_db` (`10.33.3.10:5432`).',
        objective: 'Recover `sw1/p1`, fix r1 `ip helper-address` to `10.33.2.10`, attach `BYOD-EDGE` on r1 `eth0` in allowing DNS (`53`) to `10.33.2.53` and HTTPS (`443`) to `portal` (`10.33.2.20`) while denying `10.33.3.0/24`, and renew `byod01` lease.',
        ticket: {
          id: 'CCNA-SEC-006',
          from: 'BYOD & Guest Security · Onboarding',
          priority: 'P1',
          symptom: 'BYOD guests fail DHCP onboarding and guest VLAN lacks isolation from internal finance servers.'
        },
        diagnose: {
          q: 'What is the fundamental security goal when onboarding unmanaged BYOD / guest devices?',
          options: [
            'Provide controlled DHCP/DNS and internet/portal HTTPS onboarding while blocking lateral access to internal corporate subnets',
            'Place BYOD phones inside the core database VLAN for faster queries',
            'Disable DHCP relaying and hand out static core router IPs'
          ],
          answer: 0,
          because: 'BYOD architectures confine untrusted endpoints to isolated guest segments with strict egress filters toward internal finance/corporate resources.'
        },
        console: 'sw1',
        hints: [
          'Bring up `sw1/p1` (`no shutdown`) and update r1 `eth0` `ip helper-address 10.33.2.10`.',
          'Add `BYOD-EDGE` inbound on r1 `eth0`: permit UDP/53 to `10.33.2.53` and TCP/443 to `10.33.2.20`, deny `ip any any`.',
          'Run `dhclient eth0` on `byod01` and verify `portal.guest.local` resolution + DB isolation.'
        ],
        build: () => ({
          devices: {
            byod01: H('byod01', null, 24),
            sw1: SW('sw1', [{ n: 'p1', up: false }, { n: 'p2' }]),
            r1: R('r1', 'router', {
              eth0: iface('10.33.1.1', 24, { helperAddress: ip('10.33.2.99') }),
              eth1: iface('10.33.2.1', 24),
              eth2: iface('10.33.3.1', 24)
            }),
            dhcp: Object.assign(SRV('dhcp', '10.33.2.10', 24, '10.33.2.1', { 67: 'dhcp' }), {
              dhcp: {
                name: 'BYOD',
                network: { net: ip('10.33.1.0'), prefix: 24 },
                defaultRouter: ip('10.33.1.1'),
                dnsServer: ip('10.33.2.53'),
                excluded: [{ start: ip('10.33.1.1'), end: ip('10.33.1.9') }],
                bindings: {}
              }
            }),
            portal: SRV('portal', '10.33.2.20', 24, '10.33.2.1', { 443: 'https' }),
            dns01: Object.assign(SRV('dns01', '10.33.2.53', 24, '10.33.2.1', { 53: 'dns' }), {
              dns: { 'portal.guest.local': ip('10.33.2.20') }
            }),
            fin_db: SRV('fin_db', '10.33.3.10', 24, '10.33.3.1', { 5432: 'postgres' }),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }, { n: 'p4' }]),
            sw3: SW2('sw3')
          },
          links: [
            L('byod01', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('dhcp', 'eth0', 'sw2', 'p1'), L('portal', 'eth0', 'sw2', 'p2'), L('dns01', 'eth0', 'sw2', 'p3'), L('r1', 'eth1', 'sw2', 'p4'),
            L('fin_db', 'eth0', 'sw3', 'p1'), L('r1', 'eth2', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'dhcp_lease', dev: 'byod01', iface: 'eth0', cidr: '10.33.1.0/24' },
          { type: 'resolves', dev: 'byod01', name: 'portal.guest.local', ip: '10.33.2.20' },
          { type: 'reachable', a: 'byod01', b: 'portal', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'byod01', dst: '10.33.3.10', proto: 'tcp', dport: 5432 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'interface p1'], ['sw1', 'no shutdown'], ['sw1', 'end'],
          ['r1', 'enable'], ['r1', 'configure terminal'], ['r1', 'interface eth0'],
          ['r1', 'no ip helper-address 10.33.2.99'], ['r1', 'ip helper-address 10.33.2.10'], ['r1', 'exit'],
          ['r1', 'ip access-list extended BYOD-EDGE'],
          ['r1', '10 permit udp 10.33.1.0 0.0.0.255 host 10.33.2.53 eq 53'],
          ['r1', '20 permit tcp 10.33.1.0 0.0.0.255 host 10.33.2.20 eq 443'],
          ['r1', '30 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group BYOD-EDGE in'], ['r1', 'end'],
          ['byod01', 'dhclient eth0'], ['byod01', 'ping portal -p tcp --dport 443']
        ]
      },

      // === 3.0 VPN (17%) ===
      {
        id: 'ccna-sec-ipsec-psk-crypto-recovery',
        track: TRACK,
        chapter: 'Hands-on defence lab · 3.0 VPN',
        domain: '3.0 VPN',
        opsDomain: '3.0 VPN & Routing Protection',
        title: 'Repair site-to-site VPN PSK mismatch & protected traffic route',
        story: 'Real-World Branch Outage: during an overnight key-rotation ticket, HQ router `r1` received a typo in its tunnel pre-shared key (`WRONG-KEY` instead of `IINS-PSK-2026`) and omitted the private `Tunnel0` selector route to branch LAN `10.2.0.0/24`.',
        objective: 'Align `Tunnel0` pre-shared key on r1 to `IINS-PSK-2026`, steer `10.2.0.0/24` into `dev Tunnel0`, and verify tunnel establishment + `h1` -> `srv` reachability.',
        ticket: {
          id: 'CCNA-SEC-007',
          from: 'WAN VPN Ops · Crypto Outage',
          priority: 'P1',
          symptom: 'HQ-to-Branch encrypted tunnel down despite healthy ISP transit.'
        },
        diagnose: {
          q: 'Which two Phase 1 / Phase 2 mismatches commonly prevent a site-to-site IPsec/GRE tunnel from forwarding branch traffic?',
          options: [
            'Mismatched pre-shared keys blocking peer authentication and missing tunnel routing/crypto-map traffic selectors for the remote LAN',
            'Mismatching switch port descriptions on access switches',
            'Running HTTPS over TCP port 443 across ISP transit'
          ],
          answer: 0,
          because: 'Both gateways require identical authentication material and routes/selectors pointing protected subnets across `Tunnel0`.'
        },
        console: 'r1',
        hints: ["Check `show crypto isakmp sa` and `show ip route` on r1 and r2.", "On r1: `crypto isakmp key IINS-PSK-2026 address 198.51.100.1` and `ip route 10.2.0.0 255.255.255.0 Tunnel0`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.1.0.10', 24, '10.1.0.1'),
            srv: SRV('srv', '10.2.0.10', 24, '10.2.0.1', { 443: 'https' }),
            r1: R('r1', 'router', {
              eth0: iface('10.1.0.1', 24),
              eth1: iface('203.0.113.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), key: 'WRONG-KEY' }
            }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
            r2: R('r2', 'router', {
              eth0: iface('10.2.0.1', 24),
              eth1: iface('198.51.100.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), key: 'IINS-PSK-2026', remote: { net: ip('10.1.0.0'), prefix: 24 } }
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
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "crypto isakmp key IINS-PSK-2026 address 198.51.100.1"],
      ['r1', "ip route 10.2.0.0 255.255.255.0 Tunnel0"],
      ['r1', "end"],
      ['h1', "ping srv -p tcp --dport 443"]
    ]
      },

      {
        id: 'ccna-sec-vpn-underlay-next-hop',
        track: TRACK,
        chapter: 'Hands-on defence lab · 3.0 VPN',
        domain: '3.0 VPN',
        opsDomain: '3.0 VPN & Routing Protection',
        title: 'Fix broken VPN underlay route & stale peer key after ISP maintenance',
        story: 'Carrier Cutover Postmortem: after ISP renumbering, r1 kept a stale underlay static route pointing remote tunnel endpoint `203.0.113.0/30` to dead next-hop `198.51.100.6`, while r2 retained an old key.',
        objective: 'Replace r1 underlay route to `203.0.113.0/30 via 198.51.100.2`, steer `10.44.2.0/24` across `Tunnel0`, align r2 `Tunnel0` key to `VPN-IINS-99`, and verify tunnel UP + end-to-end ping.',
        ticket: {
          id: 'CCNA-SEC-008',
          from: 'WAN Carrier Escalation · Overlay Recovery',
          priority: 'P1',
          symptom: 'Tunnel keeps flapping/down after ISP circuit re-homing; remote peer endpoint unreachable across underlay.'
        },
        diagnose: {
          q: 'Why must underlay reachability between tunnel source and destination IPs exist before an encrypted overlay can come up?',
          options: [
            'Outer ESP/GRE encapsulated packets are routed using the physical underlay routing table toward the remote tunnel endpoint IP',
            'VPN overlays replace Layer 1 fiber cables dynamically',
            'Pre-shared keys bypass all IP routing requirements'
          ],
          answer: 0,
          because: 'Every overlay tunnel rides atop the underlay IP routing path between tunnel source and destination addresses.'
        },
        console: 'r1',
        hints: ["Inspect `show ip route` and `show crypto isakmp sa` on r1 and r2.", "On r1: `no ip route 203.0.113.0 255.255.255.252 198.51.100.6`, `ip route 203.0.113.0 255.255.255.252 198.51.100.2` and `ip route 10.44.2.0 255.255.255.0 Tunnel0`.", "On r2: `crypto isakmp key VPN-IINS-99 address 198.51.100.1`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.44.1.10', 24, '10.44.1.1'),
            srv: SRV('srv', '10.44.2.10', 24, '10.44.2.1', { 443: 'https' }),
            r1: R('r1', 'router', {
              eth0: iface('10.44.1.1', 24),
              eth1: iface('198.51.100.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), key: 'VPN-IINS-99' }
            }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.6') }]),
            r2: R('r2', 'router', {
              eth0: iface('10.44.2.1', 24),
              eth1: iface('203.0.113.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), key: 'STALE', remote: { net: ip('10.44.1.0'), prefix: 24 } }
            }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
            isp: R('isp', 'router', { eth0: iface('198.51.100.2', 30), eth1: iface('203.0.113.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('r1', 'eth1', 'isp', 'eth0'), L('r2', 'eth1', 'isp', 'eth1'),
            L('srv', 'eth0', 'sw2', 'p1'), L('r2', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'vpn_up', dev: 'r1', iface: 'Tunnel0' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['r1', "enable"],
      ['r1', "configure terminal"],
      ['r1', "no ip route 203.0.113.0 255.255.255.252 198.51.100.6"],
      ['r1', "ip route 203.0.113.0 255.255.255.252 198.51.100.2"],
      ['r1', "ip route 10.44.2.0 255.255.255.0 Tunnel0"],
      ['r1', "end"],
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "crypto isakmp key VPN-IINS-99 address 198.51.100.1"],
      ['r2', "end"],
      ['h1', "ping srv"]
    ]
      },

      {
        id: 'ccna-sec-pki-ca-trust-rollover',
        track: TRACK,
        chapter: 'Hands-on defence lab · 3.0 VPN',
        domain: '3.0 VPN',
        opsDomain: '3.0 VPN & Routing Protection',
        title: 'Restore IKEv2 mutual PKI authentication after Root CA rotation',
        story: 'Enterprise PKI Rollover Outage: both gateways installed valid identity certs signed by rotated issuing CAs (`HQ-PKI-CA2` and `Branch-PKI-CA2`), but neither gateway imported the partner’s new Root CA anchor and r2 lacks the `Tunnel0` route back to HQ.',
        objective: 'Trust `Branch-PKI-CA2` on r1 and `HQ-PKI-CA2` on r2 (`crypto pki trustpoint` / `crypto pki authenticate`), add `ip route 10.62.1.0 255.255.255.0 Tunnel0` on r2, and verify mutual `cert_valid`, `vpn_up`, and host reachability.',
        ticket: {
          id: 'CCNA-SEC-009',
          from: 'PKI & Crypto Operations',
          priority: 'P1',
          symptom: 'Mutual certificate VPN collapses immediately following CA renewal maintenance window.'
        },
        diagnose: {
          q: 'Why does X.509 certificate authentication fail after CA rotation even when every gateway has a valid non-expired leaf certificate?',
          options: [
            'Trustpoints only authenticate peer certificates chained to a CA installed inside the local trusted CA store',
            'PKI certificates expire whenever static routes change',
            'Tunnel keys override certificate issuers automatically'
          ],
          answer: 0,
          because: 'Each VPN peer validates the other’s certificate chain against its configured trustpoint CA anchors before bringing Phase 1 UP.'
        },
        console: 'r1',
        hints: ["Inspect `show crypto pki trustpoints` and `show crypto isakmp sa` on r1 and r2.", "On r1: `crypto pki trustpoint Branch-PKI-CA2`, `exit`, `crypto pki authenticate Branch-PKI-CA2`. On r2: the same for `HQ-PKI-CA2`, plus `ip route 10.62.1.0 255.255.255.0 Tunnel0`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.62.1.10', 24, '10.62.1.1'),
            srv: SRV('srv', '10.62.2.10', 24, '10.62.2.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', {
                eth0: iface('10.62.1.1', 24), eth1: iface('203.0.113.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), remote: { net: ip('10.62.2.0'), prefix: 24 } }
              }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
              cert: { subject: 'hq-vpn.corp.local', issuer: 'HQ-PKI-CA2', valid: true },
              trustedCAs: ['Old-CA-v1']
            },
            r2: {
              ...R('r2', 'router', {
                eth0: iface('10.62.2.1', 24), eth1: iface('198.51.100.1', 30),
                Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1') }
              }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]),
              cert: { subject: 'br-vpn.corp.local', issuer: 'Branch-PKI-CA2', valid: true },
              trustedCAs: ['Old-CA-v1']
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
      ['r1', "crypto pki trustpoint Branch-PKI-CA2"],
      ['r1', "enrollment terminal"],
      ['r1', "exit"],
      ['r1', "crypto pki authenticate Branch-PKI-CA2"],
      ['r1', "end"],
      ['r2', "enable"],
      ['r2', "configure terminal"],
      ['r2', "crypto pki trustpoint HQ-PKI-CA2"],
      ['r2', "enrollment terminal"],
      ['r2', "exit"],
      ['r2', "crypto pki authenticate HQ-PKI-CA2"],
      ['r2', "ip route 10.62.1.0 255.255.255.0 Tunnel0"],
      ['r2', "end"],
      ['h1', "ping srv"]
    ]
      },

      {
        id: 'ccna-sec-remote-access-vpn-split-dns',
        track: TRACK,
        chapter: 'Hands-on defence lab · 3.0 VPN',
        domain: '3.0 VPN',
        opsDomain: '3.0 VPN & Routing Protection',
        title: 'Fix remote-access VPN split-DNS & client tunnel steering',
        story: 'AnyConnect / Remote Access Ticket: remote worker `vpn_client` establishes the SSL/TLS headend tunnel to `vpn_gw`, yet cannot resolve internal `crm.corp.internal` or reach `crm` because split-DNS pushed a public resolver (`198.51.100.99`) and `vpn_gw` omitted the internal `10.68.2.0/24` tunnel route.',
        objective: 'Update `vpn_client` DNS resolver to internal `10.68.2.53` (`resolvectl dns eth0 10.68.2.53`), add `ip route 10.68.2.0 255.255.255.0 Tunnel0` on `vpn_gw`, align `Tunnel0` key to `RA-TLS-77`, and verify internal DNS + HTTPS CRM reachability.',
        ticket: {
          id: 'CCNA-SEC-010',
          from: 'Remote Access Support · AnyConnect VPN',
          priority: 'P2',
          symptom: 'Remote VPN users resolve nothing internal and fail reaching crm.corp.internal.'
        },
        diagnose: {
          q: 'Why must remote-access VPN profiles push an internal split-DNS resolver alongside protected internal routes?',
          options: [
            'Internal domains (`*.corp.internal`) are absent from public DNS and require encrypted tunnel routing into the corporate DNS server',
            'Split-DNS disables TLS encryption inside AnyConnect sessions',
            'Internal DNS servers listen only on TCP port 23'
          ],
          answer: 0,
          because: 'Remote endpoints need both tunnel routes for private CIDR blocks and internal split-DNS servers to resolve private hostnames.'
        },
        console: 'vpn_gw',
        hints: ["On `vpn_gw` run `crypto isakmp key RA-TLS-77 address 198.51.100.1` and `ip route 10.68.2.0 255.255.255.0 Tunnel0`.", "On `vpn_client` run `resolvectl dns eth0 10.68.2.53` and test `ping crm -p tcp --dport 443`."],
        build: () => ({
          devices: {
            vpn_client: Object.assign(H('vpn_client', '10.68.1.10', 24, '10.68.1.1'), { resolver: ip('198.51.100.99') }),
            crm: SRV('crm', '10.68.2.10', 24, '10.68.2.1', { 443: 'https' }),
            int_dns: Object.assign(SRV('int_dns', '10.68.2.53', 24, '10.68.2.1', { 53: 'dns' }), {
              dns: { 'crm.corp.internal': ip('10.68.2.10') }
            }),
            vpn_gw: R('vpn_gw', 'router', {
              eth0: iface('10.68.1.1', 24),
              eth1: iface('203.0.113.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('203.0.113.1'), tunnelDest: ip('198.51.100.1'), key: 'WRONG-RA-KEY' }
            }, [{ dest: ip('198.51.100.0'), mask: 30, via: ip('203.0.113.2') }]),
            hq_gw: R('hq_gw', 'router', {
              eth0: iface('10.68.2.1', 24),
              eth1: iface('198.51.100.1', 30),
              Tunnel0: { kind: 'tunnel', up: true, tunnelSrc: ip('198.51.100.1'), tunnelDest: ip('203.0.113.1'), key: 'RA-TLS-77', remote: { net: ip('10.68.1.0'), prefix: 24 } }
            }, [{ dest: ip('203.0.113.0'), mask: 30, via: ip('198.51.100.2') }]),
            isp: R('isp', 'router', { eth0: iface('203.0.113.2', 30), eth1: iface('198.51.100.2', 30) }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }])
          },
          links: [
            L('vpn_client', 'eth0', 'sw1', 'p1'), L('vpn_gw', 'eth0', 'sw1', 'p2'),
            L('crm', 'eth0', 'sw2', 'p1'), L('int_dns', 'eth0', 'sw2', 'p2'), L('hq_gw', 'eth0', 'sw2', 'p3'),
            L('vpn_gw', 'eth1', 'isp', 'eth0'), L('hq_gw', 'eth1', 'isp', 'eth1')
          ]
        }),
        success: [
          { type: 'vpn_up', dev: 'vpn_gw', iface: 'Tunnel0' },
          { type: 'resolves', dev: 'vpn_client', name: 'crm.corp.internal', ip: '10.68.2.10' },
          { type: 'reachable', a: 'vpn_client', b: 'crm', proto: 'tcp', dport: 443 }
        ],
        solution: [
      ['vpn_gw', "enable"],
      ['vpn_gw', "configure terminal"],
      ['vpn_gw', "crypto isakmp key RA-TLS-77 address 198.51.100.1"],
      ['vpn_gw', "ip route 10.68.2.0 255.255.255.0 Tunnel0"],
      ['vpn_gw', "end"],
      ['vpn_client', "resolvectl dns eth0 10.68.2.53"],
      ['vpn_client', "ping crm -p tcp --dport 443"]
    ]
      },

      // === 4.0 Secure Routing and Switching (18%) ===
      {
        id: 'ccna-sec-l2-port-security-rogue',
        track: TRACK,
        chapter: 'Hands-on defence lab · 4.0 Secure Routing and Switching',
        domain: '4.0 Secure Routing and Switching',
        opsDomain: '2.0 Switching & Access Hardening',
        title: 'Stop CAM flooding & rogue switchport access with sticky Port-Security',
        story: 'Real-World Campus Postmortem (INC-L2): an unmonitored conference jack (`sw1/p2`) allowed a rogue AP/device into VLAN 1 while authorized workstation `h1` on `sw1/p1` had no MAC binding—leaving CAM tables exposed to MAC spoofing.',
        objective: 'Enable sticky Port-Security (`maximum 1`, `mac-address sticky`, `violation shutdown`) on `sw1/p1`, administratively `shutdown` unauthorized port `sw1/p2`, and confirm `h1` reaches `app` while `rogue` is blocked.',
        ticket: {
          id: 'CCNA-SEC-011',
          from: 'Switching Security · L2 Defense',
          priority: 'P1',
          symptom: 'Unauthorized hardware attached on conference room port p2 reaches internal application servers.'
        },
        diagnose: {
          q: 'How does sticky Port-Security (`maximum 1`, `violation shutdown`) harden user access ports against CAM table overflow and spoofing?',
          options: [
            'It dynamically binds the first legitimate host MAC into config (`maximum 1`) and shuts down the port if an unauthorized MAC appears',
            'It allows unlimited MAC addresses per interface and disables VLANs',
            'It stops OSPF hellos between routers'
          ],
          answer: 0,
          because: 'Disabling unused ports prevents physical plug-in attacks while sticky `port-security maximum 1 violation shutdown` stops MAC spoofing and flooding.'
        },
        console: 'sw1',
        hints: [
          'Inspect `show port-security` and `show interfaces status` on sw1.',
          'Under `configure terminal` -> `interface p1`: enable `switchport port-security`, `maximum 1`, `mac-address sticky`, `violation shutdown`.',
          'Under `interface p2`: run `shutdown`, then test `ping app` from `h1`.'
        ],
        build: () => {
          const h1 = H('h1', '10.61.1.10', 24, '10.61.1.1');
          h1.mac = '02:00:00:00:51:10';
          const rogue = H('rogue', '10.61.1.99', 24, '10.61.1.1');
          rogue.mac = '02:00:00:00:51:99';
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
        id: 'ccna-sec-stp-root-hijack-defense',
        track: TRACK,
        chapter: 'Hands-on defence lab · 4.0 Secure Routing and Switching',
        domain: '4.0 Secure Routing and Switching',
        opsDomain: '2.0 Switching & Access Hardening',
        title: 'Defend STP topology against edge switch Root Bridge hijack',
        story: 'L2 DoS / MitM Incident: edge switch `sw3` advertised VLAN 20 bridge priority `4096`, hijacking Root Bridge election from `core1` (`8192`). Traffic rerouted through an unguarded edge switch and forced the high-speed `core1<->core2` trunk to block.',
        objective: 'Anchor `core1` as deterministic Root Bridge (`spanning-tree vlan 20 priority 0`), normalize `sw3` (`priority 32768`), confirm `sw3/p2` enters blocking state, and verify `h1` -> `srv` reachability.',
        ticket: {
          id: 'CCNA-SEC-012',
          from: 'Switching Security · STP Integrity',
          priority: 'P1',
          symptom: 'Edge access switch sw3 owns VLAN 20 STP root, forcing core traffic across edge links.'
        },
        diagnose: {
          q: 'Why can an attacker or misconfigured edge switch advertising priority 4096 trigger an availability degradation or traffic interception path?',
          options: [
            'Lower STP bridge priority wins root election, pulling forwarding paths through the rogue switch and blocking legitimate core trunks',
            'Higher STP priority always wins root election',
            'VLAN 20 trunks forward loops without STP'
          ],
          answer: 0,
          because: 'STP root-bridge hijacking manipulates lowest Bridge ID election; core switches should lock priority 0/4096 alongside Root Guard/BPDU Guard at the edge.'
        },
        console: 'core1',
        hints: ["Run `show spanning-tree vlan 20` on `core1` and `sw3`.", "In configure terminal, set `spanning-tree vlan 20 priority 0` on `core1` and `spanning-tree vlan 20 priority 32768` on `sw3`."],
        build: () => {
          const trunk = { n: '', mode: 'trunk', allowedVlans: [1, 20] };
          return {
            devices: {
              h1: H('h1', '10.20.1.10', 24),
              srv: SRV('srv', '10.20.1.20', 24, null, { 443: 'https' }),
              core1: SW('core1', [{ n: 'p1', v: 20, mode: 'access' }, { ...trunk, n: 'p2' }, { ...trunk, n: 'p3' }], { vlans: [1, 20], stpPriorities: { 20: 8192 } }),
              core2: SW('core2', [{ n: 'p1', v: 20, mode: 'access' }, { ...trunk, n: 'p2' }, { ...trunk, n: 'p3' }], { vlans: [1, 20], stpPriorities: { 20: 16384 } }),
              sw3: SW('sw3', [{ ...trunk, n: 'p1' }, { ...trunk, n: 'p2' }], { vlans: [1, 20], stpPriorities: { 20: 4096 } })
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
          { type: 'stp_root', dev: 'core1', vlan: 20, root: 'core1' },
          { type: 'stp_blocked', dev: 'sw3', port: 'p2', vlan: 20 },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
      ['core1', "enable"],
      ['core1', "configure terminal"],
      ['core1', "spanning-tree vlan 20 priority 0"],
      ['core1', "end"],
      ['sw3', "enable"],
      ['sw3', "configure terminal"],
      ['sw3', "spanning-tree vlan 20 priority 32768"],
      ['sw3', "end"],
      ['h1', "ping srv"]
    ]
      },

      {
        id: 'ccna-sec-vlan-hopping-native-hardening',
        track: TRACK,
        chapter: 'Hands-on defence lab · 4.0 Secure Routing and Switching',
        domain: '4.0 Secure Routing and Switching',
        opsDomain: '2.0 Switching & Access Hardening',
        title: 'Mitigate VLAN hopping: harden native VLAN 999 & user switchport mode',
        story: 'Switch Hardening Audit: workstation port `sw1/p1` was mistakenly configured as an open `802.1Q trunk` exposing double-tagging / DTP VLAN hopping vectors, while `sw1<->sw2` trunk still ran on default native VLAN 1 with VLAN 20 pruned.',
        objective: 'Create unused native VLAN `999` (`NATIVE-BLK`) on `sw1` and `sw2`, convert workstation `sw1/p1` strictly to `access vlan 20`, align trunk `sw1/p2` and `sw2/p1` to `native vlan 999` + `allowed vlan 20,999`, and verify host reachability.',
        ticket: {
          id: 'CCNA-SEC-013',
          from: 'L2 Hardening · Switch Compliance',
          priority: 'P1',
          symptom: 'Endpoint jack sits in trunk mode and inter-switch trunk relies on insecure default native VLAN 1.'
        },
        diagnose: {
          q: 'How do switching best practices defeat double-tagging and switch-spoofing VLAN hopping attacks?',
          options: [
            'Force user ports to static `mode access` (no trunk/DTP) and move trunk native VLAN off default VLAN 1 onto an unused VLAN',
            'Set every user port to `switchport mode trunk` with native VLAN 1',
            'Delete all VLANs except VLAN 1 globally'
          ],
          answer: 0,
          because: 'Forcing user ports to non-trunking access mode stops switch spoofing, and moving trunk native VLANs to an unused dedicated VLAN prevents 802.1Q double-tagging.'
        },
        console: 'sw1',
        hints: [
          'Check `show interfaces status`, `show interfaces trunk`, and `show vlan brief` on sw1 and sw2.',
          'Create `vlan 999` on sw1 and sw2 (`name NATIVE-BLK`).',
          'Set `sw1/p1` to `switchport mode access`, `switchport access vlan 20`, and set trunks `sw1/p2` + `sw2/p1` to `native vlan 999` and `allowed vlan 20,999`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.20.2.10', 24),
            srv: SRV('srv', '10.20.2.20', 24, null, { 443: 'https' }),
            sw1: SW('sw1', [
              { n: 'p1', mode: 'trunk', nativeVlan: 1, allowedVlans: [1, 20] },
              { n: 'p2', mode: 'trunk', nativeVlan: 1, allowedVlans: [1] }
            ], { vlans: [1, 20] }),
            sw2: SW('sw2', [
              { n: 'p1', mode: 'trunk', nativeVlan: 999, allowedVlans: [20, 999] },
              { n: 'p2', v: 20, mode: 'access' }
            ], { vlans: [1, 20, 999] })
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'),
            L('sw1', 'p2', 'sw2', 'p1'),
            L('srv', 'eth0', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'mac_entry', dev: 'sw1', device: 'h1', vlan: 20, port: 'p1' },
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['sw1', 'enable'], ['sw1', 'configure terminal'], ['sw1', 'vlan 999'], ['sw1', 'name NATIVE-BLK'], ['sw1', 'exit'],
          ['sw1', 'interface p1'], ['sw1', 'switchport mode access'], ['sw1', 'switchport access vlan 20'], ['sw1', 'exit'],
          ['sw1', 'interface p2'], ['sw1', 'switchport mode trunk'], ['sw1', 'switchport trunk native vlan 999'],
          ['sw1', 'switchport trunk allowed vlan 20,999'], ['sw1', 'end'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      {
        id: 'ccna-sec-ospf-passive-area-hardening',
        track: TRACK,
        chapter: 'Hands-on defence lab · 4.0 Secure Routing and Switching',
        domain: '4.0 Secure Routing and Switching',
        opsDomain: '3.0 VPN & Routing Protection',
        title: 'Harden OSPF passive LAN ports & recover Area 0 routing integrity',
        story: 'Routing Control-Plane Incident: user LAN interfaces lacked `passive-interface`, exposing OSPF to rogue neighbor injection from endpoints, while a broken change put transit `10.14.0.0/30` on `r2` into Area 1 and silenced `r2 eth0` transit hellos.',
        objective: 'Mark LAN interfaces `eth0` on `r1` and `eth1` on `r2` as passive (`passive-interface`), restore active Area 0 transit on `r2 eth0` (`no passive-interface eth0`, `network 10.14.0.0 0.0.0.3 area 0`), and verify full OSPF convergence.',
        ticket: {
          id: 'CCNA-SEC-014',
          from: 'Core Routing Security · OSPF Integrity',
          priority: 'P1',
          symptom: 'OSPF adjacency between r1 and r2 fails while LAN ports remain susceptible to unauthorized OSPF Hellos.'
        },
        diagnose: {
          q: 'Why must user-facing LAN router interfaces be configured with `passive-interface` in OSPF?',
          options: [
            'It suppresses OSPF Hellos on host LANs so rogue endpoints cannot form OSPF adjacencies or inject forged routes, while still advertising the LAN subnet',
            'It deletes the LAN subnet from the OSPF LSDB completely',
            'It encrypts HTTP traffic entering eth0'
          ],
          answer: 0,
          because: 'Configuring `passive-interface` on access LANs prevents unauthorized OSPF neighbor relationships from user ports without breaking subnet advertisement.'
        },
        console: 'r2',
        hints: [
          'Check `show ip ospf neighbor` and `show running-config` on r1 and r2.',
          'Under `router ospf 10` on r2: `no passive-interface eth0`, `passive-interface eth1`, `no network 10.14.0.0 0.0.0.3 area 1`, `network 10.14.0.0 0.0.0.3 area 0`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.14.1.10', 24, '10.14.1.1'),
            srv: SRV('srv', '10.14.2.10', 24, '10.14.2.1', { 443: 'https' }),
            r1: {
              ...R('r1', 'router', { eth0: iface('10.14.1.1', 24, { ospf: '0' }), eth1: iface('10.14.0.1', 30, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('1.1.1.1'), passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.14.1.0'), wildcard: ip('0.0.0.255'), area: '0' },
                  { address: ip('10.14.0.0'), wildcard: ip('0.0.0.3'), area: '0' }
                ]
              }
            },
            r2: {
              ...R('r2', 'router', { eth0: iface('10.14.0.2', 30, { ospf: '1' }), eth1: iface('10.14.2.1', 24, { ospf: '0' }) }),
              ospf: {
                processId: 10, routerId: ip('2.2.2.2'), passiveInterfaces: ['eth0'],
                networks: [
                  { address: ip('10.14.0.0'), wildcard: ip('0.0.0.3'), area: '1' },
                  { address: ip('10.14.2.0'), wildcard: ip('0.0.0.255'), area: '0' }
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
          { type: 'ospf_route', dev: 'r1', cidr: '10.14.2.0/24' },
          { type: 'reachable', a: 'h1', b: 'srv' }
        ],
        solution: [
          ['r2', 'enable'], ['r2', 'configure terminal'], ['r2', 'router ospf 10'],
          ['r2', 'no passive-interface eth0'], ['r2', 'passive-interface eth1'],
          ['r2', 'no network 10.14.0.0 0.0.0.3 area 1'],
          ['r2', 'network 10.14.0.0 0.0.0.3 area 0'], ['r2', 'end'],
          ['h1', 'ping srv']
        ]
      },

      {
        id: 'ccna-sec-bgp-bogon-prefix-hygiene',
        track: TRACK,
        chapter: 'Hands-on defence lab · 4.0 Secure Routing and Switching',
        domain: '4.0 Secure Routing and Switching',
        opsDomain: '3.0 VPN & Routing Protection',
        title: 'Block leaked RFC 1918 prefix from eBGP transit peer via prefix-list',
        story: 'Real-World WAN Leak Incident: external peer `isp` (AS 65250) inadvertently originated RFC 1918 block `172.16.99.0/24` alongside legitimate SaaS block `192.0.2.0/24` toward enterprise router `edge` (AS 65150).',
        objective: 'Apply inbound prefix-list `BGP-EDGE-IN` on `edge` neighbor `203.0.113.1` denying `172.16.99.0/24` and permitting `192.0.2.0/24`, confirming bogon exclusion and live SaaS connectivity.',
        ticket: {
          id: 'CCNA-SEC-015',
          from: 'Perimeter Routing Security · BGP Hygiene',
          priority: 'P1',
          symptom: 'External ISP eBGP peer injects RFC 1918 range 172.16.99.0/24 into edge RIB.'
        },
        diagnose: {
          q: 'What risk does accepting unfiltered RFC 1918 prefixes over external eBGP peering introduce?',
          options: [
            'External peers can hijack or blackhole internal private routing paths inside the enterprise network',
            'Inbound prefix-lists shut down local switch VLANs',
            'RFC 1918 routes automatically encrypt SaaS HTTPS sessions'
          ],
          answer: 0,
          because: 'Strict inbound prefix filtering rejects bogons and private RFC 1918 routes advertised accidentally or maliciously by external peers.'
        },
        console: 'edge',
        hints: ["Inspect `show ip bgp` on `edge` to observe `172.16.99.0/24` learned from `isp`.", "Run `ip prefix-list BGP-EDGE-IN seq 10 deny 172.16.99.0/24` and `seq 20 permit 192.0.2.0/24`, then under `router bgp 65150` apply `neighbor 203.0.113.1 prefix-list BGP-EDGE-IN in`."],
        build: () => ({
          devices: {
            h1: H('h1', '10.91.1.10', 24, '10.91.1.1'),
            saas: SRV('saas', '192.0.2.10', 24, '192.0.2.1', { 443: 'https' }),
            edge: Object.assign(R('edge', 'router', { eth0: iface('10.91.1.1', 24), eth1: iface('203.0.113.2', 30) }), {
              bgp: { asn: 65150, neighbors: [{ ip: ip('203.0.113.1'), remoteAs: 65250 }], networks: ['10.91.1.0/24'], prefixLists: {} }
            }),
            isp: Object.assign(R('isp', 'router', { eth0: iface('203.0.113.1', 30), eth1: iface('192.0.2.1', 24) }, [{ dest: ip('172.16.99.0'), mask: 24, via: ip('192.0.2.10') }]), {
              bgp: { asn: 65250, neighbors: [{ ip: ip('203.0.113.2'), remoteAs: 65150 }], networks: ['192.0.2.0/24', '172.16.99.0/24'], prefixLists: {} }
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
          { type: 'bgp_route_absent', dev: 'edge', cidr: '172.16.99.0/24' },
          { type: 'reachable', a: 'h1', b: 'saas' }
        ],
        solution: [
      ['edge', "enable"],
      ['edge', "configure terminal"],
      ['edge', "ip prefix-list BGP-EDGE-IN seq 10 deny 172.16.99.0/24"],
      ['edge', "ip prefix-list BGP-EDGE-IN seq 20 permit 192.0.2.0/24"],
      ['edge', "router bgp 65150"],
      ['edge', "neighbor 203.0.113.1 prefix-list BGP-EDGE-IN in"],
      ['edge', "end"],
      ['h1', "ping saas"]
    ]
      },

      // === 5.0 Cisco Firewall Technologies (18%) ===
      {
        id: 'ccna-sec-asa-zones-object-groups',
        track: TRACK,
        chapter: 'Hands-on defence lab · 5.0 Cisco Firewall Technologies',
        domain: '5.0 Cisco Firewall Technologies',
        opsDomain: '1.0 Perimeter & Firewall Defense',
        title: 'Configure Cisco ASA security-levels & modular object-group policy',
        story: 'Perimeter ASA Rollout: an edge Cisco ASA lacks named security zones (`outside`/`inside`) and granular ACL object-groups, blocking partner HTTPS (`443`) to internal portal while failing to distinguish approved partners (`203.0.113.0/28`) from untrusted internet scanners.',
        objective: 'Assign ASA `outside` (`0`) on `eth0` and `inside` (`100`) on `eth1`, create network/service object-groups `PARTNERS`, `APP_HOSTS`, `WEB_SVC` (`eq 443`), bind `OUTSIDE_IN` on `outside` allowing only HTTPS + ICMP, and block TCP/22 & 23.',
        ticket: {
          id: 'CCNA-SEC-016',
          from: 'Firewall Engineering · Cisco ASA',
          priority: 'P1',
          symptom: 'ASA interface nameifs missing and external HTTPS partner access fails.'
        },
        diagnose: {
          q: 'By default on a Cisco ASA, how does traffic behave from `outside` (security-level 0) to `inside` (security-level 100)?',
          options: [
            'Lower-to-higher security-level traffic is denied unless explicitly permitted by an inbound access-list bound on the lower-security interface',
            'Traffic is allowed unconditionally from level 0 to level 100',
            'ICMP replies ignore security-levels automatically'
          ],
          answer: 0,
          because: 'ASA permits outbound higher->lower by default while strictly denying inbound lower->higher traffic absent an explicit ACL.'
        },
        console: 'asa',
        hints: [
          'Configure `interface eth0` (`nameif outside`, `security-level 0`) and `interface eth1` (`nameif inside`, `security-level 100`).',
          'Define `object-group network PARTNERS` (`203.0.113.0 255.255.255.240`), `APP_HOSTS` (`host 10.25.0.10`), `object-group service WEB_SVC` (`service-object tcp destination eq 443`).',
          'Apply `access-list OUTSIDE_IN line 10 extended permit tcp object-group PARTNERS object-group APP_HOSTS object-group WEB_SVC`, line 20 `permit icmp any any`, then `access-group OUTSIDE_IN in interface outside`.'
        ],
        build: () => ({
          devices: {
            partner: H('partner', '203.0.113.10', 24, '203.0.113.1'),
            scanner: H('scanner', '203.0.113.50', 24, '203.0.113.1'),
            portal: SRV('portal', '10.25.0.10', 24, '10.25.0.1', { 443: 'https', 22: 'ssh', 23: 'telnet' }),
            asa: Object.assign(R('asa', 'firewall', { eth0: iface('203.0.113.1', 24), eth1: iface('10.25.0.1', 24) }), { firewallOS: 'asa' }),
            sw1: SW('sw1', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }]),
            sw2: SW2('sw2')
          },
          links: [
            L('partner', 'eth0', 'sw1', 'p1'), L('scanner', 'eth0', 'sw1', 'p2'), L('asa', 'eth0', 'sw1', 'p3'),
            L('portal', 'eth0', 'sw2', 'p1'), L('asa', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'reachable', a: 'partner', b: 'portal' },
          { type: 'acl_blocks', src: 'scanner', dst: 'portal', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'partner', dst: 'portal', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'partner', dst: 'portal', proto: 'tcp', dport: 23 }
        ],
        solution: [
          ['asa', 'enable'], ['asa', 'configure terminal'],
          ['asa', 'interface eth0'], ['asa', 'nameif outside'], ['asa', 'security-level 0'], ['asa', 'exit'],
          ['asa', 'interface eth1'], ['asa', 'nameif inside'], ['asa', 'security-level 100'], ['asa', 'exit'],
          ['asa', 'object-group network PARTNERS'], ['asa', 'network-object 203.0.113.0 255.255.255.240'], ['asa', 'exit'],
          ['asa', 'object-group network APP_HOSTS'], ['asa', 'network-object host 10.25.0.10'], ['asa', 'exit'],
          ['asa', 'object-group service WEB_SVC'], ['asa', 'service-object tcp destination eq 443'], ['asa', 'exit'],
          ['asa', 'access-list OUTSIDE_IN line 10 extended permit tcp object-group PARTNERS object-group APP_HOSTS object-group WEB_SVC'],
          ['asa', 'access-list OUTSIDE_IN line 20 extended permit icmp any any'],
          ['asa', 'access-group OUTSIDE_IN in interface outside'], ['asa', 'end'], ['asa', 'write memory']
        ]
      },

      {
        id: 'ccna-sec-asa-dmz-static-pat',
        track: TRACK,
        chapter: 'Hands-on defence lab · 5.0 Cisco Firewall Technologies',
        domain: '5.0 Cisco Firewall Technologies',
        opsDomain: '1.0 Perimeter & Firewall Defense',
        title: 'Publish DMZ HTTPS via Cisco ASA Static PAT & block external SSH',
        story: 'Real-World DMZ Incident: after migrating public web apps behind Cisco ASA `outside` (`198.51.100.10`), external users cannot load HTTPS on VIP `198.51.100.10:443` because object NAT static PAT was omitted while SSH (`22`) and HTTP (`80`) probes must stay denied.',
        objective: 'Configure `asa` `outside` (`0`) & `dmz` (`50`), permit only `tcp any host 198.51.100.10 eq 443` in `DMZ_IN` bound on `outside`, map `object network DMZ_WEB` (`10.26.0.10`) static PAT 443->443, and validate with `packet-tracer`.',
        ticket: {
          id: 'CCNA-SEC-017',
          from: 'DMZ Perimeter · Cisco ASA Publishing',
          priority: 'P1',
          symptom: 'External HTTPS traffic to 198.51.100.10:443 terminates on firewall without reaching DMZ server.'
        },
        diagnose: {
          q: 'Why does ASA Static PAT (`nat (dmz,outside) static interface service tcp 443 443`) improve DMZ security compared to 1:1 Static NAT without service filters?',
          options: [
            'Static PAT translates only approved TCP/443 connections to the DMZ host instead of forwarding every management port',
            'Static PAT disables ASA ACL processing on the outside interface',
            'Static PAT turns off stateful session inspection'
          ],
          answer: 0,
          because: 'Service-level Static PAT restricts external port translation exclusively to HTTPS/443, leaving SSH/22 and HTTP/80 unexposed.'
        },
        console: 'asa',
        hints: [
          'Assign `eth0` `nameif outside` / `security-level 0` and `eth1` `nameif dmz` / `security-level 50`.',
          'Permit `tcp any host 198.51.100.10 eq 443` in `DMZ_IN` and attach `access-group DMZ_IN in interface outside`.',
          'Under `object network DMZ_WEB`: set `host 10.26.0.10` and `nat (dmz,outside) static interface service tcp 443 443`.'
        ],
        build: () => ({
          devices: {
            wan: H('wan', '198.51.100.50', 24, '198.51.100.10'),
            dmzWeb: SRV('dmzWeb', '10.26.0.10', 24, '10.26.0.1', { 443: 'https', 80: 'http', 22: 'ssh' }),
            asa: Object.assign(R('asa', 'firewall', { eth0: iface('198.51.100.10', 24), eth1: iface('10.26.0.1', 24) }), { firewallOS: 'asa' }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2')
          },
          links: [
            L('wan', 'eth0', 'sw1', 'p1'), L('asa', 'eth0', 'sw1', 'p2'),
            L('dmzWeb', 'eth0', 'sw2', 'p1'), L('asa', 'eth1', 'sw2', 'p2')
          ]
        }),
        success: [
          { type: 'port_forward', from: 'wan', public: '198.51.100.10', dport: 443, server: 'dmzWeb', proto: 'tcp' },
          { type: 'acl_blocks', src: 'wan', dst: '198.51.100.10', proto: 'tcp', dport: 22 },
          { type: 'acl_blocks', src: 'wan', dst: '198.51.100.10', proto: 'tcp', dport: 80 }
        ],
        solution: [
          ['asa', 'enable'], ['asa', 'configure terminal'],
          ['asa', 'interface eth0'], ['asa', 'nameif outside'], ['asa', 'security-level 0'], ['asa', 'exit'],
          ['asa', 'interface eth1'], ['asa', 'nameif dmz'], ['asa', 'security-level 50'], ['asa', 'exit'],
          ['asa', 'access-list DMZ_IN extended permit tcp any host 198.51.100.10 eq 443'],
          ['asa', 'access-group DMZ_IN in interface outside'],
          ['asa', 'object network DMZ_WEB'], ['asa', 'host 10.26.0.10'],
          ['asa', 'nat (dmz,outside) static interface service tcp 443 443'], ['asa', 'end']
        ]
      },

      {
        id: 'ccna-sec-firewall-egress-pat-hardening',
        track: TRACK,
        chapter: 'Hands-on defence lab · 5.0 Cisco Firewall Technologies',
        domain: '5.0 Cisco Firewall Technologies',
        opsDomain: '1.0 Perimeter & Firewall Defense',
        title: 'Restore outbound PAT masquerade & drop cleartext egress Telnet',
        story: 'Branch Firewall Incident: after a firewall policy flush, internal hosts on `10.72.1.0/24` lost outbound internet reachability (missing SNAT masquerade), while plaintext Telnet (`23`) egress was left permitted.',
        objective: 'Configure `POSTROUTING MASQUERADE` on `fw1` for `10.72.1.0/24` egressing `eth1`, drop outbound Telnet (`23`) via `EGRESS-FILTER` on `eth0` in while permitting `10.72.1.0/24` HTTPS (`443`), and prove reachability.',
        ticket: {
          id: 'CCNA-SEC-018',
          from: 'Branch Firewalls · Outbound NAT',
          priority: 'P1',
          symptom: 'Users cannot reach external HTTPS SaaS after firewall rules were cleared; public peer lacks RFC 1918 return route.'
        },
        diagnose: {
          q: 'Why do internal RFC 1918 hosts lose connectivity to unrouted external servers when firewall SNAT/PAT is removed?',
          options: [
            'Without outbound SNAT/PAT translating private IPs to the firewall outside IP, external servers have no return route back to RFC 1918 subnets',
            'SNAT disables DNS lookups locally on clients',
            'Extended ACLs translate source IPs without NAT'
          ],
          answer: 0,
          because: 'Internet peers cannot route private RFC 1918 replies back without PAT/SNAT translating outbound sources onto the firewall public interface.'
        },
        console: 'fw1',
        hints: ["fw1 is a Cisco IOS firewall. Check `show ip nat translations` and `show access-lists` on `fw1`.", "Add PAT: `access-list 1 permit 10.72.1.0 0.0.0.255`, `ip nat inside` on eth0, `ip nat outside` on eth1, then `ip nat inside source list 1 interface eth1 overload`.", "Bind `EGRESS-FILTER` inbound on `fw1 eth0` denying `tcp any any eq 23` and permitting `10.72.1.0/24` to `203.0.113.50 eq 443`."],
        build: () => {
          const fw1 = Object.assign(R('fw1', 'firewall', { eth0: iface('10.72.1.1', 24), eth1: iface('203.0.113.10', 24) }), { firewallOS: 'ios' });
          fw1.nat = [];
          return {
            devices: {
              h1: H('h1', '10.72.1.10', 24, '10.72.1.1'),
              saas: SRV('saas', '203.0.113.50', 24, null, { 443: 'https', 23: 'telnet' }),
              fw1,
              sw1: SW2('sw1'),
              sw2: SW2('sw2')
            },
            links: [
              L('h1', 'eth0', 'sw1', 'p1'), L('fw1', 'eth0', 'sw1', 'p2'),
              L('saas', 'eth0', 'sw2', 'p1'), L('fw1', 'eth1', 'sw2', 'p2')
            ]
          };
        },
        success: [
          { type: 'reachable', a: 'h1', b: 'saas', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'h1', dst: '203.0.113.50', proto: 'tcp', dport: 23 }
        ],
        solution: [
      ['fw1', "enable"],
      ['fw1', "configure terminal"],
      ['fw1', "access-list 1 permit 10.72.1.0 0.0.0.255"],
      ['fw1', "interface eth0"],
      ['fw1', "ip nat inside"],
      ['fw1', "interface eth1"],
      ['fw1', "ip nat outside"],
      ['fw1', "exit"],
      ['fw1', "ip nat inside source list 1 interface eth1 overload"],
      ['fw1', "ip access-list extended EGRESS-FILTER"],
      ['fw1', "10 deny tcp any any eq 23"],
      ['fw1', "20 permit tcp 10.72.1.0 0.0.0.255 host 203.0.113.50 eq 443"],
      ['fw1', "30 deny ip any any"],
      ['fw1', "exit"],
      ['fw1', "interface eth0"],
      ['fw1', "ip access-group EGRESS-FILTER in"],
      ['fw1', "end"],
      ['h1', "ping saas -p tcp --dport 443"]
    ]
      },

      {
        id: 'ccna-sec-inc-nat-acl-exhaustion-fix',
        track: TRACK,
        chapter: 'Hands-on defence lab · 5.0 Cisco Firewall Technologies',
        domain: '5.0 Cisco Firewall Technologies',
        opsDomain: '1.0 Perimeter & Firewall Defense',
        title: 'Remediate NAT/ACL misalignment & stop external SSH scanner flood',
        story: 'Real-World Incident Report (INC-2026-0814 Pattern): a broad `permit ip any any` rule paired with missing HTTPS (`443`) DNAT on edge gateway `gw1` exposed DMZ SSH (`22`) to public scanner sweeps while breaking external HTTPS portal publishing.',
        objective: 'Add `PREROUTING` DNAT forwarding `198.51.100.10:443` to DMZ server `10.115.1.10`, replace permissive `PERIMETER` ACL on `gw1 eth1` inbound to permit only `any host 198.51.100.10 eq 443`, and block external TCP/22.',
        ticket: {
          id: 'CCNA-SEC-019',
          from: 'Perimeter Ops · INC-NAT-ACL',
          priority: 'P1',
          symptom: 'External scanners probe DMZ TCP/22 unobstructed while VIP 198.51.100.10:443 fails DNAT forwarding.'
        },
        diagnose: {
          q: 'Why must pre-DNAT ingress ACLs on external firewall interfaces match the public VIP IP while restricting service ports strictly to 443?',
          options: [
            'Inbound packets on the outside interface carry the external VIP destination IP before DNAT executes; strict port filtering prevents scanner floods from hitting backend SSH or exhausting translation tables',
            'Pre-DNAT ACLs only match internal MAC addresses',
            'DNAT removes the need for outside ingress ACLs completely'
          ],
          answer: 0,
          because: 'Packet inspection on ingress evaluates the pre-translated VIP destination first; blocking unused ports at ingress protects both backend hosts and NAT translation capacity.'
        },
        console: 'gw1',
        hints: ["gw1 is a Cisco IOS firewall. Check `show ip nat translations` and `show access-lists PERIMETER` on `gw1`.", "Mark eth0 `ip nat inside` and eth1 `ip nat outside`, then `ip nat inside source static tcp 10.115.1.10 443 interface eth1 443`.", "Rebuild `PERIMETER`: `10 permit tcp any host 198.51.100.10 eq 443`, `20 deny tcp any any eq 22`, `30 deny ip any any`."],
        build: () => {
          const gw1 = Object.assign(R('gw1', 'firewall', { eth0: iface('10.115.1.1', 24), eth1: iface('198.51.100.10', 24, { accessGroups: { in: 'PERIMETER' } }) }), { firewallOS: 'ios' });
          gw1.acls = [{ aclName: 'PERIMETER', seq: 10, action: 'allow', proto: 'ip', src: null, srcWildcard: null, dst: null, dstWildcard: null }];
          gw1.nat = [{ kind: 'snat', oif: 'eth1', srcNet: M.cidr('10.115.1.0/24') }];
          return {
            devices: {
              wan: H('wan', '198.51.100.50', 24, '198.51.100.10'),
              dmzApp: SRV('dmzApp', '10.115.1.10', 24, '10.115.1.1', { 443: 'https', 22: 'ssh' }),
              gw1,
              sw1: SW2('sw1'),
              sw2: SW2('sw2')
            },
            links: [
              L('wan', 'eth0', 'sw2', 'p1'), L('gw1', 'eth1', 'sw2', 'p2'),
              L('dmzApp', 'eth0', 'sw1', 'p1'), L('gw1', 'eth0', 'sw1', 'p2')
            ]
          };
        },
        success: [
          { type: 'port_forward', from: 'wan', public: '198.51.100.10', dport: 443, server: 'dmzApp', proto: 'tcp' },
          { type: 'acl_blocks', src: 'wan', dst: '10.115.1.10', proto: 'tcp', dport: 22 }
        ],
        solution: [
      ['gw1', "enable"],
      ['gw1', "configure terminal"],
      ['gw1', "interface eth0"],
      ['gw1', "ip nat inside"],
      ['gw1', "interface eth1"],
      ['gw1', "ip nat outside"],
      ['gw1', "exit"],
      ['gw1', "ip nat inside source static tcp 10.115.1.10 443 interface eth1 443"],
      ['gw1', "ip access-list extended PERIMETER"],
      ['gw1', "no 10"],
      ['gw1', "10 permit tcp any host 198.51.100.10 eq 443"],
      ['gw1', "20 deny tcp any any eq 22"],
      ['gw1', "30 deny ip any any"],
      ['gw1', "end"]
    ]
      },

      {
        id: 'ccna-sec-zone-segmentation-flow-audit',
        track: TRACK,
        chapter: 'Hands-on defence lab · 5.0 Cisco Firewall Technologies',
        domain: '5.0 Cisco Firewall Technologies',
        opsDomain: '4.0 IPS, Content & Incident Visibility',
        title: 'Isolate DMZ from internal DB & verify ZBFW-style zone policy in flows',
        story: 'Zone Segmentation Finding: following a web breach in the DMZ (`10.120.2.0/24`), auditors discovered the DMZ zone could initiate direct MySQL (`3306`) and SSH (`22`) sessions straight toward Core Database `core_db` (`10.120.3.10`) without zone policy denial.',
        objective: 'Create `DMZ-TO-CORE` inbound on `fw1 eth1` blocking DMZ->`core_db` on `3306`/`22`, bind `LAN-TO-DMZ` on `fw1 eth0` allowing internal LAN HTTPS (`443`) to DMZ `web01`, generate test traffic for both, and confirm `FORWARD` + `DENY` in `show flows`.',
        ticket: {
          id: 'CCNA-SEC-020',
          from: 'Zone Architecture · Micro-Segmentation',
          priority: 'P1',
          symptom: 'DMZ hosts establish unauthorized TCP/3306 connections directly into core internal database zone.'
        },
        diagnose: {
          q: 'In Zone-Based Firewall policy design, how should traffic initiated from a DMZ zone toward the Inside database zone be treated?',
          options: [
            'Default-deny from lower-trust DMZ toward Inside database ports, allowing only explicitly required application flows',
            'Permit all TCP traffic from DMZ to Inside unconditionally',
            'Place DMZ servers and Core databases into the same zone'
          ],
          answer: 0,
          because: 'Zone-based firewall posture prevents compromised DMZ servers from pivoting directly into internal data stores.'
        },
        console: 'fw1',
        hints: [
          'On `fw1`: create `DMZ-TO-CORE` denying `10.120.2.0/24` to `core_db` (`deny ip any any`) and bind `in` on `eth1`.',
          'Also test `lan1` -> `web01:443` and `web01` -> `core_db:3306`, then check `show flows` on `fw1`.'
        ],
        build: () => ({
          devices: {
            lan1: H('lan1', '10.120.1.10', 24, '10.120.1.1'),
            web01: SRV('web01', '10.120.2.10', 24, '10.120.2.1', { 443: 'https' }),
            core_db: SRV('core_db', '10.120.3.10', 24, '10.120.3.1', { 3306: 'mysql', 22: 'ssh' }),
            fw1: Object.assign(R('fw1', 'firewall', {
              eth0: iface('10.120.1.1', 24),
              eth1: iface('10.120.2.1', 24),
              eth2: iface('10.120.3.1', 24)
            }), { firewallOS: 'ios' }),
            sw1: SW2('sw1'),
            sw2: SW2('sw2'),
            sw3: SW2('sw3')
          },
          links: [
            L('lan1', 'eth0', 'sw1', 'p1'), L('fw1', 'eth0', 'sw1', 'p2'),
            L('web01', 'eth0', 'sw2', 'p1'), L('fw1', 'eth1', 'sw2', 'p2'),
            L('core_db', 'eth0', 'sw3', 'p1'), L('fw1', 'eth2', 'sw3', 'p2')
          ]
        }),
        success: [
          { type: 'reachable', a: 'lan1', b: 'web01', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'web01', dst: '10.120.3.10', proto: 'tcp', dport: 3306 },
          { type: 'flow_log', dev: 'fw1', action: 'FORWARD', proto: 'tcp', dport: 443 },
          { type: 'flow_log', dev: 'fw1', action: 'DENY', proto: 'tcp', dport: 3306 }
        ],
        solution: [
          ['fw1', 'enable'], ['fw1', 'configure terminal'],
          ['fw1', 'ip access-list extended DMZ-TO-CORE'],
          ['fw1', '10 permit tcp 10.120.2.0 0.0.0.255 host 10.120.1.10 eq 443'],
          ['fw1', '20 deny ip any any'], ['fw1', 'exit'],
          ['fw1', 'interface eth1'], ['fw1', 'ip access-group DMZ-TO-CORE in'], ['fw1', 'end'],
          ['lan1', 'ping web01 -p tcp --dport 443'],
          ['web01', 'ping core_db -p tcp --dport 3306'],
          ['fw1', 'show flows']
        ]
      },

      // === 6.0 Intrusion Prevention (IPS) (9%) ===
      {
        id: 'ccna-sec-ips-smb-telnet-inline',
        track: TRACK,
        chapter: 'Hands-on defence lab · 6.0 Intrusion Prevention (IPS)',
        domain: '6.0 Intrusion Prevention (IPS)',
        opsDomain: '4.0 IPS, Content & Incident Visibility',
        title: 'Switch inline sensor to IPS mode & drop SMB/Telnet exploit traffic',
        story: 'NGIPS Deployment Finding: perimeter sensor `snort1` was left running in passive `ids` mode with zero active drop signatures, allowing EternalBlue/SMB (`445`) and Telnet (`23`) probes straight into application server `app`.',
        objective: 'Add Snort drop signatures SID `1000445` (`tcp 445`) and SID `1000023` (`tcp 23`), validate with `snort test`, switch to active `snort mode ips`, and verify SMB/Telnet fail while HTTPS (`443`) passes.',
        ticket: {
          id: 'CCNA-SEC-021',
          from: 'SOC Intrusion Defense · NGIPS',
          priority: 'P1',
          symptom: 'Inline IPS appliance alerts passively without preventing exploit payloads on TCP/445 and TCP/23.'
        },
        diagnose: {
          q: 'What is the operational difference between running an inline sensor in IDS mode versus IPS mode?',
          options: [
            'IDS mode inspects and alerts passively without blocking frames; IPS mode actively drops matched exploit packets inline',
            'IDS mode blocks every TCP/443 session by default',
            'IPS mode turns off signature matching on TCP ports'
          ],
          answer: 0,
          because: 'IPS provides active inline prevention (dropping malicious traffic), whereas IDS provides out-of-band or non-blocking visibility and alerting.'
        },
        console: 'snort1',
        hints: [
          'Check `show snort status` and `show snort rules` on `snort1`.',
          'Run `snort rule add 1000445 tcp 445 drop SMB Lateral Exploit` and `snort rule add 1000023 tcp 23 drop Cleartext Telnet Exploit`.',
          'Run `snort mode ips` and `snort test`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.130.1.10', 24, '10.130.1.1'),
            app: SRV('app', '10.130.2.10', 24, '10.130.2.1', { 443: 'https', 445: 'smb', 23: 'telnet' }),
            snort1: {
              id: 'snort1',
              kind: 'router',
              brand: 'snort3',
              displayType: 'Snort 3 IDS/IPS',
              ifaces: { eth0: iface('10.130.1.1', 24), eth1: iface('10.130.2.1', 24) },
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
          { type: 'not_reachable', a: 'h1', b: 'app', proto: 'tcp', dport: 445 },
          { type: 'not_reachable', a: 'h1', b: 'app', proto: 'tcp', dport: 23 },
          { type: 'reachable', a: 'h1', b: 'app', proto: 'tcp', dport: 443 }
        ],
        solution: [
          ['snort1', 'snort rule add 1000445 tcp 445 drop SMB Lateral Exploit'],
          ['snort1', 'snort rule add 1000023 tcp 23 drop Cleartext Telnet Exploit'],
          ['snort1', 'snort mode ips'],
          ['snort1', 'snort test'],
          ['h1', 'ping app -p tcp --dport 443']
        ]
      },

      {
        id: 'ccna-sec-ips-false-positive-tuning',
        track: TRACK,
        chapter: 'Hands-on defence lab · 6.0 Intrusion Prevention (IPS)',
        domain: '6.0 Intrusion Prevention (IPS)',
        opsDomain: '4.0 IPS, Content & Incident Visibility',
        title: 'Tune out Snort false-positive outage while keeping SQLi/80 blocked',
        story: 'Real-World Signature Outage Postmortem: an emergency rule push installed broad signature SID `1000443` (`tcp 443 drop`), severing all production HTTPS API traffic, while HTTP (`80`) exploit traffic remained unblocked.',
        objective: 'Delete false-positive rule SID `1000443` on `snort1`, add surgical drop signature SID `1000080` (`tcp 80`), verify `snort mode ips` + `snort test`, and confirm HTTPS reaches `srv` while HTTP/80 drops.',
        ticket: {
          id: 'CCNA-SEC-022',
          from: 'SOC Signature Tuning · P1 Outage',
          priority: 'P1',
          symptom: 'Production HTTPS calls drop on inline Snort sensor with high sid:1000443 block counts.'
        },
        diagnose: {
          q: 'How should IPS operators resolve a false-positive signature dropping legitimate application traffic without sacrificing threat defense?',
          options: [
            'Delete or tune the specific offending false-positive SID while keeping inline IPS mode and valid exploit drop rules active',
            'Power off or set the inline sensor to bypass globally',
            'Delete all firewall ACLs on upstream routers'
          ],
          answer: 0,
          because: 'Targeted signature tuning eliminates false-positive outages quickly while preserving inline IPS enforcement against actual threats.'
        },
        console: 'snort1',
        hints: [
          'Inspect `show snort rules` and `show snort stats` on `snort1`.',
          'Run `snort rule delete 1000443` and `snort rule add 1000080 tcp 80 drop HTTP SQLi Exploit`.'
        ],
        build: () => ({
          devices: {
            h1: H('h1', '10.135.1.10', 24, '10.135.1.1'),
            srv: SRV('srv', '10.135.2.10', 24, '10.135.2.1', { 443: 'https', 80: 'http' }),
            snort1: {
              id: 'snort1',
              kind: 'router',
              brand: 'snort3',
              displayType: 'Snort 3 IDS/IPS',
              ifaces: { eth0: iface('10.135.1.1', 24), eth1: iface('10.135.2.1', 24) },
              routes: [],
              acls: [],
              snort3: {
                enabled: true, mode: 'ips',
                rules: [{ sid: 1000443, proto: 'tcp', dport: 443, action: 'drop', msg: 'Broad TLS false positive', enabled: true, hits: 18 }],
                alerts: [], stats: { inspected: 18, matched: 18, blocked: 18 }
              }
            }
          },
          links: [
            L('h1', 'eth0', 'snort1', 'eth0'),
            L('snort1', 'eth1', 'srv', 'eth0')
          ]
        }),
        success: [
          { type: 'reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 443 },
          { type: 'not_reachable', a: 'h1', b: 'srv', proto: 'tcp', dport: 80 }
        ],
        solution: [
          ['snort1', 'snort rule delete 1000443'],
          ['snort1', 'snort rule add 1000080 tcp 80 drop HTTP SQLi Exploit'],
          ['snort1', 'snort mode ips'],
          ['snort1', 'snort test'],
          ['h1', 'ping srv -p tcp --dport 443']
        ]
      },

      // === 7.0 Content and Endpoint Security (12%) ===
      {
        id: 'ccna-sec-dns-hijack-content-security',
        track: TRACK,
        chapter: 'Hands-on defence lab · 7.0 Content and Endpoint Security',
        domain: '7.0 Content and Endpoint Security',
        opsDomain: '4.0 IPS, Content & Incident Visibility',
        title: 'Contain unauthorized DNS resolver & enforce Umbrella/DNS security',
        story: 'Real-World Threat Postmortem ("Resolver Tampering"): workstation `h1` was re-pointed to rogue DNS server `10.77.99.53` to bypass domain filtering, while `r1` lacked egress controls blocking unauthorized UDP/53 resolvers.',
        objective: 'Restore `h1` DNS resolver to content-security server `10.77.2.53`, apply `DNS-CONTENT` inbound on `r1 eth0` denying rogue UDP/53 to `10.77.99.53` while allowing `10.77.2.53:53` and `web01:443`, and verify clean resolution + web access.',
        ticket: {
          id: 'CCNA-SEC-023',
          from: 'Web & DNS Content Security',
          priority: 'P1',
          symptom: 'Endpoint bypasses approved security DNS resolver and queries unmonitored decoy server.'
        },
        diagnose: {
          q: 'Why must DNS content-security deployments block outbound port 53 to unapproved external DNS servers at the network edge?',
          options: [
            'If clients or malware can reach arbitrary UDP/53 resolvers directly, they bypass DNS-layer phishing and C2 domain filtering',
            'Firewall ACLs block HTTPS automatically when port 53 is restricted',
            'Rogue DNS servers fix internal hostname lookups'
          ],
          answer: 0,
          because: 'Pair endpoint DNS security pointing at the approved resolver with egress ACL enforcement rejecting rogue UDP/TCP 53 destinations.'
        },
        console: 'h1',
        hints: [
          'Check `resolvectl status` on `h1` and `show access-lists` on `r1`.',
          'On `h1`: run `resolvectl dns eth0 10.77.2.53`.',
          'On `r1`: create `DNS-CONTENT` on `eth0` in denying `udp any host 10.77.99.53 eq 53` and allowing `10.77.2.53:53` + `10.77.2.10:443`.'
        ],
        build: () => ({
          devices: {
            h1: Object.assign(H('h1', '10.77.1.10', 24, '10.77.1.1'), { resolver: ip('10.77.99.53') }),
            dnsSec: Object.assign(SRV('dnsSec', '10.77.2.53', 24, '10.77.2.1', { 53: 'dns' }), {
              dns: { 'safe.corp.local': ip('10.77.2.10') }
            }),
            web01: SRV('web01', '10.77.2.10', 24, '10.77.2.1', { 443: 'https' }),
            rogueDns: SRV('rogueDns', '10.77.99.53', 24, '10.77.2.1', { 53: 'dns' }),
            r1: R('r1', 'router', { eth0: iface('10.77.1.1', 24), eth1: iface('10.77.2.1', 24) }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }, { n: 'p4' }])
          },
          links: [
            L('h1', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('dnsSec', 'eth0', 'sw2', 'p1'), L('web01', 'eth0', 'sw2', 'p2'), L('rogueDns', 'eth0', 'sw2', 'p3'), L('r1', 'eth1', 'sw2', 'p4')
          ]
        }),
        success: [
          { type: 'resolves', dev: 'h1', name: 'safe.corp.local', ip: '10.77.2.10' },
          { type: 'reachable', a: 'h1', b: 'web01', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'h1', dst: '10.77.99.53', proto: 'udp', dport: 53 }
        ],
        solution: [
          ['h1', 'resolvectl dns eth0 10.77.2.53'],
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended DNS-CONTENT'],
          ['r1', '10 deny udp any host 10.77.99.53 eq 53'],
          ['r1', '20 permit udp 10.77.1.0 0.0.0.255 host 10.77.2.53 eq 53'],
          ['r1', '30 permit tcp 10.77.1.0 0.0.0.255 host 10.77.2.10 eq 443'],
          ['r1', '40 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group DNS-CONTENT in'], ['r1', 'end'],
          ['h1', 'ping web01 -p tcp --dport 443']
        ]
      },

      {
        id: 'ccna-sec-endpoint-swg-egress-dlp',
        track: TRACK,
        chapter: 'Hands-on defence lab · 7.0 Content and Endpoint Security',
        domain: '7.0 Content and Endpoint Security',
        opsDomain: '4.0 IPS, Content & Incident Visibility',
        title: 'Block endpoint plaintext HTTP & direct RDP exfiltration; steer via SWG',
        story: 'Content & Endpoint Exfiltration Finding: infected endpoint `ep01` attempted direct uninspected RDP (`3389`) and cleartext HTTP (`80`) exfiltration instead of encrypted HTTPS (`443`) through Secure Web Gateway `swg01`, with no SIEM audit trail configured on `r1`.',
        objective: 'Deploy `SWG-CONTENT` inbound on `r1 eth0` permitting `ep01` (`10.88.1.0/24`) HTTPS (`443`) to `swg01` (`10.88.2.10`) while denying HTTP (`80`) and RDP (`3389`), configure `logging host 10.88.2.50` (`informational`), and confirm `FORWARD`/`DENY` evidence.',
        ticket: {
          id: 'CCNA-SEC-024',
          from: 'Endpoint & Web Security · DLP / SWG',
          priority: 'P1',
          symptom: 'Endpoints bypass Secure Web Gateway on plaintext HTTP/80 and direct RDP/3389 without SIEM alerts.'
        },
        diagnose: {
          q: 'Why must endpoints be forced through an encrypted Web Security proxy (SWG) with plaintext HTTP/80 and direct RDP/3389 blocked?',
          options: [
            'Routing web traffic exclusively through HTTPS/SWG enables DLP and malware inspection while eliminating unencrypted and direct lateral bypasses',
            'Direct RDP/3389 encrypts browser payloads through the SWG',
            'Syslog replaces the need for content filtering policies'
          ],
          answer: 0,
          because: 'Content and endpoint security removes uninspected direct egress paths so web sessions pass through malware/DLP scanning and flow/syslog auditing.'
        },
        console: 'r1',
        hints: [
          'On `r1`: create `SWG-CONTENT` permitting `10.88.1.0/24` to `10.88.2.10 eq 443`, denying TCP/80 and TCP/3389 (`deny ip any any`), and apply `in` on `eth0`.',
          'Add `logging host 10.88.2.50` and `logging trap informational` on `r1`.',
          'Generate traffic from `ep01`: `ping swg01 -p tcp --dport 443` and `ping extRdp -p tcp --dport 3389`.'
        ],
        build: () => ({
          devices: {
            ep01: H('ep01', '10.88.1.10', 24, '10.88.1.1'),
            swg01: SRV('swg01', '10.88.2.10', 24, '10.88.2.1', { 443: 'https', 80: 'http' }),
            extRdp: SRV('extRdp', '198.51.100.88', 24, '10.88.2.1', { 3389: 'rdp' }),
            siem: Object.assign(SRV('siem', '10.88.2.50', 24, '10.88.2.1', { 514: 'syslog' }), { syslogCollector: true }),
            r1: R('r1', 'router', { eth0: iface('10.88.1.1', 24), eth1: iface('10.88.2.1', 24) }),
            sw1: SW2('sw1'),
            sw2: SW('sw2', [{ n: 'p1' }, { n: 'p2' }, { n: 'p3' }, { n: 'p4' }])
          },
          links: [
            L('ep01', 'eth0', 'sw1', 'p1'), L('r1', 'eth0', 'sw1', 'p2'),
            L('swg01', 'eth0', 'sw2', 'p1'), L('extRdp', 'eth0', 'sw2', 'p2'), L('siem', 'eth0', 'sw2', 'p3'), L('r1', 'eth1', 'sw2', 'p4')
          ]
        }),
        success: [
          { type: 'reachable', a: 'ep01', b: 'swg01', proto: 'tcp', dport: 443 },
          { type: 'acl_blocks', src: 'ep01', dst: '10.88.2.10', proto: 'tcp', dport: 80 },
          { type: 'acl_blocks', src: 'ep01', dst: '198.51.100.88', proto: 'tcp', dport: 3389 },
          { type: 'flow_log', dev: 'r1', action: 'FORWARD', proto: 'tcp', dport: 443 },
          { type: 'flow_log', dev: 'r1', action: 'DENY', proto: 'tcp', dport: 3389 },
          { type: 'syslog_received', collector: 'siem', source: 'r1' }
        ],
        solution: [
          ['r1', 'enable'], ['r1', 'configure terminal'],
          ['r1', 'ip access-list extended SWG-CONTENT'],
          ['r1', '10 permit tcp 10.88.1.0 0.0.0.255 host 10.88.2.10 eq 443'],
          ['r1', '20 deny ip any any'], ['r1', 'exit'],
          ['r1', 'interface eth0'], ['r1', 'ip access-group SWG-CONTENT in'], ['r1', 'exit'],
          ['r1', 'logging host 10.88.2.50'], ['r1', 'logging trap informational'], ['r1', 'end'],
          ['ep01', 'ping swg01 -p tcp --dport 443'],
          ['ep01', 'ping extRdp -p tcp --dport 3389'],
          ['r1', 'show flows']
        ]
      }
    ];

    return { ccnaSecurityChapters };
  }

  global.createCCNASecurityCurriculum = createCCNASecurityCurriculum;

  if (typeof module !== 'undefined' && module.exports) {
    const M = require('./net-model');
    const built = createCCNASecurityCurriculum(M);
    module.exports = { createCCNASecurityCurriculum, ...built };
  }
})(typeof window !== 'undefined' ? window : globalThis);
