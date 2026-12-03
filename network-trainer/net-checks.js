// Mission checks — pure functions of the model that return { ok, reason }.
// These are what a mission's success criteria are built from, and what the
// no-code mission editor would expose. Direct parallel to the sysadmin checkers.
const M = require('./net-model');

// Primary address of a device (first up interface with an IP).
function primaryIp(dev) {
  for (const n in dev.ifaces) { const f = dev.ifaces[n]; if (f.up !== false && f.ip != null) return f.ip; }
  return null;
}

// Host A can reach host B (round trip), optionally for a specific proto/port.
function reachable(net, aId, bId, base = {}) {
  const b = net.devices[bId]; if (!b) return { ok: false, reason: `no device ${bId}` };
  const dst = primaryIp(b); if (dst == null) return { ok: false, reason: `${bId} has no IP` };
  const r = M.ping(net, aId, dst, base);
  return { ok: r.ok, reason: r.ok ? `${aId} reaches ${bId}` : `${aId} cannot reach ${bId}: ${r.reason}` };
}
function notReachable(net, aId, bId, base = {}) {
  const r = reachable(net, aId, bId, base);
  return { ok: !r.ok, reason: r.ok ? `${aId} can reach ${bId} but should not` : `${aId} correctly cannot reach ${bId}` };
}

// Device has a route covering the given CIDR (e.g. "10.0.2.0/24").
function routeExists(net, devId, cidrStr) {
  const d = net.devices[devId]; if (!d) return { ok: false, reason: `no device ${devId}` };
  const c = M.cidr(cidrStr);
  const hit = (d.routes || []).some(r => M.networkOf(r.dest, c.prefix) === c.net && r.mask >= c.prefix);
  return { ok: hit, reason: hit ? `${devId} has a route to ${cidrStr}` : `${devId} has no route to ${cidrStr}` };
}

// An interface has an address inside the intended CIDR.
function subnetCorrect(net, devId, ifaceName, cidrStr) {
  const d = net.devices[devId]; const f = d && d.ifaces[ifaceName];
  if (!f) return { ok: false, reason: `no interface ${devId}/${ifaceName}` };
  const c = M.cidr(cidrStr);
  const ok = f.ip != null && f.mask === c.prefix && M.networkOf(f.ip, c.prefix) === c.net;
  return { ok, reason: ok ? `${devId}/${ifaceName} is correctly in ${cidrStr}` : `${devId}/${ifaceName} (${f.ip == null ? 'unset' : M.ipStr(f.ip) + '/' + f.mask}) is not in ${cidrStr}` };
}

// A firewall/host blocks a specific packet from a source host to a destination IP.
function aclBlocks(net, srcId, dstCidrOrIp, pkt) {
  const dst = typeof dstCidrOrIp === 'number' ? dstCidrOrIp : M.ip(dstCidrOrIp);
  const r = M.forward(net, srcId, { src: M.sourceIpToward(net, srcId, dst), dst, proto: pkt.proto, dport: pkt.dport });
  const blocked = !r.ok && /ACL/.test(r.reason);
  return { ok: blocked, reason: blocked ? `traffic is blocked (${r.reason} at ${r.at})` : `traffic was NOT blocked (${r.reason})` };
}

// A device is offering a service on a port.
function serviceUp(net, devId, port) {
  const d = net.devices[devId];
  const ok = !!(d && d.services && d.services[port]);
  return { ok, reason: ok ? `${devId} offers ${d.services[port]} on ${port}` : `${devId} has no service on port ${port}` };
}

// A name resolves, from devId's point of view, to the expected address.
function resolves(net, devId, name, expectIp) {
  const r = M.resolveName(net, devId, name);
  if (!r.ok) return { ok: false, reason: `${devId} cannot resolve ${name}: ${r.reason}` };
  if (expectIp == null) return { ok: true, reason: `${devId} resolves ${name} to ${M.ipStr(r.ip)}` };
  const want = typeof expectIp === 'number' ? expectIp : M.ip(expectIp);
  const ok = r.ip === want;
  return { ok, reason: ok ? `${devId} resolves ${name} to ${M.ipStr(r.ip)}` : `${devId} resolves ${name} to ${M.ipStr(r.ip)}, expected ${M.ipStr(want)}` };
}

function ospfNeighbor(net, devId, peerId) {
  const ns = M.ospfNeighbors(net, devId);
  const hit = ns.some(n => (!peerId || n.id === peerId) && n.state !== 'EXSTART');
  return { ok: hit, reason: hit ? `${devId} has OSPF neighbor ${peerId || ns.map(n=>n.id).join(',')}` : `${devId} has no OSPF neighbor${peerId ? ' ' + peerId : ''}` };
}
function ospf6Neighbor(net, devId, peerId) {
  const ns = (M.V6R && M.V6R.o3Neighbors(net, devId)) || [];
  const hit = ns.some(n => !peerId || n.id === peerId);
  return { ok: hit, reason: hit ? `${devId} has OSPFv3 neighbor ${peerId || ns.map(n => n.id).join(',')}` : `${devId} has no OSPFv3 neighbor${peerId ? ' ' + peerId : ''}` };
}
function mcastDelivered(net, source, group, receiver) {
  const d = M.MCAST.deliver(net, source, M.ip(group)).find(x => x.receiver === receiver && !x.skip);
  return { ok: !!(d && d.ok), reason: d ? (d.ok ? receiver + ' receives ' + group + ' from ' + source + ' (' + d.mode + ')' : receiver + ' does not receive ' + group + ': ' + d.reason) : receiver + ' has not joined ' + group + ' on a multicast router' };
}
function flowQuality(net, id, want = {}) {
  const r = M.QOS.flowResult(net, id);
  if (!r) return { ok: false, reason: 'no traffic flow ' + id };
  if (!r.ok) return { ok: false, reason: id + ' does not reach its destination (' + r.reason + ')' };
  const bad = [];
  if (want.maxLossPct != null && r.lossPct > want.maxLossPct) bad.push('loses ' + r.lossPct.toFixed(1) + '% (at most ' + want.maxLossPct + '%)');
  if (want.minKbps != null && r.delivered < want.minKbps - 1e-6) bad.push('gets ' + Math.round(r.delivered) + ' kbit/s (at least ' + want.minKbps + ')');
  if (want.lowDelay && !r.lowDelay) bad.push('waits in a congested queue');
  return { ok: !bad.length, reason: bad.length ? id + ' ' + bad.join(', ') : id + ': ' + Math.round(r.delivered) + ' of ' + r.offered + ' kbit/s, ' + (r.lowDelay ? 'no queuing delay' : 'queuing delay') };
}
function netflowExport(net, devId, collector) {
  const r = M.QOS.exportsTo(net, devId, M.ip(collector));
  return { ok: r.ok, reason: r.ok ? devId + ' exports flows to ' + collector + ' (' + r.via + ')' : devId + ' does not export flow records to ' + collector };
}
function ldpNeighbor(net, devId, peerId) {
  const n = M.MPLS.neighbors(net, devId).find(x => x.peer === peerId);
  return { ok: !!(n && n.up), reason: n && n.up ? `${devId} has an LDP session with ${peerId}` : `${devId} has no LDP session with ${peerId}` + (n ? ' (' + n.reason + ')' : '') };
}
function ospfRoute(net, devId, cidrStr) {
  const c = M.cidr(cidrStr);
  const hit = M.ospfLearned(net, devId).some(r => M.networkOf(r.dest, c.prefix) === c.net && r.mask >= c.prefix);
  return { ok: hit, reason: hit ? `${devId} learned ${cidrStr} via OSPF` : `${devId} has not learned ${cidrStr} via OSPF` };
}
// The route a router actually uses for an exact prefix, after administrative
// distance: optionally by protocol, OSPF code (O, O IA, O E2, O N2…) and next hop.
function routeSelected(net, devId, cidrStr, want = {}) {
  const c = M.cidr(cidrStr);
  const rs = (want.vrf ? M.vrfRoutes(net, devId, want.vrf) : M.allRoutes(net, devId)).filter(r => r.dest === c.net && r.mask === c.prefix);
  const describe = rs.map(r => (r.code || (r.proto === 'bgp' ? 'B' : 'S')) + ' via ' + M.ipStr(r.via)).join(', ') || 'no route';
  const proto = r => r.proto || 'static';
  if (want.absent) {
    const hit = rs.filter(r => !want.proto || proto(r) === want.proto);
    return { ok: !hit.length, reason: hit.length ? `${devId} still has ${cidrStr} (${describe})` : `${devId} has no ${want.proto ? want.proto + ' ' : ''}route for ${cidrStr}` };
  }
  const ok = rs.some(r => (!want.proto || proto(r) === want.proto) && (!want.code || r.code === want.code) && (want.via == null || r.via === M.ip(want.via)));
  const expected = [want.code || want.proto, want.via && 'via ' + want.via].filter(Boolean).join(' ');
  const where = want.vrf ? devId + ' (VRF ' + want.vrf + ')' : devId;
  return { ok, reason: ok ? `${where} uses ${cidrStr}: ${describe}` : `${where} uses ${cidrStr}: ${describe}; expected ${expected || 'a route'}` };
}
function eigrpNeighbor(net, devId, peerId) {
  const ns = M.EIGRP.neighbors(net, devId), hit = ns.some(n => n.id === peerId);
  const why = M.EIGRP.problems(net, devId).filter(p => p.peer === peerId).map(p => p.reason).join(', ');
  return { ok: hit, reason: hit ? `${devId} has EIGRP neighbor ${peerId}` : `${devId} has no EIGRP neighbor ${peerId}${why ? ' (' + why + ')' : ''}` };
}
function trackState(net, devId, id, wantUp) {
  const dev = net.devices[devId], exists = !!(dev.tracks && dev.tracks[id]);
  const up = exists && M.trackUp(net, devId, String(id));
  const ok = exists && up === !!wantUp;
  return { ok, reason: !exists ? `${devId} has no track object ${id}` : `${devId} track ${id} is ${up ? 'Up' : 'Down'}` };
}
function reachableVia(net, aId, bId, viaId, avoidId) {
  const target = primaryIp(net.devices[bId]), r = M.ping(net, aId, target);
  const path = (r.forward && r.forward.path) || [];
  const ok = r.ok && (!viaId || path.includes(viaId)) && (!avoidId || !path.includes(avoidId));
  return { ok, reason: !r.ok ? `${aId} cannot reach ${bId}: ${r.reason}` : `${aId} -> ${bId} path: ${path.join(' -> ')}${ok ? '' : ' (expected through ' + viaId + ')'}` };
}
function loginCheck(net, fromId, target, proto, user, expect) {
  const r = M.ACCESS.login(net, fromId, target, proto, user), want = expect !== false;
  return { ok: r.ok === want, reason: `${proto} from ${fromId} to ${target}${user ? ' as ' + user : ''}: ${r.ok ? 'login succeeds' : 'fails (' + (r.reason || r.out.split('\n').pop()) + ')'}${r.ok === want ? '' : want ? '; it should succeed' : '; it should be refused'}` };
}
function snmpPoll(net, fromId, target, community, expect) {
  const r = M.ACCESS.snmp(net, fromId, target, community, ['sysName.0']), want = expect !== false;
  return { ok: r.ok === want, reason: `SNMP poll from ${fromId} to ${target} with community ${community}: ${r.ok ? 'answered' : 'no response' + (r.reason ? ' (' + r.reason + ')' : '')}` };
}
// A static route is configured (for example a floating backup with a high distance).
function staticConfigured(net, devId, cidrStr, via, minAd = 1) {
  const c = M.cidr(cidrStr), dev = net.devices[devId];
  const r = (dev.routes || []).find(x => x.dest === c.net && x.mask === c.prefix && (via == null || x.via === M.ip(via)));
  const ad = r ? (r.ad != null ? r.ad : 1) : null;
  const ok = !!r && ad >= minAd;
  return { ok, reason: !r ? `${devId} has no static route ${cidrStr}${via ? ' via ' + via : ''}` : `${devId} static ${cidrStr} has distance ${ad}${ok ? '' : ', needs at least ' + minAd}` };
}
function hsrpState(net, devId, ifaceName, expected) {
  const state = M.hsrpStatus(net, devId, ifaceName);
  const ok = !!(state && (!expected || state.state.toLowerCase() === String(expected).toLowerCase()));
  return { ok, reason: state ? devId + '/' + ifaceName + ' is ' + state.state + ' (active: ' + state.active + ')' : devId + '/' + ifaceName + ' has no active HSRP group' };
}
function vrrpState(net, devId, ifaceName, expected) {
  const state = M.vrrpStatus(net, devId, ifaceName);
  const ok = !!(state && (!expected || state.state.toLowerCase() === String(expected).toLowerCase()));
  return { ok, reason: state ? devId + '/' + ifaceName + ' is VRRP ' + state.state + ' (master: ' + state.master + ', priority ' + state.priority + ')' : devId + '/' + ifaceName + ' has no VRRP group' };
}
function logEvent(net, devId, pattern, present) {
  const want = present !== false;                       // default: the event SHOULD be present
  const events = M.systemLog(net, devId);
  const rx = new RegExp(pattern, 'i');
  const hit = events.some(e => rx.test(e.message));
  const ok = hit === want;
  return { ok, reason: ok ? `${devId} system log ${want ? 'shows' : 'is clear of'} "${pattern}"` : (want ? `${devId} system log has no event matching "${pattern}"` : `${devId} still logs "${pattern}" — the fault is not cleared`) };
}
function reachable6(net, aId, bId) {
  const bdev = net.devices[bId];
  const target = bdev && Object.values(bdev.ifaces || {}).map(f => f.ip6).find(x => x != null);
  if (target == null) return { ok: false, reason: `${bId} has no IPv6 address configured` };
  const r = M.ping6(net, aId, target);
  return { ok: r.ok, reason: r.ok ? `${aId} can reach ${bId} over IPv6 (${target})` : `${aId} cannot reach ${bId} over IPv6 — ${r.reason}` };
}
function etherchannelUp(net, devId, group) {
  const s = M.etherChannelStatus(net, devId, group);
  if (!s) return { ok: false, reason: `${devId} has no EtherChannel group ${group} configured` };
  const peerOk = s.peer && M.etherChannelStatus(net, s.peer, group);   // peer must also bundle these links
  const ok = !!(s.up && peerOk && peerOk.up);
  const active = s.members.filter(m => m.active).length, total = s.members.length;
  return { ok, reason: ok ? `${devId} Po${group} is bundled with ${s.peer} (${active}/${total} members active)` : `${devId} Po${group} is not a formed bundle (configure channel-group ${group} on the member ports of both switches)` };
}
function vpnUp(net, devId, ifaceName) {
  const up = M.tunnelEstablished(net, devId, ifaceName);
  return { ok: up, reason: up ? `${devId}/${ifaceName} VPN tunnel is established` : `${devId}/${ifaceName} VPN tunnel is down (check endpoints, routing to the peer, and matching authentication)` };
}
function certValid(net, devId, peerId) {
  const dev = net.devices[devId], cert = dev && dev.cert;
  if (!cert) return { ok: false, reason: `${devId} has no certificate installed` };
  if (!M.certValid(cert)) return { ok: false, reason: `${devId}'s certificate is not valid (expired or malformed)` };
  if (peerId && !M.trustsCA(net, peerId, cert.issuer)) return { ok: false, reason: `${peerId} does not trust ${devId}'s issuer ${cert.issuer}` };
  return { ok: true, reason: `${devId}'s certificate (issuer ${cert.issuer}) is valid${peerId ? ' and trusted by ' + peerId : ''}` };
}
function bgpSession(net, devId, peerId) {
  const ss = M.bgpSessions(net, devId);
  const hit = ss.some(s => s.up && (!peerId || s.peer === peerId));
  return { ok: hit, reason: hit ? `${devId} has an Established BGP session${peerId ? ' with ' + peerId : ''}` : `${devId} has no Established BGP session${peerId ? ' with ' + peerId : ''}` };
}
function bgpRoute(net, devId, cidrStr) {
  const c = M.cidr(cidrStr);
  const hit = M.bgpLearned(net, devId).some(r => M.networkOf(r.dest, c.prefix) === c.net && r.mask >= c.prefix);
  return { ok: hit, reason: hit ? `${devId} learned ${cidrStr} via BGP` : `${devId} has not learned ${cidrStr} via BGP` };
}
function bgpRouteAbsent(net, devId, cidrStr) {
  const c = M.cidr(cidrStr);
  const hit = M.bgpLearned(net, devId).some(r => M.networkOf(r.dest, c.prefix) === c.net && r.mask >= c.prefix);
  return { ok: !hit, reason: hit ? `${devId} is incorrectly learning ${cidrStr} via BGP` : `${devId} is not learning ${cidrStr} via BGP` };
}
// A port-forward works: from `fromId`, traffic to `publicIp:dport` is delivered
// to the internal `serverId` (not just to the NAT box that owns the public IP).
function portForward(net, fromId, publicIp, dport, serverId, proto = 'tcp') {
  const r = M.ping(net, fromId, typeof publicIp === 'number' ? publicIp : M.ip(publicIp), { proto, dport });
  if (!r.ok) return { ok: false, reason: `${fromId} cannot reach ${typeof publicIp === 'number' ? M.ipStr(publicIp) : publicIp}:${dport}: ${r.reason}` };
  const ok = r.to === serverId;
  return { ok, reason: ok ? `${fromId} reaches ${serverId} via the forwarded port ${dport}` : `traffic reaches the gateway but is not forwarded to ${serverId} (lands on ${r.to})` };
}

function macEntry(net, switchId, deviceId, vlan, port) {
  const rows = M.switchMacTable(net, switchId, vlan);
  const hit = rows.find(e => e.device === deviceId && (!port || e.port === port));
  const ok = !!hit;
  return { ok, reason: ok ? switchId + ' learned ' + deviceId + ' on ' + hit.port + ' in VLAN ' + hit.vlan : switchId + ' has not learned ' + deviceId + (port ? ' on ' + port : '') + ' in VLAN ' + vlan };
}
function stpRoot(net, switchId, vlan, expectedRoot) {
  const tree = M.spanningTree(net, vlan), state = tree.switches[switchId];
  const ok = !!(state && state.root === expectedRoot);
  return { ok, reason: ok ? expectedRoot + ' is root bridge for VLAN ' + vlan : (state ? state.root + ' is root for VLAN ' + vlan + ', expected ' + expectedRoot : switchId + ' has no active STP instance for VLAN ' + vlan) };
}
function stpRootPort(net, switchId, vlan, port) {
  const st = M.spanningTree(net, vlan).switches[switchId];
  const ok = !!(st && st.rootPort === port);
  return { ok, reason: !st ? switchId + ' has no active STP instance for VLAN ' + vlan : ok ? switchId + ' uses ' + port + ' as root port for VLAN ' + vlan + ' (cost ' + st.cost + ')' : switchId + ' uses ' + (st.rootPort || 'no root port') + ' for VLAN ' + vlan + ', expected ' + port };
}
function dhcpLease(net, devId, ifaceName, cidrStr) {
  const host = net.devices[devId], iface = host && host.ifaces[ifaceName];
  if (!iface || iface.ip == null) return { ok: false, reason: devId + '/' + ifaceName + ' has no DHCP address' };
  const pool = M.dhcpServerFor(net, devId, ifaceName);
  const lease = pool && pool.pool.bindings && pool.pool.bindings[devId];
  const expected = M.cidr(cidrStr);
  const ok = !!(lease && lease.ip === iface.ip && iface.mask === expected.prefix && M.networkOf(iface.ip, expected.prefix) === expected.net);
  return { ok, reason: ok ? devId + ' has a DHCP lease in ' + cidrStr : devId + ' does not have a matching DHCP lease in ' + cidrStr };
}
function ntpSynchronized(net, devId) {
  const status = M.ntpStatus(net, devId);
  return { ok: status.synchronized, reason: status.synchronized ? devId + ' is synchronized to ' + status.source : devId + ' clock is unsynchronized: ' + status.reason };
}
// A device's connection log (populated by the player's own traffic) must contain
// a flow matching the given fields. Lets a mission grade "you observed that the
// firewall PERMITTED 443 and DENIED 23" — which forces the player to actually
// generate both flows and read the log, not just configure policy.
function flowLogged(net, devId, m = {}) {
  const dev = net.devices[devId];
  if (!dev) return { ok: false, reason: `unknown device: ${devId}` };
  const log = dev.flowLog || [];
  const norm = v => v == null ? null : String(v);
  const match = f =>
    (m.action == null || String(f.action) === String(m.action)) &&
    (m.proto == null || String(f.proto) === String(m.proto)) &&
    (m.dport == null || Number(f.dport) === Number(m.dport)) &&
    (m.dst == null || norm(f.dst) === norm(m.dst)) &&
    (m.src == null || norm(f.src) === norm(m.src));
  const hit = log.some(match);
  const want = ['action', 'proto', 'dport', 'dst', 'src'].filter(k => m[k] != null)
    .map(k => `${k}=${m[k]}`).join(' ') || 'any flow';
  return { ok: hit, reason: hit
    ? `${devId} connection log shows a flow (${want})`
    : `${devId} connection log has no flow matching ${want} — generate the traffic, then check 'show flows'` };
}

function syslogReceived(net, collectorId, sourceId) {
  const collector = net.devices[collectorId];
  const events = collector && collector.syslogEvents || [];
  const ok = events.some(x => x.deviceId === sourceId);
  return { ok, reason: ok ? collectorId + ' has received syslog from ' + sourceId : collectorId + ' has not received syslog from ' + sourceId };
}

function stpBlocked(net, switchId, port, vlan) {
  const tree = M.spanningTree(net, vlan), state = tree.switches[switchId], p = state && state.ports[port];
  const ok = !!(p && p.state === 'blocking');
  return { ok, reason: ok ? switchId + '/' + port + ' is blocking in VLAN ' + vlan : switchId + '/' + port + ' is not blocking in VLAN ' + vlan };
}

// PortFast is enabled on an access port (edge behavior).
function portfastEnabled(net, devId, port) {
  const d = net.devices[devId], p = d && d.ifaces && d.ifaces[port];
  if (!p) return { ok: false, reason: `no interface ${devId}/${port}` };
  const on = M.portfastOn(d, p);
  return { ok: on, reason: on ? `${devId}/${port} has PortFast enabled` : `${devId}/${port} does not have PortFast` };
}

// BPDU Guard is enabled on a port.
function bpduGuardEnabled(net, devId, port) {
  const d = net.devices[devId], p = d && d.ifaces && d.ifaces[port];
  if (!p) return { ok: false, reason: `no interface ${devId}/${port}` };
  const on = M.bpduGuardOn(d, p);
  return { ok: on, reason: on ? `${devId}/${port} has BPDU Guard enabled` : `${devId}/${port} does not have BPDU Guard` };
}


// CDP neighbor is visible.
function cdpNeighbor(net, devId, remoteId) {
  const list = M.discoveryNeighbors(net, devId, 'cdp');
  const hit = list.some(n => n.id === remoteId);
  return { ok: hit, reason: hit ? `${devId} sees ${remoteId} via CDP` : `${devId} does not see ${remoteId} via CDP` };
}

// LLDP neighbor is visible.
function lldpNeighbor(net, devId, remoteId) {
  const list = M.discoveryNeighbors(net, devId, 'lldp');
  const hit = list.some(n => n.id === remoteId);
  return { ok: hit, reason: hit ? `${devId} sees ${remoteId} via LLDP` : `${devId} does not see ${remoteId} via LLDP` };
}

// OSPF interface has the expected DR.
function ospfDr(net, devId, iface, expectedDr) {
  const info = M.OSPF.interfaceInfo(net, devId, iface);
  if (!info) return { ok: false, reason: `${devId}/${iface} is not in OSPF` };
  const exp = net.devices[expectedDr];
  const expRid = exp && M.OSPF.routerId ? M.OSPF.routerId(net, expectedDr) : null;
  // Fall back to comparing the DR IP against the expected device's primary address.
  const expIp = exp && Object.values(exp.ifaces || {}).find(f => f.ip != null);
  const dr = info.dr;
  const ok = !!(dr && ((expRid != null && dr.rid === expRid) || (expIp && dr.ip === expIp.ip) || info.role === 'DR' && expectedDr === devId));
  return { ok, reason: ok ? `${devId}/${iface} DR is ${expectedDr}` : `${devId}/${iface} DR is ${dr ? (info.role || 'other') : 'none'}, expected ${expectedDr}` };
}


// Root Guard is enabled on a port.
function rootGuardEnabled(net, devId, port) {
  const d = net.devices[devId], p = d && d.ifaces && d.ifaces[port];
  if (!p) return { ok: false, reason: `no interface ${devId}/${port}` };
  const on = !!p.guardRoot;
  return { ok: on, reason: on ? `${devId}/${port} has Root Guard` : `${devId}/${port} does not have Root Guard` };
}

// Port security is enabled (optionally with a max MAC limit).
function portSecurityEnabled(net, devId, port, max) {
  const d = net.devices[devId], p = d && d.ifaces && d.ifaces[port];
  if (!p) return { ok: false, reason: `no interface ${devId}/${port}` };
  const ps = p.portSecurity;
  if (!ps || !ps.enabled) return { ok: false, reason: `${devId}/${port} does not have port-security enabled` };
  if (max != null && ps.maximum !== max) return { ok: false, reason: `${devId}/${port} port-security max is ${ps.maximum}, expected ${max}` };
  return { ok: true, reason: `${devId}/${port} has port-security${max != null ? ' max ' + max : ''}` };
}


// DHCP Snooping is enabled (optionally for a VLAN).
function dhcpSnoopingOn(net, devId, vlan) {
  const on = M.dhcpSnoopingEnabled(net, devId, vlan);
  return { ok: on, reason: on ? `${devId} has DHCP Snooping${vlan ? ' for VLAN ' + vlan : ''}` : `${devId} does not have DHCP Snooping${vlan ? ' for VLAN ' + vlan : ''}` };
}

// DAI is enabled.
function daiOn(net, devId) {
  const d = net.devices[devId];
  const on = !!(d && d.dai && d.dai.enabled);
  return { ok: on, reason: on ? `${devId} has Dynamic ARP Inspection` : `${devId} does not have DAI` };
}

// A DHCP binding exists for the host.
function dhcpBinding(net, switchId, hostId) {
  const sw = net.devices[switchId];
  const b = sw && sw.dhcpBindings && sw.dhcpBindings[hostId];
  return { ok: !!b, reason: b ? `${switchId} has a DHCP binding for ${hostId}` : `${switchId} has no DHCP binding for ${hostId}` };
}

// SPAN monitor session has required sources and an active destination port.
function spanSession(net, devId, sessionId, sources, destination) {
  const dev = net.devices[devId];
  if (!dev) return { ok: false, reason: `no device ${devId}` };
  const sess = dev.span && dev.span[sessionId];
  if (!sess) return { ok: false, reason: `${devId} has no SPAN monitor session ${sessionId}` };
  if (sess.destination !== destination) return { ok: false, reason: `${devId} session ${sessionId} destination is ${sess.destination || 'none'}, expected ${destination}` };
  const dstIf = dev.ifaces && dev.ifaces[destination];
  if (!dstIf || dstIf.up === false) return { ok: false, reason: `${devId}/${destination} destination port is not up` };
  for (const req of sources || []) {
    const iface = typeof req === 'string' ? req : req.iface;
    const dir = typeof req === 'string' ? 'both' : (req.dir || 'both');
    const hit = (sess.sources || []).find(s => s.iface === iface && (s.dir === dir || s.dir === 'both'));
    if (!hit) return { ok: false, reason: `${devId} session ${sessionId} is missing source ${iface} (${dir})` };
  }
  return { ok: true, reason: `${devId} SPAN session ${sessionId} mirrors to ${destination}` };
}

// Storm control is configured on an access port.
function stormControl(net, devId, port, kind, maxLevel, action) {
  const dev = net.devices[devId], p = dev && dev.ifaces && dev.ifaces[port];
  if (!p) return { ok: false, reason: `no interface ${devId}/${port}` };
  const sc = p.stormControl;
  if (!sc || sc[kind] == null) return { ok: false, reason: `${devId}/${port} has no storm-control ${kind} level configured` };
  if (maxLevel != null && sc[kind] > maxLevel) return { ok: false, reason: `${devId}/${port} storm-control ${kind} level ${sc[kind]}% exceeds ${maxLevel}%` };
  if (action && sc.action !== action) return { ok: false, reason: `${devId}/${port} storm-control action is ${sc.action || 'none'}, expected ${action}` };
  return { ok: true, reason: `${devId}/${port} storm-control ${kind} at ${sc[kind]}%${sc.action ? ' (' + sc.action + ')' : ''}` };
}

// Errdisable auto-recovery is enabled for a cause.
function errdisableRecovery(net, devId, cause) {
  const dev = net.devices[devId], r = dev && dev.errdisableRecovery;
  const ok = !!(r && Array.isArray(r.causes) && (r.causes.includes(cause) || r.causes.includes('all')));
  return { ok, reason: ok ? `${devId} errdisable recovery enabled for ${cause}` : `${devId} errdisable recovery is not enabled for ${cause}` };
}

// uRPF is enabled on an interface.
function urpfEnabled(net, devId, iface, mode) {
  const dev = net.devices[devId], p = dev && dev.ifaces && dev.ifaces[iface];
  if (!p) return { ok: false, reason: `no interface ${devId}/${iface}` };
  const ok = !!p.urpf && (!mode || p.urpf === mode);
  return { ok, reason: ok ? `${devId}/${iface} has uRPF (${p.urpf}) enabled` : `${devId}/${iface} has uRPF ${p.urpf || 'disabled'}, expected ${mode || 'enabled'}` };
}

// A packet arriving with a spoofed source IP is dropped by uRPF.
function spoofBlocked(net, srcId, spoofSrcIp, dstIp, pkt = {}) {
  const dst = typeof dstIp === 'number' ? dstIp : M.ip(dstIp);
  const src = typeof spoofSrcIp === 'number' ? spoofSrcIp : M.ip(spoofSrcIp);
  const r = M.forward(net, srcId, { src, dst, proto: pkt.proto || 'icmp', dport: pkt.dport });
  const blocked = !r.ok && /uRPF/.test(r.reason);
  return { ok: blocked, reason: blocked ? `spoofed source ${spoofSrcIp} was blocked (${r.reason} at ${r.at})` : `spoofed source ${spoofSrcIp} was NOT blocked (${r.reason})` };
}

module.exports = { spanSession, stormControl, errdisableRecovery, urpfEnabled, spoofBlocked, ospf6Neighbor, dhcpSnoopingOn, daiOn, dhcpBinding, rootGuardEnabled, portSecurityEnabled, cdpNeighbor, lldpNeighbor, ospfDr, portfastEnabled, bpduGuardEnabled, stpRootPort, mcastDelivered, flowQuality, netflowExport, ldpNeighbor, loginCheck, snmpPoll, trackState, reachableVia, routeSelected, staticConfigured, eigrpNeighbor, primaryIp, reachable, notReachable, routeExists, subnetCorrect, aclBlocks, serviceUp, resolves, ospfNeighbor, ospfRoute, bgpSession, bgpRoute, bgpRouteAbsent, hsrpState, portForward, macEntry, stpRoot, stpBlocked, dhcpLease, ntpSynchronized, syslogReceived, vpnUp, certValid, vrrpState, etherchannelUp, reachable6, logEvent, flowLogged };
