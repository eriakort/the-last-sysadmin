#!/usr/bin/env node
/*
 * Staleness guard for every generated deployable application entry point.
 * Rebuild from source and fail if committed artifacts drift from that output.
 * Requires a git working tree (uses git diff); CI runs this after build.
 */
const fs = require('fs');
const crypto = require('crypto');
const { execSync, spawnSync } = require('child_process');
const path = require('path');
const build = require('../build.js');

const ROOT = path.join(__dirname, '..');
const OUTPUTS = ['index.html', 'service-worker.js', 'network-trainer/index.html', 'topic-guide/mission-index.js'];
const hashFile = rel => {
  const p = path.join(ROOT, rel);
  return fs.existsSync(p) ? crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') : null;
};
const hasGit = (() => {
  try {
    execSync('git rev-parse --is-inside-work-tree', { cwd: ROOT, stdio: 'pipe' });
    return true;
  } catch (_) {
    return false;
  }
})();

const beforeHashes = hasGit ? null : Object.fromEntries(OUTPUTS.map(f => [f, hashFile(f)]));

build(); // regenerate root index.html and service-worker.js from src/
fs.writeFileSync(path.join(ROOT, 'topic-guide', 'mission-index.js'), require('./build-topic-guide.js').render(require('./build-topic-guide.js').missionIndex()));

const networkBuild = spawnSync(process.execPath, [path.join(ROOT, 'network-trainer', 'build-ui.js')], {
  cwd: ROOT,
  encoding: 'utf8',
});
if (networkBuild.status !== 0) {
  console.error('  ✗ Network Trainer generated bundle could not be rebuilt.');
  console.error(networkBuild.stderr || networkBuild.stdout || 'Unknown build failure.');
  process.exit(networkBuild.status || 1);
}

if (hasGit) {
  try {
    execSync('git diff --exit-code -- ' + OUTPUTS.join(' '), { cwd: ROOT, stdio: 'pipe' });
    console.log('  ✓ root app, service worker, Network Trainer bundle and topic-guide mission index are in sync with their sources.');
  } catch (e) {
    const diff = (e.stdout || Buffer.from('')).toString();
    console.error('  ✗ Generated files are STALE.');
    console.error('    index.html, service-worker.js, network-trainer/index.html or topic-guide/mission-index.js differ from a fresh build.');
    console.error('    Edit source files, run npm run build and npm run build:net, then commit generated output.');
    console.error('    Never edit generated files by hand.\n');
    if (diff.trim()) console.error(diff.split('\n').slice(0, 60).join('\n'));
    process.exit(1);
  }
} else {
  const stale = OUTPUTS.filter(f => beforeHashes[f] !== hashFile(f));
  if (stale.length) {
    console.error('  ✗ Generated files were STALE and have been refreshed: ' + stale.join(', '));
    console.error('    Re-run build/freshness check to confirm clean state.');
    process.exit(1);
  }
  console.log('  ✓ root app, service worker, and Network Trainer bundle match a fresh build (checksum check).');
}
