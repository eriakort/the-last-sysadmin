// EIGRP (classic mode, IPv4) model for the Network Trainer.
//
// Modelled:
//   - interfaces join EIGRP through network statements (with wildcard);
//     passive interfaces advertise their subnet but form no neighbors
//   - neighbors need the same AS number, the same primary subnet, matching
//     K values and matching MD5 key-chain authentication; hello and hold
//     timers do not have to match (as on real EIGRP)
//   - the classic composite metric 256 × (K1·BW + K2·BW/(256−load) + K3·delay)
//     × K5/(reliability+K4), with BW = 10^7 / minimum bandwidth (kbit/s) and
//     delay = total delay in tens of microseconds, load 1, reliability 255
//   - DUAL results: feasible distance, reported distance, successors (equal
//     cost), feasible successors (RD < FD), unequal-cost load sharing with
//     variance, split horizon
//   - interface summaries (ip summary-address eigrp) with the Null0 discard
//     route, stub routing (connected, summary, static, redistributed,
//     receive-only), redistribution of connected, static and OSPF routes as
//     external (D EX, distance 170), distance eigrp <internal> <external>
//
// Not modelled: named mode, query/reply packets and stuck-in-active, SIA
// timers, wide metrics, offset-lists, IPv6 EIGRP, and the distribute-list command.
'use strict';

function create(H) {
  const { l2Domain, networkOf, sameNet, applyRouteMap } = H;
  const up = p => p.up !== false;
  const speaks = dev => !!dev && !!dev.eigrp && dev.eigrp.asn != null && (dev.kind === 'router' || (dev.kind === 'firewall' && dev.firewallOS === 'ios') || (dev.kind === 'switch' && !!dev.ipRouting));
  const isLoop = (name, p) => p.kind === 'loopback' || /^loopback/i.test(name);
  const isTunnel = (name, p) => p.kind === 'tunnel';
  const keyOf = r => r.dest + '/' + r.mask;

  // Classful major-network boundaries used by classic EIGRP auto-summary.
  function classfulNetwork(address) {
    if (address == null) return null;
    const first = address >>> 24;
    const mask = first < 128 ? 8 : first < 192 ? 16 : first < 224 ? 24 : null;
    if (mask == null) return null;
    const bits = mask === 8 ? 0xff000000 : mask === 16 ? 0xffff0000 : 0xffffff00;
    return { dest: (address & bits) >>> 0, mask };
  }
  function automaticSummaryKeys(dev, routes) {
    const out = new Set();
    if (!dev || !dev.eigrp || !dev.eigrp.autoSummary) return out;
    const routeList = Array.from(routes || []);
    for (const [name] of Object.entries(dev.ifaces || {})) {
      if (!enabled(dev, name)) continue;
      const boundary = classfulNetwork(dev.ifaces[name].ip);
      if (!boundary) continue;
      for (const r of routeList) {
        const major = classfulNetwork(r.dest);
        if (!major || r.mask <= major.mask) continue;
        if (major.dest === boundary.dest && major.mask === boundary.mask) continue;
        out.add(major.dest + '/' + major.mask);
      }
    }
    return out;
  }

  function enabled(dev, name) {
    const p = dev.ifaces[name], cfg = dev.eigrp;
    if (!p || p.ip == null || !up(p) || !cfg || p.vrf) return false;
    return (cfg.networks || []).some(n => ((p.ip & ~n.wildcard) >>> 0) === ((n.address & ~n.wildcard) >>> 0));
  }
  function passive(dev, name) {
    const o = dev.eigrp || {};
    if ((o.passiveInterfaces || []).includes(name)) return true;
    return !!o.passiveDefault && !(o.activeInterfaces || []).includes(name);
  }
  function bandwidth(name, p) {
    if (p.bandwidth != null) return p.bandwidth;
    if (isLoop(name, p)) return 8000000;
    if (isTunnel(name, p)) return 100;
    if (/^fa/i.test(name)) return 100000;
    if (/^se/i.test(name)) return 1544;
    if (/^te/i.test(name)) return 10000000;
    return 1000000;
  }
  function delayUs(name, p) {            // microseconds
    if (p.eigrpDelay != null) return p.eigrpDelay * 10;
    if (isLoop(name, p)) return 5000;
    if (isTunnel(name, p)) return 50000;
    if (/^fa/i.test(name)) return 100;
    if (/^se/i.test(name)) return 20000;
    return 10;
  }
  const kValues = dev => (dev.eigrp && dev.eigrp.k) || [1, 0, 1, 0, 0];
  function metric(dev, bw, delay) {
    const [k1, k2, k3, k4, k5] = kValues(dev);
    const bwTerm = Math.floor(10000000 / Math.max(1, bw)), delayTerm = Math.floor(delay / 10);
    let m = k1 * bwTerm + Math.floor(k2 * bwTerm / (256 - 1)) + k3 * delayTerm;
    if (k5) m = Math.floor(m * k5 / (255 + k4));
    return Math.min(4294967295, 256 * m);
  }
  function authSig(net, dev, name) {
    const p = dev.ifaces[name];
    if (p.eigrpAuthMode !== 'md5' || p.eigrpAuthAsn !== dev.eigrp.asn) return 'none';
    const chain = p.eigrpKeyChainAsn === dev.eigrp.asn ? (dev.keyChains || {})[p.eigrpKeyChain || ''] : null;
    const keys = chain ? Object.entries(chain.keys || {}).filter(([, k]) => k.string != null).sort((a, b) => Number(a[0]) - Number(b[0])) : [];
    return keys.length ? 'md5:' + keys[0][0] + ':' + keys[0][1].string : 'md5:-';
  }
  function routerId(dev) {
    if (dev.eigrp && dev.eigrp.routerId != null) return dev.eigrp.routerId;
    let loop = null, any = null;
    for (const [n, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p)) continue;
      if (isLoop(n, p)) { if (loop == null || p.ip > loop) loop = p.ip; } else if (any == null || p.ip > any) any = p.ip;
    }
    return loop != null ? loop : any != null ? any : 0;
  }

  // Neighbors on one interface, plus peers rejected and why.
  function adjacencies(net, devId, name) {
    const dev = net.devices[devId], p = dev.ifaces[name], out = { neighbors: [], rejected: [] };
    if (!speaks(dev) || !enabled(dev, name) || passive(dev, name) || isLoop(name, p)) return out;
    for (const [nd, ni] of l2Domain(net, devId, name)) {
      if (nd === devId) continue;
      const peer = net.devices[nd], q = peer && peer.ifaces[ni];
      if (!q || !speaks(peer) || !enabled(peer, ni) || passive(peer, ni)) continue;
      if (out.neighbors.some(x => x.id === nd && x.iface === ni) || out.rejected.some(x => x.id === nd && x.iface === ni)) continue;
      let reason = null;
      if (peer.eigrp.asn !== dev.eigrp.asn) reason = 'AS number mismatch (' + dev.eigrp.asn + ' vs ' + peer.eigrp.asn + ')';
      else if (!sameNet(p.ip, q.ip, p.mask) || p.mask !== q.mask) reason = 'not on a common subnet';
      else if (kValues(dev).join() !== kValues(peer).join()) reason = 'K-value mismatch';
      else if (authSig(net, dev, name) !== authSig(net, peer, ni)) reason = 'authentication mismatch';
      if (reason) out.rejected.push({ id: nd, iface: ni, ip: q.ip, reason });
      else out.neighbors.push({ id: nd, iface: ni, ip: q.ip, via: name, hold: q.eigrpHold || 3 * (q.eigrpHello || 5) });
    }
    return out;
  }

  // Routes a router originates: connected EIGRP subnets and redistributed routes.
  function originated(net, devId) {
    const dev = net.devices[devId], cfg = dev.eigrp, out = new Map();
    for (const [name, p] of Object.entries(dev.ifaces || {})) {
      if (!enabled(dev, name)) continue;
      const mask = p.mask, dest = networkOf(p.ip, mask);
      out.set(dest + '/' + mask, { dest, mask, bw: bandwidth(name, p), delay: delayUs(name, p), kind: 'connected', ext: false });
    }
    const rd = cfg.redistribute || {};
    const seed = (opt, fallback) => {
      const m = opt.metric || cfg.defaultMetric;
      return m ? { bw: m.bw, delay: m.delay * 10 } : fallback;
    };
    const exitOf = via => Object.entries(dev.ifaces).find(([, p]) => p.ip != null && up(p) && sameNet(via, p.ip, p.mask));
    const addExt = (dest, mask, s, kind, sourceTag, opt) => { const k = dest + '/' + mask; if (!s || out.has(k)) return; let r = { dest, mask, tag: sourceTag || 0, asPath: [], communities: [] }; if (opt && opt.routeMap && applyRouteMap) r = applyRouteMap(dev, opt.routeMap, r); if (r) out.set(k, { dest, mask, bw: s.bw, delay: s.delay, tag: r.tag || 0, kind, ext: true }); };
    if (rd.connected) for (const [name, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p) || enabled(dev, name)) continue;
      addExt(networkOf(p.ip, p.mask), p.mask, seed(rd.connected, { bw: bandwidth(name, p), delay: delayUs(name, p) }), 'redistributed', p.tag, rd.connected);
    }
    if (rd.static) for (const r of dev.routes || []) {
      const ex = r.via != null && exitOf(r.via);
      if (!ex) continue;
      addExt(r.dest, r.mask, seed(rd.static, { bw: bandwidth(ex[0], ex[1]), delay: delayUs(ex[0], ex[1]) }), 'static', r.tag, rd.static);
    }
    if (rd.ospf && H.ospfRoutes) for (const r of H.ospfRoutes(net, devId)) addExt(r.dest, r.mask, seed(rd.ospf, null), 'redistributed', r.tag, rd.ospf);
    return out;
  }

  // Bellman-Ford over the whole EIGRP domain until no router changes its table.
  function compute(net) {
    const speakers = Object.keys(net.devices).filter(id => speaks(net.devices[id]));
    const adj = new Map(), own = new Map();
    for (const id of speakers) {
      const dev = net.devices[id], list = [];
      for (const name of Object.keys(dev.ifaces || {})) for (const n of adjacencies(net, id, name).neighbors) list.push(n);
      adj.set(id, list); own.set(id, originated(net, id));
    }
    // A neighbor is usable only if the adjacency is seen from both sides.
    // Summaries a router originates: it ignores received copies of them.
    const ownSummaries = new Map(speakers.map(id => {
      const dev = net.devices[id], set = new Set();
      for (const [name, p] of Object.entries(dev.ifaces || {})) if (enabled(dev, name)) for (const sm of p.eigrpSummaries || []) if (sm.asn === dev.eigrp.asn) set.add(sm.dest + '/' + sm.mask);
      for (const key of automaticSummaryKeys(dev, own.get(id).values())) set.add(key);
      return [id, set];
    }));
    for (const id of speakers) adj.set(id, adj.get(id).filter(n => (adj.get(n.id) || []).some(x => x.id === id && x.ip === net.devices[id].ifaces[n.via].ip)));
    let best = new Map(speakers.map(id => [id, new Map()]));   // id -> key -> {dest,mask,bw,delay,metric,ext,via:[...] }
    let topo = new Map();
    for (let round = 0; round < 40; round++) {
      const nextTopo = new Map(speakers.map(id => [id, new Map()]));
      for (const R of speakers) {
        const rdev = net.devices[R];
        for (const n of adj.get(R)) {
          const N = n.id, ndev = net.devices[N], nIf = n.iface, ncfg = ndev.eigrp, stub = ncfg.stub;
          const offered = new Map();
          const offer = (r, kind) => {
            if (stub) {
              if (stub.receiveOnly) return;
              if (kind === 'learned') return;
              if (kind === 'connected' && !stub.connected) return;
              if (kind === 'static' && !stub.static) return;
              if (kind === 'redistributed' && !stub.redistributed) return;
              if (kind === 'summary' && !stub.summary) return;
            }
            offered.set(keyOf(r), Object.assign({}, r, { kind }));
          };
          for (const r of own.get(N).values()) offer(r, r.kind);
          const nPort = ndev.ifaces[nIf];
          for (const r of best.get(N).values()) {
            if (own.get(N).has(keyOf(r))) continue;
            const back = r.via.find(v => v.iface === nIf && v.successor);
            if (back && !nPort.eigrpNoSplitHorizon) continue;                 // split horizon
            // no ip next-hop-self eigrp: pass the original next hop on the same segment
            offer(Object.assign({}, r, { nh: back && nPort.eigrpNoNextHopSelf ? back.ip : null }), 'learned');
          }
          // Interface summaries on the advertising interface.
          for (const s of (ndev.ifaces[nIf].eigrpSummaries || []).filter(x => x.asn === ncfg.asn)) {
            const comps = [...offered.values()].filter(r => r.mask > s.mask && sameNet(r.dest, s.dest, s.mask));
            if (!comps.length) continue;
            const m = comps.reduce((a, b) => (metric(ndev, b.bw, b.delay) < metric(ndev, a.bw, a.delay) ? b : a));
            for (const c of comps) offered.delete(keyOf(c));
            offer({ dest: s.dest, mask: s.mask, bw: m.bw, delay: m.delay, ext: false }, 'summary');
          }
          // Classic EIGRP auto-summary advertises a classful major network
          // when a more-specific route crosses onto an interface in another
          // classful network. Multiple component routes collapse to one prefix.
          if (ncfg.autoSummary) {
            const boundary = classfulNetwork(nPort.ip), groups = new Map();
            if (boundary) for (const r of offered.values()) {
              const major = classfulNetwork(r.dest);
              if (!major || r.mask <= major.mask || (major.dest === boundary.dest && major.mask === boundary.mask)) continue;
              const key = major.dest + '/' + major.mask;
              if (!groups.has(key)) groups.set(key, { major, routes: [] });
              groups.get(key).routes.push(r);
            }
            for (const { major, routes: comps } of groups.values()) {
              const m = comps.reduce((a, b) => (metric(ndev, b.bw, b.delay) < metric(ndev, a.bw, a.delay) ? b : a));
              for (const c of comps) offered.delete(keyOf(c));
              offer({ dest: major.dest, mask: major.mask, bw: m.bw, delay: m.delay, ext: !!m.ext, tag: m.tag || 0 }, 'summary');
            }
          }
          const rIf = rdev.ifaces[n.via];
          for (const r of offered.values()) {
            if (own.get(R).has(keyOf(r)) && !own.get(R).get(keyOf(r)).ext) continue;
            if (ownSummaries.get(R).has(keyOf(r))) continue;
            const bw = Math.min(r.bw, bandwidth(n.via, rIf)), delay = r.delay + delayUs(n.via, rIf);
            const k = keyOf(r), t = nextTopo.get(R);
            if (!t.has(k)) t.set(k, { dest: r.dest, mask: r.mask, ext: r.ext, tag: r.tag || 0, paths: [] });
            if (r.nh === rdev.ifaces[n.via].ip) continue;
            t.get(k).paths.push({ nbr: N, ip: r.nh || n.ip, iface: n.via, bw, delay, metric: metric(rdev, bw, delay), rd: metric(ndev, r.bw, r.delay) });
          }
        }
      }
      const nextBest = new Map();
      for (const R of speakers) {
        const rdev = net.devices[R], m = new Map();
        for (const [k, t] of nextTopo.get(R)) {
          const fd = Math.min(...t.paths.map(p => p.metric));
          const v = Math.max(1, (rdev.eigrp.variance || 1));
          const sel = t.paths.filter(p => p.metric === fd || (p.metric <= v * fd && p.rd < fd));
          const bestPath = t.paths.find(p => p.metric === fd);
          m.set(k, { dest: t.dest, mask: t.mask, ext: t.ext, tag: t.tag || 0, bw: bestPath.bw, delay: bestPath.delay, metric: fd,
            via: sel.map(p => ({ ip: p.ip, iface: p.iface, metric: p.metric, successor: p.metric === fd })) });
        }
        nextBest.set(R, m);
      }
      const sig = x => JSON.stringify([...x.entries()].map(([id, m]) => [id, [...m.entries()].map(([k, r]) => [k, r.metric, r.via.map(v => v.ip + v.metric)]).sort()]));
      const done = sig(nextBest) === sig(best);
      best = nextBest; topo = nextTopo;
      if (done) break;
    }
    return { best, topo, adj, own };
  }
  const cache = new WeakMap();
  function state(net) {
    const fp = H.fingerprint(net), hit = cache.get(net);
    if (hit && hit.fp === fp) return hit.res;
    const res = compute(net);
    cache.set(net, { fp, res });
    return res;
  }

  function routes(net, devId) {
    const dev = net.devices[devId];
    if (!speaks(dev)) return [];
    const st = state(net), m = st.best.get(devId) || new Map(), cfg = dev.eigrp;
    const connected = new Set(Object.values(dev.ifaces || {}).filter(p => p.ip != null && up(p)).map(p => networkOf(p.ip, p.mask) + '/' + p.mask));
    const out = [];
    for (const [k, r] of m) {
      if (connected.has(k)) continue;
      const ad = r.ext ? (cfg.distanceExternal || 170) : (cfg.distanceInternal || 90);
      for (const v of r.via) out.push({ dest: r.dest, mask: r.mask, via: v.ip, iface: v.iface, proto: 'eigrp', code: r.ext ? 'D EX' : 'D', metric: v.metric, tag: r.tag || 0, ad });
    }
    return out.sort((a, b) => a.dest - b.dest || a.mask - b.mask);
  }
  // Topology table rows: every path with FD/RD, successor and feasibility.
  function topology(net, devId) {
    const st = state(net), t = st.topo.get(devId) || new Map(), own = st.own.get(devId) || new Map(), rows = [];
    const dev = net.devices[devId];
    for (const r of own.values()) rows.push({ dest: r.dest, mask: r.mask, fd: metric(dev, r.bw, r.delay), local: r.kind, paths: [] });
    for (const [k, e] of t) {
      if (own.has(k)) continue;
      const fd = Math.min(...e.paths.map(p => p.metric));
      rows.push({ dest: e.dest, mask: e.mask, ext: e.ext, fd, paths: e.paths.map(p => Object.assign({}, p, { successor: p.metric === fd, feasible: p.metric !== fd && p.rd < fd })).sort((a, b) => a.metric - b.metric) });
    }
    return rows.sort((a, b) => a.dest - b.dest || a.mask - b.mask);
  }
  function neighbors(net, devId) {
    const dev = net.devices[devId]; if (!speaks(dev)) return [];
    const st = state(net);
    return st.adj.get(devId) || [];
  }
  function problems(net, devId) {
    const dev = net.devices[devId]; if (!speaks(dev)) return [];
    const out = [];
    for (const name of Object.keys(dev.ifaces || {})) for (const r of adjacencies(net, devId, name).rejected) out.push({ iface: name, peer: r.id, reason: r.reason });
    return out;
  }
  // Summary discard routes a router installs (to Null0, distance 5).
  function summaries(net, devId) {
    const dev = net.devices[devId]; if (!speaks(dev)) return [];
    const st = state(net), known = [...(st.best.get(devId) || new Map()).values(), ...(st.own.get(devId) || new Map()).values()];
    const out = [];
    for (const [name, p] of Object.entries(dev.ifaces || {})) for (const s of (p.eigrpSummaries || []).filter(x => x.asn === dev.eigrp.asn)) {
      if (!enabled(dev, name)) continue;
      if (known.some(r => r.mask > s.mask && sameNet(r.dest, s.dest, s.mask)) && !out.some(x => x.dest === s.dest && x.mask === s.mask)) out.push({ dest: s.dest, mask: s.mask });
    }
    for (const key of automaticSummaryKeys(dev, known)) {
      const [dest, mask] = key.split('/').map(Number);
      if (!out.some(x => x.dest === dest && x.mask === mask)) out.push({ dest, mask });
    }
    return out;
  }
  function interfaces(net, devId) {
    const dev = net.devices[devId]; if (!speaks(dev)) return [];
    return Object.keys(dev.ifaces || {}).filter(n => enabled(dev, n)).map(n => ({ name: n, passive: passive(dev, n), peers: adjacencies(net, devId, n).neighbors.length,
      bandwidth: bandwidth(n, dev.ifaces[n]), delay: delayUs(n, dev.ifaces[n]), hello: dev.ifaces[n].eigrpHello || 5, hold: dev.ifaces[n].eigrpHold || 15, auth: dev.ifaces[n].eigrpAuthMode || null }));
  }
  return { routes, topology, neighbors, problems, summaries, interfaces, routerId, metric, kValues, enabled };
}

module.exports = { create };
