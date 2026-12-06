// BGP path-vector model for the Network Trainer.
//
// Modelled:
//   - sessions: matching remote-as on both sides, source address (update-source)
//     matching the peer's neighbor statement, MD5 password, shutdown, and
//     reachability over connected/static/OSPF routes only; eBGP peers must be
//     on a connected subnet unless ebgp-multihop (hop count ≤ TTL) or
//     disable-connected-check is set on both sides
//   - origination: network (exact match in the routing table), redistribute
//     connected|static|ospf (internal OSPF routes only, as IOS does by
//     default), aggregate-address [summary-only] [as-set], per-neighbor
//     default-originate
//   - propagation to a fixpoint: AS_PATH prepending and loop rejection,
//     iBGP split horizon, route reflection (client / non-client rules,
//     originator check), next-hop-self, well-known communities no-export and
//     no-advertise, send-community, MED not passed between ASes
//   - BGP inside a VRF (PE-CE): address-family ipv4 vrf neighbors, as-override
//     on the PE, allowas-in on the CE
//   - address families: no bgp default ipv4-unicast, neighbor activate under
//     address-family ipv4 (VPNv4 lives in net-mpls.js)
//   - policy: prefix-lists, route-maps (match prefix-list / as-path /
//     community; set local-preference / weight / metric / as-path prepend /
//     community [additive]), as-path filter-lists with Cisco regex '_'
//   - best path: next hop reachable, weight, local-preference, locally
//     originated, AS_PATH length, origin, MED (same neighbor AS), eBGP over
//     iBGP, IGP metric to next hop, lowest router ID, lowest neighbor address
//
// Not modelled: timers and the session state machine (sessions are up or
// down), soft reconfiguration (policy applies immediately), confederations,
// peer groups, multipath, dampening, IPv6 address families, and routes looping
// through mutual redistribution (BGP routes redistributed into OSPF are not
// redistributed back into BGP).
'use strict';

function create(H) {
  const { l2Domain, networkOf, sameNet, igpRoutes } = H;
  const up = p => p.up !== false;
  const keyOf = r => r.dest + '/' + r.mask;
  const speaks = dev => !!dev && !!dev.bgp && dev.bgp.asn != null;
  const ipv4On = (cfg, n) => n.ipv4Activate != null ? n.ipv4Activate : !cfg.noDefaultIpv4;
  const ownsIp = (dev, a) => Object.values(dev.ifaces || {}).some(p => p.ip === a && up(p));

  function routerId(dev) {
    if (dev.bgp && dev.bgp.routerId != null) return dev.bgp.routerId;
    let loop = null, any = null;
    for (const [n, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p)) continue;
      if (p.kind === 'loopback' || /^loopback/i.test(n)) { if (loop == null || p.ip > loop) loop = p.ip; }
      else if (any == null || p.ip > any) any = p.ip;
    }
    return loop != null ? loop : any != null ? any : 0;
  }

  // Longest match over connected, static and OSPF routes (never BGP).
  function igpLookup(net, devId, dst, memo) {
    const dev = net.devices[devId];
    let best = null;
    const offer = c => { if (!best || c.mask > best.mask || (c.mask === best.mask && c.ad < best.ad)) best = c; };
    for (const [name, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p)) continue;
      if (p.ip === dst) offer({ mask: 33, ad: 0, iface: name, nh: null, metric: 0, local: true });
      else if (sameNet(dst, p.ip, p.mask)) offer({ mask: p.mask, ad: 0, iface: name, nh: null, metric: 0 });
    }
    if (!memo.igp.has(devId)) memo.igp.set(devId, igpRoutes(net, devId));
    for (const r of memo.igp.get(devId)) {
      if (!sameNet(dst, r.dest, r.mask) || r.via == null) continue;
      const out = Object.entries(dev.ifaces || {}).find(([, p]) => p.ip != null && up(p) && sameNet(r.via, p.ip, p.mask));
      if (out) offer({ mask: r.mask, ad: r.ad != null ? r.ad : (r.proto === 'ospf' ? 110 : 1), iface: out[0], nh: r.via, metric: r.metric || 0 });
    }
    return best;
  }
  // Hop-by-hop path over IGP routes; returns the router hop count or null.
  function igpPath(net, fromId, dst, memo) {
    let cur = fromId;
    for (let hops = 1; hops <= 16; hops++) {
      if (ownsIp(net.devices[cur], dst)) return hops - 1;
      const lk = igpLookup(net, cur, dst, memo);
      if (!lk) return null;
      const target = lk.nh != null ? lk.nh : dst;
      const next = l2Domain(net, cur, lk.iface).find(([d]) => d !== cur && ownsIp(net.devices[d], target));
      if (!next) return null;
      if (next[0] === cur) return null;
      cur = next[0];
      if (ownsIp(net.devices[cur], dst)) return hops;
    }
    return null;
  }
  function localAddress(net, devId, n, memo) {
    const dev = net.devices[devId];
    if (n.updateSource) { const p = dev.ifaces[n.updateSource]; return p && p.ip != null && up(p) ? p.ip : null; }
    const lk = igpLookup(net, devId, n.ip, memo);
    return lk ? dev.ifaces[lk.iface].ip : null;
  }
  const connectedTo = (dev, a) => Object.values(dev.ifaces || {}).some(p => p.ip != null && up(p) && sameNet(a, p.ip, p.mask));
  const ownerOf = (net, a) => Object.keys(net.devices).find(id => ownsIp(net.devices[id], a)) || null;

  function sessions(net, devId, memo) {
    if (memo.sess.has(devId)) return memo.sess.get(devId);
    const dev = net.devices[devId], cfg = dev && dev.bgp, out = [];
    memo.sess.set(devId, out);
    if (!speaks(dev)) return out;
    for (const n of cfg.neighbors || []) {
      const peerId = ownerOf(net, n.ip), peer = peerId && net.devices[peerId], pc = peer && peer.bgp;
      const myIp = localAddress(net, devId, n, memo);
      const pn = pc && (pc.neighbors || []).find(x => x.ip === myIp);
      const type = pc && pc.asn === cfg.asn ? 'iBGP' : 'eBGP';
      let reason = 'Established';
      const multihopOk = (d, nb, hops) => type === 'iBGP' || ((nb.ebgpMultihop || nb.disableConnectedCheck || connectedTo(d, nb.ip)) && hops <= (nb.ebgpMultihop || 1));
      if (n.shutdown) reason = 'Idle (Admin)';
      else if (!peer) reason = 'Active (no device owns ' + n.ip + ')';
      else if (!speaks(peer)) reason = 'Active (peer has no BGP process)';
      else if (myIp == null) reason = 'Idle (no source address toward the neighbor)';
      else {
        const fwd = igpPath(net, devId, n.ip, memo), back = igpPath(net, peerId, myIp, memo);
        if (fwd == null || back == null) reason = 'Active (neighbor unreachable)';
        else if (!pn) reason = 'Active (peer has no neighbor statement for ' + myIp + ')';
        else if (pc.asn !== n.remoteAs) reason = 'Idle (remote-as ' + n.remoteAs + ' but peer is AS ' + pc.asn + ')';
        else if (pn.remoteAs !== cfg.asn) reason = 'Idle (peer expects AS ' + pn.remoteAs + ')';
        else if (pn.shutdown) reason = 'Idle (peer shut the session down)';
        else if (localAddress(net, peerId, pn, memo) !== n.ip) reason = 'Active (peer sources the session from another address; check update-source)';
        else if ((n.password || '') !== (pn.password || '')) reason = 'Active (MD5 password mismatch)';
        else if (!multihopOk(dev, n, fwd) || !multihopOk(peer, pn, back)) reason = 'Idle (eBGP peer is not directly connected; ebgp-multihop needed on both sides)';
        else if (H.bfdPeerUp) {
          const peerIp = localAddress(net, peerId, pn, memo);
          const localIface = Object.entries(dev.ifaces || {}).find(([, p]) => p.ip === myIp && up(p));
          const peerIface = Object.entries(peer.ifaces || {}).find(([, p]) => p.ip === peerIp && up(p));
          if (!H.bfdPeerUp(net, devId, localIface && localIface[0], peerId, peerIface && peerIface[0]))
            reason = 'Active (BFD session Down)';
        }
      }
      out.push({ ip: n.ip, remoteAs: n.remoteAs, peer: peerId, peerNeighbor: pn || null, localNeighbor: n, localIp: myIp,
        type, up: reason === 'Established', reason });
    }
    return out;
  }

  /* ---------- policy ---------- */
  const asPathText = p => p.asPath.map(x => Array.isArray(x) ? '{' + x.join(',') + '}' : String(x)).join(' ');
  const asPathFlat = p => p.asPath.flatMap(x => Array.isArray(x) ? x : [x]);
  const asPathLen = p => p.asPath.reduce((n, x) => n + (Array.isArray(x) ? 1 : 1), 0);
  function ciscoRegex(re) {
    try { return new RegExp(String(re).replace(/_/g, '(?:^|$|[ ,{}()])')); } catch (e) { return /$^/; }
  }
  function prefixListAllows(dev, name, dest, mask) {
    if (!name) return true;
    const entries = dev.bgp && dev.bgp.prefixLists && dev.bgp.prefixLists[String(name).toUpperCase()];
    if (!Array.isArray(entries)) return false;
    for (const e of entries.slice().sort((a, b) => a.seq - b.seq)) {
      const min = e.ge == null ? e.mask : e.ge;
      const max = e.le == null ? (e.ge == null ? e.mask : 32) : e.le;
      if (mask >= min && mask <= max && sameNet(dest, e.dest, e.mask)) return e.action === 'permit';
    }
    return false;
  }
  function asPathListAllows(dev, name, path) {
    const list = (dev.asPathLists || {})[name];
    if (!Array.isArray(list)) return false;
    const text = asPathText(path);
    for (const e of list) if (ciscoRegex(e.regex).test(text)) return e.action === 'permit';
    return false;
  }
  function communityListAllows(dev, name, path) {
    const list = (dev.communityLists || {})[String(name).toUpperCase()];
    if (!Array.isArray(list)) return false;
    for (const e of list) if (e.values.every(v => path.communities.includes(v))) return e.action === 'permit';
    return false;
  }
  // Returns a modified copy, or null when the route-map denies the path.
  function applyRouteMap(dev, name, path) {
    if (!name) return path;
    const routeMaps = dev.routeMaps || {};
    const routeMapName = Object.keys(routeMaps).find(key => key.toLowerCase() === String(name).toLowerCase());
    const entries = routeMapName == null ? null : routeMaps[routeMapName];
    if (!Array.isArray(entries) || !entries.length) return null;
    for (const e of entries.slice().sort((a, b) => a.seq - b.seq)) {
      const m = e.match || {};
      if (m.prefixList && !prefixListAllows(dev, m.prefixList, path.dest, path.mask)) continue;
      if (m.asPath && !asPathListAllows(dev, m.asPath, path)) continue;
      if (m.community && !communityListAllows(dev, m.community, path)) continue;
      if (m.tag != null && Number(path.tag || 0) !== Number(m.tag)) continue;
      if (e.action === 'deny') return null;
      const s = e.set || {}, out = Object.assign({}, path, { asPath: (path.asPath || []).slice(), communities: (path.communities || []).slice() });
      if (s.tag != null) out.tag = s.tag;
      if (s.localPref != null) out.localPref = s.localPref;
      if (s.weight != null) out.weight = s.weight;
      if (s.metric != null) out.med = s.metric;
      if (s.prepend) out.prepend = (out.prepend || []).concat(s.prepend);
      if (s.community) out.communities = s.community.additive ? [...new Set(out.communities.concat(s.community.values))] : s.community.values.slice();
      return out;
    }
    return null;
  }

  /* ---------- origination ---------- */
  const basePath = (dest, mask, extra) => Object.assign({ dest, mask, nextHop: 0, asPath: [], origin: 'i', med: 0, localPref: 100, weight: 32768,
    communities: [], src: 'local', from: null, fromIp: null }, extra);
  function originated(net, devId, memo) {
    const dev = net.devices[devId], cfg = dev.bgp, out = new Map();
    const add = p => { if (!out.has(keyOf(p))) out.set(keyOf(p), p); };
    if (!memo.igp.has(devId)) memo.igp.set(devId, igpRoutes(net, devId));
    const igp = memo.igp.get(devId);
    const connected = [];
    for (const [name, p] of Object.entries(dev.ifaces || {})) if (p.ip != null && up(p)) {
      const mask = p.kind === 'loopback' && p.mask === 32 ? 32 : p.mask;
      connected.push({ dest: networkOf(p.ip, mask), mask, iface: name });
    }
    for (const text of cfg.networks || []) {
      const [a, len] = String(text).split('/'), mask = Number(len), dest = H.ip(a);
      const conn = connected.find(c => c.dest === dest && c.mask === mask);
      const r = igp.find(x => x.dest === dest && x.mask === mask);
      if (conn || r) add(basePath(dest, mask, { med: r && r.proto === 'ospf' ? r.metric || 0 : 0, network: true }));
    }
    // A VRF speaker (pe@A) carries the VPNv4 routes its VRF imports, with their AS path.
    if (cfg.vrfOf && !memo.base && H.vpnPaths && net.orig)
      for (const v of H.vpnPaths(net.orig, cfg.vrfOf.dev, cfg.vrfOf.vrf)) add(basePath(v.dest, v.mask, { asPath: (v.asPath || []).slice(), origin: v.origin || '?', med: v.metric || 0, vpn: true }));
    const rd = cfg.redistribute || {};
    const redist = (list, opt) => {
      for (const c of list) {
        if (c.mask === 0) continue;
        const p = applyRouteMap(dev, opt.routeMap, basePath(c.dest, c.mask, { origin: '?', med: opt.metric != null ? opt.metric : (c.metric || 0), tag: c.tag || 0 }));
        if (p) add(p);
      }
    };
    if (rd.connected) redist(connected, rd.connected);
    if (rd.static) redist(igp.filter(r => r.proto !== 'ospf' && r.proto !== 'eigrp' && r.proto !== 'rip' && r.proto !== 'bgp').map(r => ({ dest: r.dest, mask: r.mask, metric: 0, tag: r.tag || 0 })), rd.static);
    if (rd.ospf) redist(igp.filter(r => r.proto === 'ospf' && (r.code === 'O' || r.code === 'O IA')), rd.ospf);
    if (rd.eigrp && dev.eigrp && dev.eigrp.asn === rd.eigrp.pid) redist(igp.filter(r => r.proto === 'eigrp'), rd.eigrp);
    return out;
  }

  /* ---------- best path ---------- */
  function nextHopUsable(net, devId, p, memo) {
    if (p.src === 'local' || p.aggregate) return { ok: true, metric: 0 };
    const lk = igpLookup(net, devId, p.nextHop, memo);
    return lk && !lk.local ? { ok: true, metric: lk.metric, lk } : { ok: false };
  }
  function better(a, b) {        // true when a beats b
    if (a.weight !== b.weight) return a.weight > b.weight;
    if (a.localPref !== b.localPref) return a.localPref > b.localPref;
    if ((a.src === 'local') !== (b.src === 'local')) return a.src === 'local';
    if (asPathLen(a) !== asPathLen(b)) return asPathLen(a) < asPathLen(b);
    const og = { i: 0, e: 1, '?': 2 };
    if (og[a.origin] !== og[b.origin]) return og[a.origin] < og[b.origin];
    const firstAs = p => { const f = p.asPath[0]; return Array.isArray(f) ? null : f; };
    if (firstAs(a) != null && firstAs(a) === firstAs(b) && (a.med || 0) !== (b.med || 0)) return (a.med || 0) < (b.med || 0);
    if ((a.src === 'ebgp') !== (b.src === 'ebgp')) return a.src === 'ebgp';
    if ((a.igpMetric || 0) !== (b.igpMetric || 0)) return (a.igpMetric || 0) < (b.igpMetric || 0);
    if ((a.peerRid || 0) !== (b.peerRid || 0)) return (a.peerRid || 0) < (b.peerRid || 0);
    return (a.fromIp || 0) < (b.fromIp || 0);
  }

  /* ---------- the fixpoint ---------- */
  function compute(net, base) {
    const memo = { igp: new Map(), sess: new Map(), base };
    const speakers = Object.keys(net.devices).filter(id => speaks(net.devices[id]));
    const origins = new Map(speakers.map(id => [id, originated(net, id, memo)]));
    let adjIn = new Map(speakers.map(id => [id, []]));
    let rib = new Map(), advertised = new Map();
    const aggregatesOf = (id, best) => {
      const dev = net.devices[id], out = [];
      for (const ag of dev.bgp.aggregates || []) {
        const comps = [...best.values()].filter(p => p.mask > ag.mask && sameNet(p.dest, ag.dest, ag.mask));
        if (!comps.length) continue;
        const set = ag.asSet ? [...new Set(comps.flatMap(asPathFlat))] : [];
        out.push(basePath(ag.dest, ag.mask, { aggregate: true, summaryOnly: !!ag.summaryOnly, atomic: !ag.asSet, asPath: set.length ? [set] : [] }));
      }
      return out;
    };
    for (let round = 0; round < 24; round++) {
      // 1. Loc-RIB per speaker.
      rib = new Map();
      for (const id of speakers) {
        const best = new Map(), all = new Map();
        const consider = p => {
          const k = keyOf(p);
          if (!all.has(k)) all.set(k, []);
          all.get(k).push(p);
          if (!p.valid) return;
          const cur = best.get(k);
          if (!cur || better(p, cur)) best.set(k, p);
        };
        for (const p of origins.get(id).values()) consider(Object.assign({}, p, { valid: true }));
        for (const p of adjIn.get(id)) {
          const nh = nextHopUsable(net, id, p, memo);
          consider(Object.assign({}, p, { valid: nh.ok, igpMetric: nh.ok ? nh.metric : null }));
        }
        for (const ag of aggregatesOf(id, best)) { ag.valid = true; const k = keyOf(ag); if (!best.has(k)) { best.set(k, ag); all.set(k, (all.get(k) || []).concat(ag)); } }
        const suppressed = new Set();
        for (const ag of [...best.values()].filter(p => p.aggregate && p.summaryOnly))
          for (const p of best.values()) if (p.mask > ag.mask && sameNet(p.dest, ag.dest, ag.mask)) suppressed.add(keyOf(p));
        rib.set(id, { best, all, suppressed });
      }
      // 2. Advertise over each established session.
      const next = new Map(speakers.map(id => [id, []]));
      advertised = new Map();
      for (const S of speakers) {
        const sdev = net.devices[S], scfg = sdev.bgp, srid = routerId(sdev), sRib = rib.get(S);
        for (const s of sessions(net, S, memo)) {
          if (!s.up) continue;
          const P = s.peer, pdev = net.devices[P], n = s.localNeighbor, pn = s.peerNeighbor, toEbgp = s.type === 'eBGP';
          if (!ipv4On(scfg, n) || !ipv4On(pdev.bgp, pn)) continue;        // address-family ipv4 not activated
          const sent = [];
          const candidates = [...sRib.best.values()];
          if (n.defaultOriginate) candidates.push(basePath(0, 0, { defaultOriginate: true }));
          for (const p of candidates) {
            if (p.from === P && !p.defaultOriginate) continue;
            if (sRib.suppressed.has(keyOf(p))) continue;
            if (p.communities.includes('no-advertise')) continue;
            if (toEbgp && p.communities.includes('no-export')) continue;
            if (!toEbgp && p.src === 'ibgp') {
              const rr = (scfg.neighbors || []).some(x => x.routeReflectorClient);
              if (!rr) continue;
              const fromClient = p.fromNeighbor && p.fromNeighbor.routeReflectorClient;
              if (!fromClient && !n.routeReflectorClient) continue;
            }
            if (n.outPrefixList && !prefixListAllows(sdev, n.outPrefixList, p.dest, p.mask)) continue;
            if (n.outFilterList && !asPathListAllows(sdev, n.outFilterList, p)) continue;
            let q = Object.assign({}, p, { asPath: p.asPath.slice(), communities: p.communities.slice(), prepend: [] });
            if (toEbgp && p.src !== 'local') q.med = 0;
            if (n.outRouteMap) { q = applyRouteMap(sdev, n.outRouteMap, q); if (!q) continue; }
            if (!n.sendCommunity) q.communities = [];
            const adv = { dest: q.dest, mask: q.mask, origin: q.origin, communities: q.communities, atomic: q.atomic,
              med: q.med || 0 };
            if (toEbgp) {
              const own = n.asOverride ? q.asPath.map(x => x === pdev.bgp.asn ? scfg.asn : x) : q.asPath;   // neighbor as-override (PE toward CE)
              adv.asPath = [scfg.asn, ...(q.prepend || []), ...own];
              adv.nextHop = s.localIp; adv.localPref = 100;
            } else {
              adv.asPath = (q.prepend || []).concat(q.asPath);
              adv.nextHop = p.src === 'local' || (n.nextHopSelf && p.src === 'ebgp') ? s.localIp : p.nextHop;
              adv.localPref = q.localPref != null ? q.localPref : 100;
              if (p.src === 'ibgp') adv.originator = p.originator != null ? p.originator : p.peerRid;
            }
            sent.push(adv);
            // Receiver side.
            if (toEbgp && asPathFlat(adv).filter(x => x === pdev.bgp.asn).length > (pn.allowasIn || 0)) continue;     // AS-path loop check (allowas-in)
            if (!toEbgp && adv.originator === routerId(pdev)) continue;
            if (pn.inPrefixList && !prefixListAllows(pdev, pn.inPrefixList, adv.dest, adv.mask)) continue;
            if (pn.inFilterList && !asPathListAllows(pdev, pn.inFilterList, adv)) continue;
            let r = Object.assign({}, adv, { src: toEbgp ? 'ebgp' : 'ibgp', from: S, fromIp: s.localIp, fromNeighbor: pn, peerRid: srid,
              weight: pn.weight || 0, localPref: toEbgp ? ((pdev.bgp.defaultLocalPref != null) ? pdev.bgp.defaultLocalPref : 100) : adv.localPref });
            if (pn.inRouteMap) { r = applyRouteMap(pdev, pn.inRouteMap, Object.assign(r, { prepend: [] })); if (!r) continue; if (r.prepend && r.prepend.length) r.asPath = r.prepend.concat(r.asPath); }
            next.get(P).push(r);
          }
          advertised.set(S + '>' + s.ip, sent);
        }
      }
      const sig = m => JSON.stringify([...m.entries()].map(([k, v]) => [k, v.map(p => [p.dest, p.mask, p.nextHop, asPathText(p), p.localPref, p.weight, p.med, p.from, p.communities.join(',')]).sort()]));
      if (sig(next) === sig(adjIn)) { adjIn = next; break; }
      adjIn = next;
    }
    return { rib, advertised, sessions: memo.sess, memo };
  }

  // One BGP computation per network state, over the VRF view of the network
  // (each address-family ipv4 vrf is a speaker of its own, e.g. pe@A). The
  // base state leaves out the VPNv4 routes a PE injects into its VRFs; the
  // MPLS model reads it, which breaks the VPNv4 <-> VRF dependency loop.
  const vn = net => (H.vrfNet ? H.vrfNet(net) : net);
  const cache = new WeakMap(), computing = new Set();
  function state(net, base) {
    const V = vn(net), fp = H.fingerprint(V) + (base ? '|base' : '');
    if (!base && computing.has(V)) return state(net, true);
    const hit = (cache.get(V) || {})[base ? 'base' : 'full'];
    if (hit && hit.fp === fp) return hit.res;
    if (!base) computing.add(V);
    try {
      const res = compute(V, !!base);
      const slot = cache.get(V) || {}; slot[base ? 'base' : 'full'] = { fp, res }; cache.set(V, slot);
      return res;
    } finally { if (!base) computing.delete(V); }
  }

  function sessionsOf(net, devId, base) {
    const st = state(net, base), V = vn(net);
    if (!st.sessions.has(devId)) sessions(V, devId, st.memo);
    return st.sessions.get(devId) || [];
  }
  // Routes BGP installs into the routing table (best non-local paths).
  function routes(net, devId, base) {
    const st = state(net, base), r = st.rib.get(devId), V = vn(net);
    if (!r) return [];
    const out = [];
    for (const p of r.best.values()) {
      if (p.src === 'local') continue;
      const lk = igpLookup(V, devId, p.nextHop, st.memo);
      if (!lk) continue;
      out.push({ dest: p.dest, mask: p.mask, via: lk.nh != null ? lk.nh : p.nextHop, iface: lk.iface, nextHop: p.nextHop, proto: 'bgp',
        ibgp: p.src === 'ibgp', from: p.from, asPath: asPathFlat(p), metric: p.med || 0, origin: p.origin });
    }
    return out;
  }
  function table(net, devId) {
    const st = state(net), r = st.rib.get(devId);
    if (!r) return [];
    const rows = [];
    for (const [k, list] of r.all) for (const p of list) rows.push(Object.assign({}, p, { best: r.best.get(k) === p, suppressed: r.suppressed.has(k) }));
    return rows.sort((a, b) => a.dest - b.dest || a.mask - b.mask || (b.best ? 1 : 0) - (a.best ? 1 : 0));
  }
  function advertisedTo(net, devId, neighborIp) {
    const st = state(net);
    if (neighborIp == null) { const all = []; for (const [k, v] of st.advertised) if (k.startsWith(devId + '>')) all.push(...v); return all; }
    return st.advertised.get(devId + '>' + neighborIp) || [];
  }
  function receivedFrom(net, devId, neighborIp) {
    return table(net, devId).filter(p => p.fromIp != null && sessionsOf(net, devId).some(s => s.ip === neighborIp && s.peer === p.from));
  }
  // eBGP-learned best routes, for redistribution into OSPF.
  function ebgpRoutes(net, devId) { return routes(net, devId).filter(r => !r.ibgp); }
  const routesBase = (net, devId) => routes(net, devId, true);
  const sessionsBase = (net, devId) => sessionsOf(net, devId, true);

  return { routes, routesBase, sessionsBase, table, sessions: sessionsOf, advertisedTo, receivedFrom, ebgpRoutes, routerId, asPathText, applyRouteMap, ciscoRegex };
}

module.exports = { create };
