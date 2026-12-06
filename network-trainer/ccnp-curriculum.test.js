// CCNP Enterprise (R&S) and CCNP Security curriculum, simulator, and blueprint UI tests.
const { ccnpEnterpriseChapters, ccnpSecurityChapters } = require('./ccnp-chapters');
const { chapters: networkChapters } = require('./net-chapters');
const { ENARSI_DOMAINS, ENARSI_OBJECTIVES, ENARSI_SLUG_TO_OBJECTIVE_CODES } = require('./ccnp-enarsi-objectives');
const { startMission } = require('./net-mission');
const {
  createCCNPInterface,
  CCNP_BLUEPRINTS,
  domainKeyFor,
  drillDomainFor,
  computeCCNPReadiness
} = require('./ccnp-interface');

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function verifyTrackMissions(trackLabel, expectedCount, expectedPrefix, expectedTicketPrefix, list) {
  assert(Array.isArray(list) && list.length === expectedCount, `${trackLabel} must have ${expectedCount} missions, got ${list && list.length}`);
  const seenIds = new Set();
  const seenTickets = new Set();

  for (const m of list) {
    assert(m.id && m.id.startsWith(expectedPrefix), `Invalid mission id: ${m.id}`);
    assert(!seenIds.has(m.id), `Duplicate mission id: ${m.id}`);
    seenIds.add(m.id);

    assert(m.ticket && m.ticket.id && m.ticket.id.startsWith(expectedTicketPrefix), `Invalid ticket id on ${m.id}`);
    assert(!seenTickets.has(m.ticket.id), `Duplicate ticket id: ${m.ticket.id}`);
    seenTickets.add(m.ticket.id);

    assert(typeof m.story === 'string' && m.story.length > 20, `Missing story on ${m.id}`);
    assert(m.diagnose && typeof m.diagnose.q === 'string' && Array.isArray(m.diagnose.options) && m.diagnose.options.length >= 2, `Invalid diagnose prompt on ${m.id}`);
    assert(Array.isArray(m.hints) && m.hints.length >= 2, `Missing hints on ${m.id}`);
    assert(Array.isArray(m.success) && m.success.length >= 2, `Missing success checks on ${m.id}`);
    assert(Array.isArray(m.solution) && m.solution.length > 0, `Missing solution on ${m.id}`);

    const lab = startMission(m);
    assert(!lab.done(), `${m.ticket.id} (${m.id}) must start unresolved, got done() === true`);

    for (const [dev, cmd] of m.solution) {
      lab.on(dev);
      const res = lab.run(cmd);
      assert(res && (res.code === 0 || cmd.startsWith('ping ')), `${m.ticket.id} (${m.id}) solution failed on ${dev}$ ${cmd}: ${res && res.out}`);
    }

    const results = lab.results();
    const failed = results.filter(x => !x.ok).map(x => `${x.spec.type}: ${x.reason}`).join('; ');
    assert(results.every(x => x.ok) && lab.done(), `${m.ticket.id} (${m.id}) did not pass all checks after solution: ${failed}`);
    console.log(`  ✓ ${m.ticket.id} (${m.id}) verified`);
  }
}

console.log('Verifying CCNP Enterprise (R&S) missions...');
verifyTrackMissions('CCNP Enterprise', 92, 'ccnp-ent-', 'CCNP-ENT-', ccnpEnterpriseChapters);

console.log('Verifying CCNP Security missions...');
verifyTrackMissions('CCNP Security', 28, 'ccnp-sec-', 'CCNP-SEC-', ccnpSecurityChapters);

// Validate blueprint domain weights, lab mappings, drills, and readiness scoring
const trackDatasets = [
  ['ccnp-ent', ccnpEnterpriseChapters, ['encor-v1.2', 'enarsi-v1.0']],
  ['ccnp-sec', ccnpSecurityChapters, ['scor-v2.0', 'scor-v1.1']]
];

for (const [trackId, list, versions] of trackDatasets) {
  const spec = CCNP_BLUEPRINTS[trackId];
  assert(spec, `Missing blueprint spec for ${trackId}`);

  for (const ver of versions) {
    const vSpec = spec.versions[ver];
    assert(vSpec, `Missing blueprint version ${ver} for ${trackId}`);
    const weightSum = vSpec.domains.reduce((sum, d) => sum + d.weight, 0);
    assert(weightSum === 100, `${trackId}/${ver} domain weights must sum to 100, got ${weightSum}`);
    for (const d of vSpec.domains) {
      assert(typeof d.summary === 'string' && d.summary.length > 60, `${trackId}/${ver} domain ${d.id} missing summary notes`);
      assert(typeof d.studyUrl === 'string' && d.studyUrl.startsWith('https://'), `${trackId}/${ver} domain ${d.id} missing https studyUrl`);
      assert(typeof d.studyLabel === 'string' && d.studyLabel.length > 5, `${trackId}/${ver} domain ${d.id} missing studyLabel`);
    }

    const validIds = new Set(vSpec.domains.map(d => d.id));
    for (const m of list) {
      const dom = domainKeyFor(trackId, m, ver);
      if (trackId === 'ccnp-ent') {
        const alignment = m.examAlignment;
        assert(alignment && typeof alignment.supplementary === 'boolean', `${m.id} missing explicit examAlignment metadata`);
        const exam = ver === 'enarsi-v1.0' ? alignment.enarsi : alignment.encor;
        assert(exam && Array.isArray(exam.objectives), `${m.id} missing ${ver} objective list`);
        if (alignment.supplementary || !exam.domain) {
          assert(dom === null && exam.objectives.length === 0, `${m.id} out-of-scope mission must not map or score for ${ver}`);
        } else {
          assert(validIds.has(exam.domain) && dom === exam.domain, `${m.id} mapped to invalid ${ver} domain: ${dom}`);
          assert(exam.objectives.length > 0, `${m.id} mapped to ${ver} without objective identifiers`);
        }
      } else {
        assert(validIds.has(dom), `${m.id} mapped to invalid ${ver} domain: ${dom}`);
      }
    }

    const emptySummary = computeCCNPReadiness(trackId, list, {}, {}, ver);
    assert(emptySummary.groups.every(g => g.labsTotal + g.drillsTotal > 0), `${trackId}/${ver} every weighted domain requires aligned assessment content`);
    assert(emptySummary.weightedPct === 0, `${trackId}/${ver} empty progress should yield 0%`);

    if (trackId === 'ccnp-ent') {
      const supplementaryDone = Object.fromEntries(list.filter(m => m.examAlignment.supplementary || !(ver === 'enarsi-v1.0' ? m.examAlignment.enarsi.domain : m.examAlignment.encor.domain)).map(m => [m.id, true]));
      assert(computeCCNPReadiness(trackId, list, supplementaryDone, {}, ver).weightedPct === 0, `${ver} supplementary-only completions must not inflate readiness`);
      const unalignedDrills = Object.fromEntries(spec.drills.filter(d => drillDomainFor(trackId, d, ver) === null).map(d => [d.id, { correct: true, selected: d.answer }]));
      assert(computeCCNPReadiness(trackId, list, {}, unalignedDrills, ver).weightedPct === 0, `${ver} unaligned-only drill completions must not inflate readiness`);
    }

    const fullDone = Object.fromEntries(list.map(m => [m.id, true]));
    const fullDrills = Object.fromEntries(spec.drills.map(d => [d.id, { correct: true, selected: d.answer }]));
    assert(computeCCNPReadiness(trackId, list, fullDone, fullDrills, ver).weightedPct === 100, `${trackId}/${ver} full completion must equal 100%`);
  }

  if (trackId === 'ccnp-ent') {
    const byId = Object.fromEntries(list.map(m => [m.id, m]));
    for (const id of ['ccnp-ent-hsrp-dual-gateway', 'ccnp-ent-stp-root-loop-guard', 'ccnp-ent-lacp-portchannel', 'ccnp-ent-qos-llq-wan', 'ccnp-ent-mst-region', 'ccnp-ent-span-capture', 'ccnp-ent-l3-switch-intervlan', 'ccnp-ent-bpdu-guard-errdisable', 'ccnp-ent-storm-control-access']) {
      assert(domainKeyFor(trackId, byId[id], 'enarsi-v1.0') === null, `${id} is not an ENARSI exam objective and must not affect readiness`);
    }
    for (const [id, expected] of [['ccnp-ent-ospf-summary-stub', '1.0 Layer 3 Technologies'], ['ccnp-ent-dmvpn-phase1', '2.0 VPN Technologies'], ['ccnp-ent-dhcp-exhaustion-relay', '4.0 Infrastructure Services'], ['ccnp-ent-bgp-community-tag', '1.0 Layer 3 Technologies'], ['ccnp-ent-copp-acl-policing', '3.0 Infrastructure Security'], ['ccnp-ent-netops-telemetry-intent', '4.0 Infrastructure Services'], ['ccnp-ent-ad-conflict-redistribution', '1.0 Layer 3 Technologies'], ['ccnp-ent-ipsec-gre-psk-recovery', '2.0 VPN Technologies'], ['ccnp-ent-loose-urpf-asymmetric', '3.0 Infrastructure Security'], ['ccnp-ent-ospf-dr-broadcast-tuning', '1.0 Layer 3 Technologies'], ['ccnp-ent-named-eigrp-af', '1.0 Layer 3 Technologies'], ['ccnp-ent-enarsi-ospf-to-eigrp-seed-metric', '1.0 Layer 3 Technologies'], ['ccnp-ent-enarsi-ospf-to-bgp-redistribution', '1.0 Layer 3 Technologies'], ['ccnp-ent-bgp-vrf-lite-peering', '1.0 Layer 3 Technologies'], ['ccnp-ent-enarsi-timestamps-logging-vty', '4.0 Infrastructure Services'], ['ccnp-ent-enarsi-dmvpn-nhrp-phase3', '2.0 VPN Technologies']]) {
      assert(domainKeyFor(trackId, byId[id], 'enarsi-v1.0') === expected, `${id} must map to ENARSI ${expected}`);
    }
    assert(domainKeyFor(trackId, byId['ccnp-ent-bgp-community-tag'], 'encor-v1.2') === null, 'ccnp-ent-bgp-community-tag is ENARSI-only and must not count toward ENCOR readiness');
    assert(domainKeyFor(trackId, byId['ccnp-ent-copp-acl-policing'], 'encor-v1.2') === '5.0 Security', 'ccnp-ent-copp-acl-policing must map to ENCOR 5.0 Security');
    assert(domainKeyFor(trackId, byId['ccnp-ent-netops-telemetry-intent'], 'encor-v1.2') === '4.0 Network Assurance', 'ccnp-ent-netops-telemetry-intent must map to ENCOR 4.0 Network Assurance');
    assert(domainKeyFor(trackId, byId['ccnp-ent-ipsec-gre-psk-recovery'], 'encor-v1.2') === '2.0 Virtualization', 'ccnp-ent-ipsec-gre-psk-recovery must map to ENCOR 2.0 Virtualization');
    assert(domainKeyFor(trackId, byId['ccnp-ent-loose-urpf-asymmetric'], 'encor-v1.2') === '5.0 Security', 'ccnp-ent-loose-urpf-asymmetric must map to ENCOR 5.0 Security');
    assert(domainKeyFor(trackId, byId['ccnp-ent-dhcp-snooping-dai'], 'encor-v1.2') === '5.0 Security', 'ccnp-ent-dhcp-snooping-dai must map to ENCOR 5.0 Security');

    // ENARSI 1.8 explicitly calls out BFD. Keep both the BFD drill and the
    // hands-on BFD timers lab aligned to ENARSI Layer 3 Technologies.
    const bfdDrill = spec.drills.find(d => d.id === 'ccnp-ent-drill-bfd-timers');
    assert(bfdDrill, 'ENARSI BFD objective 1.8 requires a dedicated BFD drill');
    assert(bfdDrill.examAlignment.enarsi.domain === '1.0 Layer 3 Technologies'
      && bfdDrill.examAlignment.enarsi.objectives.includes('bfd-timers'),
      'BFD drill must map to ENARSI 1.8 in Layer 3 Technologies');
    assert(drillDomainFor(trackId, bfdDrill, 'enarsi-v1.0') === '1.0 Layer 3 Technologies',
      'BFD drill must be included in ENARSI Layer 3 readiness');

    const bfdLab = byId['ccnp-ent-bfd-ospf-bgp-failover'];
    assert(bfdLab && domainKeyFor(trackId, bfdLab, 'encor-v1.2') === '3.0 Infrastructure'
      && domainKeyFor(trackId, bfdLab, 'enarsi-v1.0') === '1.0 Layer 3 Technologies'
      && bfdLab.examAlignment.enarsi.objectives.includes('bfd-timers'),
      'BFD failover lab must map to ENCOR 3.0 and ENARSI 1.8 (bfd-timers)');

    // ENCOR 6.0 Automation and Artificial Intelligence must include hands-on labs.
    assert(domainKeyFor(trackId, byId['ccnp-ent-eem-syslog-remediation'], 'encor-v1.2') === '6.0 Automation and Artificial Intelligence'
      && domainKeyFor(trackId, byId['ccnp-ent-eem-syslog-remediation'], 'enarsi-v1.0') === null,
      'EEM syslog remediation lab must map to ENCOR 6.0 Automation & AI only');
    assert(domainKeyFor(trackId, byId['ccnp-ent-restconf-yang-automation'], 'encor-v1.2') === '6.0 Automation and Artificial Intelligence'
      && domainKeyFor(trackId, byId['ccnp-ent-restconf-yang-automation'], 'enarsi-v1.0') === null,
      'RESTCONF/YANG automation lab must map to ENCOR 6.0 Automation & AI only');
    assert(domainKeyFor(trackId, byId['ccnp-ent-rspan-erspan-capture'], 'encor-v1.2') === '4.0 Network Assurance'
      && domainKeyFor(trackId, byId['ccnp-ent-rspan-erspan-capture'], 'enarsi-v1.0') === null,
      'RSPAN/ERSPAN capture lab must map to ENCOR 4.0 Network Assurance only');
    assert(domainKeyFor(trackId, byId['ccnp-ent-ipv6-acl-traffic-filter'], 'encor-v1.2') === '5.0 Security'
      && domainKeyFor(trackId, byId['ccnp-ent-ipv6-acl-traffic-filter'], 'enarsi-v1.0') === '3.0 Infrastructure Security'
      && byId['ccnp-ent-ipv6-acl-traffic-filter'].examAlignment.enarsi.objectives.includes('ipv6-traffic-filter'),
      'IPv6 ACL traffic-filter lab must map to ENCOR 5.0 Security and ENARSI 3.2');
    assert(domainKeyFor(trackId, byId['ccnp-ent-ipv6-fhs-guard'], 'encor-v1.2') === '5.0 Security'
      && domainKeyFor(trackId, byId['ccnp-ent-ipv6-fhs-guard'], 'enarsi-v1.0') === '3.0 Infrastructure Security'
      && byId['ccnp-ent-ipv6-fhs-guard'].examAlignment.enarsi.objectives.includes('ipv6-first-hop-security'),
      'IPv6 FHS RA/DHCPv6 Guard lab must map to ENCOR 5.0 Security and ENARSI 3.4');
    assert(domainKeyFor(trackId, byId['ccnp-ent-snmpv3-authpriv'], 'encor-v1.2') === '4.0 Network Assurance'
      && domainKeyFor(trackId, byId['ccnp-ent-snmpv3-authpriv'], 'enarsi-v1.0') === '4.0 Infrastructure Services'
      && byId['ccnp-ent-snmpv3-authpriv'].examAlignment.enarsi.objectives.includes('snmp'),
      'SNMPv3 authPriv lab must map to ENCOR 4.0 and ENARSI 4.2');

    // The integrated redistribution incident is operational practice in the
    // broader Network Sysadmin curriculum. It is intentionally not an ENARSI
    // scored lab until a mission-level exam alignment is authored and replayed.
    const integratedRedistribution = networkChapters.find(m => m.id === 'multi-protocol-redistribution-loop');
    assert(integratedRedistribution, 'Integrated OSPF/EIGRP redistribution incident must remain available as network practice');
    assert(!list.some(m => m.id === integratedRedistribution.id),
      'Integrated redistribution incident must not silently enter the CCNP exam mission set');
    assert(domainKeyFor(trackId, integratedRedistribution, 'enarsi-v1.0') === null,
      'Unmapped integrated redistribution incident must not score toward ENARSI readiness');

    // Trace every ENARSI assessment slug to Cisco's numbered v1.1 blueprint.
    const enarsiVersion = spec.versions['enarsi-v1.0'];
    assert(ENARSI_DOMAINS.length === 4, 'ENARSI v1.1 must define exactly four official domains');
    assert(ENARSI_DOMAINS.reduce((sum, d) => sum + d.weight, 0) === 100,
      'ENARSI objective matrix domain weights must sum to 100');
    assert(JSON.stringify(ENARSI_DOMAINS.map(d => [d.id, d.weight]))
      === JSON.stringify(enarsiVersion.domains.map(d => [d.id, d.weight])),
      'Objective matrix domains and readiness blueprint domains must remain identical');

    const objectiveById = Object.fromEntries(ENARSI_OBJECTIVES.map(o => [o.id, o]));
    assert(ENARSI_OBJECTIVES.length === 25 && Object.keys(objectiveById).length === 25,
      'ENARSI v1.1 matrix must contain all 25 numbered top-level objectives exactly once');
    const usedSlugs = new Set();
    // Each slug must belong to the domain it is listed under. The primary domain decides
    // readiness; optional `secondary` entries record cross-domain evidence for objective
    // coverage only (readiness reads `enarsi.domain` alone).
    const verifySlugsInDomain = (item, kind, domain, slugs) => {
      for (const slug of slugs) {
        usedSlugs.add(slug);
        const codes = ENARSI_SLUG_TO_OBJECTIVE_CODES[slug];
        assert(Array.isArray(codes) && codes.length > 0,
          `Unmapped ENARSI objective slug ${slug} on ${kind} ${item.id}`);
        for (const code of codes) {
          const objective = objectiveById[code];
          assert(objective, `Unknown Cisco ENARSI objective ${code} for slug ${slug}`);
          assert(objective.domain === domain,
            `${kind} ${item.id} slug ${slug} maps to ${code} in ${objective.domain}, not ${domain}`);
          assert(objective.slugs.includes(slug),
            `Objective ${code} must list mapped slug ${slug} in the reverse crosswalk`);
        }
      }
    };
    const verifyEnarsiAlignment = (item, kind) => {
      const alignment = item.examAlignment && item.examAlignment.enarsi;
      if (!alignment || !alignment.domain) {
        assert(!alignment || alignment.objectives.length === 0,
          `${kind} ${item.id} has objective slugs but no ENARSI domain`);
        assert(!alignment || !alignment.secondary,
          `${kind} ${item.id} has secondary ENARSI evidence but no primary ENARSI domain`);
        return;
      }
      assert(Array.isArray(alignment.objectives) && alignment.objectives.length > 0,
        `${kind} ${item.id} has an ENARSI domain without objective slugs`);
      verifySlugsInDomain(item, kind, alignment.domain, alignment.objectives);
      if (alignment.secondary === undefined) return;
      assert(Array.isArray(alignment.secondary) && alignment.secondary.length > 0,
        `${kind} ${item.id} secondary ENARSI evidence must be a non-empty list`);
      const seenDomains = new Set([alignment.domain]);
      for (const entry of alignment.secondary) {
        assert(entry && ENARSI_DOMAINS.some(d => d.id === entry.domain),
          `${kind} ${item.id} secondary ENARSI evidence names an unknown domain`);
        assert(!seenDomains.has(entry.domain),
          `${kind} ${item.id} secondary ENARSI domain ${entry.domain} repeats the primary or another secondary domain`);
        seenDomains.add(entry.domain);
        assert(Array.isArray(entry.objectives) && entry.objectives.length > 0,
          `${kind} ${item.id} secondary ENARSI domain ${entry.domain} needs objective slugs`);
        verifySlugsInDomain(item, kind, entry.domain, entry.objectives);
      }
    };
    for (const mission of list) verifyEnarsiAlignment(mission, 'mission');
    for (const drill of spec.drills) verifyEnarsiAlignment(drill, 'drill');
    for (const [slug, codes] of Object.entries(ENARSI_SLUG_TO_OBJECTIVE_CODES)) {
      assert(usedSlugs.has(slug), `Unused ENARSI slug crosswalk entry: ${slug}`);
      assert(codes.every(code => objectiveById[code] && objectiveById[code].slugs.includes(slug)),
        `Invalid reverse mapping for ENARSI slug ${slug}`);
    }
    for (const objective of ENARSI_OBJECTIVES) {
      assert(['covered', 'partial', 'gap'].includes(objective.coverage),
        `Objective ${objective.id} requires an explicit coverage status`);
      assert((objective.coverage === 'gap') === (objective.slugs.length === 0),
        `Objective ${objective.id} coverage status must match its evidence list`);
      for (const slug of objective.slugs) {
        assert(ENARSI_SLUG_TO_OBJECTIVE_CODES[slug]?.includes(objective.id),
          `Objective ${objective.id} lists ${slug} without a forward crosswalk`);
      }
    }

    // Three previous mappings overstated or misclassified ENARSI coverage.
    assert(byId['ccnp-ent-floating-static-backup'].examAlignment.enarsi.objectives.includes('admin-distance'),
      'Floating static backup belongs under ENARSI 1.1 administrative distance');
    assert(byId['ccnp-ent-pece-as-override'].examAlignment.enarsi.domain === '2.0 VPN Technologies'
      && byId['ccnp-ent-pece-as-override'].examAlignment.enarsi.objectives.includes('pece-as-override'),
      'PE-CE AS override belongs under ENARSI 2.2 MPLS Layer 3 VPN');
    assert(domainKeyFor(trackId, byId['ccnp-ent-dhcp-snooping-dai'], 'enarsi-v1.0') === null,
      'IPv4 DHCP Snooping/DAI must not be scored as ENARSI IPv4/IPv6 DHCP services');
    assert(!byId['ccnp-ent-dhcp-snooping-dai'].exams.includes('300-410 ENARSI'),
      'DHCP Snooping/DAI must not advertise ENARSI exam alignment');

    assert(byId['ccnp-ent-enarsi-route-tag-loop-prevention'].examAlignment.enarsi.objectives.includes('route-tag-loop-prevention')
      && objectiveById['1.3'].coverage === 'partial'
      && objectiveById['1.3'].slugs.includes('route-tag-loop-prevention')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['route-tag-loop-prevention']?.includes('1.3'),
      'ENARSI 1.3 must map the authored route-tag loop-prevention lab without overstating full objective coverage');
    const dmvpnEnarsi = byId['ccnp-ent-dmvpn-phase1'].examAlignment.enarsi;
    assert(dmvpnEnarsi.secondary?.some(e => e.domain === '1.0 Layer 3 Technologies' && e.objectives.includes('eigrp-split-horizon'))
      && objectiveById['1.3'].slugs.includes('eigrp-split-horizon')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['eigrp-split-horizon']?.includes('1.3'),
      'The DMVPN hub mission must explicitly evidence ENARSI 1.3 EIGRP split-horizon control');
    assert(domainKeyFor(trackId, byId['ccnp-ent-dmvpn-phase1'], 'enarsi-v1.0') === '2.0 VPN Technologies',
      'Secondary split-horizon evidence must not move the DMVPN lab out of ENARSI 2.0 readiness');
    const ripPoisonLab = byId['ccnp-ent-enarsi-rip-route-poisoning'];
    assert(ripPoisonLab && ripPoisonLab.examAlignment.enarsi.objectives.includes('rip-route-poisoning')
      && objectiveById['1.3'].coverage === 'partial'
      && objectiveById['1.3'].slugs.includes('rip-route-poisoning')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['rip-route-poisoning']?.includes('1.3'),
      'ENARSI 1.3 must map the RIPv2 metric-16 route-poisoning lab and complete its objective crosswalk');

    const eigrpOspfLab = byId['ccnp-ent-enarsi-eigrp-to-ospf-redistribution'];
    assert(eigrpOspfLab && eigrpOspfLab.examAlignment.enarsi.objectives.includes('eigrp-to-ospf-redistribution')
      && objectiveById['1.4'].coverage === 'partial'
      && objectiveById['1.4'].slugs.includes('eigrp-to-ospf-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['eigrp-to-ospf-redistribution']?.includes('1.4'),
      'ENARSI 1.4 must map the authored EIGRP-to-OSPF redistribution lab without overstating full objective coverage');
    const staticOspfLab = byId['ccnp-ent-enarsi-static-to-ospf-redistribution'];
    assert(staticOspfLab && staticOspfLab.examAlignment.enarsi.objectives.includes('static-to-ospf-redistribution')
      && objectiveById['1.4'].coverage === 'partial'
      && objectiveById['1.4'].slugs.includes('static-to-ospf-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['static-to-ospf-redistribution']?.includes('1.4'),
      'ENARSI 1.4 must map static-to-OSPF redistribution without overstating full objective coverage');
    const bgpOspfLab = byId['ccnp-ent-enarsi-bgp-to-ospf-redistribution'];
    assert(bgpOspfLab && bgpOspfLab.examAlignment.enarsi.objectives.includes('bgp-to-ospf-redistribution')
      && objectiveById['1.4'].coverage === 'partial'
      && objectiveById['1.4'].slugs.includes('bgp-to-ospf-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['bgp-to-ospf-redistribution']?.includes('1.4'),
      'ENARSI 1.4 must map BGP-to-OSPF redistribution without overstating full objective coverage');
    const connectedOspfLab = byId['ccnp-ent-ospf-nssa-partner'];
    assert(connectedOspfLab && connectedOspfLab.examAlignment.enarsi.objectives.includes('connected-to-ospf-redistribution')
      && objectiveById['1.4'].coverage === 'partial'
      && objectiveById['1.4'].slugs.includes('connected-to-ospf-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['connected-to-ospf-redistribution']?.includes('1.4'),
      'ENARSI 1.4 must map the connected-to-OSPF redistribution evidence in the NSSA partner lab without overstating full objective coverage');
    const staticEigrpLab = byId['ccnp-ent-enarsi-static-to-eigrp-redistribution'];
    assert(staticEigrpLab && staticEigrpLab.examAlignment.enarsi.objectives.includes('static-to-eigrp-redistribution')
      && objectiveById['1.4'].coverage === 'partial'
      && objectiveById['1.4'].slugs.includes('static-to-eigrp-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['static-to-eigrp-redistribution']?.includes('1.4'),
      'ENARSI 1.4 must map static-to-EIGRP redistribution without overstating full objective coverage');
    const ospfEigrpLab = byId['ccnp-ent-enarsi-ospf-to-eigrp-seed-metric'];
    assert(ospfEigrpLab && ospfEigrpLab.examAlignment.enarsi.objectives.includes('ospf-to-eigrp-redistribution')
      && objectiveById['1.4'].slugs.includes('ospf-to-eigrp-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['ospf-to-eigrp-redistribution']?.includes('1.4'),
      'ENARSI 1.4 must map OSPF-to-EIGRP redistribution cleanly');
    const ospfBgpLab = byId['ccnp-ent-enarsi-ospf-to-bgp-redistribution'];
    assert(ospfBgpLab && ospfBgpLab.examAlignment.enarsi.objectives.includes('ospf-to-bgp-redistribution')
      && objectiveById['1.4'].slugs.includes('ospf-to-bgp-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['ospf-to-bgp-redistribution']?.includes('1.4'),
      'ENARSI 1.4 must map OSPF-to-BGP redistribution cleanly');
    const vrfBgpLab = byId['ccnp-ent-bgp-vrf-lite-peering'];
    assert(vrfBgpLab && vrfBgpLab.examAlignment.enarsi.objectives.includes('vrf-lite-bgp')
      && objectiveById['1.11'].slugs.includes('vrf-lite-bgp')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['vrf-lite-bgp']?.includes('1.11'),
      'ENARSI 1.11 must map VRF-Lite BGP peering cleanly');
    const timestampsLab = byId['ccnp-ent-enarsi-timestamps-logging-vty'];
    assert(timestampsLab && timestampsLab.examAlignment.enarsi.objectives.includes('logging-timestamps')
      && objectiveById['4.3'].slugs.includes('logging-timestamps')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['logging-timestamps']?.includes('4.3'),
      'ENARSI 4.3 must map syslog timestamps and buffered logging cleanly');
    assert(objectiveById['1.2'].coverage === 'covered'
      && objectiveById['1.2'].slugs.includes('route-map-redistribution')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['route-map-redistribution']?.includes('1.2'),
      'ENARSI 1.2 must have a bidirectional route-map redistribution policy crosswalk');
    assert(objectiveById['1.5'].coverage === 'covered' && objectiveById['4.7'].coverage === 'gap',
      'Manual and automatic route summarization must be covered while Catalyst Center Assurance remains a gap');
    assert(objectiveById['1.5'].slugs.includes('route-summarization')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['route-summarization']?.includes('1.5'),
      'ENARSI 1.5 must have a bidirectional route-summarization crosswalk');
    assert(byId['ccnp-ent-ospf-summary-stub'].examAlignment.enarsi.objectives.includes('route-summarization'),
      'OSPF ABR area-range lab must evidence manual route summarization');
    assert(byId['ccnp-ent-eigrp-auth-summary'].examAlignment.enarsi.objectives.includes('route-summarization'),
      'EIGRP interface summary-address lab must evidence manual route summarization');
    assert(byId['ccnp-ent-eigrp-auto-summary'].examAlignment.enarsi.objectives.includes('eigrp-auto-summarization')
      && byId['ccnp-ent-eigrp-auto-summary'].examAlignment.enarsi.objectives.includes('route-summarization'),
      'Classic EIGRP auto-summary lab must evidence ENARSI automatic route summarization');
    assert(ENARSI_SLUG_TO_OBJECTIVE_CODES['eigrp-auto-summarization']?.includes('1.5'),
      'Automatic EIGRP summarization must have a bidirectional ENARSI 1.5 crosswalk');
    assert(objectiveById['1.3'].coverage === 'partial',
      'Partial loop-prevention coverage must not be presented as complete');
    assert(objectiveById['3.2'].coverage === 'covered'
      && objectiveById['3.2'].slugs.includes('ipv6-traffic-filter')
      && ENARSI_SLUG_TO_OBJECTIVE_CODES['ipv6-traffic-filter']?.includes('3.2'),
      'ENARSI 3.2 router security must now be covered with IPv4 ACLs, IPv6 traffic filters, and uRPF');
    assert(computeCCNPReadiness(trackId, list, { 'ccnp-ent-dhcp-snooping-dai': true }, {}, 'enarsi-v1.0').weightedPct === 0,
      'Completing the unaligned DHCP Snooping/DAI lab must not inflate ENARSI readiness');

  } else if (trackId === 'ccnp-sec') {
    assert(spec.drills.length === 20, `CCNP Security must have 20 drills, got ${spec.drills.length}`);
    for (const m of list) {
      assert(!String(m.concentration || '').includes('300-730 SVPN'), `${m.id} must not reference retired 300-730 SVPN concentration`);
      assert(!String(m.ticket?.from || '').includes('300-730 SVPN'), `${m.id} ticket must not reference retired 300-730 SVPN`);
    }
    const scorV2 = spec.versions['scor-v2.0'];
    assert(!scorV2.window.includes('300-730 SVPN') && scorV2.domains.every(d => !String(d.focus + ' ' + d.summary).includes('300-730 SVPN')),
      'SCOR v2.0 active metadata must not advertise retired 300-730 SVPN exam');
  }

  for (const d of spec.drills) {
    assert(d.id && Array.isArray(d.options) && d.options.length >= 2, `Drill ${d.id} requires options`);
    assert(Number.isInteger(d.answer) && d.answer >= 0 && d.answer < d.options.length, `Drill ${d.id} answer out of range`);
    for (const ver of versions) {
      const domain = drillDomainFor(trackId, d, ver);
      if (trackId === 'ccnp-ent') {
        const alignment = d.examAlignment;
        assert(alignment, `Drill ${d.id} missing explicit examAlignment metadata`);
        const exam = ver === 'enarsi-v1.0' ? alignment.enarsi : alignment.encor;
        assert(exam && Array.isArray(exam.objectives), `Drill ${d.id} missing ${ver} objective list`);
        if (!exam.domain) assert(domain === null && exam.objectives.length === 0, `Unaligned drill ${d.id} must not count for ${ver}`);
        else assert(spec.versions[ver].domains.some(x => x.id === domain) && exam.objectives.length > 0, `Invalid ${ver} alignment on drill ${d.id}`);
      } else {
        assert(spec.versions[ver].domains.some(x => x.id === domain), `Invalid ${ver} domain on drill ${d.id}`);
      }
    }
  }
}
console.log('  ✓ CCNP Enterprise & Security blueprints, weights & drills validated');

// Headless UI interaction test for createCCNPInterface
function makeMockEl() {
  const listeners = {};
  let cachedBySel = {};
  return {
    _html: '',
    listeners,
    dataset: {},
    value: 'all',
    set innerHTML(val) { this._html = String(val); cachedBySel = {}; },
    get innerHTML() { return this._html; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    querySelector(sel) {
      if (sel.startsWith('#')) {
        const id = sel.slice(1);
        return this._html.includes(`id="${id}"`) ? (cachedBySel[sel] = cachedBySel[sel] || makeMockEl()) : null;
      }
      return null;
    },
    querySelectorAll(sel) {
      if (cachedBySel[sel]) return cachedBySel[sel];
      const out = [];
      if (sel === '[data-drill-pick]') {
        const re = /data-drill-pick="([^"]+)"/g;
        let m;
        while ((m = re.exec(this._html))) {
          const el = makeMockEl();
          el.dataset.drillPick = m[1];
          out.push(el);
        }
      } else if (sel === '[data-ccna-ver]') {
        const re = /data-ccna-ver="([^"]+)"\s+data-ccna-rerender="([^"]+)"/g;
        let m;
        while ((m = re.exec(this._html))) {
          const el = makeMockEl();
          el.dataset.ccnaVer = m[1];
          el.dataset.ccnaRerender = m[2];
          out.push(el);
        }
      }
      cachedBySel[sel] = out;
      return out;
    }
  };
}

function testUI(trackId, list, expectedHeading, defaultDomainText, altVer, altDomainText) {
  const dom = { '#overview': makeMockEl(), '#ccnaDomainsView': makeMockEl(), '#ccnaLabsView': makeMockEl() };
  const prog = { xp: 0, done: {}, examVersion: '', examDrills: {} };
  let saveCalls = 0, lastView = null, loadedIndex = -1;
  const ui = createCCNPInterface(trackId, list, prog, esc, () => 'Engineer', i => { loadedIndex = i; }, v => { lastView = v; }, sel => dom[sel] || null, () => { saveCalls++; });

  ui.renderCCNADashboard();
  assert(dom['#overview']._html.includes(expectedHeading), `Missing heading ${expectedHeading}`);
  assert(dom['#overview']._html.includes('Weighted exam readiness'), 'Missing weighted readiness card');

  const drills = CCNP_BLUEPRINTS[trackId].drills;
  const pickButtons = dom['#overview'].querySelectorAll('[data-drill-pick]');
  assert(pickButtons.length >= 2, `${trackId} dashboard must render drill options`);
  const correctBtn = pickButtons.find(b => b.dataset.drillPick.endsWith(':' + drills[0].answer));
  correctBtn.listeners.click[0]();
  assert(prog.xp === 25 && prog.examDrills[drills[0].id].correct === true, `${trackId} drill must award 25 XP`);
  const prevSaves = saveCalls;
  dom['#overview'].querySelectorAll('[data-drill-pick]').find(b => b.dataset.drillPick.endsWith(':' + drills[0].answer)).listeners.click[0]();
  assert(prog.xp === 25 && saveCalls === prevSaves + 1, `${trackId} repeat drill must not double-award XP`);

  ui.renderCCNADomains();
  assert(dom['#ccnaDomainsView']._html.includes(defaultDomainText), `${trackId} default domains view missing ${defaultDomainText}`);
  assert(dom['#ccnaDomainsView']._html.includes('Domain study notes') && dom['#ccnaDomainsView']._html.includes('In-depth study:'), `${trackId} domains view missing study notes or link`);
  const altBtn = dom['#ccnaDomainsView'].querySelectorAll('[data-ccna-ver]').find(b => b.dataset.ccnaVer === altVer);
  altBtn.listeners.click[0]();
  assert(prog.examVersion === altVer, `${trackId} failed to switch version to ${altVer}`);
  assert(dom['#ccnaDomainsView']._html.includes(altDomainText), `${trackId} ${altVer} domains view missing ${altDomainText}`);
  assert(dom['#ccnaDomainsView']._html.includes('Domain study notes') && dom['#ccnaDomainsView']._html.includes('https://'), `${trackId} ${altVer} domains view missing study notes or link`);

  ui.renderCCNALabs();
  const missionCardCount = (dom['#ccnaLabsView']._html.match(/data-ccna-mission="/g) || []).length;
  assert(missionCardCount === list.length, `${trackId} labs view expected ${list.length} cards, got ${missionCardCount}`);
  assert(loadedIndex === -1 && lastView === null, 'Unexpected navigation side effect in headless test');
}

testUI('ccnp-ent', ccnpEnterpriseChapters, 'CCNP Enterprise Learning Centre', '3.0 Infrastructure', 'enarsi-v1.0', '1.0 Layer 3 Technologies');
testUI('ccnp-sec', ccnpSecurityChapters, 'CCNP Security Learning Centre', '4.0 Secure Service Edge (SSE)', 'scor-v1.1', '4.0 Content Security');
console.log('  ✓ CCNP Enterprise & Security headless UI dashboards, domains, labs & drills passed');
console.log('CCNP Enterprise & CCNP Security curriculum tests passed.');
