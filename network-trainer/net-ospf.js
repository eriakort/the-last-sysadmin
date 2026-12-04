// OSPFv2 link-state model for the Network Trainer.
//
// Modelled:
//   - hello checks: area, subnet/mask, hello/dead timers, stub flag,
//     authentication type and key, duplicate router ID, passive interfaces
//   - network types broadcast and point-to-point (mismatched types form a FULL
//     adjacency but no usable routes, as on real IOS), DR/BDR election by
//     priority then router ID, 2WAY between DROTHERs, priority 0
//   - MTU mismatch (stuck in EXSTART) unless the router with the smaller MTU
//     has `ip ospf mtu-ignore`
//   - per-area SPF with interface costs (cost or reference-bandwidth/bandwidth)
//     and equal-cost paths
//   - ABRs: summaries between areas, area ranges (with not-advertise), stub,
//     totally stubby, NSSA and NSSA no-summary areas, area default-cost
//   - ASBRs: redistribute static/connected, default-information originate,
//     E1/E2 and N1/N2 externals, NSSA type-7 to type-5 translation at the ABR
//   - loopbacks advertised as /32 unless `ip ospf network point-to-point`
//
// Not modelled: virtual links, LSA ageing and sequence numbers, demand
// circuits, non-broadcast neighbors, summary-address on ASBRs, forwarding
// addresses, DR preemption history (the election is recomputed each time).
'use strict';

const BACKBONE = '0';

function create(H) {
  const { l2Domain, networkOf, sameNet, directIface, applyRouteMap } = H;
  let bgpSource = null;   // set by net-model once BGP exists: eBGP routes for redistribute bgp
  let eigrpSource = null; // set by net-model once EIGRP exists: installed EIGRP routes for redistribute eigrp

  const normArea = a => {
    if (a == null) return null;
    const s = String(a);
    if (/^\d+$/.test(s)) return String(Number(s));
    const p = s.split('.').map(Number);
    if (p.length === 4 && p.every(x => Number.isInteger(x) && x >= 0 && x <= 255)) return String(((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]);
    return s;
  };
  const up = p => p.up !== false;
  const peerCapable = dev => !!dev && (dev.kind === 'router' || (dev.kind === 'firewall' && dev.firewallOS === 'ios') || (dev.kind === 'switch' && !!dev.ipRouting));
  const isLoop = (name, p) => p.kind === 'loopback' || /^loopback/i.test(name);
  const isTunnel = (name, p) => p.kind === 'tunnel';
  const areaOf = (dev, name) => { const p = dev.ifaces[name]; return p && p.ospf != null ? normArea(p.ospf) : null; };
  const active = (dev, name) => { const p = dev.ifaces[name]; return !!p && p.ospf != null && p.ip != null && up(p) && !p.vrf; };

  function routerId(dev) {
    if (dev.ospf && dev.ospf.routerId != null) return dev.ospf.routerId;
    let loop = null, any = null;
    for (const [n, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p)) continue;
      if (isLoop(n, p)) { if (loop == null || p.ip > loop) loop = p.ip; }
      else if (any == null || p.ip > any) any = p.ip;
    }
    return loop != null ? loop : any != null ? any : 0;
  }
  function bandwidth(name, p) {
    if (p.bandwidth != null) return p.bandwidth;            // kbit/s
    if (isLoop(name, p)) return 8000000;
    if (isTunnel(name, p)) return 100;
    if (/^fa/i.test(name)) return 100000;
    if (/^se/i.test(name)) return 1544;
    if (/^te/i.test(name)) return 10000000;
    return 1000000;
  }
  const refBw = dev => (dev.ospf && dev.ospf.referenceBandwidth) || 100;   // Mbit/s
  function cost(dev, name) {
    const p = dev.ifaces[name];
    if (p.ospfCost != null) return p.ospfCost;
    return Math.max(1, Math.min(65535, Math.floor(refBw(dev) * 1000 / bandwidth(name, p))));
  }
  function netType(dev, name) {
    const p = dev.ifaces[name];
    if (p.ospfNetwork) return p.ospfNetwork;
    if (isLoop(name, p)) return 'loopback';
    if (isTunnel(name, p)) return 'point-to-point';
    return 'broadcast';
  }
  const multiAccess = t => t === 'broadcast' || t === 'non-broadcast';
  const helloOf = (dev, name) => { const p = dev.ifaces[name]; return p.ospfHello || (['point-to-multipoint', 'non-broadcast'].includes(netType(dev, name)) ? 30 : 10); };
  const deadOf = (dev, name) => dev.ifaces[name].ospfDead || 4 * helloOf(dev, name);
  const priority = p => p.ospfPriority == null ? 1 : p.ospfPriority;
  const mtu = p => p.mtu || 1500;
  const areaCfg = (dev, area) => (dev.ospf && dev.ospf.areas && dev.ospf.areas[area]) || {};
  const areaType = (dev, area) => area === BACKBONE ? 'normal' : (areaCfg(dev, area).type || 'normal');
  function authOf(dev, name, area) {
    const p = dev.ifaces[name];
    const type = p.ospfAuth || areaCfg(dev, area).auth || 'null';
    if (type === 'md5') { const k = p.ospfMd5Key; return { type, sig: 'md5:' + (k ? k.id + ':' + k.key : '-') }; }
    if (type === 'text') return { type, sig: 'text:' + (p.ospfAuthKey || '') };
    return { type: 'null', sig: 'null' };
  }
  function passive(dev, name) {
    const o = dev.ospf || {};
    if ((o.passiveInterfaces || []).includes(name)) return true;
    return !!o.passiveDefault && !(o.activeInterfaces || []).includes(name);
  }
  function areasOf(dev) {
    const s = new Set();
    for (const name of Object.keys(dev.ifaces || {})) if (active(dev, name)) s.add(areaOf(dev, name));
    return s;
  }
  const isABR = dev => { const a = areasOf(dev); return a.has(BACKBONE) && a.size > 1; };

  const newMemo = opts => ({ seg: new Map(), spf: new Map(), intra: new Map(), sum: new Map(), ext: new Map(), noBgp: !!(opts && opts.noBgp), noEigrp: !!(opts && opts.noEigrp) });

  // Hello-packet checks between two interfaces on the same segment.
  function helloMismatch(a, ai, b, bi) {
    const pa = a.ifaces[ai], pb = b.ifaces[bi];
    const aa = areaOf(a, ai), ab = areaOf(b, bi);
    const sa = authOf(a, ai, aa), sb = authOf(b, bi, ab);
    if (sa.type !== sb.type) return 'authentication type mismatch';
    if (sa.sig !== sb.sig) return 'authentication key mismatch';
    if (aa !== ab) return 'area mismatch (area ' + aa + ' vs area ' + ab + ')';
    const bothP2p = netType(a, ai) === 'point-to-point' && netType(b, bi) === 'point-to-point';
    if (!sameNet(pa.ip, pb.ip, Math.min(pa.mask, pb.mask))) return 'different subnets';
    if (pa.mask !== pb.mask && !bothP2p) return 'subnet mask mismatch';
    if (helloOf(a, ai) !== helloOf(b, bi) || deadOf(a, ai) !== deadOf(b, bi)) return 'hello/dead timer mismatch';
    if (areaType(a, aa) !== areaType(b, ab)) return 'stub area flag mismatch';
    if (routerId(a) === routerId(b)) return 'duplicate router ID';
    return null;
  }

  // One router's view of one OSPF interface: neighbors, DR/BDR and its role.
  function segment(net, devId, name, memo) {
    const key = devId + '|' + name;
    if (memo.seg.has(key)) return memo.seg.get(key);
    const dev = net.devices[devId], p = dev.ifaces[name], type = netType(dev, name);
    const res = { devId, iface: name, type, area: areaOf(dev, name), neighbors: [], rejected: [], dr: null, bdr: null, role: 'DOWN', passive: passive(dev, name) };
    memo.seg.set(key, res);
    if (!active(dev, name)) return res;
    if (type === 'loopback') { res.role = 'LOOP'; return res; }
    const me = { id: devId, iface: name, ip: p.ip, rid: routerId(dev), pri: priority(p) };
    const seen = [];
    if (!res.passive) {
      for (const [nd, ni] of l2Domain(net, devId, name)) {
        if (nd === devId) continue;
        const peer = net.devices[nd], q = peer && peer.ifaces[ni];
        if (H.bfdPeerUp && !H.bfdPeerUp(net, devId, name, nd, ni)) {
          res.rejected.push({ id: nd, iface: ni, ip: q && q.ip, reason: 'BFD session Down' });
          continue;
        }
        if (!peerCapable(peer) || !q || q.ospf == null || q.ip == null || !up(q) || passive(peer, ni) || netType(peer, ni) === 'loopback') continue;
        if (seen.some(s => s.id === nd && s.iface === ni)) continue;
        const why = helloMismatch(dev, name, peer, ni);
        if (why) { res.rejected.push({ id: nd, iface: ni, ip: q.ip, reason: why }); continue; }
        seen.push({ id: nd, iface: ni, ip: q.ip, rid: routerId(peer), pri: priority(q), type: netType(peer, ni), mtu: mtu(q), mtuIgnore: !!q.ospfMtuIgnore });
      }
    }
    const same = (x, y) => !!x && !!y && x.id === y.id && x.iface === y.iface;
    if (multiAccess(type)) {
      const cands = [me, ...seen.filter(n => multiAccess(n.type))].filter(x => x.pri > 0)
        .sort((x, y) => y.pri - x.pri || y.rid - x.rid);
      res.dr = cands[0] || null; res.bdr = cands[1] || null;
      res.role = same(res.dr, me) ? 'DR' : same(res.bdr, me) ? 'BDR' : 'DROTHER';
    } else res.role = type === 'point-to-multipoint' ? 'P2MP' : 'P2P';
    for (const n of seen) {
      const lower = mtu(p) === n.mtu ? null : mtu(p) < n.mtu ? 'me' : 'peer';
      const mtuBlocked = lower === 'me' ? !p.ospfMtuIgnore : lower === 'peer' ? !n.mtuIgnore : false;
      let state, peerRole = '-';
      if (multiAccess(type)) {
        peerRole = same(res.dr, n) ? 'DR' : same(res.bdr, n) ? 'BDR' : 'DROTHER';
        const adjacent = ['DR', 'BDR'].includes(res.role) || ['DR', 'BDR'].includes(peerRole);
        state = !adjacent ? '2WAY' : mtuBlocked ? 'EXSTART' : 'FULL';
      } else state = mtuBlocked ? 'EXSTART' : 'FULL';
      const full = state === 'FULL';
      const typeOk = multiAccess(type) === multiAccess(n.type);
      res.neighbors.push({ id: n.id, iface: n.iface, ip: n.ip, via: name, area: res.area, rid: n.rid, pri: n.pri,
        role: peerRole, state, display: state + '/' + (peerRole === '-' ? '  -' : peerRole), full, linkOk: full && typeOk,
        typeMismatch: !typeOk, mtuBlocked, dead: deadOf(dev, name) });
    }
    // A point-to-point network with more than one neighbor (OSPF on an mGRE
    // tunnel left at its default type) cannot keep its adjacencies.
    if (type === 'point-to-point' && res.neighbors.length > 1) for (const n of res.neighbors) { n.linkOk = false; n.p2pOverloaded = true; }
    return res;
  }

  function edges(net, node, area, memo) {
    const out = [];
    if (node.startsWith('r:')) {
      const id = node.slice(2), dev = net.devices[id];
      for (const name of Object.keys(dev.ifaces || {})) {
        if (!active(dev, name) || areaOf(dev, name) !== area) continue;
        const seg = segment(net, id, name, memo), c = cost(dev, name);
        if (seg.type === 'point-to-point' || seg.type === 'point-to-multipoint') {
          for (const n of seg.neighbors) if (n.linkOk) out.push({ to: 'r:' + n.id, cost: c, hop: { ip: n.ip, via: name } });
        } else if (multiAccess(seg.type) && seg.dr) {
          const attached = seg.role === 'DR' ? seg.neighbors.some(n => n.linkOk) : seg.neighbors.some(n => n.linkOk && n.role === 'DR');
          if (attached) out.push({ to: 'n:' + seg.dr.id + '|' + seg.dr.iface, cost: c, hop: { ip: null, via: name } });
        }
      }
    } else {
      const [drId, drIf] = node.slice(2).split('|');
      const dr = net.devices[drId], seg = segment(net, drId, drIf, memo);
      out.push({ to: 'r:' + drId, cost: 0, hop: { ip: dr.ifaces[drIf].ip } });
      for (const n of seg.neighbors) if (n.linkOk) out.push({ to: 'r:' + n.id, cost: 0, hop: { ip: n.ip } });
    }
    return out;
  }

  // Dijkstra inside one area, keeping every equal-cost first hop.
  function spf(net, rootId, area, memo) {
    const key = rootId + '|' + area;
    if (memo.spf.has(key)) return memo.spf.get(key);
    const root = 'r:' + rootId, dist = new Map([[root, 0]]), hops = new Map([[root, []]]), done = new Set();
    const queue = [[0, root]];
    while (queue.length) {
      queue.sort((a, b) => a[0] - b[0]);
      const [d, node] = queue.shift();
      if (done.has(node)) continue;
      done.add(node);
      const parent = hops.get(node);
      for (const e of edges(net, node, area, memo)) {
        if (e.to === root) continue;
        let h;
        if (node === root) h = [{ ip: e.hop.ip, via: e.hop.via }];
        else if (parent.length && parent[0].ip == null) h = parent.map(ph => ({ ip: e.hop.ip, via: ph.via }));
        else h = parent;
        const nd = d + e.cost;
        if (!dist.has(e.to) || nd < dist.get(e.to)) { dist.set(e.to, nd); hops.set(e.to, h.slice()); queue.push([nd, e.to]); }
        else if (nd === dist.get(e.to) && !done.has(e.to)) {
          const cur = hops.get(e.to);
          for (const x of h) if (!cur.some(y => y.ip === x.ip && y.via === x.via)) cur.push(x);
        }
      }
    }
    const routers = new Map();
    for (const [node, d] of dist) if (node.startsWith('r:')) routers.set(node.slice(2), { cost: d, hops: hops.get(node) });
    memo.spf.set(key, routers);
    return routers;
  }

  const keyOf = r => r.dest + '/' + r.mask;
  function put(map, r) {
    const k = keyOf(r), cur = map.get(k);
    if (!cur || r.cost < cur.cost) { map.set(k, Object.assign({}, r, { hops: (r.hops || []).slice() })); return; }
    if (r.cost === cur.cost && r.hops) for (const x of r.hops) if (!cur.hops.some(y => y.ip === x.ip && y.via === x.via)) cur.hops.push(x);
  }

  // Intra-area view of `rootId` in `area`: reachable routers and their prefixes.
  function intra(net, rootId, area, memo) {
    const key = rootId + '|' + area;
    if (memo.intra.has(key)) return memo.intra.get(key);
    const routers = spf(net, rootId, area, memo), prefixes = new Map();
    for (const [X, info] of routers) {
      const dev = net.devices[X];
      for (const [name, p] of Object.entries(dev.ifaces || {})) {
        if (!active(dev, name) || areaOf(dev, name) !== area) continue;
        const mask = netType(dev, name) === 'loopback' ? 32 : p.mask;
        put(prefixes, { dest: networkOf(p.ip, mask), mask, cost: info.cost + cost(dev, name), hops: info.hops, from: X });
      }
    }
    const res = { routers, prefixes };
    memo.intra.set(key, res);
    return res;
  }

  // Type-3 summaries an ABR originates into `into`.
  function summariesFrom(net, X, into, memo) {
    const key = X + '>' + into;
    if (memo.sum.has(key)) return memo.sum.get(key);
    const dev = net.devices[X], areas = areasOf(dev), out = new Map();
    memo.sum.set(key, []);
    if (!(areas.has(BACKBONE) && areas.size > 1) || !areas.has(into)) return [];
    const cfg = areaCfg(dev, into), type = areaType(dev, into);
    const defaultCost = cfg.defaultCost != null ? cfg.defaultCost : 1;
    if (type === 'stub' || (type === 'nssa' && cfg.noSummary)) put(out, { dest: 0, mask: 0, cost: defaultCost, isDefault: true });
    if (!((type === 'stub' || type === 'nssa') && cfg.noSummary)) {
      for (const B of areas) {
        if (B === into) continue;
        const ranges = areaCfg(dev, B).ranges || [], hits = new Map();
        for (const r of intra(net, X, B, memo).prefixes.values()) {
          const rg = ranges.find(g => r.mask >= g.mask && sameNet(r.dest, g.dest, g.mask));
          if (rg) { const k = keyOf(rg), prev = hits.get(k); hits.set(k, { rg, cost: Math.max(prev ? prev.cost : 0, r.cost) }); continue; }
          put(out, { dest: r.dest, mask: r.mask, cost: r.cost });
        }
        for (const { rg, cost: c } of hits.values()) if (!rg.notAdvertise) put(out, { dest: rg.dest, mask: rg.mask, cost: c });
      }
      if (into !== BACKBONE) for (const r of interFromBackbone(net, X, memo).values()) put(out, { dest: r.dest, mask: r.mask, cost: r.cost });
    }
    const list = [...out.values()].map(r => ({ dest: r.dest, mask: r.mask, cost: r.cost, isDefault: !!r.isDefault }));
    memo.sum.set(key, list);
    return list;
  }
  function intraKeys(net, X, memo) {
    const keys = new Set();
    for (const A of areasOf(net.devices[X])) for (const k of intra(net, X, A, memo).prefixes.keys()) keys.add(k);
    return keys;
  }
  // Inter-area routes an ABR learns from other ABRs' summaries in area 0.
  function interFromBackbone(net, X, memo) {
    const out = new Map(), own = intraKeys(net, X, memo);
    for (const [Y, info] of intra(net, X, BACKBONE, memo).routers) {
      if (Y === X) continue;
      for (const s of summariesFrom(net, Y, BACKBONE, memo)) {
        if (own.has(keyOf(s))) continue;
        put(out, { dest: s.dest, mask: s.mask, cost: info.cost + s.cost, hops: info.hops, from: Y });
      }
    }
    return out;
  }

  // External LSAs a router originates as an ASBR (before scoping to areas).
  function externalsOf(net, X, memo) {
    const dev = net.devices[X], o = dev.ospf || {}, rd = o.redistribute || {}, out = new Map();
    const add = (dest, mask, opt, isDefault, sourceTag) => {
      const k = dest + '/' + mask;
      let route = { dest, mask, tag: sourceTag == null ? 0 : sourceTag, asPath: [], communities: [],
        metric: opt.metric != null ? opt.metric : (isDefault ? 1 : 20), mtype: opt.metricType || 2, isDefault: !!isDefault };
      if (opt.routeMap && applyRouteMap) route = applyRouteMap(dev, opt.routeMap, route);
      if (route && !out.has(k)) out.set(k, { dest, mask, tag: route.tag || 0, metric: route.metric, mtype: route.mtype, isDefault: !!isDefault });
    };
    if (rd.static) for (const r of dev.routes || []) {
      if (r.mask === 0 || r.via == null || !directIface(dev, r.via)) continue;
      add(r.dest, r.mask, rd.static, false, r.tag);
    }
    if (rd.connected) for (const [name, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p) || p.ospf != null) continue;
      const mask = isLoop(name, p) ? 32 : p.mask;
      add(networkOf(p.ip, mask), mask, rd.connected, false, p.tag);
    }
    if (rd.bgp && !(memo && memo.noBgp) && bgpSource) for (const r of bgpSource(net, X)) {
      if (r.mask === 0) continue;
      add(r.dest, r.mask, rd.bgp, false, r.tag);
    }
    if (rd.eigrp && !(memo && memo.noEigrp) && eigrpSource) for (const r of eigrpSource(net, X, rd.eigrp.asn)) {
      if (r.mask === 0) continue;
      add(r.dest, r.mask, rd.eigrp, false, r.tag);
    }
    if (o.defaultOriginate && (o.defaultOriginate.always || (dev.routes || []).some(r => r.mask === 0 && (r.via == null || directIface(dev, r.via)))))
      add(0, 0, o.defaultOriginate, true);
    return [...out.values()];
  }
  const isASBR = dev => { const o = dev.ospf || {}, rd = o.redistribute || {}; return !!(o.defaultOriginate || rd.static || rd.connected || rd.bgp || rd.eigrp); };
  const ospfRouters = net => Object.keys(net.devices).filter(id => peerCapable(net.devices[id]) && areasOf(net.devices[id]).size);

  // Type-5 LSAs in the domain: ASBRs attached to a normal area, plus NSSA ABR translations.
  function type5(net, memo) {
    if (memo.ext.has('5')) return memo.ext.get('5');
    const list = [];
    for (const X of ospfRouters(net)) {
      const dev = net.devices[X], areas = [...areasOf(dev)];
      if (isASBR(dev) && areas.some(a => areaType(dev, a) === 'normal'))
        for (const e of externalsOf(net, X, memo)) list.push(Object.assign({ origin: X }, e));
      if (isABR(dev)) for (const N of areas) {
        if (areaType(dev, N) !== 'nssa') continue;
        for (const e of type7(net, N, X, memo)) if (!e.isDefault && e.origin !== X) list.push(Object.assign({}, e, { origin: X, translatedFrom: e.origin }));
      }
    }
    memo.ext.set('5', list);
    return list;
  }
  // Type-7 LSAs inside NSSA `N`, as seen from router `viewer`.
  function type7(net, N, viewer, memo) {
    const list = [];
    for (const [Y] of intra(net, viewer, N, memo).routers) {
      const dev = net.devices[Y];
      if (areaType(dev, N) !== 'nssa') continue;
      if (isASBR(dev)) for (const e of externalsOf(net, Y, memo)) if (!e.isDefault) list.push(Object.assign({ origin: Y }, e));
      const cfg = areaCfg(dev, N);
      if (isABR(dev) && cfg.nssaDefault) list.push({ origin: Y, dest: 0, mask: 0, metric: 1, mtype: 2, isDefault: true });
    }
    return list;
  }

  // Cost and first hops from `self` to router `T`, across at most area-0 transit.
  function toRouter(net, self, T, memo) {
    let best = null;
    const offer = (c, hops) => {
      if (!best || c < best.cost) best = { cost: c, hops: hops.slice() };
      else if (c === best.cost) for (const x of hops) if (!best.hops.some(y => y.ip === x.ip && y.via === x.via)) best.hops.push(x);
    };
    const reachFromAbr = X => {
      let b = null;
      const dev = net.devices[X];
      for (const B of areasOf(dev)) { const r = intra(net, X, B, memo).routers.get(T); if (r && (b == null || r.cost < b)) b = r.cost; }
      if (areasOf(dev).has(BACKBONE)) for (const [Y, info] of intra(net, X, BACKBONE, memo).routers) {
        if (Y === X || !isABR(net.devices[Y])) continue;
        for (const B of areasOf(net.devices[Y])) { const r = intra(net, Y, B, memo).routers.get(T); if (r && (b == null || info.cost + r.cost < b)) b = info.cost + r.cost; }
      }
      return b;
    };
    const me = net.devices[self];
    for (const A of areasOf(me)) {
      const ia = intra(net, self, A, memo);
      const direct = ia.routers.get(T);
      if (direct) offer(direct.cost, direct.hops);
      for (const [X, info] of ia.routers) {
        if (X === self || X === T || !isABR(net.devices[X])) continue;
        const r = reachFromAbr(X);
        if (r != null) offer(info.cost + r, info.hops);
      }
    }
    return best;
  }

  // Every OSPF route `devId` installs (before administrative-distance selection).
  function routes(net, devId, opts) {
    const dev = net.devices[devId];
    if (!dev || !dev.ifaces) return [];
    const areas = areasOf(dev);
    if (!areas.size) return [];
    const memo = newMemo(opts);
    const connected = new Set();
    for (const [name, p] of Object.entries(dev.ifaces)) if (p.ip != null && up(p)) { connected.add(networkOf(p.ip, p.mask) + '/' + p.mask); if (isLoop(name, p)) connected.add(p.ip + '/32'); }
    const chosen = new Map();
    const intraMap = new Map();
    for (const A of areas) for (const r of intra(net, devId, A, memo).prefixes.values()) if (r.from !== devId) put(intraMap, r);
    for (const [k, r] of intraMap) if (!connected.has(k)) chosen.set(k, Object.assign(r, { code: 'O', metric: r.cost }));
    const abr = isABR(dev), inter = new Map();
    for (const A of abr ? [BACKBONE] : [...areas]) {
      for (const [X, info] of intra(net, devId, A, memo).routers) {
        if (X === devId) continue;
        for (const s of summariesFrom(net, X, A, memo)) put(inter, { dest: s.dest, mask: s.mask, cost: info.cost + s.cost, hops: info.hops, from: X });
      }
    }
    for (const [k, r] of inter) if (!chosen.has(k) && !connected.has(k)) chosen.set(k, Object.assign(r, { code: 'O IA', metric: r.cost }));
    // Externals: type 7 inside each NSSA this router is in, type 5 if it is in a normal area.
    const ext = new Map();
    const better = (a, b) => {
      if (a.mtype !== b.mtype) return a.mtype < b.mtype;
      if (a.mtype === 1) return a.metric + a.fwd < b.metric + b.fwd;
      return a.metric < b.metric || (a.metric === b.metric && a.fwd < b.fwd);
    };
    const offer = (e, fwd, hops, nssa) => {
      const k = keyOf(e); if (chosen.has(k) || connected.has(k)) return;
      const cand = { dest: e.dest, mask: e.mask, tag: e.tag || 0, mtype: e.mtype, metric: e.metric, fwd, hops: hops.slice(), from: e.origin, nssa };
      const cur = ext.get(k);
      if (!cur || better(cand, cur)) ext.set(k, cand);
      else if (!better(cur, cand)) for (const x of hops) if (!cur.hops.some(y => y.ip === x.ip && y.via === x.via)) cur.hops.push(x);
    };
    for (const N of areas) {
      if (areaType(dev, N) !== 'nssa') continue;
      const ia = intra(net, devId, N, memo);
      for (const e of type7(net, N, devId, memo)) {
        if (e.origin === devId) continue;
        const r = ia.routers.get(e.origin); if (r) offer(e, r.cost, r.hops, true);
      }
    }
    if ([...areas].some(a => areaType(dev, a) === 'normal')) {
      for (const e of type5(net, memo)) {
        if (e.origin === devId) continue;
        const r = toRouter(net, devId, e.origin, memo); if (r) offer(e, r.cost, r.hops, false);
      }
    }
    for (const [k, r] of ext) chosen.set(k, Object.assign(r, { code: 'O ' + (r.nssa ? 'N' : 'E') + r.mtype, cost: r.mtype === 1 ? r.metric + r.fwd : r.metric, metric: r.mtype === 1 ? r.metric + r.fwd : r.metric }));
    const ad = dev.ospf && dev.ospf.distance != null ? dev.ospf.distance : 110;
    const out = [];
    for (const r of chosen.values()) for (const h of r.hops || []) {
      if (h.ip == null) continue;
      out.push({ dest: r.dest, mask: r.mask, via: h.ip, iface: h.via, proto: 'ospf', code: r.code, cost: r.cost, metric: r.metric, tag: r.tag || 0, ad, from: r.from });
    }
    return out.sort((a, b) => a.dest - b.dest || a.mask - b.mask);
  }

  function neighbors(net, devId) {
    const dev = net.devices[devId]; if (!dev || !dev.ifaces) return [];
    const memo = newMemo(), out = [];
    for (const name of Object.keys(dev.ifaces)) if (active(dev, name)) out.push(...segment(net, devId, name, memo).neighbors);
    return out;
  }
  function interfaceInfo(net, devId, name) {
    const dev = net.devices[devId], p = dev && dev.ifaces[name];
    if (!p || p.ospf == null) return null;
    const memo = newMemo(), seg = segment(net, devId, name, memo), area = areaOf(dev, name);
    const ridOf = x => x ? routerId(net.devices[x.id]) : null;
    return { name, area, ip: p.ip, mask: p.mask, up: up(p) && p.ip != null, type: seg.type, cost: cost(dev, name), role: seg.role,
      priority: priority(p), hello: helloOf(dev, name), dead: deadOf(dev, name), passive: seg.passive, auth: authOf(dev, name, area).type,
      dr: seg.dr ? { rid: ridOf(seg.dr), ip: seg.dr.ip } : null, bdr: seg.bdr ? { rid: ridOf(seg.bdr), ip: seg.bdr.ip } : null,
      neighbors: seg.neighbors, rejected: seg.rejected, mtu: mtu(p) };
  }
  // Why an OSPF-enabled router has fewer adjacencies than it should.
  function problems(net, devId) {
    const dev = net.devices[devId]; if (!dev || !dev.ifaces) return [];
    const memo = newMemo(), out = [];
    for (const name of Object.keys(dev.ifaces)) {
      if (!active(dev, name)) continue;
      const seg = segment(net, devId, name, memo);
      for (const r of seg.rejected) if (r.reason !== 'different subnets') out.push({ iface: name, peer: r.id, reason: r.reason });
      for (const n of seg.neighbors) {
        if (n.mtuBlocked) out.push({ iface: name, peer: n.id, reason: 'MTU mismatch (stuck in EXSTART)' });
        if (n.full && n.typeMismatch) out.push({ iface: name, peer: n.id, reason: 'network type mismatch (adjacency FULL, routes not installed)' });
        if (n.p2pOverloaded) out.push({ iface: name, peer: n.id, reason: 'point-to-point network type with several neighbors (use point-to-multipoint or broadcast on mGRE)' });
      }
      if (multiAccess(seg.type) && !seg.dr && seg.neighbors.length) out.push({ iface: name, peer: null, reason: 'no DR elected (every router has priority 0)' });
    }
    return out;
  }
  // The link-state database as `devId` holds it, per area.
  function database(net, devId) {
    const dev = net.devices[devId]; if (!dev) return { areas: [], external: [] };
    const memo = newMemo(), areas = [];
    for (const A of [...areasOf(dev)].sort((a, b) => Number(a) - Number(b))) {
      const ia = intra(net, devId, A, memo), routersL = [], networks = [], summaries = [];
      for (const [X] of ia.routers) {
        const d = net.devices[X]; let links = 0;
        for (const name of Object.keys(d.ifaces || {})) {
          if (!active(d, name) || areaOf(d, name) !== A) continue;
          const seg = segment(net, X, name, memo);
          if (seg.type === 'point-to-point' || seg.type === 'point-to-multipoint') links += 1 + seg.neighbors.filter(n => n.linkOk).length;
          else links += 1;
          if (multiAccess(seg.type) && seg.role === 'DR' && seg.neighbors.some(n => n.linkOk)) networks.push({ linkId: d.ifaces[name].ip, adv: routerId(d) });
        }
        routersL.push({ linkId: routerId(d), adv: routerId(d), links });
        for (const s of summariesFrom(net, X, A, memo)) summaries.push({ linkId: s.dest, mask: s.mask, adv: routerId(d), cost: s.cost });
      }
      const nssa = areaType(dev, A) === 'nssa' ? type7(net, A, devId, memo).map(e => ({ linkId: e.dest, mask: e.mask, adv: routerId(net.devices[e.origin]), metric: e.metric, mtype: e.mtype })) : [];
      const byId = (x, y) => x.linkId - y.linkId || (x.mask || 0) - (y.mask || 0) || x.adv - y.adv;
      areas.push({ area: A, type: areaType(dev, A), routers: routersL.sort(byId), networks: networks.sort(byId), summaries: summaries.sort(byId), nssa: nssa.sort(byId) });
    }
    const external = [...areasOf(dev)].some(a => areaType(dev, a) === 'normal')
      ? type5(net, memo).map(e => ({ linkId: e.dest, mask: e.mask, adv: routerId(net.devices[e.origin]), metric: e.metric, mtype: e.mtype })).sort((x, y) => x.linkId - y.linkId || x.adv - y.adv) : [];
    return { areas, external };
  }
  // Prefixes this router advertises on its own OSPF interfaces.
  function advertised(dev) {
    const ads = [];
    for (const [name, p] of Object.entries(dev.ifaces || {})) {
      if (!active(dev, name)) continue;
      const mask = netType(dev, name) === 'loopback' ? 32 : p.mask;
      ads.push({ dest: networkOf(p.ip, mask), mask, area: areaOf(dev, name), iface: name });
    }
    return ads;
  }

  return { setBgpSource: fn => { bgpSource = fn; }, setEigrpSource: fn => { eigrpSource = fn; }, routes, neighbors, interfaceInfo, problems, database, advertised, routerId, areasOf, areaType, isABR, isASBR, cost, netType, normArea, BACKBONE };
}

module.exports = { create };
