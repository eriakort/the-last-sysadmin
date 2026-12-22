// Cross-track project items. Pure helpers, used by the classroom UI and tests.
//
// An assignment is a project. items[] names work from any track. mission_ids
// stays as the attempt keys so existing completion math still works.
'use strict';

const TRACKS = [
  { id: 'linux', label: 'Linux' },
  { id: 'network', label: 'Network' },
  { id: 'sql', label: 'SQL' },
  { id: 'automation', label: 'Automation' },
  { id: 'aisec', label: 'AI Security' }
];

function attemptKey(track, id) {
  const raw = String(id || '').trim();
  if (!raw) return '';
  if (track === 'network') return raw.startsWith('net:') ? raw : 'net:' + raw;
  if (track === 'sql') return raw.startsWith('sql:') ? raw : 'sql:' + raw;
  if (track === 'automation') return raw.startsWith('auto:') ? raw : 'auto:' + raw;
  if (track === 'aisec') return raw.startsWith('aisec:') ? raw : 'aisec:' + raw;
  return raw;
}

function normalizeItem(item) {
  if (!item || !item.id) return null;
  const track = TRACKS.some(t => t.id === item.track) ? item.track : 'linux';
  const id = String(item.id).trim();
  const out = {
    track,
    kind: item.kind || 'mission',
    id,
    title: item.title || id,
    attemptKey: item.attemptKey || attemptKey(track, id)
  };
  if (item.group) out.group = item.group;
  return out;
}

function itemsFromLegacy(missionIds) {
  return (missionIds || []).map(id => {
    const raw = String(id);
    if (raw.startsWith('net:')) return normalizeItem({ track: 'network', kind: 'lab', id: raw.slice(4), title: raw.slice(4) });
    if (raw.startsWith('sql:')) return normalizeItem({ track: 'sql', kind: 'mission', id: raw.slice(4), title: raw.slice(4) });
    if (raw.startsWith('auto:')) return normalizeItem({ track: 'automation', kind: 'mission', id: raw.slice(5), title: raw.slice(5) });
    if (raw.startsWith('aisec:')) return normalizeItem({ track: 'aisec', kind: 'mission', id: raw.slice(6), title: raw.slice(6) });
    return normalizeItem({ track: 'linux', kind: 'mission', id: raw, title: raw });
  }).filter(Boolean);
}

function assignmentItems(assignment) {
  if (assignment && Array.isArray(assignment.items) && assignment.items.length) {
    return assignment.items.map(normalizeItem).filter(Boolean);
  }
  return itemsFromLegacy(assignment && assignment.mission_ids);
}

function attemptKeysOf(items) {
  return [...new Set(items.map(i => i.attemptKey).filter(Boolean))];
}

function completion(items, passedSet) {
  const keys = attemptKeysOf(items);
  const done = keys.filter(k => passedSet.has(k)).length;
  return { done, total: keys.length, grade: keys.length ? Math.round(done / keys.length * 100) : 0 };
}

const NETWORK_GROUPS = {
  'Network Sysadmin': 'network',
  'CCNA 200-301': 'ccna',
  'CCNA Security': 'ccna-sec',
  'CCNP Enterprise': 'ccnp-ent',
  'CCNP Security': 'ccnp-sec'
};

function networkTrack(group) { return NETWORK_GROUPS[group] || 'network'; }

function hrefFor(item) {
  const n = normalizeItem(item);
  if (!n) return '';
  const id = encodeURIComponent(n.id);
  if (n.track === 'network') {
    const track = networkTrack(n.group);
    const q = track === 'network' ? 'mission=' + id : 'track=' + encodeURIComponent(track) + '&mission=' + id;
    return 'network-trainer/index.html?' + q;
  }
  if (n.track === 'sql') return 'sql-trainer/index.html?mission=' + id;
  if (n.track === 'automation') return 'automation-trainer/index.html?mission=' + id;
  if (n.track === 'aisec') return 'ai-security-trainer/index.html?mission=' + id;
  return '/?mission=' + id;
}

function nextItem(items, passedSet) {
  const list = (items || []).filter(Boolean);
  return list.find(i => !passedSet.has(i.attemptKey)) || list[0] || null;
}

function itemLabel(item) {
  const n = normalizeItem(item);
  if (!n) return '';
  const track = TRACKS.find(t => t.id === n.track);
  return (track ? track.label : n.track) + ' · ' + (n.title || n.id);
}

// locked, done, overdue, soon (due within 48h), or open.
function dueState(assignment, done, total, now) {
  const t = now || Date.now();
  const opens = assignment && assignment.opens_at ? new Date(assignment.opens_at).getTime() : 0;
  const due = assignment && assignment.due_at ? new Date(assignment.due_at).getTime() : 0;
  if (opens && opens > t) return 'locked';
  if (total > 0 && done >= total) return 'done';
  if (due && due < t) return 'overdue';
  if (due && due - t <= 48 * 3600e3) return 'soon';
  return 'open';
}

const DUE_RANK = { overdue: 0, soon: 1, open: 2, locked: 3, done: 4 };

const api = { TRACKS, attemptKey, normalizeItem, itemsFromLegacy, assignmentItems, attemptKeysOf, completion, networkTrack, hrefFor, nextItem, itemLabel, dueState, DUE_RANK };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.ProjectItems = api;
