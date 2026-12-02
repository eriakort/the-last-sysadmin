// MPLS model for the Network Trainer: LDP, label bindings, LSPs and
// MPLS Layer 3 VPNs (VPNv4 between PEs, route targets, VRF import/export).
//
// Modelled:
//   - LDP on an interface with `mpls ip`, or on OSPF interfaces with
//     `mpls ldp autoconfig [area n]`; hellos need LDP on both ends of a
//     link, and the session needs a route to the peer's LDP router ID
//     (the transport address): highest loopback, or `mpls ldp router-id`
//   - labels: each LSR binds a local label to every non-BGP prefix in its
//     global table (implicit-null for connected prefixes, so the
//     penultimate hop pops); the outgoing label comes from the LDP peer
//     that is the next hop for the prefix
//   - LSPs: hop-by-hop label switching toward a PE's address; a hop with
//     no outgoing label, or a pop that exposes the VPN label anywhere but
//     the egress PE, breaks the LSP
//   - L3VPN: route distinguisher and route targets per VRF; VPNv4 between
//     iBGP neighbors activated in `address-family vpnv4` (route reflection
//     for clients); a VRF exports what `address-family ipv4 vrf` redistributes
//     (connected, static, the VRF's OSPF process) or names with `network`,
//     and imports VPN routes whose route targets match its import list,
//     including routes exported by another VRF on the same router
//
// PE-CE BGP: neighbors in address-family ipv4 vrf (see net-bgp.js); CE routes
// enter VPNv4 with their AS path, and imported routes go back to the CEs.
// Not modelled: label switching for plain IP traffic (it is forwarded the
// same way with or without labels), inter-AS VPN, RSVP-TE,
// LDP authentication, label ranges, per-VRF label mode and EXP/TTL.
'use strict';

function create(H) {
  const { networkOf, sameNet, l2Domain, ownsIp, globalView, directIface } = H;
  const up = p => p && p.up !== false;
  const isLsr = dev => !!dev && dev.kind === 'router';
  const isLoop = (n, p) => p.kind === 'loopback' || /^loopback/i.test(n);
  const keyOf = r => r.dest + '/' + r.mask;

  function ldpOn(dev, name) {
    const p = dev.ifaces[name];
    if (!isLsr(dev) || !up(p) || p.ip == null || p.vrf || isLoop(name, p)) return false;
    if (p.mpls) return true;
    const ac = dev.ospf && dev.ospf.ldpAutoconfig;
    return !!ac && p.ospf != null && !p.noLdpAutoconfig && (ac.area == null || String(p.ospf) === String(ac.area));
  }
  function ldpRouterId(dev) {
    const want = dev.mplsLdp && dev.mplsLdp.routerId, wp = want && dev.ifaces[want.iface];
    if (wp && up(wp) && wp.ip != null && !wp.vrf) return wp.ip;
    let loop = null, any = null;
    for (const [n, p] of Object.entries(dev.ifaces || {})) {
      if (p.ip == null || !up(p) || p.vrf) continue;
      if (isLoop(n, p)) { if (loop == null || p.ip > loop) loop = p.ip; } else if (any == null || p.ip > any) any = p.ip;
    }
    return loop != null ? loop : any;
  }
  const reaches = (net, id, a) => ownsIp(globalView(net.devices[id]), a) || !!directIface(globalView(net.devices[id]), a) || !!H.routeLookupReachable(net, id, a);

  // LDP neighbors: hello adjacencies per link, then the TCP session.
  function neighbors(net, devId) {
    const dev = net.devices[devId], out = new Map();
    if (!isLsr(dev)) return [];
    const rid = ldpRouterId(dev);
    for (const name of Object.keys(dev.ifaces)) {
      if (!ldpOn(dev, name)) continue;
      for (const [d, i] of l2Domain(net, devId, name)) {
        if (d === devId || !isLsr(net.devices[d]) || !ldpOn(net.devices[d], i)) continue;
        const peer = net.devices[d], prid = ldpRouterId(peer);
        if (!out.has(d)) out.set(d, { peer: d, peerRid: prid, localRid: rid, links: [], up: true, reason: 'Oper' });
        out.get(d).links.push({ iface: name, peerIface: i, peerIp: peer.ifaces[i].ip });
      }
    }
    for (const n of out.values()) {
      if (n.peerRid === n.localRid) { n.up = false; n.reason = 'duplicate LDP router ID'; }
      else if (!reaches(net, devId, n.peerRid)) { n.up = false; n.reason = 'no route to transport address ' + H.ipStr(n.peerRid); }
      else if (!reaches(net, n.peer, n.localRid)) { n.up = false; n.reason = 'peer has no route to transport address ' + H.ipStr(n.localRid); }
    }
    return [...out.values()];
  }

  // The prefixes an LSR binds labels to, with its own local label.
  function bindings(net, devId) {
    const dev = net.devices[devId], gv = globalView(dev), conn = new Map(), other = new Map();
    for (const [n, p] of Object.entries(gv.ifaces || {})) if (p.ip != null && up(p)) {
      const mask = isLoop(n, p) ? 32 : p.mask, k = networkOf(p.ip, mask) + '/' + mask;
      conn.set(k, { dest: networkOf(p.ip, mask), mask, label: 'imp-null', connected: true, iface: n });
    }
    for (const r of H.allRoutes(net, devId)) if (r.proto !== 'bgp' && !conn.has(keyOf(r)) && !other.has(keyOf(r))) other.set(keyOf(r), { dest: r.dest, mask: r.mask });
    const list = [...other.values()].sort((a, b) => a.dest - b.dest || a.mask - b.mask);
    list.forEach((b, i) => { b.label = 16 + i; });
    return [...conn.values()].concat(list);
  }
  // The LFIB: local label, outgoing label and next hop for each bound prefix.
  function lfib(net, devId) {
    const dev = net.devices[devId];
    if (!isLsr(dev)) return [];
    const sess = new Map(neighbors(net, devId).filter(n => n.up).map(n => [n.peer, n]));
    const out = [];
    for (const b of bindings(net, devId)) {
      if (b.connected) continue;
      const r = H.routeLookupReachable(net, devId, b.dest);
      if (!r || r.dest !== b.dest || r.mask !== b.mask || r.via == null) continue;
      const eg = r.iface && dev.ifaces[r.iface] ? r.iface : directIface(globalView(dev), r.via);
      const hop = eg && l2Domain(net, devId, eg).find(([d, i]) => net.devices[d].ifaces[i].ip === r.via);
      let outLabel = 'No Label';
      if (hop && sess.has(hop[0])) {
        const pb = bindings(net, hop[0]).find(x => x.dest === b.dest && x.mask === b.mask);
        if (pb) outLabel = pb.label === 'imp-null' ? 'Pop Label' : pb.label;
      }
      out.push({ local: b.label, out: outLabel, dest: b.dest, mask: b.mask, iface: eg, via: r.via, next: hop ? hop[0] : null });
    }
    return out;
  }
  // Label-switched path from an ingress PE to the PE that owns `dst`.
  function lsp(net, fromId, dst) {
    const path = [], labels = [];
    let cur = fromId;
    for (let i = 0; i < 16; i++) {
      if (ownsIp(globalView(net.devices[cur]), dst)) return { ok: true, path, labels };
      const dev = net.devices[cur];
      if (!isLsr(dev)) return { ok: false, path, reason: cur + ' is not an MPLS router', at: cur };
      const r = H.routeLookupReachable(net, cur, dst);
      const conn = directIface(globalView(dev), dst);
      if (conn && !r) {
        const hop = l2Domain(net, cur, conn).find(([d, n]) => net.devices[d].ifaces[n].ip === dst);
        if (!hop) return { ok: false, path, reason: 'no route to ' + H.ipStr(dst), at: cur };
        cur = hop[0]; continue;
      }
      if (!r) return { ok: false, path, reason: cur + ' has no route to ' + H.ipStr(dst), at: cur };
      const e = lfib(net, cur).find(x => x.dest === r.dest && x.mask === r.mask);
      if (!e || e.out === 'No Label') {
        const why = !e ? '' : e.next && !neighbors(net, cur).some(n => n.peer === e.next && n.up) ? ' (no LDP session with ' + e.next + ')' : '';
        return { ok: false, path, reason: cur + ' has no outgoing label for ' + H.ipStr(r.dest) + '/' + r.mask + why, at: cur };
      }
      labels.push({ at: cur, label: e.out });
      cur = e.next;
      if (e.out === 'Pop Label' && !ownsIp(globalView(net.devices[cur]), dst)) return { ok: false, path: path.concat(cur), reason: 'label popped at ' + cur + ', which is not the PE that owns ' + H.ipStr(dst) + ' (check that the PE address is advertised as a /32)', at: cur };
      if (!ownsIp(globalView(net.devices[cur]), dst)) path.push(cur);
    }
    return { ok: false, path, reason: 'LSP loop toward ' + H.ipStr(dst) };
  }

  /* ---------- MPLS L3VPN (VPNv4) ---------- */
  const rtList = (v, dir) => (v && v.rt && v.rt[dir]) || [];
  const vpnOn = n => !!(n && n.vpnv4 && n.vpnv4.activate);
  // VPN routes one PE exports from its VRFs.
  function exported(net, devId) {
    const dev = net.devices[devId], out = [];
    if (!dev.bgp || dev.bgp.asn == null) return out;
    for (const [v, af] of Object.entries(dev.bgp.vrfAf || {})) {
      const vrf = (dev.vrfs || {})[v];
      if (!vrf || !vrf.rd) continue;
      const seen = new Set(), add = (dest, mask, origin, metric, asPath) => { const k = dest + '/' + mask; if (seen.has(k)) return null; seen.add(k); const x = { vrf: v, rd: vrf.rd, rts: rtList(vrf, 'export'), dest, mask, origin, metric: metric || 0, asPath: asPath || [] }; out.push(x); return x; };
      const conn = Object.entries(dev.ifaces).filter(([, p]) => p.vrf === v && p.ip != null && up(p)).map(([n, p]) => { const m = isLoop(n, p) ? 32 : p.mask; return { dest: networkOf(p.ip, m), mask: m }; });
      const statics = (dev.routes || []).filter(r => r.vrf === v && r.mask !== 0 && (r.track == null || H.trackUp(net, devId, r.track)));
      const ospf = dev.ospfVrf && dev.ospfVrf[v] ? H.vrfOspfRoutes(net, devId, v) : [];
      for (const t of af.networks || []) {
        const [a, l] = t.split('/'), dest = H.ip(a), mask = Number(l);
        if (conn.concat(statics, ospf).some(r => r.dest === dest && r.mask === mask)) add(dest, mask, 'i', 0);
      }
      // Routes learned from CEs over BGP in this VRF are already BGP routes: they go to VPNv4 as they are.
      if (H.bgpVrfRoutes) for (const r of H.bgpVrfRoutes(net, devId + '@' + v)) if (!r.ibgp) { const x = add(r.dest, r.mask, r.origin || 'i', r.metric, r.asPath); if (x) x.ceNextHop = r.nextHop; }
      const rd = af.redistribute || {};
      if (rd.connected) for (const c of conn) add(c.dest, c.mask, '?', 0);
      if (rd.static) for (const r of statics) add(r.dest, r.mask, '?', 0);
      if (rd.ospf && dev.ospfVrf[v] && rd.ospf.pid === dev.ospfVrf[v].processId) for (const r of ospf) if (r.code === 'O' || r.code === 'O IA') add(r.dest, r.mask, '?', r.metric);
    }
    const base = out.length ? 16 + bindings(net, devId).filter(b => !b.connected).length : 16;
    return out.sort((a, b) => (a.vrf < b.vrf ? -1 : a.vrf > b.vrf ? 1 : 0) || a.dest - b.dest || a.mask - b.mask)
      .map((p, i) => Object.assign(p, { label: base + i }));
  }
  function compute(net) {
    const pes = Object.keys(net.devices).filter(id => { const d = net.devices[id]; return isLsr(d) && d.bgp && d.bgp.asn != null && ((d.bgp.neighbors || []).some(vpnOn) || d.bgp.vrfAf); });
    const local = new Map(pes.map(id => [id, exported(net, id)]));
    const rid = id => H.bgpRouterId(net.devices[id]);
    let rin = new Map(pes.map(id => [id, []]));
    const sessionsOf = id => H.bgpSessions(net, id).filter(s => s.up && s.type === 'iBGP' && vpnOn(s.localNeighbor) && vpnOn(s.peerNeighbor));
    const best = new Map();
    for (let round = 0; round < 16; round++) {
      for (const id of pes) {
        const b = new Map();
        for (const p of local.get(id)) b.set(p.rd + ' ' + keyOf(p), Object.assign({ src: 'local', pe: id, nextHop: null, originator: rid(id) }, p));
        for (const p of rin.get(id)) {
          if (!reaches(net, id, p.nextHop)) continue;
          const k = p.rd + ' ' + keyOf(p), cur = b.get(k);
          if (!cur || (cur.src !== 'local' && (p.localPref > cur.localPref || (p.localPref === cur.localPref && p.originator < cur.originator)))) b.set(k, p);
        }
        best.set(id, b);
      }
      const next = new Map(pes.map(id => [id, []]));
      for (const id of pes) for (const s of sessionsOf(id)) {
        for (const p of best.get(id).values()) {
          if (p.src !== 'local') {
            if (p.from === s.peer) continue;
            const fromClient = p.fromNeighbor && p.fromNeighbor.vpnv4.rrClient;
            if (!fromClient && !s.localNeighbor.vpnv4.rrClient) continue;
          }
          if (p.originator === rid(s.peer)) continue;
          const ext = s.localNeighbor.vpnv4.sendCommunity !== 'standard';
          next.get(s.peer).push(Object.assign({}, p, { src: 'ibgp', from: id, fromNeighbor: s.peerNeighbor, fromIp: s.localIp,
            nextHop: p.src === 'local' ? s.localIp : p.nextHop, rts: ext ? p.rts : [], localPref: p.localPref != null ? p.localPref : 100 }));
        }
      }
      const sig = m => JSON.stringify([...m].map(([k, v]) => [k, v.map(p => [p.rd, p.dest, p.mask, p.nextHop, p.from]).sort()]));
      if (sig(next) === sig(rin)) break;
      rin = next;
    }
    // Import into VRFs by route target.
    const imports = new Map();
    for (const id of pes) {
      const dev = net.devices[id];
      for (const [v, vrf] of Object.entries(dev.vrfs || {})) {
        const imp = rtList(vrf, 'import'), chosen = new Map();
        if (!imp.length) continue;
        for (const p of (best.get(id) || new Map()).values()) {
          if (p.src === 'local' && p.vrf === v) continue;
          if (!p.rts.some(t => imp.includes(t))) continue;
          const k = keyOf(p), cur = chosen.get(k);
          if (!cur || (cur.src !== 'local' && p.src === 'local')) chosen.set(k, p);
        }
        imports.set(id + '@' + v, [...chosen.values()]);
      }
    }
    return { best, imports, rin };
  }
  const cache = new WeakMap();
  let busy = false;
  function state(net) {
    const fp = H.fingerprint(net), hit = cache.get(net);
    if (hit && hit.fp === fp) return hit.res;
    if (busy) return { best: new Map(), imports: new Map(), rin: new Map() };
    busy = true;
    try { const res = compute(net); cache.set(net, { fp, res }); return res; } finally { busy = false; }
  }
  // Routes a VRF installs from VPNv4 (iBGP, distance 200).
  function vrfImports(net, devId, vrf) {
    return (state(net).imports.get(devId + '@' + vrf) || []).map(p => ({ dest: p.dest, mask: p.mask, proto: 'bgp', ibgp: true, ad: 200, metric: p.metric || 0,
      via: p.nextHop, nextHop: p.nextHop, asPath: p.asPath || [], origin: p.origin, vpn: { pe: p.pe, vrf: p.vrf, label: p.label, nh: p.nextHop, local: p.src === 'local', rd: p.rd } }));
  }
  // The VPNv4 table one PE holds (its exports plus what it received).
  function vpnTable(net, devId) {
    const b = state(net).best.get(devId);
    return b ? [...b.values()].sort((x, y) => (x.rd < y.rd ? -1 : x.rd > y.rd ? 1 : 0) || x.dest - y.dest) : [];
  }
  const vpnSessions = (net, devId) => H.bgpSessions(net, devId).filter(s => vpnOn(s.localNeighbor)).map(s => Object.assign({}, s, {
    vpnUp: s.up && s.type === 'iBGP' && vpnOn(s.peerNeighbor),
    vpnReason: !s.up ? s.reason : s.type !== 'iBGP' ? 'inter-AS VPNv4 is not simulated' : !vpnOn(s.peerNeighbor) ? 'peer has not activated vpnv4' : 'Established',
    received: (state(net).rin.get(devId) || []).filter(p => p.from === s.peer).length }));

  return { ldpOn, ldpRouterId, neighbors, bindings, lfib, lsp, vrfImports, vpnTable, vpnSessions, exported: (net, id) => exported(net, id) };
}

module.exports = { create };
