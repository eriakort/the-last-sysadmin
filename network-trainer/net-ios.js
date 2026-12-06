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
const routingCapable = dev => dev.kind === 'router' || (dev.kind === 'firewall' && dev.firewallOS === 'ios') || (dev.kind === 'switch' && !!dev.ipRouting);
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
  { const r = mstGlobal(c) || switchGlobal(c) || accessGlobal(c); if (r) return r; }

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

  if (routingCapable(dev)) { const r = routeMapGlobal(c) || ripGlobal(c) || eigrpGlobal(c) || mplsGlobal(c) || qosGlobal(c) || mcastGlobal(c) || servicesGlobal(c) || ipv6Global(c); if (r) return r; }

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
  if (routingCapable(dev)) { const r = ipv6Interface(c, p, neg, a); if (r) return r; }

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
  { const r = switchInterface(c, p, neg, a); if (r) return r; }
  if (routingCapable(dev)) { const r = mplsInterface(c, p, neg, a) || qosInterface(c, p, neg, a) || mcastInterface(c, p, neg, a) || servicesInterface(c, p, neg, a); if (r) return r; }
  if (routingCapable(dev)) { const r = ripInterface(c, p, neg, a) || eigrpInterface(c, p, neg, a); if (r) return r; }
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
  // bfd interval <50-999> min_rx <50-999> multiplier <3-50>
  if (a[0] === 'bfd' && a[1] === 'interval') {
    if (!routingCapable(dev)) return undefined;
    if (neg) { delete p.bfd; return ok(''); }
    const iv = num(a[2], 50, 999), mr = a[3] === 'min_rx' ? num(a[4], 50, 999) : null, mult = a[5] === 'multiplier' ? num(a[6], 3, 50) : null;
    if (iv == null || mr == null || mult == null || a.length !== 7) return err('% Use bfd interval <50-999> min_rx <50-999> multiplier <3-50>');
    p.bfd = { interval: iv, minRx: mr, multiplier: mult }; return ok('');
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

  if (a[0] === 'ip' && a[1] === 'nhrp') return nhrpInterface(c, p, neg, a);
  if (a[0] === 'ip' && (a[1] === 'split-horizon' || a[1] === 'next-hop-self') && a[2] === 'eigrp') {
    if (num(a[3], 1, 65535) == null) return err('% Use ' + (neg ? 'no ' : '') + 'ip ' + a[1] + ' eigrp <as>');
    const key = a[1] === 'split-horizon' ? 'eigrpNoSplitHorizon' : 'eigrpNoNextHopSelf';
    if (neg) { p[key] = true; p[key + 'Asn'] = Number(a[3]); } else { delete p[key]; delete p[key + 'Asn']; } return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'verify' && a[2] === 'unicast') {
    if (!routingCapable(dev)) return undefined;
    if (neg) { delete p.urpf; return ok(''); }
    if (a[3] === 'source' && a[4] === 'reachable-via' && ['rx', 'any'].includes(a[5]) && a.length === 6) {
      p.urpf = a[5]; return ok('');
    }
    return err('% Use ip verify unicast source reachable-via rx | any');
  }
  if (a[0] === 'ip' && a[1] === 'tcp' && a[2] === 'adjust-mss') { if (neg) { delete p.adjustMss; return ok(''); } const n = num(a[3], 500, 1460); if (n == null) return err('% Use ip tcp adjust-mss <500-1460>'); p.adjustMss = n; return ok(''); }
  // tunnel source / destination / mode (Tunnel interfaces only)
  if (a[0] === 'tunnel') {
    if (p.kind !== 'tunnel') return err('% Tunnel commands are only valid on a Tunnel interface');
    if (a[1] === 'mode') {
      const m = a.slice(2).join(' ');
      if (neg || m === 'gre ip') { delete p.tunnelMode; return ok(''); }
      if (m === 'gre multipoint') { p.tunnelMode = 'mgre'; delete p.tunnelDest; return ok(''); }
      return err('% This simulator supports tunnel mode gre ip and gre multipoint');
    }
    if (a[1] === 'key') { if (neg) { delete p.tunnelKey; return ok(''); } const k = num(a[2], 0, 4294967295); if (k == null) return err('% Use tunnel key <0-4294967295>'); p.tunnelKey = k; return ok(''); }
    if (a[1] === 'destination' && p.tunnelMode === 'mgre' && !neg) return err('% Tunnel destination is not used in multipoint mode; NHRP maps the peers');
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
  if (a[0] === 'address-family') return neg ? err('% Removing an address family is not simulated; undo its commands instead') : bgpAddressFamily(c);
  if (a[0] === 'bgp' && a[1] === 'default' && a[2] === 'ipv4-unicast' && a.length === 3) { if (neg) cfg.noDefaultIpv4 = true; else delete cfg.noDefaultIpv4; return ok(''); }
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
    return bgpNeighborOption(c, n, neg, a);
  }
  if (a[0] === 'redistribute' && ['connected', 'static', 'ospf', 'eigrp'].includes(a[1])) {
    cfg.redistribute = cfg.redistribute || {};
    let i = 2; const opt = {};
    if (a[1] === 'ospf' || a[1] === 'eigrp') {
      const pid = num(a[2], 1, 65535);
      if (pid == null) return err('% Use redistribute ' + a[1] + (a[1] === 'ospf' ? ' <process-id>' : ' <as>') + ' [route-map <name>] [metric <n>]');
      opt.pid = pid; i = 3;
    }
    if (neg) { delete cfg.redistribute[a[1]]; if (!Object.keys(cfg.redistribute).length) delete cfg.redistribute; return ok(''); }
    const raw = rawWords(c, neg);
    for (; i < a.length; i++) {
      if (a[i] === 'route-map' && a[i + 1]) opt.routeMap = routeMapConfigName(dev, raw[++i]);
      else if (a[i] === 'metric' && num(a[i + 1], 0, 4294967295) != null) opt.metric = Number(a[++i]);
      else return err('% Use redistribute ' + a[1] + (a[1] === 'ospf' ? ' <process-id>' : a[1] === 'eigrp' ? ' <as>' : '') + ' [route-map <name>] [metric <n>]');
    }
    cfg.redistribute[a[1]] = opt; return ok('');
  }
  if (a[0] === 'aggregate-address') {
    const addr = v4(a[1]), prefix = maskPrefix(a[2]);
    const opts = a.slice(3);
    if (addr == null || prefix == null || opts.some(x => !['summary-only', 'as-set'].includes(x))) return err('% Use aggregate-address <network> <mask> [summary-only] [as-set]');
    const dest = M.networkOf(addr, prefix);
    cfg.aggregates = (cfg.aggregates || []).filter(x => !(x.dest === dest && x.mask === prefix));
    if (!neg) cfg.aggregates.push({ dest, mask: prefix, summaryOnly: opts.includes('summary-only'), asSet: opts.includes('as-set') });
    if (!cfg.aggregates.length) delete cfg.aggregates;
    return ok('');
  }
  if (a[0] === 'bgp' && a[1] === 'default' && a[2] === 'local-preference') {
    if (neg) { delete cfg.defaultLocalPref; return ok(''); }
    const n = num(a[3], 0, 4294967295); if (n == null || a.length !== 4) return err('% Use bgp default local-preference <0-4294967295>');
    cfg.defaultLocalPref = n; return ok('');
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
  return err('% Use bgp router-id, bgp default local-preference, neighbor <ip> ..., network <net> mask <mask>, redistribute, aggregate-address');
}
function bgpNeighborLines(list, ind) {
  const out = [];
  for (const n of list) {
    out.push(ind + 'neighbor ' + M.ipStr(n.ip) + ' remote-as ' + n.remoteAs);
    if (n.description) out.push(ind + 'neighbor ' + M.ipStr(n.ip) + ' description ' + n.description);
    if (n.inPrefixList) out.push(ind + 'neighbor ' + M.ipStr(n.ip) + ' prefix-list ' + n.inPrefixList + ' in');
    if (n.outPrefixList) out.push(ind + 'neighbor ' + M.ipStr(n.ip) + ' prefix-list ' + n.outPrefixList + ' out');
    const nb = ind + 'neighbor ' + M.ipStr(n.ip);
    if (n.password) out.push(nb + ' password ' + n.password);
    if (n.ebgpMultihop) out.push(nb + ' ebgp-multihop ' + n.ebgpMultihop);
    if (n.disableConnectedCheck) out.push(nb + ' disable-connected-check');
    if (n.updateSource) out.push(nb + ' update-source ' + n.updateSource);
    if (n.shutdown) out.push(nb + ' shutdown');
    if (n.routeReflectorClient) out.push(nb + ' route-reflector-client');
    if (n.nextHopSelf) out.push(nb + ' next-hop-self');
    if (n.sendCommunity) out.push(nb + ' send-community' + (n.sendCommunity === 'standard' ? '' : ' ' + n.sendCommunity));
    if (n.defaultOriginate) out.push(nb + ' default-originate');
    if (n.softReconfig) out.push(nb + ' soft-reconfiguration inbound');
    if (n.weight != null) out.push(nb + ' weight ' + n.weight);
    if (n.inRouteMap) out.push(nb + ' route-map ' + n.inRouteMap + ' in');
    if (n.outRouteMap) out.push(nb + ' route-map ' + n.outRouteMap + ' out');
    if (n.inFilterList) out.push(nb + ' filter-list ' + n.inFilterList + ' in');
    if (n.outFilterList) out.push(nb + ' filter-list ' + n.outFilterList + ' out');
    if (n.asOverride) out.push(nb + ' as-override');
    if (n.allowasIn) out.push(nb + ' allowas-in' + (n.allowasIn !== 3 ? ' ' + n.allowasIn : ''));
    if (n.bfd) out.push(nb + ' fall-over bfd');
  }
  return out;
}
const rawWords = (c, neg) => c.raw.trim().split(/\s+/).slice(neg ? 1 : 0);
const routeMapConfigName = (dev, name) => Object.keys(dev.routeMaps || {}).find(key => key.toLowerCase() === String(name).toLowerCase()) || name;
function bgpNeighborOption(c, n, neg, a) {
  const raw = rawWords(c, neg), flag = (key, len) => {
    if (a.length !== len) return null;
    if (neg) delete n[key]; else n[key] = true; return ok('');
  };
  switch (a[2]) {
    case 'update-source': {
      if (neg) { delete n.updateSource; return ok(''); }
      const name = c.h.iface(c.dev, a.slice(3).join('')); if (!name) return err('% Invalid interface');
      n.updateSource = name; return ok('');
    }
    case 'ebgp-multihop': {
      if (neg) { delete n.ebgpMultihop; return ok(''); }
      const ttl = a.length === 3 ? 255 : num(a[3], 1, 255); if (ttl == null || a.length > 4) return err('% Use neighbor <ip> ebgp-multihop [<1-255>]');
      n.ebgpMultihop = ttl; return ok('');
    }
    case 'disable-connected-check': return flag('disableConnectedCheck', 3) || err('% Use neighbor <ip> disable-connected-check');
    case 'next-hop-self': return flag('nextHopSelf', 3) || err('% Use neighbor <ip> next-hop-self');
    case 'route-reflector-client': return flag('routeReflectorClient', 3) || err('% Use neighbor <ip> route-reflector-client');
    case 'default-originate': return flag('defaultOriginate', 3) || err('% Use neighbor <ip> default-originate');
    case 'as-override': return c.vrfAf ? (flag('asOverride', 3) || err('% Use neighbor <ip> as-override')) : err('% as-override is configured under address-family ipv4 vrf on the PE');
    case 'allowas-in': {
      if (neg) { delete n.allowasIn; return ok(''); }
      const k = a.length === 3 ? 3 : num(a[3], 1, 10); if (k == null || a.length > 4) return err('% Use neighbor <ip> allowas-in [<1-10>]');
      n.allowasIn = k; return ok('');
    }
    case 'send-community':
      if (a.length > 4 || (a[3] && !['standard', 'both', 'extended'].includes(a[3]))) return err('% Use neighbor <ip> send-community [standard | extended | both]');
      if (neg) delete n.sendCommunity; else n.sendCommunity = a[3] || 'standard';
      return ok('');
    case 'soft-reconfiguration':
      if (a[3] !== 'inbound' || a.length !== 4) return err('% Use neighbor <ip> soft-reconfiguration inbound');
      if (neg) delete n.softReconfig; else n.softReconfig = true; return ok('');
    case 'route-map': case 'filter-list': {
      if (!raw[3] || !['in', 'out'].includes(a[4]) || a.length !== 5) return err('% Use neighbor <ip> ' + a[2] + ' <name> in|out');
      const key = (a[4] === 'in' ? 'in' : 'out') + (a[2] === 'route-map' ? 'RouteMap' : 'FilterList');
      if (neg) delete n[key]; else n[key] = raw[3];
      return ok('');
    }
    case 'weight': {
      if (neg) { delete n.weight; return ok(''); }
      const w = num(a[3], 0, 65535); if (w == null || a.length !== 4) return err('% Use neighbor <ip> weight <0-65535>');
      n.weight = w; return ok('');
    }
    case 'password':
      if (neg) { delete n.password; return ok(''); }
      if (a.length < 4) return err('% Use neighbor <ip> password <key>');
      n.password = raw.slice(3).join(' '); return ok('');
    case 'fall-over':
      if (a[3] !== 'bfd' || a.length !== 4) return err('% Use neighbor <ip> fall-over bfd');
      if (neg) delete n.bfd; else n.bfd = true;
      return ok('');
  }
  return err('% Neighbor options: remote-as, update-source, ebgp-multihop, next-hop-self, route-reflector-client, send-community, route-map, filter-list, prefix-list, weight, default-originate, password, soft-reconfiguration, fall-over bfd, description, shutdown');
}

/* ---------- route-maps, AS-path and community lists ---------- */
const WELL_KNOWN = ['no-export', 'no-advertise', 'local-as', 'internet'];
function community(v) {
  if (WELL_KNOWN.includes(v)) return v;
  let m = /^(\d{1,5}):(\d{1,5})$/.exec(v);
  if (m && Number(m[1]) <= 65535 && Number(m[2]) <= 65535) return Number(m[1]) + ':' + Number(m[2]);
  m = /^\d{1,10}$/.exec(v);
  if (m && Number(v) <= 4294967295) return (Number(v) >>> 16) + ':' + (Number(v) & 65535);
  if (q === 'ipv6 access-lists' || q.startsWith('ipv6 access-lists ')) {
    const want = q.split(' ')[2] && q.split(' ')[2].toUpperCase();
    const acls = Object.entries(dev.acls6 || {}).filter(([n]) => !want || n === want);
    if (!acls.length) return ok(want ? '% IPv6 access list ' + want + ' not found' : '');
    return ok(acls.map(([n, rules]) => 'IPv6 access list ' + n + '\n' + rules.map(r => '    ' + (r.action === 'deny' ? 'deny' : 'permit') + ' ' + r.proto + ' ' + acl6EndStr(r.src) + ' ' + acl6EndStr(r.dst) + (r.dport != null ? ' eq ' + r.dport : '') + ' sequence ' + r.seq).join('\n')).join('\n'));
  }
  return null;
}
function routeMapEntry(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  const entry = ((dev.routeMaps || {})[cli.iosRouteMap.name] || []).find(e => e.seq === cli.iosRouteMap.seq);
  if (!entry) { cli.iosMode = 'config'; return err('% Route-map entry no longer exists'); }
  entry.match = entry.match || {}; entry.set = entry.set || {};
  const m = entry.match, st = entry.set;
  if (a[0] === 'description') { if (neg) delete entry.description; else entry.description = raw.slice(1).join(' '); return ok(''); }
  if (a[0] === 'match') {
    if (a[1] === 'ip' && a[2] === 'address' && a[3] === 'prefix-list' && (neg || raw[4])) { if (neg) delete m.prefixList; else m.prefixList = raw[4].toUpperCase(); return ok(''); }
    if (a[1] === 'ip' && a[2] === 'address' && a[3] !== 'prefix-list' && (neg || raw[3])) { if (neg) delete m.ipAddress; else m.ipAddress = /^\d+$/.test(raw[3]) ? raw[3] : raw[3].toUpperCase(); return ok(''); }
    if (a[1] === 'as-path' && (neg || num(a[2], 1, 500) != null)) { if (neg) delete m.asPath; else m.asPath = String(Number(a[2])); return ok(''); }
    if (a[1] === 'community' && (neg || raw[2])) { if (neg) delete m.community; else m.community = raw[2].toUpperCase(); return ok(''); }
    if (a[1] === 'tag') { if (neg) { delete m.tag; return ok(''); } const n = num(a[2], 0, 4294967295); if (n == null || a.length !== 3) return err('% Use match tag <0-4294967295>'); m.tag = n; return ok(''); }
    return err('% Use match ip address prefix-list <name> | match as-path <1-500> | match community <list> | match tag <value>');
  }
  if (a[0] === 'set') {
    const setNum = (key, hi) => { if (neg) { delete st[key]; return ok(''); } const n = num(a[2], 0, hi); if (n == null || a.length !== 3) return null; st[key] = n; return ok(''); };
    if (a[1] === 'ip' && a[2] === 'next-hop') {
      if (neg) { delete st.nextHop; return ok(''); }
      const nh = v4(a[3]); if (nh == null || a.length !== 4) return err('% Use set ip next-hop <address>');
      st.nextHop = nh; return ok('');
    }
    if (a[1] === 'local-preference') return setNum('localPref', 4294967295) || err('% Use set local-preference <0-4294967295>');
    if (a[1] === 'weight') return setNum('weight', 65535) || err('% Use set weight <0-65535>');
    if (a[1] === 'metric') return setNum('metric', 4294967295) || err('% Use set metric <0-4294967295>');
    if (a[1] === 'tag') return setNum('tag', 4294967295) || err('% Use set tag <0-4294967295>');
    if (a[1] === 'as-path' && a[2] === 'prepend') {
      if (neg) { delete st.prepend; return ok(''); }
      const asns = a.slice(3).map(Number);
      if (!asns.length || asns.some(x => !Number.isInteger(x) || x < 1 || x > 4294967295)) return err('% Use set as-path prepend <asn> [<asn> ...]');
      st.prepend = asns; return ok('');
    }
    if (a[1] === 'community') {
      if (neg) { delete st.community; return ok(''); }
      const vals = a.slice(2), additive = vals[vals.length - 1] === 'additive';
      if (additive) vals.pop();
      if (vals.length === 1 && vals[0] === 'none') { st.community = { values: [], additive: false }; return ok(''); }
      const list = vals.map(community);
      if (!list.length || list.some(x => x == null)) return err('% Use set community <aa:nn | number | no-export | no-advertise | local-as | internet> ... [additive]');
      st.community = { values: list, additive }; return ok('');
    }
    return err('% Use set local-preference | weight | metric | as-path prepend | community');
  }
  return undefined;
}
function routeMapGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  if (a[0] === 'route-map' && raw[1]) {
    const name = raw[1];
    if (a.length > 4 || (a[2] && !['permit', 'deny'].includes(a[2])) || (a[3] && num(a[3], 0, 65535) == null)) return err('% Use route-map <name> [permit | deny] [<0-65535>]');
    dev.routeMaps = dev.routeMaps || {};
    const list = dev.routeMaps[name] = dev.routeMaps[name] || [];
    if (neg) {
      if (a.length <= 2) delete dev.routeMaps[name];
      else { dev.routeMaps[name] = list.filter(e => e.seq !== (a[3] != null ? Number(a[3]) : 10)); if (!dev.routeMaps[name].length) delete dev.routeMaps[name]; }
      return ok('');
    }
    const action = a[2] || 'permit', seq = a[3] != null ? Number(a[3]) : (list.length ? null : 10);
    let entry = seq != null ? list.find(e => e.seq === seq) : null;
    if (seq == null && !a[2]) entry = list[0];
    if (!entry) { entry = { seq: seq != null ? seq : 10, action, match: {}, set: {} }; list.push(entry); list.sort((x, y) => x.seq - y.seq); }
    else entry.action = action;
    cli.iosRouteMap = { name, seq: entry.seq }; cli.iosMode = 'route-map';
    return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'as-path' && a[2] === 'access-list') {
    const id = num(a[3], 1, 500); if (id == null) return err('% Use ip as-path access-list <1-500> permit|deny <regex>');
    dev.asPathLists = dev.asPathLists || {};
    if (neg && a.length === 4) { delete dev.asPathLists[String(id)]; return ok(''); }
    if (!['permit', 'deny'].includes(a[4]) || !raw[5]) return err('% Use ip as-path access-list <1-500> permit|deny <regex>');
    const regex = raw.slice(5).join(' ');
    try { new RegExp(regex.replace(/_/g, '(?:^|$|[ ,])')); } catch (e) { return err('% Invalid regular expression'); }
    const list = dev.asPathLists[String(id)] = dev.asPathLists[String(id)] || [];
    if (neg) { dev.asPathLists[String(id)] = list.filter(x => !(x.action === a[4] && x.regex === regex)); return ok(''); }
    if (!list.some(x => x.action === a[4] && x.regex === regex)) list.push({ action: a[4], regex });
    return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'community-list') {
    let name, i;
    if (a[2] === 'standard' && raw[3]) { name = raw[3].toUpperCase(); i = 4; }
    else if (num(a[2], 1, 99) != null) { name = String(Number(a[2])); i = 3; }
    else return err('% Use ip community-list <1-99> | standard <name> permit|deny <community> ...');
    dev.communityLists = dev.communityLists || {};
    if (neg && a.length === i) { delete dev.communityLists[name]; return ok(''); }
    const vals = a.slice(i + 1).map(community);
    if (!['permit', 'deny'].includes(a[i]) || !vals.length || vals.some(x => x == null)) return err('% Use ip community-list <1-99> | standard <name> permit|deny <community> ...');
    const list = dev.communityLists[name] = dev.communityLists[name] || [];
    const same = x => x.action === a[i] && x.values.join(' ') === vals.join(' ');
    if (neg) dev.communityLists[name] = list.filter(x => !same(x)); else if (!list.some(same)) list.push({ action: a[i], values: vals });
    return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'bgp-community' && a[2] === 'new-format' && a.length === 3) {
    if (neg) delete dev.communityNewFormat; else dev.communityNewFormat = true; return ok('');
  }
  return undefined;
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
  { const r = showSwitching(net, cli.cur, dev, q, c.h.iface) || showAccess(net, cli.cur, dev, q); if (r) return r; }
  if (routingCapable(dev)) { const r = showDmvpn(net, cli.cur, dev, q); if (r) return r; }
  if (routingCapable(dev)) { const r = showMpls(net, cli.cur, dev, q) || showQos(net, cli.cur, dev, q, c.h.iface) || showMcast(net, cli.cur, dev, q) || showServices(net, cli.cur, dev, q); if (r) return r; }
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
  if (q === 'ipv6 access-lists' || q.startsWith('ipv6 access-lists ')) {
    const want = q.split(' ')[2] && q.split(' ')[2].toUpperCase();
    const acls = Object.entries(dev.acls6 || {}).filter(([name]) => !want || name === want);
    if (!acls.length) return ok(want ? '% IPv6 access list ' + want + ' not found' : '(no IPv6 access lists configured)');
    return ok(acls.map(([name, rules]) =>
      'IPv6 access list ' + name + '\\n' + rules.map(rule =>
        '    ' + (rule.action === 'deny' ? 'deny' : 'permit') + ' ' + (rule.proto || 'ipv6') + ' ' +
        acl6EndStr(rule.src) + ' ' + acl6EndStr(rule.dst) +
        (rule.dport != null ? ' eq ' + rule.dport : '') +
        ' sequence ' + rule.seq + ' (' + (rule.hits || 0) + ' matches)'
      ).join('\\n')
    ).join('\\n'));
  }
  if (q === 'ipv6 interface brief' || q === 'ipv6 int brief') {
    return ok(Object.entries(dev.ifaces).map(([n, p]) => n.padEnd(22) + '[' + (p.up === false ? 'administratively down/down' : 'up/up') + ']\n    ' + (p.ip6 != null ? p.ip6 + '/' + p.mask6 : 'unassigned')).join('\n'));
  }
  if (routingCapable(dev)) { const r = showIpv6Routing(net, cli.cur, dev, q); if (r) return r; }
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
      if (a.length !== 4 || !['point-to-point', 'broadcast', 'point-to-multipoint'].includes(a[3])) return err('% Use ip ospf network point-to-point | point-to-multipoint | broadcast');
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
    case 'bfd':
      if (neg) { delete p.ospfBfd; return ok(''); }
      if (a.length === 3) { p.ospfBfd = true; return ok(''); }
      if (a.length === 4 && a[3] === 'disable') { p.ospfBfd = false; return ok(''); }
      return err('% Use ip ospf bfd [disable]');
  }
  return err('% Use ip ospf cost | priority | network | hello-interval | dead-interval | authentication | authentication-key | message-digest-key | mtu-ignore | bfd');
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
    else if (x === 'route-map' && allowed.includes('route-map')) { if (!words[i + 1]) return null; cfg.routeMap = words[++i]; }
    else return null;
  }
  return cfg;
}
function routerOspf(c) {
  const { dev, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, o = dev.ospf;
  { const r = ospfLdpAutoconfig(c, o, neg, a); if (r) return c.vrfProcess ? err('% mpls ldp autoconfig is configured in the global OSPF process') : r; }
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
    if (!['static', 'connected', 'bgp', 'eigrp'].includes(a[1])) return err('% Use redistribute static | connected | bgp <asn> | eigrp <as> [subnets] [metric <n>] [metric-type 1|2]');
    o.redistribute = o.redistribute || {};
    if (neg) { delete o.redistribute[a[1]]; if (!Object.keys(o.redistribute).length) delete o.redistribute; return ok(''); }
    const hasAsn = a[1] === 'bgp' || a[1] === 'eigrp';
    const asn = hasAsn ? num(a[2], 1, a[1] === 'bgp' ? 4294967295 : 65535) : null;
    if (hasAsn && asn == null) return err('% Use redistribute ' + a[1] + ' <' + (a[1] === 'bgp' ? 'asn' : 'as-number') + '> [subnets] [metric <n>] [metric-type 1|2]');
    if (a[1] === 'bgp' && (!dev.bgp || dev.bgp.asn !== asn)) return err('% BGP process ' + a[2] + ' is not running');
    if (a[1] === 'eigrp' && (!dev.eigrp || dev.eigrp.asn !== asn)) return err('% EIGRP autonomous system ' + a[2] + ' is not running');
    const cfg = externalOptions(a.slice(hasAsn ? 3 : 2), ['subnets', 'route-map']);
    if (!cfg) return err('% Use redistribute ' + a[1] + (hasAsn ? ' <' + (a[1] === 'bgp' ? 'asn' : 'as-number') + '>' : '') + ' [subnets] [metric <n>] [metric-type 1|2]');
    if (cfg.routeMap) cfg.routeMap = routeMapConfigName(dev, cfg.routeMap);
    if (asn != null) cfg.asn = asn;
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
  if (a[0] === 'bfd' && a[1] === 'all-interfaces' && a.length === 2) {
    if (neg) delete o.bfdAll; else o.bfdAll = true;
    return ok('');
  }
  return undefined;
}
function runConfigOspf(dev) {
  const o = dev.ospf, out = [];
  if (o.ldpAutoconfig) out.push(' mpls ldp autoconfig' + (o.ldpAutoconfig.area != null ? ' area ' + o.ldpAutoconfig.area : ''));
  if (o.passiveDefault) { out.push(' passive-interface default'); for (const n of o.activeInterfaces || []) out.push(' no passive-interface ' + n); }
  else for (const n of o.passiveInterfaces || []) out.push(' passive-interface ' + n);
  if (o.bfdAll) out.push(' bfd all-interfaces');
  if (o.referenceBandwidth) out.push(' auto-cost reference-bandwidth ' + o.referenceBandwidth);
  for (const [id, A] of Object.entries(o.areas || {})) {
    if (A.auth) out.push(' area ' + id + ' authentication' + (A.auth === 'md5' ? ' message-digest' : ''));
    if (A.type) out.push(' area ' + id + ' ' + A.type + (A.noSummary ? ' no-summary' : '') + (A.nssaDefault ? ' default-information-originate' : ''));
    if (A.defaultCost != null) out.push(' area ' + id + ' default-cost ' + A.defaultCost);
    for (const r of A.ranges || []) out.push(' area ' + id + ' range ' + M.ipStr(r.dest) + ' ' + prefixMask(r.mask) + (r.notAdvertise ? ' not-advertise' : ''));
  }
  const ext = cfg => (cfg.metric != null ? ' metric ' + cfg.metric : '') + (cfg.metricType ? ' metric-type ' + cfg.metricType : '') + (cfg.routeMap ? ' route-map ' + cfg.routeMap : '');
  for (const [src, cfg] of Object.entries(o.redistribute || {})) out.push(' redistribute ' + src + (cfg.asn != null ? ' ' + cfg.asn : '') + (cfg.subnets ? ' subnets' : '') + ext(cfg));
  if (o.defaultOriginate) out.push(' default-information originate' + (o.defaultOriginate.always ? ' always' : '') + ext(o.defaultOriginate));
  if (o.distance != null) out.push(' distance ' + o.distance);
  return out;
}

/* ---------- routing table and OSPF verification ---------- */
const NET_TYPE_LABEL = { broadcast: 'BROADCAST', 'point-to-point': 'POINT_TO_POINT', 'point-to-multipoint': 'POINT_TO_MULTIPOINT', loopback: 'LOOPBACK', 'non-broadcast': 'NON_BROADCAST' };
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
    const code = r.proto === 'ospf' || r.proto === 'eigrp' ? r.code : r.proto === 'rip' ? 'R' : r.proto === 'bgp' ? 'B' : 'S';
    const metric = ['ospf', 'eigrp', 'rip'].includes(r.proto) ? r.metric : 0;
    const vias = list.map(x => '[' + ad + '/' + metric + '] via ' + M.ipStr(x.via) + (x.iface ? ', ' + x.iface : ''));
    rows.push({ dest: r.dest, mask: r.mask, code, text: ' ' + vias[0], more: vias.slice(1) });
  }
  for (const sm of M.EIGRP.summaries(net, devId)) if (!groups.has(sm.dest + '/' + sm.mask)) rows.push({ dest: sm.dest, mask: sm.mask, code: 'D', text: ' is a summary, Null0' });
  const shown = rows.filter(r => !filter || filter(r)).sort((a, b) => a.dest - b.dest || a.mask - b.mask || (a.code === 'C' ? -1 : 1));
  const lines = shown.map(r => {
    const code = r.mask === 0 ? r.code.replace(/^([A-Z])\s?/, '$1*') : r.code;
    const head = code.padEnd(9) + M.ipStr(r.dest) + '/' + r.mask;
    return [head + r.text, ...(r.more || []).map(m => ' '.repeat(head.length) + ' ' + m)].join('\n');
  });
  return lines;
}
function showRouting(net, devId, dev, q, ifaceOf) {
  if (q === 'ip route' || q === 'route' || q === 'ip route ospf' || q === 'ip route static' || q === 'ip route connected' || q === 'ip route bgp' || q === 'ip route eigrp' || q === 'ip route rip') {
    const def = M.allRoutes(net, devId).find(r => r.mask === 0);
    const filter = q.endsWith('ospf') ? r => r.code.startsWith('O') : q.endsWith('bgp') ? r => r.code === 'B' : q.endsWith('eigrp') ? r => r.code.startsWith('D') : q.endsWith('rip') ? r => r.code === 'R' : q.endsWith('static') ? r => r.code === 'S' : q.endsWith('connected') ? r => r.code === 'C' || r.code === 'L' : null;
    const lines = routeTable(net, devId, dev, filter);
    return ok('Codes: L - local, C - connected, S - static, B - BGP\n       D - EIGRP, EX - EIGRP external, R - RIP, O - OSPF, IA - OSPF inter area\n       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2\n       E1 - OSPF external type 1, E2 - OSPF external type 2\n       * - candidate default\n\n' +
      (def ? 'Gateway of last resort is ' + M.ipStr(def.via) + ' to network 0.0.0.0' : 'Gateway of last resort is not set') + '\n\n' + lines.join('\n'));
  }
  const O = M.OSPF, o = dev.ospf;
  const ospfIfaces = () => Object.keys(dev.ifaces || {}).filter(n => dev.ifaces[n].ospf != null);
  if (q === 'ip rip database' || q === 'ip rip') {
    if (!dev.rip) return ok('% RIP is not configured');
    const rows = M.RIP.database(net, devId).map(r => M.ipStr(r.dest) + '/' + r.mask + ' [metric ' + r.metric + ']' + (r.connected ? ' directly connected' : ' via ' + M.ipStr(r.via) + ', ' + r.iface));
    const ads = M.RIP.advertisements(net, devId).map(a => '  ' + M.ipStr(a.dest) + '/' + a.mask + ' metric ' + a.metric + ' (' + a.kind + ') out ' + a.iface);
    return ok('RIPv2 database for ' + (dev.hostname || devId) + '\n' + (rows.join('\n') || '(no RIP routes)') + (q === 'ip rip' ? '\n\nOutbound advertisements:\n' + (ads.join('\n') || '(none)') : ''));
  }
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
    if (dev.eigrp && dev.eigrp.asn != null) {
      const e = dev.eigrp, k = M.EIGRP.kValues(dev);
      if (out.length) out.push('');
      out.push('Routing Protocol is "eigrp ' + e.asn + '"',
        e.named ? '  EIGRP-IPv4 VR(' + e.named + ') Address-Family Topology(base) AS(' + e.asn + ')' : '  EIGRP-IPv4 Protocol for AS(' + e.asn + ')',
        '    Metric weight K1=' + k[0] + ', K2=' + k[1] + ', K3=' + k[2] + ', K4=' + k[3] + ', K5=' + k[4],
        '    Router-ID: ' + M.ipStr(M.EIGRP.routerId(dev)));
      if (e.stub) out.push('    Stub, ' + (e.stub.receiveOnly ? 'receive-only' : ['connected', 'summary', 'static', 'redistributed'].filter(x => e.stub[x]).join(', ')));
      out.push('    Distance: internal ' + (e.distanceInternal || 90) + ' external ' + (e.distanceExternal || 170), '    Maximum metric variance ' + (e.variance || 1), '    Automatic summarization is ' + (e.autoSummary ? 'in effect' : 'not in effect'), '  Routing for Networks:',
        ...(e.networks || []).map(n => '    ' + M.ipStr(n.address) + ' ' + M.ipStr(n.wildcard)));
      const pas = M.EIGRP.interfaces(net, devId).filter(i => i.passive);
      if (pas.length) out.push('  Passive Interface(s):', ...pas.map(i => '    ' + i.name));
    }
    if (dev.rip) {
      out.push((out.length ? '\n' : '') + 'Routing Protocol is "rip"', '  Sending updates every 30 seconds, next due in 00:00:xx', '  Default version control: send version ' + dev.rip.version + ', receive version ' + dev.rip.version,
        '  Routing for Networks:', ...(dev.rip.networks || []).map(n => '    ' + M.ipStr(n.address)), '  Routing Information Sources:', ...M.RIP.neighbors(net, devId).map(n => '    ' + M.ipStr(n.ip) + ' via ' + n.iface));
    }
    if (dev.bgp && dev.bgp.asn != null) {
      out.push((out.length ? '\n' : '') + 'Routing Protocol is "bgp ' + dev.bgp.asn + '"', '  Neighbor(s):', ...(dev.bgp.neighbors || []).map(n => '    ' + M.ipStr(n.ip) + ' remote-as ' + n.remoteAs), '  Distance: external 20 internal 200 local 200');
    }
    return ok(out.length ? out.join('\n') : '*** IP Routing is NSF aware ***');
  }
  if (q === 'bfd neighbors' || q === 'bfd neighbors details') {
    const list = M.bfdNeighbors(net, devId);
    if (!list.length) return ok('');
    if (q === 'bfd neighbors details') {
      return ok(list.map(n => {
        const up = n.state === 'Up', p = dev.ifaces[n.iface], c = (p && p.bfd) || { interval: 50, minRx: 50, multiplier: 3 };
        return ['NeighAddr'.padEnd(18) + 'LD/RD'.padEnd(12) + 'RH/RS'.padEnd(12) + 'State     Int',
          n.addr.padEnd(18) + '1/1'.padEnd(12) + n.state.padEnd(12) + n.state.padEnd(10) + n.iface,
          'Session state is ' + (up ? 'UP' : 'DOWN (' + n.reason + ')') + ' and using echo function with ' + c.interval + ' ms interval.',
          'Registered protocols: ' + n.proto,
          'MinTxInt: ' + (c.interval * 1000) + ', MinRxInt: ' + (c.minRx * 1000) + ', Multiplier: ' + c.multiplier].join('\n');
      }).join('\n\n'));
    }
    return ok('NeighAddr         LD/RD       RH/RS       State     Int\n' +
      list.map(n => n.addr.padEnd(18) + '1/1'.padEnd(12) + n.state.padEnd(12) + n.state.padEnd(10) + n.iface).join('\n'));
  }
  { const r = showBgp(net, devId, dev, q) || showEigrp(net, devId, dev, q); if (r) return r; }
  if (!/^ip ospf\b/.test(q)) return undefined;
  const ridOf2 = id => { const vn = M.vrfNet(net); return M.ipStr(O.routerId(vn.devices[id] || net.devices[id])); };
  if ((!o || o.processId == null) && !(q.startsWith('ip ospf neighbor') && dev.ospfVrf && Object.keys(dev.ospfVrf).length)) return ok('');   // IOS prints nothing when no OSPF process runs
  const rid = M.ipStr(O.routerId(dev)), header = '            OSPF Router with ID (' + rid + ') (Process ID ' + (o ? o.processId : '') + ')\n';
  const ridOf = id => M.ipStr(O.routerId(net.devices[id]));
  if (q === 'ip ospf neighbor' || q === 'ip ospf neighbor brief') {
    const vrfRows = Object.keys(dev.ospfVrf || {}).flatMap(v => M.ospfNeighbors(M.vrfNet(net), devId + '@' + v).map(n => ridOf2(n.id).padEnd(16) + String(n.pri).padStart(3) + '   ' + n.display.padEnd(16) + hms(n.dead).padEnd(12) + M.ipStr(n.ip).padEnd(16) + n.via + '  (VRF ' + v + ')'));
    const rows = vrfRows.concat(M.ospfNeighbors(net, devId).map(n => ridOf(n.id).padEnd(16) + String(n.pri).padStart(3) + '   ' + n.display.padEnd(16) + hms(n.dead).padEnd(12) + M.ipStr(n.ip).padEnd(16) + n.via));
    return ok('Neighbor ID     Pri   State           Dead Time   Address         Interface\n' + rows.join('\n'));
  }
  if (!o || o.processId == null) return ok('');
  {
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

/* ---------- DMVPN: NHRP ---------- */
function nhrpInterface(c, p, neg, a) {
  if (p.kind !== 'tunnel') return err('% NHRP commands are only valid on a Tunnel interface');
  const raw = rawWords(c, neg), n = p.nhrp = p.nhrp || {};
  const done = r => { if (!Object.keys(n).length) delete p.nhrp; return r; };
  switch (a[2]) {
    case 'network-id': { if (neg) { delete n.networkId; return done(ok('')); } const id = num(a[3], 1, 4294967295); if (id == null) return done(err('% Use ip nhrp network-id <1-4294967295>')); n.networkId = id; return done(ok('')); }
    case 'nhs': {
      const ip = v4(a[3]); if (ip == null) return done(err('% Use ip nhrp nhs <hub-tunnel-ip> [nbma <hub-nbma-ip>]'));
      n.nhs = (n.nhs || []).filter(x => x !== ip);
      if (!neg) {
        n.nhs.push(ip);
        if (a[4] === 'nbma') { const nb = v4(a[5]); if (nb == null) return done(err('% Invalid NBMA address')); n.maps = (n.maps || []).filter(m => m.tunnelIp !== ip).concat([{ tunnelIp: ip, nbma: nb }]); n.mcast = [...new Set([...(n.mcast || []), nb])]; }
      }
      if (!n.nhs.length) delete n.nhs; return done(ok(''));
    }
    case 'map': {
      if (a[3] === 'multicast') {
        const v = a[4] === 'dynamic' ? 'dynamic' : v4(a[4]); if (v == null) return done(err('% Use ip nhrp map multicast <nbma-ip> | dynamic'));
        n.mcast = (n.mcast || []).filter(x => x !== v); if (!neg) n.mcast.push(v); if (!n.mcast.length) delete n.mcast; return done(ok(''));
      }
      const tip = v4(a[3]), nb = v4(a[4]); if (tip == null || nb == null || a.length !== 5) return done(err('% Use ip nhrp map <tunnel-ip> <nbma-ip>'));
      n.maps = (n.maps || []).filter(m => m.tunnelIp !== tip); if (!neg) n.maps.push({ tunnelIp: tip, nbma: nb }); if (!n.maps.length) delete n.maps; return done(ok(''));
    }
    case 'authentication': { if (neg) { delete n.auth; return done(ok('')); } if (!raw[3]) return done(err('% Use ip nhrp authentication <string>')); n.auth = raw[3].slice(0, 8); return done(ok(raw[3].length > 8 ? '% NHRP authentication string truncated to 8 characters' : '')); }
    case 'redirect': case 'shortcut': { if (a.length !== 3) return done(err('% Use ip nhrp ' + a[2])); if (neg) delete n[a[2]]; else n[a[2]] = true; return done(ok('')); }
    case 'holdtime': { if (neg) { delete n.holdtime; return done(ok('')); } const h = num(a[3], 1, 65535); if (h == null) return done(err('% Use ip nhrp holdtime <seconds>')); n.holdtime = h; return done(ok('')); }
  }
  return done(err('% Use ip nhrp network-id | nhs | map | map multicast | authentication | redirect | shortcut | holdtime'));
}
function showDmvpn(net, devId, dev, q) {
  const tunnels = Object.entries(dev.ifaces).filter(([, p]) => p.kind === 'tunnel' && p.nhrp && p.nhrp.networkId != null);
  if (q === 'dmvpn' || q === 'dmvpn detail') {
    return ok('Legend: Attrb --> S - Static, D - Dynamic, I - Incomplete\n        # Ent --> Number of NHRP entries with same NBMA peer\n==========================================================================\n' + tunnels.map(([n, p]) => {
      const rows = M.nhrpTable(net, devId, n), hub = rows.some(r => r.role === 'spoke');
      return '\nInterface: ' + n + ', IPv4 NHRP Details\nType:' + (hub ? 'Hub' : 'Spoke') + ', NHRP Peers:' + rows.length + ',\n\n # Ent  Peer NBMA Addr Peer Tunnel Add State  Attrb\n ----- --------------- --------------- ----- -----\n' +
        rows.map(r => '     1 ' + M.ipStr(r.nbma).padEnd(16) + M.ipStr(r.tunnelIp).padEnd(16) + 'UP    ' + (r.type === 'static' ? 'S' : 'D')).join('\n') +
        ((p.nhrp.nhs || []).filter(h => !rows.some(r => r.tunnelIp === h)).map(h => '\n     1 ' + M.ipStr(((p.nhrp.maps || []).find(m => m.tunnelIp === h) || {}).nbma || 0).padEnd(16) + M.ipStr(h).padEnd(16) + 'NHRP  I').join(''));
    }).join('\n'));
  }
  if (q === 'ip nhrp' || q === 'ip nhrp brief') return ok(tunnels.flatMap(([n]) => M.nhrpTable(net, devId, n).map(r => M.ipStr(r.tunnelIp) + '/32 via ' + M.ipStr(r.tunnelIp) + '\n   ' + n + '\n   Type: ' + r.type + ', Flags: ' + (r.role === 'spoke' ? 'registered' : r.role === 'hub' ? 'nhs' : 'router used') + '\n   NBMA address: ' + M.ipStr(r.nbma))).join('\n'));
  if (q === 'ip nhrp nhs') return ok('Legend: E=Expecting replies, R=Responding, W=Waiting\n' + tunnels.filter(([, p]) => p.nhrp.nhs).map(([n, p]) => n + ':\n' + p.nhrp.nhs.map(h => {
    const up = M.nhrpTable(net, devId, n).some(r => r.tunnelIp === h && r.role === 'hub');
    return M.ipStr(h).padEnd(17) + (up ? 'RE' : 'E ') + '  NBMA Address: ' + M.ipStr(((p.nhrp.maps || []).find(m => m.tunnelIp === h) || {}).nbma || 0);
  }).join('\n')).join('\n'));
  return null;
}

/* ---------- device access: SSH, AAA, lines, SNMP, debug ---------- */
const accessGear = dev => !dev.brand && (dev.kind === 'router' || dev.kind === 'switch' || (dev.kind === 'firewall' && dev.firewallOS === 'ios'));
function accessGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  if (!accessGear(dev)) return undefined;
  if (a[0] === 'ip' && (a[1] === 'domain-name' || (a[1] === 'domain' && a[2] === 'name'))) {
    const v = raw[a[1] === 'domain' ? 3 : 2];
    if (neg) { delete dev.domainName; return ok(''); }
    if (!v) return err('% Use ip domain-name <name>'); dev.domainName = v; return ok('');
  }
  if (a[0] === 'crypto' && a[1] === 'key' && a[2] === 'generate' && a[3] === 'rsa') {
    const m = /modulus (\d+)/.exec(a.join(' ')), bits = m ? Number(m[1]) : null;
    if (!dev.hostname || /^(router|switch)$/i.test(dev.hostname)) return err('% Please define a hostname other than ' + (dev.kind === 'switch' ? 'Switch' : 'Router') + '.');
    if (!dev.domainName) return err('% Please define a domain-name first.');
    if (bits == null || bits < 360 || bits > 4096) return err('% Use crypto key generate rsa [general-keys] modulus <360-4096>');
    dev.ssh = Object.assign(dev.ssh || {}, { keyBits: bits });
    return ok('The name for the keys will be: ' + dev.hostname + '.' + dev.domainName + '\n\n% The key modulus size is ' + bits + ' bits\n% Generating ' + bits + ' bit RSA keys, keys will be non-exportable...\n[OK]\n%SSH-5-ENABLED: SSH ' + (bits >= 768 ? '1.99' : '1.5') + ' has been enabled');
  }
  if (a[0] === 'crypto' && a[1] === 'key' && a[2] === 'zeroize' && a[3] === 'rsa') { if (dev.ssh) delete dev.ssh.keyBits; return ok('% All keys will be removed.\n%SSH-5-DISABLED: SSH 1.99 has been disabled'); }
  if (a[0] === 'ip' && a[1] === 'ssh') {
    dev.ssh = dev.ssh || {};
    if (a[2] === 'version') {
      if (neg) { delete dev.ssh.version; return ok(''); }
      if (!['1', '2'].includes(a[3])) return err('% Use ip ssh version 1 | 2');
      if (a[3] === '2' && (dev.ssh.keyBits || 0) < 768) return err('Please create RSA keys to enable SSH (and of atleast 768 bits for SSH v2).');
      dev.ssh.version = Number(a[3]); return ok('');
    }
    if (a[2] === 'time-out' || a[2] === 'authentication-retries') { const n = num(a[3], 0, a[2] === 'time-out' ? 120 : 5); if (neg) { delete dev.ssh[a[2]]; return ok(''); } if (n == null) return err('% Invalid value'); dev.ssh[a[2]] = n; return ok(''); }
    return err('% Use ip ssh version | time-out | authentication-retries');
  }
  if (a[0] === 'username' && raw[1]) {
    const name = raw[1]; dev.users = dev.users || {};
    if (neg) { delete dev.users[name]; return ok(''); }
    let i = 2, privilege = 1;
    if (a[i] === 'privilege') { privilege = num(a[i + 1], 0, 15); if (privilege == null) return err('% Privilege must be 0-15'); i += 2; }
    if (!['secret', 'password'].includes(a[i]) || !raw[i + 1]) return err('% Use username <name> [privilege <0-15>] secret <password>');
    const value = raw.slice(/^[0579]$/.test(raw[i + 1]) && raw[i + 2] ? i + 2 : i + 1).join(' ');
    dev.users[name] = { privilege, [a[i]]: value }; return ok('');
  }
  if (a[0] === 'enable' && ['secret', 'password'].includes(a[1])) {
    if (neg) { delete dev['enable' + (a[1] === 'secret' ? 'Secret' : 'Password')]; return ok(''); }
    if (!raw[2]) return err('% Use enable secret <password>');
    dev['enable' + (a[1] === 'secret' ? 'Secret' : 'Password')] = raw.slice(/^[0579]$/.test(raw[2]) && raw[3] ? 3 : 2).join(' '); return ok('');
  }
  if (a[0] === 'service' && a[1] === 'password-encryption' && a.length === 2) { if (neg) delete dev.passwordEncryption; else dev.passwordEncryption = true; return ok(''); }
  if (a[0] === 'aaa' && a[1] === 'new-model' && a.length === 2) { dev.aaa = dev.aaa || {}; if (neg) dev.aaa.newModel = false; else dev.aaa.newModel = true; return ok(''); }
  if (a[0] === 'aaa' && a[1] === 'authentication' && a[2] === 'login' && raw[3]) {
    if (!(dev.aaa && dev.aaa.newModel)) return err('% AAA must be enabled first: aaa new-model');
    const list = raw[3]; dev.aaa.lists = dev.aaa.lists || {};
    if (neg) { delete dev.aaa.lists[list]; return ok(''); }
    const methods = a.slice(4);
    if (methods[0] === 'group') return err('% RADIUS and TACACS+ servers are not simulated; use local');
    if (!methods.length || methods.some(x => !['local', 'none', 'local-case'].includes(x))) return err('% Use aaa authentication login default | <list> local [none]');
    dev.aaa.lists[list] = methods[0] === 'local-case' ? 'local' : methods[0]; return ok('');
  }
  if (a[0] === 'line' && (a[1] === 'vty' || a[1] === 'console' || a[1] === 'con')) {
    const kind = a[1] === 'vty' ? 'vty' : 'console';
    if (kind === 'vty' && (num(a[2], 0, 15) == null || (a[3] != null && num(a[3], 0, 15) == null))) return err('% Use line vty <0-15> [<0-15>]');
    dev[kind] = dev[kind] || {}; if (kind === 'vty') dev.vty.range = [Number(a[2]), Number(a[3] != null ? a[3] : a[2])];
    cli.iosLine = kind; cli.iosMode = 'line'; return ok('');
  }
  if (a[0] === 'snmp-server') {
    dev.snmp = dev.snmp || {};
    if (a[1] === 'community' && raw[2]) {
      dev.snmp.communities = dev.snmp.communities || {};
      if (neg) { delete dev.snmp.communities[raw[2]]; return ok(''); }
      const mode = a[3] || 'ro'; if (!['ro', 'rw'].includes(mode) || a.length > 5) return err('% Use snmp-server community <string> ro | rw [<acl>]');
      dev.snmp.communities[raw[2]] = { mode, acl: raw[4] ? (/^\d+$/.test(raw[4]) ? raw[4] : raw[4].toUpperCase()) : null }; return ok('');
    }
    if (a[1] === 'group' && raw[2]) {
      dev.snmp.groups = dev.snmp.groups || {};
      if (neg) { delete dev.snmp.groups[raw[2]]; return ok(''); }
      if (a[3] !== 'v3' || !['noauth', 'auth', 'priv'].includes(a[4])) return err('% Use snmp-server group <name> v3 noauth | auth | priv [read <view>] [access <acl>]');
      const g = { secModel: 'v3', level: a[4] };
      for (let i = 5; i < a.length; i += 2) {
        if (a[i] === 'read' && raw[i + 1]) g.read = raw[i + 1];
        else if (a[i] === 'access' && raw[i + 1]) g.acl = /^\d+$/.test(raw[i + 1]) ? raw[i + 1] : raw[i + 1].toUpperCase();
        else return err('% Use snmp-server group <name> v3 noauth | auth | priv [read <view>] [access <acl>]');
      }
      dev.snmp.groups[raw[2]] = g; return ok('');
    }
    if (a[1] === 'user' && raw[2]) {
      dev.snmp.users = dev.snmp.users || {};
      if (neg) { delete dev.snmp.users[raw[2]]; return ok(''); }
      if (!raw[3] || a[4] !== 'v3') return err('% Use snmp-server user <user> <group> v3 [auth md5|sha <pass> [priv des|aes 128 <pass>]]');
      const grpName = raw[3], grp = dev.snmp.groups && dev.snmp.groups[grpName];
      if (!grp) return err('% SNMP group ' + grpName + ' not found; configure snmp-server group first');
      const u = { group: grpName };
      let i = 5;
      if (a[i] === 'encrypted') i++;
      if (a[i] === 'auth') {
        if (!['md5', 'sha'].includes(a[i + 1]) || !raw[i + 2]) return err('% Use auth md5 | sha <password>');
        u.authProto = a[i + 1].toUpperCase(); u.authPass = raw[i + 2]; i += 3;
      }
      if (a[i] === 'priv') {
        const alg = a[i + 1];
        if (!['des', 'aes', '3des'].includes(alg)) return err('% Use priv des | aes 128 <password>');
        i += 2;
        if (alg === 'aes' && a[i] === '128') i++;
        if (!raw[i]) return err('% Use priv des | aes 128 <password>');
        u.privProto = alg === 'aes' ? 'AES' : alg.toUpperCase(); u.privPass = raw[i]; i++;
      }
      if (i < a.length) return err('% Invalid SNMPv3 user parameters');
      dev.snmp.users[raw[2]] = u; return ok('');
    }
    if (a[1] === 'location' || a[1] === 'contact') { if (neg) delete dev.snmp[a[1]]; else dev.snmp[a[1]] = raw.slice(2).join(' '); return ok(''); }
    if (a[1] === 'host') {
      const h = v4(a[2]); if (h == null) return err('% Use snmp-server host <address> [version 1 | 2c] <community>');
      dev.snmp.hosts = (dev.snmp.hosts || []).filter(x => x.ip !== h);
      if (!neg) { const vi = a.indexOf('version'); dev.snmp.hosts.push({ ip: h, version: vi > 0 ? a[vi + 1] : '1', community: raw[raw.length - 1] }); }
      return ok('');
    }
    if (a[1] === 'enable' && a[2] === 'traps') { if (neg) delete dev.snmp.traps; else dev.snmp.traps = a.slice(3).length ? a.slice(3) : ['all']; return ok(''); }
    return err('% Use snmp-server community | group | user | location | contact | host | enable traps');
  }
  if (a[0] === 'ip' && a[1] === 'http' && a[2] === 'secure-server' && a.length === 3) {
    if (neg) delete dev.httpsServer; else dev.httpsServer = true; return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'http' && a[2] === 'authentication' && ['local', 'aaa'].includes(a[3]) && a.length === 4) {
    if (neg) delete dev.httpAuth; else dev.httpAuth = a[3]; return ok('');
  }
  if (a[0] === 'restconf' && a.length === 1) {
    if (neg) delete dev.restconf; else dev.restconf = true; return ok('');
  }
  if (a[0] === 'netconf-yang' && a.length === 1) {
    if (neg) delete dev.netconfYang; else dev.netconfYang = true; return ok('');
  }
  if (a[0] === 'event' && a[1] === 'manager' && a[2] === 'applet' && raw[3] && a.length === 4) {
    dev.eem = dev.eem || {};
    if (neg) { delete dev.eem[raw[3]]; return ok(''); }
    dev.eem[raw[3]] = dev.eem[raw[3]] || { event: null, actions: [] };
    cli.iosEem = raw[3]; cli.iosMode = 'eem'; return ok('');
  }
  return undefined;
}
function eemMode(c) {
  const { dev, cli, words: w, raw: fullRaw } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  const ap = (dev.eem || {})[cli.iosEem];
  if (!ap) { cli.iosMode = 'config'; return err('% Applet no longer exists'); }
  const qStr = s => { const m = /"([^"]*)"/.exec(s) || /'([^']*)'/.exec(s); return m ? m[1] : null; };
  if (a[0] === 'event') {
    if (neg) { ap.event = null; return ok(''); }
    if (a[1] === 'syslog' && a[2] === 'pattern') {
      const pat = qStr(fullRaw) || raw.slice(3).join(' ');
      if (!pat) return err('% Use event syslog pattern "<regex>"');
      try { new RegExp(pat, 'i'); } catch { return err('% Invalid regular expression pattern'); }
      ap.event = { type: 'syslog', pattern: pat }; return ok('');
    }
    if (a[1] === 'track' && a[3] === 'state' && ['up', 'down', 'any'].includes(a[4]) && a.length === 5) {
      const t = num(a[2], 1, 1000); if (t == null) return err('% Use event track <1-1000> state up | down | any');
      ap.event = { type: 'track', track: t, state: a[4] }; return ok('');
    }
    if (a[1] === 'none' && a.length === 2) { ap.event = { type: 'none' }; return ok(''); }
    return err('% Use event syslog pattern "<regex>" | event track <n> state up|down|any | event none');
  }
  if (a[0] === 'action' && raw[1]) {
    const label = raw[1];
    ap.actions = ap.actions || [];
    if (neg) { ap.actions = ap.actions.filter(x => x.label !== label); return ok(''); }
    if (a[2] === 'cli' && a[3] === 'command') {
      const cmd = qStr(fullRaw) || raw.slice(4).join(' ');
      if (!cmd) return err('% Use action <label> cli command "<ios-command>"');
      ap.actions = ap.actions.filter(x => x.label !== label).concat([{ label, kind: 'cli', command: cmd }]).sort((x, y) => x.label.localeCompare(y.label));
      return ok('');
    }
    if (a[2] === 'syslog' && a[3] === 'msg') {
      const msg = qStr(fullRaw) || raw.slice(4).join(' ');
      if (!msg) return err('% Use action <label> syslog msg "<text>"');
      ap.actions = ap.actions.filter(x => x.label !== label).concat([{ label, kind: 'syslog', msg }]).sort((x, y) => x.label.localeCompare(y.label));
      return ok('');
    }
    return err('% Use action <label> cli command "<cmd>" | syslog msg "<text>"');
  }
  return err('% Use event syslog pattern | event track | event none | action <label> cli command | syslog msg');
}
function lineMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  const l = dev[cli.iosLine] = dev[cli.iosLine] || {};
  if (a[0] === 'login') {
    if (a[1] === 'authentication') { if (neg) { delete l.loginAuth; return ok(''); } if (!raw[2]) return err('% Use login authentication <list>'); l.loginAuth = raw[2]; return ok(''); }
    if (neg) { l.login = 'none'; return ok(''); }
    if (a[1] === 'local') { l.login = 'local'; return ok(''); }
    if (a.length === 1) { l.login = 'line'; return ok(l.password ? '' : "% Login disabled on line, until 'password' is set"); }
    return err('% Use login [local] | login authentication <list>');
  }
  if (a[0] === 'password') { if (neg) { delete l.password; return ok(''); } if (!raw[1]) return err('% Use password <text>'); l.password = raw.slice(/^[07]$/.test(raw[1]) && raw[2] ? 2 : 1).join(' '); return ok(''); }
  if (a[0] === 'transport' && a[1] === 'input') {
    if (neg) { delete l.transport; return ok(''); }
    const t = a.slice(2); if (!t.length || t.some(x => !['ssh', 'telnet', 'all', 'none'].includes(x))) return err('% Use transport input ssh | telnet | all | none');
    l.transport = t; return ok('');
  }
  if (a[0] === 'access-class') { if (neg) { delete l.accessClass; return ok(''); } if (!raw[1] || a[2] !== 'in') return err('% Use access-class <acl> in'); l.accessClass = /^\d+$/.test(raw[1]) ? raw[1] : raw[1].toUpperCase(); return ok(''); }
  if (a[0] === 'exec-timeout') { if (neg) { delete l.execTimeout; return ok(''); } const m = num(a[1], 0, 35791), s = a[2] != null ? num(a[2], 0, 2147483) : 0; if (m == null || s == null) return err('% Use exec-timeout <minutes> [<seconds>]'); l.execTimeout = [m, s]; return ok(''); }
  if (a[0] === 'privilege' && a[1] === 'level') { if (neg) { delete l.privilege; return ok(''); } const n = num(a[2], 0, 15); if (n == null) return err('% Use privilege level <0-15>'); l.privilege = n; return ok(''); }
  if (a[0] === 'logging' && a[1] === 'synchronous') { if (neg) delete l.loggingSync; else l.loggingSync = true; return ok(''); }
  return err('% Use login [local], password, transport input, access-class, exec-timeout, privilege level, logging synchronous');
}
const DEBUGS = { 'ip ospf adj': 'OSPF adjacency debugging is on', 'ip ospf hello': 'OSPF hello debugging is on', 'eigrp packets': 'EIGRP Packets debugging is on', 'ip routing': 'IP routing debugging is on', 'ip icmp': 'ICMP packet debugging is on' };
function debugCommand(net, devId, dev, words) {
  const undebug = words[0] === 'undebug' || (words[0] === 'no' && words[1] === 'debug');
  const rest = words.slice(words[0] === 'no' ? 2 : 1).join(' ');
  if (undebug || rest === '') {
    if (rest === 'all' || words[0] === 'u' || rest === '') { dev.debugs = []; return ok('All possible debugging has been turned off'); }
    if (!DEBUGS[rest]) return err('% Not simulated: debug ' + rest);
    dev.debugs = (dev.debugs || []).filter(x => x !== rest); return ok(DEBUGS[rest].replace(' is on', ' is off'));
  }
  if (rest === 'all') return err('% debug all is not simulated (it would overwhelm a real router); pick a specific debug');
  if (!DEBUGS[rest]) return err('% Not simulated: debug ' + rest + '. Available: ' + Object.keys(DEBUGS).map(x => 'debug ' + x).join(', '));
  dev.debugs = [...new Set([...(dev.debugs || []), rest])];
  const lines = M.systemLog(net, devId).filter(e => e.facility === 'DEBUG').map(e => e.message);
  return ok(DEBUGS[rest] + (lines.length ? '\n' + lines.join('\n') : '') + '\n(Debug output reflects current conditions; it also appears in show logging.)');
}
function showAccess(net, devId, dev, q) {
  if (!accessGear(dev)) return null;
  if (q === 'ip ssh') {
    const k = dev.ssh && dev.ssh.keyBits;
    return ok(k ? 'SSH Enabled - version ' + (dev.ssh.version === 2 ? '2.0' : dev.ssh.version === 1 ? '1.5' : '1.99') + '\nAuthentication methods:publickey,keyboard-interactive,password\nAuthentication timeout: ' + (dev.ssh['time-out'] || 120) + ' secs; Authentication retries: ' + (dev.ssh['authentication-retries'] != null ? dev.ssh['authentication-retries'] : 3) + '\nMinimum expected Diffie Hellman key size : 1024 bits'
      : 'SSH Disabled - version 1.99\n%Please create RSA keys to enable SSH (and of atleast 768 bits for SSH v2).');
  }
  if (q === 'crypto key mypubkey rsa') {
    if (!(dev.ssh && dev.ssh.keyBits)) return ok('');
    return ok('% Key pair was generated at: (not simulated)\nKey name: ' + (dev.hostname || dev.id) + '.' + dev.domainName + '\nKey type: RSA KEYS\n Storage Device: not specified\n Usage: General Purpose Key\n Key is not exportable.\n Key size: ' + dev.ssh.keyBits + ' bits\n Key Data: (not simulated)');
  }
  if (q === 'snmp community') return ok(Object.entries((dev.snmp && dev.snmp.communities) || {}).map(([n, x]) => '\nCommunity name: ' + n + '\nCommunity Index: ' + n + '\nCommunity SecurityName: ' + n + '\nstorage-type: nonvolatile        active\naccess: ' + (x.mode === 'rw' ? 'read-write' : 'read-only') + (x.acl ? '   access-list: ' + x.acl : '')).join('\n'));
  if (q === 'snmp user') {
    const us = Object.entries((dev.snmp && dev.snmp.users) || {});
    return ok(us.map(([n, u]) => 'User name: ' + n + '\nEngine ID: 800000090300AABBCCDDEE01\nstorage-type: nonvolatile        active\nAuthentication Protocol: ' + (u.authProto || 'None') + '\nPrivacy Protocol: ' + (u.privProto === 'AES' ? 'AES128' : u.privProto || 'None') + '\nGroup-name: ' + u.group).join('\n\n'));
  }
  if (q === 'snmp group') {
    const gs = Object.entries((dev.snmp && dev.snmp.groups) || {});
    return ok(gs.map(([n, g]) => 'groupname: ' + n + '                 security model:v3 ' + g.level + '\ncontextname: <no context specified>       storage-type: nonvolatile\nreadview : ' + (g.read || 'v1default') + '                     writeview: <no writeview specified>' + (g.acl ? '\naccess-list: ' + g.acl : '')).join('\n\n'));
  }
  if (q === 'snmp location' || q === 'snmp contact') return ok((dev.snmp && dev.snmp[q.split(' ')[1]]) || '');
  if (q === 'snmp host') return ok(((dev.snmp && dev.snmp.hosts) || []).map(h => 'Notification host: ' + M.ipStr(h.ip) + '\tudp-port: 162\ttype: trap\nuser: ' + h.community + '\tsecurity model: ' + (h.version === '2c' ? 'v2c' : 'v1')).join('\n\n'));
  if (q === 'platform software yang-management process') {
    const net = !!dev.netconfYang, rc = !!dev.restconf, hs = !!dev.httpsServer;
    return ok('confd            : ' + (net || rc ? 'Running' : 'Not Running') +
      '\nnesd             : ' + (net || rc ? 'Running' : 'Not Running') +
      '\nnginx/https      : ' + (hs ? 'Running' : 'Not Running') +
      '\nrestconfd        : ' + (rc && hs ? 'Running' : rc ? 'Running (HTTPS server disabled)' : 'Not Running'));
  }
  if (q === 'event manager policy registered') {
    const rows = Object.entries(dev.eem || {});
    if (!rows.length) return ok('No.  Class     Type    Event Type          Trap  Time Registered           Name');
    return ok('No.  Class     Type    Event Type          Time Registered           Name\n' +
      rows.map(([n, ap], i) => {
        const ev = !ap.event ? 'none' : ap.event.type === 'syslog' ? 'syslog pattern "' + ap.event.pattern + '"' : ap.event.type === 'track' ? 'track ' + ap.event.track + ' ' + ap.event.state : 'none';
        return String(i + 1).padEnd(5) + 'applet    user    ' + ev.padEnd(20) + 'runs:' + String(ap.runCount || 0).padEnd(20) + n;
      }).join('\n'));
  }
  if (q === 'debugging' || q === 'debug') return ok((dev.debugs || []).length ? 'Debugging is on for:\n' + dev.debugs.map(d => '  ' + DEBUGS[d]).join('\n') : '');
  if (q === 'line vty 0 4' || q === 'line vty' || q === 'users') {
    const v = dev.vty || {};
    return ok('vty lines ' + (v.range ? v.range.join('-') : '0-4') + ': transport input ' + (v.transport || ['all']).join(' ') + ', login ' + (dev.aaa && dev.aaa.newModel ? 'AAA (' + (v.loginAuth || 'default') + ')' : v.login || 'line') + (v.accessClass ? ', access-class ' + v.accessClass + ' in' : '') + '\n(No active sessions are simulated.)');
  }
  return null;
}
function runConfigAccess(dev) {
  const out = [], enc = v => dev.passwordEncryption ? '7 ' + M.ACCESS.type7(v) : v;
  if (dev.passwordEncryption) out.push('service password-encryption');
  if (dev.enableSecret) out.push('enable secret 9 (hashed by IOS; not shown by the simulator)');
  if (dev.enablePassword) out.push('enable password ' + enc(dev.enablePassword));
  if (dev.aaa && dev.aaa.newModel) { out.push('aaa new-model'); for (const [l, m] of Object.entries(dev.aaa.lists || {})) out.push('aaa authentication login ' + l + ' ' + m); }
  if (dev.domainName) out.push('ip domain name ' + dev.domainName);
  if (dev.ssh && dev.ssh.version) out.push('ip ssh version ' + dev.ssh.version);
  for (const [n, u] of Object.entries(dev.users || {})) out.push('username ' + n + (u.privilege !== 1 ? ' privilege ' + u.privilege : '') + (u.secret != null ? ' secret 9 (hashed)' : ' password ' + enc(u.password)));
  const s = dev.snmp || {};
  for (const [n, x] of Object.entries(s.communities || {})) out.push('snmp-server community ' + n + ' ' + x.mode.toUpperCase() + (x.acl ? ' ' + x.acl : ''));
  for (const [n, g] of Object.entries(s.groups || {})) out.push('snmp-server group ' + n + ' v3 ' + g.level + (g.read ? ' read ' + g.read : '') + (g.acl ? ' access ' + g.acl : ''));
  for (const [n, u] of Object.entries(s.users || {})) out.push('snmp-server user ' + n + ' ' + u.group + ' v3' + (u.authProto ? ' auth ' + u.authProto.toLowerCase() + ' ' + u.authPass : '') + (u.privProto ? ' priv ' + (u.privProto === 'AES' ? 'aes 128' : u.privProto.toLowerCase()) + ' ' + u.privPass : ''));
  if (s.location) out.push('snmp-server location ' + s.location);
  if (s.contact) out.push('snmp-server contact ' + s.contact);
  if (s.traps) out.push('snmp-server enable traps' + (s.traps[0] === 'all' ? '' : ' ' + s.traps.join(' ')));
  for (const h of s.hosts || []) out.push('snmp-server host ' + M.ipStr(h.ip) + (h.version === '2c' ? ' version 2c' : '') + ' ' + h.community);
  if (dev.httpsServer) out.push('ip http secure-server');
  if (dev.httpAuth) out.push('ip http authentication ' + dev.httpAuth);
  if (dev.restconf) out.push('restconf');
  if (dev.netconfYang) out.push('netconf-yang');
  for (const [n, ap] of Object.entries(dev.eem || {})) {
    out.push('!', 'event manager applet ' + n);
    if (ap.event) {
      if (ap.event.type === 'syslog') out.push(' event syslog pattern "' + ap.event.pattern + '"');
      else if (ap.event.type === 'track') out.push(' event track ' + ap.event.track + ' state ' + ap.event.state);
      else if (ap.event.type === 'none') out.push(' event none');
    }
    for (const act of ap.actions || []) {
      if (act.kind === 'cli') out.push(' action ' + act.label + ' cli command "' + act.command + '"');
      else if (act.kind === 'syslog') out.push(' action ' + act.label + ' syslog msg "' + act.msg + '"');
    }
  }
  for (const kind of ['console', 'vty']) {
    const l = dev[kind]; if (!l) continue;
    out.push('!', kind === 'vty' ? 'line vty ' + (l.range || [0, 4]).join(' ') : 'line con 0');
    if (l.execTimeout) out.push(' exec-timeout ' + l.execTimeout.join(' '));
    if (l.privilege != null) out.push(' privilege level ' + l.privilege);
    if (l.password) out.push(' password ' + enc(l.password));
    if (l.loggingSync) out.push(' logging synchronous');
    if (l.loginAuth) out.push(' login authentication ' + l.loginAuth);
    if (l.login === 'local') out.push(' login local'); else if (l.login === 'none') out.push(' no login'); else if (l.login === 'line') out.push(' login');
    if (l.accessClass) out.push(' access-class ' + l.accessClass + ' in');
    if (l.transport) out.push(' transport input ' + l.transport.join(' '));
  }
  return out;
}

/* ---------- IPv6 routing: OSPFv3 and EIGRP for IPv6 ---------- */
function ipv6Global(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (a[0] === 'ipv6' && a[1] === 'router' && ['ospf', 'eigrp'].includes(a[2]) && a.length === 4) {
    const key = a[2] === 'ospf' ? 'ospf6' : 'eigrp6', idKey = a[2] === 'ospf' ? 'pid' : 'asn', id = num(a[3], 1, 65535);
    if (id == null) return err(/^\d+$/.test(a[3]) ? '% Process number must be 1-65535' : '% Named-mode EIGRP is not simulated');
    if (neg) { if (!dev[key] || dev[key][idKey] !== id) return err('% Process not running'); delete dev[key]; return ok(''); }
    if (dev.ipv6Routing !== true) return err('% IPv6 routing not enabled');
    if (dev[key] && dev[key][idKey] !== id) return err('% This simulator runs one ' + (a[2] === 'ospf' ? 'OSPFv3' : 'EIGRP IPv6') + ' process per router');
    dev[key] = dev[key] || { [idKey]: id };
    cli.iosMode = a[2] === 'ospf' ? 'router-ospf6' : 'router-eigrp6'; return ok('');
  }
  if (a[0] === 'router' && a[1] === 'ospfv3') return err('% OSPFv3 address-family mode is not simulated; use ipv6 router ospf <process-id>');
  if (a[0] === 'ipv6' && a[1] === 'access-list' && c.raw.trim().split(/\s+/)[neg ? 3 : 2] && a.length === 3) {
    const name = rawWords(c, neg)[2].toUpperCase();
    dev.acls6 = dev.acls6 || {};
    if (neg) { delete dev.acls6[name]; return ok(''); }
    dev.acls6[name] = dev.acls6[name] || [];
    cli.iosAcl6 = name; cli.iosMode = 'acl6'; return ok('');
  }
  return undefined;
}
const ACL6_PORTS = { www: 80, http: 80, https: 443, ssh: 22, domain: 53, telnet: 23, snmp: 161 };
function acl6Endpoint(words, at) {
  const t = words[at]; if (!t) return null;
  if (t === 'any') return { val: 'any', next: at + 1 };
  if (t === 'host') {
    const v = M.ip6(words[at + 1]); return v == null ? null : { val: { net: M.ip6Str(v), prefix: 128 }, next: at + 2 };
  }
  const c6 = M.cidr6(t);
  return c6 ? { val: { net: M.ip6Str(c6.net), prefix: c6.prefix }, next: at + 1 } : null;
}
function acl6EndStr(e) { return e === 'any' ? 'any' : e.prefix === 128 ? 'host ' + e.net : e.net + '/' + e.prefix; }
function ipv6AclMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  dev.acls6 = dev.acls6 || {};
  const list = dev.acls6[cli.iosAcl6] = dev.acls6[cli.iosAcl6] || [];
  if (neg && /^\d+$/.test(a[0] || '') && a.length === 1) {
    const seq = Number(a[0]);
    dev.acls6[cli.iosAcl6] = list.filter(r => r.seq !== seq);
    return ok('');
  }
  if (neg) return err('% Use no <sequence> to remove an IPv6 ACL entry');
  let i = 0, seq = null;
  if (/^\d+$/.test(w[0] || '')) { seq = Number(w[0]); i++; }
  else if (w[0] === 'sequence' && /^\d+$/.test(w[1] || '')) { seq = Number(w[1]); i += 2; }
  const action = w[i++], proto = w[i++];
  if (!['permit', 'deny'].includes(action) || !['ipv6', 'tcp', 'udp', 'icmp', 'icmpv6'].includes(proto))
    return err('% Use [sequence <n>] permit|deny ipv6|tcp|udp|icmpv6 <src> <dst> [eq <port>]');
  const src = acl6Endpoint(w, i); if (!src) return err('% Invalid IPv6 source address (use any, host <addr>, or <prefix>/<len>)'); i = src.next;
  const dst = acl6Endpoint(w, i); if (!dst) return err('% Invalid IPv6 destination address (use any, host <addr>, or <prefix>/<len>)'); i = dst.next;
  let dport = null;
  if (w[i] === 'eq' && ['tcp', 'udp'].includes(proto)) {
    const pv = ACL6_PORTS[w[i + 1]] != null ? ACL6_PORTS[w[i + 1]] : num(w[i + 1], 1, 65535);
    if (pv == null || i + 2 !== w.length) return err('% Invalid port after eq');
    dport = pv; i += 2;
  }
  if (i !== w.length) return err('% Use [sequence <n>] permit|deny ipv6|tcp|udp|icmpv6 <src> <dst> [eq <port>]');
  if (seq == null) seq = Math.max(0, ...list.map(r => r.seq || 0)) + 10;
  if (list.some(r => r.seq === seq)) return err('% Sequence number ' + seq + ' already exists; remove it with no ' + seq);
  const rule = { seq, action: action === 'deny' ? 'deny' : 'allow', proto: proto === 'icmpv6' ? 'icmp' : proto, src: src.val, dst: dst.val };
  if (dport != null) rule.dport = dport;
  list.push(rule); list.sort((x, y) => x.seq - y.seq);
  return ok('');
}
function ipv6RouterMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  const o = cli.iosMode === 'router-ospf6' ? dev.ospf6 : dev.eigrp6;
  if (!o) { cli.iosMode = 'config'; return err('% Process removed'); }
  const isEigrp = cli.iosMode === 'router-eigrp6';
  if ((a[0] === 'router-id' && !isEigrp) || (isEigrp && a[0] === 'eigrp' && a[1] === 'router-id')) {
    if (neg) { delete o.routerId; return ok(''); }
    const id = v4(a[isEigrp ? 2 : 1]); if (id == null || id === 0) return err('% Use ' + (isEigrp ? 'eigrp ' : '') + 'router-id <a.b.c.d>');
    o.routerId = id; return ok('');
  }
  if (a[0] === 'passive-interface' && a.length === 2) {
    const name = c.h.iface(dev, a[1]); if (!name) return err('% Invalid interface');
    o.passiveInterfaces = (o.passiveInterfaces || []).filter(x => x !== name); if (!neg) o.passiveInterfaces.push(name); return ok('');
  }
  if (a[0] === 'redistribute' && ['connected', 'static'].includes(a[1])) {
    o.redistribute = o.redistribute || {};
    if (neg) delete o.redistribute[a[1]]; else o.redistribute[a[1]] = true;
    if (!Object.keys(o.redistribute).length) delete o.redistribute; return ok('');
  }
  if (a[0] === 'shutdown' && a.length === 1) { if (neg) delete o.shutdown; else o.shutdown = true; return ok(''); }
  if (!isEigrp && a[0] === 'auto-cost' && a[1] === 'reference-bandwidth') {
    if (neg) { delete o.referenceBandwidth; return ok(''); }
    const n = num(a[2], 1, 4294967); if (n == null) return err('% Use auto-cost reference-bandwidth <mbps>'); o.referenceBandwidth = n; return ok('');
  }
  if (isEigrp && a[0] === 'variance') { if (neg) { delete o.variance; return ok(''); } const v = num(a[1], 1, 128); if (v == null) return err('% Use variance <1-128>'); o.variance = v; return ok(''); }
  if (isEigrp && a[0] === 'eigrp' && a[1] === 'log-neighbor-changes') return ok('');
  return err(isEigrp ? '% Use eigrp router-id, passive-interface, redistribute connected|static, variance, shutdown' : '% Use router-id, passive-interface, redistribute connected|static, auto-cost reference-bandwidth, shutdown');
}
function ipv6Interface(c, p, neg, a) {
  if (a[0] === 'ipv6' && a[1] === 'address' && a[3] === 'link-local' && a.length === 4) {
    const ll = M.ip6(a[2]); if (ll == null || (ll >> 118n) !== 0x3fan) return err('% Link-local addresses must be in fe80::/10');
    if (neg) delete p.ll6; else p.ll6 = M.ip6Str(ll); return ok('');
  }
  if (a[0] === 'ipv6' && a[1] === 'enable' && a.length === 2) { if (neg) delete p.ipv6Enable; else p.ipv6Enable = true; return ok(''); }
  if (a[0] === 'ipv6' && a[1] === 'ospf' && a[3] === 'area') {
    const pid = num(a[2], 1, 65535), area = c.h.ospfAreaId(a[4]);
    if (neg) { delete p.ospf6; return ok(''); }
    if (pid == null || area == null || a.length !== 5) return err('% Use ipv6 ospf <process-id> area <area-id>');
    if (c.dev.ipv6Routing !== true) return err('% IPv6 routing not enabled');
    c.dev.ospf6 = c.dev.ospf6 || { pid };
    if (c.dev.ospf6.pid !== pid) return err('% OSPFv3 process ' + c.dev.ospf6.pid + ' is already running');
    p.ospf6 = { pid, area }; return ok('');
  }
  if (a[0] === 'ipv6' && a[1] === 'ospf' && a[2] === 'cost') {
    if (neg) { delete p.ospf6Cost; return ok(''); }
    const n = num(a[3], 1, 65535); if (n == null || a.length !== 4) return err('% Use ipv6 ospf cost <1-65535>'); p.ospf6Cost = n; return ok('');
  }
  if (a[0] === 'ipv6' && a[1] === 'eigrp' && a.length === 3) {
    if (neg) { delete p.eigrp6; return ok(''); }
    const asn = num(a[2], 1, 65535); if (asn == null) return err('% Use ipv6 eigrp <as>');
    if (c.dev.ipv6Routing !== true) return err('% IPv6 routing not enabled');
    p.eigrp6 = asn; return ok('');
  }
  if (a[0] === 'ipv6' && a[1] === 'traffic-filter' && a[2] && ['in', 'out'].includes(a[3]) && a.length === 4) {
    const name = rawWords(c, neg)[2].toUpperCase();
    if (neg) { if (p.trafficFilter6 && p.trafficFilter6[a[3]] === name) delete p.trafficFilter6[a[3]]; return ok(''); }
    if (!c.dev.acls6 || !c.dev.acls6[name]) return err('% IPv6 access-list ' + name + ' does not exist');
    p.trafficFilter6 = p.trafficFilter6 || {}; p.trafficFilter6[a[3]] = name; return ok('');
  }
  return undefined;
}
function showIpv6Routing(net, devId, dev, q) {
  const V = M.V6R, rid = key => { const r = V.rid(dev, key); return r == null ? null : M.ipStr(r); };
  const m = /^ipv6 route(?: (ospf|eigrp|static|connected))?$/.exec(q);
  if (m) {
    const rows = [], want = m[1];
    for (const [n, p] of Object.entries(dev.ifaces)) if (p.ip6 != null && p.up !== false && (!want || want === 'connected')) {
      rows.push({ k: M.ip6(p.ip6), t: 'C   ' + M.ip6Str(M.networkOf6(M.ip6(p.ip6), p.mask6)) + '/' + p.mask6 + ' [0/0]\n     via ' + n + ', directly connected' });
      rows.push({ k: M.ip6(p.ip6), t: 'L   ' + p.ip6 + '/128 [0/0]\n     via ' + n + ', receive' });
    }
    const label = r => r.proto === 'static' ? 'S' : r.proto === 'ospf6' ? r.code : r.code;
    for (const r of M.allRoutes6(net, devId)) {
      const kind = r.proto === 'static' ? 'static' : r.proto === 'ospf6' ? 'ospf' : 'eigrp';
      if (want && want !== kind) continue;
      rows.push({ k: M.ip6(r.dest), t: label(r).padEnd(4) + (r.prefix === 0 ? '::' : M.ip6Str(M.ip6(r.dest))) + '/' + r.prefix + ' [' + r.ad + '/' + (r.metric || 0) + ']\n     via ' + r.via + (r.iface ? ', ' + r.iface : '') });
    }
    return ok('IPv6 Routing Table - default' + (dev.ipv6Routing === false ? ' (ipv6 unicast-routing is disabled)' : '') +
      '\nCodes: C - Connected, L - Local, S - Static, O - OSPF Intra, OI - OSPF Inter, OE2 - OSPF ext 2\n       D - EIGRP, EX - EIGRP external\n' + (rows.sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : 0)).map(r => r.t).join('\n') || '(no IPv6 routes)'));
  }
  if (q === 'ipv6 ospf' || q === 'ipv6 ospf neighbor' || q === 'ipv6 ospf interface brief') {
    if (!dev.ospf6) return ok('');
    if (rid('ospf6') == null) return ok('%OSPFv3-4-NORTRID: Process OSPFv3-' + dev.ospf6.pid + '-IPv6 could not pick a router-id, please configure manually');
    if (q === 'ipv6 ospf') return ok(' Routing Process "ospfv3 ' + dev.ospf6.pid + '" with ID ' + rid('ospf6') + (dev.ospf6.shutdown ? '\n Process is shut down' : '') + '\n Reference bandwidth unit is ' + (dev.ospf6.referenceBandwidth || 100) + ' mbps' + (dev.ospf6.redistribute ? '\n It is an autonomous system boundary router' : ''));
    if (q === 'ipv6 ospf neighbor') return ok('            OSPFv3 Router with ID (' + rid('ospf6') + ') (Process ID ' + dev.ospf6.pid + ')\n\nNeighbor ID     Pri   State           Dead Time   Interface ID    Interface\n' +
      V.o3Neighbors(net, devId).map(n => M.ipStr(n.rid).padEnd(16) + '  1   ' + (n.state + '/' + n.role).padEnd(16) + '00:00:40    ' + n.ll.padEnd(16) + n.via).join('\n'));
    return ok('Interface    PID   Area            Intf ID    Cost  State Nbrs F/C\n' + Object.keys(dev.ifaces).filter(n => V.o3If(dev, n) != null).map(n => {
      const nb = V.o3Neighbors(net, devId).filter(x => x.via === n);
      return n.padEnd(13) + String(dev.ospf6.pid).padEnd(6) + V.o3If(dev, n).padEnd(16) + String(Object.keys(dev.ifaces).indexOf(n) + 1).padEnd(11) + String(V.o3Cost(dev, n)).padEnd(6) + (nb.length ? 'P2P' : 'DR').padEnd(6) + nb.filter(x => x.state === 'FULL').length + '/' + nb.length;
    }).join('\n'));
  }
  if (q === 'ipv6 eigrp neighbors' || q === 'ipv6 eigrp topology' || q === 'ipv6 eigrp interfaces') {
    if (!dev.eigrp6) return ok('');
    const as = 'AS(' + dev.eigrp6.asn + ')';
    if (rid('eigrp6') == null) return ok('% EIGRP-IPv6 ' + as + ' is not running: no router ID (configure eigrp router-id)');
    if (q === 'ipv6 eigrp neighbors') return ok('EIGRP-IPv6 Neighbors for ' + as + '\nH   Address                 Interface              Hold\n' + V.e6Neighbors(net, devId).map((n, i) => String(i).padEnd(4) + 'Link-local address:\n    ' + n.ll.padEnd(24) + n.via.padEnd(23) + String(n.hold).padStart(4)).join('\n'));
    if (q === 'ipv6 eigrp interfaces') return ok('EIGRP-IPv6 Interfaces for ' + as + '\nInterface              Peers\n' + Object.keys(dev.ifaces).filter(n => V.e6If(dev, n)).map(n => n.padEnd(23) + String(V.e6Neighbors(net, devId).filter(x => x.via === n).length).padStart(5)).join('\n'));
    const lines = [];
    for (const r of V.e6Topology(net, devId)) {
      lines.push('P ' + r.dest + '/' + r.prefix + ', ' + (r.local ? 1 : r.paths.filter(p => p.successor).length) + ' successors, FD is ' + r.fd);
      if (r.local) lines.push('        via ' + r.local);
      for (const p of r.paths.filter(p => p.successor || p.feasible)) lines.push('        via ' + p.via + ' (' + p.metric + '/' + p.rd + '), ' + p.iface);
    }
    return ok('EIGRP-IPv6 Topology Table for ' + as + '/ID(' + rid('eigrp6') + ')\nCodes: P - Passive, A - Active, U - Update, Q - Query, R - Reply,\n       r - reply Status, s - sia Status\n\n' + lines.join('\n'));
  }
  if (q === 'ipv6 protocols') {
    const out = ['IPv6 Routing Protocol is "connected"', 'IPv6 Routing Protocol is "static"'];
    if (dev.ospf6) out.push('IPv6 Routing Protocol is "ospf ' + dev.ospf6.pid + '"', '  Router ID ' + (rid('ospf6') || 'not set'), '  Interfaces:', ...Object.keys(dev.ifaces).filter(n => V.o3If(dev, n) != null).map(n => '    ' + n + ' (Area ' + V.o3If(dev, n) + ')'), ...(dev.ospf6.redistribute ? ['  Redistribution:', ...Object.keys(dev.ospf6.redistribute).map(x => '    Redistributing protocol ' + x)] : []));
    if (dev.eigrp6) out.push('IPv6 Routing Protocol is "eigrp ' + dev.eigrp6.asn + '"', '  EIGRP-IPv6 Protocol for AS(' + dev.eigrp6.asn + ')', '    Router-ID: ' + (rid('eigrp6') || 'not set'), '  Interfaces:', ...Object.keys(dev.ifaces).filter(n => V.e6If(dev, n)).map(n => '    ' + n));
    return ok(out.join('\n'));
  }
  return null;
}
function runConfigIpv6Routing(dev) {
  const out = [];
  if (dev.ospf6) {
    const o = dev.ospf6; out.push('!', 'ipv6 router ospf ' + o.pid);
    if (o.routerId != null) out.push(' router-id ' + M.ipStr(o.routerId));
    if (o.referenceBandwidth) out.push(' auto-cost reference-bandwidth ' + o.referenceBandwidth);
    for (const n of o.passiveInterfaces || []) out.push(' passive-interface ' + n);
    for (const x of Object.keys(o.redistribute || {})) out.push(' redistribute ' + x);
    if (o.shutdown) out.push(' shutdown');
  }
  if (dev.eigrp6) {
    const e = dev.eigrp6; out.push('!', 'ipv6 router eigrp ' + e.asn);
    if (e.routerId != null) out.push(' eigrp router-id ' + M.ipStr(e.routerId));
    for (const n of e.passiveInterfaces || []) out.push(' passive-interface ' + n);
    for (const x of Object.keys(e.redistribute || {})) out.push(' redistribute ' + x);
    if (e.variance) out.push(' variance ' + e.variance);
    if (e.shutdown) out.push(' shutdown');
  }
  return out;
}
function runConfigIpv6Interface(p) {
  const out = [];
  if (p.ipv6Enable) out.push(' ipv6 enable');
  if (p.ll6) out.push(' ipv6 address ' + p.ll6 + ' link-local');
  if (p.ospf6) out.push(' ipv6 ospf ' + p.ospf6.pid + ' area ' + p.ospf6.area);
  if (p.ospf6Cost != null) out.push(' ipv6 ospf cost ' + p.ospf6Cost);
  if (p.eigrp6 != null) out.push(' ipv6 eigrp ' + p.eigrp6);
  for (const dir of ['in', 'out']) if (p.trafficFilter6 && p.trafficFilter6[dir]) out.push(' ipv6 traffic-filter ' + p.trafficFilter6[dir] + ' ' + dir);
  return out;
}

/* ---------- IP multicast: PIM and IGMP ---------- */
const isGroup = a => a != null && (a >>> 28) === 14;
function mcastGlobal(c) {
  const { dev, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (dev.kind !== 'router') return undefined;
  if (a[0] === 'ip' && a[1] === 'multicast-routing' && (a.length === 2 || (a[2] === 'distributed' && a.length === 3))) { if (neg) delete dev.multicastRouting; else dev.multicastRouting = true; return ok(''); }
  if (a[0] !== 'ip' || a[1] !== 'pim') return undefined;
  if (a[2] === 'rp-address') {
    if (neg) { delete dev.pimRp; delete dev.pimRpOverride; return ok(''); }
    const rp = v4(a[3]); if (rp == null) return err('% Use ip pim rp-address <address> [override]');
    if (a.length > 5 || (a.length === 5 && a[4] !== 'override')) return err('% Group-list ACLs on the RP are not simulated; use ip pim rp-address <address> [override]');
    dev.pimRp = rp; if (a[4] === 'override') dev.pimRpOverride = true; else delete dev.pimRpOverride; return ok('');
  }
  if (a[2] === 'ssm') { if (neg) { delete dev.pimSsm; return ok(''); } if (a[3] !== 'default' || a.length !== 4) return err('% Simulated: ip pim ssm default (232.0.0.0/8)'); dev.pimSsm = true; return ok(''); }
  if (a[2] === 'spt-threshold') { if (neg) { delete dev.pimSptInfinity; return ok(''); } if (a[3] !== 'infinity' || a.length !== 4) return err('% Simulated: ip pim spt-threshold infinity (the default switches to the SPT at once)'); dev.pimSptInfinity = true; return ok(''); }
  const ifArg = x => x && c.h.iface(dev, x);
  if (a[2] === 'bsr-candidate') {
    if (neg) { delete dev.pimBsr; return ok(''); }
    const n = ifArg(a[3]), hash = a[4] != null ? num(a[4], 0, 32) : 0, pri = a[5] != null ? num(a[5], 0, 255) : 0;
    if (!n || hash == null || pri == null || a.length > 6) return err('% Use ip pim bsr-candidate <interface> [hash-mask-length] [priority]');
    dev.pimBsr = { iface: n, hash: a[4] != null ? hash : undefined, priority: pri }; return ok('');
  }
  if (a[2] === 'rp-candidate') {
    if (neg) { delete dev.pimCrp; return ok(''); }
    const n = ifArg(a[3]); let pri = 0;
    if (!n) return err('% Use ip pim rp-candidate <interface> [priority <0-255>]');
    if (a[4] === 'group-list') return err('% Group lists for candidate RPs are not simulated; the RP serves 224.0.0.0/4');
    if (a[4] === 'priority') { pri = num(a[5], 0, 255); if (pri == null || a.length !== 6) return err('% Use ip pim rp-candidate <interface> [priority <0-255>]'); }
    else if (a.length !== 4) return err('% Use ip pim rp-candidate <interface> [priority <0-255>]');
    dev.pimCrp = { iface: n, priority: pri }; return ok('');
  }
  if (a[2] === 'send-rp-announce' || a[2] === 'send-rp-discovery') {
    const key = a[2] === 'send-rp-announce' ? 'autoRpAnnounce' : 'autoRpDiscovery';
    if (neg) { delete dev[key]; return ok(''); }
    const hasIf = a[3] !== 'scope', n = hasIf ? ifArg(a[3]) : null, at = hasIf ? 4 : 3, scope = a[at] === 'scope' ? num(a[at + 1], 1, 255) : null;
    if ((hasIf && !n) || scope == null || (a.length !== at + 2) || (key === 'autoRpAnnounce' && !hasIf)) return err('% Use ip pim ' + a[2] + (key === 'autoRpAnnounce' ? ' <interface>' : ' [<interface>]') + ' scope <1-255>');
    dev[key] = { iface: n || Object.keys(dev.ifaces).find(x => dev.ifaces[x].ip != null && dev.ifaces[x].pim), scope }; return ok('');
  }
  if (a[2] === 'autorp' && a[3] === 'listener' && a.length === 4) { if (neg) delete dev.autoRpListener; else dev.autoRpListener = true; return ok(''); }
  if (a[2] === 'bidir-enable') return err('% Bidirectional PIM is not simulated');
  return err('% Use ip pim rp-address <ip> | ssm default | spt-threshold infinity');
}
function mcastInterface(c, p, neg, a) {
  const { dev } = c;
  if (dev.kind !== 'router' || a[0] !== 'ip' || !['pim', 'igmp'].includes(a[1])) return undefined;
  if (a[1] === 'pim') {
    if (['sparse-mode', 'dense-mode'].includes(a[2]) && a.length === 3) {
      if (neg) { delete p.pim; return ok(''); }
      p.pim = a[2] === 'sparse-mode' ? 'sparse' : 'dense';
      return ok(dev.multicastRouting ? '' : 'WARNING: "ip multicast-routing" is not configured,\n         IP Multicast packets will not be forwarded');
    }
    if (a[2] === 'sparse-dense-mode' && a.length === 3) { if (neg) delete p.pim; else p.pim = 'sparse-dense'; return ok(dev.multicastRouting || neg ? '' : 'WARNING: "ip multicast-routing" is not configured,\n         IP Multicast packets will not be forwarded'); }
    return err('% Simulated: ip pim sparse-mode | dense-mode (DR priority, timers and BFD are not)');
  }
  if (a[2] === 'version') { if (neg) { delete p.igmpVersion; return ok(''); } const v = num(a[3], 1, 3); if (v == null || v === 1 || a.length !== 4) return err('% Use ip igmp version 2 | 3'); p.igmpVersion = v; return ok(''); }
  if (a[2] === 'join-group') {
    const g = v4(a[3]), src = a[4] === 'source' ? v4(a[5]) : null;
    if (!isGroup(g) || (a.length > 4 && (a[4] !== 'source' || src == null || a.length !== 6))) return err('% Use ip igmp join-group <group> [source <ip>]');
    p.igmpJoins = (p.igmpJoins || []).filter(j => !(j.group === g && (j.source || null) === src));
    if (!neg) p.igmpJoins.push(src == null ? { group: g } : { group: g, source: src });
    if (!p.igmpJoins.length) delete p.igmpJoins;
    return ok('');
  }
  if (a[2] === 'static-group') return err('% Use ip igmp join-group (static-group is not simulated)');
  return err('% Use ip igmp join-group <group> [source <ip>] | ip igmp version 2|3');
}
function runConfigMcastGlobal(dev) {
  const out = [];
  if (dev.multicastRouting) out.push('ip multicast-routing');
  if (dev.pimRp != null) out.push('ip pim rp-address ' + M.ipStr(dev.pimRp) + (dev.pimRpOverride ? ' override' : ''));
  if (dev.pimBsr) out.push('ip pim bsr-candidate ' + dev.pimBsr.iface + (dev.pimBsr.hash != null || dev.pimBsr.priority ? ' ' + (dev.pimBsr.hash || 0) : '') + (dev.pimBsr.priority ? ' ' + dev.pimBsr.priority : ''));
  if (dev.pimCrp) out.push('ip pim rp-candidate ' + dev.pimCrp.iface + (dev.pimCrp.priority ? ' priority ' + dev.pimCrp.priority : ''));
  if (dev.autoRpAnnounce) out.push('ip pim send-rp-announce ' + dev.autoRpAnnounce.iface + ' scope ' + dev.autoRpAnnounce.scope);
  if (dev.autoRpDiscovery) out.push('ip pim send-rp-discovery ' + dev.autoRpDiscovery.iface + ' scope ' + dev.autoRpDiscovery.scope);
  if (dev.autoRpListener) out.push('ip pim autorp listener');
  if (dev.pimSsm) out.push('ip pim ssm default');
  if (dev.pimSptInfinity) out.push('ip pim spt-threshold infinity');
  return out;
}
function runConfigMcastIface(p) {
  const out = [];
  if (p.pim) out.push(' ip pim ' + p.pim + '-mode');
  for (const j of p.igmpJoins || []) out.push(' ip igmp join-group ' + M.ipStr(j.group) + (j.source != null ? ' source ' + M.ipStr(j.source) : ''));
  if (p.igmpVersion) out.push(' ip igmp version ' + p.igmpVersion);
  return out;
}
function mcastPing(net, devId, dev, target) {
  const MC = M.MCAST, res = MC.deliver(net, devId, target).filter(d => d.local && !d.skip);
  const me = (Object.values(dev.ifaces).find(x => x.ip != null && x.up !== false && x.kind !== 'loopback') || {}).ip;
  const replies = res.filter(d => d.ok).map(d => ({ d, ip: net.devices[d.receiver].ifaces[d.iface].ip, back: M.ping(net, d.receiver, me) }));
  const lines = replies.filter(r => r.back.ok).map(r => 'Reply to request 0 from ' + M.ipStr(r.ip) + ', 1 ms');
  const why = res.filter(d => !d.ok).map(d => '(' + d.receiver + ': ' + d.reason + ')');
  return { code: lines.length ? 0 : 1, out: 'Type escape sequence to abort.\nSending 1, 100-byte ICMP Echos to ' + M.ipStr(target) + ', timeout is 2 seconds:\n' + (lines.length ? '\n' + lines.join('\n') : '.') + (why.length ? '\n' + why.join('\n') : '') };
}
function showMcast(net, devId, dev, q) {
  if (dev.kind !== 'router') return null;
  const MC = M.MCAST;
  if (q === 'ip pim neighbor') {
    return ok('PIM Neighbor Table\nMode: DR - Designated Router\nNeighbor          Interface                Ver   DR\nAddress\n' +
      MC.neighbors(net, devId).map(n => M.ipStr(n.ip).padEnd(18) + n.iface.padEnd(25) + 'v2    ' + (n.dr ? 'DR' : '')).join('\n'));
  }
  if (q === 'ip pim interface') {
    return ok('Address          Interface                Ver/   Nbr    DR\n                                          Mode   Count  \n' + Object.entries(dev.ifaces).filter(([n]) => MC.pimOn(dev, n) || (dev.ifaces[n].pim && dev.ifaces[n].ip != null)).map(([n, p]) => {
      const nb = MC.neighbors(net, devId).filter(x => x.iface === n), drIp = MC.isDr(net, devId, n) ? p.ip : (nb.find(x => x.dr) || {}).ip;
      return M.ipStr(p.ip).padEnd(17) + n.padEnd(25) + ('v2/' + ({ sparse: 'S', dense: 'D', 'sparse-dense': 'SD' })[p.pim]).padEnd(7) + String(nb.length).padEnd(7) + (drIp != null ? M.ipStr(drIp) : '0.0.0.0'); }).join('\n'));
  }
  if (q === 'ip pim rp mapping' || q === 'ip pim rp') {
    const info = MC.rpInfo(net, devId), st = MC.rpStates(net), lines = ['PIM Group-to-RP Mappings'];
    if (dev.autoRpDiscovery && st.auto && st.auto.ma === devId) lines.push('This system is an RP-mapping agent');
    if (dev.pimCrp || dev.autoRpAnnounce) lines.push('This system is a candidate RP');
    if (st.auto && st.auto.reached.has(devId) && st.auto.rp) lines.push('', 'Group(s) 224.0.0.0/4', '  RP ' + M.ipStr(st.auto.rp.ip) + ' (?), v2v1', '    Info source: ' + M.ipStr(st.auto.maIp) + ' (?), elected via Auto-RP');
    if (st.bsr && st.bsr.reached.has(devId) && st.bsr.rp) lines.push('', 'Group(s) 224.0.0.0/4', '  RP ' + M.ipStr(st.bsr.rp.ip) + ' (?), v2', '    Info source: ' + M.ipStr(st.bsr.bsrIp) + ' (?), via bootstrap, priority ' + st.bsr.rp.priority);
    if (dev.pimRp != null) lines.push('', 'Group(s): 224.0.0.0/4, Static' + (dev.pimRpOverride ? '-Override' : ''), '    RP: ' + M.ipStr(dev.pimRp) + ' (?)');
    lines.push('', 'RP in use: ' + (info.rp != null ? M.ipStr(info.rp) + ' (' + info.source + ')' : info.reason || 'none'));
    if (dev.pimSsm) lines.push('(SSM range 232.0.0.0/8 uses no RP)');
    return ok(lines.join('\n'));
  }
  if (q === 'ip pim bsr-router' || q === 'ip pim bsr') {
    const st = MC.rpStates(net).bsr;
    if (!st || !st.reached.has(devId)) return ok('PIMv2 Bootstrap information\n  No BSR learned');
    return ok('PIMv2 Bootstrap information\n' + (st.bsr === devId ? 'This system is the Bootstrap Router (BSR)\n' : '') + '  BSR address: ' + M.ipStr(st.bsrIp) + ' (?)\n  BSR Priority: ' + (net.devices[st.bsr].pimBsr.priority || 0) +
      (dev.pimCrp ? '\n  Candidate RP: ' + M.ipStr(dev.ifaces[dev.pimCrp.iface].ip) + '(' + dev.pimCrp.iface + ')' + (st.crps.some(x => x.id === devId) ? '' : '  (not received by the BSR)') : '') + '\n(timers are not simulated)');
  }
  if (q === 'ip pim autorp') {
    const st = MC.rpStates(net).auto;
    return ok('AutoRP Information:\n  AutoRP is enabled.\n  RP Discovery packet MTU is 0.\n' + (st ? '  Mapping agent: ' + M.ipStr(st.maIp) + (st.reached.has(devId) ? ' (discovery received)' : ' (no discovery received: Auto-RP needs dense flooding; use sparse-dense-mode or ip pim autorp listener)') +
      '\n  Candidate RPs heard by the mapping agent: ' + (st.heard.map(x => M.ipStr(x.ip)).join(', ') || 'none') : '  No mapping agent configured'));
  }
  if (q === 'ip igmp groups') {
    const rows = Object.keys(dev.ifaces).flatMap(n => MC.members(net, devId, n).map(m => M.ipStr(m.group).padEnd(16) + n.padEnd(19) + (m.local ? 'self (join-group)' : m.who) + (m.source != null ? '  source ' + M.ipStr(m.source) + (m.v3ok ? '' : '  (ignored: IGMPv2)') : '')));
    return ok('IGMP Connected Group Membership\nGroup Address    Interface          Reporter\n' + rows.join('\n'));
  }
  if (q === 'ip igmp interface') return ok(Object.entries(dev.ifaces).filter(([n]) => MC.pimOn(dev, n)).map(([n, p]) => n + ' is up, line protocol is up\n  Internet address is ' + M.ipStr(p.ip) + '/' + p.mask + '\n  IGMP is enabled on interface\n  Current IGMP host version is ' + (p.igmpVersion || 2) + (() => { const ips = [p.ip].concat(MC.neighbors(net, devId).filter(x => x.iface === n).map(x => x.ip)), q = Math.min(...ips), dr = Math.max(...ips);
    return '\n  IGMP querying router is ' + M.ipStr(q) + (q === p.ip ? ' (this system)' : '') + '\n  Multicast designated router (DR) is ' + M.ipStr(dr) + (dr === p.ip ? ' (this system)' : ''); })()).join('\n'));
  const rpf = /^ip rpf (\S+)$/.exec(q);
  if (rpf) {
    const t = v4(rpf[1]); if (t == null) return err('% Use show ip rpf <address>');
    const s = MC.rpfStep(net, devId, t);
    if (s.fail) return ok('failed, ' + s.fail);
    if (s.self) return ok('RPF information for ' + rpf[1] + '\n  this router owns the address');
    return ok('RPF information for ? (' + rpf[1] + ')\n  RPF interface: ' + s.iface + '\n  RPF neighbor: ? (' + (s.nbr != null ? M.ipStr(s.nbr) : rpf[1]) + ')' + (s.nbr == null ? ' - directly connected' : '') + '\n  RPF route/mask: ' + M.ipStr(s.route.dest) + '/' + s.route.mask +
      '\n  RPF type: unicast (' + (s.route.proto || 'static') + ')\n  RPF neighbor is ' + (s.nbr == null || MC.neighbors(net, devId).some(n => n.iface === s.iface && n.ip === s.nbr) ? 'a PIM neighbor' : 'NOT a PIM neighbor'));
  }
  const mr = /^ip mroute(?: (\S+))?$/.exec(q);
  if (mr) {
    if (!dev.multicastRouting) return ok('% IP multicast routing is not enabled');
    const g = mr[1] ? v4(mr[1]) : null; if (mr[1] && g == null) return err('% Use show ip mroute [<group>]');
    const list = MC.mroutes(net, devId).filter(e => g == null || e.G === g);
    return ok('IP Multicast Routing Table\nFlags: D - Dense, S - Sparse, s - SSM Group, C - Connected, L - Local,\n       F - Register flag, T - SPT-bit set\nOutgoing interface flags: Forward/Sparse or Forward/Dense\n(uptime and expiry timers are not simulated)\n\n' +
      list.map(e => {
        const mode = [...e.oil].map(o => (dev.ifaces[o] || {}).pim === 'dense' ? 'Dense' : 'Sparse');
        const flags = [...e.flags].sort((x, y) => 'DSsCLFT'.indexOf(x) - 'DSsCLFT'.indexOf(y)).join('');
        return '(' + (e.S == null ? '*' : M.ipStr(e.S)) + ', ' + M.ipStr(e.G) + ')' + (e.S == null && e.rp != null ? ', RP ' + M.ipStr(e.rp) : '') + ', flags: ' + flags +
          '\n  Incoming interface: ' + (e.iif || 'Null') + ', RPF nbr ' + (e.nbr != null ? M.ipStr(e.nbr) : '0.0.0.0') + '\n  Outgoing interface list:' + (e.oil.size ? [...e.oil].map((o, i) => '\n    ' + o + ', Forward/' + mode[i]).join('') : ' Null');
      }).join('\n\n'));
  }
  return null;
}
/* ---------- QoS (MQC) and NetFlow ---------- */
const Q = require('./net-qos');
const QUEUING = ['priority', 'bandwidth', 'shape', 'fairQueue', 'child'];
const bpsArg = v => { const n = num(v, 8000, 10000000000); return n; };
function qosGlobal(c) {
  const { dev, cli, words: w } = c, raw = rawWords(c, w[0] === 'no'), neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (dev.kind !== 'router') return undefined;
  if (a[0] === 'class-map') {
    const type = ['match-any', 'match-all'].includes(a[1]) ? a[1] : null, name = raw[type ? 2 : 1];
    if (!name || a.length !== (type ? 3 : 2)) return err('% Use class-map [match-any | match-all] <name>');
    if (name.toLowerCase() === 'class-default') return err('% class-default is predefined');
    dev.classMaps = dev.classMaps || {};
    if (neg) { if (!dev.classMaps[name]) return err('% Class-map ' + name + ' not configured'); delete dev.classMaps[name]; return ok(''); }
    const cm = dev.classMaps[name] = dev.classMaps[name] || { matchAll: type !== 'match-any', matches: [] };   // IOS default is match-all
    if (type) cm.matchAll = type === 'match-all';
    cli.iosQos = { kind: 'cmap', name }; cli.iosMode = 'qos-cmap'; return ok('');
  }
  if (a[0] === 'policy-map') {
    const name = raw[1];
    if (!name || a.length !== 2) return err(a[1] === 'type' ? '% Only policy-map <name> (QoS) is simulated' : '% Use policy-map <name>');
    dev.policyMaps = dev.policyMaps || {};
    if (neg) {
      if (!dev.policyMaps[name]) return err('% Policy-map ' + name + ' not configured');
      if (Object.values(dev.ifaces).some(p => Object.values(p.servicePolicy || {}).includes(name))) return err('% Policy map ' + name + ' is in use; remove it from the interfaces first');
      delete dev.policyMaps[name]; return ok('');
    }
    dev.policyMaps[name] = dev.policyMaps[name] || { name, classes: [{ name: 'class-default', actions: {} }] };
    cli.iosQos = { kind: 'pmap', name }; cli.iosMode = 'qos-pmap'; return ok('');
  }
  if (a[0] === 'flow' && ['record', 'exporter', 'monitor'].includes(a[1])) {
    const name = raw[2], key = { record: 'flowRecords', exporter: 'flowExporters', monitor: 'flowMonitors' }[a[1]];
    if (!name || a.length !== 3) return err('% Use flow ' + a[1] + ' <name>');
    if (a[1] === 'record' && /^netflow/i.test(name)) return err('% netflow records are predefined; name your own record');
    dev[key] = dev[key] || {};
    if (neg) { delete dev[key][name]; return ok(''); }
    dev[key][name] = dev[key][name] || (a[1] === 'record' ? { match: [], collect: [] } : a[1] === 'exporter' ? { port: 9995, protocol: 'netflow-v9' } : { exporters: [] });
    cli.iosQos = { kind: a[1], name }; cli.iosMode = 'qos-' + a[1]; return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'flow-export') {
    dev.flowExport = dev.flowExport || { version: 5 };
    const t = dev.flowExport;
    if (a[2] === 'destination' && (neg ? true : a.length === 5)) {
      if (neg) { delete t.destination; delete t.port; return ok(''); }
      const d = v4(a[3]), port = num(a[4], 1, 65535); if (d == null || port == null) return err('% Use ip flow-export destination <ip> <udp-port>');
      t.destination = d; t.port = port; return ok('');
    }
    if (a[2] === 'version' && ['5', '9'].includes(a[3]) && a.length === 4) { t.version = neg ? 5 : Number(a[3]); return ok(''); }
    if (a[2] === 'source') { if (neg) { delete t.source; return ok(''); } const n = c.h.iface(dev, a.slice(3).join('')); if (!n) return err('% Invalid interface'); t.source = n; return ok(''); }
    return err('% Use ip flow-export destination <ip> <port> | version 5|9 | source <interface>');
  }
  return undefined;
}
const DIRS = { input: 'input', output: 'output' };
function qosInterface(c, p, neg, a) {
  const { dev } = c, raw = rawWords(c, neg);
  if (dev.kind !== 'router') return undefined;
  if (a[0] === 'service-policy') {
    const dir = DIRS[a[1]], name = raw[2];
    if (!dir || !name || a.length !== 3) return err('% Use service-policy input|output <policy-map>');
    p.servicePolicy = p.servicePolicy || {};
    if (neg) { if (p.servicePolicy[dir] !== name) return err('% Policy map ' + name + ' is not attached ' + dir); delete p.servicePolicy[dir]; return ok(''); }
    const pm = (dev.policyMaps || {})[name]; if (!pm) return err('% policy map ' + name + ' not configured');
    if (p.servicePolicy[dir]) return err('% A service-policy is already attached ' + dir + '; remove it first');
    const q = pm.classes.find(x => QUEUING.some(k => (x.actions || {})[k]));
    if (dir === 'input' && q) return err('% Class ' + q.name + ': queuing actions (priority, bandwidth, shape, fair-queue) are supported only in the output direction');
    const bad = checkReservations(dev, pm, M.QOS.ifBw(p), c.cli.iosIface);
    if (bad) return err(bad);
    p.servicePolicy[dir] = name; return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'flow' && a[2] === 'monitor') {
    const name = raw[3], dir = DIRS[a[4]];
    if (!name || !dir || a.length !== 5) return err('% Use ip flow monitor <name> input|output');
    p.flowMonitors = p.flowMonitors || {};
    if (neg) { delete p.flowMonitors[dir]; return ok(''); }
    const mon = (dev.flowMonitors || {})[name]; if (!mon) return err('% Flow Monitor: Flow Monitor \'' + name + '\' does not exist');
    if (!mon.record) return err('% Flow Monitor: Flow Monitor \'' + name + '\' has no record configured');
    p.flowMonitors[dir] = name; return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'flow' && ['ingress', 'egress'].includes(a[2]) && a.length === 3) {
    p.ipFlow = p.ipFlow || {}; if (neg) delete p.ipFlow[a[2]]; else p.ipFlow[a[2]] = true;
    if (!Object.keys(p.ipFlow).length) delete p.ipFlow;
    return ok('');
  }
  return undefined;
}
function checkReservations(dev, pm, base, ifname, depth = 0) {
  let total = 0;
  for (const x of pm.classes) {
    const ac = x.actions || {};
    for (const k of ['priority', 'bandwidth']) if (ac[k] && ac[k].remaining == null) {
      const v = ac[k].kbps != null ? ac[k].kbps : base * ac[k].percent / 100; total += v;
      if (total > base + 1e-9) return '% I/f ' + ifname + ' class ' + x.name + ' requested bandwidth ' + Math.round(v) + ' (kbps), available only ' + Math.max(0, Math.round(base - total + v)) + ' (kbps)';
    }
    if (ac.child && depth < 2) { const ch = (dev.policyMaps || {})[ac.child]; const r = ch && checkReservations(dev, ch, ac.shape ? ac.shape.bps / 1000 : base, ifname, depth + 1); if (r) return r; }
  }
  return null;
}
function qosMode(c) {
  const { dev, cli, words: w } = c, raw = rawWords(c, w[0] === 'no'), neg = w[0] === 'no', a = neg ? w.slice(1) : w, st = cli.iosQos || {};
  if (a[0] === 'exit' && !neg) {
    if (st.kind === 'pclass') { cli.iosQos = { kind: 'pmap', name: st.name }; cli.iosMode = 'qos-pmap'; return ok(''); }
    cli.iosMode = 'config'; cli.iosQos = null; return ok('');
  }
  if (st.kind === 'cmap') {
    const cm = (dev.classMaps || {})[st.name]; if (!cm) { cli.iosMode = 'config'; return err('% Class-map removed'); }
    if (a[0] !== 'match') return err('% Use match dscp <values> | match precedence <values> | match access-group name <acl> | match any');
    let m = null;
    const rest = a[1] === 'ip' && (a[2] === 'dscp' || a[2] === 'precedence') ? a.slice(2) : a.slice(1);
    if (rest[0] === 'dscp' && rest.length > 1) { const v = rest.slice(1).map(Q.dscpValue); if (v.some(x => x == null)) return err('% Invalid DSCP value; use 0-63 or ef, af11-af43, cs0-cs7, default'); m = { type: 'dscp', values: v }; }
    else if (rest[0] === 'precedence' && rest.length > 1) { const v = rest.slice(1).map(x => num(x, 0, 7)); if (v.some(x => x == null)) return err('% Precedence must be 0-7'); m = { type: 'precedence', values: v }; }
    else if (rest[0] === 'access-group') { const name = rest[1] === 'name' ? raw[raw.length - 1] : raw[raw.length - 1]; if (!name || rest.length !== (rest[1] === 'name' ? 3 : 2)) return err('% Use match access-group name <acl> | match access-group <number>'); m = { type: 'acl', name: /^\d+$/.test(name) ? name : name.toUpperCase() }; }
    else if (rest[0] === 'any' && rest.length === 1) m = { type: 'any' };
    else if (rest[0] === 'protocol') return err('% NBAR (match protocol) is not simulated; match an access-list or DSCP instead');
    else return err('% Use match dscp <values> | match precedence <values> | match access-group name <acl> | match any');
    const same = x => JSON.stringify(x) === JSON.stringify(m);
    cm.matches = cm.matches.filter(x => !same(x));
    if (!neg) cm.matches.push(m);
    return ok('');
  }
  if (st.kind === 'pmap' || st.kind === 'pclass') {
    const pm = (dev.policyMaps || {})[st.name]; if (!pm) { cli.iosMode = 'config'; return err('% Policy-map removed'); }
    if (a[0] === 'class') {
      const name = raw[1]; if (!name || a.length !== 2) return err('% Use class <class-map name> | class class-default');
      if (neg) { if (name === 'class-default') { pm.classes.find(x => x.name === name).actions = {}; } else pm.classes = pm.classes.filter(x => x.name !== name); cli.iosQos = { kind: 'pmap', name: st.name }; cli.iosMode = 'qos-pmap'; return ok(''); }
      if (name !== 'class-default' && !(dev.classMaps || {})[name]) return err('% class-map ' + name + ' not configured');
      if (!pm.classes.some(x => x.name === name)) pm.classes.splice(pm.classes.length - 1, 0, { name, actions: {} });
      cli.iosQos = { kind: 'pclass', name: st.name, cls: name }; cli.iosMode = 'qos-pclass'; return ok('');
    }
    if (st.kind === 'pmap') return err('% Use class <name> | class class-default');
    const cls = pm.classes.find(x => x.name === st.cls), A = cls.actions;
    const units = k => { const o = pm.classes.map(x => x.actions[k]).filter(Boolean).find(x => x !== A[k] && x.remaining == null); return o ? (o.kbps != null ? 'kbps' : 'percent') : null; };
    switch (a[0]) {
      case 'set': {
        const v = a[1] === 'ip' ? a.slice(2) : a.slice(1);
        if (neg) { delete A.set; return ok(''); }
        if (v[0] !== 'dscp' || v.length !== 2) return err(v[0] === 'precedence' || v[0] === 'cos' ? '% Only set dscp is simulated' : '% Use set dscp <value>');
        const d = Q.dscpValue(v[1]); if (d == null) return err('% Invalid DSCP value');
        A.set = { dscp: d }; return ok('');
      }
      case 'police': {
        if (neg) { delete A.police; return ok(''); }
        let i = a[1] === 'cir' ? 2 : 1; const bps = bpsArg(a[i]); if (bps == null) return err('% Use police [cir] <8000-10000000000 bps> [conform-action transmit] [exceed-action drop]');
        i++; if (a[i] && /^\d+$/.test(a[i])) i++;                       // burst (accepted, not modelled)
        const pol = { bps, exceed: 'drop' };
        for (; i < a.length; i++) {
          if (a[i] === 'conform-action' && a[i + 1] === 'transmit') i++;
          else if (a[i] === 'exceed-action' && ['drop', 'transmit'].includes(a[i + 1])) pol.exceed = a[++i];
          else if (a[i] === 'exceed-action' || a[i] === 'violate-action') return err('% Remarking exceeding traffic is not simulated; use exceed-action drop or transmit');
          else return err('% Use police [cir] <bps> [conform-action transmit] [exceed-action drop | transmit]');
        }
        if (pol.exceed === 'transmit') pol.exceed = null;
        A.police = pol; return ok('');
      }
      case 'priority': {
        if (neg) { delete A.priority; return ok(''); }
        if (A.bandwidth) return err('% Cannot configure priority in a class with bandwidth');
        if (a[1] === 'percent') { const n = num(a[2], 1, 100); if (n == null || a.length !== 3) return err('% Use priority percent <1-100>'); A.priority = { percent: n }; return ok(''); }
        const k = num(a[1], 8, 10000000); if (k == null || a.length > 3) return err(a.length === 1 ? '% Use priority <kbps> | priority percent <n> (strict priority without a rate is not simulated)' : '% Use priority <8-10000000 kbps> | priority percent <1-100>');
        A.priority = { kbps: k }; return ok('');
      }
      case 'bandwidth': {
        if (neg) { delete A.bandwidth; return ok(''); }
        if (A.priority) return err('% Cannot configure bandwidth in a class with priority');
        let b;
        if (a[1] === 'percent') { const n = num(a[2], 1, 100); if (n == null || a.length !== 3) return err('% Use bandwidth percent <1-100>'); b = { percent: n }; }
        else if (a[1] === 'remaining' && a[2] === 'percent') { const n = num(a[3], 1, 100); if (n == null || a.length !== 4) return err('% Use bandwidth remaining percent <1-100>'); b = { remaining: n }; }
        else { const k = num(a[1], 8, 10000000); if (k == null || a.length !== 2) return err('% Use bandwidth <kbps> | bandwidth percent <n> | bandwidth remaining percent <n>'); b = { kbps: k }; }
        const u = units('bandwidth');
        if (b.remaining == null && u && u !== (b.kbps != null ? 'kbps' : 'percent')) return err('% All classes with bandwidth should have consistent units');
        A.bandwidth = b; return ok('');
      }
      case 'shape': {
        if (neg) { delete A.shape; return ok(''); }
        if (a[1] !== 'average') return err('% Only shape average is simulated');
        const bps = bpsArg(a[2]); if (bps == null || a.length > 4) return err('% Use shape average <8000-10000000000 bps>');
        A.shape = { bps }; return ok('');
      }
      case 'fair-queue': if (neg) delete A.fairQueue; else A.fairQueue = true; return ok('');
      case 'service-policy': {
        if (neg) { delete A.child; return ok(''); }
        const name = raw[1]; if (!name || a.length !== 2) return err('% Use service-policy <child policy-map>');
        if (name === st.name) return err('% A policy-map cannot contain itself');
        const ch = (dev.policyMaps || {})[name]; if (!ch) return err('% policy map ' + name + ' not configured');
        if (ch.classes.some(x => (x.actions || {}).child)) return err('% Only two levels of policy-map are simulated');
        A.child = name; return ok('');
      }
      case 'random-detect': {
        if (neg && a.length === 1) { delete A.wred; return ok(''); }
        if (a.length === 1) { A.wred = { mode: 'precedence' }; return ok(''); }
        if ((a[1] === 'dscp-based' || a[1] === 'precedence-based') && a.length === 2) { A.wred = Object.assign(A.wred || {}, { mode: a[1] === 'dscp-based' ? 'dscp' : 'precedence' }); return ok(''); }
        if (a[1] === 'dscp' || a[1] === 'precedence') {
          const key = a[1], v = key === 'dscp' ? Q.dscpValue(a[2]) : num(a[2], 0, 7);
          if (!A.wred || A.wred.mode !== key) return err('% Configure random-detect ' + key + '-based first');
          if (v == null) return err('% Invalid ' + key + ' value');
          A.wred[key] = A.wred[key] || {};
          if (neg) { delete A.wred[key][v]; return ok(''); }
          const mn = num(a[3], 1, 4096), mx = num(a[4], 1, 4096), den = a[5] != null ? num(a[5], 1, 65535) : 10;
          if (mn == null || mx == null || den == null || mn > mx || a.length > 6) return err('% Use random-detect ' + key + ' <value> <min-threshold> <max-threshold> [<mark-prob-denominator>]');
          A.wred[key][v] = { min: mn, max: mx, den }; return ok('');
        }
        if (['ecn', 'exponential-weighting-constant'].includes(a[1])) return err('% random-detect ' + a[1] + ' is not simulated');
        return err('% Use random-detect [dscp-based | precedence-based], or random-detect dscp|precedence <value> <min> <max> [<denominator>]');
      }
      case 'queue-limit': return err('% Queue limits are not simulated');
    }
    return err('% Use set dscp, police, priority, bandwidth, shape average, fair-queue, service-policy, or exit');
  }
  if (st.kind === 'record') {
    const r = (dev.flowRecords || {})[st.name]; if (!r) { cli.iosMode = 'config'; return err('% Flow record removed'); }
    const FIELDS = { match: ['ipv4 source address', 'ipv4 destination address', 'ipv4 protocol', 'ipv4 tos', 'ipv4 dscp', 'transport source-port', 'transport destination-port', 'interface input', 'interface output'],
      collect: ['counter bytes', 'counter bytes long', 'counter packets', 'counter packets long', 'interface output', 'interface input', 'timestamp sys-uptime first', 'timestamp sys-uptime last'] };
    if (!FIELDS[a[0]]) return err('% Use match <field> | collect <field>');
    const f = a.slice(1).join(' ');
    if (!FIELDS[a[0]].includes(f)) return err('% Simulated ' + a[0] + ' fields: ' + FIELDS[a[0]].join(', '));
    r[a[0]] = r[a[0]].filter(x => x !== f); if (!neg) r[a[0]].push(f);
    return ok('');
  }
  if (st.kind === 'exporter') {
    const x = (dev.flowExporters || {})[st.name]; if (!x) { cli.iosMode = 'config'; return err('% Flow exporter removed'); }
    if (a[0] === 'destination') { if (neg) { delete x.destination; return ok(''); } const d = v4(a[1]); if (d == null || a.length !== 2) return err('% Use destination <ipv4 address>'); x.destination = d; return ok(''); }
    if (a[0] === 'transport' && a[1] === 'udp') { const n = num(a[2], 1, 65535); if (n == null) return err('% Use transport udp <port>'); x.port = neg ? 9995 : n; return ok(''); }
    if (a[0] === 'source') { if (neg) { delete x.source; return ok(''); } const n = c.h.iface(dev, a.slice(1).join('')); if (!n) return err('% Invalid interface'); x.source = n; return ok(''); }
    if (a[0] === 'export-protocol' && ['netflow-v9', 'ipfix', 'netflow-v5'].includes(a[1])) { x.protocol = neg ? 'netflow-v9' : a[1]; return ok(''); }
    return err('% Use destination <ip>, transport udp <port>, source <interface>, export-protocol netflow-v9 | ipfix');
  }
  if (st.kind === 'monitor') {
    const m = (dev.flowMonitors || {})[st.name]; if (!m) { cli.iosMode = 'config'; return err('% Flow monitor removed'); }
    if (a[0] === 'record') {
      const name = raw.slice(1).join(' ');
      if (neg) { delete m.record; return ok(''); }
      if (!M.QOS.PREDEF[name.toLowerCase()] && !(dev.flowRecords || {})[name]) return err('% Flow Record \'' + name + '\' does not exist');
      m.record = M.QOS.PREDEF[name.toLowerCase()] ? name.toLowerCase() : name; return ok('');
    }
    if (a[0] === 'exporter') {
      const name = raw[1]; if (!name || a.length !== 2) return err('% Use exporter <name>');
      if (!neg && !(dev.flowExporters || {})[name]) return err('% Flow Exporter \'' + name + '\' does not exist');
      m.exporters = m.exporters.filter(x => x !== name); if (!neg) m.exporters.push(name); return ok('');
    }
    if (a[0] === 'cache' && a[1] === 'timeout' && ['active', 'inactive'].includes(a[2])) { const n = num(a[3], 1, 604800); if (n == null) return err('% Use cache timeout active|inactive <seconds>'); m[a[2] + 'Timeout'] = neg ? undefined : n; return ok(''); }
    return err('% Use record <name>, exporter <name>, cache timeout active|inactive <s>');
  }
  cli.iosMode = 'config'; return err('% Unknown mode');
}
const kbpsText = k => String(Math.round(k * 1000));
function matchText(m) {
  return m.type === 'dscp' ? 'dscp ' + m.values.map(v => Q.dscpName(v) + ' (' + v + ')').join(' ') : m.type === 'precedence' ? 'precedence ' + m.values.join(' ') : m.type === 'acl' ? 'access-group name ' + m.name : 'any';
}
function actionLines(A, ind) {
  const out = [];
  if (A.set) out.push(ind + 'set dscp ' + Q.dscpName(A.set.dscp));
  if (A.police) out.push(ind + 'police ' + A.police.bps + ' conform-action transmit exceed-action ' + (A.police.exceed || 'transmit'));
  if (A.priority) out.push(ind + 'priority ' + (A.priority.kbps != null ? A.priority.kbps : 'percent ' + A.priority.percent));
  if (A.bandwidth) out.push(ind + 'bandwidth ' + (A.bandwidth.kbps != null ? A.bandwidth.kbps : A.bandwidth.remaining != null ? 'remaining percent ' + A.bandwidth.remaining : 'percent ' + A.bandwidth.percent));
  if (A.shape) out.push(ind + 'shape average ' + A.shape.bps);
  if (A.fairQueue) out.push(ind + 'fair-queue');
  if (A.wred) {
    out.push(ind + 'random-detect' + (A.wred.mode === 'dscp' ? ' dscp-based' : ''));
    for (const [k, t] of Object.entries(A.wred[A.wred.mode] || {})) out.push(ind + 'random-detect ' + A.wred.mode + ' ' + (A.wred.mode === 'dscp' ? Q.dscpName(Number(k)) : k) + ' ' + t.min + ' ' + t.max + ' ' + t.den);
  }
  if (A.child) out.push(ind + 'service-policy ' + A.child);
  return out;
}
function runConfigQos(dev) {
  const out = [];
  for (const [n, r] of Object.entries(dev.flowRecords || {})) out.push('flow record ' + n, ...r.match.map(f => ' match ' + f), ...r.collect.map(f => ' collect ' + f), '!');
  for (const [n, x] of Object.entries(dev.flowExporters || {})) {
    out.push('flow exporter ' + n);
    if (x.destination != null) out.push(' destination ' + M.ipStr(x.destination));
    if (x.source) out.push(' source ' + x.source);
    if (x.port !== 9995) out.push(' transport udp ' + x.port);
    if (x.protocol !== 'netflow-v9') out.push(' export-protocol ' + x.protocol);
    out.push('!');
  }
  for (const [n, m] of Object.entries(dev.flowMonitors || {})) {
    out.push('flow monitor ' + n, ...m.exporters.map(e => ' exporter ' + e));
    if (m.activeTimeout) out.push(' cache timeout active ' + m.activeTimeout);
    if (m.inactiveTimeout) out.push(' cache timeout inactive ' + m.inactiveTimeout);
    if (m.record) out.push(' record ' + m.record);
    out.push('!');
  }
  for (const [n, cm] of Object.entries(dev.classMaps || {})) out.push('class-map ' + (cm.matchAll ? 'match-all ' : 'match-any ') + n, ...cm.matches.map(m => ' match ' + matchText(m).replace(/ \(\d+\)/g, '')), '!');
  for (const [n, pm] of Object.entries(dev.policyMaps || {})) {
    out.push('policy-map ' + n);
    for (const x of pm.classes) { const l = actionLines(x.actions || {}, '  '); if (x.name !== 'class-default' || l.length) out.push(' class ' + x.name, ...l); }
    out.push('!');
  }
  const t = dev.flowExport;
  if (t && t.destination != null) { if (t.source) out.push('ip flow-export source ' + t.source); if (t.version !== 5) out.push('ip flow-export version ' + t.version); out.push('ip flow-export destination ' + M.ipStr(t.destination) + ' ' + t.port, '!'); }
  return out;
}
function runConfigQosIface(p) {
  const out = [];
  for (const d of ['ingress', 'egress']) if (p.ipFlow && p.ipFlow[d]) out.push(' ip flow ' + d);
  for (const d of ['input', 'output']) if (p.flowMonitors && p.flowMonitors[d]) out.push(' ip flow monitor ' + p.flowMonitors[d] + ' ' + d);
  for (const d of ['input', 'output']) if (p.servicePolicy && p.servicePolicy[d]) out.push(' service-policy ' + d + ' ' + p.servicePolicy[d]);
  return out;
}
const HDR = { 'ipv4 source address': 'IPV4 SRC ADDR', 'ipv4 destination address': 'IPV4 DST ADDR', 'ipv4 protocol': 'IP PROT', 'ipv4 tos': 'IP TOS', 'ipv4 dscp': 'IP DSCP',
  'transport source-port': 'TRNS SRC PORT', 'transport destination-port': 'TRNS DST PORT', 'interface input': 'INTF INPUT', 'interface output': 'INTF OUTPUT',
  'counter bytes': 'bytes', 'counter bytes long': 'bytes long', 'counter packets': 'pkts', 'counter packets long': 'pkts long', 'timestamp sys-uptime first': 'time first', 'timestamp sys-uptime last': 'time last' };
function showQos(net, devId, dev, q, ifn) {
  if (dev.kind !== 'router') return null;
  if (q === 'class-map' || q.startsWith('class-map ')) {
    const want = q.split(' ')[1];
    const list = Object.entries(dev.classMaps || {}).filter(([n]) => !want || n.toLowerCase() === want);
    if (want && !list.length) return err('% Class Map ' + want + ' not found');
    return ok(list.map(([n, cm], i) => ' Class Map ' + (cm.matchAll ? 'match-all ' : 'match-any ') + n + ' (id ' + (i + 1) + ')\n' + cm.matches.map(m => '   Match ' + matchText(m)).join('\n')).concat(want ? [] : [' Class Map match-any class-default (id 0)\n   Match any']).join('\n\n'));
  }
  const pi = /^policy-map interface(?: (\S+?))?(?: (input|output))?$/.exec(q);
  if (pi) {
    const only = pi[1] ? ifn(dev, pi[1]) : null;
    if (pi[1] && !only) return err('% Invalid interface');
    const stats = M.QOS.policyStats(net, devId), blocks = [];
    for (const [n, p] of Object.entries(dev.ifaces)) {
      if (only && n !== only) continue;
      const sp = p.servicePolicy || {}, parts = [];
      for (const dir of ['input', 'output']) {
        if (!sp[dir] || (pi[2] && pi[2] !== dir)) continue;
        const pm = dev.policyMaps[sp[dir]];
        const render = (pmx, level, path) => pmx.classes.flatMap(x => {
          const cm = (dev.classMaps || {})[x.name], ind = '    ' + '  '.repeat(level * 2);
          const st = stats.filter(s => s.iface === n && s.dir === dir && s.cls === x.name && s.policy === pmx.name).reduce((acc, s) => ({ offered: acc.offered + s.offered, drop: acc.drop + s.policed + s.dropped }), { offered: 0, drop: 0 });
          const A = x.actions || {}, lines = [ind + 'Class-map: ' + x.name + ' (' + (x.name === 'class-default' || !cm || !cm.matchAll ? 'match-any' : 'match-all') + ')',
            ind + '  30 second offered rate ' + kbpsText(st.offered) + ' bps, drop rate ' + kbpsText(st.drop) + ' bps',
            ...(x.name === 'class-default' ? [ind + '  Match: any'] : (cm ? cm.matches : []).map(m => ind + '  Match: ' + matchText(m)))];
          if (A.set) lines.push(ind + '  QoS Set', ind + '    dscp ' + Q.dscpName(A.set.dscp));
          if (A.police) lines.push(ind + '  police:', ind + '      cir ' + A.police.bps + ' bps', ind + '    conform actions:', ind + '      transmit', ind + '    exceed actions:', ind + '      ' + (A.police.exceed || 'transmit'));
          if (A.priority) lines.push(ind + '  Priority: ' + (A.priority.kbps != null ? A.priority.kbps + ' kbps' : A.priority.percent + '% (' + Math.round(M.QOS.ifBw(p) * A.priority.percent / 100) + ' kbps)'));
          if (A.bandwidth) lines.push(ind + '  Queueing', ind + '  bandwidth ' + (A.bandwidth.kbps != null ? A.bandwidth.kbps + ' (kbps)' : A.bandwidth.remaining != null ? 'remaining ' + A.bandwidth.remaining + '%' : A.bandwidth.percent + '%'));
          if (A.fairQueue) lines.push(ind + '  Queueing', ind + '  Flow Based Fair Queueing');
          if (A.shape) lines.push(ind + '  Queueing', ind + '  shape (average) cir ' + A.shape.bps);
          if (A.wred) {
            const w = stats.filter(s => s.iface === n && s.dir === dir && s.cls === x.name && s.policy === pmx.name && s.wred).reduce((acc, s) => { for (const [k, v] of Object.entries(s.wred)) { acc[k] = acc[k] || { tx: 0, drop: 0 }; acc[k].tx += v.tx; acc[k].drop += v.drop; } return acc; }, {});
            lines.push(ind + '  Exp-weight-constant: 4 (1/16)', ind + '  ' + (A.wred.mode === 'dscp' ? 'dscp' : 'class') + '       Transmitted      Random drop      Minimum thresh');
            for (const k of Object.keys(w).map(Number).sort((p2, q2) => p2 - q2)) lines.push(ind + '  ' + String(A.wred.mode === 'dscp' ? Q.dscpName(k) : k >> 3).padEnd(10) + (kbpsText(w[k].tx) + ' bps').padEnd(17) + (kbpsText(w[k].drop) + ' bps').padEnd(17) + Q.wredMin(A.wred, k));
          }
          if (A.child && dev.policyMaps[A.child]) lines.push('', ind + '  Service-policy : ' + A.child, '', ...render(dev.policyMaps[A.child], level + 1));
          return lines.concat('');
        });
        parts.push('  Service-policy ' + dir + ': ' + sp[dir], '', ...render(pm, 0));
      }
      if (parts.length) blocks.push(' ' + n, '', ...parts);
    }
    return ok(blocks.join('\n').replace(/\n+$/, ''));
  }
  if (q === 'policy-map' || q.startsWith('policy-map ')) {
    const want = q.split(' ')[1];
    const list = Object.entries(dev.policyMaps || {}).filter(([n]) => !want || n.toLowerCase() === want);
    if (want && !list.length) return err('% Policy Map ' + want + ' not found');
    return ok(list.map(([n, pm]) => '  Policy Map ' + n + '\n' + pm.classes.map(x => '    Class ' + x.name + actionLines(x.actions || {}, '\n      ').join('')).join('\n')).join('\n\n'));
  }
  // NetFlow
  const fm = /^flow monitor(?: (\S+))?( cache(?: format table)?)?$/.exec(q);
  if (fm) {
    const names = Object.keys(dev.flowMonitors || {}).filter(n => !fm[1] || n.toLowerCase() === fm[1]);
    if (fm[1] && !names.length) return err('% Flow Monitor: Flow Monitor \'' + fm[1] + '\' does not exist');
    if (fm[2]) {
      if (!fm[1]) return err('% Use show flow monitor <name> cache');
      const r = M.QOS.monitorCache(net, devId, names[0]);
      if (!r.rec.match.length) return ok('  Cache type:                               Normal\n  Current entries:                             0');
      const cols = r.rec.match.concat(r.rec.collect.filter(f => /^counter|^interface/.test(f)));
      const w = cols.map(f => Math.max((HDR[f] || f).length, 15));
      const rows = r.rows.map(x => cols.map((f, i) => String(/^counter bytes/.test(f) ? x.bytes : /^counter packets/.test(f) ? x.pkts : M.QOS.fieldOf(x.s, f)).padEnd(w[i])).join('  '));
      return ok('  Cache type:                               Normal (Platform cache)\n  Cache size:                              10000\n  Current entries:                     ' + String(rows.length).padStart(8) +
        '\n  (counters show the modelled traffic over 60 seconds)\n\n' + cols.map((f, i) => (HDR[f] || f).toUpperCase().padEnd(w[i])).join('  ') + '\n' + w.map(n => '='.repeat(n)).join('  ') + '\n' + rows.join('\n'));
    }
    return ok(names.map(n => { const m = dev.flowMonitors[n]; return 'Flow Monitor ' + n + ':\n  Description:       User defined\n  Flow Record:       ' + (m.record || 'not configured') + '\n  Flow Exporter:     ' + (m.exporters.join(', ') || 'not configured') +
      '\n  Cache:\n    Type:                 normal (Platform cache)\n    Status:               ' + (Object.values(dev.ifaces).some(p => Object.values(p.flowMonitors || {}).includes(n)) ? 'allocated' : 'not allocated') +
      '\n    Active timeout:       ' + (m.activeTimeout || 1800) + ' secs\n    Inactive timeout:     ' + (m.inactiveTimeout || 15) + ' secs'; }).join('\n\n'));
  }
  const fe = /^flow exporter(?: (\S+))?( statistics)?$/.exec(q);
  if (fe) {
    const names = Object.keys(dev.flowExporters || {}).filter(n => !fe[1] || n.toLowerCase() === fe[1]);
    if (fe[1] && !names.length) return err('% Flow Exporter: Flow Exporter \'' + fe[1] + '\' does not exist');
    return ok(names.map(n => { const x = dev.flowExporters[n], src = x.source && dev.ifaces[x.source], stt = M.QOS.exporterState(net, devId, n);
      return 'Flow Exporter ' + n + ':\n  Description:              User defined\n  Export protocol:          ' + ({ 'netflow-v9': 'NetFlow Version 9', ipfix: 'IPFIX (Version 10)', 'netflow-v5': 'NetFlow Version 5' })[x.protocol] +
        '\n  Transport Configuration:\n    Destination IP address: ' + (x.destination != null ? M.ipStr(x.destination) : 'not configured') + (src && src.ip != null ? '\n    Source IP address:      ' + M.ipStr(src.ip) + '\n    Source Interface:       ' + x.source : '') +
        '\n    Transport Protocol:     UDP\n    Destination Port:       ' + x.port + '\n  Collector:                ' + (stt.ok ? 'reachable' : 'unreachable (' + stt.reason + ')'); }).join('\n\n'));
  }
  const fr = /^flow record(?: (\S+))?$/.exec(q);
  if (fr) {
    const list = Object.entries(dev.flowRecords || {}).filter(([n]) => !fr[1] || n.toLowerCase() === fr[1]);
    return ok(list.map(([n, r]) => 'flow record ' + n + ':\n  Description:        User defined\n  No. of users:       ' + Object.values(dev.flowMonitors || {}).filter(m => m.record === n).length + '\n  Fields:\n' + r.match.map(f => '    match ' + f).concat(r.collect.map(f => '    collect ' + f)).join('\n')).join('\n\n'));
  }
  if (q === 'flow interface' || q.startsWith('flow interface ')) {
    const only = q.split(' ')[2] ? ifn(dev, q.split(' ')[2]) : null;
    return ok(Object.entries(dev.ifaces).filter(([n, p]) => (!only || n === only) && p.flowMonitors && Object.keys(p.flowMonitors).length).map(([n, p]) => 'Interface ' + n + Object.entries(p.flowMonitors).map(([d, m]) => '\n  FNF:  monitor:         ' + m + '\n        direction:       ' + d[0].toUpperCase() + d.slice(1) + '\n        traffic(ip):     on').join('')).join('\n'));
  }
  if (q === 'ip cache flow') {
    const rows = [];
    for (const [n, p] of Object.entries(dev.ifaces)) for (const [d, dir] of [['ingress', 'input'], ['egress', 'output']]) if (p.ipFlow && p.ipFlow[d])
      for (const s of M.QOS.seenOn(net, devId, n, dir)) rows.push((s.inIf || 'Local').padEnd(14) + M.ipStr(s.src).padEnd(16) + (s.outIf || 'Local').padEnd(14) + M.ipStr(s.dst).padEnd(16) + (s.proto === 'tcp' ? '06' : '11') + ' ' + s.sport.toString(16).toUpperCase().padStart(4, '0') + ' ' + s.dport.toString(16).toUpperCase().padStart(4, '0') + String(s.pkts).padStart(7));
    return ok('IP packet size distribution and protocol statistics are not simulated.\n(counters show the modelled traffic over 60 seconds)\n\nSrcIf         SrcIPaddress    DstIf         DstIPaddress    Pr SrcP DstP   Pkts\n' + rows.join('\n'));
  }
  if (q === 'ip flow export') {
    const t = dev.flowExport;
    if (!t || t.destination == null) return ok('Flow export v5 is disabled for main cache');
    const src = t.source && dev.ifaces[t.source] ? dev.ifaces[t.source].ip : undefined, r = M.ping(net, devId, t.destination, { src, proto: 'udp', dport: t.port });
    return ok('Flow export v' + t.version + ' is enabled for main cache\n  Export source and destination details :\n  VRF ID : Default\n    Destination(1)  ' + M.ipStr(t.destination) + ' (' + t.port + ')' + (t.source ? '\n    Source(1)       ' + t.source : '') + '\n  Collector ' + (r.ok ? 'reachable' : 'unreachable (' + r.reason + ')'));
  }
  if (q === 'ip flow interface') return ok(Object.entries(dev.ifaces).filter(([, p]) => p.ipFlow).map(([n, p]) => n + '\n' + Object.keys(p.ipFlow).map(d => '  ip flow ' + d).join('\n')).join('\n'));
  return null;
}
/* ---------- MPLS: LDP, labels and L3VPN ---------- */
const isPeRouter = dev => dev.kind === 'router';
const RT_RE = /^(\d+:\d+|\d+\.\d+\.\d+\.\d+:\d+)$/;
function mplsGlobal(c) {
  const { dev, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (a[0] !== 'mpls' || !isPeRouter(dev)) return undefined;
  if (a[1] === 'label' && a[2] === 'protocol') return a[3] === 'ldp' && a.length === 4 ? ok('') : err('% Only LDP is simulated: mpls label protocol ldp');
  if (a[1] === 'ip' && a.length === 2) return neg ? err('% Disabling MPLS globally is not simulated; use no mpls ip on interfaces') : ok('');
  if (a[1] === 'ldp' && a[2] === 'router-id') {
    dev.mplsLdp = dev.mplsLdp || {};
    if (neg) { delete dev.mplsLdp.routerId; return ok(''); }
    const name = c.h.iface(dev, a[3] || ''), rest = a.slice(4);
    if (!name || rest.some(x => x !== 'force')) return err('% Use mpls ldp router-id <interface> [force]');
    dev.mplsLdp.routerId = { iface: name, force: rest.includes('force') }; return ok('');
  }
  if (a[1] === 'ldp') return err('% Simulated: mpls ldp router-id <interface> [force]; LDP timers, authentication and label filters are not simulated');
  if (a[1] === 'traffic-eng') return err('% MPLS traffic engineering (RSVP-TE) is not simulated');
  return err('% Use mpls label protocol ldp | mpls ldp router-id <interface> [force]');
}
function mplsInterface(c, p, neg, a) {
  if (a[0] !== 'mpls' || !isPeRouter(c.dev)) return undefined;
  if (a[1] === 'ip' && a.length === 2) { if (neg) delete p.mpls; else p.mpls = true; return ok(''); }
  if (a[1] === 'label' && a[2] === 'protocol') return a[3] === 'ldp' && a.length === 4 ? ok('') : err('% Only LDP is simulated: mpls label protocol ldp');
  if (a[1] === 'ldp' && a[2] === 'igp' && a[3] === 'autoconfig' && a.length === 4) { if (neg) p.noLdpAutoconfig = true; else delete p.noLdpAutoconfig; return ok(''); }
  if (a[1] === 'mtu') return err('% MPLS MTU is not simulated');
  return err('% Use mpls ip, mpls label protocol ldp, or no mpls ldp igp autoconfig');
}
function ospfLdpAutoconfig(c, o, neg, a) {
  if (!(a[0] === 'mpls' && a[1] === 'ldp' && a[2] === 'autoconfig')) return undefined;
  if (neg) { delete o.ldpAutoconfig; return ok(''); }
  if (a.length === 3) { o.ldpAutoconfig = {}; return ok(''); }
  const area = a[3] === 'area' && a.length === 5 ? c.h.ospfAreaId(a[4]) : null;
  if (area == null) return err('% Use mpls ldp autoconfig [area <area-id>]');
  o.ldpAutoconfig = { area }; return ok('');
}
function vrfRouteTarget(v, neg, a) {
  if (a[0] !== 'route-target') return undefined;
  const dir = a.length === 3 ? a[1] : 'both', val = a.length === 3 ? a[2] : a[1];
  if (!['import', 'export', 'both'].includes(dir) || !RT_RE.test(val || '') || a.length > 3) return err('% Use route-target {import | export | both} <ASN:nn>');
  v.rt = v.rt || { import: [], export: [] };
  for (const d of dir === 'both' ? ['import', 'export'] : [dir]) {
    v.rt[d] = v.rt[d].filter(x => x !== val);
    if (!neg) v.rt[d].push(val);
  }
  return ok('');
}
// address-family modes under router bgp: ipv4 [unicast], vpnv4 [unicast], ipv4 vrf <name>
function bgpAddressFamily(c) {
  const { dev, cli, words: w } = c, raw = rawWords(c, false), cfg = ensureBgp(dev);
  if (w[0] !== 'address-family') return undefined;
  if (w[1] === 'vpnv4' && (w.length === 2 || (w[2] === 'unicast' && w.length === 3))) {
    if (!isPeRouter(dev)) return undefined;
    cli.iosBgpAf = 'vpnv4'; cli.iosMode = 'router-bgp-af'; return ok('');
  }
  if (w[1] === 'ipv4' && w[2] === 'vrf' && w.length === 4) {
    if (!isPeRouter(dev)) return undefined;
    const name = raw[3];
    if (!(dev.vrfs || {})[name]) return err('% VRF ' + name + ' not configured');
    if (!dev.vrfs[name].rd) return err('% VRF ' + name + ' does not have an RD configured.');
    cfg.vrfAf = cfg.vrfAf || {}; cfg.vrfAf[name] = cfg.vrfAf[name] || {};
    cli.iosBgpAf = 'vrf:' + name; cli.iosMode = 'router-bgp-af'; return ok('');
  }
  if (w[1] === 'ipv4' && (w.length === 2 || (w[2] === 'unicast' && w.length === 3))) { cli.iosBgpAf = 'ipv4'; cli.iosMode = 'router-bgp-af'; return ok(''); }
  if (w[1] === 'ipv6' || w[1] === 'l2vpn' || w[1] === 'vpnv6') return err('% address-family ' + w[1] + ' is not simulated');
  return err('% Use address-family ipv4 [unicast] | vpnv4 [unicast] | ipv4 vrf <name>');
}
function bgpAfMode(c) {
  const { dev, cli, words: w } = c, cfg = ensureBgp(dev), neg = w[0] === 'no', a = neg ? w.slice(1) : w, af = cli.iosBgpAf || 'ipv4';
  if (a[0] === 'exit-address-family' && !neg) { cli.iosMode = 'router-bgp'; cli.iosBgpAf = null; return ok(''); }
  if (a[0] === 'address-family') return bgpAddressFamily(c);
  const nb = () => { const ip = v4(a[1]); return ip == null ? null : (cfg.neighbors || []).find(x => x.ip === ip); };
  if (af === 'ipv4') {
    if (a[0] === 'neighbor' && a[2] === 'activate' && a.length === 3) { const n = nb(); if (!n) return err('% Specify remote-as or peer-group commands first'); n.ipv4Activate = !neg; return ok(''); }
    return routerBgp(c);
  }
  if (af === 'vpnv4') {
    if (a[0] !== 'neighbor' || !a[1]) return err('% Use neighbor <ip> activate | send-community [extended | both] | route-reflector-client, or exit-address-family');
    const n = nb(); if (!n) return err('% Specify remote-as or peer-group commands first');
    if (a[2] === 'activate' && a.length === 3) {
      if (neg) { delete n.vpnv4; return ok(''); }
      n.vpnv4 = Object.assign({ sendCommunity: 'extended' }, n.vpnv4, { activate: true }); return ok('');   // IOS adds send-community extended
    }
    if (!n.vpnv4) return err('% Activate the neighbor for vpnv4 first: neighbor ' + a[1] + ' activate');
    if (a[2] === 'send-community') {
      if (a.length > 4 || (a[3] && !['standard', 'extended', 'both'].includes(a[3]))) return err('% Use neighbor <ip> send-community [standard | extended | both]');
      if (neg) n.vpnv4.sendCommunity = 'standard'; else n.vpnv4.sendCommunity = a[3] || 'standard';
      return ok('');
    }
    if (a[2] === 'route-reflector-client' && a.length === 3) { if (neg) delete n.vpnv4.rrClient; else n.vpnv4.rrClient = true; return ok(''); }
    if (a[2] === 'next-hop-self') return err('% next-hop-self is not needed for VPNv4 here: a PE always sets itself as next hop for routes it exports');
    return err('% Use neighbor <ip> activate | send-community [extended | both] | route-reflector-client');
  }
  const vrf = af.slice(4), vaf = (cfg.vrfAf || {})[vrf];
  if (!vaf) { cli.iosMode = 'router-bgp'; return err('% VRF address family removed'); }
  if (a[0] === 'redistribute' && ['connected', 'static', 'ospf'].includes(a[1])) {
    vaf.redistribute = vaf.redistribute || {};
    if (a[1] === 'ospf') {
      const pid = num(a[2], 1, 65535); if (pid == null || a.length > 3 + (a[3] === 'match' ? 3 : 0)) return err('% Use redistribute ospf <process-id>');
      if (!neg && !((dev.ospfVrf || {})[vrf] && dev.ospfVrf[vrf].processId === pid)) return err('% OSPF process ' + pid + ' is not running in VRF ' + vrf);
      if (neg) delete vaf.redistribute.ospf; else vaf.redistribute.ospf = { pid };
      return ok('');
    }
    if (a.length !== 2) return err('% Use redistribute ' + a[1]);
    if (neg) delete vaf.redistribute[a[1]]; else vaf.redistribute[a[1]] = {};
    return ok('');
  }
  if (a[0] === 'network' && a[1]) {
    const addr = v4(a[1]), prefix = a[2] === 'mask' && a.length === 4 ? maskPrefix(a[3]) : null;
    if (addr == null || prefix == null) return err('% Use network <network> mask <subnet-mask>');
    const text = M.ipStr(M.networkOf(addr, prefix)) + '/' + prefix;
    vaf.networks = (vaf.networks || []).filter(x => x !== text);
    if (!neg) vaf.networks.push(text);
    return ok('');
  }
  if (a[0] === 'neighbor' && a[1]) {                     // PE-CE BGP: neighbors of the VRF's own BGP speaker
    if (a[2] === 'activate' && a.length === 3) { const ipn = v4(a[1]), hit = (vaf.neighbors || []).find(x => x.ip === ipn); if (!hit) return err('% Specify remote-as or peer-group commands first'); if (neg) delete hit.ipv4Activate; else hit.ipv4Activate = true; return ok(''); }
    if (['update-source', 'ebgp-multihop', 'route-reflector-client', 'next-hop-self'].includes(a[2])) return err('% neighbor ' + a[2] + ' is not simulated inside a VRF');
    const proxy = { asn: cfg.asn, neighbors: vaf.neighbors || [], networks: [], prefixLists: cfg.prefixLists };
    const pdev = Object.assign(Object.create(dev), { bgp: proxy });
    const r = routerBgp(Object.assign({}, c, { dev: pdev, vrfAf: vrf }));
    vaf.neighbors = proxy.neighbors;
    return r;
  }
  return err('% Use redistribute connected | static | ospf <pid>, network <net> mask <mask>, or exit-address-family');
}
function runConfigBgpAf(dev) {
  const out = [], b = dev.bgp, ip = n => M.ipStr(n.ip);
  const v4list = (b.neighbors || []).filter(n => n.ipv4Activate != null && n.ipv4Activate === !!b.noDefaultIpv4);
  if (v4list.length) { out.push(' !', ' address-family ipv4'); for (const n of v4list) out.push((n.ipv4Activate ? '  ' : '  no ') + 'neighbor ' + ip(n) + ' activate'); out.push(' exit-address-family'); }
  const vpn = (b.neighbors || []).filter(n => n.vpnv4);
  if (vpn.length) {
    out.push(' !', ' address-family vpnv4');
    for (const n of vpn) {
      out.push('  neighbor ' + ip(n) + ' activate');
      if (n.vpnv4.sendCommunity !== 'standard') out.push('  neighbor ' + ip(n) + ' send-community ' + n.vpnv4.sendCommunity);
      if (n.vpnv4.rrClient) out.push('  neighbor ' + ip(n) + ' route-reflector-client');
    }
    out.push(' exit-address-family');
  }
  for (const [v, af] of Object.entries(b.vrfAf || {})) {
    out.push(' !', ' address-family ipv4 vrf ' + v);
    out.push(...bgpNeighborLines(af.neighbors || [], '  '));
    for (const n of af.neighbors || []) out.push('  neighbor ' + M.ipStr(n.ip) + ' activate');
    for (const t of af.networks || []) { const n = cidr4(t); out.push('  network ' + M.ipStr(n.net) + ' mask ' + prefixMask(n.prefix)); }
    for (const [src, o] of Object.entries(af.redistribute || {})) out.push('  redistribute ' + src + (o.pid != null ? ' ' + o.pid : ''));
    out.push(' exit-address-family');
  }
  return out;
}
const pfx = (d, m) => M.ipStr(d) + '/' + m;
function showMpls(net, devId, dev, q) {
  if (!isPeRouter(dev)) return null;
  const MP = M.MPLS;
  if (q === 'mpls interfaces') {
    const rows = Object.keys(dev.ifaces).filter(n => MP.ldpOn(dev, n)).map(n => n.padEnd(23) + 'Yes (ldp)     No       No  No     Yes');
    return ok('Interface              IP            Tunnel   BGP Static Operational\n' + rows.join('\n'));
  }
  const rid = () => { const r = MP.ldpRouterId(dev); return r == null ? '0.0.0.0' : M.ipStr(r); };
  if (q === 'mpls ldp neighbor' || q === 'mpls ldp neighbor detail' || q === 'mpls ldp neighbors') {
    const ns = MP.neighbors(net, devId).filter(n => n.up);
    return ok(ns.map(n => '    Peer LDP Ident: ' + M.ipStr(n.peerRid) + ':0; Local LDP Ident ' + rid() + ':0\n' +
      '        TCP connection: ' + (n.peerRid > n.localRid ? M.ipStr(n.peerRid) + '.646 - ' + M.ipStr(n.localRid) : M.ipStr(n.peerRid) + ' - ' + M.ipStr(n.localRid) + '.646') + '\n' +
      '        State: Oper; Downstream\n        LDP discovery sources:\n' + n.links.map(l => '          ' + l.iface + ', Src IP addr: ' + M.ipStr(l.peerIp)).join('\n') + '\n' +
      '        Addresses bound to peer LDP Ident:\n          ' + Object.values(net.devices[n.peer].ifaces).filter(p => p.ip != null && p.up !== false && !p.vrf).map(p => M.ipStr(p.ip).padEnd(16)).join(' ').trim()).join('\n') || '');
  }
  if (q === 'mpls ldp discovery' || q === 'mpls ldp discovery detail') {
    const ns = MP.neighbors(net, devId), lines = [' Local LDP Identifier:', '    ' + rid() + ':0', '    Discovery Sources:', '    Interfaces:'];
    for (const n of Object.keys(dev.ifaces).filter(x => MP.ldpOn(dev, x))) {
      lines.push('        ' + n + ' (ldp): xmit' + (ns.some(x => x.links.some(l => l.iface === n)) ? '/recv' : ''));
      for (const x of ns.filter(y => y.links.some(l => l.iface === n))) lines.push('            LDP Id: ' + M.ipStr(x.peerRid) + ':0' + (x.up ? '' : '; ' + (/no route/.test(x.reason) ? 'no route' : x.reason)) + (x.up ? '' : '\n              (' + x.reason + ')'));
    }
    return ok(lines.join('\n'));
  }
  if (q === 'mpls ldp bindings') {
    const nbr = MP.neighbors(net, devId).filter(n => n.up);
    return ok(MP.bindings(net, devId).map(b => '  lib entry: ' + pfx(b.dest, b.mask) + ', rev 1\n        local binding:  label: ' + b.label + nbr.map(n => {
      const pb = MP.bindings(net, n.peer).find(x => x.dest === b.dest && x.mask === b.mask);
      return pb ? '\n        remote binding: lsr: ' + M.ipStr(n.peerRid) + ':0, label: ' + pb.label : '';
    }).join('')).join('\n'));
  }
  const fw = /^mpls forwarding-table(?: vrf (\S+))?$/.exec(q);
  if (fw) {
    const head = 'Local      Outgoing   Prefix           Bytes Label   Outgoing   Next Hop\nLabel      Label      or Tunnel Id     Switched      interface\n';
    const row = (l, o, p, i, h) => String(l).padEnd(11) + String(o).padEnd(11) + (p + ' ').padEnd(17) + '0'.padEnd(14) + String(i).padEnd(11) + h;
    const vname = fw[1] && Object.keys(dev.vrfs || {}).find(n => n.toLowerCase() === fw[1]);
    if (fw[1] && !vname) return err('% VRF ' + fw[1] + ' not configured');
    const rows = vname ? [] : MP.lfib(net, devId).map(e => row(e.local, e.out, pfx(e.dest, e.mask), e.iface, M.ipStr(e.via)));
    for (const e of MP.exported(net, devId).filter(x => !vname || x.vrf === vname)) {
      const r = (dev.routes || []).find(x => x.vrf === e.vrf && x.dest === e.dest && x.mask === e.mask);
      rows.push(row(e.label, 'No Label', pfx(e.dest, e.mask) + '[V]', r && r.via != null ? (r.iface || M.vrfRouteLookup(net, devId, M.vrfView(dev, e.vrf), e.vrf, e.dest) && Object.keys(dev.ifaces).find(n => dev.ifaces[n].vrf === e.vrf && dev.ifaces[n].ip != null && M.sameNet(dev.ifaces[n].ip, r.via, dev.ifaces[n].mask)) || '') : 'aggregate/' + e.vrf, r && r.via != null ? M.ipStr(r.via) : ''));
    }
    return ok(head + rows.join('\n'));
  }
  const vp = /^(?:ip bgp vpnv4|bgp vpnv4 unicast) (all|vrf (\S+))( summary)?$/.exec(q);
  if (vp) {
    if (!dev.bgp || dev.bgp.asn == null) return ok('% BGP not active');
    const brid = M.ipStr(M.BGP.routerId(dev));
    if (vp[3] && vp[2]) {                                 // CE neighbors of one VRF
      const vname2 = Object.keys(dev.vrfs || {}).find(n => n.toLowerCase() === vp[2]);
      if (!vname2) return err('% VRF ' + vp[2] + ' not configured');
      const ss = M.BGP.sessions(net, devId + '@' + vname2), got = ip2 => M.BGP.table(net, devId + '@' + vname2).filter(p => p.fromIp === ip2).length;
      return ok('BGP router identifier ' + brid + ', local AS number ' + dev.bgp.asn + '\nBGP table for VRF ' + vname2 + '\n\nNeighbor        V           AS  State/PfxRcd\n' +
        ss.map(x => M.ipStr(x.ip).padEnd(16) + '4' + String(x.remoteAs).padStart(13) + '  ' + (x.up ? String(got(x.ip)) : x.reason)).join('\n'));
    }
    if (vp[3]) {
      const ss = MP.vpnSessions(net, devId);
      return ok('BGP router identifier ' + brid + ', local AS number ' + dev.bgp.asn + '\n\nNeighbor        V           AS  State/PfxRcd\n' +
        ss.map(s => M.ipStr(s.ip).padEnd(16) + '4' + String(s.remoteAs).padStart(13) + '  ' + (s.vpnUp ? String(s.received) : s.vpnReason)).join('\n'));
    }
    const vname = vp[2] && Object.keys(dev.vrfs || {}).find(n => n.toLowerCase() === vp[2]);
    if (vp[2] && !vname) return err('% VRF ' + vp[2] + ' not configured');
    const rows = [], byRd = new Map();
    for (const p of MP.vpnTable(net, devId)) { if (!byRd.has(p.rd)) byRd.set(p.rd, []); byRd.get(p.rd).push(p); }
    // Imported routes are listed under the RD of the VRF that imports them.
    for (const [v, vr] of Object.entries(dev.vrfs || {})) {
      if (!vr.rd) continue;
      const imp = MP.vrfImports(net, devId, v).map(r => ({ dest: r.dest, mask: r.mask, nextHop: r.nextHop, src: r.vpn.local ? 'local' : 'ibgp', imported: true, metric: r.metric, asPath: r.asPath, origin: r.origin }));
      const own = (byRd.get(vr.rd) || []).filter(p => p.src === 'local' && p.vrf === v);
      byRd.set(vr.rd, own.concat(imp, (byRd.get(vr.rd) || []).filter(p => p.src !== 'local')).filter((p, i, l) => l.findIndex(x => x.dest === p.dest && x.mask === p.mask && x.src === p.src) === i));
    }
    for (const [rd, list] of byRd) {
      const v = Object.keys(dev.vrfs || {}).find(n => dev.vrfs[n].rd === rd);
      if (vname && v !== vname) continue;
      rows.push('Route Distinguisher: ' + rd + (v ? ' (default for vrf ' + v + ')' : ''));
      for (const p of list.sort((x, y) => x.dest - y.dest || x.mask - y.mask))
        rows.push(' *>' + (p.src === 'ibgp' ? 'i ' : '  ') + pfx(p.dest, p.mask).padEnd(17) + (p.nextHop != null && p.src !== 'local' ? M.ipStr(p.nextHop) : p.ceNextHop != null ? M.ipStr(p.ceNextHop) : '0.0.0.0').padEnd(20) + String(p.metric || 0).padStart(6) + (p.src === 'ibgp' ? '    100' : '       ') +
          (p.src === 'local' && p.ceNextHop == null ? '  32768 ' : '      0 ') + ((p.asPath || []).length ? p.asPath.join(' ') + ' ' : '') + (p.origin === 'i' ? 'i' : '?'));
    }
    return ok('BGP table version is 1, local router ID is ' + brid + '\nStatus codes: * valid, > best, i - internal\nOrigin codes: i - IGP, e - EGP, ? - incomplete\n\n     Network          Next Hop            Metric LocPrf Weight Path\n' + rows.join('\n'));
  }
  return null;
}
function servicesGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  if (a[0] === 'ip' && a[1] === 'sla' && a[2] === 'schedule') {
    const id = num(a[3], 1, 2147483647); if (id == null) return err('% Use ip sla schedule <id> life forever start-time now');
    const sla = (dev.sla || {})[id]; if (!sla) return err('% IP SLA ' + id + ' is not configured');
    if (neg) { delete sla.scheduled; delete sla.life; return ok(''); }
    const rest = a.slice(4).join(' ');
    if (!/^(life (forever|\d+) )?start-time now( life (forever|\d+))?$/.test(rest)) return err('% Use ip sla schedule <id> life forever start-time now');
    sla.scheduled = true; sla.life = /life (\d+)/.test(rest) ? Number(rest.match(/life (\d+)/)[1]) : 'forever'; return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'sla' && a.length === 3) {
    const id = num(a[2], 1, 2147483647); if (id == null) return err('% Use ip sla <1-2147483647>');
    dev.sla = dev.sla || {};
    if (neg) { delete dev.sla[id]; return ok(''); }
    dev.sla[id] = dev.sla[id] || {};
    cli.iosSla = String(id); cli.iosMode = 'ip-sla'; return ok('');
  }
  if (a[0] === 'track' && a[1]) {
    const id = num(a[1], 1, 1000); if (id == null) return err('% Use track <1-1000> ip sla <id> reachability | interface <if> line-protocol');
    dev.tracks = dev.tracks || {};
    if (neg) { delete dev.tracks[id]; return ok(''); }
    let t = null;
    if (a[2] === 'ip' && a[3] === 'sla' && num(a[4], 1, 2147483647) != null && (!a[5] || ['reachability', 'state'].includes(a[5])) && a.length <= 6) t = { type: 'sla', sla: String(Number(a[4])), mode: a[5] || 'state' };
    else if (a[2] === 'interface' && ['line-protocol', 'ip'].includes(a[4])) {
      const name = c.h.iface(dev, a[3] || ''); if (!name) return err('% Invalid interface');
      t = { type: 'interface', iface: name, mode: a[4] === 'ip' ? 'routing' : 'line-protocol' };
    }
    if (!t) return err('% Use track <id> ip sla <id> [reachability | state] | track <id> interface <if> line-protocol | ip routing');
    dev.tracks[id] = Object.assign(dev.tracks[id] || {}, t);
    cli.iosTrack = String(id); cli.iosMode = 'track'; return ok('');
  }
  if ((a[0] === 'vrf' && a[1] === 'definition') || (a[0] === 'ip' && a[1] === 'vrf' && a[2] !== 'forwarding')) {
    const name = raw[a[0] === 'vrf' ? 2 : 2];
    if (!name || a.length !== 3) return err('% Use vrf definition <name>');
    dev.vrfs = dev.vrfs || {};
    if (neg) {
      if (!dev.vrfs[name]) return err('% VRF ' + name + ' not configured');
      delete dev.vrfs[name];
      for (const p of Object.values(dev.ifaces)) if (p.vrf === name) { delete p.vrf; delete p.ip; delete p.mask; }
      dev.routes = (dev.routes || []).filter(r => r.vrf !== name);
      return ok('');
    }
    dev.vrfs[name] = dev.vrfs[name] || { style: a[0] === 'vrf' ? 'definition' : 'ip' };
    cli.iosVrf = name; cli.iosMode = 'vrf'; return ok('');
  }
  if (a[0] === 'router' && a[1] === 'ospf' && a[3] === 'vrf' && a.length === 5) {
    const pid = num(a[2], 1, 65535), name = raw[4];
    if (pid == null) return err('% OSPF process ID must be 1-65535');
    if (!(dev.vrfs || {})[name]) return err('% VRF ' + name + ' not configured');
    dev.ospfVrf = dev.ospfVrf || {};
    if (neg) { delete dev.ospfVrf[name]; return ok(''); }
    if (dev.ospf && dev.ospf.processId === pid) return err('% Process ' + pid + ' is the global OSPF process');
    const clash = Object.entries(dev.ospfVrf).find(([v, o]) => o.processId === pid && v !== name);
    if (clash) return err('% Process ' + pid + ' is already bound to VRF ' + clash[0]);
    dev.ospfVrf[name] = dev.ospfVrf[name] || { processId: pid, networks: [], passiveInterfaces: [] };
    cli.iosOspfVrf = name; cli.iosMode = 'router-ospf-vrf'; return ok('');
  }
  // ip route <net> <mask> <interface> [next-hop]  (the interface may be in a VRF: leaks into it)
  if (a[0] === 'ip' && a[1] === 'route' && a.length >= 5 && a.length <= 6 && v4(a[4]) == null && c.h.iface(dev, a[4]) && !tunnelName(a[4])) {
    const dest = v4(a[2]), prefix = maskPrefix(a[3]), ifn = c.h.iface(dev, a[4]), via = a[5] != null ? v4(a[5]) : null;
    if (dest == null || prefix == null || (a[5] != null && via == null)) return err('% Use ip route <network> <mask> <interface> [<next-hop>]');
    const network = M.networkOf(dest, prefix);
    dev.routes = (dev.routes || []).filter(r => !(r.dest === network && r.mask === prefix && r.iface === ifn && !r.vrf));
    if (!neg) { const r = { dest: network, mask: prefix, iface: ifn }; if (via != null) r.via = via; dev.routes.push(r); }
    return ok('');
  }
  // ip route [vrf <name>] <net> <mask> <next-hop> [global] [distance] [track <n>]
  if (a[0] === 'ip' && a[1] === 'route' && (a[2] === 'vrf' || a.includes('track'))) {
    let i = 2, vrf = null;
    if (a[2] === 'vrf') { vrf = raw[3]; i = 4; if (!(dev.vrfs || {})[vrf]) return err('% VRF ' + vrf + ' not configured'); }
    const dest = v4(a[i]), prefix = maskPrefix(a[i + 1]), via = v4(a[i + 2]);
    let ad = null, track = null, j = i + 3, global = false;
    if (a[j] === 'global') { if (!vrf) return err('% global is only valid on a VRF route'); global = true; j++; }
    if (a[j] != null && /^\d+$/.test(a[j])) { ad = num(a[j], 1, 255); j++; if (ad == null) return err('% Distance must be 1-255'); }
    if (a[j] === 'track') { track = num(a[j + 1], 1, 1000); j += 2; if (track == null) return err('% Track object must be 1-1000'); }
    if (dest == null || prefix == null || via == null || j !== a.length) return err('% Use ip route [vrf <name>] <network> <mask> <next-hop> [distance] [track <n>]');
    const network = M.networkOf(dest, prefix);
    dev.routes = (dev.routes || []).filter(r => !(r.dest === network && r.mask === prefix && r.via === via && (r.vrf || null) === vrf));
    if (!neg) { const r = { dest: network, mask: prefix, via }; if (vrf) r.vrf = vrf; if (global) r.global = true; if (ad != null) r.ad = ad; if (track != null) r.track = String(track); dev.routes.push(r); }
    return ok('');
  }
  return undefined;
}
function ospfVrfMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  const proc = (dev.ospfVrf || {})[cli.iosOspfVrf];
  if (!proc) { cli.iosMode = 'config'; return err('% OSPF process removed'); }
  if (a[0] === 'network' && a.length === 5 && a[3] === 'area') {
    const address = v4(a[1]), wildcard = v4(a[2]), area = c.h.ospfAreaId(a[4]);
    if (address == null || wildcard == null || area == null) return err('% Use network <address> <wildcard> area <area-id>');
    proc.networks = proc.networks.filter(n => !(n.address === address && n.wildcard === wildcard));
    if (!neg) proc.networks.push({ address, wildcard, area });
    return ok('');
  }
  if (a[0] === 'router-id') { if (neg) { delete proc.routerId; return ok(''); } const id = v4(a[1]); if (id == null || id === 0) return err('% Invalid OSPF router ID'); proc.routerId = id; return ok(''); }
  // Everything else (passive-interface, area ..., redistribute, ...) works as in the global process.
  const view = Object.create(dev); view.ospf = proc;
  const r = routerOspf(Object.assign({}, c, { dev: view, vrfProcess: true }));
  return r || err('% Use network <address> <wildcard> area <id>, router-id, passive-interface, area, redistribute');
}
function servicesMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  if (cli.iosMode === 'ip-sla' || cli.iosMode === 'ip-sla-echo') {
    const sla = (dev.sla || {})[cli.iosSla];
    if (!sla) { cli.iosMode = 'config'; return err('% IP SLA no longer exists'); }
    if (cli.iosMode === 'ip-sla' && a[0] === 'icmp-echo') {
      const target = v4(a[1]); if (target == null) return err('% Use icmp-echo <address> [source-interface <if>]');
      let src = null;
      if (a[2] === 'source-interface') { src = c.h.iface(dev, a[3] || ''); if (!src) return err('% Invalid source interface'); }
      else if (a.length > 2) return err('% Use icmp-echo <address> [source-interface <if>]');
      sla.type = 'icmp-echo'; sla.target = target; if (src) sla.sourceIface = src; else delete sla.sourceIface;
      cli.iosMode = 'ip-sla-echo'; return ok('');
    }
    if (cli.iosMode === 'ip-sla-echo' && ['frequency', 'timeout', 'threshold'].includes(a[0])) {
      if (neg) { delete sla[a[0]]; return ok(''); }
      const n = num(a[1], 1, a[0] === 'frequency' ? 604800 : 604800000); if (n == null || a.length !== 2) return err('% Use ' + a[0] + ' <value>');
      sla[a[0]] = n; return ok('');
    }
    return err(cli.iosMode === 'ip-sla' ? '% Use icmp-echo <address> [source-interface <if>]' : '% Use frequency <s>, timeout <ms> or threshold <ms>');
  }
  if (cli.iosMode === 'track') {
    const t = (dev.tracks || {})[cli.iosTrack];
    if (!t) { cli.iosMode = 'config'; return err('% Track object no longer exists'); }
    if (a[0] === 'delay') {
      if (neg) { delete t.delay; return ok(''); }
      const m = /^delay(?: down (\d+))?(?: up (\d+))?$/.exec(a.join(' '));
      if (!m || (!m[1] && !m[2])) return err('% Use delay [down <s>] [up <s>]');
      t.delay = { down: m[1] ? Number(m[1]) : null, up: m[2] ? Number(m[2]) : null }; return ok('');
    }
    return err('% Use delay down <s> up <s>, or exit');
  }
  if (cli.iosMode === 'vrf' || cli.iosMode === 'vrf-af') {
    const v = (dev.vrfs || {})[cli.iosVrf];
    if (!v) { cli.iosMode = 'config'; return err('% VRF no longer exists'); }
    if (a[0] === 'rd') {
      if (neg) { delete v.rd; return ok(''); }
      if (!/^(\d+:\d+|\d+\.\d+\.\d+\.\d+:\d+)$/.test(a[1] || '') || a.length !== 2) return err('% Use rd <ASN:nn> or rd <A.B.C.D:nn>');
      if (v.rd && v.rd !== a[1]) return err('% Do "no rd" before redefining rd');
      v.rd = a[1]; return ok('');
    }
    if (a[0] === 'description') { if (neg) delete v.description; else v.description = raw.slice(1).join(' '); return ok(''); }
    { const r = vrfRouteTarget(v, neg, a); if (r) return r; }
    if (a[0] === 'address-family' && a[1] === 'ipv4' && (!a[2] || a[2] === 'unicast')) { if (neg) { delete v.ipv4; return ok(''); } v.ipv4 = true; cli.iosMode = 'vrf-af'; return ok(''); }
    if (a[0] === 'exit-address-family' && cli.iosMode === 'vrf-af') { cli.iosMode = 'vrf'; return ok(''); }
    return err('% Use rd, route-target {import | export | both} <ASN:nn>, description, address-family ipv4, exit-address-family');
  }
  return undefined;
}
function servicesInterface(c, p, neg, a) {
  const { dev } = c, raw = rawWords(c, neg);
  if ((a[0] === 'vrf' && a[1] === 'forwarding') || (a[0] === 'ip' && a[1] === 'vrf' && a[2] === 'forwarding')) {
    const name = raw[a[0] === 'vrf' ? 2 : 3];
    if (neg) { if (p.vrf) { delete p.vrf; delete p.ip; delete p.mask; } return ok(''); }
    if (!name || !(dev.vrfs || {})[name]) return err('% VRF ' + (name || '') + ' not configured');
    const had = p.ip != null;
    p.vrf = name; delete p.ip; delete p.mask; delete p.ospf; delete p.ospfIface;
    return ok(had ? '% Interface ' + c.cli.iosIface + ' IPv4 disabled and address(es) removed due to enabling VRF ' + name : '');
  }
  if (a[0] === 'ip' && a[1] === 'policy' && a[2] === 'route-map') {
    if (neg) { delete p.policyRouteMap; return ok(''); }
    if (!raw[3] || a.length !== 4) return err('% Use ip policy route-map <name>');
    p.policyRouteMap = raw[3]; return ok('');
  }
  return undefined;
}
function iosPing(net, devId, dev, words) {
  // ping vrf <name> <address>
  const vrf = words[2], target = v4(words[3]);
  if (!vrf || target == null || words.length !== 4) return err('% Use ping vrf <name> <address>');
  if (!(dev.vrfs || {})[vrf]) return err('% VRF ' + vrf + ' does not have a usable source address');
  const r = M.ping(net, devId, target, { vrf });
  return { code: r.ok ? 0 : 1, out: 'Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to ' + M.ipStr(target) + ', timeout is 2 seconds:\n' + (r.ok ? '!!!!!' : '.....') +
    '\nSuccess rate is ' + (r.ok ? '100 percent (5/5)' : '0 percent (0/5)') + (r.ok ? '' : '\n(' + r.reason + ')') };
}
function showServices(net, devId, dev, q) {
  if (q === 'ip sla summary' || q === 'ip sla statistics' || /^ip sla statistics \d+$/.test(q) || q === 'ip sla configuration') {
    const ids = Object.keys(dev.sla || {}).filter(id => !/\d+$/.test(q) || q.endsWith(' ' + id));
    if (q === 'ip sla configuration') return ok(ids.map(id => { const x = dev.sla[id]; return 'IP SLAs Infrastructure Engine-III\nEntry number: ' + id + '\nType of operation to perform: ' + (x.type || 'not set') +
      '\nTarget address/Source interface: ' + (x.target != null ? M.ipStr(x.target) : '-') + '/' + (x.sourceIface || '-') + '\nOperation frequency (seconds): ' + (x.frequency || 60) + '\nSchedule:\n   Operation frequency (seconds): ' + (x.frequency || 60) +
      '\n   Life (seconds): ' + (x.scheduled ? x.life === 'forever' ? 'Forever' : x.life : 'not scheduled'); }).join('\n\n'));
    if (q === 'ip sla summary') return ok('IPSLAs Latest Operation Summary\nCodes: * active, ^ inactive, ~ pending\n\nID           Type        Destination       Return Code\n' +
      ids.map(id => { const x = dev.sla[id], okk = M.slaUp(net, devId, id); return ((x.scheduled ? '*' : '^') + id).padEnd(13) + (x.type || '-').padEnd(12) + (x.target != null ? M.ipStr(x.target) : '-').padEnd(18) + (!x.scheduled ? '-' : okk ? 'OK' : 'Timeout'); }).join('\n'));
    return ok(ids.map(id => { const x = dev.sla[id], okk = x.scheduled && M.slaUp(net, devId, id);
      return 'IPSLA operation id: ' + id + '\n        Latest operation return code: ' + (!x.scheduled ? 'not started' : okk ? 'OK' : 'Timeout') + '\nNumber of successes: ' + (okk ? 1 : 0) + '\nNumber of failures: ' + (x.scheduled && !okk ? 1 : 0) + '\nOperation time to live: ' + (x.scheduled ? 'Forever' : '0'); }).join('\n\n') +
      '\n(Counters reflect the current state: probe timing is not simulated.)');
  }
  if (q === 'track' || q === 'track brief' || /^track \d+$/.test(q)) {
    const ids = Object.keys(dev.tracks || {}).filter(id => !/^track \d+$/.test(q) || q === 'track ' + id);
    if (q === 'track brief') return ok('Track Type        Instance                   Parameter        State\n' + ids.map(id => { const t = dev.tracks[id];
      return id.padEnd(6) + (t.type === 'sla' ? 'ip sla' : 'interface').padEnd(14) + (t.type === 'sla' ? t.sla : t.iface).padEnd(27) + (t.type === 'sla' ? t.mode : t.mode).padEnd(17) + (M.trackUp(net, devId, id) ? 'Up' : 'Down'); }).join('\n'));
    return ok(ids.map(id => { const t = dev.tracks[id], st = M.trackUp(net, devId, id) ? 'Up' : 'Down';
      return 'Track ' + id + '\n  ' + (t.type === 'sla' ? 'IP SLA ' + t.sla + ' ' + t.mode : 'Interface ' + t.iface + ' ' + (t.mode === 'routing' ? 'ip routing' : 'line-protocol')) + '\n  ' + (t.type === 'sla' ? 'Reachability' : 'Line protocol') + ' is ' + st +
        (t.delay ? '\n  Delay' + (t.delay.up != null ? ' up ' + t.delay.up + ' secs' : '') + (t.delay.down != null ? ' down ' + t.delay.down + ' secs' : '') : '') +
        '\n  Tracked by:' + (dev.routes || []).filter(r => r.track === id).map(r => '\n    Static IP Routing 0').join('') + Object.entries(dev.ifaces).filter(([, p]) => (p.hsrp && (p.hsrp.track || []).some(x => String(x.object) === id))).map(([n]) => '\n    HSRP ' + n).join(''); }).join('\n\n'));
  }
  if (q === 'ip vrf' || q === 'ip vrf brief' || q === 'vrf') {
    return ok('  Name                             Default RD            Interfaces\n' + Object.entries(dev.vrfs || {}).map(([n, v]) =>
      '  ' + n.padEnd(33) + (v.rd || '<not set>').padEnd(22) + Object.keys(dev.ifaces).filter(i => dev.ifaces[i].vrf === n).join(', ')).join('\n'));
  }
  const rv = /^ip route vrf (\S+)$/.exec(q);
  if (rv) {
    const name = Object.keys(dev.vrfs || {}).find(n => n.toLowerCase() === rv[1]);
    if (!name) return err('% IP routing table ' + rv[1] + ' does not exist');
    const view = M.vrfView(dev, name), rows = [];
    for (const [n, p] of Object.entries(view.ifaces)) if (p.ip != null && p.up !== false) rows.push({ dest: M.networkOf(p.ip, p.mask), mask: p.mask, line: 'C        ' + M.ipStr(M.networkOf(p.ip, p.mask)) + '/' + p.mask + ' is directly connected, ' + n });
    for (const r of M.vrfRoutes(net, devId, name)) {
      const code = r.proto === 'ospf' ? r.code : r.proto === 'bgp' ? 'B' : 'S';
      rows.push({ dest: r.dest, mask: r.mask, line: (r.mask === 0 ? code.replace(/^(\S)\s?/, '$1*') : code).padEnd(9) + M.ipStr(r.dest) + '/' + r.mask + ' [' + M.adminDistance(r) + '/' + (r.metric || 0) + '] via ' + (r.via != null ? M.ipStr(r.via) : r.iface) + (r.global ? ' (global)' : r.iface && r.proto === 'ospf' ? ', ' + r.iface : '') });
    }
    return ok('Routing Table: ' + name + '\nCodes: L - local, C - connected, S - static, B - BGP, O - OSPF, IA - OSPF inter area, E2 - OSPF external type 2\n\n' + rows.sort((x, y) => x.dest - y.dest || x.mask - y.mask).map(r => r.line).join('\n'));
  }
  if (q === 'ip policy') return ok('Interface      Route map\n' + Object.entries(dev.ifaces).filter(([, p]) => p.policyRouteMap).map(([n, p]) => n.padEnd(15) + p.policyRouteMap).join('\n'));
  return null;
}
function runConfigServices(dev) {
  const out = [];
  for (const [v, o] of Object.entries(dev.ospfVrf || {})) {
    out.push('router ospf ' + o.processId + ' vrf ' + v);
    if (o.routerId != null) out.push(' router-id ' + M.ipStr(o.routerId));
    for (const n of o.networks || []) out.push(' network ' + M.ipStr(n.address) + ' ' + M.ipStr(n.wildcard) + ' area ' + n.area);
    out.push(...runConfigOspf(dev.ospfVrf ? Object.assign(Object.create(dev), { ospf: o }) : dev), '!');
  }
  for (const [n, v] of Object.entries(dev.vrfs || {})) {
    const rts = ind => ['export', 'import'].flatMap(d => ((v.rt || {})[d] || []).map(x => ind + 'route-target ' + d + ' ' + x));
    if (v.style === 'ip') { out.push('ip vrf ' + n); if (v.rd) out.push(' rd ' + v.rd); out.push(...rts(' ')); }
    else { out.push('vrf definition ' + n); if (v.rd) out.push(' rd ' + v.rd); if (v.description) out.push(' description ' + v.description); if (v.ipv4 || v.rt) out.push(' !', ' address-family ipv4', ...rts('  '), ' exit-address-family'); }
    out.push('!');
  }
  for (const [id, x] of Object.entries(dev.sla || {})) {
    out.push('ip sla ' + id);
    if (x.type === 'icmp-echo') out.push(' icmp-echo ' + M.ipStr(x.target) + (x.sourceIface ? ' source-interface ' + x.sourceIface : ''));
    for (const k of ['threshold', 'timeout', 'frequency']) if (x[k] != null) out.push('  ' + k + ' ' + x[k]);
    if (x.scheduled) out.push('ip sla schedule ' + id + ' life ' + x.life + ' start-time now');
  }
  for (const [id, t] of Object.entries(dev.tracks || {})) {
    out.push('track ' + id + (t.type === 'sla' ? ' ip sla ' + t.sla + ' ' + t.mode : ' interface ' + t.iface + (t.mode === 'routing' ? ' ip routing' : ' line-protocol')));
    if (t.delay) out.push(' delay' + (t.delay.down != null ? ' down ' + t.delay.down : '') + (t.delay.up != null ? ' up ' + t.delay.up : ''));
  }
  return out;
}

/* ---------- switching: L3 switching, DTP, STP features, CDP/LLDP, SPAN ---------- */
const iosGear = dev => dev.kind === 'router' || dev.kind === 'switch' || (dev.kind === 'firewall' && dev.firewallOS === 'ios');
/* ---------- MST (802.1s) ---------- */
function vlanListArg(text, min = 1) {
  const out = [];
  for (const part of String(text || '').split(',')) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim()); if (!m) return null;
    const lo = Number(m[1]), hi = Number(m[2] || m[1]); if (lo < min || hi > 4094 || lo > hi) return null;
    for (let v = lo; v <= hi; v++) out.push(v);
  }
  return out.length ? out : null;
}
function vlanListText(list) {
  const v = [...new Set(list)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < v.length; i++) { let j = i; while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++; out.push(j > i ? v[i] + '-' + v[j] : String(v[i])); i = j; }
  return out.join(',');
}
function mstGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (dev.kind !== 'switch' || a[0] !== 'spanning-tree' || a[1] !== 'mst') return undefined;
  if (a[2] === 'configuration' && a.length === 3) {
    if (neg) { delete dev.mst; dev.mst = { priorities: {} }; return ok(''); }
    const m = dev.mst || {};
    cli.iosMstPending = { name: m.name || '', revision: m.revision || 0, instances: JSON.parse(JSON.stringify(m.instances || {})) };
    cli.iosMode = 'mst-cfg'; return ok('');
  }
  const insts = vlanListArg(a[2], 0);
  if (!insts) return err('% Use spanning-tree mst configuration | spanning-tree mst <instance-list> priority <n> | root primary|secondary');
  dev.mst = dev.mst || {}; dev.mst.priorities = dev.mst.priorities || {};
  const setAll = v => { for (const i of insts) { if (v == null) delete dev.mst.priorities[i]; else dev.mst.priorities[i] = v; } return ok(''); };
  if (a[3] === 'priority') {
    if (neg) return setAll(null);
    const p = num(a[4], 0, 61440); if (p == null || p % 4096 || a.length !== 5) return err('% Bridge Priority must be in increments of 4096. Allowed values are: 0 4096 8192 ... 57344 61440');
    return setAll(p);
  }
  if (a[3] === 'root' && ['primary', 'secondary'].includes(a[4]) && a.length === 5) return setAll(neg ? null : a[4] === 'primary' ? 24576 : 28672);
  if (['cost', 'port-priority'].includes(a[3])) return err('% spanning-tree mst <instance> ' + a[3] + ' is an interface command');
  if (['hello-time', 'forward-time', 'max-age', 'max-hops'].includes(a[3])) return err('% MST timers are not simulated');
  return err('% Use spanning-tree mst <instance> priority <n> | root primary | root secondary');
}
function mstMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, P = cli.iosMstPending, raw = rawWords(c, neg);
  const apply = () => { dev.mst = Object.assign(dev.mst || {}, { name: P.name, revision: P.revision, instances: P.instances }); if (!dev.mst.name) delete dev.mst.name; cli.iosMstPending = null; };
  const show = (m, title) => 'Name      [' + (m.name || '') + ']\nRevision  ' + (m.revision || 0) + '     Instances configured ' + (1 + Object.keys(m.instances || {}).length) + '\n\nInstance  Vlans mapped\n--------  ---------------------------------------------------------------------\n' +
    ['0'].concat(Object.keys(m.instances || {}).sort((x, y) => x - y)).map(k => k.padEnd(10) + (k === '0' ? (vlanListText(Array.from({ length: 4094 }, (_, i) => i + 1).filter(v => !Object.values(m.instances || {}).some(l => l.includes(v)))) || '-') : vlanListText(m.instances[k]))).join('\n') + '\n' + '-'.repeat(78);
  if (a[0] === 'exit' || a[0] === 'end') { apply(); cli.iosMode = a[0] === 'end' ? 'privileged' : 'config'; return ok(''); }
  if (a[0] === 'abort') { cli.iosMstPending = null; cli.iosMode = 'config'; return ok(''); }
  if (a[0] === 'show' && (a[1] === 'pending' || a[1] === 'current') && a.length === 2) return ok((a[1] === 'pending' ? 'Pending' : 'Current') + ' MST configuration\n' + show(a[1] === 'pending' ? P : (dev.mst || {})));
  if (a[0] === 'name') { P.name = neg ? '' : raw.slice(1).join(' '); return ok(''); }
  if (a[0] === 'revision') { const n = num(a[1], 0, 65535); if (!neg && (n == null || a.length !== 2)) return err('% Use revision <0-65535>'); P.revision = neg ? 0 : n; return ok(''); }
  if (a[0] === 'instance') {
    const id = num(a[1], 1, 4094), list = a[2] === 'vlan' ? vlanListArg(a.slice(3).join('')) : null;
    if (id == null || (a.length > 2 && !list)) return err('% Use instance <1-4094> vlan <vlan-list>');
    if (neg) { if (list) { P.instances[id] = (P.instances[id] || []).filter(v => !list.includes(v)); if (!P.instances[id].length) delete P.instances[id]; } else delete P.instances[id]; return ok(''); }
    if (!list) return err('% Use instance <1-4094> vlan <vlan-list>');
    for (const k of Object.keys(P.instances)) { P.instances[k] = P.instances[k].filter(v => !list.includes(v)); if (!P.instances[k].length) delete P.instances[k]; }
    P.instances[id] = [...new Set((P.instances[id] || []).concat(list))].sort((x, y) => x - y);
    return ok('');
  }
  if (a[0] === 'private-vlan') return err('% Private VLAN synchronisation is not simulated');
  return err('% Use name <name>, revision <n>, instance <n> vlan <list>, show pending | current, exit or abort');
}
function showMst(net, devId, dev, q) {
  if (dev.kind !== 'switch') return null;
  const m = dev.mst || {};
  if (q === 'spanning-tree mst configuration') {
    if (!M.isMst(dev)) return ok('% Switch is not in mst mode');
    const inst = Object.keys(m.instances || {}).sort((x, y) => x - y);
    return ok('Name      [' + (m.name || '') + ']\nRevision  ' + (m.revision || 0) + '     Instances configured ' + (1 + inst.length) + '\n\nInstance  Vlans mapped\n--------  ---------------------------------------------------------------------\n' +
      ['0'].concat(inst).map(k => k.padEnd(10) + (k === '0' ? vlanListText(Array.from({ length: 4094 }, (_, i) => i + 1).filter(v => !inst.some(x => m.instances[x].includes(v)))) : vlanListText(m.instances[k]))).join('\n') + '\n' + '-'.repeat(78));
  }
  const mm = /^spanning-tree mst(?: (\d+))?$/.exec(q);
  if (mm) {
    if (!M.isMst(dev)) return ok('% Switch is not in mst mode');
    const inst = mm[1] != null ? [Number(mm[1])] : [0].concat(Object.keys(m.instances || {}).map(Number).sort((x, y) => x - y));
    return ok(inst.map(i => {
      const vlans = i === 0 ? null : (m.instances || {})[i];
      if (i !== 0 && !vlans) return '% MST instance ' + i + ' is not configured';
      const v = i === 0 ? ([1].concat(dev.vlans || []).find(x => M.mstInstanceOf(dev, x) === 0) || 1) : vlans[0];
      const t = M.spanningTree(net, v), st = t.switches[devId];
      if (!st) return '##### MST' + i + '    vlans mapped:   ' + (vlans ? vlanListText(vlans) : '-') + '\n(no active VLANs in this instance on this switch)';
      const rows = Object.entries(st.ports).filter(([p]) => !dev.ifaces[p].kind && !dev.ifaces[p].routed && st.ports[p].neighbor).map(([p, x]) => p.padEnd(17) + ({ root: 'Root', designated: 'Desg', alternate: 'Altn' }[x.role] || 'Desg').padEnd(5) + (x.state === 'blocking' ? 'BLK' : 'FWD').padEnd(4) + String(x.cost).padEnd(10) + x.prio + '.' + x.num);
      return '##### MST' + i + '    vlans mapped:   ' + (i === 0 ? vlanListText(Array.from({ length: 4094 }, (_, k) => k + 1).filter(x => M.mstInstanceOf(dev, x) === 0)) : vlanListText(vlans)) +
        '\nBridge        address ' + devId + '  priority      ' + st.priority + ' (' + st.priority + ' sysid ' + i + ')' + (st.root === devId ? '\nRoot          this switch for ' + (i === 0 ? 'the CIST' : 'MST' + i) : '\nRoot          address ' + st.root + '  priority      ' + t.switches[st.root].priority + '\n              port    ' + st.rootPort + '  cost          ' + st.cost) +
        (st.region ? '' : '\n(region boundary: not every switch on this tree is in the same MST region; MST switches follow the CIST)') +
        '\n\nInterface        Role Sts Cost      Prio.Nbr\n---------------- ---- --- --------- --------\n' + rows.join('\n');
    }).join('\n\n'));
  }
  return null;
}
function switchGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (!iosGear(dev)) return undefined;
  // CDP and LLDP exist on IOS routers and switches.
  if (a[0] === 'cdp' && a[1] === 'run' && a.length === 2) { if (neg) dev.cdp = false; else delete dev.cdp; return ok(''); }
  if (a[0] === 'cdp' && a[1] === 'holdtime') { if (neg) { delete dev.cdpHoldtime; return ok(''); } const n = num(a[2], 10, 255); if (n == null) return err('% Use cdp holdtime <10-255>'); dev.cdpHoldtime = n; return ok(''); }
  if (a[0] === 'lldp' && a[1] === 'run' && a.length === 2) { if (neg) delete dev.lldp; else dev.lldp = true; return ok(''); }
  if (a[0] === 'ip' && a[1] === 'dhcp' && a[2] === 'snooping') {
    dev.dhcpSnooping = dev.dhcpSnooping || { enabled: false, vlans: [] };
    if (a.length === 3) { dev.dhcpSnooping.enabled = !neg; return ok(''); }
    if (a[3] === 'vlan') {
      const list = a.slice(4).join(' ').split(',').map(x => parseInt(x.trim(), 10)).filter(n => !isNaN(n));
      if (!list.length) return err('% Use ip dhcp snooping vlan <list>');
      if (neg) dev.dhcpSnooping.vlans = (dev.dhcpSnooping.vlans || []).filter(v => !list.includes(v));
      else dev.dhcpSnooping.vlans = Array.from(new Set((dev.dhcpSnooping.vlans || []).concat(list)));
      return ok('');
    }
    return err('% Use ip dhcp snooping [vlan <list>]');
  }
  if (a[0] === 'ip' && a[1] === 'arp' && a[2] === 'inspection' && a[3] === 'vlan') {
    dev.dai = dev.dai || { enabled: false, vlans: [] };
    const list = a.slice(4).join(' ').split(',').map(x => parseInt(x.trim(), 10)).filter(n => !isNaN(n));
    if (!list.length) return err('% Use ip arp inspection vlan <list>');
    if (neg) { if (!dev.dai.vlans.filter(v => list.includes(v)).length) dev.dai.enabled = false; }
    else { dev.dai.enabled = true; dev.dai.vlans = Array.from(new Set((dev.dai.vlans || []).concat(list))); }
    return ok('');
  }


  { const r = monitorGlobal(c); if (r) return r; }
  if (dev.kind !== 'switch') {
    return undefined;
  }
  if (a[0] === 'ip' && a[1] === 'routing' && a.length === 2) { if (neg) delete dev.ipRouting; else dev.ipRouting = true; return ok(''); }
  if (a[0] === 'ip' && a[1] === 'default-gateway') {
    if (neg) { delete dev.defaultGateway; return ok(''); }
    const gw = v4(a[2]); if (gw == null || a.length !== 3) return err('% Use ip default-gateway <address>');
    dev.defaultGateway = gw; return ok('');
  }
  if (!dev.ipRouting && ((a[0] === 'router' && ['ospf', 'eigrp', 'bgp'].includes(a[1])) || (a[0] === 'ip' && a[1] === 'route'))) return err('% IP routing not enabled');
  if (a[0] === 'interface' && /^vlan\s*\d+$/i.test(a.slice(1).join(''))) {
    const id = Number(a.slice(1).join('').replace(/\D/g, ''));
    if (id < 1 || id > 4094) return err('% VLAN must be between 1 and 4094');
    const name = 'Vlan' + id;
    if (neg) { if (!dev.ifaces[name]) return err('% Interface ' + name + ' not found'); delete dev.ifaces[name]; return ok(''); }
    if (!dev.ifaces[name]) dev.ifaces[name] = { kind: 'svi', vlan: id, up: false };
    cli.iosIface = name; cli.iosMode = 'interface'; return ok('');
  }
  if (a[0] === 'spanning-tree' && a[1] === 'pathcost' && a[2] === 'method') {
    dev.stp = dev.stp || {};
    if (neg) { delete dev.stp.pathcost; return ok(''); }
    if (!['long', 'short'].includes(a[3]) || a.length !== 4) return err('% Use spanning-tree pathcost method long | short');
    if (a[3] === 'short') delete dev.stp.pathcost; else dev.stp.pathcost = 'long';
    return ok('');
  }
  if (a[0] === 'spanning-tree' && a[1] === 'mode') {
    if (neg) { dev.stp = dev.stp || {}; delete dev.stp.mode; return ok(''); }
    if (!['pvst', 'rapid-pvst', 'mst'].includes(a[2]) || a.length !== 3) return err('% Use spanning-tree mode pvst | rapid-pvst | mst');
    dev.stp = dev.stp || {}; dev.stp.mode = a[2]; return ok('');
  }
  const pf = a[0] === 'spanning-tree' && a[1] === 'portfast' ? a.slice(2).filter(x => x !== 'edge') : null;
  if (pf && pf.length === 1 && pf[0] === 'default') { dev.stp = dev.stp || {}; if (neg) delete dev.stp.portfastDefault; else dev.stp.portfastDefault = true; return ok(neg ? '' : '%Warning: this command enables portfast by default on all interfaces. You\n should now disable portfast explicitly on switched ports leading to hubs,\n switches and bridges as they may create temporary bridging loops.'); }
  if (pf && pf.length === 2 && pf[0] === 'bpduguard' && pf[1] === 'default') { dev.stp = dev.stp || {}; if (neg) delete dev.stp.bpduGuardDefault; else dev.stp.bpduGuardDefault = true; return ok(''); }
  if (a[0] === 'errdisable' && a[1] === 'recovery') {
    dev.errdisableRecovery = dev.errdisableRecovery || { causes: [] };
    const r = dev.errdisableRecovery;
    if (a[2] === 'cause' && ['bpduguard', 'psecure-violation', 'all'].includes(a[3]) && a.length === 4) {
      r.causes = r.causes.filter(x => x !== a[3]); if (!neg) r.causes.push(a[3]); return ok('');
    }
    if (a[2] === 'interval') { if (neg) { delete r.interval; return ok(''); } const n = num(a[3], 30, 86400); if (n == null) return err('% Use errdisable recovery interval <30-86400>'); r.interval = n; return ok(''); }
    return err('% Use errdisable recovery cause bpduguard | psecure-violation | all, or errdisable recovery interval <seconds>');
  }
  return undefined;
}
function monitorGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (a[0] !== 'monitor' || a[1] !== 'session') return undefined;
  const id = num(a[2], 1, 66); if (id == null) return err('% Use monitor session <1-66> ...');
  dev.span = dev.span || {};
  if (neg && a.length === 3) { delete dev.span[id]; return ok(''); }
  if (a[3] === 'type' && a[4] === 'erspan-source' && a.length === 5) {
    if (neg) { delete dev.span[id]; return ok(''); }
    const sx = dev.span[id] = dev.span[id] || { type: 'erspan-source', sources: [], erspan: {}, shutdown: true };
    sx.type = 'erspan-source'; sx.sources = sx.sources || []; sx.erspan = sx.erspan || {};
    if (sx.shutdown == null) sx.shutdown = true;
    cli.iosSpanId = id; cli.iosMode = 'erspan-src'; return ok('');
  }
  const sess = dev.span[id] = dev.span[id] || { sources: [], destination: null };
  if (a[3] === 'source' && a[4] === 'remote' && a[5] === 'vlan' && a.length === 7) {
    if (dev.kind !== 'switch') return err('% RSPAN remote VLAN is supported on switches only');
    const vid = num(a[6], 2, 4094); if (vid == null) return err('% Invalid RSPAN VLAN ID (2-4094)');
    if (neg) { delete sess.sourceRemoteVlan; return ok(''); }
    if (!(dev.rspanVlans || []).includes(vid)) return err('% VLAN ' + vid + ' is not configured with remote-span');
    sess.sourceRemoteVlan = vid; return ok('');
  }
  if (a[3] === 'destination' && a[4] === 'remote' && a[5] === 'vlan' && a.length === 7) {
    if (dev.kind !== 'switch') return err('% RSPAN remote VLAN is supported on switches only');
    const vid = num(a[6], 2, 4094); if (vid == null) return err('% Invalid RSPAN VLAN ID (2-4094)');
    if (neg) { delete sess.remoteVlan; return ok(''); }
    if (!(dev.rspanVlans || []).includes(vid)) return err('% VLAN ' + vid + ' is not configured with remote-span');
    sess.remoteVlan = vid; return ok('');
  }
  const name = c.h.iface(dev, a[4] || '');
  if ((a[3] === 'source' && a[4] === 'interface') || (a[3] === 'source' && name)) {
    const ifn = a[4] === 'interface' ? c.h.iface(dev, a[5] || '') : name;
    const dir = (a[4] === 'interface' ? a[6] : a[5]) || 'both';
    if (!ifn || !['rx', 'tx', 'both'].includes(dir)) return err('% Use monitor session <n> source interface <if> [rx | tx | both]');
    sess.sources = (sess.sources || []).filter(x => x.iface !== ifn); if (!neg) sess.sources.push({ iface: ifn, dir });
    return ok('');
  }
  if (a[3] === 'destination' && a[4] === 'interface') {
    const ifn = c.h.iface(dev, a[5] || ''); if (!ifn) return err('% Use monitor session <n> destination interface <if>');
    if ((sess.sources || []).some(x => x.iface === ifn)) return err('% Interface ' + ifn + ' is already a source in this session');
    sess.destination = neg ? null : ifn; return ok('');
  }
  return err('% Use monitor session <n> source|destination interface <if>, remote vlan <vid>, or type erspan-source');
}
function erspanMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  const sx = (dev.span || {})[cli.iosSpanId];
  if (!sx) { cli.iosMode = 'config'; return err('% Monitor session no longer exists'); }
  sx.erspan = sx.erspan || {}; sx.sources = sx.sources || [];
  if (cli.iosMode === 'erspan-dst') {
    if (a[0] === 'erspan-id') {
      if (neg) { delete sx.erspan.id; return ok(''); }
      const id = num(a[1], 1, 1023); if (id == null || a.length !== 2) return err('% Use erspan-id <1-1023>');
      sx.erspan.id = id; return ok('');
    }
    if (a[0] === 'ip' && a[1] === 'address') {
      if (neg) { delete sx.erspan.dstIp; return ok(''); }
      const ip = v4(a[2]); if (ip == null || a.length !== 3) return err('% Use ip address <destination-ip>');
      sx.erspan.dstIp = M.ipStr(ip); return ok('');
    }
    if (a[0] === 'origin' && a[1] === 'ip' && a[2] === 'address') {
      if (neg) { delete sx.erspan.originIp; return ok(''); }
      const ip = v4(a[3]); if (ip == null || a.length !== 4) return err('% Use origin ip address <source-ip>');
      sx.erspan.originIp = M.ipStr(ip); return ok('');
    }
    if (a[0] === 'mtu') {
      if (neg) { delete sx.erspan.mtu; return ok(''); }
      const n = num(a[1], 64, 1500); if (n == null || a.length !== 2) return err('% Use mtu <64-1500>');
      sx.erspan.mtu = n; return ok('');
    }
    if (a[0] === 'vrf' && raw[1] && a.length === 2) {
      if (neg) delete sx.erspan.vrf; else sx.erspan.vrf = raw[1];
      return ok('');
    }
    return err('% Use erspan-id <1-1023>, ip address <dst>, origin ip address <src>, mtu <64-1500>, vrf <name>');
  }
  if (a[0] === 'shutdown' && a.length === 1) { sx.shutdown = !neg; return ok(''); }
  if (a[0] === 'description') { if (neg) delete sx.description; else sx.description = raw.slice(1).join(' '); return ok(''); }
  if (a[0] === 'destination' && a.length === 1) {
    if (neg) { sx.erspan = {}; return ok(''); }
    cli.iosMode = 'erspan-dst'; return ok('');
  }
  if (a[0] === 'source' && a[1] === 'interface') {
    const ifn = c.h.iface(dev, a[2] || ''), dir = a[3] || 'both';
    if (!ifn || !['rx', 'tx', 'both'].includes(dir)) return err('% Use source interface <if> [rx | tx | both]');
    sx.sources = sx.sources.filter(x => x.iface !== ifn); if (!neg) sx.sources.push({ iface: ifn, dir });
    return ok('');
  }
  return err('% Use no shutdown | source interface <if> | destination | description');
}
function switchInterface(c, p, neg, a) {
  const { dev } = c;
  if (!iosGear(dev)) return undefined;
  if (a[0] === 'cdp' && a[1] === 'enable' && a.length === 2) { if (neg) p.cdp = false; else delete p.cdp; return ok(''); }
  if (a[0] === 'lldp' && ['transmit', 'receive'].includes(a[1]) && a.length === 2) { const k = a[1] === 'transmit' ? 'lldpTransmit' : 'lldpReceive'; if (neg) p[k] = false; else delete p[k]; return ok(''); }
  if (dev.kind !== 'switch' || p.kind === 'svi' || p.kind === 'loopback') {
    if (dev.kind === 'switch' && a[0] === 'switchport') return err('% Switchport commands apply to physical ports, not ' + c.cli.iosIface);
    return undefined;
  }
  if (a[0] === 'switchport' && a.length === 1) {
    if (neg) { p.routed = true; delete p.mode; delete p.dtp; delete p.accessVlan; delete p.vlan; delete p.allowedVlans; delete p.nativeVlan; delete p.channelGroup; }
    else { delete p.routed; delete p.ip; delete p.mask; }
    return ok('');
  }
  if (p.routed && a[0] === 'switchport') return err('% Interface ' + c.cli.iosIface + ' is a routed port; use switchport first');
  if (a[0] === 'ip' && a[1] === 'address' && !p.routed && !neg) return err('% IP addresses may not be configured on L2 links.');
  if (a[0] === 'switchport' && a[1] === 'mode') {
    if (a[2] === 'dynamic' && ['auto', 'desirable'].includes(a[3]) && a.length === 4) {
      if (p.nonegotiate) return err("% Conflict between 'nonegotiate' and 'dynamic' status");
      p.dtp = a[3]; return ok('');
    }
    if (['access', 'trunk'].includes(a[2])) { delete p.dtp; return undefined; }       // the existing handler sets the mode
    return err('% Use switchport mode access | trunk | dynamic auto | dynamic desirable');
  }
  if (a[0] === 'switchport' && a[1] === 'nonegotiate' && a.length === 2) {
    if (!neg && p.dtp) return err("% Conflict between 'nonegotiate' and 'dynamic' status");
    if (neg) delete p.nonegotiate; else p.nonegotiate = true; return ok('');
  }
  if (a[0] === 'switchport' && a[1] === 'voice' && a[2] === 'vlan') {
    if (neg) { delete p.voiceVlan; return ok(''); }
    const id = num(a[3], 1, 4094); if (id == null || a.length !== 4) return err('% Use switchport voice vlan <1-4094>');
    p.voiceVlan = id; return ok('');
  }
  
  if (a[0] === 'ip' && a[1] === 'dhcp' && a[2] === 'snooping' && a[3] === 'trust') {
    if (neg) delete p.dhcpSnoopingTrust; else p.dhcpSnoopingTrust = true; return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'arp' && a[2] === 'inspection' && a[3] === 'trust') {
    if (neg) delete p.daiTrust; else p.daiTrust = true; return ok('');
  }

  if (a[0] === 'spanning-tree' && a[1] === 'portfast') {
    const rest = a.slice(2).filter(x => x !== 'edge' && x !== 'trunk');
    if (neg) { delete p.portfast; return ok(''); }
    if (rest[0] === 'disable') { p.portfast = false; return ok(''); }
    if (rest.length) return err('% Use spanning-tree portfast [disable]');
    p.portfast = true;
    return ok('%Warning: portfast should only be enabled on ports connected to a single\n host. Connecting hubs, concentrators, switches, bridges, etc... to this\n interface  when portfast is enabled, can cause temporary bridging loops.\n Use with CAUTION');
  }
  if (a[0] === 'spanning-tree' && a[1] === 'bpduguard') {
    if (neg) { delete p.bpduGuard; return ok(''); }
    if (!['enable', 'disable'].includes(a[2]) || a.length !== 3) return err('% Use spanning-tree bpduguard enable | disable');
    p.bpduGuard = a[2] === 'enable'; return ok('');
  }
  if (a[0] === 'spanning-tree' && (a.includes('cost') || a.includes('port-priority')) && ['cost', 'port-priority', 'vlan', 'mst'].includes(a[1])) {
    const scoped = a[1] === 'vlan' || a[1] === 'mst', what = scoped ? a[3] : a[1], val = scoped ? a[4] : a[2], len = scoped ? 5 : 3;
    const insts = a[1] === 'vlan' ? vlanListArg(a[2]) : a[1] === 'mst' ? vlanListArg(a[2], 0) : null;
    if (scoped && !insts) return err('% Use spanning-tree ' + a[1] + ' <' + (a[1] === 'vlan' ? 'vlan' : 'instance') + '-list> ' + (what || 'cost') + ' <value>');
    if (!['cost', 'port-priority'].includes(what) || (!neg && a.length !== len)) return err('% Use spanning-tree [vlan <list> | mst <list>] cost <1-200000000> | port-priority <0-240>');
    let v = null;
    if (!neg) {
      v = what === 'cost' ? num(val, 1, 200000000) : num(val, 0, 240);
      if (v == null) return err(what === 'cost' ? '% Cost must be 1-200000000' : '% Port Priority must be 0-240');
      if (what === 'port-priority' && v % 16) return err('% Port Priority in increments of 16 is required\n  Allowed values are:\n  0   16  32  48  64  80  96  112 128 144 160 176 192 208 224 240');
    }
    const field = { cost: { vlan: 'stpVlanCost', mst: 'mstCost', all: 'stpCost' }, 'port-priority': { vlan: 'stpVlanPortPriority', mst: 'mstPortPriority', all: 'stpPortPriority' } }[what][scoped ? a[1] : 'all'];
    if (!scoped) { if (neg) delete p[field]; else p[field] = v; return ok(''); }
    p[field] = p[field] || {};
    for (const x of insts) { if (neg) delete p[field][x]; else p[field][x] = v; }
    if (!Object.keys(p[field]).length) delete p[field];
    return ok('');
  }
  if (a[0] === 'speed' && c.dev.kind === 'switch') {
    if (neg || a[1] === 'auto') { delete p.speed; return ok(''); }
    const v = ['10', '100', '1000', '10000'].includes(a[1]) && a.length === 2 ? Number(a[1]) : null;
    if (v == null) return err('% Use speed 10 | 100 | 1000 | 10000 | auto');
    p.speed = v; return ok('');
  }
  if (a[0] === 'spanning-tree' && a[1] === 'guard') {
    if (neg || a[2] === 'none') { delete p.guardRoot; return ok(''); }
    if (a[2] === 'loop') return err('% Loop guard is not simulated (it needs unidirectional link failures); root guard is: spanning-tree guard root');
    if (a[2] !== 'root' || a.length !== 3) return err('% Use spanning-tree guard root | none');
    p.guardRoot = true; return ok('');
  }
  if (a[0] === 'storm-control') {
    p.stormControl = p.stormControl || {};
    if (['broadcast', 'multicast', 'unicast'].includes(a[1]) && a[2] === 'level') {
      if (neg) { delete p.stormControl[a[1]]; return ok(''); }
      const lv = Number(a[3]); if (!(lv >= 0 && lv <= 100) || a.length !== 4) return err('% Use storm-control ' + a[1] + ' level <0.00-100.00>');
      p.stormControl[a[1]] = lv; return ok('');
    }
    if (a[1] === 'action' && ['shutdown', 'trap'].includes(a[2])) { if (neg) delete p.stormControl.action; else p.stormControl.action = a[2]; return ok(''); }
    return err('% Use storm-control broadcast | multicast | unicast level <percent>, or storm-control action shutdown | trap');
  }
  if (a[0] === 'ipv6' && a[1] === 'nd' && a[2] === 'raguard') {
    if (neg) { delete p.raguard; return ok(''); }
    const rw = rawWords(c, neg), pol = a[3] === 'attach-policy' && rw[4] ? rw[4] : 'host-default';
    if (a.length > 3 && (a[3] !== 'attach-policy' || !rw[4] || a.length !== 5)) return err('% Use ipv6 nd raguard [attach-policy <policy>]');
    p.raguard = { enabled: true, role: /router/i.test(pol) ? 'router' : 'host', policy: pol };
    return ok('');
  }
  if (a[0] === 'ipv6' && a[1] === 'dhcp' && a[2] === 'guard') {
    if (neg) { delete p.dhcpGuard; return ok(''); }
    const rw = rawWords(c, neg), pol = a[3] === 'attach-policy' && rw[4] ? rw[4] : 'client-default';
    if (a.length > 3 && (a[3] !== 'attach-policy' || !rw[4] || a.length !== 5)) return err('% Use ipv6 dhcp guard [attach-policy <policy>]');
    p.dhcpGuard = { enabled: true, role: /server/i.test(pol) ? 'server' : 'client', policy: pol };
    return ok('');
  }
  return undefined;
}
function showSwitching(net, devId, dev, q, ifaceOf) {
  if (!iosGear(dev)) return null;
  { const r = showMst(net, devId, dev, q); if (r) return r; }
  const nbTable = proto => {
    const list = M.discoveryNeighbors(net, devId, proto);
    const cap = n => n.kind === 'switch' ? (n.routing ? 'R S I' : 'S I') : 'R';
    if (proto === 'cdp') return 'Capability Codes: R - Router, T - Trans Bridge, B - Source Route Bridge\n                  S - Switch, H - Host, I - IGMP, r - Repeater, P - Phone\n\n' +
      'Device ID        Local Intrfce     Holdtme    Capability  Port ID\n' + list.map(n => n.hostname.padEnd(17) + n.local.padEnd(18) + String(n.holdtime).padEnd(11) + cap(n).padEnd(12) + n.port).join('\n') +
      '\n\nTotal cdp entries displayed : ' + list.length;
    return 'Capability codes:\n    (R) Router, (B) Bridge, (T) Telephone, (C) DOCSIS Cable Device\n    (W) WLAN Access Point, (P) Repeater, (S) Station, (O) Other\n\n' +
      'Device ID           Local Intf     Hold-time  Capability      Port ID\n' + list.map(n => n.hostname.padEnd(20) + n.local.padEnd(15) + '120'.padEnd(11) + (n.kind === 'switch' ? (n.routing ? 'B,R' : 'B') : 'R').padEnd(16) + n.port).join('\n') +
      '\n\nTotal entries displayed: ' + list.length;
  };
  const detail = proto => M.discoveryNeighbors(net, devId, proto).map(n => ['-------------------------', 'Device ID: ' + n.hostname, 'Entry address(es):',
    n.ip != null ? '  IP address: ' + M.ipStr(n.ip) : '  (none)', 'Platform: Cisco IOS ' + (n.kind === 'switch' ? 'switch' : 'router') + ',  Capabilities: ' + (n.kind === 'switch' ? (n.routing ? 'Router Switch IGMP' : 'Switch IGMP') : 'Router'),
    'Interface: ' + n.local + ',  Port ID (outgoing port): ' + n.port, 'Holdtime : ' + n.holdtime + ' sec' + (n.nativeVlan != null ? '\nNative VLAN: ' + n.nativeVlan : '')].join('\n')).join('\n\n');
  if (q === 'cdp neighbors' || q === 'cdp neighbor') return dev.cdp === false ? err('% CDP is not enabled') : ok(nbTable('cdp'));
  if (q === 'cdp neighbors detail' || q === 'cdp entry *') return dev.cdp === false ? err('% CDP is not enabled') : ok(detail('cdp'));
  if (q === 'cdp') return ok(dev.cdp === false ? '% CDP is not enabled' : 'Global CDP information:\n\tSending CDP packets every 60 seconds\n\tSending a holdtime value of ' + (dev.cdpHoldtime || 180) + ' seconds\n\tSending CDPv2 advertisements is  enabled');
  if (q === 'lldp neighbors' || q === 'lldp neighbor') return dev.lldp ? ok(nbTable('lldp')) : err('% LLDP is not enabled');
  if (q === 'lldp neighbors detail') return dev.lldp ? ok(detail('lldp')) : err('% LLDP is not enabled');
  if (q === 'lldp') return ok(dev.lldp ? 'Global LLDP Information:\n    Status: ACTIVE\n    LLDP advertisements are sent every 30 seconds\n    LLDP hold time advertised is 120 seconds' : '% LLDP is not enabled');
  const mon = /^monitor(?: session (\d+|all))?$/.exec(q);
  if (mon) {
    const ids = Object.keys(dev.span || {}).filter(id => !mon[1] || mon[1] === 'all' || id === mon[1]);
    if (mon[1] && mon[1] !== 'all' && !ids.length) return ok('% Session ' + mon[1] + ' not configured');
    return ok(ids.map(id => {
      const sx = dev.span[id], src = d => (sx.sources || []).filter(x => x.dir === d || x.dir === 'both').map(x => x.iface).join(',') || 'None';
      if (sx.type === 'erspan-source') {
        const er = sx.erspan || {};
        return ['Session ' + id, '---------',
          'Type                   : ERSPAN Source Session',
          'Status                 : ' + (sx.shutdown ? 'Admin Shutdown' : 'Admin Enabled'),
          'Source Ports           :',
          '    RX Only            : ' + src('rx'),
          '    TX Only            : ' + src('tx'),
          '    Both               : ' + ((sx.sources || []).filter(x => x.dir === 'both').map(x => x.iface).join(',') || 'None'),
          'Destination IP Address : ' + (er.dstIp || 'None'),
          'Origin IP Address      : ' + (er.originIp || 'None'),
          'ERSPAN ID              : ' + (er.id != null ? er.id : 'None'),
          'MTU                    : ' + (er.mtu || 1500)].join('\n');
      }
      const kind = sx.remoteVlan && !(sx.sources || []).length ? 'Remote Destination Session' : sx.remoteVlan ? 'Remote Source Session' : sx.sourceRemoteVlan ? 'Remote Destination Session' : 'Local Session';
      return 'Session ' + id + '\n---------\nType                   : ' + kind +
        '\nSource Ports           :\n    RX Only            : ' + src('rx') + '\n    TX Only            : ' + src('tx') + '\n    Both               : ' + ((sx.sources || []).filter(x => x.dir === 'both').map(x => x.iface).join(',') || 'None') +
        (sx.sourceRemoteVlan ? '\nSource RSPAN VLAN      : ' + sx.sourceRemoteVlan : '') +
        '\nDestination Ports      : ' + (sx.destination || 'None') +
        (sx.remoteVlan ? '\nDestination RSPAN VLAN : ' + sx.remoteVlan : '');
    }).join('\n\n'));
  }
  if (dev.kind !== 'switch') return null;
  if (q === 'interfaces status err-disabled' || q === 'int status err-disabled') {
    const rows = Object.entries(dev.ifaces).filter(([, p]) => p.errDisabled).map(([n, p]) => n.padEnd(10) + ''.padEnd(19) + 'err-disabled ' + (p.errReason || 'unknown'));
    return ok('Port      Name               Status       Reason\n' + rows.join('\n'));
  }
  if (q === 'errdisable recovery') {
    const r = dev.errdisableRecovery || { causes: [] }, on = x => r.causes.includes(x) || r.causes.includes('all') ? 'Enabled' : 'Disabled';
    return ok('ErrDisable Reason            Timer Status\n-----------------            --------------\nbpduguard                    ' + on('bpduguard') + '\npsecure-violation            ' + on('psecure-violation') +
      '\n\nTimer interval: ' + (r.interval || 300) + ' seconds\n(Recovery happens as soon as the cause clears; the interval itself is not timed.)');
  }
  const sw = /^interfaces(?: (\S+))? switchport$/.exec(q);
  if (sw) {
    const names = sw[1] ? [ifaceOf(dev, sw[1])].filter(Boolean) : Object.keys(dev.ifaces).filter(n => !dev.ifaces[n].kind);
    if (sw[1] && !names.length) return err('% Invalid interface');
    return ok(names.map(n => {
      const p = dev.ifaces[n];
      if (p.routed || p.kind) return 'Name: ' + n + '\nSwitchport: Disabled';
      const admin = p.dtp ? 'dynamic ' + p.dtp : p.mode === 'trunk' ? 'trunk' : 'static access';
      return ['Name: ' + n, 'Switchport: Enabled', 'Administrative Mode: ' + admin, 'Operational Mode: ' + (p.up === false || p.errDisabled ? 'down' : p.mode === 'trunk' ? 'trunk' : 'static access'),
        'Negotiation of Trunking: ' + (p.nonegotiate || (!p.dtp && p.mode !== 'trunk') ? 'Off' : 'On'), 'Access Mode VLAN: ' + (p.accessVlan || p.vlan || 1),
        'Trunking Native Mode VLAN: ' + (p.nativeVlan || 1), 'Voice VLAN: ' + (p.voiceVlan || 'none')].join('\n');
    }).join('\n\n'));
  }
  if (q === 'storm-control') {
    const rows = Object.entries(dev.ifaces).filter(([, p]) => p.stormControl && Object.keys(p.stormControl).some(k => k !== 'action'))
      .flatMap(([n, p]) => ['broadcast', 'multicast', 'unicast'].filter(t => p.stormControl[t] != null).map(t => n.padEnd(10) + t.padEnd(11) + (p.stormControl[t].toFixed(2) + '%').padEnd(10) + (p.stormControl.action || 'filter')));
    return ok('Interface Type       Upper     Action\n' + rows.join('\n') + '\n(Thresholds are configuration only: traffic rates are not simulated.)');
  }
  if (q === 'ipv6 nd raguard' || q === 'ipv6 nd raguard policy') {
    const rows = Object.entries(dev.ifaces).filter(([, p]) => p.raguard && p.raguard.enabled).map(([n, p]) => n.padEnd(16) + (p.raguard.policy || 'host-default').padEnd(20) + (p.raguard.role === 'router' ? 'Router' : 'Host'));
    return ok('Interface       Policy              Device Role\n' + (rows.join('\n') || '(none)'));
  }
  if (q === 'ipv6 dhcp guard' || q === 'ipv6 dhcp guard policy') {
    const rows = Object.entries(dev.ifaces).filter(([, p]) => p.dhcpGuard && p.dhcpGuard.enabled).map(([n, p]) => n.padEnd(16) + (p.dhcpGuard.policy || 'client-default').padEnd(20) + (p.dhcpGuard.role === 'server' ? 'Server' : 'Client'));
    return ok('Interface       Policy              Device Role\n' + (rows.join('\n') || '(none)'));
  }
  if (q === 'spanning-tree summary') {
    const st = dev.stp || {};
    return ok('Switch is in ' + (st.mode || 'pvst') + ' mode\nPortfast Default                       is ' + (st.portfastDefault ? 'enabled' : 'disabled') +
      '\nPortFast BPDU Guard Default            is ' + (st.bpduGuardDefault ? 'enabled' : 'disabled') + '\nLoopguard Default                      is disabled');
  }
  if (q === 'spanning-tree inconsistentports') {
    const rows = [];
    for (const v of dev.vlans || [1]) { const t = M.spanningTree(net, v).switches[devId]; if (t) for (const [pn, st] of Object.entries(t.ports)) if (st.role === 'root-inconsistent') rows.push(('VLAN' + String(v).padStart(4, '0')).padEnd(20) + pn.padEnd(25) + 'Root Inconsistent'); }
    return ok('Name                Interface                Inconsistency\n' + rows.join('\n') + '\n\nNumber of inconsistent ports (segments) in the system : ' + rows.length);
  }
  return null;
}
function runConfigSwitching(dev) {
  const out = [];
  if (dev.ipRouting) out.push('ip routing');
  if (dev.defaultGateway != null) out.push('ip default-gateway ' + M.ipStr(dev.defaultGateway));
  if (dev.cdp === false) out.push('no cdp run');
  if (dev.cdpHoldtime) out.push('cdp holdtime ' + dev.cdpHoldtime);
  if (dev.lldp) out.push('lldp run');
  const st = dev.stp || {};
  if (st.mode) out.push('spanning-tree mode ' + st.mode);
  if (st.pathcost === 'long') out.push('spanning-tree pathcost method long');
  const mst = dev.mst || {};
  if (mst.name || mst.revision || Object.keys(mst.instances || {}).length) {
    out.push('!', 'spanning-tree mst configuration');
    if (mst.name) out.push(' name ' + mst.name);
    if (mst.revision) out.push(' revision ' + mst.revision);
    for (const [k, v] of Object.entries(mst.instances || {})) out.push(' instance ' + k + ' vlan ' + vlanListText(v));
    out.push('!');
  }
  for (const [k, v] of Object.entries(mst.priorities || {})) out.push('spanning-tree mst ' + k + ' priority ' + v);
  if (st.portfastDefault) out.push('spanning-tree portfast default');
  if (st.bpduGuardDefault) out.push('spanning-tree portfast bpduguard default');
  const r = dev.errdisableRecovery;
  if (r) { for (const x of r.causes || []) out.push('errdisable recovery cause ' + x); if (r.interval) out.push('errdisable recovery interval ' + r.interval); }
  for (const [id, sx] of Object.entries(dev.span || {})) {
    if (sx.type === 'erspan-source') {
      const er = sx.erspan || {};
      out.push('!', 'monitor session ' + id + ' type erspan-source');
      if (sx.description) out.push(' description ' + sx.description);
      out.push(sx.shutdown ? ' shutdown' : ' no shutdown');
      for (const x of sx.sources || []) out.push(' source interface ' + x.iface + (x.dir === 'both' ? '' : ' ' + x.dir));
      out.push(' destination');
      if (er.id != null) out.push('  erspan-id ' + er.id);
      if (er.dstIp) out.push('  ip address ' + er.dstIp);
      if (er.originIp) out.push('  origin ip address ' + er.originIp);
      if (er.mtu) out.push('  mtu ' + er.mtu);
      if (er.vrf) out.push('  vrf ' + er.vrf);
    } else {
      for (const x of sx.sources || []) out.push('monitor session ' + id + ' source interface ' + x.iface + (x.dir === 'both' ? '' : ' ' + x.dir));
      if (sx.sourceRemoteVlan) out.push('monitor session ' + id + ' source remote vlan ' + sx.sourceRemoteVlan);
      if (sx.destination) out.push('monitor session ' + id + ' destination interface ' + sx.destination);
      if (sx.remoteVlan) out.push('monitor session ' + id + ' destination remote vlan ' + sx.remoteVlan);
    }
  }
  return out;
}
function runConfigSwitchPort(p) {
  const out = [];
  if (p.routed) out.push(' no switchport');
  if (p.dtp) out.push(' switchport mode dynamic ' + p.dtp);
  if (p.nonegotiate) out.push(' switchport nonegotiate');
  if (p.voiceVlan) out.push(' switchport voice vlan ' + p.voiceVlan);
  if (p.portfast === true) out.push(' spanning-tree portfast'); else if (p.portfast === false) out.push(' spanning-tree portfast disable');
  if (p.bpduGuard != null) out.push(' spanning-tree bpduguard ' + (p.bpduGuard ? 'enable' : 'disable'));
  if (p.guardRoot) out.push(' spanning-tree guard root');
  if (p.speed) out.push(' speed ' + p.speed);
  if (p.stpCost != null) out.push(' spanning-tree cost ' + p.stpCost);
  if (p.stpPortPriority != null) out.push(' spanning-tree port-priority ' + p.stpPortPriority);
  for (const [f, kw, w] of [['stpVlanCost', 'vlan', 'cost'], ['stpVlanPortPriority', 'vlan', 'port-priority'], ['mstCost', 'mst', 'cost'], ['mstPortPriority', 'mst', 'port-priority']]) {
    const by = {};
    for (const [k, v] of Object.entries(p[f] || {})) (by[v] = by[v] || []).push(Number(k));
    for (const [v, ks] of Object.entries(by)) out.push(' spanning-tree ' + kw + ' ' + vlanListText(ks) + ' ' + w + ' ' + v);
  }
  for (const t of ['broadcast', 'multicast', 'unicast']) if (p.stormControl && p.stormControl[t] != null) out.push(' storm-control ' + t + ' level ' + p.stormControl[t].toFixed(2));
  if (p.stormControl && p.stormControl.action) out.push(' storm-control action ' + p.stormControl.action);
  if (p.raguard && p.raguard.enabled) out.push(' ipv6 nd raguard' + (p.raguard.policy && p.raguard.policy !== 'host-default' ? ' attach-policy ' + p.raguard.policy : ''));
  if (p.dhcpGuard && p.dhcpGuard.enabled) out.push(' ipv6 dhcp guard' + (p.dhcpGuard.policy && p.dhcpGuard.policy !== 'client-default' ? ' attach-policy ' + p.dhcpGuard.policy : ''));
  if (p.cdp === false) out.push(' no cdp enable');
  if (p.lldpTransmit === false) out.push(' no lldp transmit');
  if (p.lldpReceive === false) out.push(' no lldp receive');
  return out;
}

/* ---------- RIPv2 ---------- */
function ripGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w;
  if (a[0] !== 'router' || a[1] !== 'rip' || a.length !== 2) return undefined;
  if (neg) { if (!dev.rip) return err('% RIP is not configured'); delete dev.rip; return ok(''); }
  if (dev.rip) { cli.iosMode = 'router-rip'; return ok(''); }
  dev.rip = { version: 2, networks: [], passiveInterfaces: [], autoSummary: false };
  cli.iosMode = 'router-rip'; return ok('');
}
function routerRip(c) {
  const { dev, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, o = dev.rip;
  if (!o) { c.cli.iosMode = 'config'; return err('% RIP process removed'); }
  if (a[0] === 'version' && a.length === 2) {
    if (neg) return err('% Use version 2; RIPv1 is not simulated');
    if (a[1] !== '2') return err('% Only RIPv2 is simulated');
    o.version = 2; return ok('');
  }
  if (a[0] === 'network' && a[1] && a.length === 2) {
    const addr = v4(a[1]); if (addr == null) return err('% Use network <classful-major-network>');
    const wc = classfulWildcard(addr), network = (addr & ~wc) >>> 0;
    o.networks = (o.networks || []).filter(n => n.address !== network);
    if (!neg) o.networks.push({ address: network, wildcard: wc });
    return ok('');
  }
  if (a[0] === 'passive-interface' && a[1] && a.length === 2) {
    const name = c.h.iface(dev, a[1]); if (!name) return err('% Invalid interface');
    o.passiveInterfaces = (o.passiveInterfaces || []).filter(n => n !== name);
    if (!neg) o.passiveInterfaces.push(name);
    return ok('');
  }
  if (a[0] === 'auto-summary') { if (neg) { o.autoSummary = false; return ok(''); } return err('% RIPv2 auto-summary is not simulated; use no auto-summary'); }
  return err('% Use version 2, network, passive-interface or no auto-summary');
}
function ripInterface(c, p, neg, a) {
  if (a[0] === 'ip' && a[1] === 'split-horizon' && a.length === 2) {
    if (neg) p.ripSplitHorizon = false; else delete p.ripSplitHorizon;
    return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'rip' && a[2] === 'poison-reverse' && a.length === 3) {
    if (neg) delete p.ripPoisonReverse; else p.ripPoisonReverse = true;
    return ok('');
  }
  return undefined;
}
/* ---------- EIGRP ---------- */
const classfulWildcard = a => { const o = a >>> 24; return o < 128 ? 0x00ffffff : o < 192 ? 0x0000ffff : 0x000000ff; };
function eigrpGlobal(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  if (a[0] === 'router' && a[1] === 'eigrp' && a.length === 3) {
    if (!/^\d+$/.test(a[2])) {
      const name = raw[2];
      if (neg) {
        if (!dev.eigrp || !dev.eigrp.named || dev.eigrp.named.toLowerCase() !== name.toLowerCase()) return err('% EIGRP process ' + name + ' is not running');
        delete dev.eigrp; return ok('');
      }
      if (dev.eigrp) {
        if (dev.eigrp.named && dev.eigrp.named.toLowerCase() !== name.toLowerCase()) return err('% This simulator runs one EIGRP process per router; EIGRP ' + dev.eigrp.named + ' is already configured');
        if (!dev.eigrp.named) return err('% This simulator runs one EIGRP process per router; EIGRP ' + dev.eigrp.asn + ' is already configured');
      }
      dev.eigrp = dev.eigrp || { asn: null, named: name, networks: [] };
      cli.iosEigrpName = dev.eigrp.named; cli.iosMode = 'router-eigrp-named'; return ok('');
    }
    const asn = num(a[2], 1, 65535);
    if (asn == null) return err('% AS number must be 1-65535');
    if (neg) { if (!dev.eigrp || dev.eigrp.asn !== asn) return err('% EIGRP process ' + asn + ' is not running'); delete dev.eigrp; return ok(''); }
    if (dev.eigrp && (dev.eigrp.named || dev.eigrp.asn !== asn)) return err('% This simulator runs one EIGRP process per router; EIGRP ' + (dev.eigrp.named || dev.eigrp.asn) + ' is already configured');
    dev.eigrp = dev.eigrp || { asn, networks: [] };
    cli.iosMode = 'router-eigrp'; return ok('');
  }
  if (a[0] === 'key' && a[1] === 'chain' && raw[2] && a.length === 3) {
    dev.keyChains = dev.keyChains || {};
    if (neg) { delete dev.keyChains[raw[2]]; return ok(''); }
    dev.keyChains[raw[2]] = dev.keyChains[raw[2]] || { keys: {} };
    cli.iosKeyChain = raw[2]; cli.iosMode = 'keychain'; return ok('');
  }
  return undefined;
}
function keyChainMode(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg);
  const chain = (dev.keyChains || {})[cli.iosKeyChain];
  if (!chain) { cli.iosMode = 'config'; return err('% Key chain no longer exists'); }
  if (cli.iosMode === 'keychain') {
    const id = num(a[1], 0, 2147483647);
    if (a[0] !== 'key' || id == null || a.length !== 2) return err('% Use key <0-2147483647>');
    if (neg) { delete chain.keys[String(id)]; return ok(''); }
    chain.keys[String(id)] = chain.keys[String(id)] || {};
    cli.iosKey = String(id); cli.iosMode = 'keychain-key'; return ok('');
  }
  const key = chain.keys[cli.iosKey];
  if (!key) { cli.iosMode = 'keychain'; return err('% Key no longer exists'); }
  if (a[0] === 'key-string') {
    if (neg) { delete key.string; return ok(''); }
    if (!raw[1]) return err('% Use key-string <text>');
    key.string = raw.slice(1).join(' '); return ok('');
  }
  return err('% Use key-string <text>, or exit');
}
function eigrpMetricArgs(words) {
  const v = words.map(Number);
  if (v.length !== 5 || v.some(x => !Number.isInteger(x)) || v[0] < 1 || v[1] < 0 || v[2] < 0 || v[2] > 255 || v[3] < 1 || v[3] > 255 || v[4] < 1) return null;
  return { bw: v[0], delay: v[1], reliability: v[2], load: v[3], mtu: v[4] };
}
function routerEigrp(c) {
  const { dev, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, o = dev.eigrp;
  if (!o) { c.cli.iosMode = 'config'; return err('% EIGRP process removed'); }
  if (a[0] === 'network' && a[1]) {
    const addr = v4(a[1]), wc = a[2] != null ? v4(a[2]) : (addr != null ? classfulWildcard(addr) : null);
    if (addr == null || wc == null || a.length > 3) return err('% Use network <address> [<wildcard>]');
    const same = n => n.address === ((addr & ~wc) >>> 0) && n.wildcard === wc;
    o.networks = (o.networks || []).filter(n => !same(n));
    if (!neg) o.networks.push({ address: (addr & ~wc) >>> 0, wildcard: wc });
    return ok('');
  }
  if (a[0] === 'eigrp' && a[1] === 'router-id') {
    if (neg) { delete o.routerId; return ok(''); }
    const id = v4(a[2]); if (id == null || id === 0 || a.length !== 3) return err('% Use eigrp router-id <a.b.c.d>');
    o.routerId = id; return ok('');
  }
  if (a[0] === 'eigrp' && a[1] === 'log-neighbor-changes' && a.length === 2) return ok('');
  if (a[0] === 'eigrp' && a[1] === 'stub') {
    if (neg) { delete o.stub; return ok(''); }
    const opts = a.slice(2), allowed = ['connected', 'summary', 'static', 'redistributed', 'receive-only'];
    if (opts.some(x => !allowed.includes(x)) || (opts.includes('receive-only') && opts.length > 1)) return err('% Use eigrp stub [receive-only | connected | summary | static | redistributed ...]');
    const list = opts.length ? opts : ['connected', 'summary'];
    o.stub = { connected: list.includes('connected'), summary: list.includes('summary'), static: list.includes('static'), redistributed: list.includes('redistributed'), receiveOnly: list.includes('receive-only') };
    return ok('');
  }
  if (a[0] === 'variance') {
    if (neg) { delete o.variance; return ok(''); }
    const v = num(a[1], 1, 128); if (v == null || a.length !== 2) return err('% Use variance <1-128>');
    o.variance = v; return ok('');
  }
  if (a[0] === 'metric' && a[1] === 'weights') {
    if (neg) { delete o.k; return ok(''); }
    const v = a.slice(2).map(Number);
    if (v.length !== 6 || v[0] !== 0 || v.slice(1).some(x => !Number.isInteger(x) || x < 0 || x > 255)) return err('% Use metric weights 0 <k1> <k2> <k3> <k4> <k5>');
    o.k = v.slice(1); return ok('');
  }
  if (a[0] === 'distance' && a[1] === 'eigrp') {
    if (neg) { delete o.distanceInternal; delete o.distanceExternal; return ok(''); }
    const i = num(a[2], 1, 255), e = num(a[3], 1, 255); if (i == null || e == null || a.length !== 4) return err('% Use distance eigrp <internal> <external>');
    o.distanceInternal = i; o.distanceExternal = e; return ok('');
  }
  if (a[0] === 'default-metric') {
    if (neg) { delete o.defaultMetric; return ok(''); }
    const m = eigrpMetricArgs(a.slice(1)); if (!m) return err('% Use default-metric <bandwidth> <delay> <reliability> <load> <mtu>');
    o.defaultMetric = m; return ok('');
  }
  if (a[0] === 'redistribute' && ['connected', 'static', 'ospf'].includes(a[1])) {
    o.redistribute = o.redistribute || {};
    if (neg) { delete o.redistribute[a[1]]; if (!Object.keys(o.redistribute).length) delete o.redistribute; return ok(''); }
    let i = 2; const opt = {}, raw = rawWords(c, neg);
    if (a[1] === 'ospf') { const pid = num(a[2], 1, 65535); if (pid == null) return err('% Use redistribute ospf <process-id> metric <bw> <delay> <rel> <load> <mtu>'); opt.pid = pid; i = 3; }
    while (i < a.length) {
      if (a[i] === 'metric') { opt.metric = eigrpMetricArgs(a.slice(i + 1, i + 6)); if (!opt.metric) return err('% Use metric <bandwidth> <delay> <reliability> <load> <mtu>'); i += 6; }
      else if (a[i] === 'route-map' && a[i + 1]) { opt.routeMap = routeMapConfigName(dev, raw[++i]); i += 1; }
      else return err('% Use redistribute ' + a[1] + (a[1] === 'ospf' ? ' <process-id>' : '') + ' [metric <bw> <delay> <rel> <load> <mtu>] [route-map <name>]');
    }
    o.redistribute[a[1]] = opt; return ok('');
  }
  if (a[0] === 'auto-summary' && a.length === 1) {
    if (neg) delete o.autoSummary;
    else o.autoSummary = true;
    return ok('');
  }
  if (a[0] === 'passive-interface' && a.length === 2) {
    if (a[1] === 'default') { if (neg) delete o.passiveDefault; else { o.passiveDefault = true; o.passiveInterfaces = []; } o.activeInterfaces = []; return ok(''); }
    const name = c.h.iface(dev, a[1]); if (!name) return err('% Invalid interface');
    o.passiveInterfaces = (o.passiveInterfaces || []).filter(x => x !== name); o.activeInterfaces = (o.activeInterfaces || []).filter(x => x !== name);
    if (neg && o.passiveDefault) o.activeInterfaces.push(name);
    if (!neg && !o.passiveDefault) o.passiveInterfaces.push(name);
    return ok('');
  }
  return err('% Use network, eigrp router-id, eigrp stub, auto-summary, variance, metric weights, distance eigrp, default-metric, redistribute, passive-interface');
}
function routerEigrpNamed(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, o = dev.eigrp;
  if (!o || !o.named) { cli.iosMode = 'config'; cli.iosEigrpName = null; return err('% EIGRP process removed'); }
  if (a[0] === 'address-family' && a[1] === 'ipv4') {
    const hasUnicast = a[2] === 'unicast';
    const asKwIdx = hasUnicast ? 3 : 2, asnIdx = hasUnicast ? 4 : 3;
    const asn = a[asKwIdx] === 'autonomous-system' && a.length === asnIdx + 1 ? num(a[asnIdx], 1, 65535) : null;
    if (asn == null) return err('% Use address-family ipv4 [unicast] autonomous-system <1-65535>');
    if (neg) { if (o.asn !== asn) return err('% Address-family for AS ' + asn + ' not found'); o.asn = null; return ok(''); }
    if (o.asn != null && o.asn !== asn) return err('% Address-family already configured for AS ' + o.asn);
    o.asn = asn; cli.iosMode = 'router-eigrp-af'; return ok('');
  }
  return err('% Use address-family ipv4 [unicast] autonomous-system <1-65535>, or exit');
}
function routerEigrpAf(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg), o = dev.eigrp;
  if (!o || !o.named || o.asn == null) { cli.iosMode = 'router-eigrp-named'; return err('% EIGRP address-family removed'); }
  if (a[0] === 'exit-address-family' && !neg && a.length === 1) { cli.iosMode = 'router-eigrp-named'; return ok(''); }
  if (a[0] === 'af-interface' && a[1] && !neg) {
    if (a[1] === 'default' && a.length === 2) { cli.iosEigrpIf = 'default'; cli.iosMode = 'router-eigrp-af-if'; return ok(''); }
    const parts = raw.slice(1);
    const name = parts.length === 1 ? c.h.iface(dev, parts[0]) : parts.length === 2 ? c.h.iface(dev, parts.join('')) : null;
    if (!name) return err('% Invalid interface — use af-interface default or af-interface <interface>');
    cli.iosEigrpIf = name; cli.iosMode = 'router-eigrp-af-if'; return ok('');
  }
  if (a[0] === 'topology' && a[1] === 'base' && a.length === 2 && !neg) { cli.iosMode = 'router-eigrp-af-topo'; return ok(''); }
  if (a[0] === 'network' || a[0] === 'eigrp' || (a[0] === 'metric' && a[1] === 'weights')) return routerEigrp(c);
  return err('% Use network, eigrp router-id, eigrp stub, metric weights, af-interface <if|default>, topology base, exit-address-family');
}
function routerEigrpAfTopo(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, o = dev.eigrp;
  if (!o || !o.named || o.asn == null) { cli.iosMode = 'router-eigrp-named'; return err('% EIGRP address-family removed'); }
  if (a[0] === 'exit-af-topology' && !neg && a.length === 1) { cli.iosMode = 'router-eigrp-af'; return ok(''); }
  if (['variance', 'distance', 'redistribute', 'default-metric', 'auto-summary'].includes(a[0])) return routerEigrp(c);
  return err('% Use variance, distance eigrp, redistribute, default-metric, auto-summary, exit-af-topology');
}
function routerEigrpAfIf(c) {
  const { dev, cli, words: w } = c, neg = w[0] === 'no', a = neg ? w.slice(1) : w, raw = rawWords(c, neg), o = dev.eigrp;
  if (!o || !o.named || o.asn == null) { cli.iosMode = 'router-eigrp-af'; cli.iosEigrpIf = null; return err('% EIGRP address-family removed'); }
  if (a[0] === 'exit-af-interface' && !neg && a.length === 1) { cli.iosMode = 'router-eigrp-af'; cli.iosEigrpIf = null; return ok(''); }
  if (cli.iosEigrpIf === 'default') {
    if (a[0] === 'passive-interface' && a.length === 1) {
      if (neg) { delete o.passiveDefault; o.activeInterfaces = []; }
      else { o.passiveDefault = true; o.passiveInterfaces = []; o.activeInterfaces = []; }
      return ok('');
    }
    return err('% Use passive-interface, no passive-interface, or exit-af-interface');
  }
  const ifName = cli.iosEigrpIf, p = dev.ifaces[ifName];
  if (!p) { cli.iosMode = 'router-eigrp-af'; cli.iosEigrpIf = null; return err('% Interface not found'); }
  if (a[0] === 'passive-interface' && a.length === 1) {
    o.passiveInterfaces = (o.passiveInterfaces || []).filter(x => x !== ifName);
    o.activeInterfaces = (o.activeInterfaces || []).filter(x => x !== ifName);
    if (neg && o.passiveDefault) o.activeInterfaces.push(ifName);
    if (!neg && !o.passiveDefault) o.passiveInterfaces.push(ifName);
    return ok('');
  }
  if (a[0] === 'authentication' && a[1] === 'mode') {
    if (!neg && (a[2] !== 'md5' || a.length !== 3)) return err('% Use authentication mode md5');
    if (neg) { delete p.eigrpAuthMode; delete p.eigrpAuthAsn; } else { p.eigrpAuthMode = 'md5'; p.eigrpAuthAsn = o.asn; }
    return ok('');
  }
  if (a[0] === 'authentication' && a[1] === 'key-chain') {
    if (!neg && (!raw[2] || a.length !== 3)) return err('% Use authentication key-chain <name>');
    if (neg) { delete p.eigrpKeyChain; delete p.eigrpKeyChainAsn; } else { p.eigrpKeyChain = raw[2]; p.eigrpKeyChainAsn = o.asn; }
    return ok('');
  }
  if (a[0] === 'summary-address') {
    const addr = v4(a[1]), prefix = maskPrefix(a[2]);
    if (addr == null || prefix == null || a.length !== 3) return err('% Use summary-address <address> <mask>');
    const dest = M.networkOf(addr, prefix);
    p.eigrpSummaries = (p.eigrpSummaries || []).filter(x => !(x.asn === o.asn && x.dest === dest && x.mask === prefix));
    if (!neg) p.eigrpSummaries.push({ asn: o.asn, dest, mask: prefix });
    if (!p.eigrpSummaries.length) delete p.eigrpSummaries;
    return ok('');
  }
  if (a[0] === 'hello-interval' || a[0] === 'hold-time') {
    const key = a[0] === 'hello-interval' ? 'eigrpHello' : 'eigrpHold';
    if (neg) { delete p[key]; return ok(''); }
    const v = num(a[1], 1, 65535); if (v == null || a.length !== 2) return err('% Use ' + a[0] + ' <1-65535>');
    p[key] = v; p.eigrpTimerAsn = o.asn; return ok('');
  }
  if (a[0] === 'split-horizon' && a.length === 1) {
    if (neg) { p.eigrpNoSplitHorizon = true; p.eigrpNoSplitHorizonAsn = o.asn; } else { delete p.eigrpNoSplitHorizon; delete p.eigrpNoSplitHorizonAsn; }
    return ok('');
  }
  if (a[0] === 'next-hop-self' && a.length === 1) {
    if (neg) { p.eigrpNoNextHopSelf = true; p.eigrpNoNextHopSelfAsn = o.asn; } else { delete p.eigrpNoNextHopSelf; delete p.eigrpNoNextHopSelfAsn; }
    return ok('');
  }
  return err('% Use passive-interface, authentication mode md5, authentication key-chain <name>, summary-address <net> <mask>, hello-interval <n>, hold-time <n>, split-horizon, next-hop-self, exit-af-interface');
}
function eigrpInterface(c, p, neg, a) {
  const raw = rawWords(c, neg);
  const asnAt = i => num(a[i], 1, 65535);
  if (a[0] === 'delay') {
    if (neg) { delete p.eigrpDelay; return ok(''); }
    const d = num(a[1], 1, 16777215); if (d == null || a.length !== 2) return err('% Use delay <1-16777215> (tens of microseconds)');
    p.eigrpDelay = d; return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'summary-address' && a[2] === 'eigrp') {
    const asn = asnAt(3), addr = v4(a[4]), prefix = maskPrefix(a[5]);
    if (asn == null || addr == null || prefix == null || a.length !== 6) return err('% Use ip summary-address eigrp <as> <address> <mask>');
    const dest = M.networkOf(addr, prefix);
    p.eigrpSummaries = (p.eigrpSummaries || []).filter(x => !(x.asn === asn && x.dest === dest && x.mask === prefix));
    if (!neg) p.eigrpSummaries.push({ asn, dest, mask: prefix });
    if (!p.eigrpSummaries.length) delete p.eigrpSummaries;
    return ok('');
  }
  if (a[0] === 'ip' && (a[1] === 'hello-interval' || a[1] === 'hold-time') && a[2] === 'eigrp') {
    const key = a[1] === 'hello-interval' ? 'eigrpHello' : 'eigrpHold';
    if (asnAt(3) == null) return err('% Use ip ' + a[1] + ' eigrp <as> <seconds>');
    if (neg) { delete p[key]; return ok(''); }
    const v = num(a[4], 1, 65535); if (v == null || a.length !== 5) return err('% Use ip ' + a[1] + ' eigrp <as> <1-65535>');
    p[key] = v; p.eigrpTimerAsn = asnAt(3); return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'authentication' && a[2] === 'mode' && a[3] === 'eigrp') {
    const asn = asnAt(4); if (asn == null || (!neg && (a[5] !== 'md5' || a.length !== 6))) return err('% Use ip authentication mode eigrp <as> md5');
    if (neg) { delete p.eigrpAuthMode; delete p.eigrpAuthAsn; } else { p.eigrpAuthMode = 'md5'; p.eigrpAuthAsn = asn; }
    return ok('');
  }
  if (a[0] === 'ip' && a[1] === 'authentication' && a[2] === 'key-chain' && a[3] === 'eigrp') {
    const asn = asnAt(4); if (asn == null || (!neg && (!raw[5] || a.length !== 6))) return err('% Use ip authentication key-chain eigrp <as> <name>');
    if (neg) { delete p.eigrpKeyChain; delete p.eigrpKeyChainAsn; } else { p.eigrpKeyChain = raw[5]; p.eigrpKeyChainAsn = asn; }
    return ok('');
  }
  return undefined;
}
function showEigrp(net, devId, dev, q) {
  if (!/^ip eigrp\b/.test(q)) return null;
  const o = dev.eigrp; if (!o) return ok('');
  const E = M.EIGRP, as = 'AS(' + o.asn + ')';
  if (q === 'ip eigrp neighbors' || q === 'ip eigrp neighbor') {
    const rows = E.neighbors(net, devId).map((n, i) => String(i).padEnd(4) + M.ipStr(n.ip).padEnd(24) + n.via.padEnd(23) + String(n.hold).padStart(4));
    return ok('EIGRP-IPv4 Neighbors for ' + as + '\nH   Address                 Interface              Hold\n                                                   (sec)\n' + rows.join('\n'));
  }
  if (q === 'ip eigrp interfaces' || q === 'ip eigrp interfaces detail') {
    const list = E.interfaces(net, devId).filter(i => !i.passive);
    const rows = list.map(i => i.name.padEnd(23) + String(i.peers).padStart(5) + (q.endsWith('detail') ? '\n  Hello-interval is ' + i.hello + ', Hold-time is ' + i.hold + (i.auth ? '\n  Authentication mode is md5' : '\n  Authentication mode is not set') : ''));
    return ok('EIGRP-IPv4 Interfaces for ' + as + '\nInterface              Peers\n' + rows.join('\n'));
  }
  if (q === 'ip eigrp topology' || q === 'ip eigrp topology all-links') {
    const all = q.endsWith('all-links'), lines = [];
    const sums = E.summaries(net, devId);
    for (const r of E.topology(net, devId)) {
      const head = 'P ' + M.ipStr(r.dest) + '/' + r.mask;
      if (r.local) {
        const label = r.local === 'connected' ? 'Connected' : r.local === 'static' ? 'Rstatic' : 'Redistributed';
        const iface = r.local === 'connected' ? ', ' + (Object.entries(dev.ifaces).find(([, p]) => p.ip != null && M.networkOf(p.ip, p.mask) === r.dest && p.mask === r.mask) || [''])[0] : '';
        lines.push(head + ', 1 successors, FD is ' + r.fd, '        via ' + label + (r.local === 'connected' ? '' : ' (' + r.fd + '/0)') + iface);
        continue;
      }
      const shown = r.paths.filter(p => all || p.successor || p.feasible);
      lines.push(head + ', ' + r.paths.filter(p => p.successor).length + ' successors, FD is ' + r.fd);
      for (const p of shown) lines.push('        via ' + M.ipStr(p.ip) + ' (' + p.metric + '/' + p.rd + '), ' + p.iface);
    }
    for (const s of sums) lines.push('P ' + M.ipStr(s.dest) + '/' + s.mask + ', 1 successors, FD is (summary)', '        via Summary, Null0');
    return ok('EIGRP-IPv4 Topology Table for ' + as + '/ID(' + M.ipStr(E.routerId(dev)) + ')\nCodes: P - Passive, A - Active, U - Update, Q - Query, R - Reply,\n       r - reply Status, s - sia Status\n\n' + lines.join('\n'));
  }
  return null;
}

/* ---------- BGP and policy verification ---------- */
function communityText(dev, v) {
  if (WELL_KNOWN.includes(v) || dev.communityNewFormat) return v;
  const [hi, lo] = v.split(':').map(Number);
  return String(hi * 65536 + lo);
}
function bgpRows(net, devId, dev, rows) {
  const ribCodes = new Map(M.allRoutes(net, devId).map(r => [r.dest + '/' + r.mask, r.proto]));
  const head = 'Status codes: s suppressed, * valid, > best, i - internal, r RIB-failure\nOrigin codes: i - IGP, e - EGP, ? - incomplete\n\n     Network          Next Hop            Metric LocPrf Weight Path';
  const lines = rows.map(p => {
    const k = p.dest + '/' + p.mask, ribFail = p.best && p.src !== 'local' && ribCodes.has(k) && ribCodes.get(k) !== 'bgp';
    const status = (p.suppressed && p.best ? 's' : ribFail ? 'r' : p.valid === false ? ' ' : '*') + (p.best ? '>' : ' ') + (p.src === 'ibgp' ? 'i' : ' ');
    const locPrf = p.src === 'ibgp' || p.localPref !== 100 ? String(p.localPref) : '';
    const path = M.BGP.asPathText(p);
    return ' ' + status + ' ' + (M.ipStr(p.dest) + '/' + p.mask).padEnd(17) + M.ipStr(p.nextHop || 0).padEnd(20) +
      String(p.med || 0).padStart(6) + locPrf.padStart(7) + String(p.weight || 0).padStart(7) + ' ' + (path ? path + ' ' : '') + p.origin;
  });
  return head + '\n' + lines.join('\n');
}
function showBgp(net, devId, dev, q) {
  const listShow = () => {
    if (q === 'ip as-path-access-list' || q.startsWith('ip as-path-access-list ')) {
      const want = q.split(' ')[2];
      const lists = Object.entries(dev.asPathLists || {}).filter(([id]) => !want || id === want);
      return ok(lists.map(([id, l]) => 'AS path access list ' + id + '\n' + l.map(e => '    ' + e.action + ' ' + e.regex).join('\n')).join('\n'));
    }
    if (q === 'ip community-list' || q.startsWith('ip community-list ')) {
      return ok(Object.entries(dev.communityLists || {}).map(([n, l]) => 'Community standard list ' + n + '\n' + l.map(e => '    ' + e.action + ' ' + e.values.map(v => communityText(dev, v)).join(' ')).join('\n')).join('\n'));
    }
    if (q === 'route-map' || q.startsWith('route-map ')) {
      const want = q.split(' ')[1];
      const maps = Object.entries(dev.routeMaps || {}).filter(([n]) => !want || n.toLowerCase() === want);
      if (want && !maps.length) return ok('% route-map ' + want + ' not found');
      return ok(maps.map(([n, l]) => l.map(e => {
        const m = e.match || {}, st = e.set || {};
        const mc = [m.ipAddress && '    ip address (access-lists): ' + m.ipAddress, m.prefixList && '    ip address prefix-lists: ' + m.prefixList, m.asPath && '    as-path (as-path filter): ' + m.asPath, m.community && '    Community (community-list filter): ' + m.community, m.tag != null && '    tag: ' + m.tag].filter(Boolean);
        const sc = [st.nextHop != null && '    ip next-hop ' + M.ipStr(st.nextHop), st.localPref != null && '    local-preference ' + st.localPref, st.weight != null && '    weight ' + st.weight, st.metric != null && '    metric ' + st.metric, st.tag != null && '    tag ' + st.tag,
          st.prepend && '    as-path prepend ' + st.prepend.join(' '), st.community && '    community ' + (st.community.values.map(v => communityText(dev, v)).join(' ') || 'none') + (st.community.additive ? ' additive' : '')].filter(Boolean);
        return 'route-map ' + n + ', ' + e.action + ', sequence ' + e.seq + '\n  Match clauses:\n' + mc.join('\n') + (mc.length ? '\n' : '') + '  Set clauses:\n' + sc.join('\n') + (st.nextHop != null || m.ipAddress ? '\n  Policy routing matches: ' + (e.policyMatches || 0) + ' packets' : '');
      }).join('\n')).join('\n'));
    }
    return null;
  };
  const listed = listShow(); if (listed) return listed;
  if (!/^ip bgp\b/.test(q)) return null;
  if (!dev.bgp || dev.bgp.asn == null) return ok('% BGP not active');
  const rid = M.ipStr(M.BGP.routerId(dev)), table = M.BGP.table(net, devId);
  if (q === 'ip bgp' || q === 'ip bgp ipv4 unicast')
    return ok('BGP table, local router ID is ' + rid + '\n' + bgpRows(net, devId, dev, table));
  if (q === 'ip bgp summary' || q === 'ip bgp ipv4 unicast summary') {
    const sessions = M.bgpSessions(net, devId);
    const rows = sessions.map(s => M.ipStr(s.ip).padEnd(16) + '4' + String(s.remoteAs).padStart(13) + '  ' +
      (s.up ? String(table.filter(p => p.from === s.peer).length) : s.reason));
    return ok('BGP router identifier ' + rid + ', local AS number ' + dev.bgp.asn + '\n\nNeighbor        V           AS  State/PfxRcd\n' + rows.join('\n'));
  }
  const nb = /^ip bgp neighbors?(?: (\d+\.\d+\.\d+\.\d+))?(?: (advertised-routes|received-routes|routes))?$/.exec(q);
  if (nb) {
    const sessions = M.bgpSessions(net, devId).filter(s => !nb[1] || M.ipStr(s.ip) === nb[1]);
    if (nb[1] && !sessions.length) return err('% No such neighbor or address family');
    if (nb[2]) {
      const s = sessions[0];
      if (nb[2] === 'advertised-routes') {
        const rows = M.BGP.advertisedTo(net, devId, s.ip).map(r => Object.assign({ best: true, valid: true, src: 'local', weight: 0, localPref: r.localPref }, r));
        return ok('BGP table, local router ID is ' + rid + '\n' + bgpRows(net, devId, dev, rows) + '\n\nTotal number of prefixes ' + rows.length);
      }
      if (nb[2] === 'received-routes' && !s.localNeighbor.softReconfig) return err('% Inbound soft reconfiguration not enabled on ' + M.ipStr(s.ip));
      const rows = table.filter(p => p.from === s.peer);
      return ok('BGP table, local router ID is ' + rid + '\n' + bgpRows(net, devId, dev, rows) + '\n\nTotal number of prefixes ' + rows.length);
    }
    return ok(sessions.map(s => {
      const n = s.localNeighbor, lines = ['BGP neighbor is ' + M.ipStr(s.ip) + ',  remote AS ' + s.remoteAs + ', ' + (s.type === 'iBGP' ? 'internal' : 'external') + ' link'];
      if (n.description) lines.push(' Description: ' + n.description);
      lines.push('  BGP state = ' + (s.up ? 'Established' : s.reason));
      if (n.updateSource) lines.push('  Update source is ' + n.updateSource);
      if (n.ebgpMultihop) lines.push('  External BGP neighbor may be up to ' + n.ebgpMultihop + ' hops away.');
      if (n.routeReflectorClient) lines.push('  Route-Reflector Client');
      if (n.nextHopSelf) lines.push('  NEXT_HOP is always this router for eBGP paths');
      if (n.sendCommunity) lines.push('  Community attribute sent to this neighbor');
      for (const [k, label] of [['inPrefixList', 'Incoming update prefix filter list is '], ['outPrefixList', 'Outgoing update prefix filter list is '], ['inRouteMap', 'Route map for incoming advertisements is '], ['outRouteMap', 'Route map for outgoing advertisements is '], ['inFilterList', 'Incoming update AS path filter list is '], ['outFilterList', 'Outgoing update AS path filter list is ']])
        if (n[k]) lines.push('  ' + label + n[k]);
      if (s.localIp != null) lines.push('  Local host: ' + M.ipStr(s.localIp) + ', Foreign host: ' + M.ipStr(s.ip));
      return lines.join('\n');
    }).join('\n\n'));
  }
  const pm = /^ip bgp (\d+\.\d+\.\d+\.\d+)(?:\/(\d+)| (\d+\.\d+\.\d+\.\d+))?$/.exec(q);
  if (pm) {
    const a = M.ip(pm[1]), mask = pm[2] != null ? Number(pm[2]) : pm[3] ? maskPrefix(pm[3]) : null;
    const hits = table.filter(p => mask != null ? p.dest === a && p.mask === mask : M.sameNet(a, p.dest, p.mask)).sort((x, y) => y.mask - x.mask);
    if (!hits.length) return ok('% Network not in table');
    const k = hits[0].dest + '/' + hits[0].mask, paths = hits.filter(p => p.dest + '/' + p.mask === k);
    const bestIdx = paths.findIndex(p => p.best) + 1;
    const lines = ['BGP routing table entry for ' + k.replace(/^\d+/, M.ipStr(hits[0].dest)), 'Paths: (' + paths.length + ' available' + (bestIdx ? ', best #' + bestIdx : ', no best path') + ')'];
    for (const p of paths) {
      lines.push('  ' + (M.BGP.asPathText(p) || 'Local') + (p.aggregate ? ', (aggregated by ' + dev.bgp.asn + ' ' + rid + ')' : ''));
      lines.push('    ' + M.ipStr(p.nextHop || 0) + (p.valid === false ? ' (inaccessible)' : '') + (p.src === 'local' ? ' from 0.0.0.0 (' + rid + ')' : ' from ' + M.ipStr(p.fromIp) + ' (' + M.ipStr(p.peerRid || 0) + ')'));
      lines.push('      Origin ' + ({ i: 'IGP', e: 'EGP', '?': 'incomplete' })[p.origin] + ', metric ' + (p.med || 0) + ', localpref ' + p.localPref + ', weight ' + (p.weight || 0) +
        (p.valid === false ? '' : ', valid') + ', ' + (p.src === 'local' ? (p.aggregate ? 'aggregated, local' : 'sourced, local') : p.src === 'ibgp' ? 'internal' : 'external') + (p.atomic && p.aggregate ? ', atomic-aggregate' : '') + (p.best ? ', best' : ''));
      if (p.communities && p.communities.length) lines.push('      Community: ' + p.communities.map(v => communityText(dev, v)).join(' '));
    }
    return ok(lines.join('\n'));
  }
  return null;
}

/* ---------- running-config fragments ---------- */
function runConfigInterface(dev, name, p) {
  const out = [];
  if (p.ripSplitHorizon === false) out.push(' no ip split-horizon');
  if (p.ripPoisonReverse) out.push(' ip rip poison-reverse');
  if (p.kind === 'tunnel') {
    if (p.tunnelSrcIf) out.push(' tunnel source ' + p.tunnelSrcIf); else if (p.tunnelSrc != null) out.push(' tunnel source ' + M.ipStr(p.tunnelSrc));
    if (p.tunnelDest != null) out.push(' tunnel destination ' + M.ipStr(p.tunnelDest));
    if (p.tunnelMode === 'mgre') out.push(' tunnel mode gre multipoint');
    if (p.tunnelKey != null) out.push(' tunnel key ' + p.tunnelKey);
    const n = p.nhrp || {};
    if (n.auth) out.push(' ip nhrp authentication ' + n.auth);
    for (const m of n.maps || []) out.push(' ip nhrp map ' + M.ipStr(m.tunnelIp) + ' ' + M.ipStr(m.nbma));
    for (const m of n.mcast || []) out.push(' ip nhrp map multicast ' + (m === 'dynamic' ? 'dynamic' : M.ipStr(m)));
    if (n.networkId != null) out.push(' ip nhrp network-id ' + n.networkId);
    if (n.holdtime) out.push(' ip nhrp holdtime ' + n.holdtime);
    for (const h of n.nhs || []) out.push(' ip nhrp nhs ' + M.ipStr(h));
    if (n.redirect) out.push(' ip nhrp redirect');
    if (n.shortcut) out.push(' ip nhrp shortcut');
  }
  if (p.ip6 != null) out.push(' ipv6 address ' + p.ip6 + '/' + p.mask6);
  out.push(...runConfigIpv6Interface(p));
  if (p.bandwidth != null) out.push(' bandwidth ' + p.bandwidth);
  if (p.adjustMss != null) out.push(' ip tcp adjust-mss ' + p.adjustMss);
  if (!(dev.eigrp && dev.eigrp.named)) {
    if (p.eigrpNoSplitHorizon) out.push(' no ip split-horizon eigrp ' + p.eigrpNoSplitHorizonAsn);
    if (p.eigrpNoNextHopSelf) out.push(' no ip next-hop-self eigrp ' + p.eigrpNoNextHopSelfAsn);
    if (p.eigrpDelay != null) out.push(' delay ' + p.eigrpDelay);
    for (const sm of p.eigrpSummaries || []) out.push(' ip summary-address eigrp ' + sm.asn + ' ' + M.ipStr(sm.dest) + ' ' + prefixMask(sm.mask));
    if (p.eigrpHello != null) out.push(' ip hello-interval eigrp ' + p.eigrpTimerAsn + ' ' + p.eigrpHello);
    if (p.eigrpHold != null) out.push(' ip hold-time eigrp ' + p.eigrpTimerAsn + ' ' + p.eigrpHold);
    if (p.eigrpAuthMode) out.push(' ip authentication mode eigrp ' + p.eigrpAuthAsn + ' md5');
    if (p.eigrpKeyChain) out.push(' ip authentication key-chain eigrp ' + p.eigrpKeyChainAsn + ' ' + p.eigrpKeyChain);
  } else if (p.eigrpDelay != null) out.push(' delay ' + p.eigrpDelay);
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
  if (p.ospfBfd === true) out.push(' ip ospf bfd'); else if (p.ospfBfd === false) out.push(' ip ospf bfd disable');
  if (p.bfd) out.push(' bfd interval ' + p.bfd.interval + ' min_rx ' + p.bfd.minRx + ' multiplier ' + p.bfd.multiplier);
  if (p.mpls) out.push(' mpls ip');
  out.push(...runConfigQosIface(p), ...runConfigMcastIface(p));
  if (p.noLdpAutoconfig) out.push(' no mpls ldp igp autoconfig');
  if (p.natRole) out.push(' ip nat ' + p.natRole);
  if (p.urpf) out.push(' ip verify unicast source reachable-via ' + p.urpf);
  return out;
}
function runConfigGlobal(dev) {
  const out = [];
  if (dev.ipv6Routing) out.push('ipv6 unicast-routing');
  out.push(...runConfigIpv6Routing(dev));
  for (const [peer, key] of Object.entries(dev.isakmpKeys || {})) out.push('crypto isakmp key ' + key + ' address ' + peer);
  for (const [name] of Object.entries(dev.trustpoints || {})) out.push('!', 'crypto pki trustpoint ' + name, ' enrollment terminal');
  if (dev.bgp && dev.bgp.asn != null) {
    out.push('!', 'router bgp ' + dev.bgp.asn);
    if (dev.bgp.routerId != null) out.push(' bgp router-id ' + M.ipStr(dev.bgp.routerId));
    if (dev.bgp.noDefaultIpv4) out.push(' no bgp default ipv4-unicast');
    out.push(...bgpNeighborLines(dev.bgp.neighbors || [], ' '));
    if (dev.bgp.defaultLocalPref != null) out.push(' bgp default local-preference ' + dev.bgp.defaultLocalPref);
    for (const text of dev.bgp.networks || []) { const n = cidr4(text); if (n) out.push(' network ' + M.ipStr(n.net) + ' mask ' + prefixMask(n.prefix)); }
    for (const ag of dev.bgp.aggregates || []) out.push(' aggregate-address ' + M.ipStr(ag.dest) + ' ' + prefixMask(ag.mask) + (ag.asSet ? ' as-set' : '') + (ag.summaryOnly ? ' summary-only' : ''));
    for (const [src, o] of Object.entries(dev.bgp.redistribute || {})) out.push(' redistribute ' + src + (o.pid != null ? ' ' + o.pid : '') + (o.metric != null ? ' metric ' + o.metric : '') + (o.routeMap ? ' route-map ' + o.routeMap : ''));
    out.push(...runConfigBgpAf(dev));
  }
  for (const [name, ch] of Object.entries(dev.keyChains || {})) {
    out.push('!', 'key chain ' + name);
    for (const [id, k] of Object.entries(ch.keys || {})) { out.push(' key ' + id); if (k.string != null) out.push('  key-string ' + k.string); }
  }
  if (dev.rip) {
    out.push('!', 'router rip', ' version ' + dev.rip.version);
    for (const n of dev.rip.networks || []) out.push(' network ' + M.ipStr(n.address));
    for (const n of dev.rip.passiveInterfaces || []) out.push(' passive-interface ' + n);
    if (!dev.rip.autoSummary) out.push(' no auto-summary');
  }
  if (dev.eigrp) {
    const e = dev.eigrp, mt = m => m.bw + ' ' + m.delay + ' ' + m.reliability + ' ' + m.load + ' ' + m.mtu;
    const stubStr = () => 'eigrp stub' + (e.stub.receiveOnly ? ' receive-only' : ['connected', 'summary', 'static', 'redistributed'].filter(x => e.stub[x]).map(x => ' ' + x).join(''));
    if (e.named) {
      out.push('!', 'router eigrp ' + e.named);
      if (e.asn != null) {
        out.push(' !', ' address-family ipv4 unicast autonomous-system ' + e.asn);
        if (e.routerId != null) out.push('  eigrp router-id ' + M.ipStr(e.routerId));
        if (e.k) out.push('  metric weights 0 ' + e.k.join(' '));
        for (const n of e.networks || []) out.push('  network ' + M.ipStr(n.address) + ' ' + M.ipStr(n.wildcard));
        if (e.stub) out.push('  ' + stubStr());
        if (e.passiveDefault) out.push('  af-interface default', '   passive-interface', '  exit-af-interface');
        for (const [ifn, ipf] of Object.entries(dev.ifaces || {})) {
          const il = [];
          if (e.passiveDefault && (e.activeInterfaces || []).includes(ifn)) il.push('   no passive-interface');
          else if (!e.passiveDefault && (e.passiveInterfaces || []).includes(ifn)) il.push('   passive-interface');
          if (ipf.eigrpAuthMode && ipf.eigrpAuthAsn === e.asn) il.push('   authentication mode md5');
          if (ipf.eigrpKeyChain && ipf.eigrpKeyChainAsn === e.asn) il.push('   authentication key-chain ' + ipf.eigrpKeyChain);
          for (const sm of ipf.eigrpSummaries || []) if (sm.asn === e.asn) il.push('   summary-address ' + M.ipStr(sm.dest) + ' ' + prefixMask(sm.mask));
          if (ipf.eigrpHello != null && ipf.eigrpTimerAsn === e.asn) il.push('   hello-interval ' + ipf.eigrpHello);
          if (ipf.eigrpHold != null && ipf.eigrpTimerAsn === e.asn) il.push('   hold-time ' + ipf.eigrpHold);
          if (ipf.eigrpNoSplitHorizon && ipf.eigrpNoSplitHorizonAsn === e.asn) il.push('   no split-horizon');
          if (ipf.eigrpNoNextHopSelf && ipf.eigrpNoNextHopSelfAsn === e.asn) il.push('   no next-hop-self');
          if (il.length) out.push('  af-interface ' + ifn, ...il, '  exit-af-interface');
        }
        const tl = [];
        if (e.autoSummary) tl.push('   auto-summary');
        if (e.variance) tl.push('   variance ' + e.variance);
        if (e.defaultMetric) tl.push('   default-metric ' + mt(e.defaultMetric));
        for (const [src, opt] of Object.entries(e.redistribute || {})) tl.push('   redistribute ' + src + (opt.pid != null ? ' ' + opt.pid : '') + (opt.metric ? ' metric ' + mt(opt.metric) : '') + (opt.routeMap ? ' route-map ' + opt.routeMap : ''));
        if (e.distanceInternal) tl.push('   distance eigrp ' + e.distanceInternal + ' ' + e.distanceExternal);
        if (tl.length) out.push('  topology base', ...tl, '  exit-af-topology');
        out.push(' exit-address-family');
      }
    } else {
      out.push('!', 'router eigrp ' + e.asn);
      if (e.routerId != null) out.push(' eigrp router-id ' + M.ipStr(e.routerId));
      if (e.k) out.push(' metric weights 0 ' + e.k.join(' '));
      for (const n of e.networks || []) out.push(' network ' + M.ipStr(n.address) + ' ' + M.ipStr(n.wildcard));
      if (e.autoSummary) out.push(' auto-summary');
      if (e.passiveDefault) { out.push(' passive-interface default'); for (const n of e.activeInterfaces || []) out.push(' no passive-interface ' + n); }
      else for (const n of e.passiveInterfaces || []) out.push(' passive-interface ' + n);
      if (e.variance) out.push(' variance ' + e.variance);
      if (e.defaultMetric) out.push(' default-metric ' + mt(e.defaultMetric));
      for (const [src, opt] of Object.entries(e.redistribute || {})) out.push(' redistribute ' + src + (opt.pid != null ? ' ' + opt.pid : '') + (opt.metric ? ' metric ' + mt(opt.metric) : '') + (opt.routeMap ? ' route-map ' + opt.routeMap : ''));
      if (e.distanceInternal) out.push(' distance eigrp ' + e.distanceInternal + ' ' + e.distanceExternal);
      if (e.stub) out.push(' ' + stubStr());
    }
  }
  if (dev.communityNewFormat) out.push('ip bgp-community new-format');
  for (const [id, list] of Object.entries(dev.asPathLists || {})) for (const e of list) out.push('ip as-path access-list ' + id + ' ' + e.action + ' ' + e.regex);
  for (const [name, list] of Object.entries(dev.communityLists || {})) for (const e of list) out.push('ip community-list ' + (/^\d+$/.test(name) ? name : 'standard ' + name) + ' ' + e.action + ' ' + e.values.join(' '));
  for (const [name, list] of Object.entries(dev.routeMaps || {})) for (const e of list) {
    out.push('!', 'route-map ' + name + ' ' + e.action + ' ' + e.seq);
    if (e.description) out.push(' description ' + e.description);
    const m = e.match || {}, st = e.set || {};
    if (m.prefixList) out.push(' match ip address prefix-list ' + m.prefixList);
    if (m.asPath) out.push(' match as-path ' + m.asPath);
    if (m.community) out.push(' match community ' + m.community);
    if (m.ipAddress) out.push(' match ip address ' + m.ipAddress);
    if (m.tag != null) out.push(' match tag ' + m.tag);
    if (st.nextHop != null) out.push(' set ip next-hop ' + M.ipStr(st.nextHop));
    if (st.localPref != null) out.push(' set local-preference ' + st.localPref);
    if (st.weight != null) out.push(' set weight ' + st.weight);
    if (st.metric != null) out.push(' set metric ' + st.metric);
    if (st.tag != null) out.push(' set tag ' + st.tag);
    if (st.prepend) out.push(' set as-path prepend ' + st.prepend.join(' '));
    if (st.community) out.push(' set community ' + (st.community.values.length ? st.community.values.join(' ') : 'none') + (st.community.additive ? ' additive' : ''));
  }
  for (const [name, entries] of Object.entries(dev.bgp && dev.bgp.prefixLists || {}))
    for (const e of entries) out.push('ip prefix-list ' + name + ' seq ' + e.seq + ' ' + e.action + ' ' + M.ipStr(e.dest) + '/' + e.mask + (e.ge != null ? ' ge ' + e.ge : '') + (e.le != null ? ' le ' + e.le : ''));
  for (const [id, entries] of Object.entries(dev.stdAcls || {}))
    for (const e of entries) out.push('access-list ' + id + ' ' + e.action + ' ' + (e.prefix === 0 ? 'any' : e.prefix === 32 ? 'host ' + M.ipStr(e.net) : M.ipStr(e.net) + ' ' + M.ipStr((~((0xffffffff << (32 - e.prefix)) >>> 0)) >>> 0)));
  for (const l of dev.iosNat && dev.iosNat.lists || []) out.push('ip nat inside source list ' + l.acl + ' interface ' + l.oif + ' overload');
  for (const s of dev.iosNat && dev.iosNat.statics || []) out.push('ip nat inside source static ' + s.proto + ' ' + M.ipStr(s.local) + ' ' + s.port + ' interface ' + s.oif + ' ' + s.port);
  for (const [name, p] of Object.entries(dev.ifaces || {})) if (p.kind === 'tunnel' && p.remote) out.push('ip route ' + M.ipStr(p.remote.net) + ' ' + prefixMask(p.remote.prefix) + ' ' + name);
  for (const r of dev.routes6 || []) out.push('ipv6 route ' + (r.prefix === 0 ? '::' : r.dest) + '/' + r.prefix + ' ' + r.via);
  for (const [name, rules] of Object.entries(dev.acls6 || {})) {
    out.push('!', 'ipv6 access-list ' + name);
    for (const r of rules) out.push(' sequence ' + r.seq + ' ' + (r.action === 'deny' ? 'deny' : 'permit') + ' ' + r.proto + ' ' + acl6EndStr(r.src) + ' ' + acl6EndStr(r.dst) + (r.dport != null ? ' eq ' + r.dport : ''));
  }
  return out;
}

module.exports = { ripGlobal, routerRip, mcastPing, runConfigMcastGlobal, mstMode, qosMode, runConfigQos, bgpAfMode, ospfVrfMode, lineMode, debugCommand, runConfigAccess, ipv6RouterMode, ipv6AclMode, erspanMode, eemMode, servicesMode, iosPing, runConfigServices, runConfigSwitching, runConfigSwitchPort, globalConfig, interfaceConfig, routerBgp, routerOspf, routeMapEntry, routerEigrp, routerEigrpNamed, routerEigrpAf, routerEigrpAfIf, routerEigrpAfTopo, keyChainMode, runConfigOspf, loopbackName, pkiTrustpoint, show, runConfigInterface, runConfigGlobal, syncNat, tunnelName };
