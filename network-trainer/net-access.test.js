#!/usr/bin/env node
// Device access: SSH and Telnet logins, AAA, vty lines, SNMP, password
// encryption and debug.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true } }, routes: [], acls: [] });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: { ip: ip(a), mask: 24, up: true } }, routes: [{ dest: 0, mask: 0, via: ip(gw) }] });
function lab() {
  const net = { devices: { r1: router('r1'), r2: router('r2'), h1: host('h1', '10.1.0.10', '10.1.0.1'), h2: host('h2', '10.2.0.10', '10.2.0.1') },
    links: [link('h1', 'eth0', 'r1', 'eth1'), link('h2', 'eth0', 'r1', 'eth2'), link('r1', 'eth0', 'r2', 'eth0')] };
  const inner = makeCLI(net, 'r1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.try = (dev, cmds) => { c.on(dev); c.run('enable'); c.run('configure terminal'); let r; for (const l of cmds) r = c.run(l); c.run('end'); return r; };
  c.sh = (dev, line) => { c.on(dev); return c.run(line); };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.252', 'interface eth1', 'ip address 10.1.0.1 255.255.255.0', 'interface eth2', 'ip address 10.2.0.1 255.255.255.0']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.252', 'ip route 0.0.0.0 0.0.0.0 10.0.12.1']);
  return c;
}

test('SSH needs a hostname, a domain name, RSA keys and username authentication', () => {
  const c = lab();
  const r0 = c.sh('h1', 'ssh admin@10.1.0.1');
  eq(r0.code, 1, 'refused at first'); has(r0.out, 'port 22: Connection refused', 'like an SSH client'); has(r0.out, 'no RSA keys', 'and says why');
  has(c.try('r1', ['crypto key generate rsa modulus 2048']).out, 'Please define a hostname other than Router', 'hostname first');
  has(c.try('r1', ['hostname R1', 'crypto key generate rsa modulus 2048']).out, 'Please define a domain-name first', 'then a domain name');
  has(c.try('r1', ['ip domain-name lab.local', 'crypto key generate rsa general-keys modulus 2048']).out, 'The name for the keys will be: R1.lab.local', 'keys are generated');
  has(c.show('r1', 'show ip ssh'), 'SSH Enabled - version 1.99', 'SSH is enabled');
  has(c.sh('h1', 'ssh admin@10.1.0.1').out, 'Permission denied', 'a line password cannot authenticate SSH');
  c.cfg('r1', ['username admin privilege 15 secret Str0ng!', 'ip ssh version 2', 'line vty 0 4', 'login local', 'transport input ssh']);
  const ok = c.sh('h1', 'ssh admin@10.1.0.1');
  eq(ok.code, 0, 'login succeeds'); has(ok.out, 'R1#', 'privilege 15 lands in privileged EXEC');
  has(c.sh('h1', 'ssh -l guest 10.1.0.1').out, 'Permission denied', 'unknown user');
  has(c.sh('h1', 'telnet 10.1.0.1').out, 'Connection refused', 'transport input ssh blocks telnet');
  has(c.sh('r2', 'ssh -l admin 10.0.12.1').out, 'Connected to R1 over SSH as admin', 'router-to-router ssh');
});

test('access-class limits who may log in, and ACLs on the path still apply', () => {
  const c = lab();
  c.cfg('r1', ['hostname R1', 'ip domain-name lab.local', 'crypto key generate rsa modulus 1024', 'username admin privilege 15 secret x', 'access-list 10 permit 10.1.0.0 0.0.0.255',
    'line vty 0 4', 'login local', 'transport input ssh', 'access-class 10 in']);
  eq(c.sh('h1', 'ssh admin@10.1.0.1').code, 0, 'the management subnet may log in');
  const r = c.sh('h2', 'ssh admin@10.2.0.1');
  has(r.out, 'Connection closed by 10.2.0.1 port 22', 'others are dropped'); has(r.out, 'access-class 10 denies 10.2.0.10', 'with the reason');
});

test('AAA new-model with local authentication, and unsupported servers are refused', () => {
  const c = lab();
  c.cfg('r1', ['hostname R1', 'ip domain-name lab.local', 'crypto key generate rsa modulus 2048', 'username ops privilege 5 secret x', 'aaa new-model', 'aaa authentication login default local']);
  has(c.sh('h1', 'ssh ops@10.1.0.1').out, 'R1>', 'AAA uses the local database; privilege 5 is user EXEC');
  has(c.try('r1', ['aaa authentication login default group radius local']).out, 'RADIUS and TACACS+ servers are not simulated', 'RADIUS is refused honestly');
  has(c.try('r1', ['no aaa new-model', 'aaa authentication login default local']).out, 'aaa new-model', 'method lists need aaa new-model');
});

test('Telnet with a line password, and the IOS default with none set', () => {
  const c = lab();
  c.cfg('r1', ['hostname R1']);
  has(c.sh('h1', 'telnet 10.1.0.1').out, 'Password required, but none set', 'default vty without a password');
  c.cfg('r1', ['line vty 0 4', 'password cisco', 'login']);
  const r = c.sh('h1', 'telnet 10.1.0.1');
  eq(r.code, 0, 'telnet works'); has(r.out, 'R1>', 'user EXEC');
});

test('ip ssh version 2 needs a key of at least 768 bits', () => {
  const c = lab();
  has(c.try('r1', ['hostname R1', 'ip domain-name lab.local', 'crypto key generate rsa modulus 512', 'ip ssh version 2']).out, 'of atleast 768 bits for SSH v2', 'IOS refuses v2 with a 512-bit key');
});

test('SNMP communities, their ACLs and the system group', () => {
  const c = lab();
  c.cfg('r1', ['hostname R1', 'access-list 20 permit host 10.1.0.10', 'snmp-server community M0n1tor RO 20', 'snmp-server location Milan DC1', 'snmp-server contact noc@example.net']);
  has(c.sh('h1', 'snmpget -v 2c -c M0n1tor 10.1.0.1 sysName.0').out, 'SNMPv2-MIB::sysName.0 = STRING: R1', 'snmpget');
  has(c.sh('h1', 'snmpwalk -v2c -c M0n1tor 10.1.0.1').out, 'SNMPv2-MIB::sysLocation.0 = STRING: Milan DC1', 'snmpwalk of the system group');
  has(c.sh('h1', 'snmpget -v 2c -c public 10.1.0.1 sysName.0').out, 'Timeout: No Response from 10.1.0.1', 'a wrong community times out');
  has(c.sh('h2', 'snmpget -v 2c -c M0n1tor 10.2.0.1 sysName.0').out, 'Timeout', 'the community ACL blocks other managers');
  has(c.show('r1', 'show snmp community'), 'access: read-only   access-list: 20', 'show snmp community');
});

test('service password-encryption stores plain passwords as reversible type 7', () => {
  const c = lab();
  c.cfg('r1', ['enable secret S3cret', 'line vty 0 4', 'password cisco', 'exit', 'service password-encryption']);
  const run = c.show('r1', 'show running-config');
  const m = / password 7 ([0-9A-F]+)/.exec(run);
  eq(!!m, true, 'the line password is shown as type 7');
  const XLAT = 'dsfd;kfoA,.iyewrkldJKDHSUBsgvca69834ncxv9873254k;fg87', enc = m[1], seed = Number(enc.slice(0, 2));
  const plain = enc.slice(2).match(/../g).map((h, i) => String.fromCharCode(parseInt(h, 16) ^ XLAT.charCodeAt((seed + i) % XLAT.length))).join('');
  eq(plain, 'cisco', 'type 7 is reversible, which is why it is weak');
  has(run, 'enable secret 9', 'enable secret is hashed');
});

test('debug shows current adjacency problems and undebug all turns it off', () => {
  const c = lab();
  c.cfg('r1', ['router ospf 1', 'network 10.0.12.0 0.0.0.3 area 0', 'interface eth0', 'ip ospf hello-interval 5']);
  c.cfg('r2', ['router ospf 1', 'network 10.0.12.0 0.0.0.3 area 0']);
  c.on('r1'); c.run('enable');
  has(c.run('debug ip ospf adj').out, 'hello/dead timer mismatch', 'debug output names the mismatch');
  has(c.run('show debugging').out, 'OSPF adjacency debugging is on', 'show debugging');
  has(c.run('debug all').out, 'not simulated', 'debug all is refused');
  has(c.run('undebug all').out, 'All possible debugging has been turned off', 'undebug all');
});

test('SNMPv3 USM security levels, auth/priv passwords, group ACLs, and CLI snmpget -v 3', () => {
  const c = lab();
  c.cfg('r1', [
    'hostname R1',
    'access-list 25 permit host 10.1.0.10',
    'snmp-server group NOC v3 priv access 25',
    'snmp-server user monitor NOC v3 auth sha AuthPass1! priv aes 128 PrivPass1!'
  ]);
  const ok = c.sh('h1', 'snmpget -v 3 -l authPriv -u monitor -a SHA -A AuthPass1! -x AES -X PrivPass1! 10.1.0.1 sysName.0');
  eq(ok.code, 0, 'valid SNMPv3 authPriv succeeds');
  has(ok.out, 'SNMPv2-MIB::sysName.0 = STRING: R1', 'SNMPv3 returns sysName.0');
  const wrongAuth = c.sh('h1', 'snmpget -v 3 -l authPriv -u monitor -a SHA -A WrongPass -x AES -X PrivPass1! 10.1.0.1 sysName.0');
  eq(wrongAuth.code, 1, 'wrong auth password fails');
  has(wrongAuth.out, 'Authentication failure', 'auth failure message');
  const wrongPriv = c.sh('h1', 'snmpget -v 3 -l authPriv -u monitor -a SHA -A AuthPass1! -x AES -X WrongPriv 10.1.0.1 sysName.0');
  eq(wrongPriv.code, 1, 'wrong priv password fails');
  has(wrongPriv.out, 'Decryption error', 'priv failure message');
  const lowLevel = c.sh('h1', 'snmpget -v 3 -l authNoPriv -u monitor -a SHA -A AuthPass1! 10.1.0.1 sysName.0');
  eq(lowLevel.code, 1, 'below group minimum level fails');
  has(lowLevel.out, 'below group NOC minimum', 'explains group minimum');
  const aclBlocked = c.sh('h2', 'snmpget -v 3 -l authPriv -u monitor -a SHA -A AuthPass1! -x AES -X PrivPass1! 10.2.0.1 sysName.0');
  eq(aclBlocked.code, 1, 'group ACL blocks unauthorized NMS');
  has(aclBlocked.out, 'Timeout: No Response', 'blocked manager times out');
  has(c.show('r1', 'show snmp group'), 'groupname: NOC', 'show snmp group');
  has(c.show('r1', 'show snmp user'), 'User name: monitor', 'show snmp user');
});

test('RESTCONF HTTPS server, privilege 15 auth, YANG GET/PATCH, and Linux curl client', () => {
  const c = lab();
  const C = require('./net-checks');
  const refused = c.sh('h1', 'curl -k -u admin:Str0ng! https://10.1.0.1/restconf/data/ietf-interfaces:interfaces');
  eq(refused.code, 1, 'refused without ip http secure-server');
  has(refused.out, 'Connection refused', 'TCP/443 refused');
  c.cfg('r1', [
    'hostname R1',
    'username ops privilege 5 secret OpsPass1!',
    'username admin privilege 15 secret Str0ng!',
    'ip http secure-server',
    'ip http authentication local'
  ]);
  const noRestconf = c.sh('h1', 'curl -k -i -u admin:Str0ng! https://10.1.0.1/restconf/data/ietf-interfaces:interfaces');
  eq(noRestconf.code, 1, '404 without restconf enabled');
  has(noRestconf.out, 'HTTP/1.1 404', 'returns HTTP/1.1 404 when restconf disabled');
  has(noRestconf.out, 'RESTCONF agent is not enabled', 'explains restconf disabled');
  c.cfg('r1', ['restconf', 'netconf-yang', 'interface loopback 0']);
  const badAuth = c.sh('h1', 'curl -k -u admin:wrong https://10.1.0.1/restconf/data/ietf-interfaces:interfaces');
  eq(badAuth.code, 1, '401 on wrong password');
  has(badAuth.out, '401', 'HTTP 401');
  const lowPriv = c.sh('h1', 'curl -k -i -u ops:OpsPass1! -X PATCH https://10.1.0.1/restconf/data/ietf-interfaces:interfaces/interface=eth1 -d \'{"ietf-interfaces:interface":{"description":"denied"}}\'');
  eq(lowPriv.code, 1, '403 when privilege < 15');
  has(lowPriv.out, 'HTTP/1.1 403', 'HTTP 403');
  has(lowPriv.out, 'Privilege 15 required', 'Privilege 15 message');
  const getOk = c.sh('h1', 'curl -k -u admin:Str0ng! https://10.1.0.1/restconf/data/ietf-interfaces:interfaces');
  eq(getOk.code, 0, 'GET 200 OK');
  has(getOk.out, '"ietf-interfaces:interfaces"', 'returns YANG interfaces JSON');
  c.cfg('r1', ['interface eth2', 'shutdown']);
  const patchOk = c.sh('h1', 'curl -k -u admin:Str0ng! -X PATCH -H "Content-Type: application/yang-data+json" -d \'{"ietf-interfaces:interface":{"enabled":true,"description":"LAN-B","ietf-ip:ipv4":{"address":[{"ip":"10.2.0.1","netmask":"255.255.255.0"}]}}}\' https://10.1.0.1/restconf/data/ietf-interfaces:interfaces/interface=eth2');
  eq(patchOk.code, 0, 'PATCH 204 succeeds');
  eq(c.net.devices.r1.ifaces.eth2.up, true, 'PATCH re-enabled eth2');
  eq(c.net.devices.r1.ifaces.eth2.description, 'LAN-B', 'PATCH updated description');
  has(c.show('r1', 'show platform software yang-management process'), 'restconfd        : Running', 'yang-management shows Running');
  eq(C.restconfCall(c.net, 'r1', { method: 'PATCH', pathIncludes: 'interface=eth2', status: 204, netconfYang: true }).ok, true, 'restconfCall check passes');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
