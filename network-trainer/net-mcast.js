// IP multicast model for the Network Trainer: IGMP, PIM and the RPF check.
//
// Modelled:
//   - ip multicast-routing; PIM on an interface (ip pim sparse-mode |
//     dense-mode); PIM neighbors on shared segments; the DR is the highest
//     PIM address on a segment (default priority)
//   - IGMP: receivers are hosts that join a group (lab: mcastJoins, with an
//     optional source) or routers with ip igmp join-group; IGMPv2 by default,
//     ip igmp version 3 needed for source-specific (SSM) joins
//   - RPF: joins and traffic follow the unicast route toward the RP or the
//     source; every hop needs a PIM neighbor on the RPF interface
//   - PIM-SM with a static RP (ip pim rp-address): shared tree from the last
//     hop to the RP, register from the first hop, RP's join toward the
//     source, then the switch to the shortest-path tree unless
//     ip pim spt-threshold infinity
//   - RP discovery: BSR (bsr-candidate, rp-candidate; bootstrap flooded hop
//     by hop) and Auto-RP (send-rp-announce, send-rp-discovery; flooded in
//     dense mode, so sparse networks need sparse-dense-mode or autorp
//     listener); a dynamic RP beats a static one unless override
//   - PIM-SSM (ip pim ssm default, 232.0.0.0/8): (S,G) joins straight to
//     the source, no RP
//   - PIM-DM: flood and prune, so delivery needs dense mode along the RPF path
//
// Not modelled: group-range lists for RPs, hash-mask RP selection (one RP
// serves 224.0.0.0/4), Anycast RP/MSDP, bidir PIM, DR priority,
// asserts, IGMP snooping, TTL scoping, timers and packet counters.
'use strict';

function create(H) {
  const { ipStr, l2Domain, ownsIp, directIface, sameNet } = H;
  const up = p => p && p.up !== false && p.ip != null;
  const isMcast = a => a != null && (a >>> 28) === 14;
  const SSM_BASE = H.ip('232.0.0.0');
  const pimOn = (dev, n) => { const p = dev && dev.ifaces[n]; return !!dev && dev.kind === 'router' && !!dev.multicastRouting && up(p) && !!p.pim; };
  const isSsm = (dev, g) => !!(dev && dev.pimSsm) && sameNet(g, SSM_BASE, 8);
  const denseOk = p => p.pim === 'dense' || p.pim === 'sparse-dense';
  const ifIp = (dev, n) => { const p = dev && n && dev.ifaces[n]; return p && up(p) ? p.ip : null; };

  // Hop-by-hop flood from an origin router, accepted only from the RPF
  // neighbor toward the origin address; linkOk(upDev, upIf, dev, inIf) gates each hop.
  function flood(net, originId, originIp, linkOk, scope) {
    const hops = new Map([[originId, 0]]);
    const routers = Object.keys(net.devices).filter(id => net.devices[id].kind === 'router' && net.devices[id].multicastRouting);
    for (let changed = true, guard = 0; changed && guard < 32; guard++) {
      changed = false;
      for (const id of routers) {
        if (hops.has(id)) continue;
        const st = rpfStep(net, id, originIp);
        if (!st.iface || !pimOn(net.devices[id], st.iface)) continue;
        const target = st.connected ? originIp : st.nbr;
        const upn = l2Domain(net, id, st.iface).find(([d, n]) => net.devices[d].ifaces[n].ip === target || (st.connected && d === originId));
        if (!upn || !hops.has(upn[0]) || !pimOn(net.devices[upn[0]], upn[1])) continue;
        if (linkOk && !linkOk(net.devices[upn[0]], upn[1], net.devices[id], st.iface)) continue;
        if (scope != null && hops.get(upn[0]) + 1 > scope) continue;
        hops.set(id, hops.get(upn[0]) + 1); changed = true;
      }
    }
    return hops;
  }
  // BSR: the candidate with the highest priority (then address) wins; its
  // bootstrap messages flood hop by hop; candidate RPs unicast to it; the RP
  // with the lowest C-RP priority (then highest address) serves all groups.
  function bsrState(net) {
    const cands = Object.keys(net.devices).filter(id => { const d = net.devices[id]; return d.kind === 'router' && d.multicastRouting && d.pimBsr && ifIp(d, d.pimBsr.iface) != null; });
    if (!cands.length) return null;
    const pr = id => net.devices[id].pimBsr.priority || 0, ipOf = id => ifIp(net.devices[id], net.devices[id].pimBsr.iface);
    const bsr = cands.sort((a, b) => pr(b) - pr(a) || ipOf(b) - ipOf(a))[0], bsrIp = ipOf(bsr);
    const reached = flood(net, bsr, bsrIp, null, null);
    const crps = Object.keys(net.devices).filter(id => { const d = net.devices[id]; return reached.has(id) && d.pimCrp && ifIp(d, d.pimCrp.iface) != null && (id === bsr || H.ping(net, id, bsrIp).ok); })
      .map(id => ({ id, ip: ifIp(net.devices[id], net.devices[id].pimCrp.iface), priority: net.devices[id].pimCrp.priority || 0 }))
      .sort((a, b) => a.priority - b.priority || b.ip - a.ip);
    return { bsr, bsrIp, reached, crps, rp: crps[0] || null };
  }
  // Auto-RP: candidate RPs announce to 224.0.1.39 and the mapping agent tells
  // everyone on 224.0.1.40, both flooded in dense mode: every hop needs dense
  // or sparse-dense mode, or ip pim autorp listener on sparse interfaces.
  function autoRpState(net) {
    // The forwarding router decides: it floods 224.0.1.39/40 out an interface in dense or sparse-dense mode, or out a sparse one with the listener.
    const ok = (ud, ui) => denseOk(ud.ifaces[ui]) || (!!ud.autoRpListener && ud.ifaces[ui].pim === 'sparse');
    const live = (d, x) => d.kind === 'router' && d.multicastRouting && x && ifIp(d, x.iface) != null;
    const mas = Object.keys(net.devices).filter(id => live(net.devices[id], net.devices[id].autoRpDiscovery));
    if (!mas.length) return null;
    const crpIds = Object.keys(net.devices).filter(id => live(net.devices[id], net.devices[id].autoRpAnnounce));
    const ma = mas.sort((a, b) => ifIp(net.devices[b], net.devices[b].autoRpDiscovery.iface) - ifIp(net.devices[a], net.devices[a].autoRpDiscovery.iface))[0], maIp = ifIp(net.devices[ma], net.devices[ma].autoRpDiscovery.iface);
    const heard = crpIds.filter(id => { const x = net.devices[id].autoRpAnnounce, f = flood(net, id, ifIp(net.devices[id], x.iface), ok, x.scope); return f.has(ma); })
      .map(id => ({ id, ip: ifIp(net.devices[id], net.devices[id].autoRpAnnounce.iface) })).sort((a, b) => b.ip - a.ip);
    const reached = flood(net, ma, maIp, ok, net.devices[ma].autoRpDiscovery.scope);
    return { ma, maIp, heard, reached, rp: heard[0] || null };
  }
  const cacheRp = new WeakMap();
  function rpStates(net) {
    const fp = H.fingerprint(net), hit = cacheRp.get(net);
    if (hit && hit.fp === fp) return hit.res;
    const res = { bsr: bsrState(net), auto: autoRpState(net) };
    cacheRp.set(net, { fp, res });
    return res;
  }
  // The RP a router uses: dynamic (BSR or Auto-RP) before static, unless the
  // static RP has override. Both dynamic methods at once is reported, not resolved.
  function rpInfo(net, devId) {
    const dev = net.devices[devId], st = rpStates(net), stat = dev && dev.pimRp != null ? dev.pimRp : null;
    const b = st.bsr && st.bsr.reached.has(devId) && st.bsr.rp ? { rp: st.bsr.rp.ip, source: 'bootstrap', via: st.bsr.bsrIp } : null;
    const a = st.auto && st.auto.reached.has(devId) && st.auto.rp ? { rp: st.auto.rp.ip, source: 'Auto-RP', via: st.auto.maIp } : null;
    if (stat != null && dev.pimRpOverride) return { rp: stat, source: 'static (override)' };
    if (a && b) return { rp: null, source: 'conflict', reason: devId + ' learns RPs from both Auto-RP and BSR; Cisco does not support both in one network' };
    return a || b || (stat != null ? { rp: stat, source: 'static' } : { rp: null, source: 'none' });
  }
  const rpOf = (net, devId) => rpInfo(net, devId).rp;

  // PIM routers on the segment of devId/iface (including itself).
  function segmentRouters(net, devId, iface) {
    const out = [[devId, iface]];
    for (const [d, i] of l2Domain(net, devId, iface)) if (d !== devId && pimOn(net.devices[d], i)) out.push([d, i]);
    return out;
  }
  function neighbors(net, devId) {
    const dev = net.devices[devId], out = [];
    for (const n of Object.keys(dev.ifaces || {})) if (pimOn(dev, n))
      for (const [d, i] of segmentRouters(net, devId, n)) if (d !== devId) out.push({ iface: n, peer: d, peerIface: i, ip: net.devices[d].ifaces[i].ip, dr: isDr(net, d, i) });
    return out;
  }
  function isDr(net, devId, iface) {
    const list = segmentRouters(net, devId, iface);
    const top = list.reduce((b, [d, i]) => (!b || net.devices[d].ifaces[i].ip > net.devices[b[0]].ifaces[b[1]].ip ? [d, i] : b), null);
    return !!top && top[0] === devId;
  }
  // IGMP memberships on one router interface: hosts and the router itself.
  function members(net, devId, iface) {
    const dev = net.devices[devId], p = dev.ifaces[iface], out = [];
    if (!pimOn(dev, iface)) return out;
    const v3 = Number(p.igmpVersion || 2) === 3;
    for (const j of p.igmpJoins || []) out.push({ who: devId, iface, group: j.group, source: j.source != null ? j.source : null, local: true, v3ok: j.source == null || v3 });
    const seen = new Set();
    for (const [d] of l2Domain(net, devId, iface)) {
      const h = net.devices[d]; if (!h || seen.has(d) || d === devId || h.kind === 'router') continue; seen.add(d);
      for (const j of h.mcastJoins || []) out.push({ who: d, iface, group: H.ip(j.group), source: j.source != null ? H.ip(j.source) : null, v3ok: j.source == null || v3 });
    }
    return out;
  }
  // Reverse-path lookup from devId toward an address, hop by hop, over PIM neighbors.
  function rpfStep(net, devId, target) {
    const dev = net.devices[devId], gv = H.globalView(dev);
    if (ownsIp(gv, target)) return { self: true };
    const conn = directIface(gv, target);
    if (conn) return { iface: conn, nbr: null, connected: true, route: { dest: H.networkOf(dev.ifaces[conn].ip, dev.ifaces[conn].mask), mask: dev.ifaces[conn].mask, proto: 'connected' } };
    const r = H.routeLookupReachable(net, devId, target);
    if (!r || r.via == null) return { fail: 'no route to ' + ipStr(target) };
    const iface = r.iface && dev.ifaces[r.iface] ? r.iface : directIface(gv, r.via);
    return { iface, nbr: r.via, route: r };
  }
  function treeTo(net, fromId, target, dense) {
    const hops = [];
    let cur = fromId;
    for (let i = 0; i < 16; i++) {
      const s = rpfStep(net, cur, target);
      if (s.self) return { ok: true, hops, end: cur };
      if (s.fail) return { ok: false, hops, reason: cur + ': ' + s.fail, at: cur };
      if (!pimOn(net.devices[cur], s.iface)) return { ok: false, hops, reason: cur + ': PIM is not enabled on RPF interface ' + s.iface, at: cur };
      if (dense && !denseOk(net.devices[cur].ifaces[s.iface])) return { ok: false, hops, reason: cur + ': ' + s.iface + ' is not in dense mode', at: cur };
      if (s.connected) { hops.push({ dev: cur, iif: s.iface, nbr: null }); return { ok: true, hops, end: cur, sourceSegment: true }; }
      const up2 = l2Domain(net, cur, s.iface).find(([d, n]) => net.devices[d].ifaces[n].ip === s.nbr);
      if (!up2) return { ok: false, hops, reason: cur + ': RPF neighbor ' + ipStr(s.nbr) + ' is not on ' + s.iface, at: cur };
      if (!pimOn(net.devices[up2[0]], up2[1])) return { ok: false, hops, reason: cur + ': RPF neighbor ' + ipStr(s.nbr) + ' (' + up2[0] + ') is not a PIM neighbor on ' + s.iface, at: cur };
      if (dense && !denseOk(net.devices[up2[0]].ifaces[up2[1]])) return { ok: false, hops, reason: up2[0] + ': ' + up2[1] + ' is not in dense mode', at: up2[0] };
      hops.push({ dev: cur, iif: s.iface, nbr: s.nbr, up: up2[0], upIface: up2[1] });
      cur = up2[0];
    }
    return { ok: false, hops, reason: 'RPF loop toward ' + ipStr(target) };
  }
  // The first-hop router for a source: the DR on its segment (or the source itself if it routes multicast).
  function firstHop(net, srcId, srcIp) {
    const dev = net.devices[srcId];
    if (dev.kind === 'router' && dev.multicastRouting) return srcId;
    for (const [n] of Object.entries(dev.ifaces || {})) {
      if (!up(dev.ifaces[n]) || dev.ifaces[n].ip !== srcIp) continue;
      for (const [d, i] of l2Domain(net, srcId, n)) if (pimOn(net.devices[d], i) && isDr(net, d, i)) return d;
    }
    return null;
  }
  const allMembers = net => Object.keys(net.devices).filter(id => net.devices[id].kind === 'router').flatMap(id => Object.keys(net.devices[id].ifaces || {}).flatMap(n => members(net, id, n).map(m => Object.assign({ lhr: id }, m))));
  // Can traffic from srcId to group reach each member?
  function deliver(net, srcId, group, srcIp) {
    const sip = srcIp != null ? srcIp : H.primaryIp(net, srcId);
    const out = [], fhr = firstHop(net, srcId, sip), routerSrc = net.devices[srcId].kind === 'router';
    for (const m of allMembers(net)) {
      if (m.group !== group) continue;
      const L = net.devices[m.lhr], ldr = m.local || isDr(net, m.lhr, m.iface);
      const res = { receiver: m.who, lhr: m.lhr, iface: m.iface, local: !!m.local };
      if (!ldr) { out.push(Object.assign(res, { ok: false, skip: true, reason: m.lhr + ' is not the DR on ' + m.iface })); continue; }
      if (!fhr) { out.push(Object.assign(res, { ok: false, reason: 'no PIM designated router on the source\'s segment' })); continue; }
      if (m.source != null && m.source !== sip) { out.push(Object.assign(res, { ok: false, reason: m.who + ' joined (' + ipStr(m.source) + ', ' + ipStr(group) + ') only' })); continue; }
      const dense = L.ifaces[m.iface].pim === 'dense' || (L.ifaces[m.iface].pim === 'sparse-dense' && rpOf(net, m.lhr) == null);
      if (dense) { const t = treeTo(net, m.lhr, sip, true); out.push(Object.assign(res, t.ok ? { ok: true, mode: 'dense', spt: t } : { ok: false, mode: 'dense', reason: t.reason })); continue; }
      if (isSsm(L, group)) {
        if (m.source == null) { out.push(Object.assign(res, { ok: false, mode: 'ssm', reason: 'SSM range: ' + m.who + ' must join a specific source (IGMPv3)' })); continue; }
        if (!m.v3ok) { out.push(Object.assign(res, { ok: false, mode: 'ssm', reason: m.lhr + ' ' + m.iface + ' runs IGMPv2, which cannot carry the source of an SSM join' })); continue; }
        const t = treeTo(net, m.lhr, sip, false);
        out.push(Object.assign(res, t.ok ? { ok: true, mode: 'ssm', spt: t } : { ok: false, mode: 'ssm', reason: t.reason })); continue;
      }
      if (m.source != null && !m.v3ok) { out.push(Object.assign(res, { ok: false, mode: 'sparse', reason: m.lhr + ' ' + m.iface + ' runs IGMPv2, which cannot carry a source-specific join' })); continue; }
      const rp = rpOf(net, m.lhr), info = rpInfo(net, m.lhr);
      if (rp == null) { out.push(Object.assign(res, { ok: false, mode: 'sparse', reason: info.reason || m.lhr + ' has no RP for ' + ipStr(group) })); continue; }
      const frp = rpOf(net, fhr);
      if (frp !== rp) { out.push(Object.assign(res, { ok: false, mode: 'sparse', reason: frp == null ? fhr + ' (first hop) has no RP to register with' : 'RP mismatch: ' + fhr + ' uses ' + ipStr(frp) + ', ' + m.lhr + ' uses ' + ipStr(rp) })); continue; }
      const rpId = H.deviceOwning(net, rp);
      if (!rpId || !net.devices[rpId].multicastRouting) { out.push(Object.assign(res, { ok: false, mode: 'sparse', reason: 'the RP ' + ipStr(rp) + ' does not route multicast' })); continue; }
      const shared = treeTo(net, m.lhr, rp, false);
      if (!shared.ok) { out.push(Object.assign(res, { ok: false, mode: 'sparse', reason: 'shared tree: ' + shared.reason })); continue; }
      const reg = fhr === rpId || H.ping(net, fhr, rp).ok;
      if (!reg) { out.push(Object.assign(res, { ok: false, mode: 'sparse', reason: fhr + ' cannot register with the RP ' + ipStr(rp) })); continue; }
      const toSrc = rpId === fhr || (routerSrc && rpId === srcId) ? { ok: true, hops: [] } : treeTo(net, rpId, sip, false);
      if (!toSrc.ok) { out.push(Object.assign(res, { ok: false, mode: 'sparse', reason: 'RP join toward the source: ' + toSrc.reason })); continue; }
      const spt = L.pimSptInfinity ? null : treeTo(net, m.lhr, sip, false);
      out.push(Object.assign(res, { ok: true, mode: 'sparse', shared, toSrc, spt: spt && spt.ok ? spt : null, rp, rpId, fhr }));
    }
    return out;
  }
  const sources = net => (net.mcastSources || []).map(s => ({ dev: s.dev, group: H.ip(s.group), ip: s.ip != null ? H.ip(s.ip) : H.primaryIp(net, s.dev) }));

  // Multicast routing table of one router: (*,G) and (S,G) entries.
  function mroutes(net, devId) {
    const tab = new Map();
    const ent = (S, G, iif, nbr, flag) => {
      const k = (S == null ? '*' : S) + '|' + G;
      if (!tab.has(k)) tab.set(k, { S, G, iif: iif === undefined ? null : iif, nbr: nbr || null, oil: new Set(), flags: new Set() });
      const e = tab.get(k); if (flag) for (const f of flag) e.flags.add(f);
      return e;
    };
    const walk = (t, S, G, firstOil, flags, lastFlags) => {
      let oil = firstOil;
      for (const h of t.hops) {
        if (h.dev === devId) { const e = ent(S, G, h.iif, h.nbr, flags); if (oil) e.oil.add(oil); }
        oil = h.upIface;
      }
      if (t.end === devId && oil && !t.sourceSegment) { const e = ent(S, G, lastFlags && lastFlags.iif || null, null, lastFlags ? lastFlags.flags : flags); e.oil.add(oil); }
    };
    const mem = allMembers(net).filter(m => m.lhr === devId);
    for (const m of mem) {
      const L = net.devices[devId], sparse = L.ifaces[m.iface].pim !== 'dense' && rpOf(net, devId) != null;
      if (sparse && !isSsm(L, m.group) && m.source == null) {
        const rp = rpOf(net, devId);
        const e = ent(null, m.group, undefined, null, ['S', m.local ? 'L' : 'C']);
        e.rp = rp; e.oil.add(m.iface);
        if (rp != null) { const t = treeTo(net, devId, rp, false); const h = t.hops.find(x => x.dev === devId); if (h) { e.iif = h.iif; e.nbr = h.nbr; } }
      }
    }
    // Shared-tree state upstream of last-hop routers, and the RP's own (*,G).
    for (const id of Object.keys(net.devices)) {
      if (id === devId || net.devices[id].kind !== 'router') continue;
      for (const m of allMembers(net).filter(x => x.lhr === id && x.source == null && !isSsm(net.devices[id], x.group) && net.devices[id].ifaces[x.iface].pim !== 'dense')) {
        const rp = rpOf(net, id); if (rp == null) continue;
        const t = treeTo(net, id, rp, false); if (!t.ok) continue;
        let oil = null;
        for (const h of t.hops) { if (h.dev === devId) { const e = ent(null, m.group, h.iif, h.nbr, ['S']); e.rp = rp; if (oil) e.oil.add(oil); } oil = h.upIface; }
        if (t.end === devId && oil) { const e = ent(null, m.group, null, null, ['S']); e.rp = rp; e.oil.add(oil); }
      }
    }
    // (S,G) state for active sources.
    for (const s of sources(net)) {
      for (const d of deliver(net, s.dev, s.group, s.ip)) {
        if (!d.ok) continue;
        const sptT = d.spt;
        if (sptT) walk(sptT, s.ip, s.group, d.iface, d.mode === 'ssm' ? ['s', 'T'] : d.mode === 'dense' ? ['T'] : ['T'], null);
        if (d.mode === 'sparse' && d.toSrc && (!sptT || d.rpId === devId)) walk(d.toSrc, s.ip, s.group, null, ['T'], null);
        if (d.mode === 'sparse' && d.fhr === devId && d.fhr !== d.rpId) {
          const fe = ent(s.ip, s.group, null, null, ['F', 'T']);
          const st = rpfStep(net, devId, s.ip); if (st.iface) fe.iif = st.iface;
        }
      }
    }
    return [...tab.values()].sort((a, b) => a.G - b.G || (a.S == null ? -1 : b.S == null ? 1 : a.S - b.S));
  }
  return { isMcast, pimOn, neighbors, isDr, members, rpfStep, treeTo, deliver, mroutes, isSsm, rpOf, rpInfo, rpStates, sources };
}

module.exports = { create };
