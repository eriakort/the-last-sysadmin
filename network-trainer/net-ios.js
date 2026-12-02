// Cisco IOS command families for routers and switches.
//
// Each handler receives a context { cli, dev, words, raw, lower, h } where `h`
// carries helpers owned by net-cli (interface lookup, OSPF network sync). A
// handler returns a result ({ out, code }) when it recognises the command and
// `undefined` otherwise, so net-cli can fall through to its own handlers.
//
// These commands write the same model fields the forwarding engine already
// reads (dev.bgp, iface.ospf, dev.nat, tunnel interfaces, routes6, trustedCAs),
// so mission checks and show commands stay consistent with the topology.
'use strict';
const M = require('./net-model');

const ok = s => ({ out: s, code: 0 });
const err = s => ({ out: s, code: 1 });

function v4(value) {
  const s = String(value == null ? '' : value);
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) return null;
  const p = s.split('.').map(Number);
  if (p.some(x => x > 255)) return null;
  return (((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) >>> 0;
}
function maskPrefix(mask) {
  const n = v4(mask); if (n == null) return null;
  const bits = n.toString(2).padStart(32, '0');
  return /^1*0*$/.test(bits) ? (bits.indexOf('0') < 0 ? 32 : bits.indexOf('0')) : null;
}
function wildcardPrefix(wildcard) {
  const n = v4(wildcard); return n == null ? null : maskPrefix(M.ipStr((~n) >>> 0));
}
function prefixMask(prefix) { return M.ipStr(prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0)); }
function cidr4(text) {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(String(text || ''));
  if (!m || Number(m[2]) > 32) return null;
  const addr = v4(m[1]); if (addr == null) return null;
  return { net: M.networkOf(addr, Number(m[2])), prefix: Number(m[2]) };
}
const asnOk = n => Number.isInteger(n) && n >= 1 && n <= 4294967295;
// Routers, and IOS routers deployed as firewalls (firewallOS 'ios').
const routingCapable = dev => dev.kind === 'router' || (dev.kind === 'firewall' && dev.firewallOS === 'ios');
const loopbackName = token => { const m = /^lo(?:opback)?\s*(\d{1,10})$/i.exec(String(token || '')); return m ? 'Loopback' + Number(m[1]) : null; };
const tunnelName = token => { const m = /^tu(?:nnel)?\s*(\d{1,5})$/i.exec(String(token || '')); return m ? 'Tunnel' + Number(m[1]) : null; };

/* ---------- NAT: IOS statements compile to the engine's NAT rules ---------- */
// Rules are only active when an outside interface and at least one inside
// interface are marked, exactly as IOS requires `ip nat inside` / `ip nat outside`.
function syncNat(dev) {
  const cfg = dev.iosNat || { statics: [], lists: [] };
  dev.nat = (dev.nat || []).filter(r => !r.ios);
  const role = name => dev.ifaces[name] && dev.ifaces[name].natRole;
  const anyInside = Object.values(dev.ifaces || {}).some(p => p.natRole === 'inside');
  if (!anyInside) return;
  for (const s of cfg.statics) if (role(s.oif) === 'outside')
    dev.nat.push({ kind: 'dnat', oif: s.oif, proto: s.proto, dport: s.port, toIp: s.local, ios: true });
  for (const l of cfg.lists) {
    if (role(l.oif) !== 'outside') continue;
    for (const e of (dev.stdAcls || {})[l.acl] || []) if (e.action === 'permit')
      dev.nat.push({ kind: 'snat', oif: l.oif, srcNet: { net: e.net, prefix: e.prefix }, ios: true });
  }
}

/* ---------- tunnels: pre-shared keys follow the peer address ---------- */
// A configured key applies to every tunnel toward that peer, including tunnels
// a scenario built; removing it only clears keys IOS itself installed.
function syncTunnelKeys(dev) {
  const keys = dev.isakmpKeys || {};
  for (const p of Object.values(dev.ifaces || {})) {
    if (p.kind !== 'tunnel') continue;
    const key = p.tunnelDest != null ? keys[M.ipStr(p.tunnelDest)] : null;
    if (key != null) { p.key = key; p.keyFromIos = true; } else if (p.ios || p.keyFromIos) { delete p.key; delete p.keyFromIos; }
  }
}

function ensureBgp(dev) {
  dev.bgp = dev.bgp || { asn: null, neighbors: [], networks: [], prefixLists: {} };
  dev.bgp.neighbors = dev.bgp.neighbors || []; dev.bgp.networks = dev.bgp.networks || []; dev.bgp.prefixLists = dev.bgp.prefixLists || {};
  return dev.bgp;
}

/* ---------- global configuration ---------- */
function globalConfig(c) {
  const { cli, dev, words: w, raw } = c;

  if (c.lower === 'ip routing') return routingCapable(dev) ? ok('') : undefined;

  // router bgp <asn>
  if (w[0] === 'router' && w[1] === 'bgp' && w.length === 3) {
    if (!routingCapable(dev)) return undefined;
    const asn = Number(w[2]); if (!asnOk(asn)) return err('% BGP AS number must be 1-4294967295');
    const cfg = ensureBgp(dev);
    if (cfg.asn != null && cfg.asn !== asn) return err('% BGP is already running; AS is ' + cfg.asn);
    cfg.asn = asn; cli.iosMode = 'router-bgp'; return ok('');
  }
  if (w[0] === 'no' && w[1] === 'router' && w[2] === 'bgp' && w.length === 4) {
    if (!dev.bgp || dev.bgp.asn !== Number(w[3])) return err('% BGP process not found');
    dev.bgp = { asn: null, neighbors: [], networks: [], prefixLists: dev.bgp.prefixLists || {} }; return ok('');
  }

  // ip prefix-list <name> [seq <n>] permit|deny <a.b.c.d/len> [ge <n>] [le <n>]
  if (w[0] === 'ip' && w[1] === 'prefix-list' && w[2] && w.length >= 5) {
    const name = raw.split(/\s+/)[2].toUpperCase(); let i = 3, seq = null;
    if (w[i] === 'seq') { seq = Number(w[i + 1]); i += 2; if (!Number.isInteger(seq) || seq < 1 || seq > 4294967294) return err('% Invalid sequence number'); }
    const action = w[i], net = cidr4(w[i + 1]);
    if (!['permit', 'deny'].includes(action) || !net) return err('% Use ip prefix-list <name> [seq <n>] permit|deny <network>/<length> [ge <n>] [le <n>]');
    let ge = null, le = null;
    for (let j = i + 2; j < w.length; j += 2) {
      const n = Number(w[j + 1]);
      if (!['ge', 'le'].includes(w[j]) || !Number.isInteger(n) || n <= net.prefix || n > 32) return err('% Invalid prefix range: ge/le must be greater than the prefix length and at most 32');
      if (w[j] === 'ge') ge = n; else le = n;
    }
    if (ge != null && le != null && ge > le) return err('% Invalid prefix range: ge cannot exceed le');
    const lists = ensureBgp(dev).prefixLists, list = lists[name] = lists[name] || [];
    if (seq == null) seq = Math.max(0, ...list.map(x => x.seq)) + 5;
    lists[name] = list.filter(x => x.seq !== seq).concat([{ seq, action, dest: net.net, mask: net.prefix, ge, le }]).sort((a, b) => a.seq - b.seq);
    return ok('');
  }
  if (w[0] === 'no' && w[1] === 'ip' && w[2] === 'prefix-list' && w[3]) {
    const name = raw.split(/\s+/)[3].toUpperCase(), lists = dev.bgp && dev.bgp.prefixLists;
    if (!lists || !lists[name]) return err('% Prefix-list ' + name + ' not found');
    if (w[4] === 'seq' && w[5]) {
      const seq = Number(w[5]), before = lists[name].length;
      lists[name] = lists[name].filter(x => x.seq !== seq);
      return before === lists[name].length ? err('% Sequence ' + w[5] + ' not found') : ok('');
    }
    if ((dev.bgp.neighbors || []).some(n => n.inPrefixList === name || n.outPrefixList === name))
      return err('% Prefix-list ' + name + ' is applied to a BGP neighbor; remove that first');
    delete lists[name]; return ok('');
  }

  // access-list <1-99> permit|deny <network> [<wildcard>] | host <ip> | any   (standard)
  if (w[0] === 'access-list' && /^\d+$/.test(w[1] || '') && Number(w[1]) >= 1 && Number(w[1]) <= 99) {
    const id = w[1], action = w[2];
    if (!['permit', 'deny'].includes(action) || !w[3]) return err('% Use access-list <1-99> permit|deny <network> <wildcard> | host <ip> | any');
    let net = null, prefix = null;
    if (w[3] === 'any' && w.length === 4) { net = 0; prefix = 0; }
    else if (w[3] === 'host' && w.length === 5) { net = v4(w[4]); prefix = 32; }
    else if (w.length === 4 || w.length === 5) { net = v4(w[3]); prefix = w.length === 5 ? wildcardPrefix(w[4]) : 32; }
    if (net == null || prefix == null) return err('% Standard ACLs need a valid address and a contiguous wildcard mask');
    dev.stdAcls = dev.stdAcls || {};
    const list = dev.stdAcls[id] = dev.stdAcls[id] || [];
    const entry = { action, net: M.networkOf(net, prefix), prefix };
    if (!list.some(e => e.action === entry.action && e.net === entry.net && e.prefix === entry.prefix)) list.push(entry);
    syncNat(dev); return ok('');
  }
  if (w[0] === 'no' && w[1] === 'access-list' && /^\d+$/.test(w[2] || '') && Number(w[2]) <= 99 && w.length === 3) {
    if (!dev.stdAcls || !dev.stdAcls[w[2]]) return err('% Access list ' + w[2] + ' not found');
    delete dev.stdAcls[w[2]]; syncNat(dev); return ok('');
  }

  // ip nat inside source static [tcp|udp <local> <lport> interface <if> <gport>]
  // ip nat inside source list <acl> interface <if> overload
  if ((w[0] === 'ip' || (w[0] === 'no' && w[1] === 'ip')) && w.includes('nat') && w.includes('source')) {
    if (!routingCapable(dev)) return undefined;
    const neg = w[0] === 'no', a = neg ? w.slice(1) : w;
    if (a[1] !== 'nat' || a[2] !== 'inside' || a[3] !== 'source') return err('% Use ip nat inside source static|list ...');
    dev.iosNat = dev.iosNat || { statics: [], lists: [] };
    if (a[4] === 'static' && ['tcp', 'udp'].includes(a[5]) && a[8] === 'interface' && a.length === 11) {
      const local = v4(a[6]), lport = Number(a[7]), oif = c.h.iface(dev, a[9]), gport = Number(a[10]);
      if (local == null || !oif || !Number.isInteger(lport) || !Number.isInteger(gport) || lport < 1 || gport < 1 || lport > 65535 || gport > 65535)
        return err('% Use ip nat inside source static tcp|udp <local-ip> <local-port> interface <outside-if> <global-port>');
      if (lport !== gport) return err('% This simulator forwards to the same port; use matching local and global ports');
      const same = s => s.proto === a[5] && s.oif === oif && s.port === gport;
      if (neg) {
        const before = dev.iosNat.statics.length; dev.iosNat.statics = dev.iosNat.statics.filter(s => !same(s));
        if (before === dev.iosNat.statics.length) return err('% Static translation not found');
      } else dev.iosNat.statics = dev.iosNat.statics.filter(s => !same(s)).concat([{ proto: a[5], local, port: gport, oif }]);
      syncNat(dev); return ok('');
    }
    if (a[4] === 'list' && a[5] && a[6] === 'interface' && a[7] && a[8] === 'overload' && a.length === 9) {
      const oif = c.h.iface(dev, a[7]); if (!oif) return err('% Invalid interface ' + a[7]);
      const same = l => l.acl === a[5] && l.oif === oif;
      if (neg) {
        const before = dev.iosNat.lists.length; dev.iosNat.lists = dev.iosNat.lists.filter(l => !same(l));
        if (before === dev.iosNat.lists.length) return err('% Dynamic mapping not found');
      } else dev.iosNat.lists = dev.iosNat.lists.filter(l => !same(l)).concat([{ acl: a[5], oif }]);
      syncNat(dev); return ok('');
    }
    return err('% Supported: ip nat inside source list <acl> interface <if> overload | ip nat inside source static tcp|udp <local-ip> <port> interface <if> <port>');
  }

  // interface Loopback<n> — a virtual interface that is always up
  if (w[0] === 'interface' && loopbackName(w.slice(1).join(''))) {
    if (!routingCapable(dev)) return undefined;
    const name = loopbackName(w.slice(1).join(''));
    if (!dev.ifaces[name]) dev.ifaces[name] = { kind: 'loopback', up: true, ios: true };
    cli.iosIface = name; cli.iosMode = 'interface'; return ok('');
  }
  if (w[0] === 'no' && w[1] === 'interface' && loopbackName(w.slice(2).join(''))) {
    const name = loopbackName(w.slice(2).join(''));
    if (!dev.ifaces[name] || dev.ifaces[name].kind !== 'loopback') return err('% Interface ' + name + ' not found');
    delete dev.ifaces[name]; c.h.applyOspfNetworks(dev); return ok('');
  }

  // interface Tunnel<n>
  if (w[0] === 'interface' && tunnelName(w.slice(1).join(''))) {
    if (!routingCapable(dev)) return undefined;
    const name = tunnelName(w.slice(1).join(''));
    if (!dev.ifaces[name]) dev.ifaces[name] = { kind: 'tunnel', up: true, ios: true };
    cli.iosIface = name; cli.iosMode = 'interface'; return ok('');
  }
  if (w[0] === 'no' && w[1] === 'interface' && tunnelName(w.slice(2).join(''))) {
    const name = tunnelName(w.slice(2).join(''));
    if (!dev.ifaces[name] || dev.ifaces[name].kind !== 'tunnel') return err('% Interface ' + name + ' not found');
    delete dev.ifaces[name]; return ok('');
  }

  // ip route <net> <mask> Tunnel<n>   — steer a protected subnet into a tunnel
  if (w[0] === 'ip' && w[1] === 'route' && w.length === 5 && tunnelName(w[4])) {
    if (!routingCapable(dev)) return undefined;
    const name = tunnelName(w[4]), net = v4(w[2]), prefix = maskPrefix(w[3]);
    if (net == null || prefix == null) return err('% Invalid destination network or mask');
    if (!dev.ifaces[name] || dev.ifaces[name].kind !== 'tunnel') return err('% Interface ' + name + ' does not exist');
    dev.ifaces[name].remote = { net: M.networkOf(net, prefix), prefix }; return ok('');
  }
  if (w[0] === 'no' && w[1] === 'ip' && w[2] === 'route' && w.length === 6 && tunnelName(w[5])) {
    const t = dev.ifaces[tunnelName(w[5])]; if (!t || !t.remote) return err('% Route not found');
    delete t.remote; return ok('');
  }

  // IPv6 routing
  if (c.lower === 'ipv6 unicast-routing') { if (!routingCapable(dev)) return undefined; dev.ipv6Routing = true; return ok(''); }
  if (c.lower === 'no ipv6 unicast-routing') { if (!routingCapable(dev)) return undefined; dev.ipv6Routing = false; return ok(''); }
  if ((w[0] === 'ipv6' || (w[0] === 'no' && w[1] === 'ipv6')) && w.includes('route')) {
    if (!routingCapable(dev)) return undefined;
    const neg = w[0] === 'no', a = neg ? w.slice(1) : w;
    if (a[1] !== 'route' || a.length !== 4) return err('% Use ipv6 route <prefix>/<length> <next-hop>');
    const target = M.cidr6(a[2]), via = M.ip6(a[3]);
    if (!target || via == null) return err('% Invalid IPv6 prefix or next hop');
    const dest = M.ip6Str(target.net), viaStr = M.ip6Str(via);
    const same = r => r.prefix === target.prefix && M.ip6(r.dest) === target.net;
    if (neg) {
      const before = (dev.routes6 || []).length; dev.routes6 = (dev.routes6 || []).filter(r => !same(r));
      return before === dev.routes6.length ? err('% Route not found') : ok('');
    }
    if (!M.directIface6(dev, viaStr)) return err('% Next hop ' + a[3] + ' is not on a connected IPv6 subnet');
    dev.routes6 = (dev.routes6 || []).filter(r => !same(r)).concat([{ dest, prefix: target.prefix, via: viaStr }]);
    return ok('');
  }

  // crypto isakmp key <key> address <peer>
  if ((w[0] === 'crypto' || (w[0] === 'no' && w[1] === 'crypto')) && w.includes('isakmp')) {
    if (!routingCapable(dev)) return undefined;
    const neg = w[0] === 'no', a = neg ? raw.split(/\s+/).slice(1) : raw.split(/\s+/);
    if (a[1].toLowerCase() !== 'isakmp' || a[2].toLowerCase() !== 'key' || !a[3] || (a[4] || '').toLowerCase() !== 'address' || v4(a[5]) == null || a.length !== 6)
      return err('% Use crypto isakmp key <pre-shared-key> address <peer-ip>');
    dev.isakmpKeys = dev.isakmpKeys || {};
    if (neg) { if (dev.isakmpKeys[a[5]] !== a[3]) return err('% Key not found'); delete dev.isakmpKeys[a[5]]; }
    else dev.isakmpKeys[a[5]] = a[3];
    syncTunnelKeys(dev); return ok('');
  }
  // crypto pki trustpoint <name> / crypto pki authenticate <name>
  if (w[0] === 'crypto' && w[1] === 'pki' && ['trustpoint', 'authenticate'].includes(w[2]) && w[3] && w.length === 4) {
    if (!routingCapable(dev)) return undefined;
    const name = raw.split(/\s+/)[3];
    dev.trustpoints = dev.trustpoints || {};
    if (w[2] === 'trustpoint') { dev.trustpoints[name] = dev.trustpoints[name] || { authenticated: false }; cli.iosTrustpoint = name; cli.iosMode = 'pki'; return ok(''); }
    if (!dev.trustpoints[name]) return err('% Trustpoint ' + name + ' is not defined; create it with crypto pki trustpoint ' + name);
    dev.trustpoints[name].authenticated = true;
    dev.trustedCAs = dev.trustedCAs || []; if (!dev.trustedCAs.includes(name)) dev.trustedCAs.push(name);
    return ok('Certificate has the following attributes:\n  Issuer: CN=' + name + '\n% Certificate accepted.');
  }
  if (w[0] === 'no' && w[1] === 'crypto' && w[2] === 'pki' && w[3] === 'trustpoint' && w[4]) {
    const name = raw.split(/\s+/)[4]; if (!dev.trustpoints || !dev.trustpoints[name]) return err('% Trustpoint not found');
    delete dev.trustpoints[name]; dev.trustedCAs = (dev.trustedCAs || []).filter(x => x !== name); return ok('');
  }
  return undefined;
}

/* ---------- interface configuration ---------- */
function interfaceConfig(c) {
  const { cli, dev, words: w } = c, name = cli.iosIface, p = dev.ifaces[name];
  if (!p) return undefined;
  const neg = w[0] === 'no', a = neg ? w.slice(1) : w;

  // ip ospf <process-id> area <area-id>
  if (a[0] === 'ip' && a[1] === 'ospf' && a[3] === 'area' && a.length === 5) {
    if (!routingCapable(dev)) return undefined;
    const pid = Number(a[2]), area = c.h.ospfAreaId(a[4]);
    if (!Number.isInteger(pid) || pid < 1 || pid > 65535 || area == null) return err('% Use ip ospf <1-65535> area <area-id>');
    if (dev.ospf && dev.ospf.processId != null && dev.ospf.processId !== pid) return err('% OSPF process ' + dev.ospf.processId + ' is already running; this simulator supports one process');
    if (neg) {
      if (!p.ospfIface || p.ospfIface.area !== area) return err('% OSPF area ' + a[4] + ' is not configured on ' + name);
      delete p.ospfIface; c.h.applyOspfNetworks(dev); return ok('');
    }
    dev.ospf = dev.ospf || { processId: pid, networks: [], passiveInterfaces: [] };
    if (dev.ospf.processId == null) dev.ospf.processId = pid;
    p.ospfIface = { pid, area }; c.h.applyOspfNetworks(dev); return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'ospf' && a[2] && !/^\d+$/.test(a[2])) {
    if (!routingCapable(dev)) return undefined;
    return ospfInterface(c, p, neg, a);
  }
  // bandwidth <kbit/s> — the value OSPF divides the reference bandwidth by
  if (a[0] === 'bandwidth') {
    if (!routingCapable(dev)) return undefined;
    if (neg) { delete p.bandwidth; return ok(''); }
    const n = num(a[1], 1, 10000000); if (n == null || a.length !== 2) return err('% Use bandwidth <1-10000000> (kbit/s)');
    p.bandwidth = n; return ok('');
  }
  // ip mtu <bytes>
  if (a[0] === 'ip' && a[1] === 'mtu') {
    if (!routingCapable(dev)) return undefined;
    if (neg) { delete p.mtu; return ok(''); }
    const n = num(a[2], 68, 9216); if (n == null || a.length !== 3) return err('% Use ip mtu <68-9216>');
    p.mtu = n; return ok('');
  }

  // ipv6 address <addr>/<len> | no ipv6 address
  if (a[0] === 'ipv6' && a[1] === 'address') {
    if (neg) { if (p.ip6 == null) return err('% No IPv6 address on ' + name); delete p.ip6; delete p.mask6; return ok(''); }
    if (a.length !== 3) return err('% Use ipv6 address <address>/<prefix-length>');
    const v6 = M.cidr6(a[2]), addr = M.ip6(String(a[2]).split('/')[0]);
    if (!v6 || addr == null) return err('% Invalid IPv6 address or prefix length');
    for (const [id, other] of Object.entries(cli.net.devices))
      for (const [otherIf, f] of Object.entries(other.ifaces || {}))
        if (f.up !== false && f.ip6 != null && M.ip6(f.ip6) === addr && !(id === cli.cur && otherIf === name))
          return err('% ' + M.ip6Str(addr) + ' overlaps with ' + id + ' ' + otherIf);
    p.ip6 = M.ip6Str(addr); p.mask6 = v6.prefix; return ok('');
  }

  // ip nat inside | outside
  if (a[0] === 'ip' && a[1] === 'nat' && ['inside', 'outside'].includes(a[2]) && a.length === 3) {
    if (!routingCapable(dev)) return undefined;
    if (neg) { if (p.natRole === a[2]) delete p.natRole; }
    else p.natRole = a[2];
    syncNat(dev); return ok('');
  }

  // tunnel source / destination / mode (Tunnel interfaces only)
  if (a[0] === 'tunnel') {
    if (p.kind !== 'tunnel') return err('% Tunnel commands are only valid on a Tunnel interface');
    if (a[1] === 'mode') return a.slice(2).join(' ') === 'gre ip' ? ok('') : err('% This simulator supports tunnel mode gre ip');
    if (a[1] === 'source' && a.length === 3) {
      if (neg) { delete p.tunnelSrc; delete p.tunnelSrcIf; return ok(''); }
      const addr = v4(a[2]);
      if (addr != null) { if (!Object.values(dev.ifaces).some(f => f.ip === addr)) return err('% ' + a[2] + ' is not an address on this router'); p.tunnelSrc = addr; delete p.tunnelSrcIf; return ok(''); }
      const src = c.h.iface(dev, a[2]);
      if (!src || dev.ifaces[src].kind === 'tunnel' || dev.ifaces[src].ip == null) return err('% Tunnel source must be an interface with an IPv4 address');
      p.tunnelSrc = dev.ifaces[src].ip; p.tunnelSrcIf = src; return ok('');
    }
    if (a[1] === 'destination' && a.length === 3) {
      if (neg) { delete p.tunnelDest; syncTunnelKeys(dev); return ok(''); }
      const addr = v4(a[2]); if (addr == null) return err('% Invalid tunnel destination');
      p.tunnelDest = addr; syncTunnelKeys(dev); return ok('');
    }
    return err('% Use tunnel source <interface|ip>, tunnel destination <ip>, or tunnel mode gre ip');
  }
  return undefined;
}

/* ---------- router bgp ---------- */
function routerBgp(c) {
  const { dev, words: w } = c, cfg = ensureBgp(dev);
  const neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (a[0] === 'bgp' && a[1] === 'router-id' && a.length === 3) {
    if (neg) { delete cfg.routerId; return ok(''); }
    const id = v4(a[2]); if (id == null || id === 0) return err('% Invalid router ID'); cfg.routerId = id; return ok('');
  }
  if (a[0] === 'neighbor' && a[1]) {
    const ip = v4(a[1]); if (ip == null) return err('% Invalid neighbor address');
    const n = cfg.neighbors.find(x => x.ip === ip);
    if (a[2] === 'remote-as' && a.length === 4) {
      const ras = Number(a[3]); if (!asnOk(ras)) return err('% Remote AS must be 1-4294967295');
      if (neg) { if (!n) return err('% Neighbor not found'); cfg.neighbors = cfg.neighbors.filter(x => x !== n); return ok(''); }
      if (n) n.remoteAs = ras; else cfg.neighbors.push({ ip, remoteAs: ras });
      return ok('');
    }
    if (neg && a.length === 2) { if (!n) return err('% Neighbor not found'); cfg.neighbors = cfg.neighbors.filter(x => x !== n); return ok(''); }
    if (!n) return err('% Specify remote-as or peer-group commands first');
    if (a[2] === 'prefix-list' && a[3] && ['in', 'out'].includes(a[4]) && a.length === 5) {
      const name = c.raw.split(/\s+/)[neg ? 4 : 3].toUpperCase(), key = a[4] === 'in' ? 'inPrefixList' : 'outPrefixList';
      if (neg) { if (n[key] !== name) return err('% Prefix-list ' + name + ' is not applied ' + a[4]); delete n[key]; return ok(''); }
      n[key] = name; return ok('');
    }
    if (a[2] === 'description') { if (neg) delete n.description; else n.description = c.raw.split(/\s+/).slice(3).join(' '); return ok(''); }
    if (a[2] === 'shutdown' && a.length === 3) { if (neg) delete n.shutdown; else n.shutdown = true; return ok(''); }
    return err('% Supported neighbor options: remote-as, prefix-list <name> in|out, description, shutdown');
  }
  // network <a.b.c.d> mask <m.m.m.m>
  if (a[0] === 'network' && a[1]) {
    const addr = v4(a[1]); let prefix = null;
    if (a[2] === 'mask' && a.length === 4) prefix = maskPrefix(a[3]);
    else if (a.length === 2 && addr != null) { const o = addr >>> 24; prefix = o < 128 ? 8 : o < 192 ? 16 : 24; }
    if (addr == null || prefix == null) return err('% Use network <network> mask <subnet-mask>');
    if (M.networkOf(addr, prefix) !== addr) return err('% Network ' + a[1] + ' does not match mask ' + prefixMask(prefix) + '; use the network address');
    const text = M.ipStr(addr) + '/' + prefix;
    if (neg) { const before = cfg.networks.length; cfg.networks = cfg.networks.filter(x => x !== text); return before === cfg.networks.length ? err('% Network not found') : ok(''); }
    if (!cfg.networks.includes(text)) cfg.networks.push(text);
    return ok('');
  }
  return err('% Supported under router bgp: bgp router-id, neighbor <ip> remote-as|prefix-list|description|shutdown, network <net> mask <mask>');
}

function pkiTrustpoint(c) {
  const a = c.words;
  if (a[0] === 'enrollment' && ['terminal', 'url'].includes(a[1])) return ok('');
  if (a[0] === 'revocation-check' && a[1]) return ok('');
  if (a[0] === 'subject-name' || a[0] === 'rsakeypair') return ok('');
  return err('% Supported in trustpoint mode: enrollment terminal|url, revocation-check, subject-name, rsakeypair; then exit and run crypto pki authenticate ' + c.cli.iosTrustpoint);
}

/* ---------- show commands ---------- */
function show(c, q) {
  const { cli, dev } = c, net = cli.net;
  if (routingCapable(dev)) { const r = showRouting(net, cli.cur, dev, q, c.h.iface); if (r) return r; }
  if (q === 'ip nat translations' || q === 'ip nat statistics') {
    if (!routingCapable(dev)) return undefined;
    const rows = (dev.nat || []).map(r => r.kind === 'dnat'
      ? (r.proto || 'tcp').padEnd(5) + (M.ipStr(dev.ifaces[r.oif] && dev.ifaces[r.oif].ip || 0) + ':' + r.dport).padEnd(22) + (M.ipStr(r.toIp) + ':' + r.dport).padEnd(22) + '---'
      : '---  '.padEnd(5) + (M.ipStr(dev.ifaces[r.oif] && dev.ifaces[r.oif].ip || 0)).padEnd(22) + (M.ipStr(r.srcNet.net) + '/' + r.srcNet.prefix + ' (overload)').padEnd(22) + '---');
    if (q === 'ip nat statistics') {
      const ifs = role => Object.entries(dev.ifaces).filter(([, p]) => p.natRole === role).map(([n]) => n).join(', ') || '(none)';
      return ok('Outside interfaces:\n  ' + ifs('outside') + '\nInside interfaces:\n  ' + ifs('inside') + '\nActive translation rules: ' + rows.length);
    }
    return ok('Pro  Inside global         Inside local          Outside global\n' + (rows.join('\n') || '(no translations — check ip nat inside/outside and the source statements)'));
  }
  if (q === 'ip prefix-list' || q.startsWith('ip prefix-list ')) {
    const want = q.split(' ')[2] && q.split(' ')[2].toUpperCase();
    const lists = Object.entries(dev.bgp && dev.bgp.prefixLists || {}).filter(([n]) => !want || n === want);
    if (!lists.length) return ok(want ? '% Prefix-list ' + want + ' not found' : '(no prefix-lists configured)');
    return ok(lists.map(([n, es]) => 'ip prefix-list ' + n + ': ' + es.length + ' entries\n' + es.map(e => '   seq ' + e.seq + ' ' + e.action + ' ' + M.ipStr(e.dest) + '/' + e.mask + (e.ge != null ? ' ge ' + e.ge : '') + (e.le != null ? ' le ' + e.le : '')).join('\n')).join('\n'));
  }
  if (q === 'ipv6 interface brief' || q === 'ipv6 int brief') {
    return ok(Object.entries(dev.ifaces).map(([n, p]) => n.padEnd(22) + '[' + (p.up === false ? 'administratively down/down' : 'up/up') + ']\n    ' + (p.ip6 != null ? p.ip6 + '/' + p.mask6 : 'unassigned')).join('\n'));
  }
  if (q === 'ipv6 route') {
    if (!routingCapable(dev)) return undefined;
    const rows = [];
    for (const [n, p] of Object.entries(dev.ifaces)) if (p.ip6 != null && p.up !== false) {
      rows.push('C   ' + M.ip6Str(M.networkOf6(M.ip6(p.ip6), p.mask6)) + '/' + p.mask6 + ' [0/0]\n     via ' + n + ', directly connected');
      rows.push('L   ' + p.ip6 + '/128 [0/0]\n     via ' + n + ', receive');
    }
    for (const r of dev.routes6 || []) rows.push('S   ' + (r.prefix === 0 ? '::' : r.dest) + '/' + r.prefix + ' [1/0]\n     via ' + r.via);
    return ok('IPv6 Routing Table - default' + (dev.ipv6Routing === false ? ' (ipv6 unicast-routing is disabled)' : '') + '\nCodes: C - Connected, L - Local, S - Static\n' + (rows.join('\n') || '(no IPv6 routes)'));
  }
  if (q === 'crypto isakmp sa') {
    if (!routingCapable(dev)) return undefined;
    const rows = Object.entries(dev.ifaces).filter(([, p]) => p.kind === 'tunnel').map(([n, p]) =>
      (p.tunnelDest != null ? M.ipStr(p.tunnelDest) : '-').padEnd(16) + (p.tunnelSrc != null ? M.ipStr(p.tunnelSrc) : '-').padEnd(16) +
      (M.tunnelEstablished(net, cli.cur, n) ? 'QM_IDLE' : 'MM_NO_STATE').padEnd(13) + (p.key != null ? 'psk' : 'rsa-sig') + '  ' + n);
    return ok('IPv4 Crypto ISAKMP SA\ndst             src             state        auth  tunnel\n' + (rows.join('\n') || '(no ISAKMP SAs)'));
  }
  if (q === 'crypto pki trustpoints') {
    if (!routingCapable(dev)) return undefined;
    const tps = Object.entries(dev.trustpoints || {});
    return ok(tps.length ? tps.map(([n, t]) => 'Trustpoint ' + n + ':\n    ' + (t.authenticated ? 'CA certificate configured (authenticated)' : 'CA certificate not yet authenticated — run crypto pki authenticate ' + n)).join('\n') : '(no trustpoints configured)');
  }
  const tm = /^interfaces? (tu(?:nnel)?\s*\d+)$/.exec(q);
  if (tm) {
    const name = tunnelName(tm[1]), p = name && dev.ifaces[name];
    if (!p || p.kind !== 'tunnel') return err('% Invalid interface');
    const up = M.tunnelEstablished(net, cli.cur, name);
    return ok(name + ' is up, line protocol is ' + (up ? 'up' : 'down') + '\n  Tunnel source ' + (p.tunnelSrc != null ? M.ipStr(p.tunnelSrc) + (p.tunnelSrcIf ? ' (' + p.tunnelSrcIf + ')' : '') : 'not set') +
      ', destination ' + (p.tunnelDest != null ? M.ipStr(p.tunnelDest) : 'not set') + '\n  Tunnel protocol/transport GRE/IP' +
      (p.remote ? '\n  Protected network ' + M.ipStr(p.remote.net) + '/' + p.remote.prefix : '') + '\n  Authentication: ' + (p.key != null ? 'pre-shared key' : 'certificates'));
  }
  return undefined;
}

/* ---------- OSPF: interface tuning and router ospf sub-commands ---------- */
function num(v, lo, hi) { const n = Number(v); return /^\d+$/.test(String(v == null ? '' : v)) && n >= lo && n <= hi ? n : null; }
function ospfInterface(c, p, neg, a) {
  const raw = c.raw.trim().split(/\s+/).slice(neg ? 1 : 0);   // keys keep their case
  const setNum = (field, lo, hi, usage) => {
    if (neg) { delete p[field]; return ok(''); }
    const n = num(a[3], lo, hi); if (n == null || a.length !== 4) return err('% Use ' + usage);
    p[field] = n; return ok('');
  };
  switch (a[2]) {
    case 'cost': return setNum('ospfCost', 1, 65535, 'ip ospf cost <1-65535>');
    case 'priority': return setNum('ospfPriority', 0, 255, 'ip ospf priority <0-255>');
    case 'hello-interval': return setNum('ospfHello', 1, 65535, 'ip ospf hello-interval <1-65535>');
    case 'dead-interval': return setNum('ospfDead', 1, 65535, 'ip ospf dead-interval <1-65535>');
    case 'network':
      if (neg) { delete p.ospfNetwork; return ok(''); }
      if (a.length !== 4 || !['point-to-point', 'broadcast'].includes(a[3])) return err('% Use ip ospf network point-to-point | broadcast');
      p.ospfNetwork = a[3]; return ok('');
    case 'authentication':
      if (neg) { delete p.ospfAuth; return ok(''); }
      if (a.length === 3) p.ospfAuth = 'text';
      else if (a.length === 4 && a[3] === 'message-digest') p.ospfAuth = 'md5';
      else if (a.length === 4 && a[3] === 'null') p.ospfAuth = 'null';
      else return err('% Use ip ospf authentication [message-digest | null]');
      return ok('');
    case 'authentication-key':
      if (neg) { delete p.ospfAuthKey; return ok(''); }
      if (a.length !== 4) return err('% Use ip ospf authentication-key <key>');
      p.ospfAuthKey = raw[3].slice(0, 8); return ok('');   // IOS keeps the first 8 characters
    case 'message-digest-key': {
      const id = num(a[3], 1, 255);
      if (neg) { if (id == null || !p.ospfMd5Key || p.ospfMd5Key.id !== id) return err('% Key ' + a[3] + ' is not configured'); delete p.ospfMd5Key; return ok(''); }
      if (id == null || a[4] !== 'md5' || a.length !== 6) return err('% Use ip ospf message-digest-key <1-255> md5 <key>');
      p.ospfMd5Key = { id, key: raw[5] }; return ok('');
    }
    case 'mtu-ignore':
      if (a.length !== 3) return err('% Use ip ospf mtu-ignore');
      if (neg) delete p.ospfMtuIgnore; else p.ospfMtuIgnore = true; return ok('');
  }
  return err('% Use ip ospf cost | priority | network | hello-interval | dead-interval | authentication | authentication-key | message-digest-key | mtu-ignore');
}
// Parse "[always] [subnets] [metric <n>] [metric-type 1|2]" into an options object.
function externalOptions(words, allowed) {
  const cfg = {};
  for (let i = 0; i < words.length; i++) {
    const x = words[i];
    if (x === 'always' && allowed.includes('always')) cfg.always = true;
    else if (x === 'subnets' && allowed.includes('subnets')) cfg.subnets = true;
    else if (x === 'metric') { const n = num(words[++i], 0, 16777214); if (n == null) return null; cfg.metric = n; }
    else if (x === 'metric-type') { const n = num(words[++i], 1, 2); if (n == null) return null; cfg.metricType = n; }
    else return null;
  }
  return cfg;
}
function routerOspf(c) {
  const { dev, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, o = dev.ospf;
  if (a[0] === 'area' && a.length >= 3) {
    const id = c.h.ospfAreaId(a[1]); if (id == null) return err('% Invalid area ID');
    o.areas = o.areas || {};
    const A = o.areas[id] = o.areas[id] || {};
    const done = r => { if (!Object.keys(A).length) delete o.areas[id]; return r; };
    const rest = a.slice(2);
    if (rest[0] === 'stub' || rest[0] === 'nssa') {
      const allowed = rest[0] === 'stub' ? ['no-summary'] : ['no-summary', 'default-information-originate'];
      const opts = rest.slice(1);
      if (opts.some(x => !allowed.includes(x))) return done(err('% Use area <id> ' + rest[0] + ' [' + allowed.join('] [') + ']'));
      if (id === '0') return done(err('% OSPF: Backbone can not be configured as ' + rest[0] + ' area'));
      if (neg) {
        if (A.type !== rest[0]) return done(err('% Area ' + a[1] + ' is not a ' + rest[0] + ' area'));
        if (opts.includes('no-summary')) delete A.noSummary;
        if (opts.includes('default-information-originate')) delete A.nssaDefault;
        if (!opts.length) { delete A.type; delete A.noSummary; delete A.nssaDefault; }
        return done(ok(''));
      }
      if (A.type !== rest[0]) { delete A.noSummary; delete A.nssaDefault; }
      A.type = rest[0];
      if (opts.includes('no-summary')) A.noSummary = true;
      if (opts.includes('default-information-originate')) A.nssaDefault = true;
      return done(ok(''));
    }
    if (rest[0] === 'range') {
      const dest = v4(rest[1]), prefix = maskPrefix(rest[2]);
      if (dest == null || prefix == null || rest.length > 4 || (rest[3] && rest[3] !== 'not-advertise')) return done(err('% Use area <id> range <address> <mask> [not-advertise]'));
      const net = M.networkOf(dest, prefix);
      A.ranges = (A.ranges || []).filter(r => !(r.dest === net && r.mask === prefix));
      if (!neg) A.ranges.push({ dest: net, mask: prefix, notAdvertise: rest[3] === 'not-advertise' });
      if (!A.ranges.length) delete A.ranges;
      return done(ok(''));
    }
    if (rest[0] === 'authentication') {
      if (rest.length > 2 || (rest[1] && rest[1] !== 'message-digest')) return done(err('% Use area <id> authentication [message-digest]'));
      if (neg) delete A.auth; else A.auth = rest[1] ? 'md5' : 'text';
      return done(ok(''));
    }
    if (rest[0] === 'default-cost') {
      if (neg) { delete A.defaultCost; return done(ok('')); }
      const n = num(rest[1], 0, 16777215); if (n == null || rest.length !== 2) return done(err('% Use area <id> default-cost <0-16777215>'));
      A.defaultCost = n; return done(ok(''));
    }
    return done(err('% Use area <id> stub | nssa | range | authentication | default-cost'));
  }
  if (a[0] === 'default-information' && a[1] === 'originate') {
    if (neg) { delete o.defaultOriginate; return ok(''); }
    const cfg = externalOptions(a.slice(2), ['always']);
    if (!cfg) return err('% Use default-information originate [always] [metric <n>] [metric-type 1|2]');
    o.defaultOriginate = cfg; return ok('');
  }
  if (a[0] === 'redistribute') {
    if (!['static', 'connected'].includes(a[1])) return err('% Redistribution into OSPF covers static and connected routes here: redistribute static | connected [subnets] [metric <n>] [metric-type 1|2]');
    o.redistribute = o.redistribute || {};
    if (neg) { delete o.redistribute[a[1]]; if (!Object.keys(o.redistribute).length) delete o.redistribute; return ok(''); }
    const cfg = externalOptions(a.slice(2), ['subnets']);
    if (!cfg) return err('% Use redistribute ' + a[1] + ' [subnets] [metric <n>] [metric-type 1|2]');
    o.redistribute[a[1]] = cfg; return ok('');
  }
  if (a[0] === 'auto-cost' && a[1] === 'reference-bandwidth') {
    if (neg) { delete o.referenceBandwidth; return ok(''); }
    const n = num(a[2], 1, 4294967); if (n == null || a.length !== 3) return err('% Use auto-cost reference-bandwidth <1-4294967> (Mbit/s)');
    o.referenceBandwidth = n;
    return ok('% OSPF: Reference bandwidth is changed.\n        Please ensure reference bandwidth is consistent across all routers.');
  }
  if (a[0] === 'distance') {
    if (neg) { delete o.distance; return ok(''); }
    const n = num(a[1], 1, 255); if (n == null || a.length !== 2) return err('% Use distance <1-255>');
    o.distance = n; return ok('');
  }
  if (a[0] === 'passive-interface' && a.length === 2) {
    o.passiveInterfaces = o.passiveInterfaces || [];
    if (a[1] === 'default') {
      if (neg) delete o.passiveDefault; else { o.passiveDefault = true; o.passiveInterfaces = []; }
      o.activeInterfaces = []; return ok('');
    }
    const name = c.h.iface(dev, a[1]); if (!name) return err('% Invalid interface');
    o.activeInterfaces = (o.activeInterfaces || []).filter(x => x !== name);
    o.passiveInterfaces = o.passiveInterfaces.filter(x => x !== name);
    if (neg && o.passiveDefault) o.activeInterfaces.push(name);
    if (!neg && !o.passiveDefault) o.passiveInterfaces.push(name);
    return ok('');
  }
  return undefined;
}
function runConfigOspf(dev) {
  const o = dev.ospf, out = [];
  if (o.passiveDefault) { out.push(' passive-interface default'); for (const n of o.activeInterfaces || []) out.push(' no passive-interface ' + n); }
  else for (const n of o.passiveInterfaces || []) out.push(' passive-interface ' + n);
  if (o.referenceBandwidth) out.push(' auto-cost reference-bandwidth ' + o.referenceBandwidth);
  for (const [id, A] of Object.entries(o.areas || {})) {
    if (A.auth) out.push(' area ' + id + ' authentication' + (A.auth === 'md5' ? ' message-digest' : ''));
    if (A.type) out.push(' area ' + id + ' ' + A.type + (A.noSummary ? ' no-summary' : '') + (A.nssaDefault ? ' default-information-originate' : ''));
    if (A.defaultCost != null) out.push(' area ' + id + ' default-cost ' + A.defaultCost);
    for (const r of A.ranges || []) out.push(' area ' + id + ' range ' + M.ipStr(r.dest) + ' ' + prefixMask(r.mask) + (r.notAdvertise ? ' not-advertise' : ''));
  }
  const ext = cfg => (cfg.metric != null ? ' metric ' + cfg.metric : '') + (cfg.metricType ? ' metric-type ' + cfg.metricType : '');
  for (const [src, cfg] of Object.entries(o.redistribute || {})) out.push(' redistribute ' + src + (cfg.subnets ? ' subnets' : '') + ext(cfg));
  if (o.defaultOriginate) out.push(' default-information originate' + (o.defaultOriginate.always ? ' always' : '') + ext(o.defaultOriginate));
  if (o.distance != null) out.push(' distance ' + o.distance);
  return out;
}

/* ---------- routing table and OSPF verification ---------- */
const NET_TYPE_LABEL = { broadcast: 'BROADCAST', 'point-to-point': 'POINT_TO_POINT', loopback: 'LOOPBACK', 'non-broadcast': 'NON_BROADCAST' };
const hms = sec => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(x => String(x).padStart(2, '0')).join(':');
const areaName = a => a === '0' ? 'BACKBONE(0)' : a;
function routeTable(net, devId, dev, filter) {
  const rows = [];
  for (const [name, p] of Object.entries(dev.ifaces || {})) {
    if (p.ip == null || p.up === false) continue;
    rows.push({ dest: M.networkOf(p.ip, p.mask), mask: p.mask, code: 'C', text: ' is directly connected, ' + name });
    if (p.mask < 32) rows.push({ dest: p.ip, mask: 32, code: 'L', text: ' is directly connected, ' + name });
  }
  for (const [name, p] of Object.entries(dev.ifaces || {})) if (p.kind === 'tunnel' && p.remote) rows.push({ dest: p.remote.net, mask: p.remote.prefix, code: 'S', text: ' is directly connected, ' + name });
  const groups = new Map();
  for (const r of M.allRoutes(net, devId)) { const k = r.dest + '/' + r.mask; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  for (const list of groups.values()) {
    const r = list[0], ad = M.adminDistance(r);
    const code = r.proto === 'ospf' ? r.code : r.proto === 'bgp' ? 'B' : 'S';
    const metric = r.proto === 'ospf' ? r.metric : 0;
    const vias = list.map(x => '[' + ad + '/' + metric + '] via ' + M.ipStr(x.via) + (x.iface ? ', ' + x.iface : ''));
    rows.push({ dest: r.dest, mask: r.mask, code, text: ' ' + vias[0], more: vias.slice(1) });
  }
  const shown = rows.filter(r => !filter || filter(r)).sort((a, b) => a.dest - b.dest || a.mask - b.mask || (a.code === 'C' ? -1 : 1));
  const lines = shown.map(r => {
    const code = r.mask === 0 ? r.code.replace(/^([A-Z])\s?/, '$1*') : r.code;
    const head = code.padEnd(9) + M.ipStr(r.dest) + '/' + r.mask;
    return [head + r.text, ...(r.more || []).map(m => ' '.repeat(head.length) + ' ' + m)].join('\n');
  });
  return lines;
}
function showRouting(net, devId, dev, q, ifaceOf) {
  if (q === 'ip route' || q === 'route' || q === 'ip route ospf' || q === 'ip route static' || q === 'ip route connected') {
    const def = M.allRoutes(net, devId).find(r => r.mask === 0);
    const filter = q.endsWith('ospf') ? r => r.code.startsWith('O') : q.endsWith('static') ? r => r.code === 'S' : q.endsWith('connected') ? r => r.code === 'C' || r.code === 'L' : null;
    const lines = routeTable(net, devId, dev, filter);
    return ok('Codes: L - local, C - connected, S - static, B - BGP\n       O - OSPF, IA - OSPF inter area\n       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2\n       E1 - OSPF external type 1, E2 - OSPF external type 2\n       * - candidate default\n\n' +
      (def ? 'Gateway of last resort is ' + M.ipStr(def.via) + ' to network 0.0.0.0' : 'Gateway of last resort is not set') + '\n\n' + lines.join('\n'));
  }
  const O = M.OSPF, o = dev.ospf;
  const ospfIfaces = () => Object.keys(dev.ifaces || {}).filter(n => dev.ifaces[n].ospf != null);
  if (q === 'ip protocols') {
    const out = [];
    if (o && o.processId != null) {
      const areas = [...O.areasOf(dev)], kinds = t => areas.filter(a => O.areaType(dev, a) === t).length;
      out.push('Routing Protocol is "ospf ' + o.processId + '"', '  Router ID ' + M.ipStr(O.routerId(dev)));
      if (O.isABR(dev)) out.push('  It is an area border router');
      if (O.isASBR(dev)) out.push('  It is an autonomous system boundary router');
      out.push('  Number of areas in this router is ' + areas.length + '. ' + kinds('normal') + ' normal ' + kinds('stub') + ' stub ' + kinds('nssa') + ' nssa', '  Maximum path: 4', '  Routing for Networks:');
      for (const n of o.networks || []) out.push('    ' + M.ipStr(n.address) + ' ' + M.ipStr(n.wildcard) + ' area ' + n.area);
      const explicit = ospfIfaces().filter(n => dev.ifaces[n].ospfIface);
      if (explicit.length) out.push('  Routing on Interfaces Configured Explicitly:', ...explicit.map(n => '    ' + n + ' (area ' + dev.ifaces[n].ospfIface.area + ')'));
      const passive = ospfIfaces().filter(n => O.interfaceInfo(net, devId, n).passive);
      if (passive.length) out.push('  Passive Interface(s):', ...passive.map(n => '    ' + n));
      out.push('  Distance: (default is 110)' + (o.distance != null ? ', configured ' + o.distance : ''));
    }
    if (dev.bgp && dev.bgp.asn != null) {
      out.push((out.length ? '\n' : '') + 'Routing Protocol is "bgp ' + dev.bgp.asn + '"', '  Neighbor(s):', ...(dev.bgp.neighbors || []).map(n => '    ' + M.ipStr(n.ip) + ' remote-as ' + n.remoteAs), '  Distance: external 20 internal 200 local 200');
    }
    return ok(out.length ? out.join('\n') : '*** IP Routing is NSF aware ***');
  }
  if (!/^ip ospf\b/.test(q)) return undefined;
  if (!o || o.processId == null) return ok('');   // IOS prints nothing when no OSPF process runs
  const rid = M.ipStr(O.routerId(dev)), header = '            OSPF Router with ID (' + rid + ') (Process ID ' + o.processId + ')\n';
  const ridOf = id => M.ipStr(O.routerId(net.devices[id]));
  if (q === 'ip ospf neighbor' || q === 'ip ospf neighbor brief') {
    const rows = M.ospfNeighbors(net, devId).map(n => ridOf(n.id).padEnd(16) + String(n.pri).padStart(3) + '   ' + n.display.padEnd(16) + hms(n.dead).padEnd(12) + M.ipStr(n.ip).padEnd(16) + n.via);
    return ok('Neighbor ID     Pri   State           Dead Time   Address         Interface\n' + rows.join('\n'));
  }
  if (q === 'ip ospf interface brief') {
    const rows = ospfIfaces().map(n => O.interfaceInfo(net, devId, n)).map(i => i.name.padEnd(13) + String(o.processId).padEnd(6) + String(i.area).padEnd(16) +
      ((i.ip != null ? M.ipStr(i.ip) : 'unassigned') + '/' + (i.type === 'loopback' ? 32 : i.mask)).padEnd(19) + String(i.cost).padEnd(6) +
      (i.up ? i.role : 'DOWN').padEnd(6) + i.neighbors.filter(x => x.full).length + '/' + i.neighbors.length);
    return ok('Interface    PID   Area            IP Address/Mask    Cost  State Nbrs F/C\n' + rows.join('\n'));
  }
  if (q === 'ip ospf interface' || q.startsWith('ip ospf interface ')) {
    const want = q.slice('ip ospf interface'.length).trim();
    const names = want ? [ifaceOf(dev, want)].filter(Boolean) : ospfIfaces();
    if (want && !names.length) return err('% Invalid interface ' + want);
    const blocks = names.map(n => {
      const i = O.interfaceInfo(net, devId, n);
      if (!i) return n + ' is up, line protocol is up\n  OSPF not enabled on this interface';
      const lines = [n + (i.up ? ' is up, line protocol is up' : ' is administratively down, line protocol is down'),
        '  Internet Address ' + (i.ip != null ? M.ipStr(i.ip) : 'unassigned') + '/' + (i.type === 'loopback' ? 32 : i.mask) + ', Area ' + i.area,
        '  Process ID ' + o.processId + ', Router ID ' + rid + ', Network Type ' + NET_TYPE_LABEL[i.type] + ', Cost: ' + i.cost];
      if (i.type === 'loopback') { lines.push('  Loopback interface is treated as a stub Host'); return lines.join('\n'); }
      lines.push('  Transmit Delay is 1 sec, State ' + i.role + (i.type === 'point-to-point' ? '' : ', Priority ' + i.priority));
      if (i.type !== 'point-to-point') {
        lines.push(i.dr ? '  Designated Router (ID) ' + M.ipStr(i.dr.rid) + ', Interface address ' + M.ipStr(i.dr.ip) : '  No designated router on this network');
        if (i.bdr) lines.push('  Backup Designated router (ID) ' + M.ipStr(i.bdr.rid) + ', Interface address ' + M.ipStr(i.bdr.ip));
      }
      lines.push('  Timer intervals configured, Hello ' + i.hello + ', Dead ' + i.dead + ', Wait ' + i.dead + ', Retransmit 5');
      if (i.passive) lines.push('    No Hellos (Passive interface)');
      lines.push('  Neighbor Count is ' + i.neighbors.length + ', Adjacent neighbor count is ' + i.neighbors.filter(x => x.full).length);
      for (const x of i.neighbors.filter(x => x.full)) lines.push('    Adjacent with neighbor ' + ridOf(x.id) + (x.role === 'DR' ? '  (Designated Router)' : x.role === 'BDR' ? '  (Backup Designated Router)' : ''));
      if (i.auth === 'md5') lines.push('  Cryptographic authentication enabled' + (dev.ifaces[n].ospfMd5Key ? '\n    Youngest key id is ' + dev.ifaces[n].ospfMd5Key.id : ''));
      else if (i.auth === 'text') lines.push('  Simple password authentication enabled');
      return lines.join('\n');
    });
    return ok(blocks.join('\n'));
  }
  if (q === 'ip ospf') {
    const areas = [...O.areasOf(dev)].sort((x, y) => Number(x) - Number(y)), kinds = t => areas.filter(a => O.areaType(dev, a) === t).length;
    const lines = [' Routing Process "ospf ' + o.processId + '" with ID ' + rid];
    if (O.isABR(dev)) lines.push(' It is an area border router');
    if (O.isASBR(dev)) {
      lines.push(' It is an autonomous system boundary router', ' Redistributing External Routes from,');
      for (const [src, cfg] of Object.entries(o.redistribute || {})) lines.push('    ' + src + (cfg.subnets ? ', includes subnets in redistribution' : ''));
    }
    lines.push(' Reference bandwidth unit is ' + (o.referenceBandwidth || 100) + ' mbps', ' Number of areas in this router is ' + areas.length + '. ' + kinds('normal') + ' normal ' + kinds('stub') + ' stub ' + kinds('nssa') + ' nssa');
    for (const a of areas) {
      const A = (o.areas || {})[a] || {}, t = O.areaType(dev, a);
      lines.push('    Area ' + areaName(a), '        Number of interfaces in this area is ' + ospfIfaces().filter(n => O.normArea(dev.ifaces[n].ospf) === a).length);
      if (t === 'stub') lines.push('        It is a stub area' + (A.noSummary ? ', no summary LSA in this area' : ''));
      if (t === 'nssa') lines.push('        It is a NSSA area' + (A.noSummary ? ', no summary LSA in this area' : ''));
      if (O.isABR(dev) && (t === 'stub' || (t === 'nssa' && A.noSummary))) lines.push('        Generates stub default route with cost ' + (A.defaultCost != null ? A.defaultCost : 1));
      lines.push('        Area has ' + (A.auth === 'md5' ? 'message digest authentication' : A.auth === 'text' ? 'simple password authentication' : 'no authentication'));
      for (const r of A.ranges || []) lines.push('        Area ranges are', '           ' + M.ipStr(r.dest) + '/' + r.mask + ' ' + (r.notAdvertise ? 'DoNotAdvertise' : 'Passive Advertise'));
    }
    return ok(lines.join('\n'));
  }
  if (q === 'ip ospf database') {
    const db = O.database(net, devId), out = [header];
    const sec = (title, cols, rows) => { out.push('                ' + title + '\n', cols, ...rows, ''); };
    for (const A of db.areas) {
      sec('Router Link States (Area ' + A.area + ')', 'Link ID         ADV Router      Link count', A.routers.map(r => M.ipStr(r.linkId).padEnd(16) + M.ipStr(r.adv).padEnd(16) + r.links));
      if (A.networks.length) sec('Net Link States (Area ' + A.area + ')', 'Link ID         ADV Router', A.networks.map(r => M.ipStr(r.linkId).padEnd(16) + M.ipStr(r.adv)));
      if (A.summaries.length) sec('Summary Net Link States (Area ' + A.area + ')', 'Link ID         ADV Router      Metric', A.summaries.map(r => M.ipStr(r.linkId).padEnd(16) + M.ipStr(r.adv).padEnd(16) + r.cost));
      if (A.nssa.length) sec('Type-7 AS External Link States (Area ' + A.area + ')', 'Link ID         ADV Router      Metric   Type', A.nssa.map(r => M.ipStr(r.linkId).padEnd(16) + M.ipStr(r.adv).padEnd(16) + String(r.metric).padEnd(9) + 'N' + r.mtype));
    }
    if (db.external.length) sec('Type-5 AS External Link States', 'Link ID         ADV Router      Metric   Type', db.external.map(r => M.ipStr(r.linkId).padEnd(16) + M.ipStr(r.adv).padEnd(16) + String(r.metric).padEnd(9) + 'E' + r.mtype));
    out.push('(Simplified: the Age, Seq# and Checksum columns are not simulated.)');
    return ok(out.join('\n'));
  }
  return undefined;
}

/* ---------- running-config fragments ---------- */
function runConfigInterface(dev, name, p) {
  const out = [];
  if (p.kind === 'tunnel') {
    if (p.tunnelSrcIf) out.push(' tunnel source ' + p.tunnelSrcIf); else if (p.tunnelSrc != null) out.push(' tunnel source ' + M.ipStr(p.tunnelSrc));
    if (p.tunnelDest != null) out.push(' tunnel destination ' + M.ipStr(p.tunnelDest));
  }
  if (p.ip6 != null) out.push(' ipv6 address ' + p.ip6 + '/' + p.mask6);
  if (p.bandwidth != null) out.push(' bandwidth ' + p.bandwidth);
  if (p.mtu != null) out.push(' ip mtu ' + p.mtu);
  if (p.ospfIface) out.push(' ip ospf ' + p.ospfIface.pid + ' area ' + p.ospfIface.area);
  if (p.ospfNetwork) out.push(' ip ospf network ' + p.ospfNetwork);
  if (p.ospfCost != null) out.push(' ip ospf cost ' + p.ospfCost);
  if (p.ospfPriority != null) out.push(' ip ospf priority ' + p.ospfPriority);
  if (p.ospfHello != null) out.push(' ip ospf hello-interval ' + p.ospfHello);
  if (p.ospfDead != null) out.push(' ip ospf dead-interval ' + p.ospfDead);
  if (p.ospfAuth) out.push(' ip ospf authentication' + (p.ospfAuth === 'md5' ? ' message-digest' : p.ospfAuth === 'null' ? ' null' : ''));
  if (p.ospfAuthKey) out.push(' ip ospf authentication-key ' + p.ospfAuthKey);
  if (p.ospfMd5Key) out.push(' ip ospf message-digest-key ' + p.ospfMd5Key.id + ' md5 ' + p.ospfMd5Key.key);
  if (p.ospfMtuIgnore) out.push(' ip ospf mtu-ignore');
  if (p.natRole) out.push(' ip nat ' + p.natRole);
  return out;
}
function runConfigGlobal(dev) {
  const out = [];
  if (dev.ipv6Routing) out.push('ipv6 unicast-routing');
  for (const [peer, key] of Object.entries(dev.isakmpKeys || {})) out.push('crypto isakmp key ' + key + ' address ' + peer);
  for (const [name] of Object.entries(dev.trustpoints || {})) out.push('!', 'crypto pki trustpoint ' + name, ' enrollment terminal');
  if (dev.bgp && dev.bgp.asn != null) {
    out.push('!', 'router bgp ' + dev.bgp.asn);
    if (dev.bgp.routerId != null) out.push(' bgp router-id ' + M.ipStr(dev.bgp.routerId));
    for (const n of dev.bgp.neighbors || []) {
      out.push(' neighbor ' + M.ipStr(n.ip) + ' remote-as ' + n.remoteAs);
      if (n.description) out.push(' neighbor ' + M.ipStr(n.ip) + ' description ' + n.description);
      if (n.inPrefixList) out.push(' neighbor ' + M.ipStr(n.ip) + ' prefix-list ' + n.inPrefixList + ' in');
      if (n.outPrefixList) out.push(' neighbor ' + M.ipStr(n.ip) + ' prefix-list ' + n.outPrefixList + ' out');
    }
    for (const text of dev.bgp.networks || []) { const n = cidr4(text); if (n) out.push(' network ' + M.ipStr(n.net) + ' mask ' + prefixMask(n.prefix)); }
  }
  for (const [name, entries] of Object.entries(dev.bgp && dev.bgp.prefixLists || {}))
    for (const e of entries) out.push('ip prefix-list ' + name + ' seq ' + e.seq + ' ' + e.action + ' ' + M.ipStr(e.dest) + '/' + e.mask + (e.ge != null ? ' ge ' + e.ge : '') + (e.le != null ? ' le ' + e.le : ''));
  for (const [id, entries] of Object.entries(dev.stdAcls || {}))
    for (const e of entries) out.push('access-list ' + id + ' ' + e.action + ' ' + (e.prefix === 0 ? 'any' : e.prefix === 32 ? 'host ' + M.ipStr(e.net) : M.ipStr(e.net) + ' ' + M.ipStr((~((0xffffffff << (32 - e.prefix)) >>> 0)) >>> 0)));
  for (const l of dev.iosNat && dev.iosNat.lists || []) out.push('ip nat inside source list ' + l.acl + ' interface ' + l.oif + ' overload');
  for (const s of dev.iosNat && dev.iosNat.statics || []) out.push('ip nat inside source static ' + s.proto + ' ' + M.ipStr(s.local) + ' ' + s.port + ' interface ' + s.oif + ' ' + s.port);
  for (const [name, p] of Object.entries(dev.ifaces || {})) if (p.kind === 'tunnel' && p.remote) out.push('ip route ' + M.ipStr(p.remote.net) + ' ' + prefixMask(p.remote.prefix) + ' ' + name);
  for (const r of dev.routes6 || []) out.push('ipv6 route ' + (r.prefix === 0 ? '::' : r.dest) + '/' + r.prefix + ' ' + r.via);
  return out;
}

module.exports = { globalConfig, interfaceConfig, routerBgp, routerOspf, runConfigOspf, loopbackName, pkiTrustpoint, show, runConfigInterface, runConfigGlobal, syncNat, tunnelName };
