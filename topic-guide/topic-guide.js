/* Topic guide: searchable notes on the subjects the missions deal with.
 *
 * Shared by all five workspaces. A page includes this file with
 * <script src=".../topic-guide/topic-guide.js" data-track="linux" defer>, then:
 *   - any element with [data-topic-guide] opens the guide (optional
 *     data-topic-guide-query pre-fills the search);
 *   - any element with [data-topic-guide-mission="<mission id>"] opens the topics
 *     linked to that mission.
 * The notes (topics-<track>.js) and the mission index load only when the guide
 * first opens, so the pages themselves stay small.
 *
 * Each topic answers the same questions: What does it do? How does it work?
 * How do I do it? Why do I need it? What should I watch out for? Topics link to
 * missions with rules: "id:<mission id>", "~<text in the mission id>",
 * "ch:<chapter key>" and "lvl:<level>" (SQL).
 */
(function (root) {
  'use strict';

  const TRACKS = { linux: 'Linux', network: 'Network', sql: 'SQL', automation: 'Automation', aisec: 'AI Security' };
  const TRACK_IDS = Object.keys(TRACKS);
  const topics = {};     // track -> [topic]
  let missions = null;   // track -> [{ id, title, ch, chLabel, lvl }]

  // ---------- data ----------
  function register(track, list) {
    topics[track] = list.map(t => Object.assign({ track }, t));
    index.clear();
  }
  function registerMissions(m) { missions = m; }
  function allTopics() { return TRACK_IDS.flatMap(t => topics[t] || []); }
  function findTopic(id) { return allTopics().find(t => t.id === id) || null; }

  // ---------- search ----------
  // Question words carry no subject, so "How does chmod work?" searches for "chmod".
  const STOP = new Set(('a an the and or but if so of to in on at by for from with into onto about as is are was were be been being am ' +
    'i me my we us our you your it its this that these those there here which who whom whose what when where why how ' +
    'do does did doing done can could should would will shall may might must need needs needed ' +
    'have has had get gets got make makes made want wants let lets please tell show explain mean means meaning ' +
    'work works working use uses using used way ways thing things something anything someone one ones ' +
    'achieve achieving happen happens just also than then very really more most some any all difference between vs versus ' +
    'not no yes ok okay hi hello help guide topic topics question').split(' '));

  function stem(w) {
    if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
    return w;
  }
  const txt = v => Array.isArray(v) ? v.join('\n') : (v == null ? '' : String(v));
  function words(s) { return String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }
  function tokens(s) { return words(s).filter(w => !STOP.has(w)).map(stem); }
  function plain(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

  const index = new Map();
  function indexOf(t) {
    let x = index.get(t);
    if (x) return x;
    const body = [t.what, t.how, t.steps, t.why, t.pitfalls].map(txt).join(' ');
    x = {
      title: new Set(tokens(t.title)),
      keys: new Set((t.keywords || []).flatMap(k => tokens(k))),
      phrases: (t.keywords || []).map(plain).filter(p => p.length > 1).concat([plain(t.title)]),
      exact: new Set((t.keywords || []).map(k => tokens(k).join(' ')).filter(Boolean)),
      first: tokens(t.title)[0] || '',
      summary: new Set(tokens(t.summary)),
      body: new Set(tokens(body)),
    };
    index.set(t, x);
    return x;
  }
  const prefixHit = (set, q) => { if (q.length < 3) return false; for (const w of set) if (w.startsWith(q)) return true; return false; };

  function score(t, q, qtext) {
    const x = indexOf(t);
    let s = 0, matched = 0;
    for (const w of q) {
      let best = 0;
      if (x.title.has(w)) best = 6; else if (prefixHit(x.title, w)) best = 3;
      if (x.keys.has(w)) best = Math.max(best, 5); else if (prefixHit(x.keys, w)) best = Math.max(best, 2);
      if (x.summary.has(w)) best = Math.max(best, 2);
      if (!best && x.body.has(w)) best = 1;
      if (best) { s += best; matched++; }
    }
    if (!matched) return 0;
    const padded = ' ' + qtext + ' ';
    for (const p of x.phrases) if (p.includes(' ') && padded.includes(' ' + p + ' ')) s += 8;
    // The question's subject is exactly one of the topic's keywords ("what is a vlan" -> "vlan").
    if (x.exact.has(q.join(' '))) s += 10;
    if (q.includes(x.first)) s += 2;   // the title starts with the subject ("NAT and PAT" for "what is nat")
    return s + 4 * matched / q.length;
  }

  function search(list, query) {
    const q = [...new Set(tokens(query))];
    if (!q.length) return [];
    const qtext = plain(query);
    const hits = list.map(t => ({ t, s: score(t, q, qtext) })).filter(r => r.s > 0);
    // Drop topics that only mention a word in passing when much better matches exist.
    const best = hits.reduce((m, r) => Math.max(m, r.s), 0);
    return hits.filter(r => r.s >= best * 0.25)
      .sort((a, b) => b.s - a.s || a.t.title.localeCompare(b.t.title)).map(r => r.t);
  }

  // ---------- mission links ----------
  function matchRule(rule, m) {
    if (rule.startsWith('id:')) return m.id === rule.slice(3);
    if (rule.startsWith('~')) return m.id.includes(rule.slice(1));
    if (rule.startsWith('ch:')) return String(m.ch) === rule.slice(3);
    if (rule.startsWith('lvl:')) return String(m.lvl) === rule.slice(4);
    return false;
  }
  const linked = (t, m) => (t.links || []).some(r => matchRule(r, m));
  function missionsFor(t, missionIndex) { return ((missionIndex || missions || {})[t.track] || []).filter(m => linked(t, m)); }
  // ch is optional: it tells apart missions that share an id (Linux has two "handover" missions).
  function findMission(track, id, ch, missionIndex) {
    const list = ((missionIndex || missions || {})[track] || []).filter(x => x.id === id);
    return (ch != null && list.find(x => String(x.ch) === String(ch))) || list[0] || null;
  }
  function topicsForMission(track, id, missionIndex, ch) {
    const m = findMission(track, id, ch, missionIndex);
    return m ? (topics[track] || []).filter(t => linked(t, m)) : [];
  }

  // ---------- text ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  // Paragraphs, "- " lists, "1. " lists and ``` code blocks; everything is escaped first.
  function renderText(src) {
    const out = [], lines = txt(src).split('\n');
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) {
        const code = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
        i++; out.push('<pre class="tg-code"><code>' + esc(code.join('\n')) + '</code></pre>');
      } else if (/^- /.test(l)) {
        const items = [];
        while (i < lines.length && /^- /.test(lines[i])) items.push('<li>' + inline(lines[i++].slice(2)) + '</li>');
        out.push('<ul>' + items.join('') + '</ul>');
      } else if (/^\d+\. /.test(l)) {
        const items = [];
        while (i < lines.length && /^\d+\. /.test(lines[i])) items.push('<li>' + inline(lines[i++].replace(/^\d+\. /, '')) + '</li>');
        out.push('<ol>' + items.join('') + '</ol>');
      } else if (!l.trim()) { i++; } else {
        const para = [];
        while (i < lines.length && lines[i].trim() && !/^(```|- |\d+\. )/.test(lines[i])) para.push(lines[i++]);
        out.push('<p>' + inline(para.join(' ')) + '</p>');
      }
    }
    return out.join('');
  }

  const api = { TRACKS, register, registerMissions, allTopics, findTopic, tokens, search, matchRule, missionsFor, findMission, topicsForMission, renderText };

  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------- browser ----------
  const doc = root.document;
  const me = doc.currentScript;
  const pageTrack = (me && TRACK_IDS.find(x => x === me.dataset.track)) || 'linux';
  // Script URLs are built only from constants: the guide folder relative to each
  // workspace's page (Linux sits at the site root, the others one level down),
  // fixed file names, and a version that must be a short hex or decimal string.
  const BASE = pageTrack === 'linux' ? 'topic-guide/' : '../topic-guide/';
  const verMatch = /[?&]v=([0-9a-f]{1,12})(?:[&#]|$)/.exec(me ? me.getAttribute('src') || '' : '');
  // Round-trip through a number so the version is plain hex digits whatever the attribute held.
  const ver = verMatch ? parseInt(verMatch[1], 16).toString(16) : '';
  const FILES = { 'mission-index.js': 1, 'topics-linux.js': 1, 'topics-network.js': 1, 'topics-sql.js': 1, 'topics-automation.js': 1, 'topics-aisec.js': 1 };
  const fileUrl = f => { if (!FILES[f]) throw new Error('Unknown guide file ' + f); return BASE + f + (ver ? '?v=' + ver : ''); };
  const loading = {};
  function load(file) {
    if (!loading[file]) loading[file] = new Promise((resolve, reject) => {
      const s = doc.createElement('script');
      s.src = fileUrl(file); s.async = true;
      s.onload = resolve;
      s.onerror = () => { delete loading[file]; s.remove(); reject(new Error('Could not load ' + file)); };
      doc.head.appendChild(s);
    });
    return loading[file];
  }
  // File names come from the constant track list, never from the scope picker's value itself.
  const knownTrack = t => TRACK_IDS.find(x => x === t) || pageTrack;
  const loadTrack = t => Promise.all([load('topics-' + knownTrack(t) + '.js'), load('mission-index.js')]);
  const loadScope = scope => scope === 'all' ? Promise.all(TRACK_IDS.map(loadTrack)) : loadTrack(scope);

  // Every theme keeps --ink on --bg at 4.5:1 or better, while --muted and --panel/--raise
  // do not in all of them, so all guide text is --ink on --bg (set explicitly, because
  // some pages colour p, code or links globally). Hierarchy comes from size and weight.
  const CSS = `
.tg-dialog{width:min(1040px,calc(100vw - 24px));height:min(820px,calc(100vh - 24px));max-width:none;max-height:none;padding:0;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--ink);font-family:var(--f-body,inherit);box-shadow:0 24px 60px rgba(0,0,0,.45)}
.tg-dialog[open]{display:flex;flex-direction:column}
.tg-dialog::backdrop{background:rgba(0,0,0,.55)}
.tg-dialog p,.tg-dialog li,.tg-dialog h2,.tg-dialog h3,.tg-dialog h4,.tg-dialog b,.tg-dialog span,.tg-dialog i,.tg-dialog a,.tg-dialog code,.tg-dialog pre{color:var(--ink)}
.tg-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line)}
.tg-head h2{margin:0;font-size:18px;flex:1}
.tg-btn{font:inherit;font-size:13px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 10px;cursor:pointer}
.tg-btn:hover{border-color:var(--ink)}
.tg-btn:focus-visible,.tg-item:focus-visible,.tg-bar input:focus-visible,.tg-bar select:focus-visible,.tg-article a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.tg-bar{display:flex;gap:8px;padding:10px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.tg-bar input{flex:1 1 260px;min-width:0;font:inherit;font-size:15px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px}
.tg-bar input::placeholder{color:var(--ink);opacity:1;font-style:italic}
.tg-bar select{font:inherit;font-size:14px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 8px}
.tg-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(220px,340px) 1fr}
.tg-list{overflow:auto;border-right:1px solid var(--line);padding:8px}
.tg-note{font-size:13px;margin:6px 8px 10px;line-height:1.45}
.tg-group{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin:16px 8px 4px;padding-bottom:3px;border-bottom:1px solid var(--line)}
.tg-item{display:block;width:100%;text-align:left;font:inherit;color:var(--ink);background:transparent;border:1px solid transparent;border-left:3px solid transparent;border-radius:6px;padding:8px 10px;cursor:pointer}
.tg-item:hover b{text-decoration:underline}
.tg-item[aria-current="true"]{border-color:var(--line);border-left-color:var(--ink)}
.tg-item b{display:block;font-size:14px}
.tg-item span{display:block;font-size:12.5px;margin-top:2px;line-height:1.35}
.tg-item i{font-style:normal;font-size:11px;font-weight:400;border:1px solid var(--line);border-radius:999px;padding:0 6px;margin-left:6px}
.tg-article{overflow:auto;padding:16px 22px 28px;line-height:1.55;font-size:14.5px}
.tg-article:focus{outline:none}
.tg-article h3{font-size:21px;margin:0 0 4px}
.tg-article h4{font-size:15px;margin:22px 0 6px;padding-bottom:4px;border-bottom:1px solid var(--line)}
.tg-article p{margin:8px 0}
.tg-article ul,.tg-article ol{margin:6px 0;padding-left:22px}
.tg-article li{margin:3px 0}
.tg-article a{text-decoration:underline}
.tg-article code{font-family:var(--f-mono,ui-monospace,monospace);font-size:.92em;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:0 4px}
.tg-code{background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px 12px;overflow:auto;font-size:13px;line-height:1.45}
.tg-code code{border:0;padding:0}
.tg-lead{margin:0 0 6px;font-style:italic}
.tg-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.tg-back{display:none;margin-bottom:10px}
.tg-empty{padding:24px 6px}
@media(max-width:720px){
 .tg-dialog{width:100vw;height:100dvh;border-radius:0;border:0}
 .tg-body{grid-template-columns:1fr}
 .tg-list{border-right:0}
 .tg-body.reading .tg-list{display:none}
 .tg-body:not(.reading) .tg-article{display:none}
 .tg-back{display:inline-block}
}`;

  let dlg = null, ui = null;
  const state = { scope: pageTrack, query: '', mission: null, topic: null };

  function build() {
    if (dlg) return;
    const style = doc.createElement('style'); style.id = 'tg-style'; style.textContent = CSS; doc.head.appendChild(style);
    dlg = doc.createElement('dialog');
    dlg.className = 'tg-dialog'; dlg.setAttribute('aria-labelledby', 'tgTitle');
    dlg.innerHTML = `<div class="tg-head"><h2 id="tgTitle">Topic guide</h2><button class="tg-btn" type="button" data-tg="close" aria-label="Close the topic guide">Close</button></div>
<div class="tg-bar"><input id="tgSearch" type="search" autocomplete="off" spellcheck="false" aria-label="Search topics" placeholder="Ask or search: “How do I…?”, “What does … do?”">
<select id="tgScope" aria-label="Which workspace's topics to search">${TRACK_IDS.map(t => `<option value="${t}">${TRACKS[t]} topics</option>`).join('')}<option value="all">All workspaces</option></select></div>
<div class="tg-body"><nav class="tg-list" id="tgList" aria-label="Topics"></nav><article class="tg-article" id="tgArticle" tabindex="-1" aria-live="polite"></article></div>`;
    doc.body.appendChild(dlg);
    ui = { search: dlg.querySelector('#tgSearch'), scope: dlg.querySelector('#tgScope'), list: dlg.querySelector('#tgList'), article: dlg.querySelector('#tgArticle'), body: dlg.querySelector('.tg-body') };
    let timer = 0;
    ui.search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.query = ui.search.value; state.mission = null; renderList(); }, 120); });
    ui.search.addEventListener('keydown', e => { if (e.key === 'Enter') { const first = ui.list.querySelector('.tg-item'); if (first) { e.preventDefault(); first.click(); } } });
    ui.scope.addEventListener('change', () => { state.scope = ui.scope.value; state.mission = null; refresh(); });
    // Escape always closes, even from the search box (where browsers would otherwise just clear it).
    dlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dlg.close(); } });
    // Return focus to whatever opened the guide.
    dlg.addEventListener('close', () => { if (state.opener && state.opener.isConnected) state.opener.focus(); state.opener = null; });
    dlg.addEventListener('click', e => {
      const b = e.target.closest('[data-tg]');
      if (!b) { if (e.target === dlg) dlg.close(); return; }
      const what = b.dataset.tg;
      if (what === 'close') dlg.close();
      else if (what === 'topic') showTopic(b.dataset.id, true);
      else if (what === 'back') { ui.body.classList.remove('reading'); const cur = ui.list.querySelector('[aria-current="true"]') || ui.search; cur.focus(); }
    });
  }

  function scopeTopics() { return state.scope === 'all' ? allTopics() : (topics[state.scope] || []); }
  const badge = t => state.scope === 'all' ? `<i>${TRACKS[t.track]}</i>` : '';
  const item = t => `<button class="tg-item" type="button" data-tg="topic" data-id="${esc(t.id)}"${state.topic === t.id ? ' aria-current="true"' : ''}><b>${esc(t.title)}${badge(t)}</b><span>${esc(t.summary)}</span></button>`;

  function renderList() {
    let html = '';
    if (state.mission) {
      const found = topicsForMission(state.mission.track, state.mission.id, null, state.mission.ch);
      const m = findMission(state.mission.track, state.mission.id, state.mission.ch);
      html = `<p class="tg-note">Topics for the mission <b>${esc(m ? m.title : state.mission.id)}</b>. Search above to find any other subject.</p>` + (found.length ? found.map(item).join('') : '<p class="tg-empty">No notes are linked to this mission yet. Try searching for its subject.</p>');
    } else if (state.query.trim()) {
      const found = search(scopeTopics(), state.query);
      html = found.length
        ? `<p class="tg-note">${found.length} topic${found.length === 1 ? '' : 's'} match your search.</p>` + found.slice(0, 40).map(item).join('')
        : `<p class="tg-empty">No topics match “${esc(state.query.trim())}”. Try a command or a subject name (for example “permissions”, “OSPF”, “index”, “REST”)${state.scope === 'all' ? '' : ', or choose “All workspaces”'}.</p>`;
    } else {
      const groups = new Map();
      for (const t of scopeTopics()) { const g = (state.scope === 'all' ? TRACKS[t.track] + ' · ' : '') + (t.group || 'General'); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(t); }
      html = '<p class="tg-note">Ask a question such as “What does chmod do?” or “Why do I need a default route?”, or browse the topics below.</p>' +
        [...groups].map(([g, list]) => `<div class="tg-group">${esc(g)}</div>` + list.map(item).join('')).join('');
    }
    ui.list.innerHTML = html;
  }

  function showTopic(id, focus) {
    const t = findTopic(id);
    if (!t) return;
    state.topic = id;
    ui.list.querySelectorAll('.tg-item').forEach(b => b.setAttribute('aria-current', String(b.dataset.id === id)));
    const sec = (h, body) => body ? `<h4>${h}</h4>${body}` : '';
    const practise = missions ? missionsFor(t) : [];
    const shown = practise.slice(0, 12);
    const related = (t.related || []).map(findTopic).filter(Boolean);
    ui.article.innerHTML = `<button class="tg-btn tg-back" type="button" data-tg="back">← All results</button>
<h3 id="tgTopicTitle">${esc(t.title)}</h3><p class="tg-lead">${inline(t.summary)}${state.scope === 'all' ? ' · ' + TRACKS[t.track] : ''}</p>
${sec('What does it do?', renderText(t.what))}
${sec('How does it work?', renderText(t.how))}
${sec('How do I do it?', renderText(t.steps))}
${sec('Why do I need it?', renderText(t.why))}
${sec('Watch out for', (t.pitfalls || []).length ? '<ul>' + t.pitfalls.map(p => '<li>' + inline(p) + '</li>').join('') + '</ul>' : '')}
${sec('Practise it in', shown.length ? '<ul>' + shown.map(m => `<li>${esc(m.title)} <span class="tg-lead">(${esc(m.chLabel)})</span></li>`).join('') + '</ul>' + (practise.length > shown.length ? `<p class="tg-lead">…and ${practise.length - shown.length} more mission${practise.length - shown.length === 1 ? '' : 's'}.</p>` : '') : '')}
${sec('Related topics', related.length ? '<div class="tg-chips">' + related.map(r => `<button class="tg-btn" type="button" data-tg="topic" data-id="${esc(r.id)}">${esc(r.title)}</button>`).join('') + '</div>' : '')}
${sec('Official documentation', (t.sources || []).length ? '<ul>' + t.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></li>`).join('') + '</ul>' : '')}`;
    ui.body.classList.add('reading');
    ui.article.scrollTop = 0;
    if (focus) ui.article.focus();
  }

  function refresh() {
    ui.list.innerHTML = '<p class="tg-empty">Loading the notes…</p>';
    return loadScope(state.scope).then(() => {
      renderList();
      if (state.mission) { const found = topicsForMission(state.mission.track, state.mission.id, null, state.mission.ch); if (found.length) showTopic(found[0].id, false); else ui.article.innerHTML = ''; }
      else if (state.topic && findTopic(state.topic) && (state.scope === 'all' || findTopic(state.topic).track === state.scope)) showTopic(state.topic, false);
      else { ui.article.innerHTML = '<p class="tg-empty">Choose a topic to read it here.</p>'; ui.body.classList.remove('reading'); }
    }, () => { ui.list.innerHTML = '<p class="tg-empty">The notes could not be loaded. Check your connection and open the guide again.</p>'; });
  }

  function open(opts) {
    opts = opts || {};
    build();
    if (!dlg.open) state.opener = doc.activeElement;
    state.mission = opts.mission ? { track: opts.track || pageTrack, id: opts.mission, ch: opts.chapter } : null;
    if (opts.track) state.scope = opts.track;
    else if (state.mission) state.scope = pageTrack;
    if (opts.query != null) state.query = opts.query;
    if (state.mission) state.query = '';
    ui.search.value = state.query;
    ui.scope.value = state.scope;
    if (!dlg.open) dlg.showModal();
    ui.search.focus();
    return refresh();
  }

  doc.addEventListener('click', e => {
    const m = e.target.closest && e.target.closest('[data-topic-guide-mission]');
    if (m) { e.preventDefault(); const d = m.closest('details'); if (d) d.open = false; open({ mission: m.dataset.topicGuideMission, chapter: m.dataset.topicGuideChapter }); return; }
    const g = e.target.closest && e.target.closest('[data-topic-guide]');
    if (g) { e.preventDefault(); const d = g.closest('details'); if (d) d.open = false; open({ query: g.dataset.topicGuideQuery }); }
  });

  root.TopicGuide = Object.assign(api, { open, close: () => dlg && dlg.close(), track: pageTrack });
})(typeof window !== 'undefined' ? window : globalThis);
