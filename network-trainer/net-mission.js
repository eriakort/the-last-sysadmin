// Networking Trainer — M3: the mission layer.
// A mission is DATA: a starting topology + a list of declarative checks. The
// runner builds the world, binds a CLI, and grades the checks after any command.
// Same shape as the sysadmin game's missions and its authored-mission check types,
// so a no-code mission editor can emit these directly.
const C = require('./net-checks');
const { makeCLI } = require('./net-cli');

// Map a declarative check spec -> a { ok, reason } result.
function evalCheck(net, s) {
  const opt = {}; if (s.proto) opt.proto = s.proto; if (s.dport != null) opt.dport = s.dport;
  switch (s.type) {
    case 'reachable':      return C.reachable(net, s.a, s.b, opt);
    case 'not_reachable':  return C.notReachable(net, s.a, s.b, opt);
    case 'route_exists':   return C.routeExists(net, s.dev, s.cidr);
    case 'subnet_correct': return C.subnetCorrect(net, s.dev, s.iface, s.cidr);
    case 'acl_blocks':     return C.aclBlocks(net, s.src, s.dst, { proto: s.proto, dport: s.dport });
    case 'service_up':     return C.serviceUp(net, s.dev, s.port);
    case 'resolves':       return C.resolves(net, s.dev, s.name, s.ip);
    case 'ospf_neighbor':  return C.ospfNeighbor(net, s.dev, s.peer);
    case 'ospf6_neighbor': return C.ospf6Neighbor(net, s.dev, s.peer);
    case 'ospf_route':     return C.ospfRoute(net, s.dev, s.cidr);
    case 'ldp_neighbor':   return C.ldpNeighbor(net, s.dev, s.peer);
    case 'flow_quality':   return C.flowQuality(net, s.flow, { maxLossPct: s.maxLossPct, minKbps: s.minKbps, lowDelay: s.lowDelay });
    case 'netflow_export': return C.netflowExport(net, s.dev, s.collector);
    case 'mcast_delivered': return C.mcastDelivered(net, s.source, s.group, s.receiver);
    case 'route_selected': return C.routeSelected(net, s.dev, s.cidr, { proto: s.proto, code: s.code, via: s.via, absent: s.absent, vrf: s.vrf });
    case 'rip_poison': return C.ripPoison(net, s.dev, s.cidr, s.iface);
    case 'eigrp_neighbor': return C.eigrpNeighbor(net, s.dev, s.peer);
    case 'track_state':    return C.trackState(net, s.dev, s.track, s.up);
    case 'reachable_via':  return C.reachableVia(net, s.a, s.b, s.via, s.avoid);
    case 'login':          return C.loginCheck(net, s.from, s.ip, s.proto || 'ssh', s.user, s.expect);
    case 'snmp_poll':      return C.snmpPoll(net, s.from, s.ip, s.v3 || s.community, s.expect);
    case 'static_configured': return C.staticConfigured(net, s.dev, s.cidr, s.via, s.minAd);
    case 'hsrp_state':    return C.hsrpState(net, s.dev, s.iface, s.state);
    case 'vrrp_state':    return C.vrrpState(net, s.dev, s.iface, s.state);
    case 'etherchannel_up':return C.etherchannelUp(net, s.dev, s.group);
    case 'reachable6':     return C.reachable6(net, s.a, s.b, opt);
    case 'log_event':      return C.logEvent(net, s.dev, s.pattern, s.present);
    case 'flow_log':       return C.flowLogged(net, s.dev, { action: s.action, proto: s.proto, dport: s.dport, dst: s.dst, src: s.src });
    case 'bgp_session':    return C.bgpSession(net, s.dev, s.peer);
    case 'bgp_route':      return C.bgpRoute(net, s.dev, s.cidr);
    case 'bgp_route_absent': return C.bgpRouteAbsent(net, s.dev, s.cidr);
    case 'port_forward':   return C.portForward(net, s.from, s.public, s.dport, s.server, s.proto);
    case 'mac_entry':      return C.macEntry(net, s.dev, s.device, s.vlan, s.port);
    case 'dhcp_snooping': return C.dhcpSnoopingOn(net, s.dev, s.vlan);
    case 'dai':            return C.daiOn(net, s.dev);
    case 'dhcp_binding':   return C.dhcpBinding(net, s.dev, s.host);
    case 'root_guard':    return C.rootGuardEnabled(net, s.dev, s.port);
    case 'port_security':  return C.portSecurityEnabled(net, s.dev, s.port, s.max);
    case 'cdp_neighbor':  return C.cdpNeighbor(net, s.dev, s.remote);
    case 'lldp_neighbor':  return C.lldpNeighbor(net, s.dev, s.remote);
    case 'ospf_dr':        return C.ospfDr(net, s.dev, s.iface, s.dr);
    case 'portfast':       return C.portfastEnabled(net, s.dev, s.port);
    case 'bpdu_guard':     return C.bpduGuardEnabled(net, s.dev, s.port);
    case 'stp_root':       return C.stpRoot(net, s.dev, s.vlan, s.root);
    case 'stp_blocked':    return C.stpBlocked(net, s.dev, s.port, s.vlan);
    case 'stp_root_port':  return C.stpRootPort(net, s.dev, s.vlan, s.port);
    case 'dhcp_lease':     return C.dhcpLease(net, s.dev, s.iface, s.cidr);
    case 'ntp_sync':       return C.ntpSynchronized(net, s.dev);
    case 'syslog_received':return C.syslogReceived(net, s.collector, s.source);
    case 'vpn_up':         return C.vpnUp(net, s.dev, s.iface);
    case 'cert_valid':     return C.certValid(net, s.dev, s.peer);
    case 'span_session':   return C.spanSession(net, s.dev, s.session, s.sources, s.destination, { remoteVlan: s.remoteVlan, sourceRemoteVlan: s.sourceRemoteVlan, erspan: s.erspan });
    case 'storm_control':  return C.stormControl(net, s.dev, s.port, s.kind || 'broadcast', s.maxLevel, s.action);
    case 'errdisable_recovery': return C.errdisableRecovery(net, s.dev, s.cause);
    case 'urpf_enabled':   return C.urpfEnabled(net, s.dev, s.iface, s.mode);
    case 'spoof_blocked':  return C.spoofBlocked(net, s.src, s.spoofSrc, s.dst, { proto: s.proto, dport: s.dport });
    case 'ipv6_acl_blocks': return C.ipv6AclBlocks(net, s.src, s.dst, { proto: s.proto, dport: s.dport });
    case 'ipv6_fhs':       return C.ipv6Fhs(net, s.dev, s.port, s.kind || 'ra');
    case 'bfd_neighbor':   return C.bfdNeighbor(net, s.dev, s.peer, s.proto);
    case 'eem_applet':     return C.eemApplet(net, s.dev, s.name, { eventType: s.eventType, pattern: s.pattern, track: s.track, state: s.state, actionCmd: s.actionCmd, actionMsg: s.actionMsg, minRuns: s.minRuns });
    case 'restconf_call':  return C.restconfCall(net, s.dev, { method: s.method, path: s.path, pathIncludes: s.pathIncludes, status: s.status, ok: s.ok, from: s.from, netconfYang: s.netconfYang, requireCall: s.requireCall });
    case 'syslog_options': return C.syslogOptions(net, s.dev, { timestamps: s.timestamps, buffered: s.buffered, minBuffer: s.minBuffer });
    default:               return { ok: false, reason: `unknown check type: ${s.type}` };
  }
}

// Start a mission: fresh world + a console on the starting device.
function startMission(mission) {
  const net = mission.build();
  const cli = makeCLI(net, mission.console);
  const api = {
    net, cli, mission,
    run: line => cli.run(line),
    on: dev => { cli.on(dev); return api; },
    results: () => mission.success.map(s => ({ spec: s, ...evalCheck(net, s) })),
    done: () => api.results().every(r => r.ok) && api.reviewOk() && api.faultsOk() && api.decisionOk() && api.incidentOk(),
    // Diagnosis gate: the player must localize the fault before fixing it.
    // A mission with no `diagnose` block has no gate (ok for any index).
    requiresDiagnosis: !!mission.diagnose,
    // Design-review: planted findings the player must identify (and not the distractors).
    review: mission.review || null,
    selectedFindings: new Set(),
    foundFaults: new Set(),
    toggleFault(id) {
      if (api.foundFaults.has(id)) api.foundFaults.delete(id);
      else api.foundFaults.add(id);
    },
    faultsOk() {
      const fs = mission.faults; if (!fs) return true;
      const need = new Set(fs.filter(f => f.present).map(f => f.id));
      if (api.foundFaults.size !== need.size) return false;
      for (const id of need) if (!api.foundFaults.has(id)) return false;
      return true;
    },
    toggleFinding(id) {
      if (api.selectedFindings.has(id)) api.selectedFindings.delete(id);
      else api.selectedFindings.add(id);
    },
    reviewOk() {
      const r = mission.review; if (!r) return true;
      const planted = new Set(r.findings.filter(f => f.planted).map(f => f.id));
      if (api.selectedFindings.size !== planted.size) return false;
      for (const id of planted) if (!api.selectedFindings.has(id)) return false;
      return true;
    },
    gradeDiagnosis(idx) {
      const d = mission.diagnose;
      if (!d) return { ok: true, because: '' };
      return { ok: idx === d.answer, because: d.because };
    },
    // Decision / tradeoff: judgment under ambiguity. Options carry a score (not a
    // single right answer); the call passes when the committed option scores at or
    // above the mission's bar. A mission with no `decision` block imposes no gate.
    decisionChoice: null,
    chooseDecision(id) { api.decisionChoice = id; },
    decisionOption() { const d = mission.decision; return d && d.options.find(o => o.id === api.decisionChoice) || null; },
    decisionOk() {
      const d = mission.decision; if (!d) return true;
      const opt = api.decisionOption();
      return !!opt && opt.score >= d.pass;
    },
    // Incident-command: a timed, cascading response graded on a required comms step
    // (correct severity/audience) on top of the technical success checks. A mission
    // with no `incident` block (or no comms requirement) imposes no comms gate.
    commsChoice: null,
    sendComms(id) { api.commsChoice = id; },
    commsOption() { const inc = mission.incident; return inc && inc.comms && inc.comms.options.find(o => o.id === api.commsChoice) || null; },
    incidentOk() {
      const inc = mission.incident; if (!inc || !inc.comms) return true;
      const c = api.commsOption();
      return !!c && !!c.correct;
    },
    // The `check` command: what's still unmet and why (the teaching moment).
    status() {
      const unmet = api.results().filter(r => !r.ok);
      const lines = unmet.map(r => '  ✗ ' + r.reason);
      if (mission.review && !api.reviewOk()) lines.push('  ✗ design review incomplete — check every real fault, and only those');
      if (mission.faults && !api.faultsOk()) lines.push('  ✗ localize every real fault before the ticket closes');
      if (mission.decision && !api.decisionOk()) lines.push('  ✗ commit a response that holds up to the tradeoffs');
      if (mission.incident && mission.incident.comms && !api.incidentOk()) lines.push('  ✗ post a status update at the right severity and audience');
      return lines.length
        ? 'Not resolved yet:\n' + lines.join('\n')
        : '✓ All objectives met — ticket resolved.';
    }
  };
  cli.mission = mission;
  cli.selected = api.selectedFindings;
  cli.found = api.foundFaults;
  return api;
}

module.exports = { evalCheck, startMission };
