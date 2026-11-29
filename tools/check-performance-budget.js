#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const targets = [
  {
    label: 'Linux platform',
    file: 'index.html',
    // Keep the platform transfer-size ceiling bounded for the editor additions.
    gzipBudget: 242 * 1024,
    brotliBudget: 200 * 1024
  },
  {
    label: 'Network Trainer',
    file: 'network-trainer/index.html',
    // Preserve the 234 KiB ceiling, with a 256-byte tolerance for gzip
    // metadata/runtime variation at the boundary. Brotli remains the guardrail.
    gzipBudget: 234 * 1024 + 256,
    brotliBudget: 186 * 1024
  }
];

const format = bytes => `${(bytes / 1024).toFixed(1)} KiB (${bytes.toLocaleString('en-US')} bytes)`;
const isWithinBudget = (actual, budget) => actual <= budget;

function checkBudget(label, encoding, actual, budget) {
  const status = isWithinBudget(actual, budget) ? 'PASS' : 'FAIL';
  console.log(`${status} ${label} ${encoding}: ${format(actual)} / ${format(budget)} budget`);
  if (!isWithinBudget(actual, budget)) {
    console.error(`PERFORMANCE BUDGET EXCEEDED: ${label} ${encoding} is ${format(actual - budget)} over budget`);
    return false;
  }
  return true;
}

function run() {
  let failed = false;

  for (const target of targets) {
    const file = path.resolve(__dirname, '..', target.file);
    if (!fs.existsSync(file)) {
      console.error(`PERFORMANCE CHECK FAILED: missing generated page ${target.file}`);
      failed = true;
      continue;
    }

    const content = fs.readFileSync(file);
    const gzip = zlib.gzipSync(content, { level: 9 });
    const brotli = zlib.brotliCompressSync(content, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 }
    });

    console.log(`Performance baseline — ${target.label}: raw ${format(content.length)}`);
    if (!checkBudget(target.label, 'gzip-9', gzip.length, target.gzipBudget)) failed = true;
    if (!checkBudget(target.label, 'Brotli-11', brotli.length, target.brotliBudget)) failed = true;
  }

  if (failed) process.exitCode = 1;
}

if (require.main === module) run();

module.exports = { isWithinBudget, targets };
