#!/usr/bin/env node
/*
 * Build step for The Last Sysadmin.
 *
 * The deployed files are GENERATED — never edit index.html or service-worker.js
 * by hand. Edit the sources under src/ and run `node build.js` (or `npm run build`).
 *
 *   src/shell-head.html   fixed <head> boilerplate (doctype, metas, manifest links)
 *   src/game.html         THE game — title, CSS, <body>, and the game <script> (edit this)
 *   src/shell-tail.html   fixed tail (service-worker registration + </body></html>)
 *   src/service-worker.js service-worker template; __VERSION__ is filled from src/version.txt
 *   src/version.txt       the cache version number — bump it to force clients to refresh
 *
 * Output: index.html, service-worker.js
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, 'src');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');

function build() {
  const head = read('shell-head.html');
  const version = read('version.txt').trim();
  const packageVersion = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;
  const gameTemplate = read('game.html');
  const helperScript = read('helpers.js');
  const filesystemScript = read('filesystem.js');
  const pathUtilsScript = read('path-utils.js');
  const permissionUtilsScript = read('permission-utils.js');
  const globPatternScript = read('glob-pattern.js');
  const textPatternScript = read('text-pattern-utils.js');
  const sedParserScript = read('sed-parser.js');
  const shellParserScript = read('shell-parser.js');
  const shellScriptParserScript = read('shell-script-parser.js');
  const shellLexerScript = read('shell-lexer.js');
  const checkerScript = read('checkers.js');
  const storyDataScript = read('story-data.js');
  const commandOptionsScript = read('command-options.js');
  const missionsScript = read('missions.js');
  const nanoEditorScript = read('nano-editor.js');
  const heredocParserScript = read('heredoc-parser.js');
  const projectItemsScript = read('project-items.js');
  const appScript = read('app.js');
  if (!gameTemplate.includes('<!--APP_SCRIPT-->')) throw new Error('src/game.html is missing the app script insertion point');
  const game = gameTemplate
    .replace('<!--APP_SCRIPT-->', () => '<script>\n' + helperScript + '\n</script>\n<script>\n' + filesystemScript + '\n</script>\n<script>\n' + pathUtilsScript + '\n</script>\n<script>\n' + permissionUtilsScript + '\n</script>\n<script>\n' + globPatternScript + '\n</script>\n<script>\n' + textPatternScript + '\n</script>\n<script>\n' + sedParserScript + '\n</script>\n<script>\n' + shellParserScript + '\n</script>\n<script>\n' + shellScriptParserScript + '\n</script>\n<script>\n' + shellLexerScript + '\n</script>\n<script>\n' + checkerScript + '\n</script>\n<script>\n' + storyDataScript + '\n</script>\n<script>\n' + commandOptionsScript + '\n</script>\n<script>\n' + nanoEditorScript + '\n</script>\n<script>\n' + missionsScript + '\n</script>\n<script>\n' + heredocParserScript + '\n</script>\n<script>\n' + projectItemsScript + '\n</script>\n<script>\n' + appScript + '\n</script>')
    .replace(/__APP_VERSION__/g, packageVersion)
    .replace(/__APP_BUILD__/g, version);
  const tail = read('shell-tail.html');
  const swTemplate = read('service-worker.js');

  // guards — fail loudly rather than ship something broken
  if (!/^\d+$/.test(version)) throw new Error(`src/version.txt must be a number, got "${version}"`);
  if (!game.includes('<div class="app">')) throw new Error('src/game.html is missing <div class="app"> — wrong source?');
  if (!game.includes('boot(load())')) throw new Error('src/game.html is missing boot(load()) — wrong source?');
  if (game.includes('__APP_VERSION__') || game.includes('__APP_BUILD__')) throw new Error('src/game.html contains an unresolved version token');
  if (!head.includes('<link rel="manifest"')) throw new Error('src/shell-head.html is missing the manifest link');
  if (!swTemplate.includes('__VERSION__')) throw new Error('src/service-worker.js is missing the __VERSION__ placeholder');

  const indexHtml = head + game + tail;
  const serviceWorker = swTemplate.replace(/__VERSION__/g, version);

  fs.writeFileSync(path.join(__dirname, 'index.html'), indexHtml);
  fs.writeFileSync(path.join(__dirname, 'service-worker.js'), serviceWorker);
  console.log(`Built index.html (${indexHtml.length} bytes) and service-worker.js (cache last-sysadmin-v${version}).`);
}

if (require.main === module) {
  try { build(); } catch (e) { console.error('BUILD FAILED:', e.message); process.exit(1); }
}
module.exports = build;
