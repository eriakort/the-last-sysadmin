(function (global) {
  'use strict';
  global.createTrackProgressStore = function (trackId, getChapters) {
    const ACTIVE_TRACK_ID = trackId;
    const chapters = getChapters();
    const TRACK_KEYS = { ccna: 'nettrainer-ccna', 'ccna-sec': 'nettrainer-ccna-sec', 'ccnp-ent': 'nettrainer-ccnp-ent', 'ccnp-sec': 'nettrainer-ccnp-sec' };
    const trackKey = TRACK_KEYS[ACTIVE_TRACK_ID] || 'nettrainer-network';
function loadProg() {
  const key = trackKey;
  try {
    const legacy = JSON.parse(localStorage.getItem('nettrainer') || '{}');
    // Preserve pre-split CCNA completions before the Network Sysadmin compatibility
    // mirror is rewritten with network-only progress.
    if (ACTIVE_TRACK_ID === 'network' && !localStorage.getItem('nettrainer-ccna')) {
      const ccnaDone = Object.fromEntries(Object.entries(legacy.done || {}).filter(([id, value]) => id.startsWith('ccna-') && value));
      const ccnaTickets = Object.fromEntries(Object.entries(legacy.tickets || {}).filter(([id]) => id.startsWith('CCNA-')));
      localStorage.setItem('nettrainer-ccna', JSON.stringify({ done: ccnaDone, xp: Object.keys(ccnaDone).length * 100, theme: legacy.theme || '', journal: [], configArchives: [], tickets: ccnaTickets, changes: [], designAcademy: {}, automationWorkshop: {}, changeSequence: 0 }));
    }
    const raw = localStorage.getItem(key);
    let p;
    if (raw) p = JSON.parse(raw);
    else if (ACTIVE_TRACK_ID === 'ccna') {
      const ids = new Set(chapters.map(m => m.id));
      const done = Object.fromEntries(Object.entries(legacy.done || {}).filter(([id, value]) => ids.has(id) && value));
      const ticketIds = new Set(chapters.map((m, i) => (m.ticket && m.ticket.id) || ('NET-' + String(i + 1).padStart(4, '0'))));
      p = { done, xp: Object.keys(done).length * 100, theme: legacy.theme || '', journal: [], configArchives: [], tickets: Object.fromEntries(Object.entries(legacy.tickets || {}).filter(([id]) => ticketIds.has(id))), changes: [], designAcademy: {}, automationWorkshop: {}, changeSequence: 0 };
    } else if (TRACK_KEYS[ACTIVE_TRACK_ID]) {
      p = { done: {}, xp: 0, theme: legacy.theme || '', journal: [], configArchives: [], tickets: {}, changes: [], designAcademy: {}, automationWorkshop: {}, changeSequence: 0 };
    } else p = legacy;

    if (ACTIVE_TRACK_ID === 'network') {
      // Keep the legacy key as a network-only compatibility mirror for Linux
      // integrated learning and older classroom/browser workflows.
      const ids = new Set(chapters.map(m => m.id));
      const done = Object.fromEntries(Object.entries(legacy.done || {}).filter(([id, value]) => ids.has(id) && value));
      const ticketIds = new Set(chapters.map((m, i) => (m.ticket && m.ticket.id) || ('NET-' + String(i + 1).padStart(4, '0'))));
      const tickets = Object.fromEntries(Object.entries(legacy.tickets || {}).filter(([id]) => ticketIds.has(id)));
      const legacyJournal = Array.isArray(legacy.journal) ? legacy.journal : [];
      const currentJournal = Array.isArray(p.journal) ? p.journal : [];
      p = {
        ...p,
        done: { ...p.done, ...done },
        xp: Math.max(Number(p.xp) || 0, Math.max(0, (Number(legacy.xp) || 0) - Object.entries(legacy.done || {}).filter(([id, value]) => id.startsWith('ccna-') && value).length * 100)),
        journal: legacyJournal.length >= currentJournal.length ? legacyJournal : currentJournal,
        tickets: { ...tickets, ...(p.tickets || {}) }
      };
    }
    return { done: p.done || {}, xp: p.xp || 0, theme: p.theme || '', journal: Array.isArray(p.journal) ? p.journal : [], configArchives: Array.isArray(p.configArchives) ? p.configArchives : [], tickets: p.tickets && typeof p.tickets === 'object' ? p.tickets : {}, changes: Array.isArray(p.changes) ? p.changes : [], designAcademy: p.designAcademy && typeof p.designAcademy === 'object' ? p.designAcademy : {}, automationWorkshop: p.automationWorkshop && typeof p.automationWorkshop === 'object' ? p.automationWorkshop : {}, changeSequence: Number(p.changeSequence) || 0, ccnaVersion: p.ccnaVersion === 'v2.0' ? 'v2.0' : 'v1.1', ccnaDrills: p.ccnaDrills && typeof p.ccnaDrills === 'object' ? p.ccnaDrills : {}, examVersion: typeof p.examVersion === 'string' ? p.examVersion : '', examDrills: p.examDrills && typeof p.examDrills === 'object' ? p.examDrills : {} };
  } catch (e) { return { done: {}, xp: 0, theme: '', journal: [], tickets: {}, ccnaVersion: 'v1.1', ccnaDrills: {}, examVersion: '', examDrills: {} }; }
}
function saveProg(progress) {
  try {
    const serialized = JSON.stringify(progress);
    localStorage.setItem(trackKey, serialized);
    if (ACTIVE_TRACK_ID === 'network') localStorage.setItem('nettrainer', serialized);
  } catch (e) {}
}
    return { load: loadProg, save: saveProg };
  };
})(window);
