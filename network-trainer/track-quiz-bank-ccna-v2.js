(function (global) {
  'use strict';

  // CCNA 200-301 v2.0 delta bank (first test date Feb 3, 2027).
  //
  // The v1.1 bank is re-tagged onto the five v2.0 domains by
  // CCNA_BLUEPRINT.tagCCNAv2Questions, so this file only adds questions for
  // objectives that the v1.1 blueprint never covered, or that v2.0 sharpens
  // into configuration/troubleshooting tasks: cable and interface diagnosis,
  // hypervisors and containers, DHCPv4 relay troubleshooting, trunk and LACP
  // build-outs, PoE/voice/AP edge ports, logs and packet capture, OSPFv3 for
  // IPv6, HSRP/VRRP state, AAA clients, SFTP/SCP, DNS record diagnosis, IPsec
  // modes, storm control and RA guard, and the new AI/operations domain
  // (agentic AI, generative-AI prompts, IaC, SNMP, Ansible, syslog).
  //
  // Each entry keeps the v1.1 `domain` so the v1.1 view still groups correctly,
  // and adds `v2` (target v2.0 domain) plus `objective` (v2.0 objective id).
  const BANK_CCNA_V2 = [
    // ---- 1.0 Network Infrastructure and Connectivity -------------------------
    {
      id: 'q-ccna2-01',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.1',
      topic: 'Interface Errors',
      command: 'show interfaces',
      difficulty: 'exam',
      q: 'A switch port reports the counters below. Users on that port see slow transfers and frequent retransmissions. What is the most likely cause?',
      code: 'GigabitEthernet0/1 is up, line protocol is up\n  MTU 1500 bytes, BW 1000000 Kbit/sec\n  5 minute input rate 21000 bits/sec, 0 packets/sec\n     1821 input errors, 1794 CRC, 0 frame, 27 overrun, 0 ignored\n     0 output errors, 12 collisions, 3 late collisions',
      options: [
        'A duplex mismatch between the switch port and the attached host',
        'An incorrect default gateway configured on the attached host',
        'A spanning-tree topology change forcing the port into blocking',
        'A missing `switchport trunk allowed vlan` statement for the access VLAN'
      ],
      answer: 0,
      because: 'Rising `CRC`/`input errors` combined with `late collisions` on an up/up port is the classic signature of a duplex mismatch: one side runs half duplex while the other runs full duplex. Address faults, STP blocking and VLAN pruning would not produce physical-layer CRC errors.'
    },
    {
      id: 'q-ccna2-02',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.1',
      topic: 'Cable Distance Limits',
      command: 'show interfaces status',
      difficulty: 'core',
      q: 'A 130-metre Cat 5e copper run between an access switch and a workgroup switch is up, but negotiates 100 Mb/s with heavy FCS errors. What is the correct fix?',
      options: [
        'Replace the run with fibre or insert a switch to keep each copper segment within 100 m',
        'Force both ends to 1000 Mb/s full duplex with `speed 1000` and `duplex full`',
        'Add `switchport nonegotiate` so the link stops negotiating speed',
        'Increase the MTU on both interfaces to 9000 to absorb the errors'
      ],
      answer: 0,
      because: 'Copper Ethernet (Cat 5e/6) is limited to 100 m per segment. Beyond that, attenuation and crosstalk produce FCS/CRC errors and speed fallback. Forcing speed or duplex hides the symptom, and MTU has no effect on a physical-layer distance problem.'
    },
    {
      id: 'q-ccna2-03',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.2',
      topic: 'Hypervisors',
      command: 'Virtualization Concepts',
      difficulty: 'core',
      q: 'Which statement correctly distinguishes a Type 1 hypervisor from a Type 2 hypervisor?',
      options: [
        'Type 1 runs directly on the hardware as the host OS; Type 2 runs as an application on top of a general-purpose OS',
        'Type 1 only supports containers; Type 2 only supports virtual machines',
        'Type 2 runs directly on the hardware and is required for vSwitch trunking',
        'Type 1 hypervisors cannot present virtual switches to guest machines'
      ],
      answer: 0,
      because: 'A Type 1 (bare-metal) hypervisor such as ESXi or Hyper-V installs on the hardware itself, while a Type 2 hypervisor such as VirtualBox or VMware Workstation runs as a process inside a desktop OS. Both types present virtual NICs and virtual switches to guests.'
    },
    {
      id: 'q-ccna2-04',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.2',
      topic: 'Containers vs VMs',
      command: 'Virtualization Concepts',
      difficulty: 'core',
      q: 'What is the key architectural difference between a container and a virtual machine?',
      options: [
        'Containers share the host kernel and isolate only the application filesystem and processes, so they start faster and use less memory',
        'Containers each run a full guest OS, which is why they need more RAM than virtual machines',
        'Containers require a Type 2 hypervisor, while virtual machines require a Type 1 hypervisor',
        'Containers cannot be attached to a VLAN because they have no network namespace'
      ],
      answer: 0,
      because: 'Containers package the application plus its dependencies and share the host kernel through namespaces and cgroups, which keeps them lightweight and fast to start. A virtual machine includes an entire guest OS and is therefore heavier. Containers do have network namespaces and can be attached to bridges or VLANs.'
    },
    {
      id: 'q-ccna2-05',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.2',
      topic: 'Virtual Switch Trunking',
      command: 'Virtualization Networking',
      difficulty: 'exam',
      q: 'A virtualization host has one physical NIC connected to a switch access port in VLAN 10. Two VMs on that host must sit in VLAN 10 and VLAN 20 respectively. What must change?',
      options: [
        'Configure the physical switch port as an 802.1Q trunk and tag the VM port groups with VLAN 10 and VLAN 20',
        'Assign both VMs to the same port group and use a secondary IP address for VLAN 20',
        'Enable `switchport mode access` with `switchport access vlan 20` and leave the VMs untagged',
        'Add a second default gateway inside each guest operating system'
      ],
      answer: 0,
      because: 'One physical NIC carrying multiple VLANs requires an 802.1Q trunk to the upstream switch, with the virtual switch tagging each port group with its VLAN ID. An access port can only carry a single VLAN, and secondary IP addresses do not create Layer 2 separation.'
    },
    {
      id: 'q-ccna2-06',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.3',
      topic: 'IPv4 Address Troubleshooting',
      command: 'ipconfig /all',
      difficulty: 'core',
      q: 'A Windows workstation reports the output below. It can reach other hosts on the same switch but nothing beyond the router. What is the fault?',
      code: 'IPv4 Address . . . . . . . . . . : 169.254.31.44\nSubnet Mask  . . . . . . . . . . : 255.255.0.0\nDefault Gateway . . . . . . . . . : 10.10.10.1',
      options: [
        'The workstation did not receive a DHCP lease and self-assigned an APIPA address that does not match the subnet of its default gateway',
        'The default gateway is missing from the configuration and must be added manually',
        'The subnet mask is too large and must be changed to 255.255.255.0',
        'The workstation has a duplicate IP address conflict with the router'
      ],
      answer: 0,
      because: '`169.254.0.0/16` is the link-local APIPA range Windows uses when DHCP fails. Because the address is not in the `10.10.10.0` subnet of the gateway, off-net traffic has no usable path. The fix is to restore DHCP reachability (VLAN, relay, or pool) rather than to add a gateway.'
    },
    {
      id: 'q-ccna2-07',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.3',
      topic: 'Duplicate IP Address',
      command: 'show ip arp',
      difficulty: 'exam',
      q: 'Two hosts intermittently lose connectivity, and the router logs show the same IP address learned with two different MAC addresses. What is the cause and the quickest confirmation?',
      options: [
        'A duplicate static IP address; confirm with `show ip arp` and look for the same IP with a changing MAC',
        'A broadcast storm; confirm with `show spanning-tree` blocked port count',
        'A DHCP relay misconfiguration; confirm with `show ip helper-address`',
        'An MTU mismatch on the uplink; confirm with `show interfaces | include MTU`'
      ],
      answer: 0,
      because: 'When two devices claim one IPv4 address, the ARP entry for that address flaps between their MACs, producing intermittent connectivity. `show ip arp` reveals the same IP resolving to different MACs over time; exclude static addresses from the DHCP pool to prevent recurrence.'
    },
    {
      id: 'q-ccna2-08',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.3',
      topic: 'Gateway Subnet Mismatch',
      command: 'IPv4 Addressing',
      difficulty: 'exam',
      q: 'A host is configured with `192.168.10.130/26` and default gateway `192.168.10.65`. Local pings succeed but every remote destination fails. Why?',
      options: [
        'The gateway is outside the host subnet: `192.168.10.130/26` spans `.128-.191`, so `.65` is unreachable without ARP',
        'The host mask is invalid because /26 is not allowed on host operating systems',
        'The gateway address must always be the first usable address of the major network',
        'The host needs a secondary IP address in the `192.168.10.64/26` range instead of a gateway'
      ],
      answer: 0,
      because: 'With `/26` the fourth octet blocks are `.0`, `.64`, `.128`, `.192`, so `192.168.10.130` lives in `.128-.191`. The configured gateway `.65` belongs to the `.64-.127` subnet and is not on-link, so the host cannot ARP for it. Either move the host into the gateway subnet or correct the mask.'
    },
    {
      id: 'q-ccna2-09',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.4',
      topic: 'Modified EUI-64',
      command: 'IPv6 Addressing',
      difficulty: 'exam',
      q: 'Using modified EUI-64 with the interface MAC `00:1A:2B:3C:4D:5E` and prefix `2001:DB8:10:1::/64`, which address is generated?',
      options: [
        '`2001:DB8:10:1:21A:2BFF:FE3C:4D5E`',
        '`2001:DB8:10:1:001A:2B3C:4D5E:0000`',
        '`2001:DB8:10:1:FF1A:2B3C:4D5E:0001`',
        '`2001:DB8:10:1:001A:2BFF:FE3C:4D5E`'
      ],
      answer: 0,
      because: 'Modified EUI-64 inserts `FFFE` in the middle of the MAC and flips the universal/local bit of the first byte: `00` becomes `02`. That yields `021A:2BFF:FE3C:4D5E`, giving `2001:DB8:10:1:21A:2BFF:FE3C:4D5E` (leading zero dropped).'
    },
    {
      id: 'q-ccna2-10',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.4',
      topic: 'IPv6 Prefix Sizing',
      command: 'IPv6 Addressing',
      difficulty: 'exam',
      q: 'A LAN is numbered `2001:DB8:20:7::/80`. Hosts receive addresses manually but SLAAC and neighbour discovery behave unpredictably. What is wrong?',
      options: [
        'SLAAC requires a /64 prefix; the /80 leaves too few host bits for an interface identifier and breaks autoconfiguration',
        'IPv6 requires /48 on every LAN segment, so the prefix must be shortened to /48',
        'The prefix length is irrelevant because IPv6 hosts always use DHCPv6 for addressing',
        'The address is invalid because `2001:DB8::/32` is reserved for documentation'
      ],
      answer: 0,
      because: 'Stateless address autoconfiguration is defined for a 64-bit interface identifier, so a LAN prefix longer than /64 (here /80) leaves only 48 host bits and breaks SLAAC/ND expectations. `2001:DB8::/32` is indeed the documentation range, which makes the example a lab prefix but is not the operational fault described.'
    },
    {
      id: 'q-ccna2-11',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.5',
      topic: 'Wireless Channels',
      command: 'Wireless Principles',
      difficulty: 'core',
      q: 'Which 2.4 GHz channel plan provides non-overlapping 20 MHz channels in a North American deployment?',
      options: [
        'Channels 1, 6 and 11',
        'Channels 1, 2 and 3',
        'Channels 4, 8 and 12',
        'Channels 36, 40 and 44'
      ],
      answer: 0,
      because: 'In the 2.4 GHz band each 20 MHz channel overlaps its neighbours; `1`, `6` and `11` are the only three that do not overlap. Channels 36-44 are 5 GHz, and adjacent channels such as 1/2/3 interfere with each other.'
    },
    {
      id: 'q-ccna2-12',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.5',
      topic: 'RF Interference',
      command: 'Wireless Principles',
      difficulty: 'core',
      q: 'Users near a break room report poor Wi-Fi only during lunch, with retries and low data rates but no authentication failures. What is the most likely cause?',
      options: [
        'Non-Wi-Fi interference in the 2.4 GHz band from microwave ovens and other appliances',
        'A WPA2 pre-shared key mismatch between the clients and the access point',
        'A RADIUS server outage causing 802.1X reauthentication loops',
        'A wrong VLAN assignment on the access point switch port'
      ],
      answer: 0,
      because: 'Microwave ovens and similar appliances radiate in the 2.4 GHz ISM band and raise the noise floor, producing retries and lower rates while authentication stays successful. Key mismatches, RADIUS failures and VLAN errors would prevent association or addressing instead.'
    },
    {
      id: 'q-ccna2-13',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.5',
      topic: 'Wireless Security Parameters',
      command: 'Wireless Principles',
      difficulty: 'exam',
      q: 'After the WLAN was moved from WPA2-PSK to WPA3-SAE, several older laptops repeatedly fail to associate while phones connect normally. What is the cause?',
      options: [
        'The older clients do not support SAE, so the security parameter mismatch prevents association',
        'The access point has exhausted its DHCP pool, so association fails at Layer 3',
        'The SSID is hidden, and only phones support hidden SSIDs',
        'WPA3 requires 802.1Q trunking on the client-facing port'
      ],
      answer: 0,
      because: 'Association requires both sides to agree on the security parameters. Clients that lack SAE support cannot complete the WPA3 handshake and retry indefinitely. DHCP problems appear after association, not during it, and hidden SSIDs are supported by all modern clients.'
    },
    {
      id: 'q-ccna2-14',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.6',
      topic: 'Client IP Renewal by OS',
      command: 'Client Troubleshooting',
      difficulty: 'core',
      q: 'A help-desk script must renew a DHCP lease on Windows, macOS and Linux clients. Which command set is correct?',
      options: [
        'Windows `ipconfig /release` then `ipconfig /renew`; macOS `sudo ipconfig set en0 DHCP`; Linux `sudo dhclient -r eth0` then `sudo dhclient eth0`',
        'Windows `dhclient -r`; macOS `ipconfig /release`; Linux `ifconfig en0 DHCP`',
        'Windows `ipconfig /flushdns`; macOS `networksetup -renew`; Linux `ip addr flush dev eth0`',
        'Windows `netsh renew`; macOS `dhcpclient -n en0`; Linux `systemctl restart dhcpd`'
      ],
      answer: 0,
      because: 'Windows uses `ipconfig /release` and `/renew`, macOS uses `ipconfig set <interface> DHCP`, and Linux distributions use a DHCP client such as `dhclient` (or `nmcli`). `flushdns` only clears the resolver cache and flushing addresses does not request a new lease.'
    },
    {
      id: 'q-ccna2-15',
      domain: '1.0 Network Fundamentals',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.6',
      topic: 'Wireless Client Connectivity',
      command: 'Wireless Troubleshooting',
      difficulty: 'exam',
      q: 'Wireless clients associate successfully and receive an address in the guest subnet, but cannot reach the default gateway, while the same clients work on the corporate SSID. What should you check first?',
      options: [
        'The VLAN mapping and trunk allowed list between the access point or controller and the upstream switch',
        'The 2.4 GHz channel width configured on the access point radio',
        'The WPA2 key on the corporate SSID',
        'The DHCP lease time configured on the guest pool'
      ],
      answer: 0,
      because: 'Association and DHCP succeeded, so the failure is on the data path: the guest SSID VLAN must be mapped on the AP/controller and permitted on the trunk to the switch. Channel width and key configuration affect the air or authentication, and lease time does not break forwarding once an address is held.'
    },
    {
      id: 'q-ccna2-16',
      domain: '4.0 IP Services',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.7',
      topic: 'DHCP Relay',
      command: 'ip helper-address',
      difficulty: 'exam',
      q: 'Clients in VLAN 30 (`10.30.0.0/24`) never obtain a lease, while clients in VLAN 10 use the same central DHCP server successfully. `show ip interface vlan30` shows no helper address. What is the fix?',
      options: [
        'Add `ip helper-address 10.10.10.50` on interface `Vlan30` so DISCOVER broadcasts are forwarded to the server',
        'Add `ip helper-address 10.10.10.50` on the DHCP server interface instead of on `Vlan30`',
        'Configure `ip dhcp relay information option` on the client PCs',
        'Change the DHCP pool to use a /16 mask so broadcasts reach the server'
      ],
      answer: 0,
      because: 'Routers drop broadcasts, so a client DISCOVER for a server on another subnet needs `ip helper-address` on the client-facing SVI. The relay stamps the gateway address (giaddr) so the server can pick the right pool. The command belongs on the client gateway, not on the server side, and option 82 is a server-side policy control.'
    },
    {
      id: 'q-ccna2-17',
      domain: '4.0 IP Services',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.7',
      topic: 'DHCP Pool Exhaustion',
      command: 'show ip dhcp pool',
      difficulty: 'exam',
      q: 'New users in a /24 office VLAN receive APIPA addresses at the start of each day, while existing users keep working. Which output confirms pool exhaustion?',
      options: [
        '`show ip dhcp pool` reports `Leased Addresses` near the total pool size and `show ip dhcp binding` lists the full range as leased',
        '`show ip dhcp conflict` lists the server address as conflicting',
        '`show ip interface vlan10` reports the helper address as unreachable',
        '`show running-config | include excluded-address` shows no exclusions'
      ],
      answer: 0,
      because: 'Exhaustion shows up as the leased count approaching the pool size with every address bound, and clients fall back to APIPA. Conflicts and missing relay addresses produce different symptoms (duplicate-IP logging or no DISCOVER reaching the server at all).'
    },
    {
      id: 'q-ccna2-18',
      domain: '4.0 IP Services',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.7',
      topic: 'DHCP Options',
      command: 'show ip dhcp pool',
      difficulty: 'exam',
      q: 'Clients in VLAN 40 get a valid address and can ping each other, but cannot reach the internet, and `ipconfig /all` shows the default gateway as the VLAN 40 router address of another site. What is wrong?',
      options: [
        'The DHCP pool has the wrong `default-router` value; correct it and renew client leases',
        'The DHCP pool is missing `network` and `mask` statements',
        'The clients need a static ARP entry for the gateway',
        'The DHCP server must be in the same VLAN as the clients'
      ],
      answer: 0,
      because: 'The `default-router` option supplies option 3 to clients. If it points at another subnet, hosts cannot reach their gateway even though addressing works. A missing `network` statement would prevent the pool from serving leases at all, and DHCP relay is designed for servers in another VLAN.'
    },
    {
      id: 'q-ccna2-19',
      domain: '4.0 IP Services',
      v2: '1.0 Network Infrastructure and Connectivity',
      objective: '1.7',
      topic: 'DHCP Conflict Detection',
      command: 'show ip dhcp conflict',
      difficulty: 'core',
      q: 'A printer with a static address keeps losing connectivity each morning, and the DHCP server logs conflicts. What is the correct remediation?',
      options: [
        'Exclude the printer address from the pool with `ip dhcp excluded-address` and clear the conflict',
        'Convert the printer to DHCP so the server manages the address',
        'Increase the DHCP lease duration so the address is reused less often',
        'Disable DHCP snooping on the printer switch port'
      ],
      answer: 0,
      because: 'The server offered an address that a statically configured device already uses. Excluding the static range keeps the server from handing it out, and `clear ip dhcp conflict *` resets the detection table. Longer leases would make the collision more likely, not less.'
    },

    // ---- 2.0 Switching and Network Access ------------------------------------
    {
      id: 'q-ccna2-20',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.1',
      topic: '802.1Q Trunk Configuration',
      command: 'switchport mode trunk',
      difficulty: 'core',
      q: 'Which command set correctly builds an 802.1Q trunk that carries only VLANs 10, 20 and 99 between two switches?',
      options: [
        '`switchport trunk encapsulation dot1q`, `switchport mode trunk`, `switchport trunk allowed vlan 10,20,99`',
        '`switchport mode access`, `switchport access vlan 10,20,99`',
        '`switchport mode trunk`, `switchport trunk native vlan 10,20,99`',
        '`switchport trunk allowed vlan all`, `switchport mode dynamic desirable`'
      ],
      answer: 0,
      because: 'A trunk needs an encapsulation (`dot1q` on platforms that require it), `switchport mode trunk`, and an allowed VLAN list. `switchport access vlan` accepts a single VLAN, the native VLAN takes one untagged VLAN, and `allowed vlan all` defeats the requirement to restrict the list.'
    },
    {
      id: 'q-ccna2-21',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.1',
      topic: 'LACP EtherChannel',
      command: 'channel-group',
      difficulty: 'exam',
      q: 'Two switches must form a Layer 2 EtherChannel using LACP. Which configuration is correct on both sides?',
      options: [
        '`interface range gi1/0/1-2` then `channel-group 1 mode active` on each switch',
        '`channel-group 1 mode on` on one switch and `channel-group 1 mode active` on the other',
        '`channel-group 1 mode desirable` on both switches',
        '`channel-group 1 mode auto` on both switches'
      ],
      answer: 0,
      because: 'LACP uses `active` or `passive`; `active` on both sides forms the bundle. `desirable` and `auto` are PAgP keywords, and `on` disables negotiation, so mixing `on` with `active` leaves the port channel down.'
    },
    {
      id: 'q-ccna2-22',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.1',
      topic: 'SVI Configuration',
      command: 'interface vlan',
      difficulty: 'exam',
      q: 'An SVI for VLAN 50 is configured with an IP address but stays `down/down`. VLAN 50 exists in the database. What else is required?',
      options: [
        'At least one Layer 2 port carrying VLAN 50 (access or trunk) must be up and forwarding, and the SVI must not be administratively shut down',
        'The SVI must be converted to a routed port with `no switchport`',
        'A `switchport trunk allowed vlan 50` statement must be added to the SVI',
        'The SVI requires an 802.1Q encapsulation command'
      ],
      answer: 0,
      because: 'An SVI is up only when the VLAN exists in the database and at least one port in that VLAN is up, and when the interface itself is not shut down. `no switchport` applies to physical ports, SVIs cannot carry trunk commands, and SVIs have no encapsulation setting.'
    },
    {
      id: 'q-ccna2-23',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.1',
      topic: 'Routed Port',
      command: 'no switchport',
      difficulty: 'exam',
      q: 'A Layer 3 switch port must connect to a router as a point-to-point `/30` link. Which command makes the physical port routable?',
      options: [
        '`no switchport` followed by `ip address 10.0.0.1 255.255.255.252` and `no shutdown`',
        '`switchport mode trunk` followed by `ip address 10.0.0.1 255.255.255.252`',
        '`switchport access vlan 30` followed by `ip address 10.0.0.1 255.255.255.252`',
        '`interface vlan 30` followed by `ip address 10.0.0.1 255.255.255.252`'
      ],
      answer: 0,
      because: '`no switchport` converts a switch port into a routed port that accepts an IP address directly. Trunk and access modes remain Layer 2, and an SVI would address a VLAN rather than the point-to-point link.'
    },
    {
      id: 'q-ccna2-24',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.2',
      topic: 'Voice VLAN',
      command: 'switchport voice vlan',
      difficulty: 'core',
      q: 'An IP phone is daisy-chained to a PC on one switch port. Data must use VLAN 10 and phone traffic VLAN 20, with the phone tagging its own frames. Which configuration achieves this?',
      options: [
        '`switchport mode access`, `switchport access vlan 10`, `switchport voice vlan 20`',
        '`switchport mode access`, `switchport access vlan 20`, `switchport voice vlan 10`',
        '`switchport mode trunk`, `switchport trunk allowed vlan 10,20`, no native VLAN change',
        '`switchport mode access`, `switchport access vlan 10`, `switchport voice vlan dot1p`'
      ],
      answer: 0,
      because: 'The data VLAN is the access VLAN and `switchport voice vlan 20` tells the switch to accept 802.1Q-tagged voice frames from the phone while untagged PC frames land in VLAN 10. Reversing the VLANs misplaces the traffic, and a plain trunk would not create the access plus tagged split.'
    },
    {
      id: 'q-ccna2-25',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.2',
      topic: 'PoE',
      command: 'show power inline',
      difficulty: 'exam',
      q: 'A newly installed access point does not power up, and the output below is collected. What is the problem?',
      code: 'SW1# show power inline\nAvailable:370.0(w)  Used:370.0(w)  Remaining:0.0(w)\nInterface  Admin  Oper     Power  Device  Class\nGi1/0/7    auto   off      0.0    n/a     n/a',
      options: [
        'The switch PoE budget is fully allocated, so the port cannot supply power to the AP',
        'The port is administratively shut down with `shutdown`',
        'The AP requires 802.1Q trunking before it will power on',
        'The PoE class of the AP is unsupported and must be set with `power inline never`'
      ],
      answer: 0,
      because: '`Available` equals `Used` with `Remaining:0.0`, so no power is left to allocate and the port shows `Oper off`. Adding PoE capacity, moving the AP to a switch with headroom, or using a power injector resolves it. VLAN configuration and administrative state are separate from PoE allocation.'
    },
    {
      id: 'q-ccna2-26',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.2',
      topic: 'Access Point Modes',
      command: 'AP Deployment Models',
      difficulty: 'core',
      q: 'Which statement describes a lightweight access point compared with an autonomous access point?',
      options: [
        'A lightweight AP depends on a wireless LAN controller for configuration and CAPWAP tunnels, while an autonomous AP is configured locally',
        'A lightweight AP runs a full configuration locally and does not need a controller',
        'An autonomous AP cannot be powered by PoE',
        'A lightweight AP can only serve one SSID and cannot use VLANs'
      ],
      answer: 0,
      because: 'Lightweight APs join a WLC over CAPWAP and receive their SSID, VLAN and radio settings from it, while autonomous APs keep their configuration in local NVRAM. Both can use PoE, and lightweight APs commonly map multiple SSIDs to multiple VLANs.'
    },
    {
      id: 'q-ccna2-27',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.2',
      topic: 'Virtualized Host Port',
      command: 'switchport trunk allowed vlan',
      difficulty: 'exam',
      q: 'A hypervisor host must carry untagged management traffic in VLAN 99 and tagged VM traffic in VLANs 10 and 20 on one NIC. Which switch configuration fits?',
      options: [
        'Trunk with native VLAN 99 and allowed VLANs 10,20,99',
        'Trunk with native VLAN 10 and allowed VLAN 10 only',
        'Access port in VLAN 99 with a secondary IP address for VLANs 10 and 20',
        'Access port in VLAN 10 with `switchport voice vlan 20`'
      ],
      answer: 0,
      because: 'Untagged management traffic must match the trunk native VLAN, and the tagged VM VLANs must be in the allowed list. An access port carries one VLAN, and the voice VLAN feature is for IP phones, not hypervisor trunks.'
    },
    {
      id: 'q-ccna2-28',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.3',
      topic: 'CDP and LLDP',
      command: 'show lldp neighbors detail',
      difficulty: 'exam',
      q: 'Documentation must be validated against a neighbour that is a third-party switch which does not speak CDP. Which command reveals its platform and management address?',
      options: [
        '`show lldp neighbors detail`',
        '`show cdp neighbors detail`',
        '`show mac address-table`',
        '`show spanning-tree summary`'
      ],
      answer: 0,
      because: 'LLDP is the vendor-neutral discovery protocol, so it reports the third-party neighbour platform and management address. CDP is Cisco proprietary, and the MAC address table and STP summary contain no neighbour identity data.'
    },
    {
      id: 'q-ccna2-29',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.4',
      topic: 'Show Logs',
      command: 'show logging',
      difficulty: 'exam',
      q: 'Users on one floor lose connectivity briefly several times an hour. Which evidence best supports a flapping uplink as the cause?',
      options: [
        '`show logging` shows repeating `%LINK-3-UPDOWN` and `%LINEPROTO-5-UPDOWN` messages for the uplink interface',
        '`show logging` shows `%SYS-5-CONFIG_I` messages from the administrator',
        '`show interfaces` shows an increasing output packet count with no errors',
        '`show mac address-table` shows many dynamic entries on access ports'
      ],
      answer: 0,
      because: 'Repeated link up/down and line protocol transitions on the same interface are the direct evidence of a flapping link. Configuration messages, healthy packet counters and a populated MAC table are normal and do not explain periodic outages.'
    },
    {
      id: 'q-ccna2-30',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.4',
      topic: 'Extended Ping',
      command: 'ping (extended)',
      difficulty: 'exam',
      q: 'Which extended ping tests whether a 1500-byte payload survives the path without fragmentation, sourced from the loopback address?',
      options: [
        '`ping` with `Protocol [ip]`, `Target 10.1.1.1`, `Source 10.255.255.1`, `Size 1500`, `DF-bit yes`',
        '`ping 10.1.1.1 repeat 5 size 100`',
        '`ping 10.1.1.1 source loopback0` with default size and no DF-bit',
        '`traceroute 10.1.1.1 probe 3`'
      ],
      answer: 0,
      because: 'Extended ping lets you set the source, payload size and the do-not-fragment bit, which is exactly how you prove an MTU problem on the path. A small default payload or a ping without DF-bit will succeed even when a 1500-byte packet is dropped.'
    },
    {
      id: 'q-ccna2-31',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.4',
      topic: 'Packet Capture',
      command: 'monitor capture',
      difficulty: 'core',
      q: 'You must capture the frames entering a specific switch port for analysis without interrupting forwarding. Which feature is intended for this?',
      options: [
        'A SPAN or `monitor capture` session that copies traffic from the source port to an analysis destination',
        '`debug ip packet` on the switch, because it writes every packet to the log',
        '`show interfaces` counters, which record per-frame headers',
        '`traceroute` from the analysis host, which collects the frames on the way back'
      ],
      answer: 0,
      because: 'SPAN/monitor capture replicates traffic from a source port or VLAN to a capture destination, leaving forwarding untouched. `debug ip packet` is CPU-intensive, interface counters are aggregate statistics, and traceroute only measures the path.'
    },
    {
      id: 'q-ccna2-32',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.5',
      topic: 'STP Root Placement',
      command: 'spanning-tree vlan root primary',
      difficulty: 'exam',
      q: 'Which command set makes a distribution switch the deterministic root for VLAN 10 and provides a backup root on a second switch?',
      options: [
        '`spanning-tree vlan 10 root primary` on the first switch and `spanning-tree vlan 10 root secondary` on the second',
        '`spanning-tree vlan 10 priority 32768` on both switches',
        '`spanning-tree portfast default` on both switches',
        '`spanning-tree vlan 10 root secondary` on both switches'
      ],
      answer: 0,
      because: '`root primary` sets a very low priority (or lowers it further) so the switch wins the election, and `root secondary` sets a priority just above it for backup. Default priority on both leaves the election to the lowest MAC address, and PortFast affects edge ports rather than the root bridge.'
    },
    {
      id: 'q-ccna2-33',
      domain: '2.0 Network Access',
      v2: '2.0 Switching and Network Access',
      objective: '2.5',
      topic: 'STP Guard Features',
      command: 'spanning-tree guard',
      difficulty: 'exam',
      q: 'A port connected to a user workstation receives a superior BPDU. Which feature puts the port in an err-disabled state, and which feature instead blocks the port while keeping it logically active?',
      options: [
        'BPDU guard err-disables the port; root guard moves it to a root-inconsistent blocking state',
        'Root guard err-disables the port; BPDU guard moves it to a root-inconsistent state',
        'Loop guard err-disables the port; BPDU guard blocks it as root-inconsistent',
        'PortFast err-disables the port; loop guard blocks it as alternate'
      ],
      answer: 0,
      because: 'BPDU guard protects PortFast edge ports by shutting them down when any BPDU arrives. Root guard prevents a downstream device from becoming root by placing the port in the root-inconsistent state instead of disabling it. Loop guard acts on ports that stop receiving BPDUs.'
    },

    // ---- 3.0 IP Routing ------------------------------------------------------
    {
      id: 'q-ccna2-34',
      domain: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      objective: '3.1',
      topic: 'Routing Table Selection',
      command: 'show ip route',
      difficulty: 'exam',
      q: 'The routing table below contains three paths to `10.5.0.0/16`. Which one is installed and why?',
      code: 'O    10.5.0.0/16 [110/20] via 10.1.1.2, 00:12:44, GigabitEthernet0/1\nS    10.5.0.0/16 [1/0] via 10.2.2.2\nS    10.5.0.0/16 [250/0] via 10.3.3.3',
      options: [
        'The static route with administrative distance 1, because the lowest AD wins when the prefix and mask match',
        'The OSPF route, because a dynamic protocol always beats a static route',
        'The static route with administrative distance 250, because it is the most recent entry',
        'All three are installed and load-shared because the prefix length is identical'
      ],
      answer: 0,
      because: 'For the same prefix and mask the router installs the path with the lowest administrative distance: static `1` beats OSPF `110` and floating static `250`. Only routes from the same protocol with equal metrics are load-shared.'
    },
    {
      id: 'q-ccna2-35',
      domain: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      objective: '3.2',
      topic: 'Floating Static Route',
      command: 'ip route',
      difficulty: 'exam',
      q: 'A backup internet path must be used only when the primary OSPF default route disappears. Which configuration achieves this?',
      options: [
        '`ip route 0.0.0.0 0.0.0.0 203.0.113.1 250`',
        '`ip route 0.0.0.0 0.0.0.0 203.0.113.1`',
        '`ip route 0.0.0.0 0.0.0.0 203.0.113.1 90`',
        '`ip route 203.0.113.0 255.255.255.0 0.0.0.0`'
      ],
      answer: 0,
      because: 'A floating static default route uses an administrative distance above the dynamic protocol (OSPF is 110), so it stays out of the table until the OSPF default is withdrawn. AD `90` is below OSPF and would pre-empt it, and the last option is a malformed route with a next hop of `0.0.0.0`.'
    },
    {
      id: 'q-ccna2-36',
      domain: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      objective: '3.3',
      topic: 'OSPFv3 Configuration',
      command: 'ipv6 ospf',
      difficulty: 'exam',
      q: 'Which configuration enables OSPFv3 for IPv6 on interface `Gi0/0` in area 0 and gives the process a stable router ID?',
      options: [
        '`ipv6 unicast-routing`, then `interface gi0/0` with `ipv6 ospf 1 area 0`, then `router ospfv3 1` with `router-id 10.0.0.1`',
        '`interface gi0/0` with `ip ospf 1 area 0`, then `router ospf 1` with `router-id 10.0.0.1`',
        '`ipv6 unicast-routing`, then `router ospf 1` with `network 2001:DB8::/64 area 0`',
        '`interface gi0/0` with `ipv6 ospf 1 area 0` only, because OSPFv3 derives a unique router ID automatically'
      ],
      answer: 0,
      because: 'OSPFv3 requires global IPv6 unicast routing, per-interface `ipv6 ospf <process> area <id>`, and a 32-bit router ID that must be set manually when no IPv4 address exists. `ip ospf` is OSPFv2, and OSPFv2 `network` statements do not accept IPv6 prefixes.'
    },
    {
      id: 'q-ccna2-37',
      domain: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      objective: '3.3',
      topic: 'OSPF Broadcast Election',
      command: 'show ip ospf neighbor',
      difficulty: 'exam',
      q: 'On a broadcast segment two routers show neighbour state `2WAY/DROTHER` with each other, while both are `FULL` with a third router. What does this indicate?',
      options: [
        'Neither router is the DR or BDR, which is normal for DROTHER routers on a broadcast segment',
        'The adjacency has failed and OSPF will not converge',
        'The two routers have mismatched hello timers',
        'The router IDs are duplicated, which forces the 2WAY state'
      ],
      answer: 0,
      because: 'On broadcast networks DROTHER routers only form full adjacencies with the DR and BDR; between themselves they stay in 2WAY, which is expected behaviour. Timer mismatches or duplicate router IDs would prevent adjacency formation altogether.'
    },
    {
      id: 'q-ccna2-38',
      domain: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      objective: '3.4',
      topic: 'HSRP State',
      command: 'show standby brief',
      difficulty: 'exam',
      q: 'The output below is captured on the gateway pair. Which statement is true?',
      code: 'R1# show standby brief\n                     P indicates configured to preempt.\nInterface   Grp  Pri P State   Active          Standby         Virtual IP\nGi0/0       10   110 P Active  local           10.0.0.3        10.0.0.1',
      options: [
        'R1 is the active gateway with priority 110 and preemption enabled, and it answers for virtual IP 10.0.0.1',
        'R1 is the standby gateway and will take over only after a manual switchover',
        'R1 is not participating because preemption is enabled',
        'The virtual IP 10.0.0.1 is unreachable because the standby address equals the virtual address'
      ],
      answer: 0,
      because: '`State Active` with `Active local` shows R1 is forwarding for the group; `Pri 110 P` means priority 110 with preempt configured. The standby peer is `10.0.0.3` and the virtual IP is `10.0.0.1`, which are distinct addresses.'
    },
    {
      id: 'q-ccna2-39',
      domain: '3.0 IP Connectivity',
      v2: '3.0 IP Routing',
      objective: '3.4',
      topic: 'VRRP State',
      command: 'show vrrp brief',
      difficulty: 'exam',
      q: 'Which output confirms that a router is the VRRP master for group 20 and identifies the virtual MAC it answers for?',
      options: [
        '`show vrrp brief` shows `State Master` for group 20, and the virtual MAC is `0000.5e00.01` plus the group in hex',
        '`show standby brief` shows `State Active` and virtual MAC `0000.0c07.ac14`',
        '`show vrrp brief` shows `State Backup`, which means the router is forwarding',
        '`show ip arp` shows the virtual IP mapped to the physical interface MAC'
      ],
      answer: 0,
      because: 'VRRP uses master/backup states and the virtual MAC `0000.5e00.01XX` where `XX` is the group in hex (group 20 is `0x14`). `0000.0c07.acXX` is the HSRP virtual MAC, and a backup router does not forward for the group.'
    },

    // ---- 4.0 Network Services and Security -----------------------------------
    {
      id: 'q-ccna2-40',
      domain: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      objective: '4.1',
      topic: 'AAA Client',
      command: 'aaa authentication login',
      difficulty: 'exam',
      q: 'Management access must authenticate against a TACACS+ server with a local fallback. Which configuration is correct?',
      options: [
        '`aaa new-model`, define `tacacs server`, then `aaa authentication login default group tacacs+ local`',
        '`aaa authentication login default local group tacacs+` so local is tried first',
        '`login local` only, because TACACS+ cannot be used for management login',
        '`aaa accounting default group radius` with `login local` on the vty lines'
      ],
      answer: 0,
      because: 'The method list is evaluated left to right, so `group tacacs+ local` tries TACACS+ first and falls back to the local database if the server is unreachable. Reversing the order never consults the server, and accounting does not authenticate users.'
    },
    {
      id: 'q-ccna2-41',
      domain: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      objective: '4.2',
      topic: 'SCP File Transfer',
      command: 'ip scp server enable',
      difficulty: 'exam',
      q: 'A router must accept an inbound SCP upload of a new configuration from an administrator workstation. What is required on the router?',
      options: [
        'AAA authentication with a privilege-15 user plus `ip scp server enable`, since SCP runs over SSH on TCP 22',
        '`ip ftp username` credentials, because SCP is a variant of FTP on TCP 21',
        '`transport input telnet` on the vty lines, because SCP reuses the Telnet session',
        'Nothing, because SCP is enabled by default once an IP address exists'
      ],
      answer: 0,
      because: 'The IOS SCP server depends on the SSH subsystem: it needs local or AAA authentication with privilege 15 and the explicit `ip scp server enable` command, and it listens on TCP 22. FTP uses TCP 20/21 and Telnet is unencrypted and unrelated.'
    },
    {
      id: 'q-ccna2-42',
      domain: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      objective: '4.3',
      topic: 'PAT on IOS XE',
      command: 'ip nat inside source list',
      difficulty: 'exam',
      q: 'Which command set translates the `10.10.10.0/24` inside network to the outside interface address using port overloading?',
      options: [
        '`ip nat inside source list 1 interface gi0/1 overload` with an ACL 1 permitting `10.10.10.0 0.0.0.255`, plus `ip nat inside` and `ip nat outside` on the correct interfaces',
        '`ip nat inside source list 1 pool PUBLIC` without `overload` on the inside interface',
        '`ip nat outside source list 1 interface gi0/1 overload` on the inside interface',
        '`ip nat inside source static 10.10.10.0 203.0.113.1`'
      ],
      answer: 0,
      because: 'PAT requires the `interface ... overload` form (or a pool with `overload`) and the inside/outside designations on the transit interfaces. `ip nat outside source` translates outside-to-inside, and a static NAT maps a single host rather than a subnet.'
    },
    {
      id: 'q-ccna2-43',
      domain: '4.0 IP Services',
      v2: '4.0 Network Services and Security',
      objective: '4.4',
      topic: 'DNS Records',
      command: 'DNS Record Types',
      difficulty: 'core',
      q: 'Which record type must exist so that a reverse lookup of `203.0.113.25` resolves to `www.example.com`?',
      options: [
        'A `PTR` record in the `25.113.0.203.in-addr.arpa` zone',
        'An `A` record mapping `203.0.113.25` to `www.example.com`',
        'A `CNAME` record pointing `203.0.113.25` to `www.example.com`',
        'An `MX` record for the `113.0.203.in-addr.arpa` zone'
      ],
      answer: 0,
      because: 'Reverse DNS uses `PTR` records in the reversed-octet `in-addr.arpa` zone. `A` and `AAAA` map names to addresses (forward), `CNAME` aliases one name to another, and `MX` designates mail exchangers.'
    },
    {
      id: 'q-ccna2-44',
      domain: '5.0 Security Fundamentals',
      v2: '4.0 Network Services and Security',
      objective: '4.5',
      topic: 'IPsec Modes',
      command: 'IPsec VPN Concepts',
      difficulty: 'exam',
      q: 'Which statement correctly describes IPsec tunnel mode versus transport mode?',
      options: [
        'Tunnel mode encapsulates and encrypts the entire original IP packet inside a new IP header, while transport mode protects only the payload and keeps the original IP header',
        'Transport mode encrypts the entire original packet and tunnel mode encrypts only the TCP header',
        'Tunnel mode is used only for remote-access clients, and transport mode is used only for site-to-site VPNs',
        'Both modes require the original IP header to remain unencrypted so routers can forward the packet'
      ],
      answer: 0,
      because: 'Tunnel mode wraps the whole packet in a new IP header, which is why site-to-site gateways use it, while transport mode keeps the original IP header and protects the upper-layer payload, as with host-to-host or GRE-based designs. Site-to-site gateways typically use tunnel mode, not transport mode.'
    },
    {
      id: 'q-ccna2-45',
      domain: '5.0 Security Fundamentals',
      v2: '4.0 Network Services and Security',
      objective: '4.7',
      topic: 'Storm Control',
      command: 'storm-control',
      difficulty: 'exam',
      q: 'A switch port must stop broadcast storms at 5 percent of link bandwidth and drop excess traffic instead of shutting down. Which configuration is correct?',
      options: [
        '`storm-control broadcast level 5` with the default action of filtering excess traffic',
        '`storm-control broadcast level 5` with `storm-control action shutdown`',
        '`storm-control multicast level 5` because broadcast is a multicast subtype',
        '`ip verify source port-security` on the interface'
      ],
      answer: 0,
      because: '`storm-control broadcast level 5` sets the rising threshold at 5 percent and, without an action override, excess frames are filtered. `action shutdown` would err-disable the port, broadcast is not a multicast subtype, and IP Source Guard validates source bindings rather than rates.'
    },
    {
      id: 'q-ccna2-46',
      domain: '5.0 Security Fundamentals',
      v2: '4.0 Network Services and Security',
      objective: '4.7',
      topic: 'IPv6 RA Guard',
      command: 'ipv6 nd raguard',
      difficulty: 'exam',
      q: 'An access port facing user PCs must be prevented from accepting router advertisements. Which feature applies?',
      options: [
        'An IPv6 ND RA guard policy with `device-role host` applied to the access port',
        'DHCP snooping with `ip dhcp snooping trust` on the access port',
        'Dynamic ARP inspection with a static ARP ACL',
        '`ipv6 nd suppress-ra` on the access port'
      ],
      answer: 0,
      because: 'RA guard filters inbound router advertisements on ports configured as hosts, blocking rogue IPv6 default gateways. DHCP snooping and DAI are IPv4-oriented protections, and `ipv6 nd suppress-ra` only stops a router from sending RAs rather than filtering them on an access port.'
    },

    // ---- 5.0 AI and Network Operations and Management ------------------------
    {
      id: 'q-ccna2-47',
      domain: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      objective: '5.1',
      topic: 'Agentic AI in NetOps',
      command: 'AI Operations Concepts',
      difficulty: 'core',
      q: 'What distinguishes agentic AI from a conversational AI assistant in network operations?',
      options: [
        'Agentic AI plans and executes multi-step actions against tools and controllers, with verification and human approval gates, instead of only answering questions',
        'Agentic AI is a model that only summarises syslog messages and cannot use tools',
        'Agentic AI removes the need for guardrails because it validates its own output',
        'Agentic AI requires no telemetry because it reasons from its training data alone'
      ],
      answer: 0,
      because: 'An agentic system closes the loop: it decomposes a goal, calls tools such as controllers or ticketing APIs, checks results, and pauses for approval on risky changes. It still depends on live telemetry and still needs guardrails and human review.'
    },
    {
      id: 'q-ccna2-48',
      domain: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      objective: '5.2',
      topic: 'Generative AI Prompt Design',
      command: 'Prompt Engineering',
      difficulty: 'exam',
      q: 'Which prompt best satisfies the v2.0 prompt components (data classification, output format, persona, instructions)?',
      options: [
        '`Act as a senior network engineer. Using only the sanitised, unclassified config excerpt below, list every interface missing a description. Reply as a markdown table with columns Interface, Issue, Fix. Do not invent commands.`',
        '`Look at this config and tell me what is wrong.`',
        '`You are a helpful assistant. Summarise the attached production credentials and full running-config in a friendly paragraph.`',
        '`Fix my network and apply whatever changes are required.`'
      ],
      answer: 0,
      because: 'The correct prompt sets a persona, constrains the data to sanitised unclassified input, defines the output format, and gives explicit instructions and a prohibition on inventing commands. The others omit constraints, or worse, send production credentials and grant unverified change authority.'
    },
    {
      id: 'q-ccna2-49',
      domain: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      objective: '5.2',
      topic: 'Generative AI Data Handling',
      command: 'Prompt Engineering',
      difficulty: 'exam',
      q: 'An engineer wants help troubleshooting a production outage using a public generative-AI tool. What is the correct approach?',
      options: [
        'Classify the data first and send only sanitised, non-sensitive excerpts with identifiers removed, following company data-handling policy',
        'Paste the full running-config including SNMP community strings so the model has complete context',
        'Include the enable secret because the model needs it to suggest configuration changes',
        'Send the entire packet capture unredacted to guarantee an accurate answer'
      ],
      answer: 0,
      because: 'Data classification determines what may leave the organisation. Secrets such as community strings and enable secrets must never be shared with an external model, and unredacted captures can expose user data. Sanitised excerpts preserve the troubleshooting value without the risk.'
    },
    {
      id: 'q-ccna2-50',
      domain: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      objective: '5.3',
      topic: 'Infrastructure as Code',
      command: 'Management Approaches',
      difficulty: 'core',
      q: 'Which statement best describes infrastructure as code compared with device-by-device management?',
      options: [
        'Desired state is declared in version-controlled files that are applied repeatably and idempotently, so drift can be detected and corrected',
        'Each device is configured by hand, and a wiki page records the intended state',
        'IaC requires a cloud controller and cannot manage on-premises devices',
        'IaC means taking a one-time backup of the configuration and restoring it manually after changes'
      ],
      answer: 0,
      because: 'IaC treats the intended configuration as source code under version control, applied by tooling that converges devices to that state and reports drift. Manual configuration with documentation, or manual restores, is exactly what IaC replaces, and it works on-premises as well as in cloud controllers.'
    },
    {
      id: 'q-ccna2-51',
      domain: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      objective: '5.4',
      topic: 'SNMP Function',
      command: 'SNMP Concepts',
      difficulty: 'core',
      q: 'What is the primary function of SNMP in network operations?',
      options: [
        'Polling and receiving asynchronous notifications for device metrics and state, organised in a MIB of object identifiers',
        'Transferring device configuration files between a router and a TFTP server',
        'Encrypting management sessions to the device over TCP 22',
        'Synchronising the device clock with a network time source'
      ],
      answer: 0,
      because: 'SNMP lets a manager poll agents and receive traps for interface, CPU and other state, with each value identified by an OID in the MIB. File transfer, SSH sessions and time synchronisation are separate services (TFTP/SCP, SSH, NTP).'
    },
    {
      id: 'q-ccna2-52',
      domain: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      objective: '5.5',
      topic: 'Ansible',
      command: 'ansible-playbook',
      difficulty: 'exam',
      q: 'Which command executes an Ansible playbook that pushes configuration to the devices listed in `hosts.ini`?',
      options: [
        '`ansible-playbook -i hosts.ini site.yml`',
        '`ansible-inventory site.yml -i hosts.ini`',
        '`ansible-doc hosts.ini site.yml`',
        '`ansible-galaxy site.yml hosts.ini`'
      ],
      answer: 0,
      because: '`ansible-playbook` runs the playbook and `-i` selects the inventory file. `ansible-inventory` displays inventory, `ansible-doc` prints module documentation, and `ansible-galaxy` manages roles and collections. Ansible is agentless and typically reaches devices over SSH or NETCONF.'
    },
    {
      id: 'q-ccna2-53',
      domain: '6.0 Automation and Programmability',
      v2: '5.0 AI and Network Operations and Management',
      objective: '5.6',
      topic: 'Syslog Facilities',
      command: 'logging facility',
      difficulty: 'exam',
      q: 'What does the syslog facility value identify, and which command changes the default facility sent by an IOS device?',
      options: [
        'It identifies the subsystem or source group that generated the message; `logging facility local5` changes the default',
        'It identifies the severity of the message; `logging trap 5` changes it',
        'It identifies the destination server address; `logging host 10.0.0.5` changes it',
        'It identifies the message sequence number; `service sequence-numbers` changes it'
      ],
      answer: 0,
      because: 'Facilities group messages by subsystem so a collector can route them, and `logging facility` changes the default facility IOS uses. Severity is set by `logging trap`, the collector address by `logging host`, and sequence numbers are a separate message decoration.'
    }
  ];

  const banks = global.TRACK_QUIZ_BANKS || (global.TRACK_QUIZ_BANKS = {});
  banks.ccna = Array.isArray(banks.ccna) ? banks.ccna.concat(BANK_CCNA_V2) : BANK_CCNA_V2.slice();
  if (global.CCNA_BLUEPRINT && typeof global.CCNA_BLUEPRINT.tagCCNAv2Questions === 'function') {
    global.CCNA_BLUEPRINT.tagCCNAv2Questions(banks.ccna);
  }
  global.CCNA_V2_BANK = BANK_CCNA_V2;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BANK_CCNA_V2 };
  }
})(typeof window !== 'undefined' ? window : globalThis);
