/* Unified daily practice planner and evidence-based 4-track skill portfolio.
 * Reads existing local simulator records only across Linux, Network, SQL, and
 * Automation tracks; never alters campaign state or exposes private journal text.
 */
(function (global) {
  'use strict';

  const KEYS = {
    linux: 'last-sysadmin-v1',
    network: 'nettrainer',
    revision: 'lsa-spaced-revision-v1',
    networkRecall: 'nettrainer-recall-v1',
    sql: 'lastSysadmin.sql.v1',
    auto: 'lastSysadmin.auto.v1',
    cross: 'lsa-cross-track-web-availability-v1'
  };

  const read = (key) => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '{}');
      return value && typeof value === 'object' ? value : {};
    } catch (_) {
      return {};
    }
  };

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  const humanize = (id) => String(id || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const fmtDur = (ms) => {
    const sec = Math.max(0, Math.round(Number(ms) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  };

  const detectBase = () => {
    if (typeof document === 'undefined') return './';
    const scripts = Array.from(document.querySelectorAll('script[src]'));
    const own = scripts.find((s) => /(^|\/)daily-practice\.js([?#]|$)/.test(s.getAttribute('src') || ''));
    const src = own ? (own.getAttribute('src') || '') : '';
    if (src.startsWith('../')) return '../';
    const p = (typeof window !== 'undefined' && window.location && window.location.pathname) || '';
    if (/\/(network-trainer|sql-trainer|automation-trainer)(\/|$)/.test(p)) return '../';
    return './';
  };

  const currentTrack = () => {
    const p = ((typeof window !== 'undefined' && window.location && window.location.pathname) || '').toLowerCase();
    if (p.includes('/network-trainer')) return 'network';
    if (p.includes('/sql-trainer')) return 'sql';
    if (p.includes('/automation-trainer')) return 'automation';
    return 'linux';
  };

  const names = (values, limit) => values.slice(-limit)
    .map((value) => '<li>' + esc(String(value).replace(/[-_]/g, ' ')) + '</li>')
    .join('');

  function getCatalog(extra) {
    const lsa = (extra && extra.missions && extra.chapters)
      ? extra
      : (global.__LSA_CATALOG || (global.LSAMissions && typeof global.LSAMissions.build === 'function' ? null : null));
    const sql = global.SQL_MISSIONS || null;
    const auto = global.AUTO_MISSIONS || null;
    return { lsa, sql, auto };
  }

  function resolveLinuxMission(id, cat) {
    if (cat && cat.lsa && Array.isArray(cat.lsa.missions)) {
      const m = cat.lsa.missions.find((x) => x.id === id);
      if (m) {
        const ch = Array.isArray(cat.lsa.chapters) ? cat.lsa.chapters[m.ch] : null;
        return {
          title: m.title,
          skillArea: (ch && ch.topic) || (ch && ch.name) || 'Linux administration'
        };
      }
    }
    return { title: humanize(id), skillArea: 'Linux administration' };
  }

  function resolveSqlMission(id, cat) {
    if (cat && cat.sql && cat.sql.missions) {
      const all = [].concat(cat.sql.missions.postgres || [], cat.sql.missions.mssql || []);
      const m = all.find((x) => x.id === id);
      if (m) {
        const lv = Array.isArray(cat.sql.LEVELS) ? cat.sql.LEVELS.find((l) => l.id === m.level) : null;
        return {
          title: m.title,
          engine: m.engine === 'mssql' ? 'SQL Server' : 'PostgreSQL',
          skillArea: (lv && lv.name) || 'Database administration'
        };
      }
    }
    return {
      title: humanize(id.replace(/^(pg|ms)-(h-)?/, '')),
      engine: id.startsWith('ms-') ? 'SQL Server' : 'PostgreSQL',
      skillArea: 'Database administration'
    };
  }

  function resolveAutoMission(id, cat) {
    if (cat && cat.auto && Array.isArray(cat.auto.missions)) {
      const m = cat.auto.missions.find((x) => x.id === id);
      if (m) {
        const ch = Array.isArray(cat.auto.CHAPTERS) ? cat.auto.CHAPTERS.find((c) => c.id === m.ch) : null;
        const dom = ch && Array.isArray(cat.auto.DOMAINS) ? cat.auto.DOMAINS.find((d) => d.id === ch.domain) : null;
        return {
          title: m.title,
          domain: dom ? `${dom.id} ${dom.name}` : 'CCNA Automation (200-901)',
          topics: Array.isArray(m.topics) ? m.topics.slice() : []
        };
      }
    }
    return {
      title: humanize(id.replace(/^au-/, '')),
      domain: 'CCNA Automation (200-901)',
      topics: []
    };
  }

  function countDeckRecallDue(solvedIds, cardsMap, catalogList, now) {
    const cards = cardsMap && typeof cardsMap === 'object' ? cardsMap : {};
    let due = 0;
    const diagSet = Array.isArray(catalogList)
      ? new Set(catalogList.filter((m) => m && m.diagnose && Array.isArray(m.diagnose.options)).map((m) => m.id))
      : null;
    for (const id of solvedIds) {
      if (diagSet && !diagSet.has(id)) continue;
      const card = cards['m:' + id] || cards[id];
      if (!card || (Number.isFinite(Number(card.dueAt)) && Number(card.dueAt) <= now)) due++;
    }
    return due;
  }

  function adaptiveFocus(linux, network, revision, networkRecallItems, sql, auto, cat, sqlRecallDue, autoRecallDue) {
    const linuxItems = revision.items && typeof revision.items === 'object' ? Object.entries(revision.items) : [];
    const linuxGap = linuxItems
      .filter(([, record]) => record && Number(record.lapses) > 0)
      .sort((a, b) => (Number(b[1].lapses) || 0) - (Number(a[1].lapses) || 0))[0];

    const networkGap = networkRecallItems
      .filter((item) => Number(item.record.lapses) > 0)
      .sort((a, b) => (Number(b.record.lapses) || 0) - (Number(a.record.lapses) || 0))[0];

    const sqlCards = sql.recall && sql.recall.cards && typeof sql.recall.cards === 'object' ? Object.entries(sql.recall.cards) : [];
    const sqlGap = sqlCards
      .filter(([, record]) => record && Number(record.lapses) > 0)
      .sort((a, b) => (Number(b[1].lapses) || 0) - (Number(a[1].lapses) || 0))[0];

    const autoCards = auto.recall && auto.recall.cards && typeof auto.recall.cards === 'object' ? Object.entries(auto.recall.cards) : [];
    const autoGap = autoCards
      .filter(([, record]) => record && Number(record.lapses) > 0)
      .sort((a, b) => (Number(b[1].lapses) || 0) - (Number(a[1].lapses) || 0))[0];

    const netLapses = networkGap ? Number(networkGap.record.lapses) : 0;
    const linLapses = linuxGap ? Number(linuxGap[1].lapses) : 0;
    const sqlLapses = sqlGap ? Number(sqlGap[1].lapses) : 0;
    const autoLapses = autoGap ? Number(autoGap[1].lapses) : 0;
    const maxLapses = Math.max(netLapses, linLapses, sqlLapses, autoLapses);

    if (maxLapses > 0) {
      if (netLapses === maxLapses && networkGap) {
        return {
          title: networkGap.command,
          reason: 'This network concept has needed extra recall practice. Revisit the command explanation and try its challenge again.',
          source: 'Network recall · ' + netLapses + ' missed recall' + (netLapses === 1 ? '' : 's'),
          track: 'network'
        };
      }
      if (linLapses === maxLapses && linuxGap) {
        const id = linuxGap[0];
        const timing = (Array.isArray(linux.times) ? linux.times : []).filter((item) => item && item.id === id).slice(-1)[0];
        const meta = resolveLinuxMission(id, cat);
        return {
          title: (timing && timing.title) || meta.title || id.replace(/[-_]/g, ' '),
          reason: 'This Linux learning checkpoint has been missed during recall. Revisit its explanation, then try to answer before revealing the guidance.',
          source: 'Linux recall · ' + linLapses + ' missed recall' + (linLapses === 1 ? '' : 's'),
          track: 'linux'
        };
      }
      if (sqlLapses === maxLapses && sqlGap) {
        const missionId = sqlGap[0].replace(/^m:/, '');
        const meta = resolveSqlMission(missionId, cat);
        return {
          title: meta.title,
          reason: 'This SQL & DBA concept has needed extra recall review. Practise explaining why before running the query.',
          source: 'SQL recall · ' + sqlLapses + ' missed recall' + (sqlLapses === 1 ? '' : 's'),
          track: 'sql'
        };
      }
      if (autoGap) {
        const missionId = autoGap[0].replace(/^m:/, '');
        const meta = resolveAutoMission(missionId, cat);
        return {
          title: meta.title,
          reason: 'This automation checkpoint was missed during recall. Review its concept explanation and re-test.',
          source: 'Automation recall · ' + autoLapses + ' missed recall' + (autoLapses === 1 ? '' : 's'),
          track: 'automation'
        };
      }
    }

    const journal = Array.isArray(network.journal) ? network.journal : [];
    const errors = journal.filter((item) => item && item.type === 'command' && (item.result === 'error' || /invalid input|unknown command|incomplete command|ambiguous command|not found/i.test(String(item.output || '')))).slice(0, 20);
    const signal = errors.map((item) => [item.command, item.output].filter(Boolean).join(' ')).join(' ').toLowerCase();
    if (errors.length) {
      let title = 'Command context and verification';
      let reason = 'Recent network command errors suggest revisiting the inspect → change → verify workflow.';
      if (/vlan|spanning|stp|trunk|switch/.test(signal)) {
        title = 'Switching and VLAN verification';
        reason = 'Recent errors mention switching or VLANs. Revisit VLAN membership, trunk allowances and spanning-tree state.';
      } else if (/route|ospf|bgp|gateway/.test(signal)) {
        title = 'Routing and path verification';
        reason = 'Recent errors mention routing or gateways. Revisit route selection and next-hop reachability.';
      } else if (/acl|access-list|firewall|blocked|policy/.test(signal)) {
        title = 'Traffic policy and ACLs';
        reason = 'Recent errors mention filtering or policy. Revisit rule order, match conditions and traffic direction.';
      } else if (/interface|link|port|ethernet/.test(signal)) {
        title = 'Interface state and link diagnosis';
        reason = 'Recent errors mention interfaces or links. Revisit administrative state, operational state and port configuration.';
      }
      return {
        title,
        reason,
        source: 'Network command history · ' + errors.length + ' recent error' + (errors.length === 1 ? '' : 's'),
        track: 'network'
      };
    }

    const autoMissed = Array.isArray(auto.quiz && auto.quiz.missed) ? auto.quiz.missed.filter((x) => typeof x === 'string') : [];
    if (autoMissed.length) {
      return {
        title: 'Automation exam weak spots',
        reason: autoMissed.length + ' CCNA Automation exam question' + (autoMissed.length === 1 ? ' was' : 's were') + ' recently missed. Drill the Weakest topics deck or review the Topic guide.',
        source: 'Automation exam practice · ' + autoMissed.length + ' missed question' + (autoMissed.length === 1 ? '' : 's'),
        track: 'automation'
      };
    }

    const sqlHistory = Array.isArray(sql.quizHistory) ? sql.quizHistory : [];
    const lowSql = sqlHistory.filter((h) => h && Number.isFinite(Number(h.pct)) && Number(h.pct) < 75).slice(-1)[0];
    if (lowSql) {
      return {
        title: 'SQL & DBA timed exam drill',
        reason: 'Your recent SQL mock quiz scored ' + lowSql.pct + '%. Run a focused topic quiz or review the Topic guide notes.',
        source: 'SQL mock exam history · ' + lowSql.pct + '%',
        track: 'sql'
      };
    }

    const hinted = (Array.isArray(linux.times) ? linux.times : []).filter((item) => item && Number(item.hints) > 0).slice(-10);
    if (hinted.length) {
      const item = hinted[hinted.length - 1];
      return {
        title: item.title || 'Recent Linux mission',
        reason: 'You used hints on a recent Linux mission. Revisit the relevant learning checkpoint and try the task again without hints.',
        source: 'Linux mission history · hints used',
        track: 'linux'
      };
    }

    if (sqlRecallDue > 0) {
      return {
        title: 'SQL concept recall',
        reason: 'You have ' + sqlRecallDue + ' SQL & DBA recall card' + (sqlRecallDue === 1 ? '' : 's') + ' ready to review.',
        source: 'SQL spaced recall · ' + sqlRecallDue + ' due',
        track: 'sql'
      };
    }

    if (autoRecallDue > 0) {
      return {
        title: 'Automation concept recall',
        reason: 'You have ' + autoRecallDue + ' Automation recall card' + (autoRecallDue === 1 ? '' : 's') + ' ready to review.',
        source: 'Automation spaced recall · ' + autoRecallDue + ' due',
        track: 'automation'
      };
    }

    return {
      title: 'Build your next checkpoint',
      reason: 'No repeated learning gap is recorded yet. Complete a guided task in any of the four tracks to give the learning plan more evidence.',
      source: 'Not enough evidence yet',
      track: 'both'
    };
  }

  function snapshot(catalogExtra) {
    const now = Date.now();
    const cat = getCatalog(catalogExtra);
    const linux = read(KEYS.linux);
    const network = read(KEYS.network);
    const revision = read(KEYS.revision);
    const sql = read(KEYS.sql);
    const auto = read(KEYS.auto);
    const cross = read(KEYS.cross);

    const linuxDone = Array.isArray(linux.done) ? linux.done.filter((x) => typeof x === 'string') : [];
    const networkDone = network.done && typeof network.done === 'object' ? Object.keys(network.done).filter((key) => network.done[key]) : [];
    const sqlSolved = sql.solved && typeof sql.solved === 'object' ? Object.keys(sql.solved).filter((key) => sql.solved[key]) : [];
    const autoSolved = auto.solved && typeof auto.solved === 'object' ? Object.keys(auto.solved).filter((key) => auto.solved[key]) : [];
    const commands = Array.isArray(linux.commandSkills) ? linux.commandSkills.filter((x) => typeof x === 'string' && x.length < 100) : [];
    const crossDone = Object.keys(cross).filter((key) => key !== 'updatedAt' && cross[key] === true);

    const items = revision.items && typeof revision.items === 'object' ? Object.values(revision.items) : [];
    const due = items.filter((item) => item && Number.isFinite(Number(item.dueAt)) && Number(item.dueAt) <= now).length;

    const networkRecallItems = Object.entries(read(KEYS.networkRecall))
      .map(([command, record]) => ({ command, record }))
      .filter((item) => item.record && Number.isFinite(Number(item.record.dueAt)));
    const networkRecallDue = networkRecallItems.filter((item) => Number(item.record.dueAt) <= now).length;

    const sqlCatalogList = cat.sql && cat.sql.missions ? [].concat(cat.sql.missions.postgres || [], cat.sql.missions.mssql || []) : null;
    const autoCatalogList = cat.auto && Array.isArray(cat.auto.missions) ? cat.auto.missions : null;

    const sqlRecallCards = (sql.recall && sql.recall.cards) || {};
    const autoRecallCards = (auto.recall && auto.recall.cards) || {};
    const sqlRecallDue = countDeckRecallDue(sqlSolved, sqlRecallCards, sqlCatalogList, now);
    const autoRecallDue = countDeckRecallDue(autoSolved, autoRecallCards, autoCatalogList, now);

    const focus = adaptiveFocus(linux, network, revision, networkRecallItems, sql, auto, cat, sqlRecallDue, autoRecallDue);

    return {
      linuxDone,
      networkDone,
      sqlSolved,
      autoSolved,
      commands,
      crossDone,
      due,
      networkRecallDue,
      networkRecallSaved: networkRecallItems.length,
      sqlRecallDue,
      sqlRecallSaved: Object.keys(sqlRecallCards).length,
      autoRecallDue,
      autoRecallSaved: Object.keys(autoRecallCards).length,
      focus
    };
  }

  function portfolioSnapshot(catalogExtra) {
    const cat = getCatalog(catalogExtra);
    const linux = read(KEYS.linux);
    const network = read(KEYS.network);
    const sql = read(KEYS.sql);
    const auto = read(KEYS.auto);

    const linuxIds = Array.isArray(linux.done) ? linux.done.filter((x) => typeof x === 'string') : [];
    const completedLinux = linuxIds.map((id) => {
      const meta = resolveLinuxMission(id, cat);
      const timing = (Array.isArray(linux.times) ? linux.times : []).filter((t) => t && t.id === id).slice(-1)[0];
      return {
        id,
        title: meta.title,
        skillArea: meta.skillArea,
        evidence: 'Completed simulated Linux mission',
        durationMs: timing && Number.isFinite(Number(timing.ms)) ? Number(timing.ms) : null,
        hints: timing && Number.isFinite(Number(timing.hints)) ? Number(timing.hints) : null
      };
    });

    const networkDone = network.done && typeof network.done === 'object' ? Object.keys(network.done).filter((id) => network.done[id]) : [];
    const networkEvidence = networkDone.map((id) => ({
      id,
      title: humanize(id),
      skillArea: 'Network operations',
      evidence: 'Completed simulated network mission'
    }));

    const sqlSolved = sql.solved && typeof sql.solved === 'object' ? Object.keys(sql.solved).filter((id) => sql.solved[id]) : [];
    const sqlDiag = sql.diagnosed && typeof sql.diagnosed === 'object' ? sql.diagnosed : {};
    const sqlEvidence = sqlSolved.map((id) => {
      const meta = resolveSqlMission(id, cat);
      const timing = sql.times && sql.times[id];
      return {
        id,
        title: meta.title,
        engine: meta.engine,
        skillArea: meta.skillArea,
        diagnosed: sqlDiag[id] === 'right',
        evidence: 'Completed SQL mission (' + meta.engine + ')',
        bestMs: Number.isFinite(Number(timing && timing.ms)) ? Number(timing.ms) : (Number.isFinite(Number(timing)) ? Number(timing) : null)
      };
    });
    const sqlDiagRight = Object.values(sqlDiag).filter((v) => v === 'right').length;
    const sqlQuizHistory = Array.isArray(sql.quizHistory) ? sql.quizHistory.slice(-20) : [];

    const autoSolved = auto.solved && typeof auto.solved === 'object' ? Object.keys(auto.solved).filter((id) => auto.solved[id]) : [];
    const autoDiag = auto.diagnosed && typeof auto.diagnosed === 'object' ? auto.diagnosed : {};
    const autoEvidence = autoSolved.map((id) => {
      const meta = resolveAutoMission(id, cat);
      const timing = auto.times && auto.times[id];
      return {
        id,
        title: meta.title,
        domain: meta.domain,
        topics: meta.topics,
        diagnosed: autoDiag[id] === 'right',
        evidence: 'Completed simulated network automation mission',
        bestMs: Number.isFinite(Number(timing && timing.ms)) ? Number(timing.ms) : (Number.isFinite(Number(timing)) ? Number(timing) : null)
      };
    });
    const autoDiagRight = Object.values(autoDiag).filter((v) => v === 'right').length;
    const autoQuizBest = auto.quiz && auto.quiz.best && typeof auto.quiz.best === 'object' ? auto.quiz.best : {};
    const autoQuizHistory = Array.isArray(auto.quiz && auto.quiz.history) ? auto.quiz.history.slice(-20) : [];

    const commandSkills = Array.isArray(linux.commandSkills) ? linux.commandSkills.filter((x) => typeof x === 'string' && x.length < 100) : [];
    const journalCount = Array.isArray(network.journal) ? network.journal.length : 0;
    const changesCount = Array.isArray(network.changes) ? network.changes.length : 0;
    const archivesCount = Array.isArray(network.configArchives) ? network.configArchives.length : 0;

    return {
      schemaVersion: 2,
      generatedAt: new Date().toISOString(),
      evidenceBasis: 'Local completion records from educational simulations; not a certification or proof of work on production systems.',
      summary: {
        totalMissions: completedLinux.length + networkEvidence.length + sqlEvidence.length + autoEvidence.length,
        linuxMissions: completedLinux.length,
        networkMissions: networkEvidence.length,
        sqlMissions: sqlEvidence.length,
        automationMissions: autoEvidence.length,
        commandDrills: commandSkills.length,
        networkJournalEntries: journalCount,
        sqlDiagnosticsPassed: sqlDiagRight,
        automationDiagnosticsPassed: autoDiagRight,
        sqlMockExamsTaken: sqlQuizHistory.length,
        automationMockExamsTaken: autoQuizHistory.length
      },
      tracks: {
        linux: {
          missions: completedLinux,
          commandDrills: commandSkills
        },
        network: {
          missions: networkEvidence,
          journalEntryCount: journalCount,
          configurationChanges: changesCount,
          configurationArchives: archivesCount
        },
        sql: {
          missions: sqlEvidence,
          diagnosticsPassed: sqlDiagRight,
          recallCardsTracked: sql.recall && sql.recall.cards ? Object.keys(sql.recall.cards).length : 0,
          mockExamsTaken: sqlQuizHistory.length,
          quizHistory: sqlQuizHistory
        },
        automation: {
          missions: autoEvidence,
          diagnosticsPassed: autoDiagRight,
          recallCardsTracked: auto.recall && auto.recall.cards ? Object.keys(auto.recall.cards).length : 0,
          bestDomainScores: autoQuizBest,
          mockExamsTaken: autoQuizHistory.length,
          quizHistory: autoQuizHistory
        }
      }
    };
  }

  let trigger = null;
  let dialog = null;
  let portfolioTrigger = null;
  let portfolioEl = null;

  function close() {
    if (dialog) {
      dialog.remove();
      dialog = null;
    }
    if (trigger && trigger.isConnected) trigger.focus();
  }

  function closePortfolio() {
    if (portfolioEl) {
      portfolioEl.remove();
      portfolioEl = null;
    }
    const existing = document.getElementById('portfolioDialog');
    if (existing) existing.remove();
    if (portfolioTrigger && portfolioTrigger.isConnected) portfolioTrigger.focus();
  }

  function card(title, count, detail, list, kind) {
    return '<section class="daily-map-node ' + kind + '">'
      + '<div class="daily-map-node-head"><span class="daily-map-dot" aria-hidden="true"></span><div><h3>' + title + '</h3><strong>' + count + '</strong></div></div>'
      + '<p>' + detail + '</p>'
      + (list ? '<ul>' + list + '</ul>' : '<small>No evidence recorded yet</small>')
      + '</section>';
  }

  function trapTab(container, event) {
    if (event.key !== 'Tab') return;
    const controls = Array.from(container.querySelectorAll('a[href],button:not([disabled])'));
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function open(catalogExtra) {
    injectStyles();
    if (dialog) close();
    trigger = document.activeElement;
    const data = snapshot(catalogExtra);
    const base = detectBase();
    const track = currentTrack();

    const urls = {
      linux: base,
      linuxRecall: base + '?dailyReview=1',
      network: base + 'network-trainer/',
      networkKnowledge: base + 'network-trainer/?view=knowledge',
      networkRecall: base + 'network-trainer/?view=knowledge&dailyReview=1',
      sql: base + 'sql-trainer/',
      sqlRecall: base + 'sql-trainer/?dailyReview=1',
      automation: base + 'automation-trainer/',
      autoRecall: base + 'automation-trainer/?dailyReview=1'
    };

    const focusMeta = {
      network: { href: urls.networkKnowledge, action: 'Open Network Knowledge', badge: 'Network Trainer' },
      linux: { href: urls.linux, action: 'Open Linux practice', badge: 'Linux' },
      sql: { href: urls.sql, action: 'Open SQL Sysadmin', badge: 'SQL Sysadmin' },
      automation: { href: urls.automation, action: 'Open Automation Sysadmin', badge: 'Automation Sysadmin' },
      both: { href: urls[track] || urls.linux, action: 'Choose a learning track', badge: 'All 4 tracks' }
    }[data.focus.track] || { href: urls.linux, action: 'Choose a learning track', badge: 'All 4 tracks' };

    const focusCard = '<section class="daily-focus" aria-label="Adaptive practice recommendation">'
      + '<div><span class="daily-eyebrow">Recommended focus · ' + esc(data.focus.source) + '</span>'
      + '<h3>' + esc(data.focus.title) + '</h3>'
      + '<p>' + esc(data.focus.reason) + '</p>'
      + '<a class="daily-action primary daily-focus-action" data-dp-focus href="' + focusMeta.href + '">' + focusMeta.action + '</a></div>'
      + '<span class="daily-focus-track">' + esc(focusMeta.badge) + '</span></section>';

    const reviewParts = [];
    if (data.due) {
      reviewParts.push(track === 'linux'
        ? '<button class="daily-action primary" type="button" data-dp-review>Linux recall · ' + data.due + ' due</button>'
        : '<a class="daily-action primary" data-dp-review href="' + urls.linuxRecall + '">Linux recall · ' + data.due + ' due</a>');
    }
    if (data.networkRecallDue) {
      reviewParts.push('<a class="daily-action primary" data-dp-network-review href="' + urls.networkRecall + '">Network recall · ' + data.networkRecallDue + ' due</a>');
    }
    if (data.sqlRecallDue) {
      reviewParts.push(track === 'sql'
        ? '<button class="daily-action primary" type="button" data-dp-sql-review>SQL recall · ' + data.sqlRecallDue + ' due</button>'
        : '<a class="daily-action primary" data-dp-sql-review href="' + urls.sqlRecall + '">SQL recall · ' + data.sqlRecallDue + ' due</a>');
    }
    if (data.autoRecallDue) {
      reviewParts.push(track === 'automation'
        ? '<button class="daily-action primary" type="button" data-dp-auto-review>Automation recall · ' + data.autoRecallDue + ' due</button>'
        : '<a class="daily-action primary" data-dp-auto-review href="' + urls.autoRecall + '">Automation recall · ' + data.autoRecallDue + ' due</a>');
    }

    const review = reviewParts.length
      ? '<div class="daily-review-actions">' + reviewParts.join('') + '</div>'
      : '<p class="daily-muted">No recall reviews are due. New completed learning checkpoints will appear here automatically.</p>';

    dialog = document.createElement('div');
    dialog.id = 'dailyPracticeDialog';
    dialog.className = 'daily-practice-backdrop';
    dialog.innerHTML = '<section class="daily-practice-dialog" role="dialog" aria-modal="true" aria-labelledby="dailyPracticeTitle">'
      + '<header class="daily-practice-head"><div><span class="daily-eyebrow">Your learning routine · 4 tracks</span><h2 id="dailyPracticeTitle">Daily practice</h2></div>'
      + '<button type="button" class="daily-action" data-dp-close aria-label="Close daily practice">Close</button></header>'
      + '<p class="daily-intro">A short, repeatable session built from your saved learning progress across Linux, Network, SQL, and Automation. Your progress stays in this browser profile.</p>'
      + focusCard
      + '<section class="daily-session" aria-label="Guided 10-minute learning session"><div><span class="daily-eyebrow">Suggested 10-minute session</span><h3>Recall · Practise · Reflect</h3></div>'
      + '<ol class="daily-session-steps">'
      + '<li><strong>Recall (2 min)</strong><span>Revisit concepts scheduled for review.</span><div class="daily-session-action">' + review + '</div></li>'
      + '<li><strong>Practise (6 min)</strong><span>Choose one guided task and work through it in a simulator.</span><div class="daily-session-action daily-practice-links">'
      + '<a class="daily-action" data-dp-linux-practice href="' + urls.linux + '">Continue Linux</a>'
      + '<a class="daily-action" data-dp-network-practice href="' + urls.network + '">Open Network Sysadmin</a>'
      + '<a class="daily-action" data-dp-sql-practice href="' + urls.sql + '">Open SQL Sysadmin</a>'
      + '<a class="daily-action" data-dp-auto-practice href="' + urls.automation + '">Open Automation Sysadmin</a>'
      + '</div></li>'
      + '<li><strong>Reflect (2 min)</strong><span>Review the evidence you have actually demonstrated across all tracks.</span><div class="daily-session-action"><button class="daily-action" type="button" data-dp-portfolio>View skill portfolio</button></div></li>'
      + '</ol></section>'
      + '<div class="daily-map-title"><div><span class="daily-eyebrow">Evidence map</span><h3>Skill progression</h3></div><button class="daily-action" type="button" data-dp-refresh>Refresh</button></div>'
      + '<p class="daily-muted">Each node counts saved completions or demonstrated skills. These are learning records, not certifications or production credentials.</p>'
      + '<div class="daily-skill-map" aria-label="Skill progression evidence">'
      + card('Linux administration', data.linuxDone.length, 'Completed simulated missions', names(data.linuxDone, 3), 'linux')
      + card('Network operations', data.networkDone.length, 'Completed simulated network missions · ' + data.networkRecallDue + ' recall due', names(data.networkDone, 3), 'network')
      + card('SQL administration', data.sqlSolved.length, 'PostgreSQL & SQL Server missions · ' + data.sqlRecallDue + ' recall due', names(data.sqlSolved, 3), 'sql')
      + card('Network automation', data.autoSolved.length, 'Python, REST APIs, Git & 200-901 · ' + data.autoRecallDue + ' recall due', names(data.autoSolved, 3), 'automation')
      + card('Command-line skills', data.commands.length, 'Commands demonstrated in practice', names(data.commands, 4), 'commands')
      + card('Integrated operations', data.crossDone.length, 'Cross-track objectives recorded', names(data.crossDone, 4), 'integrated')
      + '</div>'
      + '<p class="daily-foot">The map reads the existing Linux, Network, SQL, Automation, spaced-recall and cross-track records. It does not change campaign progress, expose journal text, or send data to a server.</p>'
      + '</section>';

    dialog.addEventListener('click', (event) => {
      if (event.target === dialog || event.target.closest('[data-dp-close]')) {
        close();
        return;
      }
      if (event.target.closest('[data-dp-review]') && track === 'linux') {
        close();
        const button = document.getElementById('btnRevisionReview');
        if (button) button.click();
        return;
      }
      if (event.target.closest('[data-dp-sql-review]') && track === 'sql') {
        close();
        const button = document.getElementById('btnRecallReview');
        if (button) button.click();
        return;
      }
      if (event.target.closest('[data-dp-auto-review]') && track === 'automation') {
        close();
        const button = document.getElementById('btnRecall');
        if (button) button.click();
        return;
      }
      if (event.target.closest('[data-dp-portfolio]')) {
        close();
        openPortfolio(catalogExtra);
        return;
      }
      if (event.target.closest('[data-dp-refresh]')) {
        open(catalogExtra);
      }
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      trapTab(dialog, event);
    });
    document.body.appendChild(dialog);
    const closeBtn = dialog.querySelector('[data-dp-close]');
    if (closeBtn) closeBtn.focus();
  }

  function openPortfolio(catalogExtra) {
    injectStyles();
    closePortfolio();
    portfolioTrigger = document.activeElement;
    const data = portfolioSnapshot(catalogExtra);

    const li = data.tracks.linux.missions.map((item) => '<li><strong>' + esc(item.title) + '</strong> <span class="portfolio-muted">· ' + esc(item.skillArea) + '</span>' + (item.durationMs != null ? ' <span class="portfolio-muted">· ' + esc(fmtDur(item.durationMs)) + '</span>' : '') + '</li>').join('');
    const ni = data.tracks.network.missions.map((item) => '<li><strong>' + esc(item.title) + '</strong> <span class="portfolio-muted">· ' + esc(item.skillArea) + '</span></li>').join('');
    const si = data.tracks.sql.missions.map((item) => '<li><strong>' + esc(item.title) + '</strong> <span class="portfolio-muted">· ' + esc(item.engine) + ' · ' + esc(item.skillArea) + '</span>' + (item.diagnosed ? ' <span class="portfolio-muted">· Diagnose passed</span>' : '') + '</li>').join('');
    const ai = data.tracks.automation.missions.map((item) => '<li><strong>' + esc(item.title) + '</strong> <span class="portfolio-muted">· ' + esc(item.domain) + '</span>' + (item.diagnosed ? ' <span class="portfolio-muted">· Concept check passed</span>' : '') + '</li>').join('');
    const drills = data.tracks.linux.commandDrills.map((name) => '<li>' + esc(name) + '</li>').join('');

    const bestDomKeys = Object.keys(data.tracks.automation.bestDomainScores || {}).sort();
    const autoSummaryParts = [
      data.summary.automationMissions + ' missions',
      data.summary.automationDiagnosticsPassed + ' concept checks passed',
      data.summary.automationMockExamsTaken + ' timed exams'
    ];
    if (bestDomKeys.length) {
      autoSummaryParts.push('Best domain quiz: ' + bestDomKeys.map((d) => d + ' ' + data.tracks.automation.bestDomainScores[d] + '%').join(', '));
    }

    portfolioEl = document.createElement('div');
    portfolioEl.id = 'portfolioDialog';
    portfolioEl.className = 'daily-practice-backdrop bash-workshop-backdrop';
    portfolioEl.innerHTML = '<section class="daily-practice-dialog bash-workshop-dialog portfolio-dialog" role="dialog" aria-modal="true" aria-labelledby="portfolioTitle">'
      + '<div class="daily-practice-head bash-workshop-head"><div><div class="daily-eyebrow eyebrow">Career evidence · Local learning record (all 4 tracks)</div><h2 id="portfolioTitle">Professional skill portfolio</h2></div>'
      + '<button class="daily-action btn" type="button" data-portfolio-close>Close</button></div>'
      + '<p class="portfolio-intro">A transparent record of completed practice across Linux, Network, SQL, and Automation Sysadmin. Counts come from saved simulation outcomes; they are not certifications, production experience or externally verified credentials.</p>'
      + '<div class="portfolio-stats">'
      + '<div class="portfolio-stat"><strong>' + data.summary.linuxMissions + '</strong><span>Linux missions completed</span></div>'
      + '<div class="portfolio-stat"><strong>' + data.summary.networkMissions + '</strong><span>Network missions completed</span></div>'
      + '<div class="portfolio-stat"><strong>' + data.summary.sqlMissions + '</strong><span>SQL &amp; DBA missions completed</span></div>'
      + '<div class="portfolio-stat"><strong>' + data.summary.automationMissions + '</strong><span>Automation missions completed</span></div>'
      + '<div class="portfolio-stat"><strong>' + data.summary.commandDrills + '</strong><span>Command drills demonstrated</span></div>'
      + '</div>'
      + '<section class="portfolio-track"><h3>Linux system administration</h3><p class="portfolio-muted">Mission completions are grouped by their authored skill area. Optional recorded durations are shown only when available.</p>'
      + '<ul class="portfolio-evidence">' + (li || '<li>No completed Linux missions recorded yet.</li>') + '</ul>'
      + (drills ? '<h4>Command skills demonstrated</h4><ul class="portfolio-evidence">' + drills + '</ul>' : '') + '</section>'
      + '<section class="portfolio-track"><h3>Network operations</h3><p class="portfolio-muted">' + data.summary.networkMissions + ' completed simulated network missions · ' + data.tracks.network.journalEntryCount + ' saved journal entries · ' + data.tracks.network.configurationChanges + ' recorded configuration changes.</p>'
      + '<ul class="portfolio-evidence">' + (ni || '<li>No completed network missions recorded yet.</li>') + '</ul></section>'
      + '<section class="portfolio-track"><h3>SQL database administration</h3><p class="portfolio-muted">' + data.summary.sqlMissions + ' completed PostgreSQL &amp; SQL Server missions · ' + data.summary.sqlDiagnosticsPassed + ' diagnose checks passed · ' + data.summary.sqlMockExamsTaken + ' timed exams completed.</p>'
      + '<ul class="portfolio-evidence">' + (si || '<li>No completed SQL missions recorded yet.</li>') + '</ul></section>'
      + '<section class="portfolio-track"><h3>Network automation (CCNA 200-901)</h3><p class="portfolio-muted">' + esc(autoSummaryParts.join(' · ')) + '</p>'
      + '<ul class="portfolio-evidence">' + (ai || '<li>No completed Automation missions recorded yet.</li>') + '</ul></section>'
      + '<p class="portfolio-muted">Evidence is read from this browser profile only. This view does not upload, alter or merge any track’s progress. Export contains completion summaries, not terminal history, credentials or journal text.</p>'
      + '<div class="portfolio-actions"><button class="daily-action primary btn primary" type="button" data-portfolio-export>Export evidence JSON</button><button class="daily-action btn" type="button" data-portfolio-print>Print / save as PDF</button></div>'
      + '</section>';

    portfolioEl.addEventListener('click', (event) => {
      if (event.target === portfolioEl || event.target.closest('[data-portfolio-close]')) {
        closePortfolio();
        return;
      }
      if (event.target.closest('[data-portfolio-export]')) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'the-last-sysadmin-skill-portfolio.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        return;
      }
      if (event.target.closest('[data-portfolio-print]')) {
        window.print();
      }
    });
    portfolioEl.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closePortfolio();
        return;
      }
      trapTab(portfolioEl, event);
    });
    document.body.appendChild(portfolioEl);
    const closeBtn = portfolioEl.querySelector('[data-portfolio-close]');
    if (closeBtn) closeBtn.focus();
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('dailyPracticeStyles')) return;
    const style = document.createElement('style');
    style.id = 'dailyPracticeStyles';
    style.textContent = `
.daily-practice-backdrop{position:fixed;inset:0;z-index:100;background:rgba(5,9,15,.84);display:flex;align-items:center;justify-content:center;padding:16px}
.daily-practice-dialog{width:min(880px,100%);max-height:90vh;max-height:90svh;overflow:auto;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:14px;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.5)}
.daily-practice-head,.daily-map-title,.daily-map-node-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.daily-practice-head h2{font:700 24px var(--f-display,inherit);margin:2px 0 0;color:var(--ink)}
.daily-eyebrow{font:600 11px var(--f-display,inherit);letter-spacing:.14em;text-transform:uppercase;color:var(--amber)}
.daily-intro,.daily-muted,.daily-foot{font-size:13px;color:var(--muted)}
.daily-focus{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin:16px 0 0;padding:14px 16px;border:1px solid var(--line);border-radius:10px;background:var(--raise)}
.daily-focus h3{font:600 16px var(--f-display,inherit);margin:4px 0;color:var(--ink)}.daily-focus p{font-size:12px;color:var(--muted);margin:5px 0 0;max-width:62ch}
.daily-focus-track{font-size:11px;color:var(--muted);white-space:nowrap;border:1px solid var(--line);border-radius:5px;padding:4px 7px}
.daily-session{margin:12px 0;padding:16px;background:var(--raise);border:1px solid var(--line);border-radius:10px}
.daily-session h3,.daily-map-title h3{font:600 18px var(--f-display,inherit);margin:3px 0 10px;color:var(--ink)}
.daily-session ol{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding-left:22px;margin:0}
.daily-session li{padding-right:8px;min-width:0}.daily-session li strong,.daily-session li span{display:block}.daily-session li span{font-size:12px;color:var(--muted)}
.daily-actions,.daily-session-action{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.daily-review-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.daily-action{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:7px 11px;border:1px solid var(--line);border-radius:7px;background:var(--panel);color:var(--ink);font:600 12px var(--f-body,inherit);text-decoration:none;cursor:pointer;text-align:center}
.daily-action:hover,.daily-action:focus-visible{border-color:var(--amber);outline:2px solid var(--amber);outline-offset:1px}
.daily-action.primary{background:var(--amber);border-color:var(--amber);color:var(--on-amber,#071318)}
.daily-skill-map{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:12px}
.daily-map-node{position:relative;min-width:0;padding:14px;border:1px solid var(--line);border-radius:10px;background:var(--raise)}
.daily-map-node:before{content:"";position:absolute;left:20px;top:-13px;height:13px;border-left:1px solid var(--muted);opacity:.5}
.daily-map-node-head{justify-content:flex-start}.daily-map-dot{width:13px;height:13px;flex:none;border:2px solid var(--blue,#7fb2f5);border-radius:50%;box-shadow:0 0 0 4px color-mix(in srgb,var(--blue,#7fb2f5) 12%,transparent)}
.daily-map-node.network .daily-map-dot,.daily-map-node.network-recall .daily-map-dot{border-color:var(--green,var(--good,#5ec492));box-shadow:0 0 0 4px color-mix(in srgb,var(--green,var(--good,#5ec492)) 12%,transparent)}
.daily-map-node.sql .daily-map-dot{border-color:var(--accent,var(--amber));box-shadow:0 0 0 4px color-mix(in srgb,var(--accent,var(--amber)) 12%,transparent)}
.daily-map-node.automation .daily-map-dot{border-color:var(--amber);box-shadow:0 0 0 4px color-mix(in srgb,var(--amber) 14%,transparent)}
.daily-map-node.commands .daily-map-dot{border-color:var(--amber);box-shadow:0 0 0 4px color-mix(in srgb,var(--amber) 12%,transparent)}
.daily-map-node.integrated .daily-map-dot{border-color:var(--violet,#c79bf2);box-shadow:0 0 0 4px color-mix(in srgb,var(--violet,#c79bf2) 12%,transparent)}
.daily-map-node h3{font:600 14px var(--f-display,inherit);margin:0;color:var(--ink)}.daily-map-node strong{font:700 19px var(--f-display,inherit);color:var(--amber);margin-left:auto;font-variant-numeric:tabular-nums}
.daily-map-node p{font-size:12px;color:var(--muted);margin:8px 0}
.daily-map-node ul{display:flex;gap:5px;flex-wrap:wrap;list-style:none;padding:0;margin:8px 0 0}
.daily-map-node li{font-size:11px;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:5px;padding:4px 7px;text-transform:capitalize}
.daily-map-node small{font-size:11px;color:var(--muted)}
.daily-foot{border-top:1px solid var(--line);padding-top:12px;margin-top:16px}
.portfolio-dialog{width:min(860px,100%);max-height:min(88vh,900px);overflow:auto}
.portfolio-intro{color:var(--muted);font-size:13px;margin:8px 0 16px}
.portfolio-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin:12px 0}
.portfolio-stat{background:var(--raise);border:1px solid var(--line);border-radius:8px;padding:10px;min-width:0}
.portfolio-stat strong{display:block;font:600 21px var(--f-display,inherit);color:var(--green,var(--good,#5ec492))}
.portfolio-stat span{display:block;color:var(--muted);font-size:11px}
.portfolio-track{border:1px solid var(--line);border-radius:8px;padding:12px;margin:10px 0;background:var(--panel)}
.portfolio-track h3{font:600 15px var(--f-display,inherit);margin:0 0 8px;color:var(--amber)}
.portfolio-track h4{font:600 13px var(--f-display,inherit);margin:10px 0 6px;color:var(--ink)}
.portfolio-evidence{display:grid;gap:5px;max-height:220px;overflow:auto;list-style:none;padding:0;margin:6px 0 0}
.portfolio-evidence li{font-size:12px;padding:6px 8px;background:var(--raise);border-radius:5px;overflow-wrap:anywhere;color:var(--ink)}
.portfolio-muted{color:var(--muted);font-size:11px}
.portfolio-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
@media(max-width:620px){
  .daily-practice-backdrop{padding:7px}
  .daily-practice-dialog,.portfolio-dialog{padding:14px;max-height:95vh}
  .daily-focus{flex-direction:column}
  .daily-session ol{grid-template-columns:1fr;gap:8px}
  .daily-skill-map{grid-template-columns:1fr}
  .daily-actions,.daily-review-actions{display:flex;flex-wrap:wrap;gap:6px}
  .daily-action{min-width:0}
  .portfolio-stats{grid-template-columns:1fr 1fr}
}
@media(prefers-reduced-motion:reduce){.daily-practice-dialog *{scroll-behavior:auto!important}}
@media print{body *{visibility:hidden!important}#portfolioDialog,#portfolioDialog *{visibility:visible!important}#portfolioDialog{position:absolute!important;inset:0!important;background:white!important;color:black!important;max-height:none!important;overflow:visible!important;padding:0!important}#portfolioDialog .daily-practice-dialog{box-shadow:none!important;border:0!important;background:white!important;color:black!important;max-height:none!important;overflow:visible!important}#portfolioDialog .portfolio-track,#portfolioDialog .portfolio-stat{background:white!important;color:black!important;border:1px solid #999!important}#portfolioDialog .portfolio-actions,#portfolioDialog [data-portfolio-close]{display:none!important}}
`;
    document.head.appendChild(style);
  }

  function init() {
    if (typeof document === 'undefined') return;
    injectStyles();
    const stats = document.querySelector('.stats');
    if (stats && !document.getElementById('btnDailyPractice')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.id = 'btnDailyPractice';
      button.textContent = 'Daily practice';
      button.title = 'Open a short practice plan and visual map of saved learning evidence across all four tracks';
      button.addEventListener('click', () => open());
      stats.insertBefore(button, stats.firstChild);
    }
    if (!document.documentElement.dataset.dailyPracticeDelegated) {
      document.documentElement.dataset.dailyPracticeDelegated = 'true';
      document.addEventListener('click', (event) => {
        const dpBtn = event.target.closest('[data-daily-practice]');
        if (dpBtn) {
          const menu = dpBtn.closest('details.top-menu');
          if (menu) menu.open = false;
          open();
          return;
        }
        const pfBtn = event.target.closest('[data-skill-portfolio]');
        if (pfBtn) {
          const menu = pfBtn.closest('details.top-menu');
          if (menu) menu.open = false;
          openPortfolio();
        }
      });
    }
  }

  global.DailyPractice = {
    snapshot,
    portfolioSnapshot,
    open,
    close,
    openPortfolio,
    closePortfolio
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.DailyPractice;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
