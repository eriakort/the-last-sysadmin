// CCNA Security (210-260 IINS) curriculum, simulator labs, blueprints, drills, and headless UI tests.
const { ccnaSecurityChapters } = require('./ccna-sec-chapters');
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

console.log('Verifying CCNA Security (210-260 IINS) real-world labs...');
assert(Array.isArray(ccnaSecurityChapters) && ccnaSecurityChapters.length === 24, `Expected 24 CCNA Security labs, got ${ccnaSecurityChapters && ccnaSecurityChapters.length}`);

const seenIds = new Set();
const seenTickets = new Set();

for (const m of ccnaSecurityChapters) {
  assert(m.id && m.id.startsWith('ccna-sec-'), `Invalid mission id: ${m.id}`);
  assert(!seenIds.has(m.id), `Duplicate mission id: ${m.id}`);
  seenIds.add(m.id);

  assert(m.ticket && m.ticket.id && m.ticket.id.startsWith('CCNA-SEC-'), `Invalid ticket id on ${m.id}`);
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

// Validate both IINS blueprints, domain weights, lab mappings, drills, and readiness scoring
const spec = CCNP_BLUEPRINTS['ccna-sec'];
assert(spec, 'Missing blueprint spec for ccna-sec');
const versions = ['iins-210-260', 'iins-practical'];

for (const ver of versions) {
  const vSpec = spec.versions[ver];
  assert(vSpec, `Missing blueprint version ${ver} for ccna-sec`);
  const weightSum = vSpec.domains.reduce((sum, d) => sum + d.weight, 0);
  assert(weightSum === 100, `ccna-sec/${ver} domain weights must sum to 100, got ${weightSum}`);
  for (const d of vSpec.domains) {
    assert(typeof d.summary === 'string' && d.summary.length > 60, `ccna-sec/${ver} domain ${d.id} missing summary notes`);
    assert(typeof d.studyUrl === 'string' && d.studyUrl.startsWith('https://'), `ccna-sec/${ver} domain ${d.id} missing https studyUrl`);
    assert(typeof d.studyLabel === 'string' && d.studyLabel.length > 5, `ccna-sec/${ver} domain ${d.id} missing studyLabel`);
  }

  const validIds = new Set(vSpec.domains.map(d => d.id));
  for (const m of ccnaSecurityChapters) {
    const dom = domainKeyFor('ccna-sec', m, ver);
    assert(validIds.has(dom), `${m.id} mapped to invalid ${ver} domain: ${dom}`);
  }

  const emptySummary = computeCCNPReadiness('ccna-sec', ccnaSecurityChapters, {}, {}, ver);
  assert(emptySummary.groups.every(g => g.labsTotal > 0 && g.drillsTotal > 0), `ccna-sec/${ver} every domain requires >= 1 lab and >= 1 drill`);
  assert(emptySummary.weightedPct === 0, `ccna-sec/${ver} empty progress should yield 0%`);

  const fullDone = Object.fromEntries(ccnaSecurityChapters.map(m => [m.id, true]));
  const fullDrills = Object.fromEntries(spec.drills.map(d => [d.id, { correct: true, selected: d.answer }]));
  assert(computeCCNPReadiness('ccna-sec', ccnaSecurityChapters, fullDone, fullDrills, ver).weightedPct === 100, `ccna-sec/${ver} full completion must equal 100%`);
}

for (const d of spec.drills) {
  assert(d.id && Array.isArray(d.options) && d.options.length >= 2, `Drill ${d.id} requires options`);
  assert(Number.isInteger(d.answer) && d.answer >= 0 && d.answer < d.options.length, `Drill ${d.id} answer out of range`);
  for (const ver of versions) {
    assert(spec.versions[ver].domains.some(x => x.id === drillDomainFor('ccna-sec', d, ver)), `Invalid ${ver} domain on drill ${d.id}`);
  }
}
console.log('  ✓ CCNA Security blueprints, weights & 14 drills validated');

// Headless UI interaction test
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

const dom = { '#overview': makeMockEl(), '#ccnaDomainsView': makeMockEl(), '#ccnaLabsView': makeMockEl() };
const prog = { xp: 0, done: {}, examVersion: '', examDrills: {} };
let saveCalls = 0, lastView = null, loadedIndex = -1;
const ui = createCCNPInterface('ccna-sec', ccnaSecurityChapters, prog, esc, () => 'Engineer', i => { loadedIndex = i; }, v => { lastView = v; }, sel => dom[sel] || null, () => { saveCalls++; });

ui.renderCCNADashboard();
assert(dom['#overview']._html.includes('CCNA Security Learning Centre'), 'Missing CCNA Security Learning Centre heading');
assert(dom['#overview']._html.includes('Weighted exam readiness'), 'Missing weighted readiness card');

const pickButtons = dom['#overview'].querySelectorAll('[data-drill-pick]');
assert(pickButtons.length >= 2, 'ccna-sec dashboard must render drill options');
const correctBtn = pickButtons.find(b => b.dataset.drillPick.endsWith(':' + spec.drills[0].answer));
correctBtn.listeners.click[0]();
assert(prog.xp === 25 && prog.examDrills[spec.drills[0].id].correct === true, 'ccna-sec drill must award 25 XP');
const prevSaves = saveCalls;
dom['#overview'].querySelectorAll('[data-drill-pick]').find(b => b.dataset.drillPick.endsWith(':' + spec.drills[0].answer)).listeners.click[0]();
assert(prog.xp === 25 && saveCalls === prevSaves + 1, 'ccna-sec repeat drill must not double-award XP');

ui.renderCCNADomains();
assert(dom['#ccnaDomainsView']._html.includes('5.0 Cisco Firewall Technologies'), 'Default domains view missing 5.0 Cisco Firewall Technologies');
assert(dom['#ccnaDomainsView']._html.includes('Domain study notes') && dom['#ccnaDomainsView']._html.includes('In-depth study:'), 'ccna-sec domains view missing study notes or link');
const altBtn = dom['#ccnaDomainsView'].querySelectorAll('[data-ccna-ver]').find(b => b.dataset.ccnaVer === 'iins-practical');
altBtn.listeners.click[0]();
assert(prog.examVersion === 'iins-practical', 'Failed to switch version to iins-practical');
assert(dom['#ccnaDomainsView']._html.includes('1.0 Perimeter &amp; Firewall Defense'), 'Practical view missing 1.0 Perimeter & Firewall Defense');
assert(dom['#ccnaDomainsView']._html.includes('Domain study notes') && dom['#ccnaDomainsView']._html.includes('https://'), 'Practical domains view missing study notes or link');

ui.renderCCNALabs();
const missionCardCount = (dom['#ccnaLabsView']._html.match(/data-ccna-mission="/g) || []).length;
assert(missionCardCount === ccnaSecurityChapters.length, `ccna-sec labs view expected ${ccnaSecurityChapters.length} cards, got ${missionCardCount}`);
assert(loadedIndex === -1 && lastView === null, 'Unexpected navigation side effect in headless test');

console.log('  ✓ CCNA Security headless UI dashboard, domains, 24-lab catalog & drills passed');
console.log('CCNA Security curriculum tests passed.');
