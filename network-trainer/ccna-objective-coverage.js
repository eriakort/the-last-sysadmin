/*!
 * CCNA objective coverage — maps quiz questions to exam objective ids and
 * reports per-objective question coverage, so learners can see which
 * objectives have no practice material at all.
 *
 * Questions historically carry only `domain` + `topic`. Rather than editing
 * 185 question objects, an objective is derived deterministically from the
 * question text (topic, command, prompt) scored against the blueprint
 * objective labels, restricted to the question's own domain. An explicit
 * `question.objective` always wins when present.
 */
(function (global) {
  'use strict';

  var STOP = {};
  ('a an the and or of to in on at by for with from as is are was be been being that this these those it its ' +
    'which who whom whose what when where why how not no nor but if then than so such into over under about ' +
    'across between within during through against per via given using use used include includes including ' +
    'describe explain configure verify identify interpret compare determine understand recognize recognize ' +
    'apply demonstrate implement troubleshoot analyse analyze evaluate discuss define list state match ' +
    'basic basics concepts concept fundamentals component components feature features other others')
    .split(/\s+/)
    .forEach(function (w) { if (w) STOP[w] = true; });

  function tokens(text) {
    if (text == null) return [];
    var raw = String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var t = raw[i];
      if (!t || t.length < 3) continue;
      if (/^[0-9]+$/.test(t)) continue;
      if (STOP[t]) continue;
      out.push(t);
    }
    return out;
  }

  function unique(list) {
    var seen = {}, out = [];
    for (var i = 0; i < list.length; i++) {
      if (!seen[list[i]]) { seen[list[i]] = true; out.push(list[i]); }
    }
    return out;
  }

  function normalizeObjective(entry) {
    if (entry == null) return null;
    if (typeof entry === 'string') {
      var m = entry.match(/^\s*([0-9]+(?:\.[0-9]+)*[a-z]?)\s*[.:-]?\s*(.*)$/i);
      return { id: m && m[1] ? m[1] : entry, label: (m && m[2] ? m[2] : entry) || entry };
    }
    if (typeof entry !== 'object') return null;
    var id = entry.id || entry.objective || entry.code || entry.key || entry.ref;
    var label = entry.label || entry.text || entry.title || entry.summary || entry.objective || entry.name;
    if (!id && label) id = label;
    if (!label && id) label = String(id);
    if (!id && !label) return null;
    return { id: String(id), label: String(label) };
  }

  function versionEntry(version) {
    var bp = global.CCNA_BLUEPRINT;
    if (!bp || !bp.CCNA_VERSIONS) return null;
    var id = version;
    if (!bp.CCNA_VERSIONS[id]) {
      var ids = Object.keys(bp.CCNA_VERSIONS);
      if (!ids.length) return null;
      id = ids[0];
    }
    return { version: id, blueprint: bp.CCNA_VERSIONS[id] };
  }

  /** Flat, ordered list of objectives for a blueprint version. */
  function objectivesForVersion(version) {
    var found = versionEntry(version);
    if (!found || !found.blueprint || !Array.isArray(found.blueprint.domains)) return [];
    var out = [];
    found.blueprint.domains.forEach(function (domain, dIdx) {
      var list = domain.objectives || domain.items || domain.topics || [];
      list.forEach(function (entry, oIdx) {
        var obj = normalizeObjective(entry);
        if (!obj) return;
        out.push({
          id: obj.id,
          label: obj.label,
          domain: domain.id,
          weight: domain.weight,
          order: dIdx * 1000 + oIdx,
          tokens: unique(tokens(obj.label))
        });
      });
    });
    return out;
  }

  function domainOfQuestion(question, version) {
    if (!question) return null;
    if (version === 'v2.0') {
      if (question.v2) return question.v2;
      var bp = global.CCNA_BLUEPRINT;
      if (bp && typeof bp.ccnaV2QuizDomain === 'function') {
        var mapped = bp.ccnaV2QuizDomain(question);
        if (mapped) return mapped;
      }
    }
    return question.domain || null;
  }

  function questionTokens(question) {
    return {
      topic: unique(tokens(question && (question.topic || question.command))),
      command: unique(tokens(question && question.command)),
      body: unique(tokens(question && question.q))
    };
  }

  function scoreObjective(candidates, qt) {
    var best = null;
    for (var i = 0; i < candidates.length; i++) {
      var obj = candidates[i];
      var set = {};
      obj.tokens.forEach(function (t) { set[t] = true; });
      var score = 0;
      qt.topic.forEach(function (t) { if (set[t]) score += 6; });
      qt.command.forEach(function (t) { if (set[t]) score += 4; });
      qt.body.forEach(function (t) { if (set[t]) score += 1; });
      if (score > 0 && (!best || score > best.score)) best = { objective: obj, score: score };
    }
    return best;
  }

  /**
   * Resolve the exam objective for one question.
   * Returns { id, label, domain, derived } or null when nothing matches.
   */
  function questionObjective(question, version) {
    if (!question) return null;
    var all = objectivesForVersion(version);
    if (!all.length) return null;

    if (question.objective) {
      var wanted = String(question.objective).trim();
      var direct = null;
      for (var i = 0; i < all.length; i++) {
        if (all[i].id === wanted || all[i].id.split(/[\s.:]/)[0] === wanted) { direct = all[i]; break; }
      }
      if (direct) return { id: direct.id, label: direct.label, domain: direct.domain, derived: false };
    }

    var domain = domainOfQuestion(question, version);
    var candidates = all.filter(function (o) { return !domain || o.domain === domain; });
    if (!candidates.length) candidates = all;

    var match = scoreObjective(candidates, questionTokens(question));
    if (!match) return null;
    return { id: match.objective.id, label: match.objective.label, domain: match.objective.domain, derived: true };
  }

  /**
   * Coverage report: how many questions each objective has.
   * opts.skip(question) may exclude questions (e.g. version filtering).
   */
  function objectiveCoverage(questions, version, opts) {
    var options = opts || {};
    var skip = typeof options.skip === 'function' ? options.skip : null;
    var all = objectivesForVersion(version);
    var byId = {};
    all.forEach(function (o) { byId[o.id] = o; });

    var rows = all.map(function (o) {
      return { id: o.id, label: o.label, domain: o.domain, weight: o.weight, order: o.order, count: 0 };
    });
    var rowById = {};
    rows.forEach(function (r) { rowById[r.id] = r; });

    var unmapped = 0;
    var total = 0;
    (questions || []).forEach(function (q) {
      if (!q) return;
      if (skip && skip(q)) return;
      total++;
      var hit = questionObjective(q, version);
      if (hit && rowById[hit.id]) { rowById[hit.id].count++; return; }
      unmapped++;
    });

    var covered = rows.filter(function (r) { return r.count > 0; }).length;
    var gaps = rows.filter(function (r) { return r.count === 0; }).map(function (r) {
      return { id: r.id, label: r.label, domain: r.domain, weight: r.weight };
    });

    return {
      version: versionEntry(version) ? versionEntry(version).version : version,
      total: total,
      objectives: rows,
      unmapped: unmapped,
      summary: {
        objectives: rows.length,
        covered: covered,
        gaps: rows.length - covered,
        percent: rows.length ? Math.round((covered / rows.length) * 100) : 0
      },
      gapList: gaps
    };
  }

  /** Group coverage rows by domain, preserving blueprint order. */
  function coverageByDomain(questions, version, opts) {
    var report = objectiveCoverage(questions, version, opts);
    var order = [], map = {};
    report.objectives.forEach(function (row) {
      if (!map[row.domain]) { map[row.domain] = { domain: row.domain, weight: row.weight, objectives: [], count: 0, gaps: 0 }; order.push(row.domain); }
      map[row.domain].objectives.push(row);
      map[row.domain].count += row.count;
      if (!row.count) map[row.domain].gaps++;
    });
    return {
      version: report.version,
      summary: report.summary,
      unmapped: report.unmapped,
      total: report.total,
      gapList: report.gapList,
      domains: order.map(function (d) { return map[d]; })
    };
  }

  global.CCNA_OBJECTIVE_COVERAGE = {
    questionObjective: questionObjective,
    objectivesForVersion: objectivesForVersion,
    objectiveCoverage: objectiveCoverage,
    coverageByDomain: coverageByDomain,
    normalizeObjective: normalizeObjective,
    domainOfQuestion: domainOfQuestion,
    tokens: tokens
  };
})(typeof window !== 'undefined' ? window : globalThis);
