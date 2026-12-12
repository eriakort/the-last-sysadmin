// A Git simulator for Automation Sysadmin. It keeps real Git object ids
// (SHA-1 of blob, tree and commit objects, so hashes match what Git itself
// would compute for the same content, author and time) and prints the
// messages of Git 2.43 for the commands it supports. Anything else is refused
// with a clear message instead of being half-simulated.
//
// Remotes are simulated in memory: "https://git.halcyon-freight.example/..."
// repositories exist only inside this lab.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GitSim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- SHA-1 (sync, for object ids) ----------
  function sha1(bytes) {
    const l = bytes.length, words = new Uint32Array((((l + 8) >> 6) + 1) * 16);
    for (let i = 0; i < l; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
    words[words.length - 1] = l * 8;
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const w = new Uint32Array(80);
    for (let b = 0; b < words.length; b += 16) {
      for (let t = 0; t < 16; t++) w[t] = words[b + t];
      for (let t = 16; t < 80; t++) { const x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16]; w[t] = (x << 1) | (x >>> 31); }
      let a = h0, bb = h1, c = h2, d = h3, e = h4;
      for (let t = 0; t < 80; t++) {
        const f = t < 20 ? (bb & c) | (~bb & d) : t < 40 ? bb ^ c ^ d : t < 60 ? (bb & c) | (bb & d) | (c & d) : bb ^ c ^ d;
        const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
        const tmp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) >>> 0;
        e = d; d = c; c = (bb << 30) | (bb >>> 2); bb = a; a = tmp;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    return [h0, h1, h2, h3, h4].map(x => x.toString(16).padStart(8, '0')).join('');
  }
  const enc = new TextEncoder();
  const concat = parts => { const n = parts.reduce((s, p) => s + p.length, 0); const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const hexBytes = hex => { const b = new Uint8Array(20); for (let i = 0; i < 20; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16); return b; };
  const objectId = (type, body) => sha1(concat([enc.encode(`${type} ${body.length}\0`), body]));
  const blobId = text => objectId('blob', enc.encode(text));
  function treeId(tree) { // tree: {path: blobId}
    const build = (entries) => {
      const names = new Map();
      for (const [p, id] of entries) {
        const i = p.indexOf('/');
        if (i < 0) names.set(p, { file: id });
        else { const d = p.slice(0, i); if (!names.has(d)) names.set(d, { dir: [] }); names.get(d).dir.push([p.slice(i + 1), id]); }
      }
      const sorted = [...names.entries()].sort((a, b) => { const ka = a[0] + (a[1].dir ? '/' : ''), kb = b[0] + (b[1].dir ? '/' : ''); return ka < kb ? -1 : ka > kb ? 1 : 0; });
      const parts = [];
      for (const [name, v] of sorted) {
        const id = v.dir ? build(v.dir) : v.file;
        parts.push(enc.encode(`${v.dir ? '40000' : '100644'} ${name}\0`), hexBytes(id));
      }
      return objectId('tree', concat(parts));
    };
    return build(Object.entries(tree));
  }

  // ---------- text diff (Myers) ----------
  function splitLines(text) {
    if (text == null || text === '') return { lines: [], noEol: false };
    const noEol = !text.endsWith('\n');
    const lines = (noEol ? text : text.slice(0, -1)).split('\n');
    return { lines, noEol };
  }
  function myers(a, b) { // returns list of ops: ['=',i,j] ['-',i] ['+',j]
    const n = a.length, m = b.length, max = n + m, v = new Map([[1, 0]]), trace = [];
    outer: for (let d = 0; d <= max; d++) {
      trace.push(new Map(v));
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1))) ? (v.get(k + 1) ?? 0) : (v.get(k - 1) ?? 0) + 1;
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) { x++; y++; }
        v.set(k, x);
        if (x >= n && y >= m) break outer;
      }
    }
    const ops = [];
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d], k = x - y;
      const prevK = (k === -d || (k !== d && (vv.get(k - 1) ?? -1) < (vv.get(k + 1) ?? -1))) ? k + 1 : k - 1;
      const px = vv.get(prevK) ?? 0, py = px - prevK;
      while (x > px && y > py) { ops.push(['=', x - 1, y - 1]); x--; y--; }
      if (d > 0) { if (x === px) ops.push(['+', y - 1]); else ops.push(['-', x - 1]); }
      x = px; y = py;
    }
    return ops.reverse();
  }
  // Changed regions of b relative to a: [{aStart, aEnd, bStart, bEnd}] (half-open).
  function regions(a, b) {
    const ops = myers(a, b), out = [];
    let i = 0, j = 0, cur = null;
    for (const op of ops) {
      if (op[0] === '=') { if (cur) { out.push(cur); cur = null; } i = op[1] + 1; j = op[2] + 1; continue; }
      if (!cur) cur = { aStart: i, aEnd: i, bStart: j, bEnd: j };
      if (op[0] === '-') { cur.aEnd = op[1] + 1; i = op[1] + 1; } else { cur.bEnd = op[1] + 1; j = op[1] + 1; }
    }
    if (cur) out.push(cur);
    return out;
  }
  function unifiedHunks(oldText, newText, context = 3) {
    const A = splitLines(oldText), B = splitLines(newText);
    // A missing final newline makes the last line differ.
    const a = A.lines.map((l, i) => (A.noEol && i === A.lines.length - 1 ? l + '\u0000' : l));
    const b = B.lines.map((l, i) => (B.noEol && i === B.lines.length - 1 ? l + '\u0000' : l));
    const regs = regions(a, b);
    if (!regs.length) return { hunks: [], added: 0, removed: 0 };
    const groups = [];
    for (const r of regs) {
      const g = groups[groups.length - 1];
      if (g && r.aStart - g[g.length - 1].aEnd <= context * 2) g.push(r); else groups.push([r]);
    }
    let added = 0, removed = 0;
    const hunks = groups.map(g => {
      const aS = Math.max(0, g[0].aStart - context), aE = Math.min(a.length, g[g.length - 1].aEnd + context);
      const bS = g[0].bStart - (g[0].aStart - aS), bE = g[g.length - 1].bEnd + (aE - g[g.length - 1].aEnd);
      const lines = [];
      let ai = aS;
      for (const r of g) {
        while (ai < r.aStart) { lines.push(' ' + a[ai]); ai++; }
        for (let x = r.aStart; x < r.aEnd; x++) { lines.push('-' + a[x]); removed++; }
        for (let y = r.bStart; y < r.bEnd; y++) { lines.push('+' + b[y]); added++; }
        ai = r.aEnd;
      }
      while (ai < aE) { lines.push(' ' + a[ai]); ai++; }
      const out = [];
      for (const l of lines) {
        if (l.endsWith('\u0000')) { out.push(l.slice(0, -1)); out.push('\\ No newline at end of file'); } else out.push(l);
      }
      const range = (s, e) => { const len = e - s; return len === 1 ? `${s + 1}` : `${len === 0 ? s : s + 1},${len}`; };
      return { header: `@@ -${range(aS, aE)} +${range(bS, bE)} @@`, lines: out };
    });
    return { hunks, added, removed };
  }
  function lineCounts(oldText, newText) { const h = unifiedHunks(oldText, newText); return { added: h.added, removed: h.removed }; }

  // ---------- three-way merge of one file ----------
  function merge3(base, ours, theirs, labels) {
    if (ours === theirs) return { text: ours, conflict: false };
    if (base === ours) return { text: theirs, conflict: false };
    if (base === theirs) return { text: ours, conflict: false };
    const B = splitLines(base).lines, O = splitLines(ours), T = splitLines(theirs);
    const ro = regions(B, O.lines).map(r => ({ ...r, side: 'o' })), rt = regions(B, T.lines).map(r => ({ ...r, side: 't' }));
    const all = [...ro, ...rt].sort((x, y) => x.aStart - y.aStart || x.aEnd - y.aEnd);
    // Group regions that overlap or touch in the base (Git treats adjacent changes as one conflict).
    const groups = [];
    for (const r of all) {
      const g = groups[groups.length - 1];
      if (g && r.aStart <= g.aEnd) { g.items.push(r); g.aEnd = Math.max(g.aEnd, r.aEnd); }
      else groups.push({ aStart: r.aStart, aEnd: r.aEnd, items: [r] });
    }
    const sideText = (side, lines, g) => {
      // The side's lines that replace base[g.aStart, g.aEnd).
      const regs = side === 'o' ? ro : rt;
      let delta = 0;
      for (const r of regs) { if (!g.items.includes(r) && r.aEnd <= g.aStart) delta += (r.bEnd - r.bStart) - (r.aEnd - r.aStart); }
      const start = g.aStart + delta;
      let len = g.aEnd - g.aStart;
      for (const r of g.items) if (r.side === side) len += (r.bEnd - r.bStart) - (r.aEnd - r.aStart);
      return lines.slice(start, start + len);
    };
    const out = [];
    let conflict = false, bi = 0;
    for (const g of groups) {
      while (bi < g.aStart) out.push(B[bi++]);
      const hasO = g.items.some(r => r.side === 'o'), hasT = g.items.some(r => r.side === 't');
      const oLines = hasO ? sideText('o', O.lines, g) : B.slice(g.aStart, g.aEnd);
      const tLines = hasT ? sideText('t', T.lines, g) : B.slice(g.aStart, g.aEnd);
      if (!hasT) out.push(...oLines);
      else if (!hasO) out.push(...tLines);
      else if (oLines.join('\n') === tLines.join('\n')) out.push(...oLines);
      else {
        // Zealous: keep lines common to both sides outside the markers.
        let p = 0; while (p < oLines.length && p < tLines.length && oLines[p] === tLines[p]) p++;
        let s = 0; while (s < oLines.length - p && s < tLines.length - p && oLines[oLines.length - 1 - s] === tLines[tLines.length - 1 - s]) s++;
        out.push(...oLines.slice(0, p));
        out.push('<<<<<<< ' + labels[0], ...oLines.slice(p, oLines.length - s), '=======', ...tLines.slice(p, tLines.length - s), '>>>>>>> ' + labels[1]);
        out.push(...oLines.slice(oLines.length - s));
        conflict = true;
      }
      bi = g.aEnd;
    }
    while (bi < B.length) out.push(B[bi++]);
    const text = out.length ? out.join('\n') + '\n' : '';
    return { text, conflict };
  }

  // ---------- helpers ----------
  const BASE_TIME = Date.UTC(2026, 11, 14, 8, 0, 0) / 1000; // 09:00 in Rome (+0100)
  const TZ = '+0100';
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(ts) {
    const d = new Date((ts + 3600) * 1000); // +0100
    const p = n => String(n).padStart(2, '0');
    return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${d.getUTCFullYear()} ${TZ}`;
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const short = id => id.slice(0, 7);
  const displayUrl = url => url.replace(/\.git$/, '');
  function globToRe(glob) {
    let re = '';
    for (let i = 0; i < glob.length; i++) {
      const c = glob[i];
      if (c === '*') { if (glob[i + 1] === '*') { re += '.*'; i++; if (glob[i + 1] === '/') i++; } else re += '[^/]*'; }
      else if (c === '?') re += '[^/]';
      else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return re;
  }
  function ignoreMatcher(text) {
    const rules = [];
    for (let line of (text || '').split('\n')) {
      line = line.replace(/\s+$/, '');
      if (!line || line.startsWith('#')) continue;
      let neg = false; if (line.startsWith('!')) { neg = true; line = line.slice(1); }
      let dirOnly = false; if (line.endsWith('/')) { dirOnly = true; line = line.slice(0, -1); }
      const anchored = line.includes('/');
      if (line.startsWith('/')) line = line.slice(1);
      rules.push({ neg, dirOnly, re: new RegExp('^' + (anchored ? '' : '(?:.*/)?') + globToRe(line) + (dirOnly ? '/' : '(?:/|$)')) });
    }
    return path => {
      let ignored = false;
      for (const r of rules) {
        if (r.re.test(path) || (r.dirOnly && r.re.test(path + '/'))) ignored = !r.neg;
      }
      return ignored;
    };
  }

  class Refusal extends Error {}

  // ---------- the lab's Git world ----------
  class GitWorld {
    constructor(json) {
      const j = json || {};
      this.blobs = j.blobs || {};
      this.commits = j.commits || {};
      this.repos = j.repos || {};      // workspace dir ('' for the lab root) -> repo
      this.servers = j.servers || {};  // remote URL -> { branches, head }
      this.clock = j.clock || BASE_TIME;
      this.config = j.config || { 'user.name': 'NetOps Learner', 'user.email': 'you@halcyon-freight.example', 'init.defaultBranch': 'main', 'pull.rebase': 'false' };
    }
    toJSON() { return { blobs: this.blobs, commits: this.commits, repos: this.repos, servers: this.servers, clock: this.clock, config: this.config }; }
    static from(json) { return new GitWorld(typeof json === 'string' ? JSON.parse(json) : json); }

    putBlob(text) { const id = blobId(text); this.blobs[id] = text; return id; }
    makeCommit(tree, parents, message, who) {
      this.clock += 60;
      const author = who || { name: this.config['user.name'], email: this.config['user.email'] };
      const ts = this.clock;
      const tid = treeId(tree);
      const msg = message.endsWith('\n') ? message : message + '\n';
      const body = `tree ${tid}\n` + parents.map(p => `parent ${p}\n`).join('') +
        `author ${author.name} <${author.email}> ${ts} ${TZ}\ncommitter ${author.name} <${author.email}> ${ts} ${TZ}\n\n${msg}`;
      const id = objectId('commit', enc.encode(body));
      this.commits[id] = { tree: { ...tree }, parents, author, time: ts, message: msg };
      return id;
    }
    // Mission set-up: a repository on the lab's Git server.
    server(url, files, message = 'Initial commit', who = { name: 'Dana Ricci', email: 'dana.ricci@halcyon-freight.example' }, branch = 'main') {
      const tree = {};
      for (const [p, t] of Object.entries(files)) tree[p] = this.putBlob(t);
      const id = this.makeCommit(tree, [], message, who);
      this.servers[url] = { branches: { [branch]: id }, head: branch };
      return id;
    }
    // Mission set-up: a teammate pushes a change (files: path -> text, or null to delete).
    teammatePush(url, changes, message, who = { name: 'Marco Bellini', email: 'marco.bellini@halcyon-freight.example' }, branch = 'main') {
      const srv = this.servers[url];
      const parent = srv.branches[branch] || srv.branches[srv.head]; // a new branch starts from the default branch
      const tree = { ...(parent ? this.commits[parent].tree : {}) };
      for (const [p, t] of Object.entries(changes)) { if (t == null) delete tree[p]; else tree[p] = this.putBlob(t); }
      srv.branches[branch] = this.makeCommit(tree, parent ? [parent] : [], message, who);
      return srv.branches[branch];
    }
    repoFor(cwd) {
      let dir = cwd || '';
      for (;;) {
        if (this.repos[dir]) return { root: dir, repo: this.repos[dir] };
        if (!dir) return null;
        dir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
      }
    }
    // Mission set-up: the learner already has a clone of url at dir.
    cloneInto(files, dir, url) { new Session(this, files, '').clone(url, dir, true); }

    run(argv, ws) { // ws: { files, cwd }
      const s = new Session(this, ws.files, ws.cwd || '');
      try {
        s.dispatch(argv);
      } catch (e) {
        if (e instanceof Refusal) { s.say(e.message); s.code = s.code || 1; }
        else throw e;
      }
      return { out: s.out.join('\n') + (s.out.length ? '\n' : ''), code: s.code };
    }
  }

  // One command run against the workspace files.
  class Session {
    constructor(world, files, cwd) { this.w = world; this.files = files; this.cwd = cwd; this.out = []; this.code = 0; }
    say(...lines) { for (const l of lines) this.out.push(...String(l).split('\n')); }
    fatal(msg, code = 128) { this.code = code; throw new Refusal('fatal: ' + msg); }
    refuse(msg) { this.code = 1; throw new Refusal(msg); }
    need() {
      const r = this.w.repoFor(this.cwd);
      if (!r) this.fatal('not a git repository (or any of the parent directories): .git');
      this.root = r.root; this.r = r.repo; return r.repo;
    }
    // Paths: workspace <-> repo-relative.
    abs(rel) { return this.root ? this.root + '/' + rel : rel; }
    work() { // repo-relative path -> text, for files inside this repo (nested repos excluded)
      const out = {}, pre = this.root ? this.root + '/' : '';
      const nested = Object.keys(this.w.repos).filter(d => d !== this.root && d.startsWith(pre));
      for (const [p, t] of Object.entries(this.files)) {
        if (pre && !p.startsWith(pre)) continue;
        if (nested.some(d => p === d || p.startsWith(d + '/'))) continue;
        out[p.slice(pre.length)] = t;
      }
      return out;
    }
    fromCwd(path) { // a path the learner typed -> repo-relative
      const rel = this.root ? (this.cwd === this.root ? '' : this.cwd.slice(this.root.length + 1)) : this.cwd;
      const parts = (rel ? rel.split('/') : []).concat(path.split('/'));
      const outp = [];
      for (const p of parts) { if (!p || p === '.') continue; if (p === '..') { if (!outp.length) this.fatal(`${path}: '${path}' is outside repository`); outp.pop(); } else outp.push(p); }
      return outp.join('/');
    }
    headId() { const h = this.r.head; return typeof h === 'string' ? (this.r.branches[h] || null) : h.detached; }
    headTree() { const id = this.headId(); return id ? this.w.commits[id].tree : {}; }
    branchName() { return typeof this.r.head === 'string' ? this.r.head : null; }
    ignored() { return ignoreMatcher(this.work()['.gitignore']); }
    setWork(rel, text) { this.files[this.abs(rel)] = text; }
    delWork(rel) { delete this.files[this.abs(rel)]; }

    resolve(rev, quiet) {
      const m = /^(.*?)((?:[~^]\d*)*)$/.exec(rev);
      let baseName = m[1], suffix = m[2];
      let id = null;
      if (baseName === 'HEAD' || baseName === '@') id = this.headId();
      else if (this.r.branches[baseName]) id = this.r.branches[baseName];
      else if (this.r.remoteRefs[baseName]) id = this.r.remoteRefs[baseName];
      else if (baseName.startsWith('remotes/') && this.r.remoteRefs[baseName.slice(8)]) id = this.r.remoteRefs[baseName.slice(8)];
      else if (/^[0-9a-f]{4,40}$/.test(baseName)) {
        const hits = Object.keys(this.w.commits).filter(c => c.startsWith(baseName) && this.reachableFromRepo(c));
        if (hits.length === 1) id = hits[0];
        else if (hits.length > 1) this.fatal(`ambiguous argument '${rev}': short object ID ${baseName} is ambiguous`);
      }
      if (!id) { if (quiet) return null; this.fatal(`ambiguous argument '${rev}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`); }
      const steps = suffix.match(/[~^]\d*/g) || [];
      for (const st of steps) {
        const n = st.length > 1 ? Number(st.slice(1)) : 1;
        if (st[0] === '~') { for (let i = 0; i < n; i++) { const c = this.w.commits[id]; if (!c.parents.length) this.fatal(`ambiguous argument '${rev}': unknown revision or path not in the working tree.`); id = c.parents[0]; } }
        else { const c = this.w.commits[id]; if (n === 0) continue; if (!c.parents[n - 1]) this.fatal(`ambiguous argument '${rev}': unknown revision or path not in the working tree.`); id = c.parents[n - 1]; }
      }
      return id;
    }
    reachableFromRepo(id) {
      const starts = [...Object.values(this.r.branches), ...Object.values(this.r.remoteRefs), this.r.merge && this.r.merge.head].filter(Boolean);
      return this.ancestors(starts).has(id);
    }
    ancestors(ids) {
      const seen = new Set(), stack = [...ids];
      while (stack.length) { const id = stack.pop(); if (!id || seen.has(id)) continue; seen.add(id); stack.push(...this.w.commits[id].parents); }
      return seen;
    }
    mergeBase(a, b) {
      const A = this.ancestors([a]);
      // The best common ancestor: a common one that is not an ancestor of another common one.
      const common = [...this.ancestors([b])].filter(x => A.has(x));
      return common.find(c => !common.some(o => o !== c && this.ancestors([o]).has(c))) || null;
    }

    dispatch(argv) {
      const [cmd, ...args] = argv;
      const map = {
        init: 'init', status: 'status', add: 'add', rm: 'rm', commit: 'commit', log: 'log', diff: 'diff', show: 'show',
        branch: 'branch', switch: 'switch', checkout: 'checkout', restore: 'restore', merge: 'merge', reset: 'reset',
        clone: 'clone', remote: 'remote', fetch: 'fetch', pull: 'pull', push: 'push', config: 'config',
      };
      if (!cmd || cmd === 'help' || cmd === '--help') {
        this.say('usage: git <command> [<args>]', '', 'Commands simulated in this lab:',
          '   init, clone, status, add, rm, commit, log, diff, show, restore, reset',
          '   branch, switch, checkout, merge, remote, fetch, pull, push, config',
          '', 'Other Git commands (rebase, stash, tag, cherry-pick, ...) are not simulated here.');
        return;
      }
      if (cmd === '--version' || cmd === 'version') { this.say('git version 2.43.0 (Automation Sysadmin simulator)'); return; }
      if (!map[cmd]) this.refuse(`git: '${cmd}' is not simulated in this lab. Supported: ${Object.keys(map).join(', ')}.`);
      this['cmd_' + map[cmd]](args);
    }

    cmd_init(args) {
      const dir = args.filter(a => !a.startsWith('-'))[0];
      const target = dir ? this.fromCwdWorkspace(dir) : this.cwd;
      const existed = Boolean(this.w.repos[target]);
      if (!existed) this.w.repos[target] = newRepo(this.w.config['init.defaultBranch']);
      this.say(`${existed ? 'Reinitialized existing' : 'Initialized empty'} Git repository in /home/netops/lab/${target ? target + '/' : ''}.git/`);
    }
    fromCwdWorkspace(p) {
      const parts = (this.cwd ? this.cwd.split('/') : []).concat(p.split('/'));
      const out = []; for (const x of parts) { if (!x || x === '.') continue; if (x === '..') out.pop(); else out.push(x); }
      return out.join('/');
    }

    // Classify files for status: staged (index vs HEAD), unstaged (work vs index), untracked.
    changes() {
      const head = this.headTree(), idx = this.r.index, work = this.work(), ign = this.ignored();
      const staged = [], unstaged = [], untracked = [];
      const unmerged = new Set(this.r.merge ? this.r.merge.conflicts : []);
      for (const p of new Set([...Object.keys(head), ...Object.keys(idx)])) {
        if (unmerged.has(p)) continue;
        if (!(p in head)) staged.push(['new file', p]);
        else if (!(p in idx)) staged.push(['deleted', p]);
        else if (head[p] !== idx[p]) staged.push(['modified', p]);
      }
      for (const p of Object.keys(idx)) {
        if (unmerged.has(p)) continue;
        if (!(p in work)) unstaged.push(['deleted', p]);
        else if (blobId(work[p]) !== idx[p]) unstaged.push(['modified', p]);
      }
      const untrackedFiles = Object.keys(work).filter(p => !(p in idx) && !unmerged.has(p) && !ign(p)).sort();
      // Collapse a directory with no tracked files into "dir/".
      const tracked = Object.keys(idx);
      const seen = new Set();
      for (const p of untrackedFiles) {
        const parts = p.split('/');
        let shown = p;
        for (let i = 1; i < parts.length; i++) {
          const d = parts.slice(0, i).join('/');
          if (!tracked.some(t => t.startsWith(d + '/'))) { shown = d + '/'; break; }
        }
        if (!seen.has(shown)) { seen.add(shown); untracked.push(shown); }
      }
      const by = (a, b) => (a[1] < b[1] ? -1 : 1);
      return { staged: staged.sort(by), unstaged: unstaged.sort(by), untracked, unmerged: [...unmerged].sort() };
    }
    trackingLines() {
      const b = this.branchName(), t = b && this.r.tracking[b];
      if (!t) return [];
      const up = `${t.remote}/${t.merge}`, upId = this.r.remoteRefs[up];
      if (!upId) return [`Your branch is based on '${up}', but the upstream is gone.`, '  (use "git branch --unset-upstream" to fixup)'];
      const mine = this.headId();
      const A = this.ancestors([mine]), U = this.ancestors([upId]);
      const ahead = [...A].filter(x => !U.has(x)).length, behind = [...U].filter(x => !A.has(x)).length;
      if (!ahead && !behind) return [`Your branch is up to date with '${up}'.`];
      if (ahead && !behind) return [`Your branch is ahead of '${up}' by ${plural(ahead, 'commit', 'commits')}.`, '  (use "git push" to publish your local commits)'];
      if (behind && !ahead) return [`Your branch is behind '${up}' by ${plural(behind, 'commit', 'commits')}, and can be fast-forwarded.`, '  (use "git pull" to update your local branch)'];
      return [`Your branch and '${up}' have diverged,`, `and have ${ahead} and ${behind} different commits each, respectively.`, '  (use "git pull" if you want to integrate the remote branch with yours)'];
    }
    cmd_status(args) {
      this.need();
      const c = this.changes();
      if (args.includes('-s') || args.includes('--short')) {
        const rows = new Map();
        for (const [k, p] of c.staged) rows.set(p, [{ 'new file': 'A', deleted: 'D', modified: 'M' }[k], ' ']);
        for (const [k, p] of c.unstaged) { const r = rows.get(p) || [' ', ' ']; r[1] = k === 'deleted' ? 'D' : 'M'; rows.set(p, r); }
        for (const p of c.unmerged) rows.set(p, ['U', 'U']);
        for (const p of [...rows.keys()].sort()) this.say(rows.get(p).join('') + ' ' + p);
        for (const p of c.untracked) this.say('?? ' + p);
        return;
      }
      const b = this.branchName();
      const L = [b ? `On branch ${b}` : `HEAD detached at ${short(this.headId())}`];
      const track = this.trackingLines();
      if (track.length) L.push(...track, '');
      const noCommits = !this.headId();
      if (noCommits) L.push('', 'No commits yet', '');
      if (this.r.merge) {
        if (c.unmerged.length) L.push('You have unmerged paths.', '  (fix conflicts and run "git commit")', '  (use "git merge --abort" to abort the merge)', '');
        else L.push('All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)', '');
      }
      if (c.staged.length) {
        L.push('Changes to be committed:');
        if (!this.r.merge) L.push(noCommits ? '  (use "git rm --cached <file>..." to unstage)' : '  (use "git restore --staged <file>..." to unstage)');
        for (const [k, p] of c.staged) L.push(`\t${(k + ':').padEnd(12)}${p}`);
        L.push('');
      }
      if (c.unmerged.length) {
        L.push('Unmerged paths:', '  (use "git add <file>..." to mark resolution)');
        for (const p of c.unmerged) L.push(`\tboth modified:   ${p}`);
        L.push('');
      }
      if (c.unstaged.length) {
        L.push('Changes not staged for commit:', '  (use "git add' + (c.unstaged.some(x => x[0] === 'deleted') ? '/rm' : '') + ' <file>..." to update what will be committed)', '  (use "git restore <file>..." to discard changes in working directory)');
        for (const [k, p] of c.unstaged) L.push(`\t${(k + ':').padEnd(12)}${p}`);
        L.push('');
      }
      if (c.untracked.length) {
        L.push('Untracked files:', '  (use "git add <file>..." to include in what will be committed)');
        for (const p of c.untracked) L.push('\t' + p);
        L.push('');
      }
      if (c.staged.length) { /* Git ends with the blank line after the last section */ }
      else if (c.unstaged.length || c.unmerged.length) L.push('no changes added to commit (use "git add" and/or "git commit -a")');
      else if (c.untracked.length) L.push('nothing added to commit but untracked files present (use "git add" to track)');
      else if (noCommits) L.push('nothing to commit (create/copy files and use "git add" to track)');
      else L.push('nothing to commit, working tree clean');
      // A blank line never appears twice in a row.
      for (const l of L) if (!(l === '' && this.out[this.out.length - 1] === '' && this.out.length)) this.out.push(l);
    }
    pathspec(args, opts = {}) {
      const work = this.work(), idx = this.r.index, out = new Set();
      for (const raw of args) {
        const p = this.fromCwd(raw);
        const inDir = x => !p || x === p || x.startsWith(p + '/');
        const hits = [...new Set([...Object.keys(work), ...Object.keys(idx), ...(this.r.merge ? this.r.merge.conflicts : [])])].filter(inDir);
        if (!hits.length && !opts.allowMissing) this.fatal(`pathspec '${raw}' did not match any files`);
        hits.forEach(h => out.add(h));
      }
      return [...out].sort();
    }
    cmd_add(args) {
      this.need();
      const force = args.includes('-f') || args.includes('--force');
      const all = args.includes('-A') || args.includes('--all');
      let paths = args.filter(a => !a.startsWith('-'));
      if (!paths.length && !all) { this.say('Nothing specified, nothing added.', "hint: Maybe you wanted to say 'git add .'?", 'hint: Turn this message off by running', 'hint: "git config advice.addEmptyPathspec false"'); return; }
      if (all && !paths.length) paths = ['.'];
      const ign = this.ignored(), work = this.work();
      const explicitIgnored = [];
      for (const raw of paths) {
        const p = this.fromCwd(raw);
        if (p && p in work && ign(p) && !(p in this.r.index) && !force) explicitIgnored.push(raw);
      }
      if (explicitIgnored.length) {
        this.say('The following paths are ignored by one of your .gitignore files:', ...explicitIgnored, 'hint: Use -f if you really want to add them.', 'hint: Turn this message off by running', 'hint: "git config advice.addIgnoredFile false"');
        this.code = 1;
        return;
      }
      const targets = this.pathspec(paths);
      for (const p of targets) {
        if (p in work) {
          if (ign(p) && !(p in this.r.index) && !force) continue;
          this.r.index[p] = this.w.putBlob(work[p]);
        } else delete this.r.index[p];
        if (this.r.merge) this.r.merge.conflicts = this.r.merge.conflicts.filter(x => x !== p);
      }
    }
    cmd_rm(args) {
      this.need();
      const cached = args.includes('--cached');
      const paths = args.filter(a => !a.startsWith('-'));
      if (!paths.length) this.fatal('No pathspec was given. Which files should I remove?');
      const recursive = args.includes('-r');
      for (const raw of paths) {
        const p = this.fromCwd(raw);
        const hits = Object.keys(this.r.index).filter(x => x === p || x.startsWith(p + '/'));
        if (!hits.length) this.fatal(`pathspec '${raw}' did not match any files`);
        if (hits.some(h => h !== p) && !recursive) this.fatal(`not removing '${raw}' recursively without -r`);
        for (const h of hits) {
          delete this.r.index[h];
          if (!cached) this.delWork(h);
          this.say(`rm '${h}'`);
        }
      }
    }
    commitSummary(id, oldTree, newTree, root) {
      const b = this.branchName();
      const c = this.w.commits[id];
      this.say(`[${b || 'detached HEAD'}${root ? ' (root-commit)' : ''} ${short(id)}] ${c.message.split('\n')[0]}`);
      this.say(...this.statSummary(oldTree, newTree, false));
    }
    fileChanges(oldTree, newTree) {
      const rows = [];
      for (const p of [...new Set([...Object.keys(oldTree), ...Object.keys(newTree)])].sort()) {
        if (oldTree[p] === newTree[p]) continue;
        const { added, removed } = lineCounts(oldTree[p] ? this.w.blobs[oldTree[p]] : '', newTree[p] ? this.w.blobs[newTree[p]] : '');
        rows.push({ p, added, removed, created: !(p in oldTree), deleted: !(p in newTree) });
      }
      return rows;
    }
    statSummary(oldTree, newTree, withBars) {
      const rows = this.fileChanges(oldTree, newTree);
      const out = [];
      if (withBars) {
        const nameW = Math.max(0, ...rows.map(r => r.p.length));
        const numW = Math.max(0, ...rows.map(r => String(r.added + r.removed).length));
        const maxN = Math.max(0, ...rows.map(r => r.added + r.removed));
        const room = 40;
        for (const r of rows) {
          let a = r.added, d = r.removed;
          if (maxN > room) { a = Math.ceil(a * room / maxN); d = Math.ceil(d * room / maxN); }
          out.push(` ${r.p.padEnd(nameW)} | ${String(r.added + r.removed).padStart(numW)} ${'+'.repeat(a)}${'-'.repeat(d)}`.replace(/\s+$/, ''));
        }
      }
      const ins = rows.reduce((s, r) => s + r.added, 0), del = rows.reduce((s, r) => s + r.removed, 0);
      let line = ` ${plural(rows.length, 'file changed', 'files changed')}`;
      if (ins || !del) line += `, ${plural(ins, 'insertion(+)', 'insertions(+)')}`;
      if (del) line += `, ${plural(del, 'deletion(-)', 'deletions(-)')}`;
      if (rows.length) out.push(line);
      for (const r of rows) { if (r.created) out.push(` create mode 100644 ${r.p}`); if (r.deleted) out.push(` delete mode 100644 ${r.p}`); }
      return out;
    }
    cmd_commit(args) {
      this.need();
      let msg = null, all = false, noEdit = false;
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-m' || a === '--message') { msg = (msg ? msg + '\n\n' : '') + (args[++i] ?? this.fatal("switch `m' requires a value")); }
        else if (/^-m./.test(a)) msg = a.slice(2);
        else if (a === '-a' || a === '--all') all = true;
        else if (a === '-am') { all = true; msg = args[++i] ?? this.fatal("switch `m' requires a value"); }
        else if (a === '--no-edit') noEdit = true;
        else if (a === '--amend') this.refuse('git commit --amend is not simulated in this lab.');
        else if (a.startsWith('-')) this.refuse(`git commit ${a} is not simulated in this lab.`);
      }
      if (this.r.merge && this.r.merge.conflicts.length) {
        this.code = 128;
        this.say('error: Committing is not possible because you have unmerged files.', "hint: Fix them up in the work tree, and then use 'git add/rm <file>'", 'hint: as appropriate to mark resolution and make a commit.', 'fatal: Exiting because of an unresolved conflict.');
        for (const p of this.r.merge.conflicts) this.say(`U\t${p}`);
        return;
      }
      if (all) { const work = this.work(); for (const p of Object.keys(this.r.index)) { if (p in work) this.r.index[p] = this.w.putBlob(work[p]); else delete this.r.index[p]; } }
      if (msg == null) {
        if (this.r.merge) msg = this.r.merge.message;
        else this.refuse('Aborting commit: this lab has no text editor for commit messages.\nUse: git commit -m "your message"');
      }
      if (!msg.trim()) { this.code = 1; this.say('Aborting commit due to empty commit message.'); return; }
      const head = this.headId(), headTree = this.headTree();
      const tree = { ...this.r.index };
      if (!this.r.merge && head && JSON.stringify(sortObj(tree)) === JSON.stringify(sortObj(headTree))) {
        this.code = 1;
        this.cmd_status([]);
        return;
      }
      if (!head && !Object.keys(tree).length) { this.code = 1; this.cmd_status([]); return; }
      const parents = head ? [head] : [];
      if (this.r.merge) parents.push(this.r.merge.head);
      const id = this.w.makeCommit(tree, parents, msg);
      this.moveHead(id);
      const wasMerge = Boolean(this.r.merge);
      this.r.merge = null;
      if (wasMerge) this.say(`[${this.branchName() || 'detached HEAD'} ${short(id)}] ${msg.split('\n')[0]}`);
      else this.commitSummary(id, headTree, tree, !head);
      void noEdit;
    }
    moveHead(id) { const b = this.branchName(); if (b) this.r.branches[b] = id; else this.r.head = { detached: id }; }
    decorations(id) {
      const refs = [];
      for (const [b, c] of Object.entries(this.r.branches)) if (c === id) refs.push(['refs/heads/' + b, b]);
      for (const [b, c] of Object.entries(this.r.remoteRefs)) if (c === id) refs.push(['refs/remotes/' + b, b]);
      if (this.r.remoteHead && this.r.remoteRefs[this.r.remoteHead.target] === id) refs.push([`refs/remotes/${this.r.remoteHead.remote}/HEAD`, `${this.r.remoteHead.remote}/HEAD`]);
      refs.sort((a, b) => (a[0] < b[0] ? -1 : 1)).reverse();
      const names = refs.map(r => r[1]);
      if (this.headId() === id) {
        const b = this.branchName();
        if (b) { names.splice(names.indexOf(b), 1); names.unshift('HEAD -> ' + b); } else names.unshift('HEAD');
      }
      return names.length ? ` (${names.join(', ')})` : '';
    }
    walk(starts) { // reverse chronological, like git log's default order
      const seen = new Set(), out = [];
      let frontier = starts.filter(Boolean);
      while (frontier.length) {
        frontier.sort((a, b) => this.w.commits[b].time - this.w.commits[a].time);
        const id = frontier.shift();
        if (seen.has(id)) continue;
        seen.add(id); out.push(id);
        for (const p of this.w.commits[id].parents) if (!seen.has(p)) frontier.push(p);
      }
      return out;
    }
    cmd_log(args) {
      this.need();
      let oneline = false, limit = Infinity, all = false, patch = false;
      const revs = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '--oneline') oneline = true;
        else if (a === '-n' || a === '--max-count') limit = Number(args[++i]);
        else if (/^-\d+$/.test(a)) limit = Number(a.slice(1));
        else if (/^--max-count=\d+$/.test(a)) limit = Number(a.split('=')[1]);
        else if (a === '--all') all = true;
        else if (a === '--decorate') { /* decorations are always shown, as in a terminal */ }
        else if (a === '-p' || a === '--patch') patch = true;
        else if (a === '--graph') this.refuse('git log --graph is not simulated in this lab. Try git log --oneline --all.');
        else if (a.startsWith('-')) this.refuse(`git log ${a} is not simulated in this lab.`);
        else revs.push(a);
      }
      const head = this.headId();
      if (!head && !revs.length) this.fatal(`your current branch '${this.branchName()}' does not have any commits yet`);
      const starts = all ? [...Object.values(this.r.branches), ...Object.values(this.r.remoteRefs), head] : revs.length ? revs.map(r => this.resolve(r)) : [head];
      const ids = this.walk(starts).slice(0, limit);
      ids.forEach((id, n) => {
        const c = this.w.commits[id];
        if (oneline) { this.say(`${short(id)}${this.decorations(id)} ${c.message.split('\n')[0]}`); if (patch) this.say(...this.patchLines(c.parents[0] ? this.w.commits[c.parents[0]].tree : {}, c.tree)); return; }
        if (n) this.say('');
        this.say(`commit ${id}${this.decorations(id)}`);
        if (c.parents.length > 1) this.say('Merge: ' + c.parents.map(short).join(' '));
        this.say(`Author: ${c.author.name} <${c.author.email}>`, `Date:   ${fmtDate(c.time)}`, '');
        for (const l of c.message.replace(/\n$/, '').split('\n')) this.say(l ? '    ' + l : '');
        if (patch && c.parents.length <= 1) { this.say(''); this.say(...this.patchLines(c.parents[0] ? this.w.commits[c.parents[0]].tree : {}, c.tree)); }
      });
    }
    patchLines(oldTree, newTree, only) {
      const out = [];
      for (const p of [...new Set([...Object.keys(oldTree), ...Object.keys(newTree)])].sort()) {
        if (only && !only.some(o => !o || p === o || p.startsWith(o + '/'))) continue;
        const a = oldTree[p], b = newTree[p];
        if (a === b) continue;
        const { hunks } = unifiedHunks(a ? this.w.blobs[a] : '', b ? this.w.blobs[b] : '');
        out.push(`diff --git a/${p} b/${p}`);
        if (!a) out.push('new file mode 100644', `index 0000000..${short(b)}`);
        else if (!b) out.push('deleted file mode 100644', `index ${short(a)}..0000000`);
        else out.push(`index ${short(a)}..${short(b)} 100644`);
        if (!hunks.length) continue;
        out.push(a ? `--- a/${p}` : '--- /dev/null', b ? `+++ b/${p}` : '+++ /dev/null');
        for (const h of hunks) out.push(h.header, ...h.lines);
      }
      return out;
    }
    cmd_diff(args) {
      this.need();
      const dd = args.indexOf('--');
      const paths = (dd >= 0 ? args.slice(dd + 1) : []).map(p => this.fromCwd(p));
      const rest = dd >= 0 ? args.slice(0, dd) : args;
      const staged = rest.includes('--staged') || rest.includes('--cached');
      const stat = rest.includes('--stat');
      const nameOnly = rest.includes('--name-only');
      const bad = rest.find(a => a.startsWith('-') && !['--staged', '--cached', '--stat', '--name-only'].includes(a));
      if (bad) this.refuse(`git diff ${bad} is not simulated in this lab.`);
      const revs = [], more = [];
      for (const a of rest.filter(x => !x.startsWith('-'))) { if (this.resolve(a, true)) revs.push(a); else more.push(this.fromCwd(a)); }
      const only = [...paths, ...more];
      const workTree = () => { const t = {}; const w = this.work(); const ign = this.ignored(); for (const [p, txt] of Object.entries(w)) if (p in this.r.index || !ign(p)) { if (p in this.r.index) t[p] = this.w.putBlob(txt); } return t; };
      let a, b;
      if (revs.length === 2) { a = this.w.commits[this.resolve(revs[0])].tree; b = this.w.commits[this.resolve(revs[1])].tree; }
      else if (revs.length === 1) { a = this.w.commits[this.resolve(revs[0])].tree; b = staged ? this.r.index : workTree(); }
      else if (staged) { a = this.headTree(); b = this.r.index; }
      else { a = this.r.index; b = workTree(); }
      if (stat) { const rows = this.statSummary(a, b, true).filter(l => !/^ (create|delete) mode/.test(l)); this.say(...rows); return; }
      if (nameOnly) { this.say(...this.fileChanges(a, b).filter(r => !only.length || only.some(o => r.p === o || r.p.startsWith(o + '/'))).map(r => r.p)); return; }
      this.say(...this.patchLines(a, b, only.length ? only : null));
    }
    cmd_show(args) {
      this.need();
      const id = this.resolve(args.find(a => !a.startsWith('-')) || 'HEAD');
      const c = this.w.commits[id];
      this.say(`commit ${id}${this.decorations(id)}`);
      if (c.parents.length > 1) this.say('Merge: ' + c.parents.map(short).join(' '));
      this.say(`Author: ${c.author.name} <${c.author.email}>`, `Date:   ${fmtDate(c.time)}`, '');
      for (const l of c.message.replace(/\n$/, '').split('\n')) this.say(l ? '    ' + l : '');
      if (c.parents.length <= 1) { this.say(''); this.say(...this.patchLines(c.parents[0] ? this.w.commits[c.parents[0]].tree : {}, c.tree)); }
    }
    cmd_branch(args) {
      this.need();
      const flags = args.filter(a => a.startsWith('-')), names = args.filter(a => !a.startsWith('-'));
      if (flags.some(f => f === '-d' || f === '-D' || f === '--delete')) {
        for (const n of names) {
          if (!this.r.branches[n]) this.refuse(`error: branch '${n}' not found`);
          if (n === this.branchName()) this.refuse(`error: Cannot delete branch '${n}' checked out at '/home/netops/lab${this.root ? '/' + this.root : ''}'`);
          const merged = this.ancestors([this.headId()]).has(this.r.branches[n]);
          if (!merged && !flags.includes('-D')) { this.code = 1; this.say(`error: the branch '${n}' is not fully merged.`, `If you are sure you want to delete it, run 'git branch -D ${n}'.`); return; }
          this.say(`Deleted branch ${n} (was ${short(this.r.branches[n])}).`);
          delete this.r.branches[n]; delete this.r.tracking[n];
        }
        return;
      }
      if (flags.some(f => f === '-m' || f === '-M')) {
        const [from, to] = names.length === 1 ? [this.branchName(), names[0]] : names;
        if (!from) this.fatal('cannot rename the current branch while not on any');
        if (this.r.branches[to] && !flags.includes('-M')) this.fatal(`a branch named '${to}' already exists`);
        const id = this.r.branches[from];
        delete this.r.branches[from];
        if (id) this.r.branches[to] = id;
        if (this.r.head === from) this.r.head = to;
        if (this.r.tracking[from]) { this.r.tracking[to] = this.r.tracking[from]; delete this.r.tracking[from]; }
        return;
      }
      const bad = flags.find(f => !['-a', '--all', '-r', '--remotes', '-v', '--list'].includes(f));
      if (bad) this.refuse(`git branch ${bad} is not simulated in this lab.`);
      if (names.length && !flags.includes('--list')) {
        const [n, start] = names;
        if (!/^[A-Za-z0-9._/-]+$/.test(n) || n.startsWith('-') || n.includes('..') || n.endsWith('/') || n.endsWith('.lock')) this.fatal(`'${n}' is not a valid branch name`);
        if (this.r.branches[n]) this.fatal(`a branch named '${n}' already exists`);
        const id = start ? this.resolve(start) : this.headId();
        if (!id) this.fatal(`not a valid object name: '${this.branchName()}'`);
        this.r.branches[n] = id;
        return;
      }
      const verbose = flags.includes('-v');
      const showLocal = !flags.includes('-r') && !flags.includes('--remotes');
      const showRemote = flags.some(f => ['-a', '--all', '-r', '--remotes'].includes(f));
      const line = (mark, name, id) => verbose ? `${mark} ${name} ${short(id)} ${this.w.commits[id].message.split('\n')[0]}` : `${mark} ${name}`;
      if (showLocal) {
        if (!this.headId() && this.branchName()) { /* no commits: git lists nothing */ }
        for (const n of Object.keys(this.r.branches).sort()) this.say(line(n === this.branchName() ? '*' : ' ', n, this.r.branches[n]));
      }
      if (showRemote) {
        const pre = flags.includes('-r') || flags.includes('--remotes') ? '' : 'remotes/';
        if (this.r.remoteHead) this.say(`  ${pre}${this.r.remoteHead.remote}/HEAD -> ${this.r.remoteHead.target}`);
        for (const n of Object.keys(this.r.remoteRefs).sort()) this.say(line(' ', pre + n, this.r.remoteRefs[n]));
      }
    }
    // Move the working tree and index from the current HEAD tree to target tree (refusing to lose local changes).
    checkoutTree(targetTree, verb) {
      const head = this.headTree(), idx = this.r.index, work = this.work();
      const dirty = [];
      for (const p of new Set([...Object.keys(head), ...Object.keys(targetTree)])) {
        if (head[p] === targetTree[p]) continue;
        const localChanged = idx[p] !== head[p] || (p in work ? blobId(work[p]) !== idx[p] : p in idx);
        if (localChanged) dirty.push(p);
        if (!(p in head) && !(p in idx) && p in work && targetTree[p] && blobId(work[p]) !== targetTree[p]) dirty.push(p);
      }
      if (dirty.length) {
        this.code = 1;
        this.say(`error: Your local changes to the following files would be overwritten by ${verb}:`, ...[...new Set(dirty)].sort().map(p => '\t' + p), `Please commit your changes or stash them before you ${verb === 'checkout' ? 'switch branches' : verb}.`, 'Aborting');
        return false;
      }
      for (const p of Object.keys(head)) if (!(p in targetTree)) { delete idx[p]; this.delWork(p); }
      for (const [p, id] of Object.entries(targetTree)) {
        if (head[p] === id) continue;
        idx[p] = id; this.setWork(p, this.w.blobs[id]);
      }
      return true;
    }
    carried() {
      const c = this.changes();
      const rows = new Map();
      for (const [k, p] of [...c.staged, ...c.unstaged]) rows.set(p, k === 'deleted' ? 'D' : k === 'new file' ? 'A' : 'M');
      return [...rows.keys()].sort().map(p => `${rows.get(p)}\t${p}`);
    }
    switchTo(name, create, start) {
      if (this.r.merge) this.fatal('You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.');
      if (create) {
        if (this.r.branches[name]) this.fatal(`a branch named '${name}' already exists`);
        const id = start ? this.resolve(start) : this.headId();
        if (start && id !== this.headId()) { if (!this.checkoutTree(this.w.commits[id].tree, 'checkout')) return; }
        if (id) this.r.branches[name] = id;
        if (start && this.r.remoteRefs[start]) { const [remote, ...rest] = start.split('/'); this.r.tracking[name] = { remote, merge: rest.join('/') }; this.say(`branch '${name}' set up to track '${start}'.`); }
        this.r.head = name;
        this.say(...this.carried());
        this.say(`Switched to a new branch '${name}'`);
        return;
      }
      if (name === this.branchName()) { this.say(...this.carried()); this.say(`Already on '${name}'`); return; }
      if (!this.r.branches[name]) {
        const remote = Object.keys(this.r.remoteRefs).find(r => r.split('/').slice(1).join('/') === name);
        if (remote) return this.switchTo(name, true, remote);
        this.fatal(`invalid reference: ${name}`);
      }
      if (!this.checkoutTree(this.w.commits[this.r.branches[name]].tree, 'checkout')) return;
      this.r.head = name;
      this.say(...this.carried());
      this.say(`Switched to branch '${name}'`);
      const t = this.trackingLines(); if (t.length) this.say(...t);
    }
    cmd_switch(args) {
      this.need();
      const c = args.indexOf('-c') >= 0 ? args.indexOf('-c') : args.indexOf('--create');
      if (c >= 0) { const name = args[c + 1]; if (!name) this.fatal('missing branch name'); return this.switchTo(name, true, args.filter((a, i) => i !== c && i !== c + 1 && !a.startsWith('-'))[0]); }
      if (args.includes('-')) this.refuse('git switch - is not simulated in this lab: name the branch.');
      const name = args.find(a => !a.startsWith('-'));
      if (!name) this.fatal('missing branch or commit argument');
      this.switchTo(name, false);
    }
    cmd_checkout(args) {
      this.need();
      const dd = args.indexOf('--');
      if (dd >= 0) return this.restorePaths(args.slice(dd + 1), false);
      const b = args.indexOf('-b');
      if (b >= 0) return this.switchTo(args[b + 1], true, args.filter((a, i) => i !== b && i !== b + 1 && !a.startsWith('-'))[0]);
      const target = args.find(a => !a.startsWith('-'));
      if (!target) this.fatal('you must specify a branch or file');
      if (this.r.branches[target] || Object.keys(this.r.remoteRefs).some(r => r.split('/').slice(1).join('/') === target)) return this.switchTo(target, false);
      const work = this.work();
      const rel = this.fromCwd(target);
      if (rel in this.r.index || rel in work) return this.restorePaths(args.filter(a => !a.startsWith('-')), false);
      if (this.resolve(target, true)) this.refuse('Checking out a commit (detached HEAD) is not simulated in this lab. Create a branch at it: git switch -c <name> ' + target);
      this.fatal(`pathspec '${target}' did not match any file(s) known to git`);
    }
    restorePaths(paths, staged, source) {
      if (!paths.length) this.fatal('you must specify path(s) to restore');
      const head = source ? this.w.commits[this.resolve(source)].tree : this.headTree();
      for (const raw of paths) {
        const p = this.fromCwd(raw);
        const known = [...new Set([...Object.keys(this.r.index), ...Object.keys(head)])].filter(x => !p || x === p || x.startsWith(p + '/'));
        if (!known.length) this.fatal(`pathspec '${raw}' did not match any file(s) known to git`);
        for (const k of known) {
          if (staged) { if (k in head) this.r.index[k] = head[k]; else delete this.r.index[k]; }
          else {
            const id = source ? head[k] : this.r.index[k];
            if (id) this.setWork(k, this.w.blobs[id]); else this.delWork(k);
          }
        }
      }
    }
    cmd_restore(args) {
      this.need();
      const staged = args.includes('--staged') || args.includes('-S');
      let source = null;
      const rest = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '--source' || args[i] === '-s') source = args[++i];
        else if (args[i].startsWith('--source=')) source = args[i].slice(9);
        else if (args[i] === '--worktree' || args[i] === '-W' || args[i] === '--staged' || args[i] === '-S') { /* handled */ }
        else if (args[i].startsWith('-')) this.refuse(`git restore ${args[i]} is not simulated in this lab.`);
        else rest.push(args[i]);
      }
      this.restorePaths(rest, staged, source);
    }
    cmd_reset(args) {
      this.need();
      const mode = args.includes('--hard') ? 'hard' : args.includes('--soft') ? 'soft' : 'mixed';
      const rest = args.filter(a => !a.startsWith('-'));
      const dd = args.indexOf('--');
      // `git reset <file>` / `git reset HEAD <file>` unstages.
      const maybeRev = rest[0] && this.resolve(rest[0], true);
      const files = dd >= 0 ? args.slice(dd + 1) : maybeRev ? rest.slice(1) : rest;
      if (files.length) { this.restorePaths(files, true, maybeRev ? rest[0] : null); return; }
      const id = maybeRev || this.headId();
      if (!id) this.fatal("ambiguous argument 'HEAD': unknown revision or path not in the working tree.");
      const tree = this.w.commits[id].tree;
      if (mode === 'hard') {
        for (const p of Object.keys(this.r.index)) if (!(p in tree)) this.delWork(p);
        for (const [p, b] of Object.entries(tree)) this.setWork(p, this.w.blobs[b]);
      }
      if (mode !== 'soft') this.r.index = { ...tree };
      this.moveHead(id);
      this.r.merge = null;
      if (mode === 'hard') this.say(`HEAD is now at ${short(id)} ${this.w.commits[id].message.split('\n')[0]}`);
      else if (mode === 'mixed') { const c = this.changes(); if (c.unstaged.length) this.say('Unstaged changes after reset:', ...c.unstaged.map(([k, p]) => `${k === 'deleted' ? 'D' : 'M'}\t${p}`)); }
    }
    cmd_merge(args) {
      this.need();
      if (args.includes('--abort')) {
        if (!this.r.merge) this.fatal('There is no merge to abort (MERGE_HEAD missing).');
        const tree = this.headTree();
        for (const p of new Set([...Object.keys(this.r.index), ...this.r.merge.conflicts])) if (!(p in tree)) this.delWork(p);
        for (const [p, b] of Object.entries(tree)) this.setWork(p, this.w.blobs[b]);
        this.r.index = { ...tree }; this.r.merge = null;
        return;
      }
      if (this.r.merge) this.fatal('You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.');
      let msg = null, noFf = false;
      const rest = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-m') msg = args[++i];
        else if (args[i] === '--no-ff') noFf = true;
        else if (args[i] === '--ff' || args[i] === '--no-edit') { /* default here */ }
        else if (args[i].startsWith('-')) this.refuse(`git merge ${args[i]} is not simulated in this lab.`);
        else rest.push(args[i]);
      }
      if (!rest.length) this.fatal('No remote for the current branch.');
      const name = rest[0];
      const theirs = this.resolve(name, true);
      if (!theirs) { this.code = 1; this.say(`merge: ${name} - not something we can merge`); return; }
      this.mergeCommit(theirs, name, msg || `Merge branch '${name.replace(/^origin\//, '')}'${name.startsWith('origin/') ? ` of ${displayUrl(this.r.remotes.origin)}` : ''}`, noFf, name);
    }
    mergeCommit(theirs, label, message, noFf) {
      const ours = this.headId();
      if (!ours) { // merging into an unborn branch: just take theirs
        this.checkoutTree(this.w.commits[theirs].tree, 'merge'); this.moveHead(theirs); return;
      }
      if (this.ancestors([ours]).has(theirs)) { this.say('Already up to date.'); return; }
      const base = this.mergeBase(ours, theirs);
      const oursTree = this.w.commits[ours].tree, theirsTree = this.w.commits[theirs].tree;
      // Uncommitted changes to files the merge touches stop it, as in Git.
      const work = this.work();
      const touched = Object.keys({ ...oursTree, ...theirsTree }).filter(p => oursTree[p] !== theirsTree[p]);
      const dirty = touched.filter(p => this.r.index[p] !== oursTree[p] || (p in work ? blobId(work[p]) !== this.r.index[p] : p in this.r.index));
      if (dirty.length) { this.code = 1; this.say('error: Your local changes to the following files would be overwritten by merge:', ...dirty.sort().map(p => '\t' + p), 'Please commit your changes or stash them before you merge.', 'Aborting'); return; }
      if (base === ours && !noFf) {
        this.say(`Updating ${short(ours)}..${short(theirs)}`, 'Fast-forward');
        this.checkoutTree(theirsTree, 'merge');
        this.moveHead(theirs);
        this.say(...this.statSummary(oursTree, theirsTree, true));
        return;
      }
      const baseTree = base ? this.w.commits[base].tree : {};
      const result = {}, conflicts = [];
      for (const p of [...new Set([...Object.keys(baseTree), ...Object.keys(oursTree), ...Object.keys(theirsTree)])].sort()) {
        const b = baseTree[p], o = oursTree[p], t = theirsTree[p];
        if (o === t) { if (o) result[p] = o; continue; }
        if (b === o) { if (t) result[p] = t; continue; }
        if (b === t) { if (o) result[p] = o; continue; }
        if (!o || !t) { // modified on one side, deleted on the other
          conflicts.push(p); result[p] = o || t;
          this.say(`CONFLICT (modify/delete): ${p} deleted in ${o ? label : 'HEAD'} and modified in ${o ? 'HEAD' : label}.  Version ${o ? 'HEAD' : label} of ${p} left in tree.`);
          continue;
        }
        this.say(`Auto-merging ${p}`);
        const m = merge3(b ? this.w.blobs[b] : '', this.w.blobs[o], this.w.blobs[t], ['HEAD', label]);
        result[p] = this.w.putBlob(m.text);
        if (m.conflict) { conflicts.push(p); this.say(`CONFLICT (${b ? 'content' : 'add/add'}): Merge conflict in ${p}`); }
      }
      // Write the result: clean files to index and work; conflicted ones to the work tree only.
      for (const p of Object.keys(oursTree)) if (!(p in result)) { delete this.r.index[p]; this.delWork(p); }
      for (const [p, id] of Object.entries(result)) {
        this.setWork(p, this.w.blobs[id]);
        if (!conflicts.includes(p)) this.r.index[p] = id;
      }
      if (conflicts.length) {
        // Git keeps these comment lines when the merge is committed without an editor (--no-edit).
        this.r.merge = { head: theirs, message: `${message}\n\n# Conflicts:\n${conflicts.map(p => '#\t' + p).join('\n')}`, conflicts };
        this.code = 1;
        this.say('Automatic merge failed; fix conflicts and then commit the result.');
        return;
      }
      const id = this.w.makeCommit({ ...this.r.index }, [ours, theirs], message);
      this.moveHead(id);
      this.say("Merge made by the 'ort' strategy.");
      this.say(...this.statSummary(oursTree, this.w.commits[id].tree, true));
    }
    cmd_remote(args) {
      this.need();
      if (!args.length) { this.say(...Object.keys(this.r.remotes).sort()); return; }
      if (args[0] === '-v') { for (const [n, u] of Object.entries(this.r.remotes)) this.say(`${n}\t${u} (fetch)`, `${n}\t${u} (push)`); return; }
      if (args[0] === 'add') {
        const [n, u] = args.slice(1);
        if (!n || !u) this.fatal('usage: git remote add <name> <url>');
        if (this.r.remotes[n]) this.fatal(`remote ${n} already exists.`);
        this.r.remotes[n] = u; return;
      }
      if (args[0] === 'get-url') { const u = this.r.remotes[args[1]]; if (!u) this.fatal(`No such remote '${args[1]}'`); this.say(u); return; }
      this.refuse(`git remote ${args[0]} is not simulated in this lab.`);
    }
    server(url) {
      const srv = this.w.servers[url] || this.w.servers[url.replace(/\.git$/, '')] || this.w.servers[url + '.git'];
      if (!srv) this.fatal(`repository '${url}' not found`);
      return srv;
    }
    clone(url, dir, quiet) {
      if (!url) this.fatal('You must specify a repository to clone.');
      const srv = this.server(url);
      const name = dir != null ? this.fromCwdWorkspace(dir) : this.fromCwdWorkspace(url.replace(/\/$/, '').split('/').pop().replace(/\.git$/, ''));
      if (Object.keys(this.files).some(p => p === name || (name && p.startsWith(name + '/'))) || this.w.repos[name] || (!name && Object.keys(this.files).length))
        this.fatal(`destination path '${name || '.'}' already exists and is not an empty directory.`);
      if (!quiet) this.say(`Cloning into '${dir === '.' ? '.' : name.split('/').pop()}'...`, 'done.');
      const repo = newRepo(srv.head);
      repo.remotes.origin = url;
      for (const [b, id] of Object.entries(srv.branches)) repo.remoteRefs['origin/' + b] = id;
      repo.remoteHead = { remote: 'origin', target: 'origin/' + srv.head };
      repo.branches[srv.head] = srv.branches[srv.head];
      repo.tracking[srv.head] = { remote: 'origin', merge: srv.head };
      const tree = this.w.commits[srv.branches[srv.head]].tree;
      repo.index = { ...tree };
      this.w.repos[name] = repo;
      for (const [p, id] of Object.entries(tree)) this.files[(name ? name + '/' : '') + p] = this.w.blobs[id];
    }
    cmd_clone(args) {
      const rest = args.filter(a => !a.startsWith('-'));
      this.clone(rest[0], rest[1]);
    }
    fetchRemote(name) {
      const url = this.r.remotes[name];
      if (!url) this.fatal(`'${name}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.`);
      const srv = this.server(url);
      const lines = [];
      for (const [b, id] of Object.entries(srv.branches)) {
        const ref = `${name}/${b}`, old = this.r.remoteRefs[ref];
        if (old === id) continue;
        lines.push(old ? `   ${short(old)}..${short(id)}  ${b.padEnd(10)} -> ${ref}` : ` * [new branch]      ${b.padEnd(10)} -> ${ref}`);
        this.r.remoteRefs[ref] = id;
      }
      if (lines.length) this.say(`From ${displayUrl(url)}`, ...lines);
    }
    cmd_fetch(args) { this.need(); this.fetchRemote(args.find(a => !a.startsWith('-')) || 'origin'); }
    cmd_pull(args) {
      this.need();
      if (args.includes('--rebase') || args.includes('-r')) this.refuse('git pull --rebase is not simulated in this lab. This lab is configured with pull.rebase=false, so git pull merges.');
      const b = this.branchName();
      const t = b && this.r.tracking[b];
      const remote = args.find(a => !a.startsWith('-')) || (t && t.remote) || 'origin';
      const branch = args.filter(a => !a.startsWith('-'))[1] || (t && t.merge);
      if (!branch) {
        this.code = 1;
        this.say('There is no tracking information for the current branch.', 'Please specify which branch you want to merge with.', "See git-pull(1) for details.", '', '    git pull <remote> <branch>', '', 'If you wish to set tracking information for this branch you can do so with:', '', `    git branch --set-upstream-to=${remote}/<branch> ${b}`, '');
        return;
      }
      this.fetchRemote(remote);
      const theirs = this.r.remoteRefs[`${remote}/${branch}`];
      if (!theirs) this.fatal(`couldn't find remote ref ${branch}`);
      this.mergeCommit(theirs, theirs, `Merge branch '${branch}' of ${displayUrl(this.r.remotes[remote])}`, false);
    }
    cmd_push(args) {
      this.need();
      const setUp = args.includes('-u') || args.includes('--set-upstream');
      if (args.includes('--force') || args.includes('-f') || args.includes('--force-with-lease')) this.refuse('Force-pushing is not simulated in this lab (and at Halcyon it is blocked on shared branches).');
      const rest = args.filter(a => !a.startsWith('-'));
      const b = this.branchName();
      if (!b) this.fatal('You are not currently on a branch.');
      const t = this.r.tracking[b];
      if (!rest.length && !t) {
        this.code = 128;
        this.say(`fatal: The current branch ${b} has no upstream branch.`, 'To push the current branch and set the remote as upstream, use', '', `    git push --set-upstream origin ${b}`, '', "To have this happen automatically for branches without a tracking", "upstream, see 'push.autoSetupRemote' in 'git help config'.", '');
        return;
      }
      const remote = rest[0] || t.remote;
      const branch = rest[1] || (t && rest.length < 2 ? t.merge : b);
      const url = this.r.remotes[remote];
      if (!url) this.fatal(`'${remote}' does not appear to be a git repository`);
      const srv = this.server(url);
      const local = this.r.branches[b];
      if (!local) this.fatal(`src refspec ${b} does not match any`);
      const old = srv.branches[branch];
      if (old === local) { this.say('Everything up-to-date'); return; }
      if (old && !this.ancestors([local]).has(old)) {
        this.code = 1;
        const known = this.ancestors([local, ...Object.values(this.r.remoteRefs)]).has(old);
        this.say(`To ${url}`, ` ! [rejected]        ${b} -> ${branch} (${known ? 'non-fast-forward' : 'fetch first'})`, `error: failed to push some refs to '${url}'`);
        if (known) this.say('hint: Updates were rejected because the tip of your current branch is behind', "hint: its remote counterpart. If you want to integrate the remote changes,", "hint: use 'git pull' before pushing again.", "hint: See the 'Note about fast-forwards' in 'git push --help' for details.");
        else this.say('hint: Updates were rejected because the remote contains work that you do not', 'hint: have locally. This is usually caused by another repository pushing to', "hint: the same ref. If you want to integrate the remote changes, use", "hint: 'git pull' before pushing again.", "hint: See the 'Note about fast-forwards' in 'git push --help' for details.");
        return;
      }
      srv.branches[branch] = local;
      this.r.remoteRefs[`${remote}/${branch}`] = local;
      this.say(`To ${url}`, old ? `   ${short(old)}..${short(local)}  ${b} -> ${branch}` : ` * [new branch]      ${b} -> ${branch}`);
      if (setUp) { this.r.tracking[b] = { remote, merge: branch }; this.say(`branch '${b}' set up to track '${remote}/${branch}'.`); }
    }
    cmd_config(args) {
      const list = args.includes('--list') || args.includes('-l');
      const rest = args.filter(a => !a.startsWith('-'));
      if (list) { for (const [k, v] of Object.entries(this.w.config)) this.say(`${k}=${v}`); return; }
      if (!rest.length) this.fatal('usage: git config [--global] <name> [<value>]');
      const [k, v] = rest;
      if (v === undefined) { if (this.w.config[k] === undefined) { this.code = 1; return; } this.say(this.w.config[k]); return; }
      if (!/^[a-z]+\.[A-Za-z.]+$/.test(k)) this.fatal(`invalid key: ${k}`);
      this.w.config[k] = v;
    }
  }

  function newRepo(branch) { return { branches: {}, head: branch || 'main', index: {}, remotes: {}, remoteRefs: {}, tracking: {}, remoteHead: null, merge: null }; }
  function sortObj(o) { return Object.keys(o).sort().reduce((a, k) => { a[k] = o[k]; return a; }, {}); }

  // A snapshot for mission checks (Python reads this as ctx.git).
  function snapshot(world) {
    const repos = {};
    for (const [dir, r] of Object.entries(world.repos)) {
      const s = new Session(world, {}, dir); s.root = dir; s.r = r;
      const head = s.headId();
      repos[dir] = {
        branch: s.branchName(), head, branches: r.branches, remoteRefs: r.remoteRefs, remotes: r.remotes, tracking: r.tracking,
        merging: Boolean(r.merge), conflicts: r.merge ? r.merge.conflicts : [],
        index: Object.fromEntries(Object.entries(r.index).map(([p, id]) => [p, world.blobs[id]])),
        log: head ? s.walk([head]).map(id => { const c = world.commits[id]; return { id, parents: c.parents, message: c.message, author: c.author.name, files: Object.fromEntries(Object.entries(c.tree).map(([p, b]) => [p, world.blobs[b]])) }; }) : [],
      };
    }
    const servers = {};
    for (const [url, srv] of Object.entries(world.servers)) {
      const walker = new Session(world, {}, '');
      servers[url] = { branches: srv.branches, log: Object.fromEntries(Object.entries(srv.branches).map(([b, id]) => [b, walker.walk([id]).map(x => ({ id: x, parents: world.commits[x].parents, message: world.commits[x].message, author: world.commits[x].author.name, files: Object.fromEntries(Object.entries(world.commits[x].tree).map(([p, bb]) => [p, world.blobs[bb]])) }))])) };
    }
    return { repos, servers, config: world.config };
  }

  return { GitWorld, snapshot, blobId, treeId, sha1, unifiedHunks, merge3, splitLines, ignoreMatcher, fmtDate };
});
