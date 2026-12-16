'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const root = fs.readFileSync('src/game.html', 'utf8');
const network = fs.readFileSync('network-trainer/ui.js', 'utf8');
const sql = fs.readFileSync('sql-trainer/index.html', 'utf8');
const auto = fs.readFileSync('automation-trainer/index.html', 'utf8');
const rootCss = root.slice(0, root.indexOf('</style>'));
const networkCss = fs.readFileSync('network-trainer/workstation.css', 'utf8');
const sqlCss = sql.slice(0, sql.indexOf('</style>'));
const autoCss = auto.slice(0, auto.indexOf('</style>'));

assert.match(root, /<nav class="apptabs" aria-label="Application navigation">/);
assert.match(root, /<a class="apptab on" data-track="linux" href="\." aria-current="page"[^>]*>/);
assert.doesNotMatch(root, /<nav class="apptabs" role="tablist">/);
assert.match(rootCss, /:where\(a,button,input,select,textarea,\[tabindex\]\):focus-visible/);
assert.match(rootCss, /\.tline input:focus-visible/);
assert.match(rootCss, /\.race-modal input\[type=text\]:focus-visible/);

assert.match(network, /<nav class="apptabs" aria-label="Application navigation">/);
assert.match(network, /<a class="apptab on" data-track="network" href="#" aria-current="page"[^>]*>/);
assert.doesNotMatch(network, /<nav class="apptabs" role="tablist">/);
assert.match(networkCss, /:where\(a,button,input,select,textarea,\[tabindex\]\):focus-visible/);
assert.match(networkCss, /\.knowledge-command:focus-visible\s*\{[^}]*outline:2px solid var\(--focus\)/s);
assert.match(networkCss, /\.palette-search-row input:focus-visible/);

assert.match(sql, /<nav class="apptabs" aria-label="Application navigation">/);
assert.match(sql, /<a class="apptab on" data-track="sql" href="\.\/" aria-current="page"[^>]*>/);
assert.doesNotMatch(sql, /<nav class="apptabs" role="tablist">/);
assert.match(sqlCss, /a:focus-visible,summary:focus-visible,\.btn:focus-visible,select:focus-visible,textarea:focus-visible,input:focus-visible/);
assert.match(sql, /<div class="brief" id="brief" role="region" aria-label="Mission briefing"/);
assert.match(sql, /<div id="out" role="log" aria-live="polite"/);

assert.match(auto, /<nav class="apptabs" aria-label="Application navigation">/);
assert.match(auto, /<a class="apptab on" data-track="automation" href="\.\/" aria-current="page"[^>]*>/);
assert.doesNotMatch(auto, /<nav class="apptabs" role="tablist">/);
assert.match(autoCss, /a:focus-visible,summary:focus-visible,\.btn:focus-visible,select:focus-visible,textarea:focus-visible,input:focus-visible/);
assert.match(autoCss, /\.file-tab:focus-visible/);
assert.match(autoCss, /\.api-item:focus-visible/);

const ai = fs.readFileSync('ai-security-trainer/index.html', 'utf8');
const aiCss = ai.slice(0, ai.indexOf('</style>'));
assert.match(ai, /<nav class="apptabs" aria-label="Application navigation">/);
assert.match(ai, /<a class="apptab on" data-track="aisec" href="\.\/" aria-current="page"[^>]*>/);
assert.doesNotMatch(ai, /<nav class="apptabs" role="tablist">/);
assert.match(aiCss, /a:focus-visible,summary:focus-visible,\.btn:focus-visible,select:focus-visible,textarea:focus-visible,input:focus-visible/);
assert.match(aiCss, /#q:focus-visible/);
assert.match(aiCss, /\.ev>summary:focus-visible/);
assert.match(ai, /<div class="results" id="results" tabindex="0" aria-label="Search results">/);

console.log('Accessibility foundation source checks passed (all 5 workspaces).');
