// A small, clearly bounded subset of Splunk's Search Processing Language (SPL)
// for AI Security Sysadmin. It runs searches over the seeded lab's events in the
// browser. Commands outside the subset are refused with a reason rather than
// guessed at, so nothing here teaches syntax that real Splunk would reject.
//
// Behaviour copied from Splunk's documentation:
//  - search: field values and terms match case-insensitively; * is a wildcard;
//    OR is evaluated before AND; NOT field=x keeps events without the field,
//    field!=x drops them.
//  - where/eval: comparisons are case-sensitive; AND is evaluated before OR;
//    * is not a wildcard (use like() with % and _); "double quotes" are strings,
//    'single quotes' or bare words are field names.
//  - stats drops events that lack a by-field; values() is sorted and unique.
// Simplified: a bare search term matches anywhere in the raw event text (real
// Splunk matches whole indexed terms), and time pickers are not simulated:
// every search covers the whole lab.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SplLite = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class SplError extends Error {}
  const fail = msg => { throw new SplError(msg); };

  const SUPPORTED = ['search', 'where', 'eval', 'stats', 'table', 'fields', 'sort', 'head', 'tail', 'dedup', 'rename', 'lookup', 'inputlookup', 'reverse'];
  const KNOWN_UNSIMULATED = ['transaction', 'join', 'append', 'appendcols', 'rex', 'regex', 'streamstats', 'eventstats', 'timechart', 'chart', 'bin', 'bucket', 'top', 'rare', 'tstats', 'datamodel', 'spath', 'mvexpand', 'makeresults', 'outputlookup', 'collect', 'sendemail', 'map', 'foreach', 'fillnull', 'xyseries', 'iplocation', 'geostats', 'convert', 'addinfo', 'return', 'format', 'multisearch', 'union'];
  const FUNCS = ['if', 'case', 'like', 'match', 'isnull', 'isnotnull', 'coalesce', 'lower', 'upper', 'len', 'tonumber', 'tostring', 'round', 'abs', 'substr', 'in', 'mvcount', 'mvjoin', 'mvindex', 'mvfind', 'null', 'true', 'false'];
  const AGGS = ['count', 'c', 'dc', 'distinct_count', 'values', 'list', 'min', 'max', 'sum', 'avg', 'mean', 'earliest', 'latest', 'first', 'last'];

  // ---- Splitting the pipeline on | outside quotes and brackets ----
  function splitPipes(q) {
    const parts = []; let cur = '', depth = 0, quote = null;
    for (let i = 0; i < q.length; i++) {
      const c = q[i];
      if (quote) { cur += c; if (c === '\\' && i + 1 < q.length) { cur += q[++i]; continue; } if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'") { quote = c; cur += c; continue; }
      if (c === '(' || c === '[') depth++;
      if (c === ')' || c === ']') depth--;
      if (c === '|' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
      cur += c;
    }
    if (quote) fail('A quoted string is not closed. Check your " and \' characters.');
    parts.push(cur.trim());
    return parts;
  }

  // ---- Values ----
  const isNum = v => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)));
  const str = v => v == null ? '' : Array.isArray(v) ? v.join(' ') : String(v);
  function wildRe(pattern, flags) {
    const esc = String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp('^' + esc + '$', flags);
  }
  function likeRe(pattern) {
    let out = '';
    for (const c of String(pattern)) out += c === '%' ? '.*' : c === '_' ? '.' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('^' + out + '$', 's');
  }

  // ---- search expressions ----
  function tokenizeSearch(s) {
    const toks = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '(' || c === ')') { toks.push({ t: c }); i++; continue; }
      if (c === ',') { toks.push({ t: ',' }); i++; continue; }
      let w = '', quoted = false;
      while (i < s.length && !/[\s(),]/.test(s[i])) {
        if (s[i] === '"') {
          i++; let lit = '';
          while (i < s.length && s[i] !== '"') { if (s[i] === '\\' && i + 1 < s.length) i++; lit += s[i++]; }
          if (s[i] !== '"') fail('A quoted string is not closed.');
          i++; w += '\u0000' + lit + '\u0000'; quoted = true; continue;
        }
        w += s[i++];
      }
      toks.push({ t: 'w', v: w, quoted });
    }
    return toks;
  }
  const unq = w => w.replace(/\u0000/g, '');
  function parseSearch(s) {
    const toks = tokenizeSearch(s); let p = 0;
    const peek = () => toks[p];
    const isOp = (tk, op) => tk && tk.t === 'w' && !tk.quoted && tk.v === op;
    // Precedence for the search command: parentheses, NOT, OR, then AND.
    function andExpr() {
      const items = [orExpr()];
      while (p < toks.length && peek().t !== ')') {
        if (isOp(peek(), 'AND')) { p++; }
        items.push(orExpr());
      }
      return items.length === 1 ? items[0] : { op: 'and', items };
    }
    function orExpr() {
      const items = [notExpr()];
      while (isOp(peek(), 'OR')) { p++; items.push(notExpr()); }
      return items.length === 1 ? items[0] : { op: 'or', items };
    }
    function notExpr() {
      if (isOp(peek(), 'NOT')) { p++; return { op: 'not', item: notExpr() }; }
      return atom();
    }
    function atom() {
      const tk = toks[p++];
      if (!tk) fail('The search ends where a term was expected.');
      if (tk.t === '(') { const e = andExpr(); if (!toks[p] || toks[p].t !== ')') fail('A "(" in the search has no matching ")".'); p++; return e; }
      if (tk.t === ')') fail('Unexpected ")" in the search.');
      if (tk.t === ',') fail('Unexpected "," in the search.');
      if (['AND', 'OR'].includes(tk.v) && !tk.quoted) fail(`"${tk.v}" needs a term on each side.`);
      // field IN (a, b, c)
      if (isOp(peek(), 'IN') && toks[p + 1] && toks[p + 1].t === '(') {
        p += 2; const vals = [];
        while (toks[p] && toks[p].t !== ')') { if (toks[p].t === 'w') vals.push(unq(toks[p].v)); p++; }
        if (!toks[p]) fail('IN ( … ) is not closed.');
        p++;
        return { op: 'in', field: tk.v, vals };
      }
      const m = /^([A-Za-z_][\w.:]*)(!=|<=|>=|=|<|>)(.*)$/s.exec(tk.v);
      if (m && !m[1].includes('\u0000')) {
        if (/^(earliest|latest)$/.test(m[1])) fail('Time modifiers (earliest=, latest=) are not simulated: every search in this lab covers the whole lab.');
        return { op: 'cmp', field: m[1], cmp: m[2], val: unq(m[3]) };
      }
      return { op: 'term', val: unq(tk.v) };
    }
    if (!toks.length) return null;
    const e = andExpr();
    if (p < toks.length) fail('Unexpected "' + (toks[p].v || toks[p].t) + '" in the search.');
    return e;
  }
  function searchMatch(node, ev) {
    if (!node) return true;
    switch (node.op) {
      case 'and': return node.items.every(n => searchMatch(n, ev));
      case 'or': return node.items.some(n => searchMatch(n, ev));
      case 'not': return !searchMatch(node.item, ev);
      case 'in': return node.vals.some(v => fieldMatch(ev[node.field], '=', v));
      case 'cmp': return fieldMatch(ev[node.field], node.cmp, node.val);
      case 'term': {
        const raw = str(ev._raw != null ? ev._raw : JSON.stringify(ev)).toLowerCase();
        const v = node.val.toLowerCase();
        if (v === '*') return true;
        if (!v.includes('*')) return raw.includes(v);
        return wildRe('*' + v + '*', 'is').test(raw);
      }
    }
    return false;
  }
  function fieldMatch(have, cmp, want) {
    if (have == null || have === '') return false;
    const vals = Array.isArray(have) ? have : [have];
    const one = h => {
      if (cmp === '=' || cmp === '!=') {
        const eq = want.includes('*') ? wildRe(want, 'is').test(str(h)) : (isNum(h) && isNum(want) ? Number(h) === Number(want) : str(h).toLowerCase() === want.toLowerCase());
        return cmp === '=' ? eq : !eq;
      }
      const a = isNum(h) && isNum(want) ? Number(h) : str(h), b = isNum(h) && isNum(want) ? Number(want) : want;
      return cmp === '<' ? a < b : cmp === '>' ? a > b : cmp === '<=' ? a <= b : a >= b;
    };
    return cmp === '!=' ? vals.every(one) : vals.some(one);
  }

  // ---- eval/where expressions ----
  function tokenizeExpr(s) {
    const toks = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '"') { i++; let v = ''; while (i < s.length && s[i] !== '"') { if (s[i] === '\\' && i + 1 < s.length) i++; v += s[i++]; } if (s[i] !== '"') fail('A quoted string is not closed.'); i++; toks.push({ t: 'str', v }); continue; }
      if (c === "'") { i++; let v = ''; while (i < s.length && s[i] !== "'") v += s[i++]; if (s[i] !== "'") fail("A 'quoted' field name is not closed."); i++; toks.push({ t: 'id', v }); continue; }
      const two = s.slice(i, i + 2);
      if (['==', '!=', '<=', '>='].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
      if ('=<>+-*/%().,'.includes(c)) {
        if (c === '.' && /\d/.test(s[i + 1] || '') && !(toks.length && ['num', 'id', 'str'].includes(toks[toks.length - 1].t))) { /* number like .5 */ } else { toks.push({ t: 'op', v: c }); i++; continue; }
      }
      if (/[\d.]/.test(c)) { let v = ''; while (i < s.length && /[\d.]/.test(s[i])) v += s[i++]; toks.push({ t: 'num', v: Number(v) }); continue; }
      if (/[A-Za-z_]/.test(c)) { let v = ''; while (i < s.length && /[\w:]/.test(s[i])) v += s[i++]; toks.push({ t: 'id', v }); continue; }
      fail(`The character "${c}" is not understood in this expression.`);
    }
    return toks;
  }
  function parseExpr(s) {
    const toks = tokenizeExpr(s); let p = 0;
    const peek = () => toks[p];
    const isOp = v => peek() && peek().t === 'op' && peek().v === v;
    const isKw = v => peek() && peek().t === 'id' && peek().v === v;
    // Precedence for eval and where: parentheses, NOT, AND, then OR.
    function or() { let l = and(); while (isKw('OR')) { p++; l = { k: 'or', l, r: and() }; } return l; }
    function and() { let l = not(); while (isKw('AND')) { p++; l = { k: 'and', l, r: not() }; } return l; }
    function not() { if (isKw('NOT')) { p++; return { k: 'not', e: not() }; } return cmp(); }
    function cmp() {
      let l = add();
      if (isKw('LIKE')) { p++; return { k: 'call', f: 'like', args: [l, add()] }; }
      if (isKw('IN') && toks[p + 1] && toks[p + 1].v === '(') {
        p += 2; const args = [l];
        if (!isOp(')')) { args.push(or()); while (isOp(',')) { p++; args.push(or()); } }
        if (!isOp(')')) fail('IN ( … ) is not closed.');
        p++; return { k: 'call', f: 'in', args };
      }
      for (const op of ['==', '!=', '<=', '>=', '=', '<', '>']) if (isOp(op)) { p++; return { k: 'cmp', op: op === '==' ? '=' : op, l, r: add() }; }
      return l;
    }
    function add() { let l = mul(); while (isOp('+') || isOp('-') || isOp('.')) { const op = toks[p++].v; l = { k: 'arith', op, l, r: mul() }; } return l; }
    function mul() { let l = unary(); while (isOp('*') || isOp('/') || isOp('%')) { const op = toks[p++].v; l = { k: 'arith', op, l, r: unary() }; } return l; }
    function unary() { if (isOp('-')) { p++; return { k: 'arith', op: '-', l: { k: 'lit', v: 0 }, r: unary() }; } return prim(); }
    function prim() {
      const tk = toks[p++];
      if (!tk) fail('The expression ends early.');
      if (tk.t === 'num') return { k: 'lit', v: tk.v };
      if (tk.t === 'str') return { k: 'lit', v: tk.v };
      if (tk.t === 'op' && tk.v === '(') { const e = or(); if (!isOp(')')) fail('A "(" has no matching ")".'); p++; return e; }
      if (tk.t === 'id') {
        if (isOp('(')) {
          const f = tk.v.toLowerCase();
          if (!FUNCS.includes(f)) fail(`The eval function ${tk.v}() is not simulated in this lab. Supported: ${FUNCS.filter(x => !['null', 'true', 'false'].includes(x)).map(x => x + '()').join(', ')}, plus null(), true() and false().`);
          p++; const args = [];
          if (!isOp(')')) { args.push(or()); while (isOp(',')) { p++; args.push(or()); } }
          if (!isOp(')')) fail(`${tk.v}( … ) is not closed.`);
          p++;
          return { k: 'call', f, args };
        }
        return { k: 'field', v: tk.v };
      }
      fail(`Unexpected "${tk.v}" in the expression.`);
    }
    if (!toks.length) fail('An expression is missing.');
    const e = or();
    if (p < toks.length) fail(`Unexpected "${toks[p].v}" in the expression.`);
    return e;
  }
  const truthy = v => v === true;
  function evalExpr(n, row) {
    switch (n.k) {
      case 'lit': return n.v;
      case 'field': return row[n.v] === undefined || row[n.v] === '' ? null : row[n.v];
      case 'not': { const v = evalExpr(n.e, row); return v == null ? null : !truthy(v); }
      case 'and': return truthy(evalExpr(n.l, row)) && truthy(evalExpr(n.r, row));
      case 'or': return truthy(evalExpr(n.l, row)) || truthy(evalExpr(n.r, row));
      case 'cmp': {
        const a = evalExpr(n.l, row), b = evalExpr(n.r, row);
        if (a == null || b == null) return null;
        if (Array.isArray(a) || Array.isArray(b)) fail('Comparing a multivalue field directly is not simulated here. Use mvfind(), mvcount() or mvjoin() first.');
        const num = isNum(a) && isNum(b);
        const x = num ? Number(a) : str(a), y = num ? Number(b) : str(b);
        switch (n.op) { case '=': return x === y; case '!=': return x !== y; case '<': return x < y; case '>': return x > y; case '<=': return x <= y; default: return x >= y; }
      }
      case 'arith': {
        const a = evalExpr(n.l, row), b = evalExpr(n.r, row);
        if (n.op === '.') return a == null || b == null ? null : str(a) + str(b);
        if (a == null || b == null) return null;
        if (n.op === '+' && !(isNum(a) && isNum(b))) return str(a) + str(b);
        if (!isNum(a) || !isNum(b)) return null;
        const x = Number(a), y = Number(b);
        return n.op === '+' ? x + y : n.op === '-' ? x - y : n.op === '*' ? x * y : n.op === '/' ? (y === 0 ? null : x / y) : (y === 0 ? null : x % y);
      }
      case 'call': return callFn(n.f, n.args, row);
    }
    return null;
  }
  function callFn(f, args, row) {
    const v = i => evalExpr(args[i], row);
    const need = (lo, hi) => { if (args.length < lo || args.length > hi) fail(`${f}() takes ${lo === hi ? lo : lo + ' to ' + hi} argument${hi === 1 ? '' : 's'}.`); };
    switch (f) {
      case 'if': need(3, 3); return truthy(v(0)) ? v(1) : v(2);
      case 'case': { if (args.length % 2) fail('case() takes pairs: case(condition, value, …).'); for (let i = 0; i < args.length; i += 2) if (truthy(v(i))) return v(i + 1); return null; }
      case 'like': { need(2, 2); const s = v(0), pat = v(1); if (s == null || pat == null) return null; if (Array.isArray(s)) fail('like() on a multivalue field is not simulated here; use mvfind().'); return likeRe(pat).test(str(s)); }
      case 'match': { need(2, 2); const s = v(0), re = v(1); if (s == null || re == null) return null; try { return new RegExp(str(re)).test(str(s)); } catch (e) { fail('match(): the regular expression is not valid: ' + e.message); } break; }
      case 'isnull': need(1, 1); return v(0) == null;
      case 'isnotnull': need(1, 1); return v(0) != null;
      case 'coalesce': for (let i = 0; i < args.length; i++) { const x = v(i); if (x != null) return x; } return null;
      case 'lower': { need(1, 1); const x = v(0); return x == null ? null : str(x).toLowerCase(); }
      case 'upper': { need(1, 1); const x = v(0); return x == null ? null : str(x).toUpperCase(); }
      case 'len': { need(1, 1); const x = v(0); return x == null ? null : str(x).length; }
      case 'tonumber': { need(1, 2); const x = v(0); return isNum(x) ? Number(x) : null; }
      case 'tostring': { need(1, 2); const x = v(0); return x == null ? null : str(x); }
      case 'round': { need(1, 2); const x = v(0), d = args[1] ? Number(v(1)) : 0; if (!isNum(x)) return null; const m = Math.pow(10, d); return Math.round(Number(x) * m) / m; }
      case 'abs': { need(1, 1); const x = v(0); return isNum(x) ? Math.abs(Number(x)) : null; }
      case 'substr': { need(2, 3); const s = v(0); if (s == null) return null; const st = Number(v(1)); const t = str(s); const from = st > 0 ? st - 1 : Math.max(0, t.length + st); return args[2] ? t.substr(from, Number(v(2))) : t.slice(from); }
      case 'in': { if (args.length < 2) fail('in() needs a field and at least one value.'); const x = v(0); if (x == null) return false; for (let i = 1; i < args.length; i++) if (str(v(i)) === str(x)) return true; return false; }
      case 'mvcount': { need(1, 1); const x = v(0); return x == null ? null : Array.isArray(x) ? x.length : 1; }
      case 'mvjoin': { need(2, 2); const x = v(0); return x == null ? null : (Array.isArray(x) ? x : [x]).map(str).join(str(v(1))); }
      case 'mvindex': { need(2, 3); const x = v(0); if (x == null) return null; const a = Array.isArray(x) ? x : [x]; let s = Number(v(1)); if (s < 0) s += a.length; if (args[2]) { let e = Number(v(2)); if (e < 0) e += a.length; const out = a.slice(s, e + 1); return out.length ? (out.length === 1 ? out[0] : out) : null; } return a[s] === undefined ? null : a[s]; }
      case 'mvfind': { need(2, 2); const x = v(0); if (x == null) return null; let re; try { re = new RegExp(str(v(1))); } catch (e) { fail('mvfind(): the regular expression is not valid.'); } const a = Array.isArray(x) ? x : [x]; const i = a.findIndex(y => re.test(str(y))); return i < 0 ? null : i; }
      case 'null': return null;
      case 'true': return true;
      case 'false': return false;
    }
    return null;
  }

  // ---- argument helpers ----
  const words = s => s.split(/[\s,]+/).filter(Boolean);
  function fieldList(s) { return words(s).map(w => w.replace(/^"|"$/g, '')); }
  function expandFields(pats, rows) {
    const all = [];
    for (const r of rows) for (const k of Object.keys(r)) if (!all.includes(k)) all.push(k);
    const out = [];
    for (const p of pats) {
      if (p.includes('*')) { const re = wildRe(p); for (const k of all) if (re.test(k) && !out.includes(k)) out.push(k); }
      else if (!out.includes(p)) out.push(p);
    }
    return out;
  }

  // ---- stats ----
  function parseStats(arg) {
    const m = /^(.*?)(?:\s+by\s+(.+))?$/is.exec(arg.trim());
    const spec = m[1].trim(), by = m[2] ? fieldList(m[2]) : [];
    if (!spec) fail('stats needs at least one function, for example: stats count by trace_id');
    const aggs = []; const re = /\s*,?\s*([A-Za-z_]+)(?:\(([^()]*(?:\([^()]*\))?[^()]*)\))?(?:\s+(?:as|AS)\s+("[^"]+"|[\w.:]+))?/y;
    let i = 0;
    while (i < spec.length) {
      re.lastIndex = i;
      const a = re.exec(spec);
      if (!a || a[0].length === 0) fail(`stats could not read "${spec.slice(i)}".`);
      i = re.lastIndex;
      const fn = a[1].toLowerCase();
      if (!AGGS.includes(fn)) fail(`The stats function ${a[1]}() is not simulated. Supported: ${AGGS.filter(x => x !== 'c' && x !== 'mean').join(', ')}.`);
      let field = a[2] != null ? a[2].trim() : null, cond = null;
      if (field && /^eval\s*\(/i.test(field)) {
        if (fn !== 'count' && fn !== 'c') fail(`${fn}(eval(…)) is not simulated here; this lab supports count(eval(…)). For other functions, make a field with eval first.`);
        if (!a[3]) fail('Name the result of count(eval(…)) with AS, for example: count(eval(event_type="prompt")) AS prompts');
        cond = parseExpr(field.replace(/^eval\s*\(/i, '').replace(/\)\s*$/, ''));
        field = null;
      }
      if (fn !== 'count' && fn !== 'c' && !field) fail(`${fn}() needs a field, for example ${fn}(user_id).`);
      const name = a[3] ? a[3].replace(/"/g, '') : (field ? `${fn}(${field})` : 'count');
      aggs.push({ fn, field, name, cond });
    }
    return { aggs, by };
  }
  function runStats(rows, arg) {
    const { aggs, by } = parseStats(arg);
    const groups = new Map();
    for (const r of rows) {
      if (by.some(f => r[f] == null || r[f] === '')) continue;
      const key = JSON.stringify(by.map(f => r[f]));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    if (!by.length && !groups.size) groups.set('[]', rows);
    const out = [];
    for (const [key, g] of groups) {
      const o = {};
      JSON.parse(key).forEach((v, i) => { o[by[i]] = v; });
      for (const a of aggs) {
        const vals = a.field ? g.map(r => r[a.field]).filter(v => v != null && v !== '').flatMap(v => Array.isArray(v) ? v : [v]) : [];
        const nums = vals.filter(isNum).map(Number);
        let v;
        switch (a.fn) {
          case 'count': case 'c': v = a.cond ? g.filter(r => truthy(evalExpr(a.cond, r))).length : a.field ? vals.length : g.length; break;
          case 'dc': case 'distinct_count': v = new Set(vals.map(str)).size; break;
          case 'values': { const u = [...new Set(vals.map(str))].sort(); v = u.length ? u : null; break; }
          case 'list': v = vals.length ? vals.slice(0, 100) : null; break;
          case 'min': v = nums.length ? Math.min(...nums) : (vals.length ? vals.map(str).sort()[0] : null); break;
          case 'max': v = nums.length ? Math.max(...nums) : (vals.length ? vals.map(str).sort().pop() : null); break;
          case 'sum': v = nums.length ? nums.reduce((x, y) => x + y, 0) : null; break;
          case 'avg': case 'mean': v = nums.length ? nums.reduce((x, y) => x + y, 0) / nums.length : null; break;
          case 'earliest': case 'latest': case 'first': case 'last': {
            const withT = g.filter(r => r[a.field] != null && r[a.field] !== '');
            if (!withT.length) { v = null; break; }
            const sorted = withT.slice().sort((x, y) => (x._time || 0) - (y._time || 0));
            // Events arrive newest first in Splunk, so first() is the latest event and last() the earliest.
            v = (a.fn === 'earliest' || a.fn === 'last') ? sorted[0][a.field] : sorted[sorted.length - 1][a.field];
            break;
          }
        }
        o[a.name] = Array.isArray(v) && v.length === 1 ? v[0] : v;
      }
      out.push(o);
    }
    if (by.length) out.sort((x, y) => { for (const f of by) { const a = x[f], b = y[f]; if (a === b) continue; if (isNum(a) && isNum(b)) return Number(a) - Number(b); return str(a) < str(b) ? -1 : 1; } return 0; });
    return { rows: out, columns: by.concat(aggs.map(a => a.name)) };
  }

  function lookupTable(name, data) {
    const key = String(name).replace(/\.csv$/i, '');
    const t = data.lookups && data.lookups[key];
    if (!t) fail(`There is no lookup called "${name}". This lab has: ${Object.keys(data.lookups || {}).join(', ') || 'none'}.`);
    return t;
  }

  // ---- Running a query ----
  function run(query, data, opts) {
    opts = opts || {};
    const q = String(query || '').trim();
    if (!q) fail('Type a search, for example: index=ai_security sourcetype=mcp:audit');
    const segs = splitPipes(q);
    let rows, columns = null, transformed = false;
    const notes = [];
    let first = segs[0];
    let i = 0;
    if (first === '') {
      i = 1;
      const m = /^(\w+)\s*(.*)$/s.exec(segs[1] || '');
      if (!m || m[1].toLowerCase() !== 'inputlookup') fail('A search that starts with "|" must use a generating command. In this lab that is | inputlookup <name>.');
      const t = lookupTable(m[2].trim(), data);
      rows = t.map(r => Object.assign({}, r)); columns = Object.keys(t[0] || {}); transformed = true; i = 2;
    } else {
      if (/^search\s/i.test(first)) first = first.replace(/^search\s+/i, '');
      const expr = parseSearch(first);
      const hasIndex = JSON.stringify(expr || {}).includes('"field":"index"');
      if (!hasIndex) {
        notes.push('No index= term: Splunk searches your role\'s default indexes (usually main), so nothing from this lab comes back. The lab\'s events are in index=ai_security.');
        rows = [];
      } else {
        rows = (data.events || []).filter(ev => searchMatch(expr, ev)).sort((a, b) => (b._time || 0) - (a._time || 0)).map(e => Object.assign({}, e));
      }
      i = 1;
    }
    for (; i < segs.length; i++) {
      const seg = segs[i];
      if (!seg) fail('There is an empty command between two "|" characters.');
      const m = /^([A-Za-z_]+)\b\s*(.*)$/s.exec(seg);
      if (!m) fail(`"${seg}" is not a command.`);
      const cmd = m[1].toLowerCase(), arg = m[2].trim();
      if (!SUPPORTED.includes(cmd)) {
        if (KNOWN_UNSIMULATED.includes(cmd)) fail(`"${cmd}" is a real SPL command, but it is not simulated in this lab. Supported here: ${SUPPORTED.join(', ')}.`);
        fail(`"${cmd}" is not a command this lab knows. Supported here: ${SUPPORTED.join(', ')}.`);
      }
      switch (cmd) {
        case 'search': { const e = parseSearch(arg); rows = rows.filter(r => searchMatch(e, Object.assign({}, r, { _raw: r._raw != null ? r._raw : JSON.stringify(r) }))); break; }
        case 'where': { const e = parseExpr(arg); rows = rows.filter(r => truthy(evalExpr(e, r))); break; }
        case 'eval': {
          const parts = []; let depth = 0, quote = null, cur = '';
          for (const c of arg) { if (quote) { cur += c; if (c === quote) quote = null; continue; } if (c === '"' || c === "'") quote = c; if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; } cur += c; }
          parts.push(cur);
          const assigns = parts.map(p => { const mm = /^\s*([A-Za-z_][\w.:]*)\s*=(?!=)\s*(.+)$/s.exec(p); if (!mm) fail(`eval needs field=expression, got "${p.trim()}".`); return { f: mm[1], e: parseExpr(mm[2]) }; });
          for (const r of rows) for (const a of assigns) { const v = evalExpr(a.e, r); if (v == null) delete r[a.f]; else r[a.f] = v; }
          if (columns) for (const a of assigns) if (!columns.includes(a.f)) columns.push(a.f);
          break;
        }
        case 'stats': { const s = runStats(rows, arg); rows = s.rows; columns = s.columns; transformed = true; break; }
        case 'table': { const fl = expandFields(fieldList(arg), rows); if (!fl.length) fail('table needs field names, for example: table _time trace_id tool_name'); columns = fl; rows = rows.map(r => Object.fromEntries(fl.filter(f => r[f] !== undefined).map(f => [f, r[f]]))); transformed = true; break; }
        case 'fields': {
          const minus = /^-\s*/.test(arg); const fl = expandFields(fieldList(arg.replace(/^[+-]\s*/, '')), rows);
          rows = rows.map(r => { const o = {}; for (const [k, v] of Object.entries(r)) { const inList = fl.includes(k); if (minus ? !inList : (inList || k === '_time' || k === '_raw')) o[k] = v; } return o; });
          if (columns) columns = minus ? columns.filter(c => !fl.includes(c)) : fl;
          break;
        }
        case 'sort': {
          let a = arg, limit = 10000;
          const lm = /^(\d+)\s+(.*)$/s.exec(a); if (lm) { limit = Number(lm[1]) || Infinity; a = lm[2]; }
          const keys = a.split(',').flatMap(x => x.trim().split(/\s+(?=[-+]?[A-Za-z_])/)).filter(Boolean).map(k => { const d = k.startsWith('-') ? -1 : 1; return { f: k.replace(/^[-+]\s*/, ''), d }; });
          if (!keys.length) fail('sort needs at least one field, for example: sort -_time');
          rows = rows.slice().sort((x, y) => { for (const k of keys) { const a2 = x[k.f], b2 = y[k.f]; if (a2 == null && b2 == null) continue; if (a2 == null) return 1; if (b2 == null) return -1; let c = isNum(a2) && isNum(b2) ? Number(a2) - Number(b2) : (str(a2) < str(b2) ? -1 : str(a2) > str(b2) ? 1 : 0); if (c) return c * k.d; } return 0; }).slice(0, limit);
          break;
        }
        case 'head': case 'tail': { const n = arg ? Number(arg.replace(/^limit\s*=\s*/, '')) : 10; if (!Number.isInteger(n) || n < 0) fail(`${cmd} takes a whole number, for example: ${cmd} 20`); rows = cmd === 'head' ? rows.slice(0, n) : rows.slice(Math.max(0, rows.length - n)); break; }
        case 'reverse': rows = rows.slice().reverse(); break;
        case 'dedup': { const fl = fieldList(arg); if (!fl.length) fail('dedup needs at least one field.'); const seen = new Set(); rows = rows.filter(r => { if (fl.some(f => r[f] == null)) return false; const k = JSON.stringify(fl.map(f => r[f])); if (seen.has(k)) return false; seen.add(k); return true; }); break; }
        case 'rename': {
          const re = /("[^"]+"|[\w.:*()]+)\s+(?:as|AS)\s+("[^"]+"|[\w.:]+)/g; let mm, any = false;
          while ((mm = re.exec(arg))) { any = true; const from = mm[1].replace(/"/g, ''), to = mm[2].replace(/"/g, ''); for (const r of rows) if (from in r) { r[to] = r[from]; delete r[from]; } if (columns) columns = columns.map(c => c === from ? to : c); }
          if (!any) fail('rename needs old AS new, for example: rename count AS calls');
          break;
        }
        case 'lookup': {
          const lm = /^(\S+)\s+([\w.:]+)(?:\s+(?:as|AS)\s+([\w.:]+))?(?:\s+(OUTPUT|OUTPUTNEW)\s+(.+))?$/s.exec(arg);
          if (!lm) fail('lookup needs: lookup <table> <field> [AS <event field>] [OUTPUT <fields>]');
          const t = lookupTable(lm[1], data); const tf = lm[2], ef = lm[3] || lm[2];
          const outF = lm[5] ? fieldList(lm[5]) : Object.keys(t[0] || {}).filter(k => k !== tf);
          for (const f of outF) if (t.length && !(f in t[0])) fail(`The lookup ${lm[1]} has no column "${f}". Its columns are: ${Object.keys(t[0]).join(', ')}.`);
          const idx = new Map(); for (const row of t) idx.set(str(row[tf]), row);
          for (const r of rows) { const hit = r[ef] != null ? idx.get(str(r[ef])) : null; for (const f of outF) { if (lm[4] === 'OUTPUTNEW' && r[f] != null) continue; if (hit && hit[f] != null) r[f] = hit[f]; else if (lm[4] !== 'OUTPUTNEW') delete r[f]; } }
          if (columns) for (const f of outF) if (!columns.includes(f)) columns.push(f);
          break;
        }
        case 'inputlookup': fail('inputlookup must be the first command: | inputlookup approved_tool_hashes');
      }
    }
    if (!columns && transformed) columns = expandFields(['*'], rows);
    return { rows, columns: transformed ? columns : null, events: !transformed, notes };
  }

  function safeRun(query, data, opts) {
    try { return Object.assign({ ok: true }, run(query, data, opts)); }
    catch (e) { if (e instanceof SplError) return { ok: false, error: e.message }; throw e; }
  }

  return { run, safeRun, SplError, SUPPORTED, KNOWN_UNSIMULATED, FUNCS, AGGS, parseSearch, parseExpr };
});
