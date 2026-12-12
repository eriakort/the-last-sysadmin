// The lab shell for Automation Sysadmin: a small Bash-like command line over
// the workspace files. It runs `python`, `curl` and `git`, plus the file
// commands a script author needs. Commands it does not simulate are refused
// with a clear message rather than imitated.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AutoShell = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NOT_HERE = {
    ansible: 'Ansible cannot run in a browser: it needs SSH or NETCONF connections to real devices. The Ansible missions teach reading and predicting playbooks instead.',
    'ansible-playbook': 'Ansible cannot run in a browser: it needs SSH or NETCONF connections to real devices. The Ansible missions teach reading and predicting playbooks instead.',
    terraform: 'Terraform cannot run in a browser. The Terraform mission teaches reading a plan instead.',
    docker: 'Docker cannot run in a browser. The Docker missions teach reading Dockerfiles and predicting builds instead.',
    ssh: 'SSH needs raw network sockets, which browsers do not allow. Use the RESTCONF API of edge-rtr1 instead.',
    ping: 'ping needs raw network sockets, which browsers do not allow.',
    nano: 'Edit files in the editor above the terminal.', vim: 'Edit files in the editor above the terminal.', vi: 'Edit files in the editor above the terminal.',
    sudo: 'There is nothing to administer here with sudo: this lab has no system services.',
  };

  // ---- tokenizer: quotes, $VAR, operators, redirections ----
  function tokenize(line, env) {
    const toks = [];
    let i = 0, cur = null;
    const push = () => { if (cur !== null) { toks.push({ t: 'w', v: cur }); cur = null; } };
    const expand = (name) => (env[name] !== undefined ? env[name] : '');
    while (i < line.length) {
      const c = line[i];
      if (c === ' ' || c === '\t') { push(); i++; continue; }
      if (c === '#' && cur === null) break;
      if (c === '&' && line[i + 1] === '&') { push(); toks.push({ t: 'op', v: '&&' }); i += 2; continue; }
      if (c === '|' && line[i + 1] === '|') { push(); toks.push({ t: 'op', v: '||' }); i += 2; continue; }
      if (c === '|') { push(); toks.push({ t: 'op', v: '|' }); i++; continue; }
      if (c === ';') { push(); toks.push({ t: 'op', v: ';' }); i++; continue; }
      if (c === '>') { push(); if (line[i + 1] === '>') { toks.push({ t: 'redir', v: '>>' }); i += 2; } else { toks.push({ t: 'redir', v: '>' }); i++; } continue; }
      if (c === '<') { push(); toks.push({ t: 'redir', v: '<' }); i++; continue; }
      if (c === "'") {
        const end = line.indexOf("'", i + 1);
        if (end < 0) throw new Error('unexpected EOF while looking for matching `\'\'');
        cur = (cur || '') + line.slice(i + 1, end); i = end + 1; continue;
      }
      if (c === '"') {
        let j = i + 1, s = '';
        while (j < line.length && line[j] !== '"') {
          if (line[j] === '\\' && '"\\$`'.includes(line[j + 1])) { s += line[j + 1]; j += 2; continue; }
          if (line[j] === '$') { const m = /^\$(\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/.exec(line.slice(j)); if (m) { s += expand(m[2] || m[3]); j += m[0].length; continue; } }
          s += line[j++];
        }
        if (j >= line.length) throw new Error('unexpected EOF while looking for matching `"\'');
        cur = (cur || '') + s; i = j + 1; continue;
      }
      if (c === '\\' && i + 1 < line.length) { cur = (cur || '') + line[i + 1]; i += 2; continue; }
      if (c === '$') {
        const m = /^\$(\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*)|\?)/.exec(line.slice(i));
        if (m) { cur = (cur || '') + (m[0] === '$?' ? String(env['?'] ?? 0) : expand(m[2] || m[3])); i += m[0].length; continue; }
      }
      cur = (cur || '') + c; i++;
    }
    push();
    return toks;
  }

  // Split into commands joined by &&, ||, ; where each command is a pipeline of 1+ stages joined by |.
  function parse(line, env) {
    const toks = tokenize(line, env);
    const cmds = [];
    let stages = [];
    let cur = { argv: [], redirs: [] };
    let join = null;
    const finishStage = () => { stages.push(cur); cur = { argv: [], redirs: [] }; };
    const finishCmd = nextJoin => {
      finishStage();
      if (stages.length > 1 && stages.some(s => !s.argv.length)) throw new Error('syntax error near unexpected token `|\'');
      const first = stages[0];
      cmds.push({ argv: first.argv, redirs: first.redirs, stages, join });
      stages = [];
      join = nextJoin;
    };
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (tk.t === 'op') {
        if (tk.v === '|') {
          if (!cur.argv.length) throw new Error('syntax error near unexpected token `|\'');
          finishStage();
          continue;
        }
        finishCmd(tk.v);
        continue;
      }
      if (tk.t === 'redir') {
        const target = toks[k + 1];
        if (!target || target.t !== 'w') throw new Error('syntax error near unexpected token `newline\'');
        cur.redirs.push({ op: tk.v, file: target.v }); k++; continue;
      }
      cur.argv.push(tk.v);
    }
    finishCmd(null);
    return cmds.filter((c, n) => c.stages.some(s => s.argv.length) || n === 0);
  }

  function normPath(cwd, p) {
    if (p === '~' || p.startsWith('~/')) p = p === '~' ? '' : p.slice(2);
    if (p.startsWith('/home/netops/lab')) p = p.slice('/home/netops/lab'.length);
    const parts = (p.startsWith('/') ? [] : (cwd ? cwd.split('/') : [])).concat(p.split('/'));
    const out = [];
    for (const x of parts) { if (!x || x === '.') continue; if (x === '..') { if (!out.length) return null; out.pop(); } else out.push(x); }
    return out.join('/');
  }

  class LabShell {
    // ws: { files: {path: text}, dirs: Set, cwd, env: {} }
    // hooks: { git: GitWorld, python(spec) -> Promise<{code, out}>, http(request) -> Promise<response>, print(text, cls) }
    constructor(ws, hooks) {
      this.ws = ws; this.h = hooks;
      if (!this.ws.dirs) this.ws.dirs = new Set();
      if (!this.ws.history) this.ws.history = [];
    }
    get cwd() { return this.ws.cwd || ''; }
    prompt() { return `netops@automation:~/lab${this.cwd ? '/' + this.cwd : ''}$`; }
    isDir(p) { if (p === '') return true; if (this.ws.dirs.has(p)) return true; return Object.keys(this.ws.files).some(f => f.startsWith(p + '/')) || Boolean(this.h.git && this.h.git.repos[p] !== undefined); }
    isFile(p) { return Object.prototype.hasOwnProperty.call(this.ws.files, p); }
    entries(dir) {
      const pre = dir ? dir + '/' : '';
      const names = new Map();
      for (const f of Object.keys(this.ws.files)) if (f.startsWith(pre)) { const rest = f.slice(pre.length); const n = rest.split('/')[0]; names.set(n, rest.includes('/') ? 'dir' : 'file'); }
      for (const d of this.ws.dirs) if (d.startsWith(pre) && d !== dir) { const n = d.slice(pre.length).split('/')[0]; if (!names.has(n)) names.set(n, 'dir'); }
      if (this.h.git) for (const r of Object.keys(this.h.git.repos)) if (r.startsWith(pre) && r !== dir && r) { const n = r.slice(pre.length).split('/')[0]; if (!names.has(n)) names.set(n, 'dir'); }
      return names;
    }

    async exec(line) {
      line = line.trim();
      if (!line) return 0;
      this.ws.history.push(line);
      let cmds;
      try { cmds = parse(line, { ...this.ws.env, '?': this.ws.lastCode }); } catch (e) { this.h.print('bash: ' + e.message, 'err'); return (this.ws.lastCode = 2); }
      let code = 0;
      for (const c of cmds) {
        if (c.join === '&&' && code !== 0) continue;
        if (c.join === '||' && code === 0) continue;
        code = await this.runPipeline(c.stages || [{ argv: c.argv, redirs: c.redirs }]);
        this.ws.lastCode = code;
      }
      return code;
    }

    async runPipeline(stages) {
      let stdin = null;
      let code = 0;
      for (let idx = 0; idx < stages.length; idx++) {
        const isLast = idx === stages.length - 1;
        const stage = stages[idx];
        const out = await this.runStage(stage, stdin, !isLast);
        code = out.code;
        stdin = out.stdout;
      }
      return code;
    }

    async run(c) {
      return this.runPipeline(c.stages || [{ argv: c.argv, redirs: c.redirs }]);
    }

    async runStage(c, stdin, pipedOut) {
      const [cmd, ...args] = c.argv;
      if (!cmd) return { code: 0, stdout: '' };
      const outRedir = c.redirs.find(r => r.op === '>' || r.op === '>>');
      if (c.redirs.some(r => r.op === '<')) { this.h.print('bash: input redirection (<) is not simulated in this lab.', 'err'); return { code: 2, stdout: '' }; }
      const capture = Boolean(outRedir || pipedOut);
      let buffer = '';
      const print = capture ? ((t, cls) => { if (cls === 'err' || cls === 'note') this.h.print(t, cls); else buffer += t.endsWith('\n') ? t : t + '\n'; }) : this.h.print;
      let code;
      try {
        code = await this.command(cmd, args, print, capture, stdin);
      } catch (e) {
        this.h.print(String(e.message || e), 'err');
        code = 1;
      }
      if (outRedir) {
        const p = normPath(this.cwd, outRedir.file);
        if (p == null || this.isDir(p)) { this.h.print(`bash: ${outRedir.file}: Is a directory`, 'err'); return { code: 1, stdout: '' }; }
        if (this.noNewline) { buffer = buffer.replace(/\n$/, ''); this.noNewline = false; }
        this.ws.files[p] = (outRedir.op === '>>' && this.isFile(p) ? this.ws.files[p] : '') + buffer;
        return { code, stdout: '' };
      }
      return { code, stdout: buffer };
    }

    async command(cmd, args, print, redirected, stdin) {
      const err = t => print(t, 'err');
      const P = a => normPath(this.cwd, a);
      switch (cmd) {
        case 'help': print(HELP); return 0;
        case 'clear': this.h.clear && this.h.clear(); return 0;
        case 'pwd': print('/home/netops/lab' + (this.cwd ? '/' + this.cwd : '')); return 0;
        case 'cd': {
          const p = args[0] ? P(args[0]) : '';
          if (p === null) { err('bash: cd: you can only move around inside ~/lab in this trainer'); return 1; }
          if (!this.isDir(p)) { err(`bash: cd: ${args[0]}: No such file or directory`); return 1; }
          this.ws.cwd = p; return 0;
        }
        case 'ls': {
          const all = args.some(a => /^-[a-zA-Z]*a/.test(a)), long = args.some(a => /^-[a-zA-Z]*l/.test(a));
          const targets = args.filter(a => !a.startsWith('-'));
          let code = 0;
          for (const t of targets.length ? targets : ['.']) {
            const p = P(t);
            if (p !== null && this.isFile(p)) { print(long ? lsLong(t, this.ws.files[p]) : t); continue; }
            if (p === null || !this.isDir(p)) { err(`ls: cannot access '${t}': No such file or directory`); code = 2; continue; }
            const ent = [...this.entries(p).entries()].filter(([n]) => all || !n.startsWith('.')).sort((a, b) => a[0].localeCompare(b[0]));
            if (all && this.h.git && this.h.git.repos[p] !== undefined) ent.unshift(['.git', 'dir']);
            if (targets.length > 1) print(t + ':');
            if (long) for (const [n, k] of ent) print(k === 'dir' ? `drwxr-xr-x 2 netops netops 4096 Dec 14 09:00 ${n}` : lsLong(n, this.ws.files[(p ? p + '/' : '') + n]));
            else if (ent.length) print(ent.map(([n, k]) => (k === 'dir' && !redirected ? n + '/' : n)).join('  '));
          }
          return code;
        }
        case 'tree': {
          const p = P(args[0] || '.');
          if (p === null || !this.isDir(p)) { err(`${args[0]} [error opening dir]`); return 2; }
          const lines = ['.'];
          let nd = 0, nf = 0;
          const walk = (dir, pre) => {
            const ent = [...this.entries(dir).entries()].filter(([n]) => !n.startsWith('.')).sort((a, b) => a[0].localeCompare(b[0]));
            ent.forEach(([n, k], i) => { const last = i === ent.length - 1; lines.push(pre + (last ? '└── ' : '├── ') + n); if (k === 'dir') { nd++; walk((dir ? dir + '/' : '') + n, pre + (last ? '    ' : '│   ')); } else nf++; });
          };
          walk(p, '');
          lines.push('', `${nd} director${nd === 1 ? 'y' : 'ies'}, ${nf} file${nf === 1 ? '' : 's'}`);
          print(lines.join('\n'));
          return 0;
        }
        case 'cat': case 'head': case 'tail': case 'wc': {
          let n = 10, lc = false;
          const files = [];
          for (let i = 0; i < args.length; i++) {
            if ((cmd === 'head' || cmd === 'tail') && args[i] === '-n') n = Number(args[++i]);
            else if ((cmd === 'head' || cmd === 'tail') && /^-\d+$/.test(args[i])) n = Number(args[i].slice(1));
            else if (cmd === 'wc' && args[i] === '-l') lc = true;
            else if (args[i].startsWith('-')) { err(`${cmd}: option ${args[i]} is not simulated in this lab`); return 1; }
            else files.push(args[i]);
          }
          if (!files.length) {
            if (stdin == null) { err(`${cmd}: reading from the keyboard is not simulated in this lab: name a file or pipe with |`); return 1; }
            const t = String(stdin);
            const lines = t.split('\n'); if (t.endsWith('\n')) lines.pop();
            if (cmd === 'cat') print(t.endsWith('\n') ? t.slice(0, -1) : t);
            else if (cmd === 'head') print(lines.slice(0, n).join('\n'));
            else if (cmd === 'tail') print(lines.slice(-n).join('\n'));
            else print(lc ? String((t.match(/\n/g) || []).length) : `${(t.match(/\n/g) || []).length} ${t.split(/\s+/).filter(Boolean).length} ${new TextEncoder().encode(t).length}`);
            return 0;
          }
          let code = 0;
          for (const f of files) {
            const p = P(f);
            if (p !== null && this.isDir(p) && !this.isFile(p)) { err(`${cmd}: ${f}: Is a directory`); code = 1; continue; }
            if (p === null || !this.isFile(p)) { err(`${cmd}: ${f}: No such file or directory`); code = 1; continue; }
            const t = this.ws.files[p];
            const lines = t.split('\n'); if (t.endsWith('\n')) lines.pop();
            if (cmd === 'cat') print(t.endsWith('\n') ? t.slice(0, -1) : t);
            else if (cmd === 'head') print(lines.slice(0, n).join('\n'));
            else if (cmd === 'tail') print(lines.slice(-n).join('\n'));
            else print(lc ? `${(t.match(/\n/g) || []).length} ${f}` : `${(t.match(/\n/g) || []).length} ${t.split(/\s+/).filter(Boolean).length} ${new TextEncoder().encode(t).length} ${f}`);
          }
          return code;
        }
        case 'grep': {
          let icase = false, invert = false, lineNum = false, countOnly = false, fixed = false, filesWithMatches = false, quiet = false, extRegex = false;
          const pos = [];
          let endOpts = false;
          for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (!endOpts && a === '--') { endOpts = true; continue; }
            if (!endOpts && a === '-e' && args[i + 1] !== undefined) { pos.push(args[++i]); continue; }
            if (!endOpts && a.startsWith('-') && a.length > 1) {
              for (const ch of a.slice(1)) {
                if (ch === 'i') icase = true;
                else if (ch === 'v') invert = true;
                else if (ch === 'n') lineNum = true;
                else if (ch === 'c') countOnly = true;
                else if (ch === 'E') extRegex = true;
                else if (ch === 'F') fixed = true;
                else if (ch === 'l') filesWithMatches = true;
                else if (ch === 'q') quiet = true;
                else { err(`grep: invalid option -- '${ch}'`); return 2; }
              }
              continue;
            }
            pos.push(a);
          }
          const pattern = pos[0];
          const files = pos.slice(1);
          if (pattern === undefined) { err('grep: missing search pattern (usage: grep [-ivncEF] PATTERN [FILE...])'); return 2; }
          let matcher;
          if (fixed) {
            const needle = icase ? pattern.toLowerCase() : pattern;
            matcher = ln => (icase ? ln.toLowerCase() : ln).includes(needle);
          } else {
            let rx;
            try {
              const src = extRegex ? pattern : pattern;
              rx = new RegExp(src, icase ? 'i' : '');
            } catch (e) {
              err(`grep: invalid pattern '${pattern}': ${e.message}`);
              return 2;
            }
            matcher = ln => rx.test(ln);
          }
          const inputs = [];
          let hadErr = false;
          if (!files.length) {
            if (stdin == null) { err('grep: reading from the keyboard is not simulated in this lab: name a file or pipe with |'); return 2; }
            inputs.push({ label: null, text: String(stdin) });
          } else {
            for (const f of files) {
              const p = P(f);
              if (p !== null && this.isDir(p) && !this.isFile(p)) { err(`grep: ${f}: Is a directory`); hadErr = true; continue; }
              if (p === null || !this.isFile(p)) { err(`grep: ${f}: No such file or directory`); hadErr = true; continue; }
              inputs.push({ label: files.length > 1 ? f : null, text: this.ws.files[p] });
            }
          }
          let totalMatches = 0;
          for (const inp of inputs) {
            const rawLines = inp.text.split('\n');
            if (inp.text.endsWith('\n')) rawLines.pop();
            let hits = 0;
            for (let li = 0; li < rawLines.length; li++) {
              const ln = rawLines[li];
              const ok = matcher(ln);
              if (invert ? !ok : ok) {
                hits++;
                totalMatches++;
                if (quiet || filesWithMatches || countOnly) continue;
                let outLine = ln;
                if (lineNum) outLine = `${li + 1}:${outLine}`;
                if (inp.label) outLine = `${inp.label}:${outLine}`;
                print(outLine);
              }
            }
            if (quiet) continue;
            if (filesWithMatches && hits > 0 && inp.label) print(inp.label);
            else if (filesWithMatches && hits > 0 && !inp.label) print('(standard input)');
            else if (countOnly) print(inp.label ? `${inp.label}:${hits}` : String(hits));
          }
          if (hadErr && totalMatches === 0) return 2;
          return totalMatches > 0 ? 0 : 1;
        }
        case 'echo': {
          let a = args, nl = true;
          if (a[0] === '-n') { nl = false; a = a.slice(1); }
          print(a.join(' ') + (nl ? '' : ''));
          return 0;
        }
        case 'printf': {
          if (!args.length) { err('printf: usage: printf FORMAT [ARGUMENTS...]'); return 2; }
          const unescape = t => t.replace(/\\(\\|n|t|r|"|')/g, (_, c) => ({ n: '\n', t: '\t', r: '\r' }[c] || c));
          const fmt = unescape(args[0]);
          const rest = args.slice(1);
          const slots = (fmt.match(/%[sd%]/g) || []).filter(x => x !== '%%').length;
          let outText = '', i = 0;
          do {
            outText += fmt.replace(/%([sd%])/g, (_, k) => (k === '%' ? '%' : k === 'd' ? String(parseInt(rest[i++] || '0', 10) || 0) : (rest[i++] ?? '')));
          } while (slots && i < rest.length);
          // printf adds no newline of its own; the terminal shows the text as is.
          if (redirected) print(outText.endsWith('\n') ? outText.slice(0, -1) : outText); else print(outText.replace(/\n$/, ''));
          if (redirected && !outText.endsWith('\n')) this.noNewline = true;
          return 0;
        }
        case 'touch': for (const a of args) { const p = P(a); if (p === null) { err(`touch: cannot touch '${a}': outside ~/lab`); return 1; } if (!this.isFile(p)) this.ws.files[p] = ''; } return 0;
        case 'mkdir': for (const a of args.filter(x => !x.startsWith('-'))) { const p = P(a); if (p === null) return 1; if (this.isDir(p) && !args.includes('-p')) { err(`mkdir: cannot create directory '${a}': File exists`); return 1; } this.ws.dirs.add(p); } return 0;
        case 'rm': {
          const rec = args.some(a => /^-[a-zA-Z]*r/i.test(a)), force = args.some(a => /^-[a-zA-Z]*f/.test(a));
          for (const a of args.filter(x => !x.startsWith('-'))) {
            const p = P(a);
            if (p === null || p === '') { err(`rm: refusing to remove '${a}'`); return 1; }
            if (this.isFile(p)) { delete this.ws.files[p]; continue; }
            if (this.isDir(p)) {
              if (!rec) { err(`rm: cannot remove '${a}': Is a directory`); return 1; }
              for (const f of Object.keys(this.ws.files)) if (f.startsWith(p + '/')) delete this.ws.files[f];
              for (const d of [...this.ws.dirs]) if (d === p || d.startsWith(p + '/')) this.ws.dirs.delete(d);
              if (this.h.git) for (const r of Object.keys(this.h.git.repos)) if (r === p || r.startsWith(p + '/')) delete this.h.git.repos[r];
              continue;
            }
            if (!force) { err(`rm: cannot remove '${a}': No such file or directory`); return 1; }
          }
          return 0;
        }
        case 'mv': case 'cp': {
          const [a, b] = args.filter(x => !x.startsWith('-'));
          if (!a || !b) { err(`${cmd}: missing file operand`); return 1; }
          const pa = P(a); let pb = P(b);
          if (pa === null || pb === null) return 1;
          if (!this.isFile(pa)) { err(`${cmd}: cannot stat '${a}': No such file or directory`); return 1; }
          if (this.isDir(pb) && !this.isFile(pb)) pb = (pb ? pb + '/' : '') + pa.split('/').pop();
          this.ws.files[pb] = this.ws.files[pa];
          if (cmd === 'mv') delete this.ws.files[pa];
          return 0;
        }
        case 'diff': {
          const files = args.filter(a => !a.startsWith('-'));
          if (files.length !== 2) { err('diff: this lab supports: diff -u <old-file> <new-file>'); return 2; }
          const [pa, pb] = files.map(P);
          for (const [f, p] of [[files[0], pa], [files[1], pb]]) if (p === null || !this.isFile(p)) { err(`diff: ${f}: No such file or directory`); return 2; }
          const { hunks } = this.h.unifiedHunks(this.ws.files[pa], this.ws.files[pb]);
          if (!hunks.length) return 0;
          print([`--- ${files[0]}`, `+++ ${files[1]}`, ...hunks.flatMap(h => [h.header, ...h.lines])].join('\n'));
          return 1;
        }
        case 'env': case 'printenv': {
          const keys = Object.keys(this.ws.env).sort();
          if (cmd === 'printenv' && args[0]) { if (this.ws.env[args[0]] === undefined) return 1; print(this.ws.env[args[0]]); return 0; }
          print(keys.map(k => `${k}=${this.ws.env[k]}`).join('\n'));
          return 0;
        }
        case 'export': for (const a of args) { const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(a); if (m) this.ws.env[m[1]] = m[2]; else if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(a)) { err(`bash: export: \`${a}': not a valid identifier`); return 1; } } return 0;
        case 'unset': for (const a of args) delete this.ws.env[a]; return 0;
        case 'history': print(this.ws.history.map((l, i) => `${String(i + 1).padStart(5)}  ${l}`).join('\n')); return 0;
        case 'python': case 'python3': return this.python(args, print, redirected);
        case 'pip': case 'pip3': {
          if (args[0] === 'list' || args[0] === 'freeze') { print((this.h.libraries || []).map(l => args[0] === 'freeze' ? l.replace(' ', '==') : l).join('\n')); return 0; }
          if (args[0] === '--version' || args[0] === '-V') { print('pip (not available): this lab has a fixed set of libraries'); return 0; }
          if (args[0] === 'install') { err('pip install is not available in this lab: it works offline with a fixed set of libraries.\nInstalled: ' + (this.h.libraries || []).join(', ') + ', plus the Python standard library.\nCisco SDKs such as meraki, dnacentersdk and webexpythonsdk are not installed: the missions use requests directly.'); return 1; }
          err('pip: this lab supports pip list and pip freeze'); return 1;
        }
        case 'curl': return this.curl(args, print);
        case 'git': {
          if (!this.h.git) { err('git is not available in this mission'); return 1; }
          const r = this.h.git.run(args, { files: this.ws.files, cwd: this.cwd });
          if (r.out) print(r.out.replace(/\n$/, ''));
          return r.code;
        }
        case 'exit': case 'logout': print('This terminal stays open: use the other tabs at the top to leave.'); return 0;
        default:
          if (NOT_HERE[cmd]) { err(`${cmd}: ${NOT_HERE[cmd]}`); return 127; }
          if (/^\.\//.test(cmd) || /\.(py|sh)$/.test(cmd)) { err(`bash: ${cmd}: run Python scripts with: python ${cmd.replace(/^\.\//, '')}${cmd.endsWith('.sh') ? '\n(Bash scripts cannot be executed here; the Bash missions teach reading them.)' : ''}`); return 126; }
          err(`bash: ${cmd}: command not found\nType help for the commands this lab simulates.`);
          return 127;
      }
    }

    async python(args, print, redirected) {
      if (!args.length) { print('Interactive Python is not available in this terminal: write code in a .py file and run python <file>.', 'err'); return 2; }
      if (args[0] === '--version' || args[0] === '-V') { print('Python ' + (this.h.pythonVersion || '3')); return 0; }
      if (args[0] === '-c') { if (args[1] === undefined) { print('Argument expected for the -c option', 'err'); return 2; } return (await this.h.python({ code: args[1], argv: args.slice(2), cwd: this.cwd, print, redirected })).code; }
      if (args[0] === '-m') { if (!args[1]) { print('Argument expected for the -m option', 'err'); return 2; } return (await this.h.python({ module: args[1], argv: args.slice(2), cwd: this.cwd, print, redirected })).code; }
      if (args[0].startsWith('-')) { print(`python: option ${args[0]} is not simulated in this lab`, 'err'); return 2; }
      const p = normPath(this.cwd, args[0]);
      if (p === null || !this.isFile(p)) { print(`python: can't open file '/home/netops/lab/${p ?? args[0]}': [Errno 2] No such file or directory`, 'err'); return 2; }
      return (await this.h.python({ file: args[0], argv: args.slice(1), cwd: this.cwd, print, redirected })).code;
    }

    async curl(args, print) {
      const req = { method: null, headers: {}, body: null, url: null };
      let include = false, headOnly = false, verbose = false, fail = false, outFile = null, user = null, jsonMode = false;
      const setHeader = h => { const i = h.indexOf(':'); if (i < 0) throw new Error(`curl: invalid header '${h}'`); const k = h.slice(0, i).trim(), v = h.slice(i + 1).trim(); for (const old of Object.keys(req.headers)) if (old.toLowerCase() === k.toLowerCase()) delete req.headers[old]; if (v) req.headers[k] = v; };
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        const val = () => { if (args[i + 1] === undefined) throw new Error(`curl: option ${a}: requires parameter`); return args[++i]; };
        if (a === '-X' || a === '--request') req.method = val().toUpperCase();
        else if (a === '-H' || a === '--header') setHeader(val());
        else if (a === '-d' || a === '--data' || a === '--data-raw' || a === '--data-binary') { const v = val(); if (v.startsWith('@') && a !== '--data-raw') { const p = normPath(this.cwd, v.slice(1)); if (p === null || !this.isFile(p)) throw new Error(`Warning: Couldn't read data from file "${v.slice(1)}", this makes an empty POST.`); const raw = this.ws.files[p]; req.body = (req.body ? req.body + '&' : '') + (a === '--data-binary' ? raw : raw.replace(/[\r\n]/g, '')); } else req.body = (req.body ? req.body + '&' : '') + v; }
        else if (a === '--json') { req.body = val(); jsonMode = true; }
        else if (a === '-u' || a === '--user') user = val();
        else if (a === '-i' || a === '--include') include = true;
        else if (a === '-I' || a === '--head') { headOnly = true; include = true; }
        else if (a === '-v' || a === '--verbose') verbose = true;
        else if (a === '-f' || a === '--fail') fail = true;
        else if (a === '-o' || a === '--output') outFile = val();
        else if (['-s', '--silent', '-S', '--show-error', '-k', '--insecure', '-L', '--location', '-sS', '-sk', '-ks', '-skL', '-sL', '-Ls'].includes(a)) { /* accepted: no effect in the lab */ }
        else if (/^-[a-zA-Z]{2,}$/.test(a)) { for (const f of a.slice(1)) { if ('sSkL'.includes(f)) continue; if (f === 'i') include = true; else if (f === 'v') verbose = true; else if (f === 'f') fail = true; else throw new Error(`curl: option -${f}: is not simulated in this lab (combine options separately)`); } }
        else if (a.startsWith('-')) throw new Error(`curl: option ${a}: is not simulated in this lab. Supported: -X -H -d --data-raw --json -u -i -I -v -f -o -s -k -L`);
        else if (req.url) throw new Error('curl: this lab handles one URL per command');
        else req.url = a;
      }
      if (!req.url) { print("curl: no URL specified!\ncurl: try 'curl --help' or 'curl --manual' for more information", 'err'); return 2; }
      if (!/^https?:\/\//.test(req.url)) req.url = 'http://' + req.url;
      const has = k => Object.keys(req.headers).some(h => h.toLowerCase() === k);
      if (jsonMode) { if (!has('content-type')) req.headers['Content-Type'] = 'application/json'; if (!has('accept')) req.headers.Accept = 'application/json'; }
      else if (req.body != null && !has('content-type')) req.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      if (user) { const [u, ...pw] = user.split(':'); req.headers.Authorization = 'Basic ' + btoa(u + ':' + pw.join(':')); }
      if (!has('user-agent')) req.headers['User-Agent'] = 'curl/8.5.0';
      if (!has('accept')) req.headers.Accept = '*/*';
      req.method = req.method || (headOnly ? 'HEAD' : req.body != null ? 'POST' : 'GET');
      const res = await this.h.http(req);
      if (res.error) { print(`curl: (6) Could not resolve host: ${new URL(req.url).hostname}\n${res.error}`, 'err'); return 6; }
      if (verbose) {
        const u = new URL(req.url);
        const lines = [`> ${req.method} ${u.pathname}${u.search} HTTP/1.1`, `> Host: ${u.host}`, ...Object.entries(req.headers).map(([k, v]) => `> ${k}: ${v}`), '>'];
        lines.push(`< HTTP/1.1 ${res.status} ${res.reason}`, ...Object.entries(res.headers).map(([k, v]) => `< ${k}: ${v}`), '<');
        print(lines.join('\n'), 'note');
      }
      if (fail && res.status >= 400) { print(`curl: (22) The requested URL returned error: ${res.status}`, 'err'); return 22; }
      let text = '';
      if (include && !verbose) text += `HTTP/1.1 ${res.status} ${res.reason}\n` + Object.entries(res.headers).map(([k, v]) => `${k}: ${v}`).join('\n') + '\n\n';
      if (!headOnly) text += res.body;
      if (outFile) { const p = normPath(this.cwd, outFile); if (p === null) return 23; this.ws.files[p] = res.body; if (include) print(text.split('\n\n')[0]); return 0; }
      if (text) print(text.replace(/\n$/, ''));
      return 0;
    }
  }

  function lsLong(name, text) { const n = new TextEncoder().encode(text || '').length; return `-rw-r--r-- 1 netops netops ${String(n).padStart(5)} Dec 14 09:00 ${name}`; }

  const HELP = `Commands in this lab terminal (a Bash-like shell over your workspace):
  python <file> [args]   run a script        python -m unittest   run tests
  python -m json.tool <file>                 pip list             installed libraries
  curl [-X M] [-H 'K: V'] [-d DATA | --json DATA] [-u user:pass] [-i] [-v] URL
  git <command>          init clone status add rm commit log diff show restore reset
                         branch switch checkout merge remote fetch pull push config
  ls [-a] [-l]  cd  pwd  cat  head  tail  wc  grep [-ivncEF]  tree  echo  printf
  touch  mkdir  rm  mv  cp  diff -u <old> <new>  env  export K=V  unset K  history  clear
  Chain commands with && || ;  pipe stdout with |  and redirect output with > or >>.
Every hostname is answered by the lab's mock APIs: nothing leaves your browser.`;

  return { LabShell, tokenize, parse, normPath, HELP };
});
