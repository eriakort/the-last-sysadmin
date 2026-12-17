'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NETWORK_MODULES = [
  'track-quiz-bank-core.js',
  'track-quiz-bank-network-ext.js',
  'track-quiz-bank-ccnp.js',
  'track-quiz-bank-expansion.js',
  'track-quiz-bank-ccna-v2.js',
  'track-quiz-bank-ip-services-v6.js',
  'track-quiz-bank-ccna-cyber.js'
];

function loadSourceBanks() {
  // The network browser bundle loads these in the same order. Keep the export
  // sequence aligned with network-trainer/build-ui.js.
  global.window = global;
  global.TRACK_QUIZ_BANKS = {};
  require('../network-trainer/ccna-interface.js');
  for (const file of NETWORK_MODULES) require('../network-trainer/' + file);

  const linux = require('../linux-quiz-bank.js');
  const network = global.TRACK_QUIZ_BANKS || {};
  const automation = require('../automation-trainer/auto-quiz.js');
  const aiSecurity = require('../ai-security-trainer/aisec-quiz.js');
  const sqlMissions = require('../sql-trainer/sql-missions.js');
  const sqlRecall = require('../sql-trainer/sql-recall.js');
  const sqlCards = sqlRecall.allCardsForTopic('all', sqlMissions.missions, 'all');

  return {
    linux: linux.QUESTIONS,
    network: network.network,
    ccna: network.ccna,
    'ccna-security': network['ccna-sec'],
    'ccnp-enterprise': network['ccnp-ent'],
    'ccnp-security': network['ccnp-sec'],
    sql: sqlCards.map(q => ({
      ...q,
      domain: q.topic || q.engine || 'general',
      objective: q.engine || null
    })),
    automation: automation.QUESTIONS.map(q => ({
      ...q,
      domain: q.d || 'general',
      objective: q.t || null
    })),
    'ai-security': aiSecurity.QUESTIONS.map(q => ({
      ...q,
      domain: q.d || 'general',
      objective: q.t || null
    }))
  };
}

function validateQuestions(bankId, questions) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error(bankId + ': source bank is missing or empty');
  }
  const ids = new Set();
  for (const [index, q] of questions.entries()) {
    if (!q || typeof q !== 'object') throw new Error(bankId + ': question ' + index + ' is not an object');
    if (typeof q.id !== 'string' || !q.id.trim() || ids.has(q.id)) {
      throw new Error(bankId + ': question ' + index + ' has a missing or duplicate id');
    }
    ids.add(q.id);
    const stem = q.q || q.question || q.prompt;
    if (typeof stem !== 'string' || stem.trim().length < 12) {
      throw new Error(bankId + ': ' + q.id + ' has no usable question stem');
    }
    const minimumOptions = bankId === 'sql' ? 2 : 3;
    if (!Array.isArray(q.options) || q.options.length < minimumOptions || q.options.some(option => typeof option !== 'string' || !option.trim()) || new Set(q.options).size !== q.options.length) {
      throw new Error(bankId + ': ' + q.id + ' has invalid options');
    }
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) {
      throw new Error(bankId + ': ' + q.id + ' has an invalid answer index');
    }
    const explanation = q.because || q.why || q.explanation;
    if (typeof explanation !== 'string' || explanation.trim().length < 12) {
      throw new Error(bankId + ': ' + q.id + ' has no usable explanation');
    }
    if (typeof q.domain !== 'string' || !q.domain.trim()) {
      throw new Error(bankId + ': ' + q.id + ' has no domain mapping');
    }
  }
}

function exportBanks(outputDir = path.join(os.tmpdir(), 'the-last-sysadmin-private-question-banks')) {
  const banks = loadSourceBanks();
  fs.mkdirSync(outputDir, { recursive: true });
  const manifest = {};
  for (const bankId of Object.keys(banks).sort()) {
    const questions = banks[bankId];
    validateQuestions(bankId, questions);
    const payload = { schemaVersion: 1, bank: bankId, version: 1, questions };
    const target = path.join(outputDir, bankId + '.json');
    fs.writeFileSync(target, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
    manifest[bankId] = { file: target, count: questions.length };
  }
  return manifest;
}

if (require.main === module) {
  try {
    const outputDir = process.argv[2] || path.join(os.tmpdir(), 'the-last-sysadmin-private-question-banks');
    const manifest = exportBanks(outputDir);
    for (const [id, info] of Object.entries(manifest)) console.log(id + ': ' + info.count + ' questions -> ' + info.file);
    console.log('Export complete. Upload these files only to the private Supabase bucket using a trusted operator process.');
  } catch (error) {
    console.error('Private bank export failed: ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { exportBanks, loadSourceBanks, validateQuestions };
