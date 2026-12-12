#!/usr/bin/env node
// Copies the browser runtime of Pyodide (CPython compiled to WebAssembly)
// from node_modules into automation-trainer/vendor/pyodide so the static site
// can serve it. The copy is generated (git-ignored) and runs on `npm install`/`npm ci`.
// Pyodide is licensed under the Mozilla Public License 2.0; its source is at
// https://github.com/pyodide/pyodide.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'node_modules', 'pyodide');
const DEST = path.join(ROOT, 'automation-trainer', 'vendor', 'pyodide');
// Everything loadPyodide() fetches at start-up. No packages are loaded from
// the Pyodide CDN: the trainer's pure-Python libraries come from automation-trainer/pylib.
const FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];

function vendor() {
  if (!fs.existsSync(path.join(SRC, 'pyodide.asm.wasm'))) {
    console.warn('  ! pyodide is not installed; Automation Sysadmin runtime not vendored.');
    return [];
  }
  fs.rmSync(DEST, { recursive: true, force: true });
  fs.mkdirSync(DEST, { recursive: true });
  for (const f of FILES) fs.copyFileSync(path.join(SRC, f), path.join(DEST, f));
  const version = require(path.join(SRC, 'package.json')).version;
  fs.writeFileSync(path.join(DEST, 'VERSION'), version + '\n');
  fs.writeFileSync(path.join(DEST, 'NOTICE'),
    `Pyodide ${version}, copied unmodified from the npm package "pyodide".\n` +
    'Licensed under the Mozilla Public License 2.0 (https://mozilla.org/MPL/2.0/).\n' +
    'Source code: https://github.com/pyodide/pyodide\n');
  return FILES;
}

if (require.main === module) {
  const files = vendor();
  if (files.length) console.log(`  ✓ vendored Pyodide runtime (${files.length} files) into automation-trainer/vendor/pyodide`);
}

module.exports = { vendor, FILES };
