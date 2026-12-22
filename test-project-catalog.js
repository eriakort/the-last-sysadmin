// Catalog and project-item helpers.
'use strict';

const assert = require('assert');
const { TRACKS, attemptKey, normalizeItem, itemsFromLegacy, assignmentItems, attemptKeysOf, completion, hrefFor, nextItem, itemLabel, dueState } = require('./src/project-items');
const { buildCatalog } = require('./tools/build-project-catalog');

let failed = 0;
const ok = m => console.log('  ✓ ' + m);
const fail = m => { console.error('  ✗ ' + m); failed++; };

assert.strictEqual(attemptKey('linux', 'bearings'), 'bearings');
assert.strictEqual(attemptKey('network', 'first-contact'), 'net:first-contact');
assert.strictEqual(attemptKey('network', 'net:already'), 'net:already');
assert.strictEqual(attemptKey('sql', 'pg-first-look'), 'sql:pg-first-look');
assert.strictEqual(attemptKey('automation', 'au-json'), 'auto:au-json');
assert.strictEqual(attemptKey('aisec', 'tel-schema'), 'aisec:tel-schema');
ok('attempt keys keep Linux bare and prefix the other tracks');

const legacy = itemsFromLegacy(['bearings', 'net:first-contact', 'sql:pg-first-look']);
assert.deepStrictEqual(legacy.map(i => i.track), ['linux', 'network', 'sql']);
assert.strictEqual(legacy[1].id, 'first-contact');
ok('legacy mission ids become typed items');

const mixed = assignmentItems({
  items: [{ track: 'linux', id: 'bearings', title: 'Get your bearings' }, { track: 'sql', id: 'pg-first-look', title: 'Where is the data?' }],
  mission_ids: ['ignored']
});
assert.strictEqual(mixed.length, 2);
assert.deepStrictEqual(attemptKeysOf(mixed), ['bearings', 'sql:pg-first-look']);
const grade = completion(mixed, new Set(['bearings']));
assert.deepStrictEqual(grade, { done: 1, total: 2, grade: 50 });
ok('completion counts passing attempt keys');

assert.strictEqual(assignmentItems({ mission_ids: ['handover'] })[0].track, 'linux');
ok('assignments without items fall back to mission_ids');

const bad = normalizeItem({ track: 'nope', id: 'x' });
assert.strictEqual(bad.track, 'linux');
ok('unknown tracks fall back to linux');

const catalog = buildCatalog();
assert.strictEqual(catalog.tracks.length, TRACKS.length);
for (const t of TRACKS) {
  const found = catalog.tracks.find(x => x.id === t.id);
  assert.ok(found && found.items.length > 0, t.id + ' catalog is empty');
}
const linux = catalog.tracks.find(t => t.id === 'linux').items;
assert.ok(linux.some(i => i.id === 'bearings' && i.attemptKey === 'bearings'));
const network = catalog.tracks.find(t => t.id === 'network').items;
assert.ok(network.some(i => i.id === 'first-contact'));
assert.ok(network.some(i => i.id === 'ccna-subnet-basics'));
ok('catalog covers every track, including Linux and CCNA labs (' + catalog.tracks.reduce((s, t) => s + t.items.length, 0) + ' items)');

assert.strictEqual(hrefFor({ track: 'linux', id: 'bearings' }), '/?mission=bearings');
assert.strictEqual(hrefFor({ track: 'network', id: 'first-contact', group: 'Network Sysadmin' }), 'network-trainer/index.html?mission=first-contact');
assert.strictEqual(hrefFor({ track: 'network', id: 'ccna-subnet-basics', group: 'CCNA 200-301' }), 'network-trainer/index.html?track=ccna&mission=ccna-subnet-basics');
assert.strictEqual(hrefFor({ track: 'sql', id: 'pg-first-look' }), 'sql-trainer/index.html?mission=pg-first-look');
assert.strictEqual(hrefFor({ track: 'automation', id: 'au-json' }), 'automation-trainer/index.html?mission=au-json');
assert.strictEqual(hrefFor({ track: 'aisec', id: 'tel-schema' }), 'ai-security-trainer/index.html?mission=tel-schema');
ok('each item deep-links into its track');

const nxt = nextItem(mixed, new Set(['bearings']));
assert.strictEqual(nxt.id, 'pg-first-look');
assert.strictEqual(nextItem(mixed, new Set(['bearings', 'sql:pg-first-look'])).id, 'bearings');
ok('next item is the first unfinished, or the first when all are done');

assert.strictEqual(itemLabel({ track: 'network', id: 'first-contact', title: 'First contact' }), 'Network · First contact');
assert.strictEqual(itemLabel({ track: 'linux', id: 'bearings', title: 'Get your bearings' }), 'Linux · Get your bearings');
ok('item labels name the track and the title');

const now = Date.parse('2026-12-22T12:00:00Z');
assert.strictEqual(dueState({ opens_at: '2026-12-23T00:00:00Z' }, 0, 2, now), 'locked');
assert.strictEqual(dueState({ due_at: '2026-12-21T00:00:00Z' }, 1, 2, now), 'overdue');
assert.strictEqual(dueState({ due_at: '2026-12-23T00:00:00Z' }, 0, 2, now), 'soon');
assert.strictEqual(dueState({ due_at: '2026-12-21T00:00:00Z' }, 2, 2, now), 'done');
assert.strictEqual(dueState({ due_at: '2027-01-15T00:00:00Z' }, 0, 2, now), 'open');
ok('due state is locked, done, overdue, soon, or open');

if (failed) { console.error('\n' + failed + ' failed'); process.exit(1); }
console.log('\nProject catalog tests passed.');
