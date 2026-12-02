// QoS and NetFlow model for the Network Trainer.
//
// Traffic: a lab lists steady flows in net.traffic ({ id, src, dst, proto,
// dport, dscp, kbps }); iperf3 on a host adds one more flow while it runs.
// Each flow follows the forwarding path; at every router it meets the
// ingress and egress service policies, and every egress interface is a
// queue with a line rate (iface.rateKbps, default 1 Gbit/s).
//
// Modelled (MQC, routers only):
//   - class-map match-any | match-all: match dscp / precedence / access-group / any
//   - policy-map actions: set dscp, police <bps> with conform/exceed actions
//     (transmit, drop), priority (LLQ, policed to its rate
//     under congestion), bandwidth <kbps> | percent | remaining percent
//     (CBWFQ guarantees, excess shared by weight), fair-queue, shape average,
//     and a child service-policy under a shaped class (hierarchical QoS)
//   - random-detect [dscp-based | precedence-based] with per-value thresholds:
//     losses in a congested class fall on traffic with lower minimum thresholds first
//   - without a queuing policy a congested interface is FIFO: every flow
//     loses the same share and all of them see queuing delay
//   - service-policy input (marking and policing only) and output
// NetFlow: traditional (ip flow ingress/egress, ip flow-export) and Flexible
// NetFlow (flow record / exporter / monitor, ip flow monitor) over the same
// flows; counters are the steady rates over a 60-second window.
//
// This is a fluid (rate) model: it reports steady-state rates, loss and a
// modelled delay class, not packet timing. Not modelled: WRED, NBAR
// (match protocol), exceed-action remarking, queue limits, WRED's random
// early drops before congestion (WRED here only decides which flows absorb a
// congested class's losses), burst sizes (bc/be), two-rate policers,
// per-packet jitter, sampled NetFlow, and NetFlow on switches.
'use strict';

const DSCP_NAMES = { default: 0, ef: 46, af11: 10, af12: 12, af13: 14, af21: 18, af22: 20, af23: 22, af31: 26, af32: 28, af33: 30, af41: 34, af42: 36, af43: 38,
  cs0: 0, cs1: 8, cs2: 16, cs3: 24, cs4: 32, cs5: 40, cs6: 48, cs7: 56 };
const dscpValue = v => { const s = String(v).toLowerCase(); if (s in DSCP_NAMES) return DSCP_NAMES[s]; return /^\d+$/.test(s) && Number(s) <= 63 ? Number(s) : null; };
const dscpName = n => { const k = Object.keys(DSCP_NAMES).find(x => DSCP_NAMES[x] === n && x !== 'cs0'); return k || String(n); };
const LINE_DEFAULT = 1000000;   // kbit/s
// WRED minimum thresholds (packets) when none are configured: precedence-based
// 20 + 2 x precedence; dscp-based per class, lower for higher drop precedence.
// These follow the classic IOS defaults as far as I know; treat them as approximate.
const WRED_DSCP_MIN = { 0: 20, 10: 32, 12: 28, 14: 24, 18: 32, 20: 28, 22: 24, 26: 32, 28: 28, 30: 24, 34: 32, 36: 28, 38: 24, 8: 22, 16: 24, 24: 26, 32: 28, 40: 30, 48: 32, 56: 34, 46: 36 };
function wredMin(w, dscp) {
  if (w.mode === 'dscp') { const t = (w.dscp || {})[dscp]; return t ? t.min : (WRED_DSCP_MIN[dscp] != null ? WRED_DSCP_MIN[dscp] : 20); }
  const prec = dscp >> 3, t = (w.precedence || {})[prec]; return t ? t.min : 20 + 2 * prec;
}

function create(H) {
  const { ipStr } = H;
  const lineRate = p => (p && p.rateKbps) || LINE_DEFAULT;
  const ifBw = p => (p && p.bandwidth) || lineRate(p);

  function classify(dev, pm, pkt, iface) {
    for (const c of pm.classes) {
      if (c.name === 'class-default') continue;
      const cm = (dev.classMaps || {})[c.name];
      if (!cm || !cm.matches.length) continue;
      const hit = m => m.type === 'any' ? true : m.type === 'dscp' ? m.values.includes(pkt.dscp) : m.type === 'precedence' ? m.values.includes(pkt.dscp >> 3)
        : m.type === 'acl' ? H.aclPermits(dev, m.name, pkt, iface) : false;
      if (cm.matchAll ? cm.matches.every(hit) : cm.matches.some(hit)) return c;
    }
    return pm.classes.find(c => c.name === 'class-default') || { name: 'class-default', actions: {} };
  }
  const pmOf = (dev, name) => name && (dev.policyMaps || {})[name];
  const amount = (spec, base) => spec == null ? null : spec.kbps != null ? spec.kbps : spec.percent != null ? base * spec.percent / 100 : null;

  // Classify entries, apply set dscp, then police each class as an aggregate.
  function classActions(dev, pm, iface, entries) {
    const groups = new Map();
    for (const e of entries) {
      const cls = classify(dev, pm, { src: e.pkt.src, dst: e.pkt.dst, proto: e.pkt.proto, dport: e.pkt.dport, dscp: e.dscp }, iface);
      const a = cls.actions || {};
      if (a.set && a.set.dscp != null) e.dscp = a.set.dscp;
      if (!groups.has(cls.name)) groups.set(cls.name, { cls, list: [], offered: 0, policed: 0 });
      const g = groups.get(cls.name); g.list.push(e); g.offered += e.rate;
    }
    for (const g of groups.values()) {
      const pol = (g.cls.actions || {}).police;
      if (!pol || !(g.offered > pol.bps / 1000)) continue;
      const keep = (pol.bps / 1000) / g.offered;
      for (const e of g.list) e.rate *= keep;
      g.policed = g.offered * (1 - keep);
    }
    return groups;
  }
  const record = (stats, key, base) => { const st = stats.get(key) || Object.assign({ offered: 0, policed: 0, dropped: 0, tx: 0 }, base); stats.set(key, st); return st; };

  // Share capacity C between queues: [{ o, kind: 'priority'|'bw'|'default', rate, weight }].
  function schedule(C, qs) {
    const total = qs.reduce((n, q) => n + q.o, 0);
    for (const q of qs) { q.tx = 0; q.congested = false; }
    if (total <= C + 1e-9) { for (const q of qs) q.tx = q.o; return false; }
    let rem = C;
    for (const q of qs) if (q.kind === 'priority') { q.tx = Math.min(q.o, q.rate, Math.max(0, rem)); rem -= q.tx; }
    const bw = qs.filter(q => q.kind === 'bw');
    const want = bw.reduce((n, q) => n + Math.min(q.o, q.rate), 0), k = want > rem && want > 0 ? rem / want : 1;
    for (const q of bw) q.tx = Math.min(q.o, q.rate) * k;
    rem -= want * k;
    let open = qs.filter(q => q.kind !== 'priority' && q.tx < q.o - 1e-9);
    for (let i = 0; i < 8 && rem > 1e-9 && open.length; i++) {          // excess by weight (water-filling)
      const W = open.reduce((n, q) => n + q.weight, 0);
      let used = 0;
      for (const q of open) { const give = Math.min(q.o - q.tx, rem * q.weight / W); q.tx += give; used += give; }
      rem -= used;
      open = open.filter(q => q.tx < q.o - 1e-9);
    }
    for (const q of qs) q.congested = q.kind !== 'priority' && q.tx < q.o - 1e-6;
    return true;
  }

  // One output queue at capacity C; `base` is what percentages refer to. Sets e.out, e.dscp, e.highDelay.
  function runOutput(dev, iface, pm, C, base, entries, stats, key) {
    if (!pm) {
      const q = { o: entries.reduce((n, e) => n + e.rate, 0), kind: 'default', weight: 1 };
      schedule(C, [q]);
      for (const e of entries) { e.out = q.o > 0 ? e.rate * q.tx / q.o : 0; e.highDelay = q.congested; }
      return;
    }
    const groups = classActions(dev, pm, iface, entries);
    const reserved = [...groups.values()].reduce((n, g) => n + (amount((g.cls.actions || {}).priority, base) || 0) + (amount((g.cls.actions || {}).bandwidth, base) || 0), 0);
    const qs = [];
    for (const g of groups.values()) {
      const a = g.cls.actions || {}, o = g.list.reduce((n, e) => n + e.rate, 0);
      const s = a.shape ? a.shape.bps / 1000 : Infinity, cap = Math.min(o, s);
      let offeredQ = cap;
      const hq = a.child && pmOf(dev, a.child);
      if (hq) {                                   // hierarchical: the child queues inside the shaped rate
        runOutput(dev, iface, pmOf(dev, a.child), Math.min(s, C), Math.min(s, base), g.list, stats, key + '/' + g.cls.name);
        offeredQ = g.list.reduce((n, e) => n + e.out, 0);
        for (const e of g.list) e.rate = e.out;
      } else for (const e of g.list) e.rate = o > 0 ? e.rate * cap / o : 0;
      const bwq = a.bandwidth && a.bandwidth.remaining == null;
      qs.push({ g, o: offeredQ, shapedDrop: hq ? 0 : o - cap, child: !!hq, kind: a.priority ? 'priority' : bwq ? 'bw' : 'default',
        rate: a.priority ? amount(a.priority, base) : bwq ? amount(a.bandwidth, base) : null,
        weight: a.bandwidth ? (a.bandwidth.remaining != null ? a.bandwidth.remaining : amount(a.bandwidth, base)) : Math.max(base - reserved, base * 0.01) });
    }
    schedule(C, qs);
    for (const q of qs) {
      const ratio = q.o > 0 ? q.tx / q.o : 0;
      if ((q.g.cls.actions || {}).fairQueue && !q.child && q.tx < q.o - 1e-9) {     // flow-based fair queueing: max-min fair shares
        let left = q.tx, open = q.g.list.slice();
        for (const e of open) e.fq = 0;
        while (open.length && left > 1e-9) { const share = left / open.length; for (const e of open) { const g = Math.min(share, e.rate - e.fq); e.fq += g; left -= g; } open = open.filter(e => e.fq < e.rate - 1e-9); }
      }
      const wred = (q.g.cls.actions || {}).wred;
      if (wred && !q.child && q.tx < q.o - 1e-9) {                 // WRED: lower minimum threshold drops first
        let loss = q.o - q.tx, open = q.g.list.slice();
        for (const e of open) e.fq = e.rate;
        for (let i = 0; i < 8 && loss > 1e-9 && open.length; i++) {
          const W = open.reduce((n, e) => n + e.fq / wredMin(wred, e.dscp), 0);
          let used = 0;
          for (const e of open) { const d = Math.min(e.fq, loss * (e.fq / wredMin(wred, e.dscp)) / W); e.fq -= d; used += d; }
          loss -= used; open = open.filter(e => e.fq > 1e-9);
        }
      }
      for (const e of q.g.list) {
        if (wred) { const k = e.dscp, w = (q.wredStats = q.wredStats || {}); w[k] = w[k] || { tx: 0, drop: 0 }; const out = e.fq != null ? e.fq : e.rate * ratio; w[k].tx += out; w[k].drop += e.rate - out; }
      }
      for (const e of q.g.list) { e.out = e.fq != null ? e.fq : e.rate * ratio; delete e.fq; e.highDelay = !!e.highDelay && q.child || q.congested || q.shapedDrop > 1e-6; }
      const st = record(stats, key + '|' + q.g.cls.name, { dev: dev.id, iface, dir: 'output', policy: pm.name, cls: q.g.cls.name, level: key.split('/').length - 1 });
      st.offered += q.g.offered; st.policed += q.g.policed; st.dropped += q.g.offered - q.g.policed - q.tx; st.tx += q.tx;
      if (q.wredStats) { st.wred = st.wred || {}; for (const [k, v] of Object.entries(q.wredStats)) { st.wred[k] = st.wred[k] || { tx: 0, drop: 0 }; st.wred[k].tx += v.tx; st.wred[k].drop += v.drop; } }
    }
  }

  // The whole traffic matrix.
  function compute(net, extra) {
    const flows = (net.traffic || []).concat(extra || []).map(f => {
      const srcIp = f.srcIp != null ? f.srcIp : H.sourceIpToward(net, f.src, f.dstIp != null ? f.dstIp : H.primaryIp(net, f.dst));
      const dstIp = f.dstIp != null ? f.dstIp : H.primaryIp(net, f.dst);
      const pkt = { src: srcIp, dst: dstIp, proto: f.proto || 'udp', dport: f.dport };
      const fwd = dstIp == null ? { ok: false, path: [], reason: 'no such host' } : H.forward(net, f.src, pkt, {});
      return { f, pkt, fwd, path: fwd.path || [], rates: [f.kbps], dscps: [f.dscp || 0], high: [], dropAt: [] };
    });
    let stats = new Map();
    for (let pass = 0; pass < 12; pass++) {
      stats = new Map();
      const ingress = new Map(), queues = new Map();
      const group = (m, k, dev, iface) => { if (!m.has(k)) m.set(k, { dev, iface, entries: [] }); return m.get(k).entries; };
      for (const F of flows) {
        if (!F.fwd.ok) continue;
        for (let k = 0; k < F.path.length - 1; k++) {
          const dev = net.devices[F.path[k]];
          const e = { F, k, rate: F.rates[k] || 0, dscp: F.dscps[k] != null ? F.dscps[k] : (F.f.dscp || 0), pkt: F.pkt };
          const inIf = k > 0 && dev.kind === 'router' ? H.faceToward(net, F.path[k], F.path[k - 1]) : null;
          if (inIf && pmOf(dev, ((dev.ifaces[inIf] || {}).servicePolicy || {}).input)) group(ingress, F.path[k] + '|' + inIf, dev, inIf).push(e);
          e.outIf = H.faceToward(net, F.path[k], F.path[k + 1]);
          F.entries = F.entries || []; F.entries[k] = e;
        }
      }
      for (const [k, g] of ingress) {
        const pm = pmOf(g.dev, g.dev.ifaces[g.iface].servicePolicy.input);
        for (const x of classActions(g.dev, pm, g.iface, g.entries).values()) {
          const st = record(stats, k + '|in|' + x.cls.name, { dev: g.dev.id, iface: g.iface, dir: 'input', policy: pm.name, cls: x.cls.name, level: 0 });
          st.offered += x.offered; st.policed += x.policed; st.tx += x.offered - x.policed;
        }
      }
      for (const F of flows) if (F.fwd.ok) for (let k = 0; k < F.path.length - 1; k++) { const e = F.entries[k]; group(queues, F.path[k] + '|' + e.outIf, net.devices[F.path[k]], e.outIf).push(e); }
      for (const [qk, q] of queues) {
        const p = q.dev.ifaces[q.iface], pm = q.dev.kind === 'router' ? pmOf(q.dev, p && (p.servicePolicy || {}).output) : null;
        runOutput(q.dev, q.iface, pm, lineRate(p), ifBw(p), q.entries, stats, qk);
      }
      let changed = false;
      for (const F of flows) if (F.fwd.ok) for (let k = 0; k < F.path.length - 1; k++) {
        const e = F.entries[k];
        if (Math.abs((F.rates[k + 1] || 0) - e.out) > 1e-6 || F.dscps[k + 1] !== e.dscp) changed = true;
        F.rates[k + 1] = e.out; F.dscps[k + 1] = e.dscp; F.high[k] = !!e.highDelay;
      }
      for (const F of flows) F.entries = null;
      if (!changed) break;
    }
    return { flows: flows.map(F => {
      const delivered = F.fwd.ok ? F.rates[F.path.length - 1] || 0 : 0;
      const highHops = F.high.filter(Boolean).length;
      return { id: F.f.id, flow: F.f, ok: F.fwd.ok, reason: F.fwd.reason, path: F.path, offered: F.f.kbps, delivered, lossPct: F.f.kbps ? Math.max(0, 100 * (1 - delivered / F.f.kbps)) : 0,
        lowDelay: F.fwd.ok && highHops === 0, highHops, dscpAt: F.dscps, ratesAt: F.rates, pkt: F.pkt };
    }), stats };
  }
  const cache = new WeakMap();
  function state(net) {
    const fp = H.fingerprint(net), hit = cache.get(net);
    if (hit && hit.fp === fp) return hit.res;
    const res = compute(net);
    cache.set(net, { fp, res });
    return res;
  }
  const flows = net => state(net).flows;
  const flowResult = (net, id) => flows(net).find(f => f.id === id) || null;
  const policyStats = (net, devId) => [...state(net).stats.values()].filter(s => s.dev === devId);
  // One extra flow (iperf3), measured against the lab's background traffic.
  function measure(net, flow) { return compute(net, [Object.assign({ id: '__iperf' }, flow)]).flows.find(f => f.id === '__iperf'); }

  /* ---------- NetFlow ---------- */
  const PKT = 1000;   // modelled average packet size (bytes) for counters
  // Flows seen on one interface in one direction: steady rates over 60 s.
  function seenOn(net, devId, iface, dir) {
    const out = [];
    for (const F of flows(net)) {
      if (!F.ok) continue;
      const k = F.path.indexOf(devId);
      if (k < 0) continue;
      const inIf = k > 0 ? H.faceToward(net, devId, F.path[k - 1]) : null, outIf = k < F.path.length - 1 ? H.faceToward(net, devId, F.path[k + 1]) : null;
      if ((dir === 'input' ? inIf : outIf) !== iface) continue;
      const rate = dir === 'input' ? F.ratesAt[k] : F.ratesAt[k + 1];
      const bytes = Math.round((rate || 0) * 1000 / 8 * 60);
      out.push({ src: F.pkt.src, dst: F.pkt.dst, proto: F.pkt.proto, sport: 49152, dport: F.pkt.dport || 0, dscp: dir === 'input' ? F.dscpAt[k] : F.dscpAt[k + 1],
        inIf, outIf, bytes, pkts: Math.round(bytes / PKT), id: F.id });
    }
    return out;
  }
  const monitorsOn = (dev, iface) => { const p = dev.ifaces[iface] || {}, m = p.flowMonitors || {}; return [['input', m.input], ['output', m.output]].filter(x => x[1]); };
  // Cache of one Flexible NetFlow monitor, aggregated by the record's match fields.
  function monitorCache(net, devId, name) {
    const dev = net.devices[devId], mon = (dev.flowMonitors || {})[name];
    if (!mon) return null;
    const rec = recordOf(dev, mon.record);
    const rows = new Map();
    for (const iface of Object.keys(dev.ifaces)) for (const [dir, m] of monitorsOn(dev, iface)) {
      if (m !== name) continue;
      for (const s of seenOn(net, devId, iface, dir)) {
        const key = rec.match.map(f => fieldOf(s, f)).join('|');
        const r = rows.get(key) || { s, bytes: 0, pkts: 0 };
        r.bytes += s.bytes; r.pkts += s.pkts; rows.set(key, r);
      }
    }
    return { mon, rec, rows: [...rows.values()] };
  }
  const PREDEF = { 'netflow ipv4 original-input': { match: ['ipv4 tos', 'ipv4 protocol', 'ipv4 source address', 'ipv4 destination address', 'transport source-port', 'transport destination-port', 'interface input'], collect: ['interface output', 'counter bytes', 'counter packets'] } };
  function recordOf(dev, name) {
    if (PREDEF[name]) return Object.assign({ name, predefined: true }, PREDEF[name]);
    const r = (dev.flowRecords || {})[name];
    return r ? Object.assign({ name }, r) : { name, match: [], collect: [] };
  }
  function fieldOf(s, f) {
    switch (f) {
      case 'ipv4 source address': return ipStr(s.src);
      case 'ipv4 destination address': return ipStr(s.dst);
      case 'ipv4 protocol': return s.proto === 'tcp' ? 6 : s.proto === 'udp' ? 17 : 1;
      case 'transport source-port': return s.sport;
      case 'transport destination-port': return s.dport;
      case 'ipv4 dscp': return '0x' + s.dscp.toString(16).padStart(2, '0');
      case 'ipv4 tos': return '0x' + (s.dscp << 2).toString(16).padStart(2, '0');
      case 'interface input': return s.inIf || 'Null';
      case 'interface output': return s.outIf || 'Null';
      case 'counter bytes': case 'counter bytes long': return s.bytes;
      case 'counter packets': case 'counter packets long': return s.pkts;
      default: return '';
    }
  }
  // Can the exporter reach its collector?
  function exporterState(net, devId, name) {
    const dev = net.devices[devId], ex = (dev.flowExporters || {})[name];
    if (!ex || ex.destination == null) return { ok: false, reason: 'no destination' };
    const src = ex.source && dev.ifaces[ex.source] ? dev.ifaces[ex.source].ip : undefined;
    const r = H.ping(net, devId, ex.destination, { src, proto: 'udp', dport: ex.port || 9995 });
    return { ok: r.ok, reason: r.ok ? 'reachable' : r.reason };
  }
  // Does `devId` export flow records to `collector` (an IP)? Either flavour.
  function exportsTo(net, devId, collector) {
    const dev = net.devices[devId];
    const used = new Set(Object.values(dev.ifaces).flatMap(p => Object.values(p.flowMonitors || {})));
    for (const [m, mon] of Object.entries(dev.flowMonitors || {})) {
      if (!used.has(m)) continue;
      for (const e of mon.exporters || []) {
        const ex = (dev.flowExporters || {})[e];
        if (ex && ex.destination === collector && exporterState(net, devId, e).ok && (monitorCache(net, devId, m).rows.length > 0)) return { ok: true, via: 'monitor ' + m };
      }
    }
    const t = dev.flowExport;
    if (t && t.destination === collector && Object.values(dev.ifaces).some(p => p.ipFlow)) {
      const src = t.source && dev.ifaces[t.source] ? dev.ifaces[t.source].ip : undefined;
      if (H.ping(net, devId, collector, { src, proto: 'udp', dport: t.port }).ok) return { ok: true, via: 'ip flow-export' };
    }
    return { ok: false };
  }

  return { flows, flowResult, policyStats, measure, classify, seenOn, monitorCache, recordOf, fieldOf, exporterState, exportsTo, lineRate, ifBw, PREDEF };
}

module.exports = { create, dscpValue, dscpName, DSCP_NAMES, wredMin };
