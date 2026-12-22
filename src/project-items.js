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
  return {
    track,
    kind: item.kind || 'mission',
    id,
    title: item.title || id,
    attemptKey: item.attemptKey || attemptKey(track, id)
  };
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

const api = { TRACKS, attemptKey, normalizeItem, itemsFromLegacy, assignmentItems, attemptKeysOf, completion };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.ProjectItems = api;
