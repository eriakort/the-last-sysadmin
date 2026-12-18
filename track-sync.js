/* Unified Progress Backup (Export/Import JSON) and Supabase Cloud Sync
 * for the SQL Sysadmin, Automation Sysadmin and AI Security Sysadmin workspaces.
 * Shares authentication and configuration with the Linux and Network workspaces.
 */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://yhzefqoplunmseuwcwku.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InloemVmcW9wbHVubXNldXdjd2t1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyNDM0NTQsImV4cCI6MjEwODgxOTQ1NH0.5CWs0AtbFtrAYOYiPjgKfvWivAMPeXGXSzOblZMCS3c';
  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
  const ENV_SCRUB_KEYS = new Set([
    'MERAKI_DASHBOARD_API_KEY',
    'WEBEX_TOKEN',
    'DNA_CENTER_TOKEN',
    'ISE_PASSWORD',
    'NSO_PASSWORD',
    'GITHUB_TOKEN'
  ]);
  const BANNED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

  function stripProto(val, depth) {
    if (depth > 25) return null;
    if (val === null || typeof val === 'string' || typeof val === 'boolean') return val;
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    if (Array.isArray(val)) return val.slice(0, 500).map((item) => stripProto(item, depth + 1));
    if (typeof val === 'object') {
      const out = {};
      for (const k of Object.keys(val)) {
        if (BANNED_KEYS.has(k)) continue;
        const cleaned = stripProto(val[k], depth + 1);
        if (cleaned !== undefined) out[k] = cleaned;
      }
      return out;
    }
    return null;
  }

  function scrubWorkEnv(workMap) {
    if (!isPlainObject(workMap)) return {};
    const out = {};
    for (const mId of Object.keys(workMap)) {
      if (BANNED_KEYS.has(mId)) continue;
      const entry = workMap[mId];
      if (!isPlainObject(entry)) continue;
      const copy = stripProto(entry, 0);
      if (copy && isPlainObject(copy.env)) {
        for (const key of Object.keys(copy.env)) {
          if (ENV_SCRUB_KEYS.has(key)) delete copy.env[key];
        }
      }
      out[mId] = copy;
    }
    return out;
  }

  function normalizeRecall(raw) {
    const out = { cards: {} };
    const src = raw && isPlainObject(raw.cards) ? raw.cards : {};
    for (const k of Object.keys(src)) {
      if (BANNED_KEYS.has(k)) continue;
      const c = src[k];
      if (!isPlainObject(c)) continue;
      out.cards[k] = {
        stage: Number.isFinite(Number(c.stage)) ? Math.max(0, Math.min(10, Math.floor(Number(c.stage)))) : 0,
        dueAt: Number.isFinite(Number(c.dueAt)) ? Number(c.dueAt) : 0,
        lastReviewedAt: Number.isFinite(Number(c.lastReviewedAt)) ? Number(c.lastReviewedAt) : 0,
        lapses: Number.isFinite(Number(c.lapses)) ? Math.max(0, Math.floor(Number(c.lapses))) : 0,
        streak: Number.isFinite(Number(c.streak)) ? Math.max(0, Math.floor(Number(c.streak))) : 0
      };
    }
    return out;
  }

  function normalizeTimes(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const k of Object.keys(raw)) {
      if (BANNED_KEYS.has(k)) continue;
      const v = raw[k];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = v;
      } else if (isPlainObject(v) && Number.isFinite(Number(v.ms)) && Number(v.ms) >= 0) {
        out[k] = { ms: Number(v.ms) };
        if (Number.isFinite(Number(v.hints))) out[k].hints = Math.max(0, Math.floor(Number(v.hints)));
      }
    }
    return out;
  }

  function normalizeSolved(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const k of Object.keys(raw)) {
      if (!BANNED_KEYS.has(k) && raw[k] === true) out[k] = true;
    }
    return out;
  }

  function normalizeDiagnosed(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const k of Object.keys(raw)) {
      if (BANNED_KEYS.has(k)) continue;
      if (raw[k] === 'right' || raw[k] === 'wrong' || raw[k] === 'tried') out[k] = raw[k];
    }
    return out;
  }

  function normalizeQuizHistory(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      if (!isPlainObject(item)) continue;
      const cleaned = stripProto(item, 0);
      const key = JSON.stringify([cleaned.at || '', cleaned.topic || cleaned.mode || '', cleaned.score || 0, cleaned.total || 0]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
    return out.slice(-50);
  }

  // ---------- AI Security Sysadmin ----------
  const AISEC_SEED = /^SNTL-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  const AISEC_FILE = /^[A-Za-z0-9_-]{1,40}\.(py|txt|json)$/;
  const MISSION_ID = /^[a-z0-9-]{1,60}$/;
  function normalizeAisecLists(raw, item) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const k of Object.keys(raw)) {
      if (BANNED_KEYS.has(k) || !MISSION_ID.test(k) || !Array.isArray(raw[k])) continue;
      out[k] = raw[k].slice(0, 10).map(item);
    }
    return out;
  }
  function normalizeAisecFiles(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    let n = 0;
    for (const k of Object.keys(raw)) {
      if (n >= 60 || !AISEC_FILE.test(k) || typeof raw[k] !== 'string' || raw[k].length > 200000) continue;
      out[k] = raw[k];
      n++;
    }
    return out;
  }
  function mergeAisecHistory(first, second) {
    const out = [];
    for (const q of [...first, ...second]) if (!out.includes(q)) out.push(q);
    return out.slice(0, 20);
  }

  // Exam practice results (Automation and AI Security): best score per domain, the last
  // session, missed question IDs and recent sessions.
  function normalizeQuiz(rawQuiz) {
    const rq = isPlainObject(rawQuiz) ? rawQuiz : {};
    const best = {};
    if (isPlainObject(rq.best)) {
      for (const d of Object.keys(rq.best)) {
        const n = Number(rq.best[d]);
        if (!BANNED_KEYS.has(d) && Number.isFinite(n)) best[d] = Math.max(0, Math.min(100, Math.round(n)));
      }
    }
    return {
      best,
      last: isPlainObject(rq.last) ? stripProto(rq.last, 0) : null,
      missed: Array.isArray(rq.missed) ? rq.missed.filter((x) => typeof x === 'string' && x.length < 120).slice(0, 600) : [],
      history: normalizeQuizHistory(rq.history)
    };
  }

  function mergeQuiz(local, incoming, preferred, other) {
    const best = {};
    for (const d of new Set([...Object.keys(local.best), ...Object.keys(incoming.best)])) {
      best[d] = Math.max(Number(local.best[d]) || 0, Number(incoming.best[d]) || 0);
    }
    return {
      best,
      last: preferred.last || other.last || null,
      missed: preferred.missed.slice(),
      history: normalizeQuizHistory([...(local.history || []), ...(incoming.history || [])])
    };
  }

  function normalizeTrackState(track, rawInput) {
    const raw = isPlainObject(rawInput) ? stripProto(rawInput, 0) : {};
    const base = {
      solved: normalizeSolved(raw.solved),
      diagnosed: normalizeDiagnosed(raw.diagnosed),
      requireDiagnose: Boolean(raw.requireDiagnose),
      recall: normalizeRecall(raw.recall),
      current: typeof raw.current === 'string' && raw.current.length < 120 ? raw.current : null,
      timer: Boolean(raw.timer),
      times: normalizeTimes(raw.times),
      syncUpdatedAt: typeof raw.syncUpdatedAt === 'string' ? raw.syncUpdatedAt : null
    };
    if (track === 'sql') {
      base.engine = raw.engine === 'mssql' ? 'mssql' : 'postgres';
      base.quizHistory = normalizeQuizHistory(raw.quizHistory);
      return base;
    }
    if (track === 'automation') {
      base.answers = isPlainObject(raw.answers) ? raw.answers : {};
      base.work = scrubWorkEnv(raw.work);
      base.sandbox = {
        preset: raw.sandbox && typeof raw.sandbox.preset === 'string' ? raw.sandbox.preset : null,
        work: raw.sandbox ? scrubWorkEnv(raw.sandbox.work) : {}
      };
      base.quiz = normalizeQuiz(raw.quiz);
      return base;
    }
    if (track === 'aisec') {
      // One lab ID per account. seedSetAt (ms) is set when the learner asks for a new lab;
      // a lab a device made by itself has 0, so the account's lab wins over it.
      base.seed = typeof raw.seed === 'string' && AISEC_SEED.test(raw.seed) ? raw.seed : null;
      base.seedSetAt = Number.isFinite(Number(raw.seedSetAt)) && Number(raw.seedSetAt) > 0 ? Number(raw.seedSetAt) : 0;
      base.peeked = normalizeSolved(raw.peeked);
      base.flags = normalizeAisecLists(raw.flags, (x) => (typeof x === 'string' ? x.slice(0, 200) : ''));
      base.choices = normalizeAisecLists(raw.choices, (x) => (Number.isInteger(x) && x >= 0 && x < 10 ? x : null));
      base.files = normalizeAisecFiles(raw.files);
      base.history = Array.isArray(raw.history) ? raw.history.filter((q) => typeof q === 'string' && q.length <= 4000).slice(0, 20) : [];
      base.query = typeof raw.query === 'string' ? raw.query.slice(0, 20000) : '';
      base.pane = ['search', 'python', 'files'].includes(raw.pane) ? raw.pane : 'search';
      base.openFile = typeof raw.openFile === 'string' && AISEC_FILE.test(raw.openFile) ? raw.openFile : null;
      base.quiz = normalizeQuiz(raw.quiz);
      return base;
    }
    throw new Error('Unsupported track: ' + track);
  }

  function buildBackupPayload(track, state) {
    if (track !== 'sql' && track !== 'automation' && track !== 'aisec') throw new Error('Unsupported track');
    return {
      app: 'the-last-sysadmin',
      schemaVersion: 1,
      track,
      exportedAt: new Date().toISOString(),
      data: normalizeTrackState(track, state)
    };
  }

  function parseBackupJson(rawText, expectedTrack) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'Backup file is empty.' };
    }
    if (rawText.length > MAX_IMPORT_BYTES) {
      return { ok: false, error: 'Backup file is too large (maximum 5 MB).' };
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_) {
      return { ok: false, error: 'Selected file is not valid JSON.' };
    }
    if (!isPlainObject(parsed)) {
      return { ok: false, error: 'Backup JSON must contain an object.' };
    }
    if (parsed.app && parsed.app !== 'the-last-sysadmin') {
      return { ok: false, error: 'This JSON file is not a The Last Sysadmin backup.' };
    }
    if (!parsed.track) {
      return { ok: false, error: 'Backup metadata is missing the track identifier.' };
    }
    if (parsed.track !== expectedTrack) {
      const labels = { sql: 'SQL Sysadmin', automation: 'Automation Sysadmin', aisec: 'AI Security Sysadmin', linux: 'Linux Sysadmin', network: 'Network Sysadmin' };
      return {
        ok: false,
        error: 'This backup belongs to ' + (labels[parsed.track] || parsed.track) + ', not ' + (labels[expectedTrack] || expectedTrack) + '.'
      };
    }
    // AI Security's first exports (before cloud sync) wrote { track: 'aisec', state } with solved times.
    if (!isPlainObject(parsed.data) && expectedTrack === 'aisec' && isPlainObject(parsed.state)) {
      const st = parsed.state;
      const solved = {};
      if (isPlainObject(st.solved)) for (const k of Object.keys(st.solved)) if (st.solved[k]) solved[k] = true;
      parsed.data = Object.assign({}, st, { solved });
      if (!parsed.exportedAt && typeof parsed.exported === 'string') parsed.exportedAt = parsed.exported;
    }
    if (!isPlainObject(parsed.data)) {
      return { ok: false, error: 'Backup file is missing progress data.' };
    }
    return {
      ok: true,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
      data: normalizeTrackState(expectedTrack, parsed.data)
    };
  }

  const timeMs = (v) => (typeof v === 'number' ? v : (v && Number.isFinite(v.ms) ? v.ms : null));

  function mergeTrackStates(track, localRaw, incomingRaw, mode = 'merge') {
    const local = normalizeTrackState(track, localRaw);
    const incoming = normalizeTrackState(track, incomingRaw);
    if (mode === 'replace') {
      incoming.syncUpdatedAt = new Date().toISOString();
      return incoming;
    }

    const localTs = Date.parse(local.syncUpdatedAt || '') || 0;
    const incomingTs = Date.parse(incoming.syncUpdatedAt || '') || 0;
    const preferred = incomingTs >= localTs ? incoming : local;
    const other = incomingTs >= localTs ? local : incoming;

    const solved = { ...local.solved, ...incoming.solved };
    const diagnosed = {};
    for (const k of new Set([...Object.keys(local.diagnosed), ...Object.keys(incoming.diagnosed)])) {
      diagnosed[k] = (local.diagnosed[k] === 'right' || incoming.diagnosed[k] === 'right')
        ? 'right'
        : (incoming.diagnosed[k] || local.diagnosed[k]);
    }

    const times = {};
    for (const k of new Set([...Object.keys(local.times), ...Object.keys(incoming.times)])) {
      const a = local.times[k];
      const b = incoming.times[k];
      if (!a) { times[k] = b; continue; }
      if (!b) { times[k] = a; continue; }
      const msA = timeMs(a);
      const msB = timeMs(b);
      if (msA != null && msB != null) times[k] = msB < msA ? b : a;
      else times[k] = preferred.times[k] || a;
    }

    const cards = {};
    for (const k of new Set([...Object.keys(local.recall.cards), ...Object.keys(incoming.recall.cards)])) {
      const a = local.recall.cards[k];
      const b = incoming.recall.cards[k];
      if (!a) { cards[k] = b; continue; }
      if (!b) { cards[k] = a; continue; }
      const win = (b.lastReviewedAt > a.lastReviewedAt) || (b.lastReviewedAt === a.lastReviewedAt && b.stage >= a.stage)
        ? b
        : (a.lastReviewedAt === b.lastReviewedAt && b.stage > a.stage ? b : a);
      cards[k] = {
        stage: Math.max(a.stage, b.stage, win.stage),
        dueAt: win.dueAt,
        lastReviewedAt: Math.max(a.lastReviewedAt, b.lastReviewedAt),
        lapses: Math.max(a.lapses, b.lapses),
        streak: win.streak
      };
    }

    const out = {
      solved,
      diagnosed,
      requireDiagnose: local.requireDiagnose,
      recall: { cards },
      current: preferred.current || other.current || null,
      timer: local.timer,
      times,
      syncUpdatedAt: new Date(Math.max(localTs, incomingTs, Date.now())).toISOString()
    };

    if (track === 'sql') {
      out.engine = preferred.engine || local.engine || 'postgres';
      out.quizHistory = normalizeQuizHistory([...(local.quizHistory || []), ...(incoming.quizHistory || [])]);
      return out;
    }

    if (track === 'aisec') {
      // The lab with the later deliberate choice wins; on a tie the incoming side (the
      // server's answer, or the imported file) wins, matching merge_track_progress.
      const seedWinner = incoming.seed && (!local.seed || incoming.seedSetAt >= local.seedSetAt) ? incoming : (local.seed ? local : incoming);
      out.seed = seedWinner.seed;
      out.seedSetAt = seedWinner.seedSetAt;
      out.peeked = { ...local.peeked, ...incoming.peeked };
      // Typed answers belong to a lab: if the labs differ, keep the winning lab's only.
      out.flags = local.seed && incoming.seed && local.seed !== incoming.seed
        ? { ...seedWinner.flags }
        : { ...other.flags, ...preferred.flags };
      out.choices = { ...other.choices, ...preferred.choices };
      out.files = { ...other.files, ...preferred.files };
      out.history = mergeAisecHistory(preferred.history, other.history);
      out.query = preferred.query;
      out.pane = preferred.pane;
      out.openFile = preferred.openFile || other.openFile || null;
      out.quiz = mergeQuiz(local.quiz, incoming.quiz, preferred.quiz, other.quiz);
      return out;
    }

    // Automation
    out.answers = { ...(other.answers || {}), ...(preferred.answers || {}) };
    out.work = { ...(other.work || {}), ...(preferred.work || {}) };
    out.sandbox = {
      preset: preferred.sandbox.preset || other.sandbox.preset || null,
      work: { ...(other.sandbox.work || {}), ...(preferred.sandbox.work || {}) }
    };
    out.quiz = mergeQuiz(local.quiz, incoming.quiz, preferred.quiz, other.quiz);
    return out;
  }

  function summarizeTrack(track, state) {
    const s = normalizeTrackState(track, state);
    const solved = Object.keys(s.solved).length;
    const diagnosed = Object.values(s.diagnosed).filter((v) => v === 'right').length;
    const recallCards = Object.keys(s.recall.cards).length;
    const mockExams = track === 'sql' ? s.quizHistory.length : s.quiz ? s.quiz.history.length : 0;
    const workFiles = track === 'automation' ? Object.keys(s.work).length : track === 'aisec' ? Object.keys(s.files).length : 0;
    return { solved, diagnosed, recallCards, mockExams, workFiles, seed: track === 'aisec' ? s.seed : null };
  }

  // ---------- Shared Supabase configuration & session ----------
  function supaConfig() {
    let url = SUPABASE_URL;
    let key = SUPABASE_ANON_KEY;
    try {
      url = localStorage.getItem('lsa-sb-url') || url;
      key = localStorage.getItem('lsa-sb-key') || key;
    } catch (_) {}
    url = String(url || '').trim();
    key = String(key || '').trim();
    return url && key ? { url, key } : null;
  }

  let supaLoading = null;
  function loadSupabase() {
    if (global.supabase && global.supabase.createClient) return Promise.resolve();
    if (supaLoading) return supaLoading;
    supaLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0';
      s.onload = res;
      s.onerror = () => { supaLoading = null; rej(new Error('Could not load Supabase client library.')); };
      document.head.appendChild(s);
    });
    return supaLoading;
  }

  function createClient(opts) {
    const track = opts.track;
    const getState = opts.getState;
    const applyState = opts.applyState;
    const onAuthChange = opts.onAuthChange || (() => {});

    let sb = null;
    let authUser = null;
    let lastSyncedAt = null;
    let lastStatus = '';
    let pushTimer = null;
    let pushInFlight = false;
    let pushRequested = false;

    async function getSB() {
      const cfg = supaConfig();
      if (!cfg) return null;
      if (sb) return sb;
      try { await loadSupabase(); } catch (_) { return null; }
      if (!(global.supabase && global.supabase.createClient)) return null;
      sb = global.supabase.createClient(cfg.url, cfg.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      return sb;
    }

    async function init() {
      if (typeof window !== 'undefined') {
        window.addEventListener('lsa:auth-changed', (ev) => {
          const next = ev && ev.detail ? ev.detail.user : null;
          const prevId = authUser && authUser.id;
          authUser = next || null;
          onAuthChange(authUser);
          if (authUser && authUser.id !== prevId) pullAndMerge().catch(() => {});
        });
      }
      const client = await getSB();
      if (!client) return null;
      try {
        const { data } = await client.auth.getSession();
        authUser = data && data.session ? data.session.user : null;
      } catch (_) {}
      try {
        client.auth.onAuthStateChange((_ev, session) => {
          const prevId = authUser && authUser.id;
          authUser = session ? session.user : null;
          onAuthChange(authUser);
          if (authUser && authUser.id !== prevId) pullAndMerge().catch(() => {});
        });
      } catch (_) {}
      if (authUser) pullAndMerge().catch(() => {});
      return authUser;
    }

    async function pullAndMerge() {
      const client = await getSB();
      if (!client || !authUser) return { ok: false, error: 'Sign in first to sync across devices.' };
      try {
        const { data: row, error } = await client
          .from('track_progress')
          .select('data,updated_at')
          .eq('user_id', authUser.id)
          .eq('track', track)
          .maybeSingle();
        if (error) {
          lastStatus = error.message || 'Cloud sync unavailable on this project.';
          return { ok: false, error: lastStatus };
        }
        const localBefore = normalizeTrackState(track, getState());
        if (row && isPlainObject(row.data)) {
          const merged = mergeTrackStates(track, localBefore, row.data, 'merge');
          const changed = JSON.stringify(merged) !== JSON.stringify(localBefore);
          lastSyncedAt = new Date().toISOString();
          lastStatus = 'Synced with cloud (' + new Date(lastSyncedAt).toLocaleTimeString() + ').';
          if (changed) {
            applyState(merged, { source: 'cloud' });
          } else {
            await pushNow();
          }
          return { ok: true, changed, status: lastStatus };
        }
        return await pushNow();
      } catch (e) {
        lastStatus = e && e.message ? e.message : 'Cloud sync failed.';
        return { ok: false, error: lastStatus };
      }
    }

    async function pushNow() {
      const client = await getSB();
      if (!client || !authUser) return { ok: false, error: 'Not signed in.' };
      if (pushInFlight) { pushRequested = true; return { ok: true, queued: true }; }
      pushInFlight = true;
      try {
        do {
          pushRequested = false;
          const snap = normalizeTrackState(track, getState());
          snap.syncUpdatedAt = new Date().toISOString();
          const beforeStr = JSON.stringify(snap);
          const { data, error } = await client.rpc('merge_track_progress', { p_track: track, p_data: snap });
          if (error) throw error;
          if (isPlainObject(data)) {
            const currentNow = normalizeTrackState(track, getState());
            const changedLocally = JSON.stringify(currentNow) !== beforeStr;
            const merged = mergeTrackStates(track, currentNow, data, 'merge');
            if (JSON.stringify(merged) !== JSON.stringify(currentNow)) {
              applyState(merged, { source: 'cloud-silent' });
            }
            if (changedLocally) pushRequested = true;
          }
          lastSyncedAt = new Date().toISOString();
          lastStatus = 'Synced with cloud (' + new Date(lastSyncedAt).toLocaleTimeString() + ').';
        } while (pushRequested);
        return { ok: true, status: lastStatus };
      } catch (e) {
        lastStatus = e && e.message ? e.message : 'Cloud upload queued locally.';
        return { ok: false, error: lastStatus };
      } finally {
        pushInFlight = false;
        if (pushRequested) pushSoon();
      }
    }

    function pushSoon() {
      if (!authUser) return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { pushNow().catch(() => {}); }, 1500);
    }

    async function signInPassword(email, password, isSignup) {
      const cleanEmail = String(email || '').trim();
      const pass = String(password || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) return { ok: false, error: 'Enter a valid email address.' };
      if (pass.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
      try { localStorage.setItem('lsa-auth-email', cleanEmail); } catch (_) {}
      const client = await getSB();
      if (!client) return { ok: false, error: 'Not connected to Supabase.' };
      try {
        const res = isSignup
          ? await client.auth.signUp({ email: cleanEmail, password: pass, options: { emailRedirectTo: location.href.split('#')[0] } })
          : await client.auth.signInWithPassword({ email: cleanEmail, password: pass });
        if (res.error) return { ok: false, error: res.error.message || 'Authentication failed.' };
        authUser = res.data && res.data.user ? res.data.user : authUser;
        if (typeof window !== 'undefined' && window.LSAAuthGate && typeof window.LSAAuthGate.refreshSession === 'function') {
          await window.LSAAuthGate.refreshSession('track-sync');
        }
        if (authUser && !isSignup) await pullAndMerge();
        onAuthChange(authUser);
        return { ok: true, isSignup, email: cleanEmail };
      } catch (e) {
        return { ok: false, error: (e && e.message) || 'Authentication failed.' };
      }
    }

    async function sendMagicLink(email) {
      const cleanEmail = String(email || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) return { ok: false, error: 'Enter a valid email address.' };
      try { localStorage.setItem('lsa-auth-email', cleanEmail); } catch (_) {}
      const client = await getSB();
      if (!client) return { ok: false, error: 'Not connected to Supabase.' };
      try {
        const res = await client.auth.signInWithOtp({ email: cleanEmail, options: { emailRedirectTo: location.href.split('#')[0] } });
        if (res.error) return { ok: false, error: res.error.message || 'Could not send link.' };
        return { ok: true, email: cleanEmail };
      } catch (e) {
        return { ok: false, error: (e && e.message) || 'Could not send link.' };
      }
    }

    async function signOut() {
      try {
        if (typeof window !== 'undefined' && window.LSAAuthGate && typeof window.LSAAuthGate.signOut === 'function') {
          await window.LSAAuthGate.signOut();
        } else {
          const client = await getSB();
          if (client) {
            try { await client.auth.signOut(); } catch (_) {}
          }
        }
      } finally {
        authUser = null;
        lastStatus = 'Signed out.';
        onAuthChange(null);
      }
    }

    function saveCustomConfig(url, key) {
      const u = String(url || '').trim();
      const k = String(key || '').trim();
      if (!/^https:\/\/[a-z0-9.-]+\.supabase\.(co|in|net)(\/.*)?$/i.test(u) || k.length < 20) {
        return { ok: false, error: 'Enter a valid https://….supabase.co URL and anon key.' };
      }
      try {
        localStorage.setItem('lsa-sb-url', u);
        localStorage.setItem('lsa-sb-key', k);
      } catch (_) {}
      sb = null;
      return { ok: true };
    }

    return {
      init,
      pullAndMerge,
      pushNow,
      pushSoon,
      signInPassword,
      sendMagicLink,
      signOut,
      saveCustomConfig,
      isSignedIn: () => Boolean(authUser),
      getUser: () => authUser,
      getLastStatus: () => lastStatus,
      hasConfig: () => Boolean(supaConfig())
    };
  }

  function renderBackupSyncModal(opts) {
    const {
      track,
      label,
      getState,
      applyState,
      client,
      openDialog,
      closeDialog,
      esc
    } = opts;

    const render = (flash) => {
      const state = getState();
      const sum = summarizeTrack(track, state);
      const user = client ? client.getUser() : null;
      const cfg = supaConfig() || { url: '', key: '' };
      let savedEmail = '';
      try { savedEmail = localStorage.getItem('lsa-auth-email') || ''; } catch (_) {}

      const statsLine = track === 'sql'
        ? `${sum.solved} solved missions · ${sum.diagnosed} diagnose checks · ${sum.recallCards} recall cards · ${sum.mockExams} quizzes/mocks`
        : track === 'aisec'
          ? `${sum.solved} solved missions · ${sum.workFiles} Python files · lab ${sum.seed || 'not set'}`
          : `${sum.solved} solved missions · ${sum.diagnosed} concept checks · ${sum.workFiles} saved workspaces · ${sum.mockExams} mock exams`;

      const billing = global.LSABilling || null;
      const planLine = billing
        ? (user
            ? `Plan: ${billing.formatTrialSummary(billing.getEntitlements())}`
            : 'Includes a 14-day full-access trial from your first sign-in.')
        : '';

      const cloudHtml = user
        ? `<p>Signed in as <b>${esc(user.email || 'Cloud user')}</b> (shared session across Linux, Network, SQL, Automation and AI Security).</p>
           ${planLine ? `<p class="muted" id="cloudPlanStatus"><b>${esc(planLine)}</b></p>` : ''}
           ${client.getLastStatus() ? `<p class="muted">${esc(client.getLastStatus())}</p>` : ''}
           <div class="actions">
             <button class="btn primary" type="button" id="cloudSyncNowBtn">Sync now</button>
             ${billing ? '<button class="btn" type="button" id="cloudBillingBtn">Plan &amp; usage</button>' : ''}
             <button class="btn" type="button" id="cloudSignOutBtn">Sign out</button>
           </div>
           <div id="cloudSyncMsg" class="muted" style="margin-top:8px"></div>`
        : `<p class="muted">Sign in with your email to sync ${esc(label)} progress automatically across browsers and devices.${planLine ? ' ' + esc(planLine) : ''}${track === 'aisec' ? ' Your account keeps one lab ID: when you sign in on another device it switches to that lab.' : ''}</p>
           <div style="display:grid;gap:8px;margin:8px 0">
             <label class="muted">Email <input id="cloudEmail" type="email" placeholder="you@example.com" value="${esc(savedEmail)}" style="width:100%;margin-top:4px;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--raise);color:var(--ink)"></label>
             <label class="muted">Password <input id="cloudPass" type="password" placeholder="At least 6 characters" style="width:100%;margin-top:4px;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--raise);color:var(--ink)"></label>
           </div>
           <div class="actions">
             <button class="btn primary" type="button" id="cloudSigninBtn">Sign in</button>
             <button class="btn" type="button" id="cloudSignupBtn">Create account</button>
             <button class="btn" type="button" id="cloudLinkBtn">Email magic link</button>
           </div>
           <div id="cloudSyncMsg" class="muted" style="margin-top:8px"></div>`;

      const html = `
        <div class="box">
          <div class="box-title">Local progress backup (JSON)</div>
          <p class="muted">${esc(statsLine)}</p>
          <div class="actions" style="margin-bottom:10px">
            <button class="btn primary" type="button" id="syncExportBtn">Download backup (.json)</button>
          </div>
          <div style="border-top:1px solid var(--line);padding-top:10px">
            <p style="margin:0 0 6px"><b>Import backup file</b></p>
            <label class="choice"><input type="radio" name="syncImportMode" value="merge" checked> Merge with current progress (recommended — keeps completed missions from both)</label>
            <label class="choice"><input type="radio" name="syncImportMode" value="replace"> Replace local progress with backup file</label>
            <div class="actions" style="margin-top:8px">
              <label class="btn" style="cursor:pointer">Choose .json backup…<input id="syncImportFile" type="file" accept="application/json,.json" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden"></label>
            </div>
            <div id="syncImportMsg" style="margin-top:8px">${flash ? flash : ''}</div>
          </div>
        </div>
        <div class="box">
          <div class="box-title">Cloud sync (Supabase)</div>
          ${cloudHtml}
          <details style="margin-top:10px">
            <summary class="muted" style="cursor:pointer">Custom Supabase project (self-hosted)</summary>
            <div style="display:grid;gap:6px;margin-top:8px">
              <input id="sbCustomUrl" type="url" placeholder="https://xxxx.supabase.co" value="${esc(cfg.url === SUPABASE_URL ? '' : cfg.url)}" style="width:100%;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--raise);color:var(--ink)">
              <input id="sbCustomKey" type="text" placeholder="Supabase anon public key" value="${esc(cfg.key === SUPABASE_ANON_KEY ? '' : cfg.key)}" style="width:100%;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--raise);color:var(--ink)">
              <div class="actions"><button class="btn sm" type="button" id="sbCustomSaveBtn">Save Supabase settings</button></div>
            </div>
          </details>
        </div>`;

      openDialog('Backup & cloud sync', html, '<button class="btn primary" type="button" data-close>Done</button>');

      const exportBtn = document.getElementById('syncExportBtn');
      if (exportBtn) {
        exportBtn.onclick = () => {
          const payload = buildBackupPayload(track, getState());
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `the-last-sysadmin-${track}-backup.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          const msg = document.getElementById('syncImportMsg');
          if (msg) msg.innerHTML = '<div class="solved">Backup downloaded.</div>';
        };
      }

      const fileInput = document.getElementById('syncImportFile');
      if (fileInput) {
        fileInput.onchange = async () => {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          const msg = document.getElementById('syncImportMsg');
          try {
            if (file.size > MAX_IMPORT_BYTES) {
              if (msg) msg.innerHTML = '<div class="err">Backup file is too large (maximum 5 MB).</div>';
              return;
            }
            const text = await file.text();
            const parsed = parseBackupJson(text, track);
            if (!parsed.ok) {
              if (msg) msg.innerHTML = `<div class="err">${esc(parsed.error)}</div>`;
              return;
            }
            const modeEl = document.querySelector('input[name="syncImportMode"]:checked');
            const mode = modeEl ? modeEl.value : 'merge';
            const merged = mergeTrackStates(track, getState(), parsed.data, mode);
            applyState(merged, { source: 'import', mode });
            const newSum = summarizeTrack(track, merged);
            render(`<div class="solved">✓ ${mode === 'replace' ? 'Restored' : 'Merged'} backup: ${newSum.solved} solved mission${newSum.solved === 1 ? '' : 's'} now saved.</div>`);
          } catch (e) {
            if (msg) msg.innerHTML = `<div class="err">Import failed: ${esc((e && e.message) || 'Unknown error')}</div>`;
          }
        };
      }

      const syncNow = document.getElementById('cloudSyncNowBtn');
      if (syncNow && client) {
        syncNow.onclick = async () => {
          const out = document.getElementById('cloudSyncMsg');
          if (out) out.textContent = 'Syncing with cloud…';
          const res = await client.pullAndMerge();
          if (res.ok) render(`<div class="solved">✓ ${esc(res.status || 'Synced with cloud.')}</div>`);
          else if (out) out.innerHTML = `<div class="err">${esc(res.error || 'Sync failed.')}</div>`;
        };
      }

      const signOutBtn = document.getElementById('cloudSignOutBtn');
      if (signOutBtn && client) {
        signOutBtn.onclick = async () => {
          await client.signOut();
          render('');
        };
      }

      const cloudBillingBtn = document.getElementById('cloudBillingBtn');
      if (cloudBillingBtn && global.LSABilling) {
        cloudBillingBtn.onclick = () => {
          closeDialog();
          global.LSABilling.openAccountModal();
        };
      }

      const doAuth = (isSignup) => async () => {
        const emailEl = document.getElementById('cloudEmail');
        const passEl = document.getElementById('cloudPass');
        const out = document.getElementById('cloudSyncMsg');
        if (out) out.textContent = isSignup ? 'Creating account…' : 'Signing in…';
        const res = await client.signInPassword(emailEl && emailEl.value, passEl && passEl.value, isSignup);
        if (!res.ok) {
          if (out) out.innerHTML = `<div class="err">${esc(res.error)}</div>`;
          return;
        }
        if (global.LSABilling) {
          try { await global.LSABilling.refreshEntitlements(); } catch (_) {}
        }
        if (res.isSignup) {
          if (out) out.innerHTML = `<div class="solved">Account created for ${esc(res.email)}. If email confirmation is enabled, check your inbox.</div>`;
        } else {
          render('<div class="solved">✓ Signed in and synced.</div>');
        }
      };

      const siBtn = document.getElementById('cloudSigninBtn');
      const suBtn = document.getElementById('cloudSignupBtn');
      const mlBtn = document.getElementById('cloudLinkBtn');
      if (siBtn && client) siBtn.onclick = doAuth(false);
      if (suBtn && client) suBtn.onclick = doAuth(true);
      if (mlBtn && client) {
        mlBtn.onclick = async () => {
          const emailEl = document.getElementById('cloudEmail');
          const out = document.getElementById('cloudSyncMsg');
          if (out) out.textContent = 'Sending magic link…';
          const res = await client.sendMagicLink(emailEl && emailEl.value);
          if (res.ok) {
            if (out) out.innerHTML = `<div class="solved">Sent sign-in link to ${esc(res.email)}. Open it on this device to finish signing in.</div>`;
          } else if (out) {
            out.innerHTML = `<div class="err">${esc(res.error)}</div>`;
          }
        };
      }

      const customBtn = document.getElementById('sbCustomSaveBtn');
      if (customBtn && client) {
        customBtn.onclick = () => {
          const u = document.getElementById('sbCustomUrl').value;
          const k = document.getElementById('sbCustomKey').value;
          const out = document.getElementById('cloudSyncMsg');
          const r = client.saveCustomConfig(u, k);
          if (r.ok) {
            client.init().then(() => render('<div class="solved">Supabase configuration updated.</div>'));
          } else if (out) {
            out.innerHTML = `<div class="err">${esc(r.error)}</div>`;
          }
        };
      }
    };

    render('');
  }

  const api = {
    buildBackupPayload,
    parseBackupJson,
    mergeTrackStates,
    normalizeTrackState,
    summarizeTrack,
    createClient,
    renderBackupSyncModal
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TrackSync = api;
})(typeof window !== 'undefined' ? window : globalThis);
