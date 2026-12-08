#!/usr/bin/env node
// Copies the browser runtime of PGlite (PostgreSQL compiled to WebAssembly)
// from node_modules into sql-trainer/vendor/pglite so the static site can
// serve it. The copy is generated (git-ignored) and runs on `npm install`/`npm ci`.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'node_modules', '@electric-sql', 'pglite');
const DEST = path.join(ROOT, 'sql-trainer', 'vendor', 'pglite');

function wanted(rel) {
  if (rel.endsWith('.map') || rel.endsWith('.d.ts') || rel.endsWith('.d.cts') || rel.endsWith('.cjs')) return false;
  if (/^(index|initdb|pglite)\.js$/.test(rel) || /^chunk-[A-Z0-9]+\.js$/.test(rel)) return true;
  if (/^(pglite\.wasm|pglite\.data|initdb\.wasm)$/.test(rel)) return true;
  if (/^worker\/index\.js$/.test(rel) || /^fs\/[a-z0-9-]+\.js$/.test(rel)) return true;
  return false;
}

function listFiles(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...listFiles(path.join(dir, e.name), rel));
    else out.push(rel);
  }
  return out;
}

function vendor() {
  if (!fs.existsSync(path.join(SRC, 'dist'))) {
    console.warn('  ! @electric-sql/pglite is not installed; SQL Sysadmin runtime not vendored.');
    return [];
  }
  fs.rmSync(DEST, { recursive: true, force: true });
  const files = listFiles(path.join(SRC, 'dist')).filter(wanted);
  for (const rel of files) {
    const to = path.join(DEST, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(SRC, 'dist', rel), to);
  }
  fs.copyFileSync(path.join(SRC, 'LICENSE'), path.join(DEST, 'LICENSE'));
  const version = require(path.join(SRC, 'package.json')).version;
  fs.writeFileSync(path.join(DEST, 'VERSION'), version + '\n');
  return files;
}

if (require.main === module) {
  const files = vendor();
  if (files.length) console.log(`  ✓ vendored PGlite runtime (${files.length} files) into sql-trainer/vendor/pglite`);
}

module.exports = { vendor, wanted };
