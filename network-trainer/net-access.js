// Device access for the Network Trainer: SSH/Telnet logins to IOS devices and
// SNMP queries, each failing with the reason a real client would see.
//
// Modelled: TCP 22/23 and UDP 161 reachability through the network (ACLs
// included); SSH needs RSA keys (hostname + ip domain-name) and is refused
// without them; vty transport input, access-class, login (line password),
// login local and AAA local authentication; SSH needs a username-based method;
// privilege levels; SNMP v1/v2c communities with access lists.
// Not modelled: RADIUS/TACACS+, SNMPv3, interactive password prompts (the
// client is assumed to type the account's password), session hand-over to
// the remote console.
'use strict';

function create(H) {
  const iosGear = d => !!d && !d.brand && (d.kind === 'router' || d.kind === 'switch' || (d.kind === 'firewall' && d.firewallOS === 'ios'));
  const hostName = d => d.hostname || d.id;

  function login(net, srcId, targetText, proto, user) {
    const dstIp = H.resolve(net, srcId, targetText);
    const port = proto === 'ssh' ? 22 : 23, t = targetText;
    const timeout = proto === 'ssh' ? `ssh: connect to host ${t} port 22: Connection timed out` : `Trying ${t} ...\ntelnet: Unable to connect to remote host: Connection timed out`;
    const refused = proto === 'ssh' ? `ssh: connect to host ${t} port 22: Connection refused` : `Trying ${t} ...\ntelnet: Unable to connect to remote host: Connection refused`;
    if (dstIp == null) return { ok: false, out: proto === 'ssh' ? `ssh: Could not resolve hostname ${t}: Name or service not known` : `telnet: could not resolve ${t}: Name or service not known` };
    const r = H.ping(net, srcId, dstIp, { proto: 'tcp', dport: port });
    const devId = H.deviceOwning(net, dstIp), dev = devId && net.devices[devId];
    if (!dev || !r.ok) return { ok: false, out: timeout, reason: r.reason };
    if (!iosGear(dev)) {
      if (dev.services && dev.services[port]) return { ok: true, out: `Connected to ${hostName(dev)} (${H.ipStr(dstIp)}) over ${proto === 'ssh' ? 'SSH' : 'Telnet'}${user ? ' as ' + user : ''}.\n${user || 'user'}@${hostName(dev)}:~$`, dev: devId };
      return { ok: false, out: refused };
    }
    const v = dev.vty || {}, transports = v.transport || ['all'];
    if (proto === 'ssh' && !(dev.ssh && dev.ssh.keyBits)) return { ok: false, out: refused, reason: 'no RSA keys: SSH is disabled on ' + hostName(dev) };
    if (!(transports.includes('all') || transports.includes(proto))) return { ok: false, out: refused, reason: 'transport input on the vty lines does not allow ' + proto };
    const srcIp = H.sourceIpToward(net, srcId, dstIp);
    if (v.accessClass && !H.aclPermits(dev, v.accessClass, { src: srcIp, dst: dstIp, proto: 'tcp', dport: port }, null))
      return { ok: false, out: proto === 'ssh' ? `Connection closed by ${t} port 22` : `Trying ${t} ...\nConnected to ${t}.\nConnection closed by foreign host.`, reason: 'access-class ' + v.accessClass + ' denies ' + H.ipStr(srcIp) };
    let method = v.login || 'line';
    if (dev.aaa && dev.aaa.newModel) {
      const list = v.loginAuth || 'default', m = (dev.aaa.lists || {})[list];
      method = m || 'local';
    }
    let priv = v.privilege || 1, who = user;
    if (method === 'none') { /* no authentication */ }
    else if (method === 'line') {
      if (proto === 'ssh') return { ok: false, out: `${user || 'user'}@${t}: Permission denied (password).`, reason: 'SSH needs username authentication: use login local or AAA' };
      if (!v.password) return { ok: false, out: `Trying ${t} ...\nConnected to ${t}.\n\nPassword required, but none set\nConnection closed by foreign host.` };
    } else {
      const u = (dev.users || {})[user || ''];
      if (!u) return { ok: false, out: proto === 'ssh' ? `${user || 'user'}@${t}: Permission denied (password).` : `Trying ${t} ...\nConnected to ${t}.\n\nUsername: ${user || ''}\n% Login invalid\nConnection closed by foreign host.`, reason: user ? 'no local user ' + user + ' on ' + hostName(dev) : 'a username is required' };
      priv = u.privilege != null ? u.privilege : priv;
    }
    const prompt = hostName(dev) + (priv >= 15 ? '#' : '>');
    return { ok: true, dev: devId, priv, out: `${proto === 'ssh' ? '' : `Trying ${t} ...\nConnected to ${t}.\n\n`}Connected to ${hostName(dev)} over ${proto === 'ssh' ? 'SSH' : 'Telnet'}${who ? ' as ' + who : ''} (privilege ${priv}).\n${prompt}\n(The remote session is simulated: open ${hostName(dev)}'s console to keep working on it.)` };
  }

  const OIDS = {
    sysDescr: ['1.3.6.1.2.1.1.1.0', d => 'STRING: Cisco IOS Software (Network Trainer simulation), ' + (d.kind === 'switch' ? 'switch' : 'router')],
    sysContact: ['1.3.6.1.2.1.1.4.0', d => 'STRING: ' + ((d.snmp && d.snmp.contact) || '')],
    sysName: ['1.3.6.1.2.1.1.5.0', d => 'STRING: ' + hostName(d)],
    sysLocation: ['1.3.6.1.2.1.1.6.0', d => 'STRING: ' + ((d.snmp && d.snmp.location) || '')],
  };
  function snmp(net, srcId, targetText, community, oids) {
    const dstIp = H.resolve(net, srcId, targetText);
    const timeout = { ok: false, out: `Timeout: No Response from ${targetText}` };
    if (dstIp == null) return { ok: false, out: `${targetText}: Unknown host` };
    const r = H.ping(net, srcId, dstIp, { proto: 'udp', dport: 161 });
    const devId = H.deviceOwning(net, dstIp), dev = devId && net.devices[devId];
    if (!dev || !r.ok || !iosGear(dev)) return Object.assign(timeout, { reason: r.ok ? 'no SNMP agent' : r.reason });
    const c = ((dev.snmp && dev.snmp.communities) || {})[community];
    if (!c) return Object.assign(timeout, { reason: 'community not configured (agents ignore wrong communities)' });
    if (c.acl && !H.aclPermits(dev, c.acl, { src: H.sourceIpToward(net, srcId, dstIp), dst: dstIp, proto: 'udp', dport: 161 }, null)) return Object.assign(timeout, { reason: 'community ACL ' + c.acl + ' denies the manager' });
    const rows = [];
    for (const o of oids) {
      const name = String(o).replace(/^SNMPv2-MIB::/, '').replace(/^iso\./, '1.');
      if (name === 'system' || name === '1.3.6.1.2.1.1') { for (const [k, [, f]] of Object.entries(OIDS)) rows.push(`SNMPv2-MIB::${k}.0 = ${f(dev)}`); continue; }
      const hit = Object.entries(OIDS).find(([k, [num]]) => name === k + '.0' || name === num || name === '.' + num);
      rows.push(hit ? `SNMPv2-MIB::${hit[0]}.0 = ${hit[1][1](dev)}` : `${o} = No Such Object available on this agent at this OID`);
    }
    return { ok: true, out: rows.join('\n') };
  }
  // Cisco type 7 encoding (reversible; used by service password-encryption).
  const XLAT = 'dsfd;kfoA,.iyewrkldJKDHSUBsgvca69834ncxv9873254k;fg87';
  function type7(text) {
    let seed = 0; for (const ch of text) seed = (seed + ch.charCodeAt(0)) % 16;
    return String(seed).padStart(2, '0') + [...text].map((ch, i) => (ch.charCodeAt(0) ^ XLAT.charCodeAt((seed + i) % XLAT.length)).toString(16).toUpperCase().padStart(2, '0')).join('');
  }
  return { login, snmp, type7, iosGear };
}

module.exports = { create };
