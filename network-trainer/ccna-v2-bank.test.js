// CCNA 200-301 v2.0 blueprint + delta bank regression tests.
//
// Covers: the five-domain v2.0 blueprint (weights and objective ids), the
// v1.1 -> v2.0 re-tagging of the v1.1 questions, the v2.0-only delta
// questions, and the version-aware quiz engine (domain lists, filtering,
// session building and the v1.1 view staying free of 2027 material).
const { CCNA_VERSIONS, ccnaV2QuizCoverage, CCNA_V2_LEGACY_IDS, ccnaV2QuizDomain } = require('./ccna-interface');
require('./track-quiz-bank-core');
require('./track-quiz-bank-ccnp');
require('./track-quiz-bank-expansion');
require('./track-quiz-bank-ccna-v2');
const engine = require('./track-quiz');

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const eq = (actual, expected, message) => assert(actual === expected, `${message} (expected ${expected}, got ${actual})`);

const V2 = CCNA_VERSIONS['v2.0'];
const V11 = CCNA_VERSIONS['v1.1'];
const bank = global.TRACK_QUIZ_BANKS.ccna;
const v2Domains = V2.domains.map(d => d.id);
const delta = bank.filter(q => /^q-ccna2-/.test(q.id));
// Question counts are derived from the banks, not pinned, so new v1.1 batches
// on main don't break these checks; the invariants below are what matter.
const v11Bank = bank.filter(q => !/^q-ccna2-/.test(q.id));
const V11_TOTAL = v11Bank.length;
const V2_TOTAL = bank.length;

// ---- v2.0 blueprint --------------------------------------------------------

eq(V2.domains.length, 5, 'v2.0 has five domains');
eq(V2.domains.reduce((s, d) => s + d.weight, 0), 100, 'v2.0 weights sum to 100');
assert(
  V2.domains.map(d => d.weight).join(',') === '25,25,20,20,10',
  `v2.0 weights match the official 25/25/20/20/10 split, got ${V2.domains.map(d => d.weight).join('/')}`
);
assert(
  v2Domains.join('|') === [
    '1.0 Network Infrastructure and Connectivity',
    '2.0 Switching and Network Access',
    '3.0 IP Routing',
    '4.0 Network Services and Security',
    '5.0 AI and Network Operations and Management'
  ].join('|'),
  `v2.0 domain names/order match Cisco, got ${v2Domains.join(' | ')}`
);

let objectiveCount = 0;
for (const domain of V2.domains) {
  assert(Array.isArray(domain.objectives) && domain.objectives.length >= 4, `${domain.id} publishes its objectives`);
  assert(domain.summary.length > 60, `${domain.id} has a study summary`);
  assert(/^https:\/\//.test(domain.studyUrl), `${domain.id} studyUrl is https`);
  assert(domain.studyLabel.length > 5, `${domain.id} studyLabel is descriptive`);
  const major = domain.id.split('.')[0]; // '1' for '1.0 Network Infrastructure ...'
  const ids = domain.objectives.map(o => o.id);
  eq(new Set(ids).size, ids.length, `${domain.id} objective ids are unique`);
  for (const objective of domain.objectives) {
    assert(objective.id.startsWith(major + '.'), `${objective.id} belongs to ${domain.id}`);
    assert(objective.text.length > 20, `${objective.id} has descriptive text`);
    objectiveCount++;
  }
}
eq(objectiveCount, 29, 'v2.0 publishes all 29 official objectives');
eq(V11.domains.reduce((s, d) => s + d.weight, 0), 100, 'v1.1 weights still sum to 100');
eq(V11.domains.length, 6, 'v1.1 blueprint still has six domains');

// ---- delta bank shape ------------------------------------------------------

assert(delta.length >= 50, `v2.0 delta bank has at least 50 questions, got ${delta.length}`);
eq(new Set(bank.map(q => q.id)).size, bank.length, 'no duplicate question ids in the merged CCNA bank');

const objectivesCovered = new Set();
for (const q of delta) {
  assert(v2Domains.indexOf(q.v2) !== -1, `${q.id} carries a v2.0 domain`);
  eq(q.v2Only, true, `${q.id} is flagged as v2.0-only`);
  assert(typeof q.objective === 'string' && q.objective.length >= 3, `${q.id} names its v2.0 objective`);
  const domain = V2.domains.find(d => d.id === q.v2);
  assert(
    domain.objectives.some(o => o.id === q.objective),
    `${q.id} objective ${q.objective} exists in ${q.v2}`
  );
  assert(Array.isArray(q.options) && q.options.length === 4, `${q.id} has four options`);
  assert(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `${q.id} answer index is valid`);
  assert(new Set(q.options).size === q.options.length, `${q.id} options are distinct`);
  assert(typeof q.because === 'string' && q.because.length > 40, `${q.id} explains the answer`);
  assert(['core', 'exam', 'expert'].indexOf(q.difficulty) !== -1, `${q.id} difficulty is known`);
  assert(typeof q.q === 'string' && q.q.length > 30, `${q.id} has a question stem`);
  objectivesCovered.add(q.objective);
}

// Every official objective except 4.6 (IPv4 ACLs, carried over from the v1.1
// bank) has a dedicated v2.0 delta question.
const expectedObjectives = V2.domains
  .flatMap(d => d.objectives.map(o => o.id))
  .filter(id => id !== '4.6');
for (const id of expectedObjectives) {
  assert(objectivesCovered.has(id), `v2.0 objective ${id} has delta questions`);
}
const aclQuestions = bank.filter(q => q.v2 === '4.0 Network Services and Security' && /ACL/i.test(`${q.topic} ${q.command} ${q.q}`));
assert(aclQuestions.length >= 2, 'objective 4.6 (ACLs) is covered by carried-over questions');

// ---- re-tagging of the original v1.1 bank ---------------------------------

const carried = bank.filter(q => !q.v2Only);
assert(delta.every(q => q.v2Only), 'every v2.0 delta question is flagged v2Only');
eq(carried.length, V11_TOTAL, 'every v1.1 CCNA question is re-tagged, not replaced');
for (const q of carried) {
  assert(v2Domains.indexOf(q.v2) !== -1, `${q.id} maps to a v2.0 domain`);
  assert(typeof q.domain === 'string' && /^[1-6]\.0 /.test(q.domain), `${q.id} keeps its v1.1 domain label`);
}
eq(carried.filter(q => q.v2Legacy).length, CCNA_V2_LEGACY_IDS.length, 'retired v1.1 objectives are flagged legacy');
for (const id of CCNA_V2_LEGACY_IDS) {
  assert(bank.some(q => q.id === id), `legacy id ${id} still exists in the bank`);
}
// Domain moves that the plain v1.1 -> v2.0 mapping cannot express.
eq(ccnaV2QuizDomain({ id: 'q-ccna-97', domain: '4.0 IP Services' }), '5.0 AI and Network Operations and Management', 'syslog questions move to operations');
eq(ccnaV2QuizDomain({ id: 'q-ccna-63', domain: '5.0 Security Fundamentals' }), '1.0 Network Infrastructure and Connectivity', 'wireless security questions move to 1.5');

// ---- weight alignment -----------------------------------------------------

const coverage = ccnaV2QuizCoverage(bank);
eq(coverage.total, bank.length, 'coverage counts every CCNA question');
for (const domain of coverage.domains) {
  assert(domain.total >= 20, `${domain.domain} has a usable question pool (${domain.total})`);
  assert(Math.abs(domain.deltaPct) <= 5, `${domain.domain} share is within 5 points of its weight (delta ${domain.deltaPct})`);
}
eq(coverage.domains.reduce((s, d) => s + d.total, 0), bank.length, 'coverage buckets add up');

// ---- version-aware engine -------------------------------------------------

const v2List = engine.listDomains('ccna', 'v2.0');
eq(v2List.length, 5, 'v2.0 domain list has five entries');
assert(v2List.map(d => d.domain).join('|') === v2Domains.join('|'), 'v2.0 domains come back in blueprint order');
assert(v2List.every(d => typeof d.weight === 'number'), 'v2.0 domains expose their exam weight');
const countBy = (questions, keyOf, keys) => keys.map(k => questions.filter(q => keyOf(q) === k).length).join('/');
eq(v2List.map(d => d.count).join('/'), countBy(bank, q => q.v2 || ccnaV2QuizDomain(q), v2Domains), 'v2.0 pool split across the five domains');
eq(v2List.reduce((s, d) => s + d.count, 0), V2_TOTAL, 'v2.0 domain counts add up to the full bank');

const v11List = engine.listDomains('ccna', 'v1.1');
eq(v11List.length, 6, 'v1.1 domain list still has six entries');
eq(v11List.map(d => d.count).join('/'), countBy(v11Bank, q => q.domain, V11.domains.map(d => d.id)), 'v1.1 pool excludes v2.0-only questions');
eq(v11List.reduce((s, d) => s + d.count, 0), V11_TOTAL, 'v1.1 domain counts add up to the v1.1 bank');
eq(engine.summarizeTrackQuizProgress({}, 'ccna', 'v1.1').total, V11_TOTAL, 'v1.1 progress total excludes the delta bank');
eq(engine.summarizeTrackQuizProgress({}, 'ccna', 'v2.0').total, V2_TOTAL, 'v2.0 progress total includes the delta bank');
eq(engine.summarizeTrackQuizProgress({}, 'ccna', 'v2.0').version, 'v2.0', 'progress summary records the version');

const versions = engine.trackVersions('ccna');
eq(versions.length, 2, 'ccna exposes both exam versions');
assert(versions[0].id === 'v1.1' && versions[1].id === 'v2.0', 'v1.1 is listed first');
eq(engine.trackVersions('ccnp-ent'), null, 'other tracks are not versioned');
eq(engine.resolveQuizVersion('ccna', 'v9'), 'v1.1', 'unknown versions fall back to v1.1');
eq(engine.versionFromProgress('ccna', { ccnaVersion: 'v2.0' }), 'v2.0', 'the saved version is honoured');

const aiDomain = '5.0 AI and Network Operations and Management';
const aiPool = engine.filterBankQuestions('ccna', { domain: aiDomain, version: 'v2.0' });
const aiExpected = bank.filter(q => (q.v2 || ccnaV2QuizDomain(q)) === aiDomain).length;
assert(aiExpected > 0, 'the v2.0 AI/operations domain has questions');
eq(aiPool.length, aiExpected, 'v2.0 AI/operations domain filter returns its pool');
assert(aiPool.every(q => engine.quizDomainOf(q, 'ccna', 'v2.0') === aiDomain), 'filtered questions all belong to the AI/operations domain');
assert(aiPool.some(q => q.v2Legacy), 'legacy syslog/SNMP questions are surfaced in the v2.0 pool');

const v11IpServices = engine.filterBankQuestions('ccna', { domain: '4.0 IP Services', version: 'v1.1' });
eq(v11IpServices.length, v11Bank.filter(q => q.domain === '4.0 IP Services').length, 'v1.1 IP Services filter returns every v1.1 IP Services question');
assert(v11IpServices.every(q => !q.v2Only), 'v1.1 IP Services filter hides v2.0-only questions');

const session = engine.buildSessionQuestions('ccna', { version: 'v2.0', domain: aiDomain, count: 'all', seed: 7 });
eq(session.length, aiExpected, 'a v2.0 domain session uses the whole domain pool');
assert(session.every(q => q.domain === aiDomain), 'session questions carry the v2.0 domain label');
assert(session.every(q => typeof q.domainV11 === 'string'), 'session questions keep the v1.1 origin domain for context');

const presented = engine.presentQuestion(session[0], 3, aiDomain);
eq(presented.domain, aiDomain, 'presented question keeps the v2.0 domain');
eq(presented.displayOptions.length, presented.options.length, 'presentation keeps every option');
assert(presented.displayOptions[presented.displayAnswer] === presented.options[presented.answer], 'presentation keeps the correct answer aligned');

const scored = engine.scoreQuizSession(session.slice(0, 5).map(q => ({ ...q, chosen: q.answer })));
assert(scored && typeof scored === 'object', 'scoring a v2.0 session returns a result');

console.log(`ccna-v2-bank.test.js PASS — ${delta.length} delta questions, ${carried.length} re-tagged, ${objectiveCount} objectives, v2.0 split ${v2List.map(d => d.count).join('/')}`);
