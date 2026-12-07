'use strict';
/*
 * Regression test for objective-level coverage (gap analysis item #2).
 * Verifies that every v2.0 blueprint objective is addressable, that questions
 * are matched inside their own domain, and that the coverage maths is sound.
 */
const path = require('path');

function load(file) {
  require(path.join(__dirname, file));
}

global.window = global;
load('ccna-interface.js');
load('track-quiz-bank-core.js');
load('track-quiz-bank-ccna-v2.js');
load('ccna-objective-coverage.js');

const C = global.CCNA_OBJECTIVE_COVERAGE;
const BANKS = global.TRACK_QUIZ_BANKS;
const VERSIONS = global.CCNA_BLUEPRINT.CCNA_VERSIONS;

let failures = 0;
function check(name, cond, detail) {
  if (cond) return;
  failures++;
  console.log('FAIL ' + name + (detail ? ' — ' + detail : ''));
}
function eq(name, actual, expected) {
  check(name, actual === expected, 'expected ' + expected + ', got ' + actual);
}

// ---- module surface -------------------------------------------------------
check('module exposed', !!C);
['questionObjective', 'objectivesForVersion', 'objectiveCoverage', 'coverageByDomain'].forEach(fn => {
  check('exports ' + fn, typeof C[fn] === 'function');
});

// ---- blueprint objectives -------------------------------------------------
const v2 = C.objectivesForVersion('v2.0');
eq('v2.0 objective count', v2.length, 29);
const v2Domains = VERSIONS['v2.0'].domains;
eq('v2.0 domain count', v2Domains.length, 5);
eq('v2.0 weights sum', v2Domains.reduce((s, d) => s + d.weight, 0), 100);
check('every objective has an id', v2.every(o => o.id && String(o.id).length), 'missing id');
check('every objective has a label', v2.every(o => o.label && o.label.length > 8), 'short/empty label');
check('objective ids unique', new Set(v2.map(o => o.id)).size === v2.length, 'duplicate ids');
check('objectives carry their domain', v2.every(o => v2Domains.some(d => d.id === o.domain)));

// v1.1 has no objectives array yet — the API must degrade, not throw.
eq('v1.1 objectives absent (documented)', C.objectivesForVersion('v1.1').length, 0);
eq('unknown version degrades', C.objectivesForVersion('v9.9').length, 0);

// ---- per-question tagging -------------------------------------------------
const bank = BANKS.ccna || [];
check('ccna bank loaded', bank.length > 100, 'got ' + bank.length);

const v2DomainOf = q => (q.v2 || (global.CCNA_BLUEPRINT.ccnaV2QuizDomain
  ? global.CCNA_BLUEPRINT.ccnaV2QuizDomain(q)
  : q.domain));

let outsideDomain = 0;
let resolvable = 0;
for (const q of bank) {
  const hit = C.questionObjective(q, 'v2.0');
  if (!hit) continue;
  resolvable++;
  const domain = v2DomainOf(q);
  if (domain && hit.domain !== domain) {
    outsideDomain++;
    console.log('  cross-domain: ' + q.id + ' ' + domain + ' -> ' + hit.id + ' (' + hit.domain + ')');
  }
}
check('no objective assigned outside its domain', outsideDomain === 0, outsideDomain + ' mismatches');
check('most questions resolve to an objective', resolvable >= bank.length * 0.8,
  resolvable + '/' + bank.length + ' resolved');

// explicit objective wins over derivation
const explicit = C.questionObjective({ id: 'x', domain: v2Domains[2].id, topic: 'BGP', objective: v2Domains[2].objectives[0].id, q: 'BGP path selection' }, 'v2.0');
eq('explicit objective respected', explicit && explicit.id, v2Domains[2].objectives[0].id);
eq('explicit objective not flagged derived', explicit && explicit.derived, false);

// determinism
const first = JSON.stringify(C.objectiveCoverage(bank, 'v2.0'));
const second = JSON.stringify(C.objectiveCoverage(bank, 'v2.0'));
check('coverage is deterministic', first === second);

// ---- coverage maths -------------------------------------------------------
const report = C.coverageByDomain(bank, 'v2.0');
eq('summary objective total', report.summary.objectives, 29);
eq('covered + gaps = objectives', report.summary.covered + report.summary.gaps, 29);
eq('percent matches covered/total', report.summary.percent, Math.round((report.summary.covered / 29) * 100));
eq('gapList length matches gaps', report.summary.gaps, report.gapList.length);
eq('rows per domain sum to bank total', report.total, bank.length);
check('at least 25 objectives have questions', report.summary.covered >= 25,
  'covered ' + report.summary.covered);
check('unmapped questions are a minority', report.unmapped <= Math.floor(bank.length * 0.25),
  report.unmapped + ' unmapped of ' + bank.length);
check('domain rows ordered like blueprint',
  report.domains.map(d => d.domain).join('|') === v2Domains.map(d => d.id).join('|'));
check('domain counts sum to matched questions',
  report.domains.reduce((s, d) => s + d.count, 0) === report.total - report.unmapped);
check('gaps point at real objectives',
  report.gapList.every(g => v2.some(o => o.id === g.id)));

// version filtering hook
const filtered = C.coverageByDomain(bank, 'v2.0', { skip: q => !!q.v2Only });
check('skip hook reduces the pool', filtered.total < report.total || !bank.some(q => q.v2Only));

if (failures) {
  console.log('\n' + failures + ' check(s) failed');
  process.exit(1);
}
console.log('objective coverage: ' + report.summary.covered + '/' + report.summary.objectives +
  ' objectives covered, ' + report.summary.gaps + ' gap(s), ' + report.unmapped +
  ' unmapped of ' + bank.length + ' questions — all checks passed');
