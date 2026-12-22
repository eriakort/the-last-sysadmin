#!/usr/bin/env node
// Build project-catalog.json: every assignable item across the five tracks.
'use strict';

const fs = require('fs');
const path = require('path');
const { attemptKey } = require('../src/project-items');

const ROOT = path.join(__dirname, '..');
const item = (track, kind, id, title, extra) => ({
  track, kind, id, title: title || id,
  attemptKey: attemptKey(track, id),
  ...extra
});

function linuxItems() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'missions.js'), 'utf8');
  const out = [];
  const re = /\{\s*ch:\s*(\d+),\s*id:\s*'([^']+)',\s*title:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(src))) out.push(item('linux', 'mission', m[2], m[3], { chapter: Number(m[1]) }));
  return out;
}

function networkItems() {
  const net = require('../network-trainer/net-chapters');
  const ccna = require('../network-trainer/ccna-chapters');
  const sec = require('../network-trainer/ccna-sec-chapters');
  const M = require('../network-trainer/net-model');
  const ccnp = require('../network-trainer/ccnp-chapters').createCCNPCurriculum(M);
  const labs = net.chapters.map(m => item('network', 'lab', m.id, m.title, { group: 'Network Sysadmin', chapter: m.chapter }));
  const ccnaLabs = (ccna.ccnaChapters || []).map(m => item('network', 'lab', m.id, m.title, { group: 'CCNA 200-301' }));
  const secLabs = (sec.ccnaSecurityChapters || []).map(m => item('network', 'lab', m.id, m.title, { group: 'CCNA Security' }));
  const ent = (ccnp.ccnpEnterpriseChapters || []).map(m => item('network', 'lab', m.id, m.title, { group: 'CCNP Enterprise' }));
  const csec = (ccnp.ccnpSecurityChapters || []).map(m => item('network', 'lab', m.id, m.title, { group: 'CCNP Security' }));
  return [...labs, ...ccnaLabs, ...secLabs, ...ent, ...csec];
}

function sqlItems() {
  const sql = require('../sql-trainer/sql-missions');
  const pg = sql.missions.postgres.map(m => item('sql', 'mission', m.id, m.title, { group: 'PostgreSQL' }));
  const ms = sql.missions.mssql.map(m => item('sql', 'mission', m.id, m.title, { group: 'SQL Server' }));
  return [...pg, ...ms];
}

function automationItems() {
  const auto = require('../automation-trainer/auto-missions');
  return auto.missions.map(m => item('automation', 'mission', m.id, m.title, { group: 'CCNA Automation' }));
}

function aisecItems() {
  const aisec = require('../ai-security-trainer/aisec-missions');
  return aisec.MISSIONS.map(m => item('aisec', 'mission', m.id, m.title, { group: 'AI Security' }));
}

function buildCatalog() {
  const tracks = [
    { id: 'linux', label: 'Linux', items: linuxItems() },
    { id: 'network', label: 'Network', items: networkItems() },
    { id: 'sql', label: 'SQL', items: sqlItems() },
    { id: 'automation', label: 'Automation', items: automationItems() },
    { id: 'aisec', label: 'AI Security', items: aisecItems() }
  ];
  const seen = new Set();
  for (const t of tracks) {
    for (const i of t.items) {
      let key = i.track + ':' + i.id + (i.chapter != null ? ':' + i.chapter : '');
      if (seen.has(key)) key = key + ':' + seen.size;
      seen.add(key);
      i.catalogId = key;
      if (!i.attemptKey) throw new Error('missing attempt key for ' + key);
    }
  }
  return { generatedAt: new Date().toISOString(), tracks };
}

function writeCatalog(file) {
  const catalog = buildCatalog();
  fs.writeFileSync(file, JSON.stringify(catalog));
  return catalog;
}

if (require.main === module) {
  const out = path.join(ROOT, 'project-catalog.json');
  const catalog = writeCatalog(out);
  const n = catalog.tracks.reduce((s, t) => s + t.items.length, 0);
  console.log('Wrote ' + out + ' (' + n + ' items across ' + catalog.tracks.length + ' tracks).');
}

module.exports = { buildCatalog, writeCatalog };
