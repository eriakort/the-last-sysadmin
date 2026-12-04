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
  function snmp(net, srcId, targetText, authOrCommunity, oids) {
    const dstIp = H.resolve(net, srcId, targetText);
    const timeout = { ok: false, out: `Timeout: No Response from ${targetText}` };
    if (dstIp == null) return { ok: false, out: `${targetText}: Unknown host` };
    const r = H.ping(net, srcId, dstIp, { proto: 'udp', dport: 161 });
    const devId = H.deviceOwning(net, dstIp), dev = devId && net.devices[devId];
    if (!dev || !r.ok || !iosGear(dev)) return Object.assign(timeout, { reason: r.ok ? 'no SNMP agent' : r.reason });
    const srcIp = H.sourceIpToward(net, srcId, dstIp);
    if (authOrCommunity && typeof authOrCommunity === 'object' && authOrCommunity.version === '3') {
      const a = authOrCommunity;
      const u = ((dev.snmp && dev.snmp.users) || {})[a.user || ''];
      if (!u) return Object.assign(timeout, { reason: 'unknown SNMPv3 user ' + (a.user || '') });
      const g = ((dev.snmp && dev.snmp.groups) || {})[u.group || ''];
      if (!g) return Object.assign(timeout, { reason: 'SNMPv3 group ' + (u.group || '(none)') + ' is not configured' });
      const lvl = v => ({ noauthnopriv: 0, noauth: 0, authnopriv: 1, auth: 1, authpriv: 2, priv: 2 })[String(v || 'noauth').toLowerCase()];
      const reqLvl = lvl(a.level), grpLvl = lvl(g.level);
      if (reqLvl == null || reqLvl < grpLvl) return Object.assign(timeout, { reason: 'SNMPv3 authorizationError: security level below group ' + u.group + ' minimum (' + g.level + ')' });
      if (reqLvl >= 1) {
        if (!u.authProto || String(a.authProto || '').toLowerCase() !== String(u.authProto).toLowerCase() || a.authPass !== u.authPass)
          return { ok: false, out: 'snmp: Authentication failure (incorrect digest, community or key)', reason: 'SNMPv3 authentication mismatch (protocol or password)' };
      }
      const normPriv = p => String(p || '').toLowerCase().replace(/^aes128$/, 'aes');
      if (reqLvl >= 2) {
        if (!u.privProto || normPriv(a.privProto) !== normPriv(u.privProto) || a.privPass !== u.privPass)
          return { ok: false, out: 'snmp: Decryption error', reason: 'SNMPv3 privacy mismatch (protocol or password)' };
      }
      if (g.acl && !H.aclPermits(dev, g.acl, { src: srcIp, dst: dstIp, proto: 'udp', dport: 161 }, null))
        return Object.assign(timeout, { reason: 'SNMPv3 group ACL ' + g.acl + ' denies the manager' });
    } else {
      const c = ((dev.snmp && dev.snmp.communities) || {})[authOrCommunity];
      if (!c) return Object.assign(timeout, { reason: 'community not configured (agents ignore wrong communities)' });
      if (c.acl && !H.aclPermits(dev, c.acl, { src: srcIp, dst: dstIp, proto: 'udp', dport: 161 }, null)) return Object.assign(timeout, { reason: 'community ACL ' + c.acl + ' denies the manager' });
    }
    const rows = [];
    for (const o of oids) {
      const name = String(o).replace(/^SNMPv2-MIB::/, '').replace(/^iso\./, '1.');
      if (name === 'system' || name === '1.3.6.1.2.1.1') { for (const [k, [, f]] of Object.entries(OIDS)) rows.push(`SNMPv2-MIB::${k}.0 = ${f(dev)}`); continue; }
      const hit = Object.entries(OIDS).find(([k, [num]]) => name === k + '.0' || name === num || name === '.' + num);
      rows.push(hit ? `SNMPv2-MIB::${hit[0]}.0 = ${hit[1][1](dev)}` : `${o} = No Such Object available on this agent at this OID`);
    }
    return { ok: true, out: rows.join('\n') };
  }

  function ipv4MaskStr(prefix) {
    const n = prefix === 0 ? 0 : ((0xffffffff << (32 - Number(prefix))) >>> 0);
    return H.ipStr(n);
  }
  function parseIpv4(s) {
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(String(s || ''))) return null;
    const p = s.split('.').map(Number); if (p.some(x => x > 255)) return null;
    return (((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) >>> 0;
  }
  function prefixOfMask(maskStr) {
    const n = parseIpv4(maskStr); if (n == null) return null;
    const bits = n.toString(2).padStart(32, '0');
    return /^1*0*$/.test(bits) ? (bits.indexOf('0') < 0 ? 32 : bits.indexOf('0')) : null;
  }
  function restconf(net, srcId, req = {}) {
    const method = String(req.method || 'GET').toUpperCase();
    const mUrl = /^(https?):\/\/([^/:]+)(?::(\d+))?(\/.*)?$/i.exec(String(req.url || ''));
    if (!mUrl) return { ok: false, status: 0, out: `curl: (3) URL rejected: ${req.url || ''}` };
    const [, scheme, host, portStr, rawPath = '/'] = mUrl;
    const port = portStr ? Number(portStr) : (scheme.toLowerCase() === 'https' ? 443 : 80);
    const dstIp = H.resolve(net, srcId, host);
    if (dstIp == null) return { ok: false, status: 0, out: `curl: (6) Could not resolve host: ${host}` };
    const reach = H.ping(net, srcId, dstIp, { proto: 'tcp', dport: port });
    const devId = H.deviceOwning(net, dstIp), dev = devId && net.devices[devId];
    if (!dev || !reach.ok) return { ok: false, status: 0, out: `curl: (7) Failed to connect to ${host} port ${port}: ${reach.reason || 'Connection timed out'}` };
    if (scheme.toLowerCase() !== 'https' || port !== 443 || !iosGear(dev) || !dev.httpsServer)
      return { ok: false, status: 0, out: `curl: (7) Failed to connect to ${host} port ${port}: Connection refused` };
    const cleanPath = rawPath.split('?')[0];
    const rec = (status, ok, body) => {
      dev.restconfLog = (dev.restconfLog || []).concat([{ from: srcId, method, path: cleanPath, status, ok }]);
      if (dev.restconfLog.length > 25) dev.restconfLog.shift();
      return { ok, status, data: body, out: typeof body === 'string' ? body : JSON.stringify(body, null, 2) };
    };
    const yangErr = (tag, msg) => ({ errors: { error: [{ 'error-type': 'application', 'error-tag': tag, 'error-message': msg }] } });
    if (!dev.restconf) return rec(404, false, yangErr('invalid-value', 'RESTCONF agent is not enabled (enable with restconf in global config)'));
    const u = (dev.users || {})[req.user || ''];
    const pass = u && (u.secret != null ? u.secret : u.password);
    if (!u || req.pass !== pass) return rec(401, false, yangErr('access-denied', 'HTTP 401 Unauthorized: invalid credentials'));
    if (method !== 'GET' && (u.privilege == null ? 1 : u.privilege) < 15) return rec(403, false, yangErr('access-denied', 'Privilege 15 required for write operations'));
    const path = cleanPath.replace(/^\/restconf\/data\/?/, '');
    const ifJson = (n, p) => ({
      name: n,
      ...(p.description ? { description: p.description } : {}),
      type: p.kind === 'loopback' ? 'iana-if-type:softwareLoopback' : 'iana-if-type:ethernetCsmacd',
      enabled: p.up !== false,
      ...(p.ip != null ? { 'ietf-ip:ipv4': { address: [{ ip: H.ipStr(p.ip), netmask: ipv4MaskStr(p.mask) }] } } : {})
    });
    if (path === 'ietf-interfaces:interfaces' && method === 'GET')
      return rec(200, true, { 'ietf-interfaces:interfaces': { interface: Object.entries(dev.ifaces || {}).map(([n, p]) => ifJson(n, p)) } });
    const mIf = /^ietf-interfaces:interfaces\/interface=(.+)$/.exec(path);
    if (mIf) {
      const targetName = decodeURIComponent(mIf[1]);
      const realName = Object.keys(dev.ifaces || {}).find(k => k === targetName || k.toLowerCase() === targetName.toLowerCase());
      if (!realName) return rec(404, false, yangErr('data-missing', `Interface ${targetName} does not exist`));
      const p = dev.ifaces[realName];
      if (method === 'GET') return rec(200, true, { 'ietf-interfaces:interface': ifJson(realName, p) });
      if (method === 'PATCH' || method === 'PUT') {
        let parsed = req.body;
        if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch (e) { return rec(400, false, yangErr('malformed-message', 'Invalid JSON payload')); } }
        const obj = parsed && (parsed['ietf-interfaces:interface'] || parsed.interface || parsed);
        if (!obj || typeof obj !== 'object') return rec(400, false, yangErr('malformed-message', 'Expected ietf-interfaces:interface object'));
        if (typeof obj.enabled === 'boolean') { p.up = obj.enabled; if (obj.enabled) p.errDisabled = false; }
        if (typeof obj.description === 'string') p.description = obj.description;
        const addrs = obj['ietf-ip:ipv4'] && obj['ietf-ip:ipv4'].address;
        if (Array.isArray(addrs) && addrs[0]) {
          const ipNum = parseIpv4(addrs[0].ip), pfx = addrs[0].netmask ? prefixOfMask(addrs[0].netmask) : (addrs[0].prefixLength != null ? Number(addrs[0].prefixLength) : null);
          if (ipNum == null || pfx == null) return rec(400, false, yangErr('invalid-value', 'Invalid IPv4 address or netmask'));
          p.ip = ipNum; p.mask = pfx;
        }
        return rec(204, true, '');
      }
    }
    if (path === 'ietf-routing:routing' && method === 'GET') {
      return rec(200, true, {
        'ietf-routing:routing': {
          'routing-instance': [{
            name: 'default',
            'routing-protocols': {
              static: (dev.routes || []).filter(r => !r.vrf).map(r => ({ dest: H.ipStr(r.dest) + '/' + r.mask, nextHop: r.via != null ? H.ipStr(r.via) : r.iface })),
              ...(dev.ospf ? { ospf: { processId: dev.ospf.processId, areas: [...new Set(Object.values(dev.ifaces || {}).map(f => f.ospf).filter(Boolean))] } } : {}),
              ...(dev.bgp && dev.bgp.asn != null ? { bgp: { asn: dev.bgp.asn, neighbors: (dev.bgp.neighbors || []).length } } : {})
            }
          }]
        }
      });
    }
    if ((path === 'Cisco-IOS-XE-native:native' || path === 'Cisco-IOS-XE-native:native/hostname') && ['GET', 'PATCH', 'PUT'].includes(method)) {
      if (method === 'GET') {
        const data = { hostname: hostName(dev), restconf: !!dev.restconf, 'netconf-yang': !!dev.netconfYang };
        return rec(200, true, path.endsWith('/hostname') ? { 'Cisco-IOS-XE-native:hostname': hostName(dev) } : { 'Cisco-IOS-XE-native:native': data });
      }
      let parsed = req.body;
      if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch (e) { return rec(400, false, yangErr('malformed-message', 'Invalid JSON payload')); } }
      const hVal = parsed && (parsed['Cisco-IOS-XE-native:hostname'] || (parsed['Cisco-IOS-XE-native:native'] && parsed['Cisco-IOS-XE-native:native'].hostname) || parsed.hostname);
      if (typeof hVal !== 'string' || !hVal.trim()) return rec(400, false, yangErr('invalid-value', 'Expected non-empty hostname'));
      dev.hostname = hVal.trim();
      return rec(204, true, '');
    }
    return rec(404, false, yangErr('data-missing', `YANG resource not found: /restconf/data/${path}`));
  }

  // Cisco type 7 encoding (reversible; used by service password-encryption).
  const XLAT = 'dsfd;kfoA,.iyewrkldJKDHSUBsgvca69834ncxv9873254k;fg87';
  function type7(text) {
    let seed = 0; for (const ch of text) seed = (seed + ch.charCodeAt(0)) % 16;
    return String(seed).padStart(2, '0') + [...text].map((ch, i) => (ch.charCodeAt(0) ^ XLAT.charCodeAt((seed + i) % XLAT.length)).toString(16).toUpperCase().padStart(2, '0')).join('');
  }
  return { login, snmp, restconf, type7, iosGear };
}

module.exports = { create };
