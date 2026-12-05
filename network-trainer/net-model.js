// Networking Trainer — M1 engine spike.
// Pure, headless network model + forwarding engine. No DOM, no UI.
// IPs are stored as unsigned 32-bit integers so subnet math is bitwise.

const BFD = require('./net-bfd');

/* ---------- IP / subnet math ---------- */
const ip = s => { const p = String(s).split('.').map(Number); return (((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0); };
const ipStr = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
const maskOf = prefix => (prefix <= 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);
const networkOf = (addr, prefix) => (addr & maskOf(prefix)) >>> 0;
const sameNet = (a, b, prefix) => networkOf(a, prefix) === networkOf(b, prefix);
// parse "10.0.1.0/24" -> { net, prefix }
const cidr = s => { const [a, p] = String(s).split('/'); return { net: networkOf(ip(a), Number(p)), prefix: Number(p) }; };

/* ---------- IPv6 address math (128-bit, via BigInt) ----------
 * Dual-stack basics: a parallel L3 space alongside IPv4. Addresses are stored on
 * interfaces as BigInt in `ip6` with prefix length in `mask6`; static v6 routes
 * live in `dev.routes6`. Forwarding reuses the same L2 engine (l2Domain). */
function ip6(s) {                                  // "2001:db8::1" -> BigInt (null if invalid)
  s = String(s).trim().toLowerCase().split('%')[0];
  if (!/^[0-9a-f:]+$/.test(s) || (s.match(/::/g) || []).length > 1) return null;
  let head, tail;
  if (s.includes('::')) { const parts = s.split('::'); head = parts[0] ? parts[0].split(':') : []; tail = parts[1] ? parts[1].split(':') : []; }
  else { head = s.split(':'); tail = null; }
  let groups;
  if (tail === null) groups = head;
  else { const miss = 8 - head.length - tail.length; if (miss < 0) return null; groups = [...head, ...Array(miss).fill('0'), ...tail]; }
  if (groups.length !== 8) return null;
  let n = 0n;
  for (const g of groups) { if (!/^[0-9a-f]{1,4}$/.test(g)) return null; n = (n << 16n) | BigInt(parseInt(g, 16)); }
  return n;
}
function ip6Str(n) {                               // BigInt -> canonical compressed string
  const groups = [];
  for (let i = 7; i >= 0; i--) groups.push(Number((n >> BigInt(i * 16)) & 0xffffn).toString(16));
  let best = { start: -1, len: 0 }, cur = { start: -1, len: 0 };
  groups.forEach((g, i) => {
    if (g === '0') { if (cur.start < 0) cur = { start: i, len: 0 }; cur.len++; if (cur.len > best.len) best = { ...cur }; }
    else cur = { start: -1, len: 0 };
  });
  if (best.len > 1) { const before = groups.slice(0, best.start).join(':'), after = groups.slice(best.start + best.len).join(':'); return (before + '::' + after).replace(/:::/g, '::') || '::'; }
  return groups.join(':');
}
const mask6 = prefix => prefix <= 0 ? 0n : (((1n << BigInt(prefix)) - 1n) << BigInt(128 - prefix));
const networkOf6 = (addr, prefix) => addr & mask6(prefix);
const sameNet6 = (a, b, prefix) => networkOf6(a, prefix) === networkOf6(b, prefix);
function cidr6(s) { const [a, p] = String(s).split('/'); const addr = ip6(a); if (addr == null) return null; const prefix = Number(p); if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) return null; return { net: networkOf6(addr, prefix), prefix }; }

/* ---------- topology helpers ---------- */
// Is a device interface present and up?
function ifaceUp(net, dev, name) {
  const d = net.devices[dev]; const f = d && d.ifaces && d.ifaces[name];
  return !!(f && f.up !== false && f.errDisabled !== true);
}
// The interface on the other end of the link from (dev, name), if the link and both ends are up.
function neighbor(net, dev, name) {
  for (const l of net.links) {
    if (l.up === false) continue;
    const match = (l.a[0] === dev && l.a[1] === name) ? l.b
      : (l.b[0] === dev && l.b[1] === name) ? l.a : null;
    if (match && ifaceUp(net, dev, name) && ifaceUp(net, match[0], match[1])) return match.slice();
  }
  return null;
}
// All host/router interfaces in the same L2 broadcast domain as (startDev, startIface).
// Switches are transparent (we expand to their other ports in the same VLAN);
// hosts and routers are endpoints (we don't forward through them at L2).
function switchAccessVlan(port) { return Number(port.accessVlan ?? port.vlan ?? 1); }
function switchNativeVlan(port) { return Number(port.nativeVlan ?? 1); }
function switchPortAllowsVlan(port, vlan) {
  if (port.routed || port.kind === 'svi' || port.kind === 'loopback') return false;
  if (port.mode === 'trunk') return !Array.isArray(port.allowedVlans) || port.allowedVlans.includes(vlan);
  return switchAccessVlan(port) === vlan;
}
function switchVlanExists(dev, vlan) { return !Array.isArray(dev.vlans) || dev.vlans.includes(vlan); }
function switchIngressVlan(port, taggedVlan) {
  if (port.mode === 'trunk') {
    const vlan = taggedVlan == null ? switchNativeVlan(port) : taggedVlan;
    return switchPortAllowsVlan(port, vlan) ? vlan : null;
  }
  const vlan = switchAccessVlan(port);
  return taggedVlan == null ? vlan : null;
}
// Deterministic per-VLAN spanning tree (802.1D election). Lowest bridge ID
// (priority, then device ID in place of the MAC) is root; each switch's root
// port has the lowest root path cost, then sender bridge ID, sender port ID
// (port priority, port number) and own port ID; on each link the end with the
// superior BPDU is designated and the other end, if not a root port, blocks.
// Not modelled: timers, convergence, BPDU ageing.
// MST: VLANs map to instances (unmapped VLANs are instance 0, the IST).
const isMst = dev => !!dev && (dev.stp || {}).mode === 'mst';
function mstInstanceOf(dev, vlan) {
  const map = ((dev.mst || {}).instances) || {};
  for (const [inst, vlans] of Object.entries(map)) if (vlans.includes(vlan)) return Number(inst);
  return 0;
}
// Switches agree on a region when name, revision and the VLAN map match.
const mstRegionKey = dev => { const m = dev.mst || {}; return JSON.stringify([m.name || '', m.revision || 0, Object.keys(m.instances || {}).sort().map(k => [k, (m.instances[k] || []).slice().sort((a, b) => a - b)])]); };
function stpPriority(dev, vlan, cist) {
  if (isMst(dev)) { const pr = (dev.mst || {}).priorities || {}; const inst = cist ? 0 : mstInstanceOf(dev, vlan); return Number(pr[inst] ?? 32768); }
  const perVlan = dev.stpPriorities || {};
  return Number(perVlan[vlan] ?? dev.stpPriority ?? 32768);
}
// Within one connected component: per-instance priorities only when every
// switch is MST in the same region; otherwise MST switches use the CIST.
function componentPriorities(net, vlan, ids) {
  const devs = ids.map(id => net.devices[id]), oneRegion = devs.every(isMst) && new Set(devs.map(mstRegionKey)).size === 1;
  return Object.fromEntries(ids.map(id => [id, stpPriority(net.devices[id], vlan, isMst(net.devices[id]) && !oneRegion)]));
}
function bridgeCompare(net, vlan, a, b, prio) {
  const pa = prio ? prio[a] : stpPriority(net.devices[a], vlan), pb = prio ? prio[b] : stpPriority(net.devices[b], vlan);
  return pa - pb || String(a).localeCompare(String(b));
}
// Port cost: a configured cost (per VLAN, per MST instance or for the port),
// else the default for the port speed (Mbit/s, default 1000): the short
// method (PVST default) or the long method (MST always, or
// spanning-tree pathcost method long). A bundle's speed is the sum of its
// live members.
// Short-method values for 2-9 Gbit/s bundles are an approximation (3).
const STP_SHORT = [[10000, 2], [2000, 3], [1000, 4], [100, 19], [10, 100]];
function stpDefaultCost(speed, long) {
  if (long) return Math.max(1, Math.round(20000000 / speed));
  for (const [s, c] of STP_SHORT) if (speed >= s) return c;
  return 100;
}
function stpPortSpeed(net, devId, port) {
  const dev = net.devices[devId], p = dev.ifaces[port];
  if (p.channelGroup == null) return Number(p.speed) || 1000;
  const live = Object.entries(dev.ifaces).filter(([n, x]) => x.channelGroup === p.channelGroup && x.up !== false && ifaceUp(net, devId, n));
  return live.reduce((n, [, x]) => n + (Number(x.speed) || 1000), 0) || 1000;
}
function stpPortCost(net, devId, port, vlan, region) {
  const dev = net.devices[devId], p = dev.ifaces[port], mst = isMst(dev), inst = mst ? (region ? mstInstanceOf(dev, vlan) : 0) : null;
  if (mst && p.mstCost && p.mstCost[inst] != null) return p.mstCost[inst];
  if (!mst && p.stpVlanCost && p.stpVlanCost[vlan] != null) return p.stpVlanCost[vlan];
  if (p.stpCost != null) return p.stpCost;
  return stpDefaultCost(stpPortSpeed(net, devId, port), mst || (dev.stp || {}).pathcost === 'long');
}
function stpPortPriority(dev, port, vlan, region) {
  const p = dev.ifaces[port], mst = isMst(dev), inst = mst ? (region ? mstInstanceOf(dev, vlan) : 0) : null;
  if (mst && p.mstPortPriority && p.mstPortPriority[inst] != null) return p.mstPortPriority[inst];
  if (!mst && p.stpVlanPortPriority && p.stpVlanPortPriority[vlan] != null) return p.stpVlanPortPriority[vlan];
  return p.stpPortPriority != null ? p.stpPortPriority : 128;
}
const stpPortNumber = (dev, port) => Object.keys(dev.ifaces).indexOf(port) + 1;
/* ---------- LACP / EtherChannel link aggregation ----------
 * Member ports carry `channelGroup`. A bundle between two switches contributes a
 * single logical link: its deterministic active member link forwards, standby
 * members are skipped by STP and L2 traversal — so no member is ever STP-blocked
 * (the win over two independent links), there is no loop, and the bundle survives
 * the loss of any member. Bandwidth aggregation is conceptual (no bandwidth model). */
function linkKey(l) { return [l.a[0] + '/' + l.a[1], l.b[0] + '/' + l.b[1]].sort().join('|'); }
function linkOf(net, devId, portName) {
  return (net.links || []).find(l => (l.a[0] === devId && l.a[1] === portName) || (l.b[0] === devId && l.b[1] === portName)) || null;
}
function bundleLinksBetween(net, aId, bId) {
  return (net.links || []).filter(l => {
    const between = (l.a[0] === aId && l.b[0] === bId) || (l.a[0] === bId && l.b[0] === aId);
    if (!between) return false;
    const pa = net.devices[l.a[0]].ifaces[l.a[1]], pb = net.devices[l.b[0]].ifaces[l.b[1]];
    return pa && pb && pa.channelGroup != null && pb.channelGroup != null;
  });
}
// The single forwarding member link of the bundle between two switches (stable
// regardless of which side asks), or null if every member is down.
function activeBundleLink(net, aId, bId) {
  const live = bundleLinksBetween(net, aId, bId).filter(l =>
    l.up !== false && ifaceUp(net, l.a[0], l.a[1]) && ifaceUp(net, l.b[0], l.b[1]));
  if (!live.length) return null;
  return live.slice().sort((p, q) => linkKey(p).localeCompare(linkKey(q)))[0];
}
// Is this port usable for forwarding? A non-bundled port always is; a bundle
// member is only usable when it is its bundle's active member link.
function portForwards(net, devId, portName) {
  const port = net.devices[devId] && net.devices[devId].ifaces[portName];
  if (!port || port.channelGroup == null) return true;
  const link = linkOf(net, devId, portName); if (!link) return false;
  const peer = (link.a[0] === devId && link.a[1] === portName) ? link.b[0] : link.a[0];
  const active = activeBundleLink(net, devId, peer);
  return !!active && linkKey(active) === linkKey(link);
}
// Status of a port-channel group on a switch: its members, which peer it bonds
// to, and whether the bundle is up (a peer that also bundles these links, with
// at least one member live on both ends).
function etherChannelStatus(net, devId, group) {
  const dev = net.devices[devId]; if (!dev) return null;
  const members = Object.keys(dev.ifaces || {}).filter(p => dev.ifaces[p].channelGroup === group);
  if (!members.length) return null;
  let peer = null;
  for (const p of members) { const l = linkOf(net, devId, p); if (l) { peer = l.a[0] === devId ? l.b[0] : l.a[0]; break; } }
  const active = peer ? activeBundleLink(net, devId, peer) : null;
  const memberInfo = members.map(p => ({ port: p, up: ifaceUp(net, devId, p), active: !!active && (() => { const l = linkOf(net, devId, p); return l && linkKey(l) === linkKey(active); })() }));
  return { group, peer, members: memberInfo, up: !!active, bundled: members.length };
}
// Root guard: a guarded port that would become a root port (a superior BPDU
// arrived on it) is put in the root-inconsistent blocking state, and the tree
// is computed without that link.
function spanningTree(net, vlan = 1) {
  const excluded = [];
  let result = stpCompute(net, vlan, excluded);
  for (let i = 0; i < 8; i++) {
    const add = [];
    for (const [id, sw] of Object.entries(result.switches)) for (const [port, st] of Object.entries(sw.ports)) {
      const p = net.devices[id].ifaces[port];
      if (st.role === 'root' && p && p.guardRoot) add.push({ id, port, neighbor: st.neighbor, peerPort: st.peerPort });
    }
    if (!add.length) break;
    excluded.push(...add);
    result = stpCompute(net, vlan, excluded);
  }
  for (const x of excluded) if (result.switches[x.id]) result.switches[x.id].ports[x.port] = { role: 'root-inconsistent', state: 'blocking', neighbor: x.neighbor, peerPort: x.peerPort };
  return result;
}
function stpCompute(net, vlan, excluded) {
  const ids = Object.keys(net.devices).filter(id => net.devices[id].kind === 'switch' && switchVlanExists(net.devices[id], vlan)).sort();
  const edges = [];
  for (const l of net.links || []) {
    if (l.up === false) continue;
    const [a, ap] = l.a, [b, bp] = l.b, da = net.devices[a], db = net.devices[b];
    if (!da || !db || da.kind !== 'switch' || db.kind !== 'switch') continue;
    const pa = da.ifaces[ap], pb = db.ifaces[bp];
    if (!pa || !pb || pa.up === false || pb.up === false || pa.routed || pb.routed || pa.errDisabled || pb.errDisabled) continue;
    if (excluded.some(x => (x.id === a && x.port === ap) || (x.id === b && x.port === bp))) continue;
    // LACP: a bundle is one logical edge — only its active member link is an STP
    // edge, so standby members are neither forwarding-duplicated nor blocked.
    if (pa.channelGroup != null && pb.channelGroup != null) {
      const active = activeBundleLink(net, a, b);
      if (!active || linkKey(active) !== linkKey(l)) continue;
    }
    if (!switchVlanExists(da, vlan) || !switchVlanExists(db, vlan)
        || !switchPortAllowsVlan(pa, vlan) || !switchPortAllowsVlan(pb, vlan)) continue;
    const aWire = pa.mode === 'trunk' && vlan !== switchNativeVlan(pa) ? vlan : null;
    const bWire = pb.mode === 'trunk' && vlan !== switchNativeVlan(pb) ? vlan : null;
    if (switchIngressVlan(pb, aWire) !== vlan || switchIngressVlan(pa, bWire) !== vlan) continue;
    edges.push({ a, ap, b, bp });
  }
  const adj = Object.fromEntries(ids.map(id => [id, []]));
  edges.forEach((e, index) => {
    adj[e.a].push({ id: e.b, port: e.ap, peerPort: e.bp, index });
    adj[e.b].push({ id: e.a, port: e.bp, peerPort: e.ap, index });
  });
  for (const id of ids) adj[id].sort((x,y) => String(x.id).localeCompare(String(y.id)) || x.port.localeCompare(y.port));
  const info = Object.fromEntries(ids.map(id => [id, {
    root: null, distance: Infinity, cost: Infinity, rootPort: null, priority: stpPriority(net.devices[id], vlan), ports: {}
  }]));
  const visited = new Set();
  for (const start of ids) {
    if (visited.has(start)) continue;
    const component = [], queue = [start]; visited.add(start);
    while (queue.length) {
      const id = queue.shift(); component.push(id);
      for (const e of adj[id]) if (!visited.has(e.id)) { visited.add(e.id); queue.push(e.id); }
    }
    const prio = componentPriorities(net, vlan, component);
    const region = component.every(x => isMst(net.devices[x])) && new Set(component.map(x => mstRegionKey(net.devices[x]))).size === 1;
    for (const id of component) { info[id].priority = prio[id]; info[id].prio = prio; info[id].region = region; }
    const root = component.slice().sort((a,b)=>bridgeCompare(net,vlan,a,b,prio))[0];
    // Root path cost: Dijkstra over port costs (the cost of the port that receives the BPDU).
    const cost = { [root]: 0 }, hops = { [root]: 0 }, done = new Set();
    for (;;) {
      let cur = null;
      for (const id of component) if (!done.has(id) && cost[id] != null && (cur == null || cost[id] < cost[cur] || (cost[id] === cost[cur] && bridgeCompare(net, vlan, id, cur, prio) < 0))) cur = id;
      if (cur == null) break;
      done.add(cur);
      for (const e of adj[cur]) {
        const c = cost[cur] + stpPortCost(net, e.id, e.peerPort, vlan, region);
        if (cost[e.id] == null || c < cost[e.id]) { cost[e.id] = c; hops[e.id] = hops[cur] + 1; }
      }
    }
    const portId = (id, port) => [stpPortPriority(net.devices[id], port, vlan, region), stpPortNumber(net.devices[id], port)];
    const vcmp = (x, y) => { for (let i = 0; i < x.length; i++) { const d = typeof x[i] === 'string' ? x[i].localeCompare(y[i]) : x[i] - y[i]; if (d) return d; } return 0; };
    // Root port: lowest (root path cost, sender bridge ID, sender port ID, own port ID).
    for (const id of component) {
      info[id].root = root; info[id].cost = cost[id]; info[id].distance = hops[id];
      if (id === root) continue;
      let best = null;
      for (const e of adj[id]) {
        const v = [cost[e.id] + stpPortCost(net, id, e.port, vlan, region), prio[e.id], e.id, ...portId(e.id, e.peerPort), ...portId(id, e.port)];
        if (!best || vcmp(v, best.v) < 0) best = { v, e };
      }
      info[id].rootPort = best && best.e.port;
    }
  }
  // Designated port per link: the end whose BPDU is superior (root path cost, bridge ID, port ID).
  for (const e of edges) {
    const ia = info[e.a], ib = info[e.b], pa = ia.prio || {}, pr = (id, port) => [stpPortPriority(net.devices[id], port, vlan, ia.region), stpPortNumber(net.devices[id], port)];
    const va = [ia.cost, pa[e.a], e.a, ...pr(e.a, e.ap)], vb = [ib.cost, pa[e.b], e.b, ...pr(e.b, e.bp)];
    let aDesig = false;
    for (let i = 0; i < va.length; i++) { const d = typeof va[i] === 'string' ? va[i].localeCompare(vb[i]) : va[i] - vb[i]; if (d) { aDesig = d < 0; break; } }
    const role = (id, port, desig) => desig ? 'designated' : info[id].rootPort === port ? 'root' : 'alternate';
    const ra = role(e.a, e.ap, aDesig), rb = role(e.b, e.bp, !aDesig);
    const cA = stpPortCost(net, e.a, e.ap, vlan, ia.region), cB = stpPortCost(net, e.b, e.bp, vlan, ib.region);
    info[e.a].ports[e.ap] = { role: ra, state: ra === 'alternate' ? 'blocking' : 'forwarding', neighbor: e.b, peerPort: e.bp, cost: cA, prio: pr(e.a, e.ap)[0], num: pr(e.a, e.ap)[1] };
    info[e.b].ports[e.bp] = { role: rb, state: rb === 'alternate' ? 'blocking' : 'forwarding', neighbor: e.a, peerPort: e.ap, cost: cB, prio: pr(e.b, e.bp)[0], num: pr(e.b, e.bp)[1] };
  }
  for (const id of ids) {
    for (const [port, p] of Object.entries(net.devices[id].ifaces || {})) {
      if (!info[id].ports[port]) info[id].ports[port] = { role: 'designated', state: p.up === false ? 'down' : 'forwarding', neighbor: null, peerPort: null };
    }
  }
  return { vlan, switches: info };
}
function stableMac(devId, ifaceName, dev, iface) {
  const known = iface.mac || dev.mac;
  if (known) return String(known).toLowerCase();
  let h = 2166136261;
  for (const ch of String(devId) + '/' + String(ifaceName)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const bytes = [2, (h >>> 24) & 255, (h >>> 16) & 255, (h >>> 8) & 255, h & 255, (h >>> 4) & 255];
  return bytes.map(x => x.toString(16).padStart(2,'0')).join(':');
}
function learnMacOnSegment(net, devId, ifaceName) {
  const dev = net.devices[devId], iface = dev && dev.ifaces[ifaceName];
  if (!dev || dev.kind === 'switch' || !iface || iface.up === false) return;
  const first = neighbor(net, devId, ifaceName);
  if (!first) return;
  const [firstSwitch, firstPort] = first, sw = net.devices[firstSwitch];
  if (!sw || sw.kind !== 'switch') return;
  const vlan = switchIngressVlan(sw.ifaces[firstPort], null);
  if (vlan == null || !switchVlanExists(sw, vlan)) return;
  const mac = stableMac(devId, ifaceName, dev, iface);
  const stp = spanningTree(net, vlan), visited = new Set(), queue = [[firstSwitch, firstPort]];
  while (queue.length) {
    const [swId, ingress] = queue.shift(), key = swId + '|' + ingress;
    if (visited.has(key)) continue; visited.add(key);
    const current = net.devices[swId], state = stp.switches[swId];
    if (!current || !state || (state.ports[ingress] && state.ports[ingress].state === 'blocking')) continue;
    const ingressPort = current.ifaces[ingress], security = ingressPort && ingressPort.portSecurity;
    if (security && security.enabled) {
      security.secureMacs = security.secureMacs || [];
      security.stickyMacs = security.stickyMacs || [];
      if (!security.secureMacs.includes(mac)) {
        const maximum = Number(security.maximum || 1);
        if (security.secureMacs.length >= maximum) {
          security.violations = Number(security.violations || 0) + 1;
          if ((security.violation || 'shutdown') === 'shutdown') { ingressPort.errDisabled = true; ingressPort.errReason = 'psecure-violation'; }
          return false;
        }
        security.secureMacs.push(mac);
        if (security.sticky) security.stickyMacs.push(mac);
      }
    }
    net.macTables = net.macTables || {};
    net.macTables[swId] = net.macTables[swId] || {};
    net.macTables[swId][vlan] = net.macTables[swId][vlan] || {};
    net.macTables[swId][vlan][mac] = { vlan, mac, port: ingress, device: devId, iface: ifaceName, type: 'dynamic' };
    for (const port of Object.keys(current.ifaces).sort()) {
      const p = current.ifaces[port];
      if (port === ingress || p.up === false || !switchPortAllowsVlan(p, vlan)
          || (state.ports[port] && state.ports[port].state === 'blocking')) continue;
      const nb = neighbor(net, swId, port); if (!nb) continue;
      const [nextId, nextPort] = nb, next = net.devices[nextId];
      if (!next || next.kind !== 'switch' || next.ifaces[nextPort].up === false) continue;
      const nextState = stp.switches[nextId];
      if (!nextState || (nextState.ports[nextPort] && nextState.ports[nextPort].state === 'blocking')) continue;
      const wireVlan = p.mode === 'trunk' && vlan !== switchNativeVlan(p) ? vlan : null;
      if (switchIngressVlan(next.ifaces[nextPort], wireVlan) !== vlan || !switchVlanExists(next, vlan)) continue;
      queue.push([nextId, nextPort]);
    }
  }
  return true;
}
function switchMacTable(net, switchId, vlan) {
  const table = net.macTables && net.macTables[switchId];
  if (!table) return [];
  const vlans = vlan == null ? Object.keys(table).map(Number) : [Number(vlan)];
  const entries = [];
  for (const vid of vlans) {
    for (const entry of Object.values(table[vid] || {})) {
      const sw = net.devices[switchId], port = sw && sw.ifaces[entry.port];
      const state = spanningTree(net, vid).switches[switchId];
      if (!port || port.up === false || !switchVlanExists(sw, vid) || (state && state.ports[entry.port] && state.ports[entry.port].state === 'blocking')) continue;
      if (port.mode === 'trunk' ? !switchPortAllowsVlan(port, vid) : switchAccessVlan(port) !== vid) continue;
      entries.push({ ...entry });
    }
  }
  return entries.sort((a,b)=>a.vlan-b.vlan || a.mac.localeCompare(b.mac));
}
// A switch virtual interface (interface vlan N) is up only when it is not shut
// down, its VLAN exists and at least one connected port carries that VLAN
// (IOS "autostate").
function sviUp(net, devId, name) {
  const dev = net.devices[devId], p = dev && dev.ifaces[name];
  if (!p || p.kind !== 'svi' || p.up === false || !switchVlanExists(dev, p.vlan)) return false;
  return Object.keys(dev.ifaces).some(n => n !== name && ifaceUp(net, devId, n) && switchPortAllowsVlan(dev.ifaces[n], p.vlan) && !!neighbor(net, devId, n));
}
function sviFor(dev, vlan) { const n = 'Vlan' + vlan, p = dev.ifaces && dev.ifaces[n]; return p && p.kind === 'svi' ? n : null; }
function l2Domain(net, startDev, startIface) {
  const endpoints = [], seen = new Set();
  const sDev = net.devices[startDev], sPort = sDev && sDev.ifaces && sDev.ifaces[startIface];
  if (sPort && sPort.kind === 'tunnel') return tunnelPeers(net, startDev, startIface, 'data');
  let stack;
  if (sPort && sPort.kind === 'svi') {
    if (!sviUp(net, startDev, startIface)) return endpoints;
    stack = [[startDev, null, sPort.vlan]];
  } else {
    const first = neighbor(net, startDev, startIface);
    if (!first) return endpoints;
    const [fd, fi] = first, firstDev = net.devices[fd];
    if (!firstDev || firstDev.kind !== 'switch') return [first];
    const firstPort = firstDev.ifaces[fi];
    if (firstPort && firstPort.routed) return [first];
    const firstVlan = firstPort && switchIngressVlan(firstPort, null);
    if (firstVlan == null || !switchVlanExists(firstDev, firstVlan)) return endpoints;
    stack = [[fd, fi, firstVlan]];
  }
  while (stack.length) {
    const [d, i, vlan] = stack.pop(), key = d + '|' + i + '|' + vlan;
    if (seen.has(key)) continue; seen.add(key);
    const dev = net.devices[d]; if (!dev || dev.kind !== 'switch' || !switchVlanExists(dev, vlan)) continue;
    const svi = sviFor(dev, vlan);
    if (svi && !(d === startDev && svi === startIface) && sviUp(net, d, svi) && !endpoints.some(([a, b]) => a === d && b === svi)) endpoints.push([d, svi]);
    const stp = spanningTree(net, vlan).switches[d];
    for (const p in dev.ifaces) {
      const port = dev.ifaces[p];
      if (p === i || port.up === false || port.errDisabled || !switchPortAllowsVlan(port, vlan) || (stp && stp.ports[p] && stp.ports[p].state === 'blocking')) continue;
      if (port.channelGroup != null && !portForwards(net, d, p)) continue;   // LACP: skip standby bundle members
      const nb = neighbor(net, d, p); if (!nb) continue;
      const [nd, ni] = nb, next = net.devices[nd];
      if (!next) continue;
      if (next.kind === 'switch' && next.ifaces[ni] && next.ifaces[ni].routed) {
        if ((port.mode !== 'trunk' || switchNativeVlan(port) === vlan) && !endpoints.some(([a, b]) => a === nd && b === ni)) endpoints.push([nd, ni]);
      } else if (next.kind === 'switch') {
        const ingress = next.ifaces[ni], nextStp = spanningTree(net, vlan).switches[nd];
        if (nextStp && nextStp.ports[ni] && nextStp.ports[ni].state === 'blocking') continue;
        const wireVlan = port.mode === 'trunk' && vlan !== switchNativeVlan(port) ? vlan : null;
        const mapped = ingress && switchIngressVlan(ingress, wireVlan);
        if (mapped != null && switchVlanExists(next, mapped)) stack.push([nd, ni, mapped]);
      } else if (port.mode !== 'trunk' || switchNativeVlan(port) === vlan) {
        endpoints.push([nd, ni]);
      }
    }
  }
  return endpoints;
}


/* ---------- GRE and DMVPN overlays ---------- */
// A tunnel interface with an address behaves like a segment whose members are
// the tunnel endpoints it can reach. Point-to-point GRE: the configured peer.
// mGRE (DMVPN): the hub and its NHRP-registered spokes; routing protocols
// (plane 'control') only reach peers multicast is mapped to, while traffic
// (plane 'data') can also go spoke to spoke when both spokes run mGRE.
// Underlay reachability is computed without any overlay, so a tunnel never
// depends on routes learned through itself.
let TUNNEL_PROBING = false;
function underlayOk(net, devId, src, dst) {
  if (TUNNEL_PROBING) return false;
  TUNNEL_PROBING = true;
  try { return forward(net, devId, { src, dst, proto: 'gre' }, { noTunnel: true }).ok; } finally { TUNNEL_PROBING = false; }
}
const nhrpOf = t => t.nhrp || {};
const sameAuth = (a, b) => (nhrpOf(a).auth || null) === (nhrpOf(b).auth || null) && (a.tunnelKey || null) === (b.tunnelKey || null);
// Does spoke tunnel s register with hub tunnel h?
function registers(s, h) {
  const n = nhrpOf(s);
  if (n.networkId == null || nhrpOf(h).networkId == null || h.ip == null || !(n.nhs || []).includes(h.ip)) return false;
  const nbma = s.tunnelMode === 'mgre' ? ((n.maps || []).find(m => m.tunnelIp === h.ip) || {}).nbma : s.tunnelDest;
  return nbma != null && nbma === h.tunnelSrc && sameAuth(s, h);
}
const mcastTo = (t, peer, peerIsSpoke) => t.tunnelMode !== 'mgre' || (nhrpOf(t).mcast || []).some(x => x === peer.tunnelSrc || (x === 'dynamic' && peerIsSpoke));
function tunnelPeers(net, devId, tn, plane) {
  if (TUNNEL_PROBING) return [];
  const dev = net.devices[devId], t = dev.ifaces[tn];
  if (!t || t.up === false || t.ip == null || t.tunnelSrc == null) return [];
  const out = [], all = [];
  for (const [id, d] of Object.entries(net.devices)) for (const [n, q] of Object.entries(d.ifaces || {}))
    if (id !== devId && q.kind === 'tunnel' && q.up !== false && q.ip != null && q.tunnelSrc != null && sameNet(q.ip, t.ip, t.mask)) all.push([id, n, q]);
  if (t.tunnelMode !== 'mgre' && !nhrpOf(t).nhs) {
    // classic point-to-point GRE
    for (const [id, n, q] of all) if (q.tunnelMode !== 'mgre' && q.tunnelSrc === t.tunnelDest && q.tunnelDest === t.tunnelSrc && (q.tunnelKey || null) === (t.tunnelKey || null) && underlayOk(net, devId, t.tunnelSrc, q.tunnelSrc)) out.push([id, n]);
    return out;
  }
  if (nhrpOf(t).networkId == null) return [];
  const iAmHubOf = q => registers(q, t), iAmSpokeOf = q => registers(t, q);
  for (const [id, n, q] of all) {
    if (nhrpOf(q).networkId == null || !sameAuth(t, q)) continue;
    let rel = iAmSpokeOf(q) ? 'hub' : iAmHubOf(q) ? 'spoke' : null;
    if (!rel && plane === 'data' && t.tunnelMode === 'mgre' && q.tunnelMode === 'mgre') {
      // spoke to spoke: both registered with a common hub
      const hub = all.find(([, , h]) => registers(t, h) && registers(q, h));
      if (hub) rel = 'peer-spoke';
    }
    if (!rel || !underlayOk(net, devId, t.tunnelSrc, q.tunnelSrc)) continue;
    if (plane === 'control') {
      if (rel === 'peer-spoke') continue;
      if (!mcastTo(t, q, rel === 'spoke') || !mcastTo(q, t, rel === 'hub')) continue;
    }
    out.push([id, n]);
  }
  return out;
}
// Phase 3: a spoke with ip nhrp shortcut, routing to the hub that has ip nhrp
// redirect, sends traffic straight to the spoke that owns the destination.
function nhrpShortcut(net, devId, eg, targetIp, dst) {
  const t = net.devices[devId].ifaces[eg];
  if (!t || t.kind !== 'tunnel' || !nhrpOf(t).shortcut) return null;
  const hub = tunnelPeers(net, devId, eg, 'data').map(([d, n]) => [d, n, net.devices[d].ifaces[n]]).find(([, , q]) => q.ip === targetIp && nhrpOf(q).redirect);
  if (!hub) return null;
  for (const [d, n] of tunnelPeers(net, devId, eg, 'data')) {
    const q = net.devices[d].ifaces[n];
    if (q.ip === targetIp || q.tunnelMode !== 'mgre') continue;
    if (directIface(net.devices[d], dst)) return q.ip;
  }
  return null;
}
// Routing protocols see a tunnel's control-plane peers.
function ctlDomain(net, devId, iface) {
  const p = net.devices[devId] && net.devices[devId].ifaces[iface];
  return p && p.kind === 'tunnel' ? tunnelPeers(net, devId, iface, 'control') : l2Domain(net, devId, iface);
}
function nhrpTable(net, devId, tn) {
  const t = net.devices[devId].ifaces[tn], rows = [];
  for (const [d, n] of tunnelPeers(net, devId, tn, 'data')) {
    const q = net.devices[d].ifaces[n];
    rows.push({ dev: d, tunnelIp: q.ip, nbma: q.tunnelSrc, type: registers(t, q) ? 'static' : registers(q, t) ? 'dynamic' : 'dynamic', role: registers(t, q) ? 'hub' : registers(q, t) ? 'spoke' : 'spoke-spoke' });
  }
  return rows;
}

/* ---------- switch control plane: DTP, BPDU guard, errdisable recovery ---------- */
// The admin mode of a port as DTP sees it.
function dtpAdmin(port) {
  if (port.dtp) return port.dtp;                                   // 'auto' | 'desirable'
  if (port.mode === 'trunk') return port.nonegotiate ? 'trunk-nonegotiate' : 'trunk';
  return 'access';
}
function portfastOn(dev, port) {
  if (port.portfast === false) return false;
  return !!port.portfast || (!!(dev.stp && dev.stp.portfastDefault) && port.mode !== 'trunk' && !port.dtp);
}
function bpduGuardOn(dev, port) {
  if (port.bpduGuard != null) return port.bpduGuard;
  return !!(dev.stp && dev.stp.bpduGuardDefault) && portfastOn(dev, port);
}
// Recompute negotiated trunking and err-disable BPDU-guard ports. Idempotent.
function syncSwitchState(net) {
  for (const [id, dev] of Object.entries(net.devices)) {
    if (dev.kind !== 'switch') continue;
    for (const [pn, p] of Object.entries(dev.ifaces || {})) {
      if (p.routed || p.kind === 'svi' || p.kind === 'loopback') continue;
      const link = (net.links || []).find(l => l.up !== false && ((l.a[0] === id && l.a[1] === pn) || (l.b[0] === id && l.b[1] === pn)));
      const far = link ? (link.a[0] === id && link.a[1] === pn ? link.b : link.a) : null;
      const fdev = far && net.devices[far[0]], fport = fdev && fdev.ifaces[far[1]];
      const peerSwitch = !!(fdev && fdev.kind === 'switch' && fport && !fport.routed && fport.up !== false);
      if (p.dtp) {
        const peer = peerSwitch ? dtpAdmin(fport) : 'none';
        const trunk = p.dtp === 'desirable' ? ['trunk', 'desirable', 'auto'].includes(peer) : ['trunk', 'desirable'].includes(peer);
        p.mode = trunk ? 'trunk' : 'access';
      }
      if (p.up !== false && !p.errDisabled && peerSwitch && bpduGuardOn(dev, p)) { p.errDisabled = true; p.errReason = 'bpduguard'; }
      // errdisable recovery: with the cause enabled, a port whose condition has cleared comes back.
      const causes = (dev.errdisableRecovery && dev.errdisableRecovery.causes) || [];
      if (p.errDisabled && p.errReason && (causes.includes(p.errReason) || causes.includes('all'))) {
        const stillBad = p.errReason === 'bpduguard' ? (peerSwitch && bpduGuardOn(dev, p)) : false;
        if (!stillBad) { p.errDisabled = false; delete p.errReason; p.recovered = (p.recovered || 0) + 1; }
      }
    }
  }
}
// CDP / LLDP neighbors: directly cabled IOS routers and switches with the protocol enabled on both ends.
function discoveryNeighbors(net, devId, proto) {
  const dev = net.devices[devId], out = [];
  const iosGear = d => !!d && (d.kind === 'router' || d.kind === 'switch' || (d.kind === 'firewall' && d.firewallOS === 'ios')) && !d.brand;
  const on = (d, p) => proto === 'cdp' ? d.cdp !== false && p.cdp !== false : d.lldp === true && p.lldpTransmit !== false && p.lldpReceive !== false;
  if (!iosGear(dev)) return out;
  for (const [pn, p] of Object.entries(dev.ifaces || {})) {
    if (!on(dev, p)) continue;
    const nb = neighbor(net, devId, pn); if (!nb) continue;
    const fdev = net.devices[nb[0]], fp = fdev.ifaces[nb[1]];
    if (!iosGear(fdev) || !on(fdev, fp)) continue;
    const addr = fp.ip != null ? fp.ip : (Object.values(fdev.ifaces).find(x => x.kind === 'svi' && x.ip != null) || {}).ip;
    out.push({ local: pn, id: nb[0], hostname: fdev.hostname || nb[0], port: nb[1], kind: fdev.kind, routing: isL3(fdev), ip: addr == null ? null : addr,
      nativeVlan: fp.mode === 'trunk' ? switchNativeVlan(fp) : null, localNative: p.mode === 'trunk' ? switchNativeVlan(p) : null, holdtime: (fdev.cdpHoldtime || 180) });
  }
  return out;
}

/* ---------- ARP (deterministic Layer 2 resolution) ---------- */
// Resolves an IPv4 neighbor only when it is reachable in the source interface's
// current broadcast domain. This models the ARP request/reply outcome, not timers.
function arpResolve(net, srcDev, srcIface, targetIp) {
  const source = net.devices[srcDev], iface = source && source.ifaces && source.ifaces[srcIface];
  if (!source || !iface || iface.up === false || iface.ip == null) {
    return { ok: false, reason: 'Source interface is unavailable', targetIp };
  }
  const target = ip(targetIp);
  if (!sameNet(iface.ip, target, iface.mask)) {
    return { ok: false, reason: 'Target is outside the source subnet; resolve the next-hop gateway instead', targetIp: ipStr(target) };
  }
  const first = neighbor(net, srcDev, srcIface);
  if (!first) return { ok: false, reason: 'No Layer 2 neighbor is connected to the source interface', targetIp: ipStr(target) };
  const [firstId, firstPort] = first, firstDevice = net.devices[firstId];
  const vlan = firstDevice && firstDevice.kind === 'switch'
    ? switchIngressVlan(firstDevice.ifaces[firstPort], null) : null;
  const candidates = firstDevice && firstDevice.kind === 'switch'
    ? l2Domain(net, srcDev, srcIface) : [first];
  const match = candidates.find(([id, name]) => {
    const device = net.devices[id], port = device && device.ifaces && device.ifaces[name];
    return device && device.kind !== 'switch' && port && port.up !== false && port.ip === target;
  });
  if (!match) {
    return { ok: false, reason: 'No device with that address is present in the same Layer 2 broadcast domain', targetIp: ipStr(target), vlan };
  }
  const [targetDeviceId, targetIface] = match, destination = net.devices[targetDeviceId], targetPort = destination.ifaces[targetIface];
  return {
    ok: true, sourceDeviceId: srcDev, sourceIface: srcIface, sourceIp: ipStr(iface.ip),
    sourceMac: stableMac(srcDev, srcIface, source, iface), targetDeviceId, targetIface,
    targetIp: ipStr(target), targetMac: stableMac(targetDeviceId, targetIface, destination, targetPort),
    vlan, broadcastMac: 'ff:ff:ff:ff:ff:ff', scope: 'local broadcast domain'
  };
}

/* ---------- device lookups ---------- */
const ownsIp = (dev, addr) => Object.values(dev.ifaces || {}).some(f => f.up !== false && f.ip === addr);
function directIface(dev, addr) {                 // iface whose subnet contains addr
  for (const name in dev.ifaces) {
    const f = dev.ifaces[name];
    if (f.up === false || f.ip == null) continue;
    if (sameNet(f.ip, addr, f.mask)) return name;
  }
  return null;
}
function routeLookup(dev, addr) {                 // longest-prefix match
  let best = null;
  for (const r of dev.routes || []) if (sameNet(addr, r.dest, r.mask)) if (!best || r.mask > best.mask) best = r;
  return best;
}
// Like routeLookup, but skip a next hop that is not reachable on a connected subnet.
// Lets a second, equal-length route take over when the primary gateway is down.
function routeLookupReachable(net, devId, addr) {
  const dev = net.devices[devId];
  const cands = allRoutes(net, devId).filter(r => sameNet(addr, r.dest, r.mask));
  cands.sort((a, b) => b.mask - a.mask);
  for (const r of cands) {
    if (r.iface && dev.ifaces[r.iface] && dev.ifaces[r.iface].up !== false && r.via == null) return r;   // ip route <net> <mask> <interface>
    const gwIface = r.iface && dev.ifaces[r.iface] ? r.iface : directIface(globalView(dev), r.via);
    if (!gwIface) continue;
    const gw = l2Domain(net, devId, gwIface).find(([d, i]) => (net.devices[d].ifaces[i].ip === r.via || ownsVirtualIp(net, d, r.via)) && net.devices[d].ifaces[i].up !== false);
    if (gw) return r;
  }
  return null;
}
function hsrpStatus(net, devId, ifaceName) {
  const dev = net.devices[devId], port = dev && dev.ifaces && dev.ifaces[ifaceName], cfg = port && port.hsrp;
  if (!cfg || cfg.virtualIp == null) return null;
  const peers = [[devId, ifaceName], ...l2Domain(net, devId, ifaceName)]
    .filter(([id, name]) => {
      const d = net.devices[id], p = d && d.ifaces && d.ifaces[name], h = p && p.hsrp;
      return d && d.kind === 'router' && p && p.up !== false && h &&
        h.group === cfg.group && h.virtualIp === cfg.virtualIp;
    });
  const candidates = peers.map(([id, name]) => {
    const p = net.devices[id].ifaces[name], h = p.hsrp;
    const decrement = (h.track || []).filter(t => t.object != null ? !trackUp(net, id, t.object) : !net.devices[id].ifaces[t.iface] || net.devices[id].ifaces[t.iface].up === false)
      .reduce((sum, t) => sum + t.decrement, 0);
    return { id, iface: name, priority: Math.max(0, Number(h.priority || 100) - decrement), ip: p.ip || 0 };
  }).sort((a,b) => b.priority - a.priority || a.ip - b.ip || a.id.localeCompare(b.id));
  const active = candidates[0];
  const local = candidates.find(x => x.id === devId && x.iface === ifaceName);
  return { group: cfg.group, virtualIp: cfg.virtualIp, state: active && active.id === devId && active.iface === ifaceName ? 'Active' : 'Standby',
    active: active ? active.id : null, priority: local ? local.priority : 0, activePriority: active ? active.priority : 0 };
}
// VRRP: first-hop redundancy, the IETF analog of HSRP. Election is by effective
// priority (the address owner — whose real interface IP is the virtual IP — is
// always 255), then highest interface IP. State is Master / Backup.
function vrrpStatus(net, devId, ifaceName) {
  const dev = net.devices[devId], port = dev && dev.ifaces && dev.ifaces[ifaceName], cfg = port && port.vrrp;
  if (!cfg || cfg.virtualIp == null) return null;
  const effective = (id, name) => {
    const p = net.devices[id].ifaces[name], v = p.vrrp;
    if (p.ip != null && p.ip === v.virtualIp) return 255;                      // address owner
    const decrement = (v.track || []).filter(t => t.object != null ? !trackUp(net, id, t.object) : !net.devices[id].ifaces[t.iface] || net.devices[id].ifaces[t.iface].up === false)
      .reduce((sum, t) => sum + t.decrement, 0);
    return Math.max(0, Number(v.priority || 100) - decrement);
  };
  const peers = [[devId, ifaceName], ...l2Domain(net, devId, ifaceName)].filter(([id, name]) => {
    const d = net.devices[id], p = d && d.ifaces && d.ifaces[name], v = p && p.vrrp;
    return d && d.kind === 'router' && p && p.up !== false && v && v.group === cfg.group && v.virtualIp === cfg.virtualIp;
  });
  const candidates = peers.map(([id, name]) => ({ id, iface: name, priority: effective(id, name), ip: net.devices[id].ifaces[name].ip || 0 }))
    .sort((a, b) => b.priority - a.priority || b.ip - a.ip || a.id.localeCompare(b.id));
  const master = candidates[0];
  const local = candidates.find(x => x.id === devId && x.iface === ifaceName);
  return { group: cfg.group, virtualIp: cfg.virtualIp, state: master && master.id === devId && master.iface === ifaceName ? 'Master' : 'Backup',
    master: master ? master.id : null, priority: local ? local.priority : 0, masterPriority: master ? master.priority : 0 };
}
function ownsVirtualIp(net, devId, addr) {
  const dev = net.devices[devId]; if (!dev || dev.kind !== 'router') return false;
  return Object.entries(dev.ifaces || {}).some(([name, p]) =>
    (p.hsrp && p.hsrp.virtualIp === addr && hsrpStatus(net, devId, name)?.state === 'Active') ||
    (p.vrrp && p.vrrp.virtualIp === addr && vrrpStatus(net, devId, name)?.state === 'Master'));
}
function deviceOwning(net, addr) {
  for (const id in net.devices) if (ownsIp(net.devices[id], addr) || ownsVirtualIp(net, id, addr)) return id;
  return null;
}


/* ---------- OSPF: link-state model in net-ospf.js ---------- */
function bfdPeerUp(net, protocol, local, localIface, peer, peerIface) {
  const sessions = net && net.bfdSessions || {};
  const matches = Object.values(sessions).filter(s => {
    const m = s.metadata || {};
    if (String(m.protocol || '').toUpperCase() !== String(protocol).toUpperCase()) return false;
    const forward = m.local === local && m.peer === peer
      && (m.localIface == null || m.localIface === localIface)
      && (m.peerIface == null || m.peerIface === peerIface);
    const reverse = m.local === peer && m.peer === local
      && (m.localIface == null || m.localIface === peerIface)
      && (m.peerIface == null || m.peerIface === localIface);
    return forward || reverse;
  });
  return matches.every(s => s.state === 'Up');
}
const OSPF_CORE = require('./net-ospf').create({ l2Domain: ctlDomain, networkOf, sameNet, directIface,
  bfdPeerUp: (net, local, localIface, peer, peerIface) => bfdPeerUp(net, 'OSPF', local, localIface, peer, peerIface),
  applyRouteMap: (...args) => BGP.applyRouteMap(...args) });
// Every OSPF calculation runs on the per-VRF view of the network, so a VRF
// process and a global process on neighboring routers see each other.
const OSPF = Object.fromEntries(Object.entries(OSPF_CORE).map(([k, f]) => [k, typeof f === 'function' ? (net, ...a) => f(net && net.devices ? vrfNet(net) : net, ...a) : f]));
function ospfNeighbors(net, devId) { return OSPF.neighbors(net, devId); }
function ospfAdvertised(dev) { return OSPF.advertised(dev); }
function ospfLearned(net, devId) { return OSPF.routes(net, devId); }
// Administrative distance: connected 0, static 1 (or its configured distance),
// eBGP 20, OSPF 110 (or `distance`), iBGP 200.
function adminDistance(r) {
  if (r.ad != null) return r.ad;
  if (r.proto === 'ospf') return 110;
  if (r.proto === 'bgp') return r.ibgp ? 200 : 20;
  return 1;
}
// The routing table: for each prefix, only the routes with the lowest
// administrative distance. A static route whose next hop is not on an active
// connected subnet is withdrawn, so a floating static can take over.
/* ---------- IP SLA, object tracking and VRF views ---------- */
// While an SLA probe runs, routes that depend on a track object are ignored,
// so a probe never depends on the route it decides about.
let SLA_PROBING = false;
function slaUp(net, devId, id) {
  const dev = net.devices[devId], sla = dev && dev.sla && dev.sla[id];
  if (!sla || !sla.scheduled || sla.target == null) return false;
  if (SLA_PROBING) return false;
  SLA_PROBING = true;
  try {
    const src = sla.sourceIface && dev.ifaces[sla.sourceIface] ? dev.ifaces[sla.sourceIface].ip : undefined;
    return ping(net, devId, sla.target, { src }).ok;
  } finally { SLA_PROBING = false; }
}
function trackUp(net, devId, id) {
  const dev = net.devices[devId], t = dev && dev.tracks && dev.tracks[id];
  if (!t) return false;
  if (t.type === 'sla') return slaUp(net, devId, t.sla);
  if (t.type === 'interface') { const p = dev.ifaces[t.iface]; return !!p && p.up !== false && !p.errDisabled && (t.mode !== 'routing' || p.ip != null) && (!!neighbor(net, devId, t.iface) || p.kind === 'loopback' || p.kind === 'svi'); }
  return false;
}
// The network as routing processes see it: each VRF on a router becomes a
// virtual router (<device>@<vrf>) holding that VRF's interfaces, routes and
// OSPF process, with links re-attached to it. Cached per network state.
const VRFNET = new WeakMap();
function vrfNet(net) {
  if (!net || !net.devices || !Object.values(net.devices).some(hasVrfs)) return net;
  const fp = netFingerprint(net), hit = VRFNET.get(net);
  if (hit && hit.fp === fp) return hit.net;
  const devices = {}, owner = new Map();
  for (const [id, d] of Object.entries(net.devices)) {
    devices[id] = hasVrfs(d) ? globalView(d) : d;          // the router itself keeps only its global interfaces
    if (!hasVrfs(d)) continue;
    for (const v of new Set(Object.values(d.ifaces).map(p => p.vrf).filter(Boolean))) {
      const vid = id + '@' + v, proc = (d.ospfVrf || {})[v], ifaces = {};
      for (const [n, p] of Object.entries(d.ifaces)) {
        if (p.vrf !== v) continue;
        const area = proc && p.ip != null ? ((proc.networks || []).find(x => ((p.ip & ~x.wildcard) >>> 0) === ((x.address & ~x.wildcard) >>> 0)) || {}).area : null;
        ifaces[n] = Object.assign({}, p, { vrf: undefined, ospf: area != null ? area : undefined });
        owner.set(id + '|' + n, vid);
      }
      // BGP inside the VRF (address-family ipv4 vrf): its own speaker with the router's AS and router ID.
      const vaf = d.bgp && d.bgp.asn != null && (d.bgp.vrfAf || {})[v];
      const vbgp = vaf ? { asn: d.bgp.asn, routerId: d.bgp.routerId != null ? d.bgp.routerId : BGP.routerId(globalView(d)), neighbors: vaf.neighbors || [], networks: vaf.networks || [],
        redistribute: vaf.redistribute || {}, prefixLists: d.bgp.prefixLists, vrfOf: { dev: id, vrf: v } } : undefined;
      devices[vid] = Object.assign({}, d, { id: vid, ifaces, ospf: proc, routes: (d.routes || []).filter(r => r.vrf === v).map(r => Object.assign({}, r, { vrf: undefined })), eigrp: undefined, bgp: vbgp, ospfVrf: undefined });
    }
  }
  const at = e => [owner.get(e[0] + '|' + e[1]) || e[0], e[1]];
  const vnet = { devices, links: (net.links || []).map(l => Object.assign({}, l, { a: at(l.a), b: at(l.b) })) };
  Object.defineProperty(vnet, 'orig', { value: net });
  VRFNET.set(net, { fp, net: vnet });
  return vnet;
}
// A device as seen from one VRF: only that VRF's interfaces (null = global table).
const hasVrfs = dev => Object.values(dev.ifaces || {}).some(p => p.vrf);
function vrfView(dev, vrf) {
  const ifaces = {};
  for (const [n, p] of Object.entries(dev.ifaces || {})) if ((p.vrf || null) === (vrf || null)) ifaces[n] = p;
  return Object.assign({}, dev, { ifaces });
}
const globalView = dev => hasVrfs(dev) ? vrfView(dev, null) : dev;
// Route lookup inside a VRF: static routes of that VRF (tracked ones only while up).
// The routing table of one VRF: its static routes (tracked ones only while up)
// and the routes of an OSPF process bound to the VRF, lowest distance first.
function vrfRoutes(net, devId, vrf) {
  const dev = net.devices[devId];
  const cands = (dev.routes || []).filter(r => r.vrf === vrf && (r.track == null || (!SLA_PROBING && trackUp(net, devId, r.track))))
    .concat(dev.ospfVrf && dev.ospfVrf[vrf] ? OSPF_CORE.routes(vrfNet(net), devId + '@' + vrf) : [], MPLS.vrfImports(net, devId, vrf),
      dev.bgp && (dev.bgp.vrfAf || {})[vrf] ? BGP.routes(net, devId + '@' + vrf).map(r => Object.assign({}, r, { ad: 20 })) : []);
  const best = new Map();
  for (const r of cands) { const k = r.dest + '/' + r.mask, ad = adminDistance(r), cur = best.get(k); if (!cur || ad < cur.ad) best.set(k, { ad, list: [r] }); else if (ad === cur.ad) cur.list.push(r); }
  return [...best.values()].flatMap(x => x.list);
}
function vrfRouteLookup(net, devId, view, vrf, dst) {
  const dev = net.devices[devId];
  const cands = (vrf ? vrfRoutes(net, devId, vrf) : allRoutes(net, devId))
    .filter(r => sameNet(dst, r.dest, r.mask)).sort((a, b) => b.mask - a.mask);
  for (const r of cands) {
    if (r.vpn) return r;                       // VPNv4: next hop checked on import, LSP in forward()
    if (r.iface && dev.ifaces[r.iface] && r.via == null) return r;
    const look = r.global ? globalView(dev) : view;
    const gi = r.iface && dev.ifaces[r.iface] ? r.iface : directIface(look, r.via); if (!gi) continue;
    if (l2Domain(net, devId, gi).some(([d, i]) => net.devices[d].ifaces[i].ip === r.via && net.devices[d].ifaces[i].up !== false)) return r;
  }
  return null;
}
// Policy-based routing on the ingress interface: route-map entries match an
// ACL and set a next hop; no match or an unreachable next hop falls back to
// normal routing.
function aclPermits(dev, name, pkt, iface) {
  if (dev.stdAcls && dev.stdAcls[name]) {
    for (const e of dev.stdAcls[name]) if (sameNet(pkt.src, e.net, e.prefix)) return e.action === 'permit';
    return false;
  }
  const rules = (dev.acls || []).filter(r => r.aclName === String(name).toUpperCase()).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  for (const r of rules) if (aclMatch(r, 'in', iface, pkt, dev)) return r.action !== 'deny';
  return false;
}
function policyRoute(net, devId, view, ingressIface, pkt) {
  const dev = net.devices[devId], p = ingressIface && dev.ifaces[ingressIface], name = p && p.policyRouteMap;
  if (!name) return null;
  for (const e of ((dev.routeMaps || {})[name] || []).slice().sort((a, b) => a.seq - b.seq)) {
    const m = e.match || {};
    if (m.ipAddress && !aclPermits(dev, m.ipAddress, pkt, ingressIface)) continue;
    if (e.action === 'deny') return null;
    const nh = e.set && e.set.nextHop;
    if (nh == null) return null;
    const eg = directIface(view, nh);
    if (!eg || !l2Domain(net, devId, eg).some(([d, i]) => net.devices[d].ifaces[i].ip === nh && net.devices[d].ifaces[i].up !== false)) return null;
    e.policyMatches = (e.policyMatches || 0) + 1;
    return { via: nh, eg, pbr: true };
  }
  return null;
}

// Devices that route: routers, firewalls, and switches with `ip routing`.
function isL3(dev) { return !!dev && (dev.kind === 'router' || dev.kind === 'firewall' || (dev.kind === 'switch' && !!dev.ipRouting)); }
function allRoutes(net, devId) {
  const dev = net.devices[devId];
  // A switch without ip routing only uses its ip default-gateway for its own traffic.
  if (dev.kind === 'switch' && !dev.ipRouting) return dev.defaultGateway != null ? [{ dest: 0, mask: 0, via: dev.defaultGateway, proto: 'static' }] : [];
  const cands = (dev.routes || []).filter(r => !r.vrf && (r.via == null || (r.iface && dev.ifaces[r.iface] && dev.ifaces[r.iface].up !== false) || directIface(globalView(dev), r.via)) && (r.track == null || (!SLA_PROBING && trackUp(net, devId, r.track))))
    .concat(ospfLearned(net, devId), EIGRP.routes(net, devId), RIP.routes(net, devId), bgpLearned(net, devId));
  const best = new Map();
  for (const r of cands) {
    const k = r.dest + '/' + r.mask, ad = adminDistance(r), cur = best.get(k);
    if (!cur || ad < cur.ad) best.set(k, { ad, list: [r] });
    else if (ad === cur.ad) cur.list.push(r);
  }
  return [...best.values()].flatMap(x => x.list);
}


/* ---------- BGP: path-vector model in net-bgp.js ---------- */
function bgpConfig(dev) { return dev && dev.bgp || null; }
// Connected-independent IGP view used by BGP: valid statics plus OSPF routes
// that do not themselves come from BGP redistribution.
function igpRoutes(net, devId) {
  const dev = net.devices[devId];
  return (dev.routes || []).filter(r => r.via != null && directIface(dev, r.via))
    .concat(OSPF.routes(net, devId, { noBgp: true }), EIGRP.routes(net, devId), RIP.routes(net, devId));
}
function netFingerprint(net) {
  // Results computed while an underlay or SLA probe runs see a reduced
  // network, so they are cached separately from normal results.
  return (TUNNEL_PROBING ? 'T' : '') + (SLA_PROBING ? 'S' : '') + JSON.stringify(net.links || []) + JSON.stringify(net.bfdSessions || {}) + JSON.stringify(net.devices, (k, v) =>
    (k === 'logs' || k === 'syslog' || k === 'flowLog' || k === 'history' || k === 'arp' || k === 'macTable' || k === 'restconfLog' || k === '_trackSnap' || k === '_eemRunning') ? undefined : v);
}
const RIP = require('./net-rip').create({ l2Domain, networkOf, fingerprint: netFingerprint });
const EIGRP = require('./net-eigrp').create({ l2Domain: ctlDomain, networkOf, sameNet, fingerprint: netFingerprint, applyRouteMap: (...args) => BGP.applyRouteMap(...args), ospfRoutes: (net, devId) => OSPF.routes(net, devId, { noBgp: true, noEigrp: true }) });
OSPF_CORE.setEigrpSource((net, devId, asn) => {
  const dev = net.devices[devId];
  return dev && dev.eigrp && dev.eigrp.asn === asn ? EIGRP.routes(net, devId) : [];
});
const BGP = require('./net-bgp').create({ l2Domain, networkOf, sameNet, igpRoutes, ip, fingerprint: netFingerprint, vrfNet: n => vrfNet(n),
  bfdPeerUp: (net, local, localIface, peer, peerIface) => bfdPeerUp(net, 'BGP', local, localIface, peer, peerIface),
  vpnPaths: (n, id, v) => MPLS.vrfImports(n, id, v) });
// Redistribute bgp into a VRF's OSPF process takes the VRF's VPNv4 routes.
OSPF_CORE.setBgpSource((net, devId) => {
  const at = String(devId).indexOf('@');
  if (at < 0) return BGP.ebgpRoutes(net, devId);
  return net.orig ? MPLS.vrfImports(net.orig, devId.slice(0, at), devId.slice(at + 1)) : [];
});
const MPLS = require('./net-mpls').create({ networkOf, sameNet, l2Domain, ownsIp, directIface, ip, ipStr, fingerprint: netFingerprint,
  globalView: d => globalView(d), routeLookupReachable: (n, id, a) => routeLookupReachable(n, id, a), allRoutes: (n, id) => allRoutes(n, id),
  trackUp: (n, id, t) => trackUp(n, id, t), bgpSessions: (n, id) => BGP.sessionsBase(n, id), bgpRouterId: d => BGP.routerId(d), bgpVrfRoutes: (n, id) => BGP.routesBase(n, id),
  vrfOspfRoutes: (n, id, v) => OSPF_CORE.routes(vrfNet(n), id + '@' + v, { noBgp: true }) });
function bgpPrefixListAllows(dev, name, dest, mask) {
  if (!name) return true;
  const entries = dev.bgp && dev.bgp.prefixLists && dev.bgp.prefixLists[String(name).toUpperCase()];
  if (!Array.isArray(entries)) return false;
  for (const entry of entries.slice().sort((a,b) => a.seq - b.seq)) {
    const min = entry.ge == null ? entry.mask : entry.ge;
    const max = entry.le == null ? (entry.ge == null ? entry.mask : 32) : entry.le;
    if (mask >= min && mask <= max && sameNet(dest, entry.dest, entry.mask)) return entry.action === 'permit';
  }
  return false;
}
function bgpSessions(net, devId) { return BGP.sessions(net, devId); }
function bgpLearned(net, devId) { return BGP.routes(net, devId); }
function bgpAdvertised(net, devId, neighborIp) {
  return BGP.advertisedTo(net, devId, neighborIp).map(r => ({ dest: r.dest, mask: r.mask, network: ipStr(r.dest) + '/' + r.mask, proto: 'bgp', from: devId }));
}

/* ---------- ACLs: legacy firewall rules plus bound IOS interface ACLs ---------- */
function aclWildcardMatch(value, base, wildcard) {
  return value != null && base != null && ((value & ~wildcard) === (base & ~wildcard));
}
function asaGroupMatches(dev, name, address) {
  const group = dev.asaObjectGroups && dev.asaObjectGroups[name];
  if (!group || group.type !== 'network') return false;
  return (group.members || []).some(member => member.host != null
    ? address === member.host
    : !!(member.network && sameNet(address, member.network.net, member.network.prefix)));
}
function aclMatch(rule, dir, iface, pkt, dev) {
  if (rule.any) return true;
  if (rule.dir && rule.dir !== dir) return false;
  if (rule.dev && rule.dev !== iface) return false;
  if (rule.proto && rule.proto !== 'ip' && rule.proto !== pkt.proto) return false;
  if (rule.dport != null && rule.dport !== pkt.dport) return false;
  if (rule.srcGroup && !asaGroupMatches(dev, rule.srcGroup, pkt.src)) return false;
  if (rule.dstGroup && !asaGroupMatches(dev, rule.dstGroup, pkt.dst)) return false;
  if (rule.serviceGroup) {
    const group = dev.asaObjectGroups && dev.asaObjectGroups[rule.serviceGroup];
    if (!group || group.type !== 'service' || group.protocol !== pkt.proto || !(group.ports || []).includes(pkt.dport)) return false;
  }
  if (rule.src != null && (rule.srcWildcard != null ? !aclWildcardMatch(pkt.src, rule.src, rule.srcWildcard) : rule.src !== pkt.src)) return false;
  if (rule.dst != null && (rule.dstWildcard != null ? !aclWildcardMatch(pkt.dst, rule.dst, rule.dstWildcard) : rule.dst !== pkt.dst)) return false;
  if (rule.srcnet && !sameNet(pkt.src, rule.srcnet.net, rule.srcnet.prefix)) return false;
  if (rule.dstnet && !sameNet(pkt.dst, rule.dstnet.net, rule.dstnet.prefix)) return false;
  return true;
}
function aclDecision(dev, dir, iface, pkt) {
  const binding = dev.ifaces && dev.ifaces[iface] && dev.ifaces[iface].accessGroups && dev.ifaces[iface].accessGroups[dir];
  if (binding) {
    if (dev.stdAcls && dev.stdAcls[binding]) {
      for (const e of dev.stdAcls[binding]) if (sameNet(pkt.src, e.net, e.prefix)) return e.action;
      return 'deny';
    }
    const rules = (dev.acls || []).filter(r => r.aclName === binding).sort((a,b) => (a.seq || 0) - (b.seq || 0));
    for (const r of rules) if (aclMatch(r, dir, iface, pkt, dev)) { r.hits = (r.hits || 0) + 1; return r.action; }
    return 'deny';
  }
  for (const r of dev.acls || []) if (!r.aclName && dir === 'in' && aclMatch(r, dir, iface, pkt)) return r.action;
  return 'allow';
}

/* ---------- NAT (applied as a packet passes a boundary device) ---------- */
// On arrival: forward DNAT (port-forward to an inside server) or, on a reply,
// reverse the SNAT/DNAT recorded for this flow. `ct` is a one-flow conntrack.
function applyNat(dev, pkt, ct, reverse) {
  let p = pkt;
  if (reverse) {
    if (ct && ct.snat && p.dst === ct.snat.translated && ownsIp(dev, p.dst)) p = { ...p, dst: ct.snat.orig };
    if (ct && ct.dnat && p.src === ct.dnat.newDst) p = { ...p, src: ct.dnat.origDst };
    return p;
  }
  for (const r of dev.nat) {
    if (r.kind === 'dnat' && dev.ifaces[r.oif] && dev.ifaces[r.oif].ip === p.dst
        && (!r.proto || r.proto === p.proto) && r.dport === p.dport) {
      if (ct) ct.dnat = { origDst: p.dst, newDst: r.toIp };
      return { ...p, dst: r.toIp };
    }
  }
  return p;
}
// On egress via the outside interface: SNAT (masquerade) an inside source.
function applySnat(dev, pkt, eg, ct) {
  for (const r of dev.nat) {
    if (r.kind === 'snat' && r.oif === eg && dev.ifaces[eg] && dev.ifaces[eg].ip != null
        && sameNet(pkt.src, r.srcNet.net, r.srcNet.prefix)) {
      if (ct) ct.snat = { orig: pkt.src, translated: dev.ifaces[eg].ip };
      return { ...pkt, src: dev.ifaces[eg].ip };
    }
  }
  return pkt;
}

/* ---------- the forwarding engine ---------- */
// Walk a packet hop by hop from srcDev toward pkt.dst. Returns
// { ok, path:[deviceIds], reason, at?, pkt? }. Every reason is a teachable failure.
// Failover-aware (routeLookupReachable skips a dead next hop) and NAT-aware
// (boundary devices rewrite the packet; opts.ct threads a one-flow conntrack so
// ping() can reverse the translation on the reply).
function forward(net, srcDev, pktIn, opts = {}) {
  syncSwitchState(net);
  const ttl = opts.ttl || 16, path = [];
  const ct = opts.ct, reverse = !!opts.reverse;
  let pkt = { ...pktIn }, cur = srcDev, ingressIface = null, vpnVrf = null;
  for (let hop = 0; hop < ttl; hop++) {
    const dev = net.devices[cur];
    if (!dev) return { ok: false, path, reason: 'unknown device', at: cur };
    path.push(cur);
    const snort = dev.brand === 'snort3' ? snortInspect(dev, pkt, path) : null;
    if (snort && snort.blocked) return { ok: false, path, reason: 'blocked by Snort 3 IPS rule ' + snort.sid, at: cur, alert: snort.alert };
    if (dev.nat) pkt = applyNat(dev, pkt, ct, reverse);   // DNAT / reverse-NAT on arrival
    const dst = pkt.dst;
    const srcIface = hop === 0 && !opts.vrf ? Object.values(dev.ifaces || {}).find(f => f.ip != null && f.ip === pkt.src) : null;
    const vrf = vpnVrf != null ? vpnVrf : ingressIface != null ? (dev.ifaces[ingressIface] && dev.ifaces[ingressIface].vrf) || null : (hop === 0 ? opts.vrf || (srcIface && srcIface.vrf) || null : null);
    vpnVrf = null;
    const view = hasVrfs(dev) || vrf ? vrfView(dev, vrf) : dev;
    if (ownsIp(view, dst) || ownsVirtualIp(net, cur, dst)) return { ok: true, path, reason: 'delivered', pkt };
    if (hop > 0 && dev.kind === 'switch' && !dev.ipRouting) return { ok: false, path, reason: cur + ' does not route between subnets (ip routing is disabled)', at: cur };

    // VPN: an established site-to-site tunnel carries traffic for its remote
    // protected subnet straight to the far endpoint (the underlay is hidden).
    // `noTunnel` is set when probing underlay reachability, to avoid recursion.
    if (!opts.noTunnel) {
      const tun = establishedTunnelFor(net, cur, dst);
      if (tun) {
        const peerId = deviceOwning(net, tun.tunnelDest);
        if (peerId && peerId !== cur) { cur = peerId; ingressIface = null; continue; }
      }
    }

    // choose the egress interface: directly connected, else via a (failover-aware) route
    let eg = directIface(view, dst), targetIp = dst, viaRoute = null;
    const pbr = !eg ? policyRoute(net, cur, view, ingressIface, pkt) : null;
    if (pbr) { viaRoute = pbr; eg = pbr.eg; targetIp = pbr.via; }
    else if (!eg) {
      viaRoute = view === dev ? routeLookupReachable(net, cur, dst) : vrfRouteLookup(net, cur, view, vrf, dst);      // skip a dead next hop
      if (!viaRoute) return { ok: false, path, reason: 'no route to ' + ipStr(dst) + (vrf ? ' in VRF ' + vrf : ''), at: cur };
      if (viaRoute.vpn) {                        // MPLS L3VPN: label-switch to the egress PE, continue in its VRF
        const l = viaRoute.vpn.local ? { ok: true, path: [] } : MPLS.lsp(net, cur, viaRoute.vpn.nh);
        if (!l.ok) return { ok: false, path: path.concat(l.path || []), reason: 'MPLS: ' + l.reason, at: l.at || cur };
        if (viaRoute.vpn.local) path.pop();
        path.push(...l.path); cur = viaRoute.vpn.pe; ingressIface = null; vpnVrf = viaRoute.vpn.vrf; continue;
      }
      eg = viaRoute.iface && dev.ifaces[viaRoute.iface] ? viaRoute.iface : directIface(viaRoute.global ? globalView(dev) : view, viaRoute.via);
      if (!eg) return { ok: false, path, reason: 'next hop not on a connected subnet', at: cur };
      targetIp = viaRoute.via == null ? dst : (nhrpShortcut(net, cur, eg, viaRoute.via, dst) || viaRoute.via);
    }
    if (aclDecision(dev, 'out', eg, pkt) === 'deny') return { ok: false, path, reason: 'blocked by ACL', at: cur };
    if (dev.firewallOS === 'asa' && ingressIface != null) {
      const inPort = dev.ifaces[ingressIface], outPort = dev.ifaces[eg];
      const hasIngressAcl = !!(inPort && inPort.accessGroups && inPort.accessGroups.in);
      const inLevel = Number(inPort && inPort.securityLevel != null ? inPort.securityLevel : 0);
      const outLevel = Number(outPort && outPort.securityLevel != null ? outPort.securityLevel : 0);
      const sessions = ct && Array.isArray(ct.asaSessions) ? ct.asaSessions : [];
      const established = sessions.some(x => x.proto === pkt.proto && x.src === pkt.dst && x.dst === pkt.src && x.dport === pkt.dport);
      if (!hasIngressAcl && inLevel <= outLevel && !established)
        return { ok: false, path, reason: 'ASA security-level policy denied traffic (' + inLevel + ' to ' + outLevel + ')', at: cur };
      if (ct && !reverse && inLevel > outLevel) {
        ct.asaSessions = ct.asaSessions || [];
        if (!ct.asaSessions.some(x => x.proto === pkt.proto && x.src === pkt.src && x.dst === pkt.dst && x.dport === pkt.dport))
          ct.asaSessions.push({ proto: pkt.proto, src: pkt.src, dst: pkt.dst, dport: pkt.dport });
      }
    }
    if (dev.nat && !reverse) pkt = applySnat(dev, pkt, eg, ct);   // masquerade on egress
    if (learnMacOnSegment(net, cur, eg) === false) return { ok: false, path, reason: 'switch port-security violation', at: cur };

    const ep = l2Domain(net, cur, eg).find(([d, i]) => (net.devices[d].ifaces[i].ip === targetIp || ownsVirtualIp(net, d, targetIp)) && net.devices[d].ifaces[i].up !== false);
    if (!ep) return { ok: false, path, reason: viaRoute ? 'gateway ' + ipStr(viaRoute.via) + ' unreachable' : 'no host with that address on the segment', at: cur };
    const [nd, ni] = ep;
    const ndDev = net.devices[nd], ndIf = ndDev && ndDev.ifaces && ndDev.ifaces[ni];
    if (ndIf && ndIf.urpf && isL3(ndDev)) {
      const ndView = hasVrfs(ndDev) ? vrfView(ndDev, ndIf.vrf || null) : ndDev;
      const dg = directIface(ndView, pkt.src);
      let urpfOk = false;
      if (dg) urpfOk = ndIf.urpf === 'any' || dg === ni;
      else {
        const rr = ndIf.vrf ? vrfRouteLookup(net, nd, ndView, ndIf.vrf, pkt.src) : routeLookupReachable(net, nd, pkt.src);
        if (rr) {
          if (ndIf.urpf === 'any') urpfOk = true;
          else {
            const reg = rr.iface && ndDev.ifaces[rr.iface] ? rr.iface : directIface(rr.global ? globalView(ndDev) : ndView, rr.via);
            urpfOk = reg === ni;
          }
        }
      }
      if (!urpfOk) return { ok: false, path: path.concat(nd), reason: 'dropped by uRPF on ' + ni, at: nd };
    }
    if (aclDecision(ndDev, 'in', ni, pkt) === 'deny') return { ok: false, path: path.concat(nd), reason: 'blocked by ACL', at: nd };
    if (!viaRoute && !ndDev.nat) return { ok: true, path: path.concat(nd), reason: 'delivered', pkt };
    cur = nd; ingressIface = ni;                 // remember the ASA ingress interface for security-level policy
  }
  return { ok: false, path, reason: 'TTL exceeded (routing loop?)' };
}

/* ---------- Snort 3 IDS/IPS inspection (educational subset) ---------- */
function snortInspect(dev, pkt, path = []) {
  const cfg = dev && dev.snort3;
  if (!cfg) return null;
  cfg.rules = Array.isArray(cfg.rules) ? cfg.rules : [];
  cfg.alerts = Array.isArray(cfg.alerts) ? cfg.alerts : [];
  cfg.stats = cfg.stats || { inspected: 0, matched: 0, blocked: 0 };
  if (cfg.enabled === false) return null;
  cfg.stats.inspected = (cfg.stats.inspected || 0) + 1;
  const rule = cfg.rules.find(r => r.enabled !== false &&
    (r.proto === 'any' || r.proto === String(pkt.proto || 'icmp').toLowerCase()) &&
    (r.dport == null || r.dport === Number(pkt.dport || 0)) &&
    (r.src == null || r.src === pkt.src) &&
    (r.dst == null || r.dst === pkt.dst));
  if (!rule) return null;
  const alert = { sid: rule.sid, message: rule.message, action: rule.action || 'alert',
    proto: pkt.proto || 'icmp', src: pkt.src, dst: pkt.dst, dport: pkt.dport || null,
    path: path.slice(), timestamp: new Date().toISOString() };
  cfg.stats.matched = (cfg.stats.matched || 0) + 1;
  const blocked = cfg.mode === 'ips' && rule.action === 'drop';
  if (blocked) cfg.stats.blocked = (cfg.stats.blocked || 0) + 1;
  cfg.alerts.push(alert);
  if (cfg.alerts.length > 200) cfg.alerts.shift();
  return { alert, sid: rule.sid, blocked };
}

/* ---------- VPN tunnels & PKI (site-to-site) ---------- */
// A tunnel interface is { kind:'tunnel', up, tunnelSrc, tunnelDest, remote:{net,prefix}, key? }.
// A device cert is { issuer, expired?, valid? }; trust comes from dev.trustedCAs or net.pki.trusted.
function certValid(c) { return !!c && c.valid !== false && c.expired !== true; }
function trustsCA(net, devId, issuer) {
  const dev = net.devices[devId];
  const list = (dev && dev.trustedCAs) || (net.pki && net.pki.trusted) || [];
  return issuer != null && list.includes(issuer);
}
// Authentication for a tunnel: a matching pre-shared key, else mutual PKI (both
// present valid certs issued by a CA the other end trusts). No auth => down.
function tunnelAuthOk(net, aId, ta, bId, tb) {
  if (ta.key != null || tb.key != null) return ta.key != null && ta.key === tb.key;
  const ca = net.devices[aId].cert, cb = net.devices[bId].cert;
  if (ca && cb) return certValid(ca) && certValid(cb) && trustsCA(net, aId, cb.issuer) && trustsCA(net, bId, ca.issuer);
  return false;
}
// A tunnel is established iff the underlay reaches the remote endpoint, the far
// router has a mirror-image tunnel, and authentication matches on both ends.
function tunnelEstablished(net, devId, tn) {
  const dev = net.devices[devId], t = dev && dev.ifaces && dev.ifaces[tn];
  if (!t || t.kind !== 'tunnel' || t.up === false || t.tunnelSrc == null || t.tunnelDest == null) return false;
  const under = forward(net, devId, { src: t.tunnelSrc, dst: t.tunnelDest, proto: 'icmp' }, { noTunnel: true });
  if (!under.ok) return false;
  const peerId = deviceOwning(net, t.tunnelDest); if (!peerId) return false;
  const match = Object.values(net.devices[peerId].ifaces || {}).find(p =>
    p.kind === 'tunnel' && p.up !== false && p.tunnelSrc === t.tunnelDest && p.tunnelDest === t.tunnelSrc);
  if (!match) return false;
  return tunnelAuthOk(net, devId, t, peerId, match);
}
// The established tunnel on devId whose protected remote subnet contains dst.
function establishedTunnelFor(net, devId, dst) {
  const dev = net.devices[devId]; if (!dev) return null;
  for (const [tn, t] of Object.entries(dev.ifaces || {})) {
    if (t.kind === 'tunnel' && t.remote && sameNet(dst, t.remote.net, t.remote.prefix) && tunnelEstablished(net, devId, tn)) return t;
  }
  return null;
}

function vrfSourceIp(net, devId, vrf, dst) {
  const view = vrfView(net.devices[devId], vrf);
  const di = directIface(view, dst); if (di) return view.ifaces[di].ip;
  const r = vrfRouteLookup(net, devId, view, vrf, dst); if (r) { const gi = directIface(view, r.via); if (gi) return view.ifaces[gi].ip; }
  for (const n in view.ifaces) if (view.ifaces[n].ip != null) return view.ifaces[n].ip;
  return null;
}
// The source address a device would use to reach dst (for reply packets).
function sourceIpToward(net, devId, dst) {
  const d = net.devices[devId];
  const di = directIface(d, dst); if (di) return d.ifaces[di].ip;
  const r = routeLookup(d, dst); if (r) { const gi = directIface(d, r.via); if (gi) return d.ifaces[gi].ip; }
  for (const n in d.ifaces) if (d.ifaces[n].ip != null) return d.ifaces[n].ip;
  return null;
}

/* ---------- DNS (authoritative, static records) ---------- */
// Resolve a name from srcDev's point of view. A device queries its configured
// `resolver` (a DNS server IP); that server holds a `dns` zone of name -> ipInt.
// Returns { ok, ip?, reason? } — every failure is a teachable one.
function resolveName(net, srcDev, name) {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) return { ok: true, ip: ip(name), name };
  const dev = net.devices[srcDev];
  const local = dev && dev.hosts && dev.hosts[String(name).toLowerCase()];
  if (local != null) return { ok: true, ip: local, name, source: 'local' };
  const res = dev && dev.resolver;
  if (res == null) return { ok: false, reason: 'no DNS resolver configured' };
  const q = ping(net, srcDev, res, { proto: 'udp', dport: 53 });                    // can we reach the resolver?
  if (!q.ok) return { ok: false, reason: 'cannot reach DNS server ' + ipStr(res) };
  const serverId = deviceOwning(net, res);
  const zone = serverId && net.devices[serverId].dns;
  const rec = zone && zone[String(name).toLowerCase()];
  if (rec == null) return { ok: false, reason: 'NXDOMAIN — no DNS record for ' + name };
  return { ok: true, ip: rec, name };
}

/* ---------- DHCP (a pool on one segment hands out IP + gateway + DNS) ---------- */
// A device advertises a pool as `dhcp: { iface, range:[lo,hi], prefix, gw, dns }`,
// served to the L2 segment attached to that interface.
function dhcpServerFor(net, hostId, ifaceName) {
  for (const [d, i] of l2Domain(net, hostId, ifaceName)) {
    const dev = net.devices[d];
    if (dev.dhcp && (dev.dhcp.iface === i || !dev.dhcp.network || (dev.ifaces[i] && dev.ifaces[i].ip != null && sameNet(dev.ifaces[i].ip, dev.dhcp.network.net, dev.dhcp.network.prefix)))) return { id: d, pool: dev.dhcp, relayed: false };
    if (dev.kind === 'router' || dev.kind === 'firewall') {
      const helper = dev.ifaces[i] && dev.ifaces[i].helperAddress;
      if (helper != null) {
        const serverId = deviceOwning(net, helper), server = serverId && net.devices[serverId];
        if (server && server.dhcp && server.services && server.services[67] && ping(net, d, helper, { proto: 'udp', dport: 67 }).ok)
          return { id: serverId, pool: server.dhcp, relayed: true, relay: d };
      }
    }
  }
  return null;
}
// Request a lease on hostId's interface. Mutates the host: sets the address,
// installs the default route, records the resolver. Returns { ok, ip?, reason? }.
function dhclient(net, hostId, ifaceName) {
  const host = net.devices[hostId];
  if (!host || !host.ifaces[ifaceName]) return { ok: false, reason: 'no such interface ' + ifaceName };
  const srv = dhcpServerFor(net, hostId, ifaceName);
  if (!srv) return { ok: false, reason: 'no DHCP server responded on the segment' };
  const p = srv.pool;
  if (!p.range && !p.network) return { ok: false, reason: 'DHCP pool has no network statement' };
  const prefix = Number(p.prefix ?? p.network?.prefix ?? 24);
  const first = p.range ? p.range[0] : (p.network.net + 1) >>> 0;
  const last = p.range ? p.range[1] : (p.network.net + Math.pow(2, 32 - prefix) - 2) >>> 0;
  const gateway = p.gw ?? p.defaultRouter ?? null;
  const excluded = p.excluded || [];
  p.bindings = p.bindings || {};
  let addr = null;
  for (let a = first; a <= last; a++) {
    if (a === gateway || excluded.some(x => a >= x.start && a <= (x.end ?? x.start))) continue;
    const owner = deviceOwning(net, a);
    const leased = Object.entries(p.bindings).some(([id, lease]) => id !== hostId && lease.ip === a);
    if ((owner && owner !== hostId) || leased) continue;
    addr = a; break;
  }
  if (addr == null) return { ok: false, reason: 'DHCP pool exhausted — no free address' };
  host.ifaces[ifaceName] = { ...host.ifaces[ifaceName], ip: addr, mask: prefix, up: true };
  host.routes = (host.routes || []).filter(r => r.mask !== 0);
  const gw = gateway, dns = p.dns ?? p.dnsServer ?? null;
  if (gw != null) host.routes.push({ dest: 0, mask: 0, via: gw });
  if (dns != null) host.resolver = dns;
  if (p.domainName) host.domainName = p.domainName;
  p.bindings[hostId] = { ip: addr, iface: ifaceName, prefix, gateway: gw, dns, domainName: p.domainName || null, leaseDays: p.leaseDays || 1 };
  recordDhcpBinding(net, hostId, ifaceName, addr, stableMac(hostId, ifaceName, host, host.ifaces[ifaceName]));
  return { ok: true, ip: addr, gw, dns, prefix, domainName: p.domainName || null, relayed: srv.relayed };
}


// NTP is deliberately small: a configured peer must be reachable on UDP/123
// and advertise itself as an NTP master before a client reports synchronization.
function ntpStatus(net, devId) {
  const dev = net.devices[devId], cfg = dev && dev.ntp || {};
  if (!dev) return { synchronized: false, reason: 'device not found', associations: [] };
  if (cfg.master) return { synchronized: true, stratum: Number(cfg.stratum || 8), source: 'local clock', associations: [] };
  const associations = (cfg.servers || []).map(address => {
    const id = deviceOwning(net, address), peer = id && net.devices[id];
    const reachable = !!(peer && ping(net, devId, address, { proto: 'udp', dport: 123 }).ok);
    const master = !!(peer && peer.ntp && peer.ntp.master && peer.services && peer.services[123]);
    return { address, peer: id, reachable, synchronized: reachable && master, stratum: master ? Number(peer.ntp.stratum || 8) : null };
  });
  const active = associations.find(x => x.synchronized);
  return active
    ? { synchronized: true, stratum: Math.min(15, active.stratum + 1), source: ipStr(active.address), associations }
    : { synchronized: false, stratum: 16, source: null, reason: associations.length ? 'no reachable NTP master' : 'no NTP servers configured', associations };
}

// Observability: diagnostic system events derived from the device's CURRENT
// state (not a time series) — the "read the evidence" layer. These are the log
// lines a real device would emit for the faults present right now.
function systemLog(net, devId) {
  const dev = net.devices[devId]; if (!dev) return [];
  const out = [];
  for (const [n, f] of Object.entries(dev.ifaces || {})) {
    if (f.errDisabled) out.push({ severity: 4, facility: 'PM', message: `%PM-4-ERR_DISABLE: security violation detected, putting ${n} in err-disable state` });
    else if (f.up === false) out.push({ severity: 3, facility: 'LINK', message: `%LINK-3-UPDOWN: Interface ${n}, changed state to down` });
  }
  const ospfOn = dev.ospf || Object.values(dev.ifaces || {}).some(f => f.ospf != null);
  for (const n of discoveryNeighbors(net, devId, 'cdp')) if (n.nativeVlan != null && n.localNative != null && n.nativeVlan !== n.localNative)
    out.push({ severity: 2, facility: 'CDP', message: `%CDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch discovered on ${n.local} (${n.localNative}), with ${n.hostname} ${n.port} (${n.nativeVlan}).` });
  for (const f of Object.entries(dev.ifaces || {})) if (f[1].errDisabled && f[1].errReason === 'bpduguard')
    out.push({ severity: 2, facility: 'SPANTREE', message: `%SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port ${f[0]} with BPDU Guard enabled. Disabling port.` });
  const dbg = dev.debugs || [];
  if (dbg.includes('ip ospf adj') || dbg.includes('ip ospf hello')) for (const p of OSPF.problems(net, devId)) out.push({ severity: 7, facility: 'DEBUG', message: `OSPF-${(dev.ospf && dev.ospf.processId) || 1} ${dbg.includes('ip ospf hello') ? 'HELLO' : 'ADJ'} ${p.iface}: ${p.peer ? 'from ' + p.peer + ': ' : ''}${p.reason}` });
  if (dbg.includes('eigrp packets')) for (const p of EIGRP.problems(net, devId)) out.push({ severity: 7, facility: 'DEBUG', message: `EIGRP: ${p.iface}: ignored packet from ${p.peer}: ${p.reason}` });
  for (const p of EIGRP.problems(net, devId)) out.push({ severity: 4, facility: 'EIGRP', message: `EIGRP neighbor problem on ${p.iface} with ${p.peer}: ${p.reason}` });
  if (ospfOn) {
    const problems = OSPF.problems(net, devId);
    for (const p of problems) out.push({ severity: 4, facility: 'OSPF', message: `OSPF adjacency problem on ${p.iface}${p.peer ? ' with ' + p.peer : ''}: ${p.reason}` });
    if (!problems.length && ospfNeighbors(net, devId).length === 0)
      out.push({ severity: 5, facility: 'OSPF', message: `%OSPF-5-ADJCHG: no neighbor reached FULL state (check interface areas, subnet and link state)` });
  }
  const bgpNeighbors = (dev.bgp && dev.bgp.neighbors) || [];
  if (bgpNeighbors.length) {
    const upCount = bgpSessions(net, devId).filter(s => s.up).length;
    if (upCount < bgpNeighbors.length) out.push({ severity: 5, facility: 'BGP', message: `%BGP-5-ADJCHANGE: ${bgpNeighbors.length - upCount} neighbor(s) not in Established state` });
  }
  return out;
}
// Per-device traffic counters, bumped as a packet is forwarded/delivered/dropped
// along a forwarding path. User-initiated pings record these; grading does not.
function recordTraffic(net, fwd) {
  const path = (fwd && fwd.path) || [];
  path.forEach((id, i) => {
    const d = net.devices[id]; if (!d) return;
    d.counters = d.counters || { forwarded: 0, delivered: 0, dropped: 0 };
    if (i === path.length - 1) { if (fwd.ok) d.counters.delivered++; else d.counters.dropped++; }
    else d.counters.forwarded++;
  });
}

// --- Device connection / flow logging -------------------------------------
// As a user-initiated flow is forwarded, every device on its path appends one
// line to its own connection log describing what it did with that flow: the
// 5-tuple, the ingress/egress interfaces, and the action it took. This is the
// simulator's analogue of a firewall/router flow log (ASA "Built/Teardown",
// iptables, NetFlow). Deterministic by design: the timestamp derives from a
// per-net sequence counter, never the wall clock, so grading and tests are
// stable. Only user traffic (e.g. `ping`) records; grading never does.

// The interface on `devId` that faces `peerId` across an L2 segment (or null).
function faceToward(net, devId, peerId) {
  if (!peerId) return null;
  const dev = net.devices[devId] || {};
  for (const name of Object.keys(dev.ifaces || {})) {
    if (l2Domain(net, devId, name).some(([pid]) => pid === peerId)) return name;
  }
  return null;
}

// Map a drop reason to a log action: DENY for an explicit policy block,
// DROP for everything else (no route, unreachable, IPS, port-security, TTL).
function classifyDrop(reason) {
  return /blocked by ACL|ASA security-level/.test(String(reason || '')) ? 'DENY' : 'DROP';
}

// A stable, wall-clock-free HH:MM:SS derived from the flow sequence number,
// so a given scenario always renders the same connection-log timestamps.
function flowClock(seq) {
  const s = 36000 + ((seq - 1) % 86400); // base 10:00:00, wrap at a day
  const p = n => String(n).padStart(2, '0');
  return p(Math.floor(s / 3600) % 24) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
}

function recordFlowLog(net, fwd, meta = {}) {
  if (!fwd || !Array.isArray(fwd.path) || !fwd.path.length) return;
  const path = fwd.path;
  net._flowSeq = (net._flowSeq || 0) + 1;
  const seq = net._flowSeq, ts = flowClock(seq);
  const src = meta.src != null ? ipStr(meta.src) : null;
  const dst = meta.dst != null ? ipStr(meta.dst) : null;
  const proto = meta.proto || 'icmp';
  const dport = meta.dport != null ? Number(meta.dport) : null;
  const bytes = Number(meta.bytes) || 0;
  path.forEach((id, i) => {
    const dev = net.devices[id]; if (!dev) return;
    const prev = path[i - 1] || null, next = path[i + 1] || null;
    const last = i === path.length - 1;
    const action = last ? (fwd.ok ? 'ACCEPT' : classifyDrop(fwd.reason)) : 'FORWARD';
    dev.flowLog = dev.flowLog || [];
    dev.flowLog.unshift({
      seq, ts, src, dst, proto, dport, bytes, action,
      in_if: faceToward(net, id, prev),
      out_if: last ? null : faceToward(net, id, next),
      reason: last && !fwd.ok ? fwd.reason : null
    });
    if (dev.flowLog.length > 50) dev.flowLog.length = 50;
  });
}

// Record a local operational event and forward it to configured, reachable collectors.
function recordSyslog(net, devId, message, severity = 6) {
  const dev = net.devices[devId]; if (!dev) return { recorded: false, forwarded: 0 };
  dev.syslog = dev.syslog || { enabled: true, hosts: [], severity: 6, local: [], forwarded: 0 };
  const cfg = dev.syslog, event = { sequence: (cfg.local.length ? cfg.local[cfg.local.length - 1].sequence : 0) + 1,
    device: dev.hostname || dev.id || devId, deviceId: devId, message: String(message), severity, timestamp: new Date().toISOString() };
  cfg.local.push(event); if (cfg.local.length > 100) cfg.local.shift();
  let forwarded = 0;
  if (cfg.enabled !== false && severity <= Number(cfg.severity ?? 6)) for (const address of cfg.hosts || []) {
    const collectorId = deviceOwning(net, address), collector = collectorId && net.devices[collectorId];
    if (!collector || !ping(net, devId, address, { proto: 'udp', dport: 514 }).ok) continue;
    if (!(collector.syslogCollector || (collector.services && collector.services[514]))) continue;
    collector.syslogEvents = collector.syslogEvents || [];
    collector.syslogEvents.push({ ...event, sourceIp: primaryAddress(dev, cfg.sourceInterface) });
    if (collector.syslogEvents.length > 500) collector.syslogEvents.shift();
    forwarded++;
  }
  cfg.forwarded = (cfg.forwarded || 0) + forwarded;
  return { recorded: true, forwarded };
}
function primaryAddress(dev, ifaceName) {
  const f = (ifaceName && dev.ifaces && dev.ifaces[ifaceName]) || Object.values(dev.ifaces || {}).find(x => x.up !== false && x.ip != null);
  return f && f.up !== false && f.ip != null ? ipStr(f.ip) : 'unassigned';
}

// A full round trip (like ICMP echo): request must arrive AND the reply must come back.
// Catches asymmetric ACLs / missing return routes, which pure one-way reachability misses.
function ping(net, srcDev, dst, base = {}) {
  const proto = base.proto || 'icmp', dport = base.dport;
  const ct = {};                                   // one-flow conntrack, so NAT can be reversed on the reply
  const srcIp = base.src != null ? base.src : base.vrf ? vrfSourceIp(net, srcDev, base.vrf, dst) : sourceIpToward(net, srcDev, dst);
  const fwd = forward(net, srcDev, { src: srcIp, dst, proto, dport }, { ct, vrf: base.vrf });
  if (!fwd.ok) return { ok: false, dir: 'request', reason: fwd.reason, forward: fwd };
  const arrivedDst = fwd.pkt ? fwd.pkt.dst : dst;  // after any DNAT
  const arrivedSrc = fwd.pkt ? fwd.pkt.src : srcIp; // after any SNAT
  const dstDev = (fwd.path && fwd.path[fwd.path.length - 1] && ownsIp(net.devices[fwd.path[fwd.path.length - 1]], arrivedDst)) ? fwd.path[fwd.path.length - 1] : deviceOwning(net, arrivedDst);
  if (!dstDev) return { ok: false, dir: 'request', reason: 'no such host' };
  const rev = forward(net, dstDev, { src: arrivedDst, dst: arrivedSrc, proto, dport }, { ct, reverse: true });
  // Overlapping addresses (VRFs): a reply that reaches another device with the same address is lost.
  const endAt = rev.ok && rev.path && rev.path[rev.path.length - 1];
  if (endAt && endAt !== srcDev && ownsIp(net.devices[endAt], arrivedSrc)) return { ok: false, to: dstDev, reason: 'reply: delivered to ' + endAt + ', another device using ' + ipStr(arrivedSrc), forward: fwd, reply: rev };
  return { ok: rev.ok, to: dstDev, reason: rev.ok ? 'reachable' : ('reply: ' + rev.reason), forward: fwd, reply: rev };
}

/* ---------- IPv6 forwarding (dual-stack basics: direct + static routes) ----------
 * A parallel hop-by-hop path over the same L2 engine. No NDP timers, NAT or v6
 * ACLs in this slice — the teaching core is addressing, static routing and
 * reachability. */
// IPv6 addresses live in the model as canonical STRINGS (so the network object
// stays JSON-serializable — no BigInt leaks into saved state); math parses them.
const eq6 = (a, b) => a != null && b != null && ip6(a) === ip6(b);
function ownsIp6(dev, dst) { return Object.values(dev.ifaces || {}).some(f => f.ip6 != null && f.up !== false && eq6(f.ip6, dst)); }
function directIface6(dev, dst) { const d = ip6(dst); if (d == null) return null; for (const [n, f] of Object.entries(dev.ifaces || {})) if (f.ip6 != null && f.up !== false && sameNet6(ip6(f.ip6), d, f.mask6)) return n; return null; }
function routeLookup6(dev, dst) { const d = ip6(dst); let best = null; for (const r of dev.routes6 || []) if (sameNet6(d, ip6(r.dest), r.prefix)) if (!best || r.prefix > best.prefix) best = r; return best; }
// IPv6 routing table: static routes plus OSPFv3 and EIGRP for IPv6, the lowest
// administrative distance winning for each prefix.
const V6R = require('./net-ipv6-routing').create({ l2Domain, ip6, ip6Str, networkOf6, stableMac, fingerprint: netFingerprint });
const MCAST = require('./net-mcast').create({ ip, ipStr, fingerprint: netFingerprint, l2Domain, ownsIp, directIface, sameNet, networkOf, globalView: d => globalView(d), routeLookupReachable: (n, id, a) => routeLookupReachable(n, id, a),
  deviceOwning: (n, a) => deviceOwning(n, a), ping: (n, d, dst, b) => ping(n, d, dst, b),
  primaryIp: (n, id) => { const d = n.devices[id]; const f = d && Object.values(d.ifaces || {}).find(x => x.ip != null && x.up !== false && x.kind !== 'loopback'); return f ? f.ip : null; } });
const QOS = require('./net-qos').create({ ipStr, fingerprint: netFingerprint, forward: (n, d, pkt, o) => forward(n, d, pkt, o), faceToward: (n, a, b) => faceToward(n, a, b),
  ping: (n, d, dst, b) => ping(n, d, dst, b), sourceIpToward: (n, d, dst) => sourceIpToward(n, d, dst), aclPermits: (dev, name, pkt, iface) => aclPermits(dev, name, pkt, iface),
  primaryIp: (n, id) => { const d = n.devices[id]; const f = d && Object.values(d.ifaces || {}).find(x => x.ip != null && x.up !== false && x.kind !== 'loopback'); return f ? f.ip : null; } });
const ACCESS = require('./net-access').create({ ping, deviceOwning, ipStr, sourceIpToward, aclPermits: (dev, name, pkt, iface) => aclPermits(dev, name, pkt, iface),
  resolve: (net, src, t) => { const r = resolveName(net, src, String(t)); return r.ok ? r.ip : null; } });
function allRoutes6(net, devId) {
  const dev = net.devices[devId];
  const cands = (dev.routes6 || []).map(r => Object.assign({ proto: 'static', ad: r.ad != null ? r.ad : 1 }, r)).concat(V6R.o3Routes(net, devId), V6R.e6Routes(net, devId));
  const best = new Map();
  for (const r of cands) { const k = ip6Str(ip6(r.dest)) + '/' + r.prefix, cur = best.get(k); if (!cur || r.ad < cur.ad) best.set(k, { ad: r.ad, list: [r] }); else if (r.ad === cur.ad) cur.list.push(r); }
  return [...best.values()].flatMap(x => x.list);
}
function routeLookup6Net(net, devId, dst) {
  const d = ip6(dst); let best = null;
  for (const r of allRoutes6(net, devId)) if (sameNet6(d, ip6(r.dest), r.prefix)) if (!best || r.prefix > best.prefix) best = r;
  return best;
}
function acl6Match(r, pkt6) {
  if (r.proto && r.proto !== 'ipv6' && r.proto !== pkt6.proto) return false;
  if (r.dport != null && r.dport !== pkt6.dport) return false;
  if (r.src && r.src !== 'any') {
    const s = pkt6.src != null ? ip6(pkt6.src) : null;
    if (s == null || !sameNet6(s, ip6(r.src.net), r.src.prefix)) return false;
  }
  if (r.dst && r.dst !== 'any') {
    const d = pkt6.dst != null ? ip6(pkt6.dst) : null;
    if (d == null || !sameNet6(d, ip6(r.dst.net), r.dst.prefix)) return false;
  }
  return true;
}
function acl6Decision(dev, dir, iface, pkt6) {
  const name = dev && dev.ifaces && dev.ifaces[iface] && dev.ifaces[iface].trafficFilter6 && dev.ifaces[iface].trafficFilter6[dir];
  if (!name) return 'allow';
  const rules = ((dev.acls6 && dev.acls6[name]) || []).slice().sort((a, b) => (a.seq || 0) - (b.seq || 0));
  for (const r of rules) if (acl6Match(r, pkt6)) { r.hits = (r.hits || 0) + 1; return r.action; }
  return 'deny';
}
function forward6(net, srcDev, dst, opts = {}) {
  let cur = srcDev; const path = [];
  const pkt6 = { src: opts.src || sourceIp6Toward(net, srcDev, dst), dst, proto: opts.proto || 'icmp', dport: opts.dport };
  for (let hop = 0; hop < 32; hop++) {
    const dev = net.devices[cur]; if (!dev) return { ok: false, path, reason: 'unknown device' };
    path.push(cur);
    if (ownsIp6(dev, dst)) return { ok: true, path, reason: 'delivered' };
    // A router only transits IPv6 when `ipv6 unicast-routing` is enabled.
    if (hop > 0 && dev.kind === 'router' && dev.ipv6Routing === false) return { ok: false, path, reason: cur + ' does not route IPv6 (ipv6 unicast-routing is disabled)' };
    let eg = directIface6(dev, dst), target = dst, via = null;
    if (!eg) {
      const r = routeLookup6Net(net, cur, dst); if (!r) return { ok: false, path, reason: 'no route to ' + dst };
      via = r.via; eg = r.iface || directIface6(dev, via); if (!eg) return { ok: false, path, reason: 'next hop not on a connected subnet' };
      target = via;
    }
    if (acl6Decision(dev, 'out', eg, pkt6) === 'deny') return { ok: false, path, reason: 'blocked by IPv6 ACL', at: cur };
    const ep = l2Domain(net, cur, eg).find(([d, i]) => { const f = net.devices[d].ifaces[i]; return f && f.up !== false && (eq6(f.ip6, target) || (via != null && ip6(V6R.linkLocal(net, d, i)) === ip6(target))); });
    if (!ep) return { ok: false, path, reason: via ? 'gateway ' + via + ' unreachable' : 'no host with that IPv6 address on the segment' };
    if (acl6Decision(net.devices[ep[0]], 'in', ep[1], pkt6) === 'deny') return { ok: false, path: path.concat(ep[0]), reason: 'blocked by IPv6 ACL', at: ep[0] };
    if (ep[0] === cur) return { ok: true, path, reason: 'delivered' };
    cur = ep[0];
  }
  return { ok: false, path, reason: 'hop limit exceeded (routing loop?)' };
}
function sourceIp6Toward(net, devId, dst) {
  const d = net.devices[devId];
  const di = directIface6(d, dst); if (di) return d.ifaces[di].ip6;
  const r = routeLookup6Net(net, devId, dst); if (r) { const gi = r.iface || directIface6(d, r.via); if (gi && d.ifaces[gi].ip6 != null) return d.ifaces[gi].ip6; }
  for (const n in d.ifaces) if (d.ifaces[n].ip6 != null) return d.ifaces[n].ip6;
  return null;
}
// Reachability over IPv6: the request must deliver and the reply must return.
function ping6(net, srcDev, dst, opts = {}) {
  const srcIp = opts.src || sourceIp6Toward(net, srcDev, dst);
  const fwd = forward6(net, srcDev, dst, { src: srcIp, proto: opts.proto, dport: opts.dport });
  if (!fwd.ok) return { ok: false, dir: 'request', reason: fwd.reason, forward: fwd };
  const dstDev = deviceOwning6(net, dst);
  if (!dstDev) return { ok: false, dir: 'request', reason: 'no such host' };
  if (srcIp == null) return { ok: false, dir: 'reply', reason: 'source has no IPv6 address' };
  const rev = forward6(net, dstDev, srcIp, { src: dst, proto: opts.proto, dport: opts.dport });
  return { ok: rev.ok, to: dstDev, reason: rev.ok ? 'reachable' : 'reply: ' + rev.reason, forward: fwd, reply: rev };
}
function ipv6FhsBlocks(net, switchId, port, kind) {
  const sw = net.devices[switchId], p = sw && sw.ifaces && sw.ifaces[port];
  if (!p) return false;
  if (kind === 'ra') return !!(p.raguard && p.raguard.enabled !== false && p.raguard.role !== 'router');
  if (kind === 'dhcpv6') return !!(p.dhcpGuard && p.dhcpGuard.enabled !== false && p.dhcpGuard.role !== 'server');
  return false;
}
function deviceOwning6(net, addr) { for (const id in net.devices) if (ownsIp6(net.devices[id], addr)) return id; return null; }

/* ---------- packet journey view model ---------- */
// A presentation-safe trace built from the same forwarding engine as ping().
// L2 switches remain transparent when the engine treats them as one segment;
// the journey never invents intermediate devices or forwarding decisions.
function packetJourney(net, srcDev, destination, opts = {}) {
  const dst = typeof destination === 'number' ? destination : ip(String(destination));
  const proto = opts.proto || 'icmp';
  const dport = opts.dport;
  const result = ping(net, srcDev, dst, { proto, dport });
  const describe = (path, direction, ok, reason) => (path || []).map((id, index) => {
    const dev = net.devices[id] || {};
    const previous = path[index - 1] || null;
    const outgoing = path[index + 1] || null;
    let ingress = null, egress = null;
    if (previous) for (const name of Object.keys(dev.ifaces || {})) {
      const peer = l2Domain(net, id, name).find(([peerId]) => peerId === previous);
      if (peer) { ingress = { local: name, peer: peer[1] }; break; }
    }
    if (outgoing) for (const name of Object.keys(dev.ifaces || {})) {
      const peer = l2Domain(net, id, name).find(([peerId]) => peerId === outgoing);
      if (peer) { egress = { local: name, peer: peer[1] }; break; }
    }
    const local = Object.entries(dev.ifaces || {}).find(([, iface]) => iface.up !== false && iface.ip != null);
    return {
      index: index + 1, deviceId: id, deviceName: dev.label || dev.hostname || id,
      kind: dev.kind || 'device', address: local ? ipStr(local[1].ip) : null,
      nextDeviceId: outgoing,
      localInterface: ingress ? ingress.local : (egress ? egress.local : null),
      peerInterface: ingress ? ingress.peer : (egress ? egress.peer : null),
      ingressInterface: ingress ? ingress.local : null,
      ingressPeerInterface: ingress ? ingress.peer : null,
      egressInterface: egress ? egress.local : null,
      egressPeerInterface: egress ? egress.peer : null,
      state: index === path.length - 1 ? (ok ? 'delivered' : 'stopped') : 'forwarded',
      direction, detail: index === path.length - 1 ? reason : (outgoing ? 'Forwarded toward ' + (net.devices[outgoing].label || net.devices[outgoing].hostname || outgoing) : 'Packet entered this device')
    };
  });
  const requestPath = result.forward && result.forward.path || [];
  const replyPath = result.reply && result.reply.path || [];
  return {
    ok: result.ok, sourceDeviceId: srcDev, destinationIp: ipStr(dst), protocol: proto,
    destinationPort: dport == null ? null : Number(dport), reason: result.reason,
    request: describe(requestPath, 'request', !!(result.forward && result.forward.ok), result.forward ? result.forward.reason : result.reason),
    reply: describe(replyPath, 'reply', !!(result.reply && result.reply.ok), result.reply ? result.reply.reason : 'Reply path not reached'),
    requestResult: result.forward ? result.forward.reason : result.reason,
    replyResult: result.reply ? result.reply.reason : 'Not attempted'
  };
}


// ---- DHCP Snooping & Dynamic ARP Inspection (simplified) ----
// A switch with dhcpSnooping.enabled records bindings when a host leases on a segment that passes through it.
// DAI drops ARP from untrusted ports that do not match a binding.
function dhcpSnoopingEnabled(net, switchId, vlan) {
  const sw = net.devices[switchId];
  if (!sw || !sw.dhcpSnooping || !sw.dhcpSnooping.enabled) return false;
  if (vlan == null) return true;
  return !sw.dhcpSnooping.vlans || sw.dhcpSnooping.vlans.includes(vlan);
}
function recordDhcpBinding(net, hostId, ifaceName, ip, mac) {
  // Record on the directly connected switch (the access switch).
  const nb = neighbor(net, hostId, ifaceName);
  if (!nb) return;
  const [swId, port] = nb;
  const sw = net.devices[swId];
  if (sw && sw.kind === 'switch' && dhcpSnoopingEnabled(net, swId)) {
    sw.dhcpBindings = sw.dhcpBindings || {};
    const p = sw.ifaces[port] || {};
    sw.dhcpBindings[hostId] = { ip, mac, iface: port, vlan: switchAccessVlan(p) };
  }
}
function daiAllows(net, switchId, port, srcIp, srcMac) {
  const sw = net.devices[switchId];
  if (!sw || !sw.dai || !sw.dai.enabled) return true;
  const p = sw.ifaces[port];
  if (p && p.daiTrust) return true; // trusted ports allow anything
  const bindings = sw.dhcpBindings || {};
  for (const b of Object.values(bindings)) {
    if (b.iface === port && b.ip === srcIp && (!srcMac || b.mac === srcMac)) return true;
  }
  return false;
}

// Stateful BFD registry owned by the network model. The registry survives
// protocol-adjacency loss, so show-bfd can report the detection transition.
// Callers advance virtual time explicitly; no wall-clock timers are used.
function bfdEstablish(net, key, localConfig, peerConfig, now = 0, metadata = {}) {
  if (!net || typeof net !== 'object' || !key) throw new TypeError('Network and BFD session key are required');
  net.bfdSessions = net.bfdSessions || {};
  const session = BFD.createSession(localConfig, peerConfig, now);
  net.bfdSessions[key] = { ...session, key, metadata: { ...metadata } };
  return net.bfdSessions[key];
}
function bfdReceive(net, key, now) {
  const session = net && net.bfdSessions && net.bfdSessions[key];
  if (!session) throw new Error('Unknown BFD session: ' + key);
  const updated = BFD.receiveControl(session, now);
  net.bfdSessions[key] = updated;
  return updated;
}
function bfdAdvance(net, now) {
  if (!net || typeof net !== 'object' || !Number.isFinite(now) || now < 0)
    throw new RangeError('BFD virtual time must be a non-negative finite number');
  net.bfdSessions = net.bfdSessions || {};
  const changed = [];
  for (const [key, session] of Object.entries(net.bfdSessions)) {
    const updated = BFD.advance(session, now);
    net.bfdSessions[key] = updated;
    if (session.state !== updated.state) changed.push({ key, state: updated.state, reason: updated.downReason, metadata: updated.metadata || {} });
  }
  net.bfdNow = now;
  return changed;
}
function bfdSessionStatus(net, key) {
  const session = net && net.bfdSessions && net.bfdSessions[key];
  if (!session) return null;
  return { key, state: session.state, deadlineAt: session.deadlineAt, lastRxAt: session.lastRxAt,
    detectionTimeMs: session.timers.detectionTimeMs, downReason: session.downReason, metadata: session.metadata || {} };
}

function bfdNeighbors(net, devId) {
  const dev = net.devices[devId]; if (!dev) return [];
  const rows = [];
  for (const n of ospfNeighbors(net, devId)) {
    const p = dev.ifaces && dev.ifaces[n.via], peer = net.devices[n.id];
    const q = peer && peer.ifaces && peer.ifaces[n.iface];
    const localOn = !!(((dev.ospf && dev.ospf.bfdAll) || (p && p.ospfBfd)) && !(p && p.ospfBfd === false));
    if (!localOn) continue;
    const peerOn = !!(peer && (((peer.ospf && peer.ospf.bfdAll) || (q && q.ospfBfd)) && !(q && q.ospfBfd === false)));
    const reason = n.state === 'EXSTART' ? 'OSPF adjacency not FULL' : !p || !p.bfd ? 'no bfd interval on ' + n.via : !peerOn ? peer.id + ' OSPF BFD disabled' : !q || !q.bfd ? 'no bfd interval on ' + n.id + '/' + n.iface : null;
    rows.push({
      peer: n.id, addr: ipStr(n.ip), iface: n.via, proto: 'OSPF',
      state: reason ? 'Down' : 'Up', reason: reason || 'Up',
      interval: p && p.bfd ? p.bfd.interval : null, minRx: p && p.bfd ? p.bfd.minRx : null, multiplier: p && p.bfd ? p.bfd.multiplier : null
    });
  }
  for (const s of bgpSessions(net, devId)) {
    const localOn = !!(s.localNeighbor && s.localNeighbor.bfd);
    if (!localOn) continue;
    const peer = net.devices[s.peer];
    const r = directIface(dev, s.ip) || (routeLookupReachable(net, devId, s.ip) && directIface(dev, routeLookupReachable(net, devId, s.ip).via)) || faceToward(net, devId, s.peer);
    const p = r && dev.ifaces && dev.ifaces[r];
    const pr = peer && (directIface(peer, s.localIp) || faceToward(net, s.peer, devId));
    const q = pr && peer.ifaces && peer.ifaces[pr];
    const peerOn = !!(s.peerNeighbor && s.peerNeighbor.bfd);
    const reason = !s.up ? 'BGP session not Established' : !p || !p.bfd ? 'no bfd interval on ' + (r || 'egress') : !peerOn ? s.peer + ' neighbor fall-over bfd not configured' : !q || !q.bfd ? 'no bfd interval on peer interface' : null;
    rows.push({
      peer: s.peer, addr: ipStr(s.ip), iface: r || '-', proto: 'BGP',
      state: reason ? 'Down' : 'Up', reason: reason || 'Up',
      interval: p && p.bfd ? p.bfd.interval : null, minRx: p && p.bfd ? p.bfd.minRx : null, multiplier: p && p.bfd ? p.bfd.multiplier : null
    });
  }
  return rows;
}

module.exports = {
  isMst, mstInstanceOf, mstRegionKey, stpPortCost, stpDefaultCost,
  ip, ipStr, maskOf, networkOf, sameNet, cidr,
  ip6, ip6Str, mask6, networkOf6, sameNet6, cidr6, ping6, forward6, acl6Decision, ipv6FhsBlocks, deviceOwning6, directIface6, ownsIp6,
  neighbor, l2Domain, arpResolve, switchAccessVlan, switchNativeVlan, switchPortAllowsVlan, switchVlanExists, spanningTree, switchMacTable, stableMac, learnMacOnSegment, ownsIp, directIface, routeLookup, routeLookupReachable, deviceOwning,
  portForwards, etherChannelStatus,
  aclDecision, forward, ping, packetJourney, sourceIpToward,
  tunnelEstablished, establishedTunnelFor, certValid, trustsCA,
  ospfNeighbors, ospfLearned, ospfAdvertised, OSPF, BGP, EIGRP, RIP, MPLS, QOS, MCAST, V6R, ACCESS, vrfNet, vrfRoutes, tunnelPeers, nhrpTable, registers, allRoutes6, allRoutes, adminDistance, isL3, sviUp, slaUp, trackUp, vrfView, vrfRouteLookup, syncSwitchState, discoveryNeighbors, portfastOn, bpduGuardOn, dhcpSnoopingEnabled, recordDhcpBinding, daiAllows, dtpAdmin, hsrpStatus, vrrpStatus, ownsVirtualIp, bfdNeighbors, bfdEstablish, bfdReceive, bfdAdvance, bfdSessionStatus,
  bgpSessions, bgpLearned, bgpAdvertised, bgpPrefixListAllows,
  resolveName, dhclient, dhcpServerFor, ntpStatus, recordSyslog, systemLog, recordTraffic, recordFlowLog, snortInspect
};
