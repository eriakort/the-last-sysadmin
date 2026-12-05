'use strict';

// Bounded RIPv2 model: subnet-aware advertisements, hop-count metrics,
// split horizon, poison reverse, and triggered poison updates on route loss.
function create(H) {
  const { l2Domain, networkOf, fingerprint } = H;
  const MAX_METRIC = 16;
  const cache = new WeakMap();
  const prefixKey = r => r.dest + '/' + r.mask;
  const up = p => !!p && p.up !== false && p.errDisabled !== true;
  function enabled(dev, iface) {
    const cfg = dev && dev.rip, p = dev && dev.ifaces && dev.ifaces[iface];
    if (!cfg || !up(p) || p.ip == null) return false;
    return (cfg.networks || []).some(n => {
      const mask = (~n.wildcard) >>> 0;
      return ((p.ip & mask) >>> 0) === n.address;
    });
  }
  function interfaces(dev) {
    return Object.keys(dev && dev.ifaces || {}).filter(n => enabled(dev, n));
  }
  function adjacencies(net) {
    const out = [];
    for (const [id, dev] of Object.entries(net.devices || {})) {
      if (!dev.rip) continue;
      for (const iface of interfaces(dev)) {
        for (const [peerId, peerIface] of l2Domain(net, id, iface) || []) {
          if (peerId === id || !net.devices[peerId] || !enabled(net.devices[peerId], peerIface)) continue;
          const peer = net.devices[peerId], p = peer.ifaces[peerIface];
          if (p.ip == null) continue;
          if (!out.some(x => x.a === id && x.ai === iface && x.b === peerId && x.bi === peerIface))
            out.push({ a: id, ai: iface, b: peerId, bi: peerIface, aIp: dev.ifaces[iface].ip, bIp: p.ip });
        }
      }
    }
    return out;
  }
  function compute(net, previous) {
    const ids = Object.keys(net.devices || {}).filter(id => net.devices[id].rip).sort();
    const edges = adjacencies(net), table = new Map(ids.map(id => [id, new Map()]));
    const origins = new Map(ids.map(id => [id, []]));
    for (const id of ids) {
      const dev = net.devices[id];
      for (const iface of interfaces(dev)) {
        const p = dev.ifaces[iface], dest = networkOf(p.ip, p.mask), mask = p.mask;
        if (!origins.get(id).some(x => x.dest === dest && x.mask === mask))
          origins.get(id).push({ dest, mask, metric: 1, origin: id, originIface: iface, path: [id], via: null, iface: null, connected: true });
      }
      for (const r of origins.get(id)) table.get(id).set(prefixKey(r), r);
    }
    // Synchronous Bellman-Ford rounds; path tracking prevents loops and 16 is
    // infinity, never a usable route. The fixed point is deterministic.
    for (let round = 0; round < Math.max(1, ids.length * 15); round++) {
      let changed = false;
      const next = new Map(ids.map(id => [id, new Map(table.get(id))]));
      for (const edge of edges) {
        for (const [from, outIface, to, inIface, peerIp] of [
          [edge.a, edge.ai, edge.b, edge.bi, edge.aIp],
          [edge.b, edge.bi, edge.a, edge.ai, edge.bIp]
        ]) {
          const sender = net.devices[from], receiver = net.devices[to];
          for (const route of table.get(from).values()) {
            if ((sender.rip.passiveInterfaces || []).includes(outIface)) continue;
            if (route.connected && route.originIface === outIface) continue;
            if (!route.connected && route.iface === outIface && sender.ifaces[outIface].ripSplitHorizon !== false) continue;
            if (route.path.includes(to)) continue;
            const metric = route.metric + 1;
            if (metric >= MAX_METRIC) continue;
            const candidate = { dest: route.dest, mask: route.mask, metric, origin: route.origin,
              originIface: route.originIface, path: route.path.concat(to), via: peerIp, iface: inIface, connected: false };
            const key = prefixKey(candidate), cur = next.get(to).get(key);
            if (!cur || metric < cur.metric || (metric === cur.metric && String(from).localeCompare(String(cur.path[cur.path.length - 2])) < 0)) {
              next.get(to).set(key, candidate); changed = true;
            }
          }
        }
      }
      for (const id of ids) table.set(id, next.get(id));
      if (!changed) break;
    }
    // A changed topology can invalidate a previously installed path. Preserve
    // one triggered-update snapshot (metric 16) on surviving outbound links.
    // Keep a triggered update visible while its prefix remains absent. Other
    // simulator activity can cause harmless recomputations before the learner
    // inspects the update; dropping the snapshot on the next fingerprint change
    // would make the evidence timing-dependent. Clear it once the route returns
    // or its advertising interface is no longer active.
    const poisoned = (previous && previous.poisoned || []).filter(p => {
      const dev = net.devices[p.from];
      return dev && table.has(p.from) && !table.get(p.from).has(p.dest + '/' + p.mask) &&
        interfaces(dev).includes(p.iface) && !(dev.rip.passiveInterfaces || []).includes(p.iface);
    });
    const poisonKey = p => [p.from, p.iface, p.dest, p.mask].join('|');
    const poisonKeys = new Set(poisoned.map(poisonKey));
    if (previous) for (const id of ids) {
      const now = table.get(id), old = previous.table.get(id);
      if (!old) continue;
      for (const route of old.values()) {
        if (now.has(prefixKey(route))) continue;
        const failedIface = route.connected ? route.originIface : route.iface;
        for (const iface of interfaces(net.devices[id])) {
          if (iface === failedIface) continue; // failed origin or old next-hop interface
          const p = { from: id, iface, dest: route.dest, mask: route.mask, metric: MAX_METRIC, triggered: true, reason: 'route-invalidated' };
          if (!poisonKeys.has(poisonKey(p))) { poisoned.push(p); poisonKeys.add(poisonKey(p)); }
        }
      }
    }
    return { table, edges, poisoned };
  }
  function state(net) {
    const fp = fingerprint(net), hit = cache.get(net);
    if (hit && hit.fp === fp) return hit.res;
    const res = compute(net, hit && hit.res);
    cache.set(net, { fp, res });
    return res;
  }
  function routes(net, devId) {
    const dev = net.devices[devId]; if (!dev || !dev.rip) return [];
    return [...(state(net).table.get(devId) || new Map()).values()]
      .filter(r => !r.connected)
      .map(r => ({ dest: r.dest, mask: r.mask, via: r.via, iface: r.iface, proto: 'rip', code: 'R', metric: r.metric, ad: 120, tag: 0 }))
      .sort((a, b) => a.dest - b.dest || a.mask - b.mask);
  }
  function neighbors(net, devId) {
    return state(net).edges.filter(e => e.a === devId || e.b === devId)
      .map(e => e.a === devId ? { id: e.b, ip: e.bIp, iface: e.ai, peerIface: e.bi } : { id: e.a, ip: e.aIp, iface: e.bi, peerIface: e.ai });
  }
  function advertisements(net, devId) {
    const st = state(net), dev = net.devices[devId]; if (!dev || !dev.rip) return [];
    const out = [];
    for (const iface of interfaces(dev)) {
      if ((dev.rip.passiveInterfaces || []).includes(iface)) continue;
      const peers = st.edges.filter(e => (e.a === devId && e.ai === iface) || (e.b === devId && e.bi === iface));
      for (const route of (st.table.get(devId) || new Map()).values()) {
        if (route.connected && route.originIface === iface) continue;
        if (!route.connected && route.iface === iface) {
          if (dev.ifaces[iface].ripPoisonReverse) {
            out.push({ iface, dest: route.dest, mask: route.mask, metric: MAX_METRIC, kind: 'poison-reverse' });
            continue;
          }
          if (dev.ifaces[iface].ripSplitHorizon !== false) continue;
        }
        out.push({ iface, dest: route.dest, mask: route.mask, metric: route.metric, kind: 'update' });
      }
      // An interface with no current peer still has no recipient; only expose
      // triggered poison on interfaces that currently have a RIP neighbor.
      if (!peers.length) continue;
    }
    for (const p of st.poisoned) if (p.from === devId && interfaces(dev).includes(p.iface) && !(dev.rip.passiveInterfaces || []).includes(p.iface))
      out.push({ iface: p.iface, dest: p.dest, mask: p.mask, metric: MAX_METRIC, kind: 'triggered-poison' });
    return out.sort((a, b) => a.iface.localeCompare(b.iface) || a.dest - b.dest || a.mask - b.mask || a.metric - b.metric);
  }
  function database(net, devId) {
    const st = state(net), table = st.table.get(devId) || new Map();
    return [...table.values()].map(r => ({ dest: r.dest, mask: r.mask, metric: r.metric, via: r.via, iface: r.iface, connected: !!r.connected }))
      .sort((a, b) => a.dest - b.dest || a.mask - b.mask);
  }
  return { routes, neighbors, advertisements, database, interfaces, maxMetric: MAX_METRIC };
}
module.exports = { create };
