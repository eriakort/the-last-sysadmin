// IPv6 dynamic routing for the Network Trainer: OSPFv3 and EIGRP for IPv6
// (classic IOS configuration: ipv6 router ospf / ipv6 router eigrp).
//
// Modelled:
//   - EUI-64 link-local addresses per interface (or ipv6 address ... link-local);
//     neighbors form over link-local addresses, so subnets do not have to match
//   - a 32-bit router ID is required: taken from router-id, else the highest
//     IPv4 loopback/interface address; without one the process does not run
//   - OSPFv3: interface areas (ipv6 ospf <pid> area <a>), costs from ipv6 ospf
//     cost or reference bandwidth, DR/BDR roles by router ID, per-area SPF,
//     inter-area prefixes through ABRs (OI), redistribute connected/static as
//     OE2 metric 20, passive interfaces
//   - EIGRP for IPv6: interfaces with ipv6 eigrp <as>, the classic metric,
//     successors, feasible successors, variance, split horizon, redistribute
//     connected/static as D EX, shutdown under the process
//
// Not modelled: OSPFv3 address-family mode (router ospfv3), stub/NSSA areas
// and area ranges for IPv6, OSPFv3 authentication, EIGRP IPv6 stub and
// summaries, named-mode EIGRP.
'use strict';

function create(H) {
  const { l2Domain, ip6, ip6Str, networkOf6, stableMac } = H;
  const up = p => p.up !== false;
  const routes = d => d.kind === 'router' || (d.kind === 'switch' && !!d.ipRouting) || (d.kind === 'firewall' && d.firewallOS === 'ios');
  const isLoop = (n, p) => p.kind === 'loopback' || /^loopback/i.test(n);

  function linkLocal(net, devId, name) {
    const dev = net.devices[devId], p = dev.ifaces[name];
    if (p.ll6) return p.ll6;
    const b = stableMac(devId, name, dev, p).split(':').map(x => parseInt(x, 16));
    b[0] ^= 2;
    const hex = (x, y) => ((x << 8) | y).toString(16);
    return ip6Str(ip6('fe80::' + [hex(b[0], b[1]), hex(b[2], 0xff), hex(0xfe, b[3]), hex(b[4], b[5])].join(':')));
  }
  const v6On = p => up(p) && (p.ip6 != null || p.ipv6Enable || p.ll6);
  function rid(dev, key) {
    const cfg = dev[key];
    if (cfg && cfg.routerId != null) return cfg.routerId;
    let loop = null, any = null;
    for (const [n, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p)) continue;
      if (isLoop(n, p)) { if (loop == null || p.ip > loop) loop = p.ip; } else if (any == null || p.ip > any) any = p.ip;
    }
    return loop != null ? loop : any;
  }
  const bw = (n, p) => p.bandwidth != null ? p.bandwidth : isLoop(n, p) ? 8000000 : p.kind === 'tunnel' ? 100 : /^fa/i.test(n) ? 100000 : /^se/i.test(n) ? 1544 : 1000000;
  const delayUs = (n, p) => p.eigrpDelay != null ? p.eigrpDelay * 10 : isLoop(n, p) ? 5000 : p.kind === 'tunnel' ? 50000 : /^fa/i.test(n) ? 100 : /^se/i.test(n) ? 20000 : 10;
  const prefixOf = p => ({ dest: ip6Str(networkOf6(ip6(p.ip6), p.mask6)), prefix: p.isLoop ? 128 : p.mask6 });
  const keyOf = r => r.dest + '/' + r.prefix;

  /* ---------- OSPFv3 ---------- */
  const o3 = dev => routes(dev) && dev.ipv6Routing === true && dev.ospf6 && dev.ospf6.pid != null && !dev.ospf6.shutdown;
  const o3If = (dev, n) => { const p = dev.ifaces[n]; return !!p && p.ospf6 && dev.ospf6 && p.ospf6.pid === dev.ospf6.pid && v6On(p) ? String(p.ospf6.area) : null; };
  const o3Passive = (dev, n) => (dev.ospf6.passiveInterfaces || []).includes(n);
  const o3Cost = (dev, n) => { const p = dev.ifaces[n]; return p.ospf6Cost != null ? p.ospf6Cost : Math.max(1, Math.floor(((dev.ospf6.referenceBandwidth || 100) * 1000) / bw(n, p))); };
  function o3Neighbors(net, id) {
    const dev = net.devices[id], out = [];
    if (!o3(dev) || rid(dev, 'ospf6') == null) return out;
    for (const n of Object.keys(dev.ifaces)) {
      const area = o3If(dev, n); if (area == null || o3Passive(dev, n) || isLoop(n, dev.ifaces[n])) continue;
      const seg = [];
      for (const [pd, pi] of l2Domain(net, id, n)) {
        const peer = net.devices[pd];
        if (pd === id || !peer || !o3(peer) || rid(peer, 'ospf6') == null || o3If(peer, pi) !== area || o3Passive(peer, pi)) continue;
        if (rid(peer, 'ospf6') === rid(dev, 'ospf6')) continue;
        seg.push({ id: pd, iface: pi, via: n, area, rid: rid(peer, 'ospf6'), ll: linkLocal(net, pd, pi) });
      }
      const all = [rid(dev, 'ospf6'), ...seg.map(s => s.rid)].sort((a, b) => b - a), dr = all[0], bdr = all[1];
      const mine = rid(dev, 'ospf6'), role = r => r === dr ? 'DR' : r === bdr ? 'BDR' : 'DROTHER';
      for (const s of seg) {
        const full = [dr, bdr].includes(mine) || [dr, bdr].includes(s.rid);
        out.push(Object.assign(s, { role: role(s.rid), state: full ? 'FULL' : '2WAY', cost: o3Cost(dev, n) }));
      }
    }
    return out;
  }
  function o3Spf(net, root, area, memo) {
    const key = root + '|' + area; if (memo.has(key)) return memo.get(key);
    const dist = new Map([[root, { cost: 0, hops: [] }]]), done = new Set(), q = [[0, root]];
    while (q.length) {
      q.sort((a, b) => a[0] - b[0]); const [d, u] = q.shift();
      if (done.has(u)) continue; done.add(u);
      for (const n of o3Neighbors(net, u)) {
        if (n.area !== area) continue;
        const nd = d + n.cost, hop = u === root ? [{ via: n.ll, iface: n.via, dev: n.id }] : dist.get(u).hops;
        const cur = dist.get(n.id);
        if (!cur || nd < cur.cost) { dist.set(n.id, { cost: nd, hops: hop.slice() }); q.push([nd, n.id]); }
        else if (nd === cur.cost && !done.has(n.id)) for (const h of hop) if (!cur.hops.some(x => x.via === h.via)) cur.hops.push(h);
      }
    }
    memo.set(key, dist); return dist;
  }
  const o3Areas = dev => new Set(Object.keys(dev.ifaces).map(n => o3If(dev, n)).filter(a => a != null));
  const o3Abr = dev => { const a = o3Areas(dev); return a.has('0') && a.size > 1; };
  function o3Intra(net, id, area, memo) {
    const out = new Map();
    for (const [X, info] of o3Spf(net, id, area, memo)) {
      const d = net.devices[X];
      for (const [n, p] of Object.entries(d.ifaces)) {
        if (o3If(d, n) !== area || p.ip6 == null) continue;
        const pf = { dest: ip6Str(networkOf6(ip6(p.ip6), isLoop(n, p) ? 128 : p.mask6)), prefix: isLoop(n, p) ? 128 : p.mask6 };
        const c = info.cost + o3Cost(d, n), k = keyOf(pf), cur = out.get(k);
        if (!cur || c < cur.cost) out.set(k, Object.assign(pf, { cost: c, hops: info.hops, from: X }));
      }
    }
    return out;
  }
  function o3Summaries(net, X, into, memo) {      // inter-area prefixes an ABR sends into `into`
    const dev = net.devices[X], areas = o3Areas(dev), out = new Map();
    if (!o3Abr(dev) || !areas.has(into)) return out;
    for (const A of areas) if (A !== into) for (const [k, r] of o3Intra(net, X, A, memo)) if (!out.has(k) || r.cost < out.get(k).cost) out.set(k, { dest: r.dest, prefix: r.prefix, cost: r.cost });
    if (into !== '0') for (const [Y, info] of o3Spf(net, X, '0', memo)) if (Y !== X) for (const [k, r] of o3Summaries(net, Y, '0', memo))
      if (!out.has(k) || info.cost + r.cost < out.get(k).cost) out.set(k, { dest: r.dest, prefix: r.prefix, cost: info.cost + r.cost });
    return out;
  }
  function o3Routes(net, id) {
    const dev = net.devices[id];
    if (!o3(dev) || rid(dev, 'ospf6') == null) return [];
    const memo = new Map(), areas = o3Areas(dev), best = new Map();
    const own = new Set(Object.values(dev.ifaces).filter(p => p.ip6 != null && up(p)).map(p => ip6Str(networkOf6(ip6(p.ip6), p.mask6)) + '/' + p.mask6));
    const offer = (r, code, cost, hops) => {
      const k = keyOf(r); if (own.has(k) || !hops || !hops.length) return;
      const cur = best.get(k), rank = { O: 0, OI: 1, OE2: 2 };
      if (!cur || rank[code] < rank[cur.code] || (rank[code] === rank[cur.code] && cost < cur.cost)) best.set(k, { dest: r.dest, prefix: r.prefix, code, cost, hops });
    };
    for (const A of areas) for (const r of o3Intra(net, id, A, memo).values()) if (r.from !== id) offer(r, 'O', r.cost, r.hops);
    for (const A of o3Abr(dev) ? ['0'] : [...areas]) for (const [X, info] of o3Spf(net, id, A, memo)) if (X !== id)
      for (const r of o3Summaries(net, X, A, memo).values()) offer(r, 'OI', info.cost + r.cost, info.hops);
    // Externals from ASBRs anywhere in the domain, reached through this router's areas.
    const reach = T => {
      let b = null;
      for (const A of areas) {
        const s = o3Spf(net, id, A, memo);
        if (s.has(T)) { const x = s.get(T); if (!b || x.cost < b.cost) b = x; }
        for (const [X, info] of s) if (X !== id && o3Abr(net.devices[X])) for (const B of o3Areas(net.devices[X])) {
          const t = o3Spf(net, X, B, memo).get(T); if (t && (!b || info.cost + t.cost < b.cost)) b = { cost: info.cost + t.cost, hops: info.hops };
        }
      }
      return b;
    };
    for (const T of Object.keys(net.devices)) {
      const d = net.devices[T]; if (T === id || !o3(d) || !d.ospf6.redistribute) continue;
      const r = reach(T); if (!r) continue;
      for (const e of externals(d)) offer(e, 'OE2', 20, r.hops);
    }
    const out = [];
    for (const r of best.values()) for (const h of r.hops) out.push({ dest: r.dest, prefix: r.prefix, via: h.via, iface: h.iface, proto: 'ospf6', code: r.code, metric: r.cost, ad: 110 });
    return out;
  }
  function externals(d) {
    const out = [], rd = (d.ospf6 && d.ospf6.redistribute) || {};
    if (rd.connected) for (const [n, p] of Object.entries(d.ifaces)) if (p.ip6 != null && up(p) && !o3If(d, n)) out.push({ dest: ip6Str(networkOf6(ip6(p.ip6), p.mask6)), prefix: p.mask6 });
    if (rd.static) for (const r of d.routes6 || []) if (r.prefix > 0) out.push({ dest: r.dest, prefix: r.prefix });
    return out;
  }

  /* ---------- EIGRP for IPv6 ---------- */
  const e6 = dev => routes(dev) && dev.ipv6Routing === true && dev.eigrp6 && dev.eigrp6.asn != null && !dev.eigrp6.shutdown;
  const e6If = (dev, n) => { const p = dev.ifaces[n]; return !!p && dev.eigrp6 && p.eigrp6 === dev.eigrp6.asn && v6On(p); };
  const kv = d => (d.eigrp6 && d.eigrp6.k) || [1, 0, 1, 0, 0];
  const metric = (d, b, dl) => { const [k1, k2, k3, k4, k5] = kv(d), bt = Math.floor(10000000 / Math.max(1, b)), dt = Math.floor(dl / 10); let m = k1 * bt + Math.floor(k2 * bt / 255) + k3 * dt; if (k5) m = Math.floor(m * k5 / (255 + k4)); return 256 * m; };
  function e6Neighbors(net, id) {
    const dev = net.devices[id], out = [];
    if (!e6(dev) || rid(dev, 'eigrp6') == null) return out;
    for (const n of Object.keys(dev.ifaces)) {
      if (!e6If(dev, n) || (dev.eigrp6.passiveInterfaces || []).includes(n) || isLoop(n, dev.ifaces[n])) continue;
      for (const [pd, pi] of l2Domain(net, id, n)) {
        const peer = net.devices[pd];
        if (pd === id || !peer || !e6(peer) || rid(peer, 'eigrp6') == null || !e6If(peer, pi) || (peer.eigrp6.passiveInterfaces || []).includes(pi)) continue;
        if (kv(peer).join() !== kv(dev).join()) continue;
        out.push({ id: pd, iface: pi, via: n, ll: linkLocal(net, pd, pi), hold: 15 });
      }
    }
    return out;
  }
  function e6Compute(net) {
    const ids = Object.keys(net.devices).filter(id => e6(net.devices[id]) && rid(net.devices[id], 'eigrp6') != null);
    const adj = new Map(ids.map(id => [id, e6Neighbors(net, id)])), own = new Map();
    for (const id of ids) {
      const d = net.devices[id], m = new Map();
      for (const [n, p] of Object.entries(d.ifaces)) if (e6If(d, n) && p.ip6 != null) { const r = { dest: ip6Str(networkOf6(ip6(p.ip6), p.mask6)), prefix: p.mask6, bw: bw(n, p), delay: delayUs(n, p), ext: false }; m.set(keyOf(r), r); }
      const rd = d.eigrp6.redistribute || {};
      if (rd.connected) for (const [n, p] of Object.entries(d.ifaces)) if (p.ip6 != null && up(p) && !e6If(d, n)) { const r = { dest: ip6Str(networkOf6(ip6(p.ip6), p.mask6)), prefix: p.mask6, bw: bw(n, p), delay: delayUs(n, p), ext: true }; if (!m.has(keyOf(r))) m.set(keyOf(r), r); }
      if (rd.static) for (const s of d.routes6 || []) if (s.prefix > 0) { const r = { dest: s.dest, prefix: s.prefix, bw: 1000000, delay: 10, ext: true }; if (!m.has(keyOf(r))) m.set(keyOf(r), r); }
      own.set(id, m);
    }
    let best = new Map(ids.map(id => [id, new Map()])), topo = new Map();
    for (let round = 0; round < 40; round++) {
      const nt = new Map(ids.map(id => [id, new Map()]));
      for (const R of ids) for (const n of adj.get(R)) {
        const N = n.id, nd = net.devices[N], rd = net.devices[R], rIf = rd.ifaces[n.via];
        if (!adj.get(N).some(x => x.id === R)) continue;
        const offered = [...own.get(N).values(), ...[...best.get(N).values()].filter(r => !own.get(N).has(keyOf(r)) && !r.via.some(v => v.iface === n.iface && v.successor))];
        for (const r of offered) {
          if (own.get(R).has(keyOf(r)) && !own.get(R).get(keyOf(r)).ext) continue;
          const b = Math.min(r.bw, bw(n.via, rIf)), dl = r.delay + delayUs(n.via, rIf), k = keyOf(r), t = nt.get(R);
          if (!t.has(k)) t.set(k, { dest: r.dest, prefix: r.prefix, ext: r.ext, paths: [] });
          t.get(k).paths.push({ via: n.ll, iface: n.via, bw: b, delay: dl, metric: metric(rd, b, dl), rd: metric(nd, r.bw, r.delay) });
        }
      }
      const nb = new Map();
      for (const R of ids) {
        const m = new Map(), v = Math.max(1, net.devices[R].eigrp6.variance || 1);
        for (const [k, t] of nt.get(R)) {
          const fd = Math.min(...t.paths.map(p => p.metric)), bp = t.paths.find(p => p.metric === fd);
          m.set(k, { dest: t.dest, prefix: t.prefix, ext: t.ext, bw: bp.bw, delay: bp.delay, metric: fd,
            via: t.paths.filter(p => p.metric === fd || (p.metric <= v * fd && p.rd < fd)).map(p => ({ via: p.via, iface: p.iface, metric: p.metric, successor: p.metric === fd })) });
        }
        nb.set(R, m);
      }
      const sig = x => JSON.stringify([...x].map(([i, m]) => [i, [...m].map(([k, r]) => [k, r.metric, r.via.map(v => v.via)])]));
      const stable = sig(nb) === sig(best); best = nb; topo = nt; if (stable) break;
    }
    return { best, topo, own };
  }
  const cache = new WeakMap();
  function e6State(net) { const fp = H.fingerprint(net), hit = cache.get(net); if (hit && hit.fp === fp) return hit.res; const res = e6Compute(net); cache.set(net, { fp, res }); return res; }
  function e6Routes(net, id) {
    const dev = net.devices[id]; if (!e6(dev)) return [];
    const st = e6State(net), m = st.best.get(id) || new Map(), out = [];
    const own = new Set(Object.values(dev.ifaces).filter(p => p.ip6 != null && up(p)).map(p => ip6Str(networkOf6(ip6(p.ip6), p.mask6)) + '/' + p.mask6));
    for (const [k, r] of m) if (!own.has(k)) for (const v of r.via) out.push({ dest: r.dest, prefix: r.prefix, via: v.via, iface: v.iface, proto: 'eigrp6', code: r.ext ? 'EX' : 'D', metric: v.metric, ad: r.ext ? 170 : 90 });
    return out;
  }
  function e6Topology(net, id) {
    const st = e6State(net), t = st.topo.get(id) || new Map(), rows = [];
    for (const [k, e] of t) { if ((st.own.get(id) || new Map()).has(k)) continue; const fd = Math.min(...e.paths.map(p => p.metric)); rows.push({ dest: e.dest, prefix: e.prefix, fd, paths: e.paths.map(p => Object.assign({}, p, { successor: p.metric === fd, feasible: p.metric !== fd && p.rd < fd })).sort((a, b) => a.metric - b.metric) }); }
    for (const r of (st.own.get(id) || new Map()).values()) rows.push({ dest: r.dest, prefix: r.prefix, fd: metric(net.devices[id], r.bw, r.delay), local: r.ext ? 'Redistributed' : 'Connected', paths: [] });
    return rows;
  }

  return { linkLocal, rid, o3Neighbors, o3Routes, o3Cost, o3If, e6Neighbors, e6Routes, e6Topology, e6If, o3Running: o3, e6Running: e6 };
}

module.exports = { create };
