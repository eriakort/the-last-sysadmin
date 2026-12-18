// Automated keyboard-only & 200%-zoom reflow verification across all four
// workspaces (covering Sections A-D of docs/ACCESSIBILITY_MANUAL_VALIDATION.md).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawnSync } = require('node:child_process');
const { getBrowserSelection, launchBrowser } = require('./tools/playwright-launch');

const { browserName } = getBrowserSelection();
const build = spawnSync(process.execPath, [path.join(process.cwd(), 'network-trainer', 'build-ui.js')], { encoding: 'utf8' });
if (build.status !== 0) throw new Error('Network Trainer build failed: ' + (build.stderr || build.stdout));

const projectRoot = path.resolve(process.cwd());
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.whl': 'application/zip',
  '.zip': 'application/zip',
};
const srv = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { res.writeHead(400); res.end('Bad'); return; }
  const target = path.resolve(projectRoot, '.' + pathname);
  if (target !== projectRoot && !target.startsWith(projectRoot + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.readFile(target, (err, data) => {
    if (err) { res.writeHead(err.code === 'ENOENT' ? 404 : 500); res.end('Not found'); return; }
    res.writeHead(200, { 'content-type': contentTypes[path.extname(target)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  });
});

async function assertKeyboardFocusCycle(page, steps = 14) {
  await page.locator('nav.apptabs a').first().focus();
  const seen = [];
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const st = getComputedStyle(el);
      const hasOutline = st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) > 0;
      return { tag: el.tagName, id: el.id || '', hasOutline };
    });
    if (info) seen.push(info);
  }
  assert.ok(seen.length >= 6, 'Expected Tab traversal across interactive controls, got ' + seen.length);
  assert.ok(seen.some(x => x.hasOutline), 'Expected visible :focus-visible outline during keyboard Tab traversal');
}

async function assertZoomReflow(page, label) {
  // 640x480 approximates 1280x960 at 200% browser zoom without overflowing horizontally.
  await page.setViewportSize({ width: 640, height: 480 });
  await page.waitForTimeout(120);
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  assert.ok(overflow.scrollW <= overflow.clientW, `${label}: horizontal overflow at 640px (200% zoom): ${overflow.scrollW} > ${overflow.clientW}`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(80);
}

(async () => {
  await new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(0, '127.0.0.1', resolve); });
  const baseUrl = 'http://127.0.0.1:' + srv.address().port;
  const browser = await launchBrowser();
  const ok = msg => console.log('  ✓ ' + msg);
  try {
    // 1. Linux Sysadmin
    const lx = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await lx.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
    await lx.goto(baseUrl + '/index.html', { waitUntil: 'load' });
    await lx.waitForTimeout(200);
    await assertKeyboardFocusCycle(lx);
    ok('Linux Sysadmin: keyboard Tab traversal reaches interactive controls with visible focus');
    await lx.focus('#menuHelp > summary');
    await lx.keyboard.press('Enter');
    await lx.focus('#btnSettings');
    await lx.keyboard.press('Enter');
    await lx.waitForSelector('#raceOverlay:not([hidden])');
    await lx.keyboard.press('Escape');
    await lx.waitForTimeout(80);
    assert.equal(await lx.isVisible('#raceOverlay'), false, 'Linux Settings overlay should close on Escape');
    ok('Linux Sysadmin: Settings overlay opens and dismisses via keyboard Escape');
    await assertZoomReflow(lx, 'Linux Sysadmin');
    ok('Linux Sysadmin: fits 640px (200% zoom equivalent) without horizontal overflow');
    await lx.close();

    // 2. Network Sysadmin
    const net = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await net.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
    await net.goto(baseUrl + '/network-trainer/index.html?view=workbench', { waitUntil: 'load' });
    await net.waitForSelector('#menuHelp > summary');
    await assertKeyboardFocusCycle(net);
    ok('Network Sysadmin: keyboard Tab traversal reaches controls with visible focus');
    await net.focus('#menuHelp > summary');
    await net.keyboard.press('Enter');
    await net.focus('#btnSet');
    await net.keyboard.press('Enter');
    await net.waitForSelector('#modal [role="dialog"]');
    await net.keyboard.press('Escape');
    await net.waitForTimeout(80);
    assert.equal(await net.evaluate(() => document.activeElement && document.activeElement.closest('#menuHelp') && document.activeElement.tagName), 'SUMMARY', 'Network Settings should return focus to #menuHelp summary on Escape');
    await net.focus('#btnSearch');
    await net.keyboard.press('Enter');
    await net.waitForSelector('#workstationPalette [role="dialog"]');
    await net.keyboard.press('Escape');
    await net.waitForTimeout(80);
    assert.equal(await net.evaluate(() => document.activeElement && document.activeElement.id), 'btnSearch', 'Network Search should return focus to #btnSearch on Escape');
    ok('Network Sysadmin: dialogs dismiss with Escape and restore focus to openers');
    await assertZoomReflow(net, 'Network Sysadmin');
    ok('Network Sysadmin: fits 640px (200% zoom equivalent) without horizontal overflow');
    await net.close();

    // 3. SQL Sysadmin
    const sql = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await sql.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
    await sql.goto(baseUrl + '/sql-trainer/index.html', { waitUntil: 'load' });
    await sql.waitForTimeout(200);
    await assertKeyboardFocusCycle(sql);
    await sql.focus('#tabMission');
    await sql.keyboard.press('ArrowRight');
    assert.equal(await sql.evaluate(() => document.activeElement && document.activeElement.id), 'tabMissions', 'SQL ArrowRight should switch to Missions tab');
    await sql.keyboard.press('ArrowLeft');
    assert.equal(await sql.evaluate(() => document.activeElement && document.activeElement.id), 'tabMission', 'SQL ArrowLeft should switch back to Mission tab');
    ok('SQL Sysadmin: segmented panel tabs navigate cleanly via ArrowLeft/ArrowRight');
    await sql.focus('#btnSchema');
    await sql.keyboard.press('Enter');
    await sql.waitForSelector('#dlg[open]');
    await sql.keyboard.press('Escape');
    await sql.waitForTimeout(80);
    assert.equal(await sql.evaluate(() => document.activeElement && document.activeElement.id), 'btnSchema', 'SQL direct dialog button should regain focus on Escape');
    await sql.focus('#menuHelp > summary');
    await sql.keyboard.press('Enter');
    await sql.focus('#btnConsoleRef');
    await sql.keyboard.press('Enter');
    await sql.waitForSelector('#dlg[open]');
    await sql.keyboard.press('Escape');
    await sql.waitForTimeout(80);
    assert.equal(await sql.evaluate(() => document.activeElement && document.activeElement.closest('#menuHelp') && document.activeElement.tagName), 'SUMMARY', 'SQL menu dialog should restore focus to menu summary on Escape');
    ok('SQL Sysadmin: dialogs restore focus to opener and menu summary on Escape');
    await assertZoomReflow(sql, 'SQL Sysadmin');
    ok('SQL Sysadmin: fits 640px (200% zoom equivalent) without horizontal overflow');
    await sql.close();

    // 4. Automation Sysadmin
    const auto = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await auto.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
    await auto.goto(baseUrl + '/automation-trainer/index.html', { waitUntil: 'load' });
    await auto.waitForTimeout(200);
    await assertKeyboardFocusCycle(auto);
    await auto.focus('#tabMission');
    await auto.keyboard.press('ArrowRight');
    assert.equal(await auto.evaluate(() => document.activeElement && document.activeElement.id), 'tabMissions', 'Automation ArrowRight should switch to Missions tab');
    await auto.focus('#termTabConsole');
    await auto.keyboard.press('ArrowRight');
    assert.equal(await auto.evaluate(() => document.activeElement && document.activeElement.id), 'termTabApi', 'Automation terminal tabs should switch via ArrowRight');
    ok('Automation Sysadmin: panel and terminal tabs navigate cleanly via keyboard');
    await auto.focus('#menuHelp > summary');
    await auto.keyboard.press('Enter');
    await auto.focus('#btnConsoleRef');
    await auto.keyboard.press('Enter');
    await auto.waitForSelector('#dlg[open]');
    await auto.keyboard.press('Escape');
    await auto.waitForTimeout(80);
    assert.equal(await auto.evaluate(() => document.activeElement && document.activeElement.closest('#menuHelp') && document.activeElement.tagName), 'SUMMARY', 'Automation menu dialog should restore focus to menu summary on Escape');
    ok('Automation Sysadmin: dialog Escape restores focus cleanly');
    await assertZoomReflow(auto, 'Automation Sysadmin');
    ok('Automation Sysadmin: fits 640px (200% zoom equivalent) without horizontal overflow');
    await auto.close();

    console.log('\nKeyboard & 200%-zoom accessibility checks passed (' + browserName + ').');
  } finally {
    await browser.close();
    await new Promise(resolve => srv.close(resolve));
  }
})().catch(err => {
  console.error('\n✗ Keyboard accessibility test failed:', err && err.stack || err);
  process.exit(1);
});
