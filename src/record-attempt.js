// Record a catalog completion into the shared attempts table.
// Keys match ProjectItems.attemptKey so the classroom gradebook counts them.
'use strict';

const PREFIX = { network: 'net:', sql: 'sql:', automation: 'auto:', aisec: 'aisec:' };

function attemptKey(track, id) {
  const raw = String(id || '').trim();
  if (!raw) return '';
  const prefix = PREFIX[track];
  if (!prefix) return raw;
  return raw.startsWith(prefix) ? raw : prefix + raw;
}

async function record(track, id, res) {
  const key = attemptKey(track, id);
  if (!key) return { ok: false, reason: 'missing-id' };
  const gate = (typeof window !== 'undefined' && window.LSAAuthGate) || null;
  if (!gate || typeof gate.getSupabaseClient !== 'function' || typeof gate.getUser !== 'function') {
    return { ok: false, reason: 'no-auth' };
  }
  const user = gate.getUser();
  if (!user || !user.id) return { ok: false, reason: 'signed-out' };
  let sb;
  try { sb = await gate.getSupabaseClient(); } catch (e) { return { ok: false, reason: 'no-client' }; }
  if (!sb) return { ok: false, reason: 'no-client' };
  const payload = {
    user_id: user.id,
    mission_id: key,
    passed: !!(res && res.passed),
    ms: res && res.ms != null ? res.ms : null,
    hints: (res && res.hints) || 0,
    updated_at: new Date().toISOString()
  };
  try {
    const { error } = await sb.from('attempts').upsert(payload, { onConflict: 'user_id,mission_id' });
    return error ? { ok: false, reason: error.message } : { ok: true, key };
  } catch (e) {
    return { ok: false, reason: e && e.message };
  }
}

const api = { attemptKey, record };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.LSARecordAttempt = api;
