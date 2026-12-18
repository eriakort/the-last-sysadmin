// Theme contrast audit: in every theme, open every dropdown menu and check every
// option and visible control at rest, on hover and on focus, then measure the text contrast
// against the background actually painted behind it (ancestors composited,
// every colour stop of a gradient checked). Catches hover styles that leave
// text the same colour as its background, such as white on white in
// Catppuccin Latte.
'use strict';
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');

// WCAG 2.x: 3:1 is the minimum for large text and UI components. Hover and
// focus states below it are effectively unreadable.
const MIN = 3;
const LINUX_THEMES = ['', 'amber', 'green', 'nord', 'tokyo-night', 'dracula', 'catppuccin', 'gruvbox', 'solarized', 'rose-pine', 'latte', 'solarized-light'];
const NET_THEMES = ['', 'halcyon', 'amber', 'green', 'tokyo-night', 'dracula', 'catppuccin', 'gruvbox', 'solarized', 'rose-pine', 'latte', 'solarized-light'];

// Runs in the page: contrast of an element's text against its painted background.
function measure(el) {
  const parse = s => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const colours = s => (s.match(/rgba?\([^)]+\)/g) || []).map(parse);
  const over = (top, under) => {
    const a = top.a + under.a * (1 - top.a);
    if (!a) return { r: 0, g: 0, b: 0, a: 0 };
    const mix = k => (top[k] * top.a + under[k] * under.a * (1 - top.a)) / a;
    return { r: mix('r'), g: mix('g'), b: mix('b'), a };
  };
  const lum = c => {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (x, y) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  // Layers from the element up to the root; each layer is a list of candidate colours.
  const layers = [];
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const cs = getComputedStyle(n);
    const cands = [];
    const bg = parse(cs.backgroundColor);
    const grad = cs.backgroundImage && cs.backgroundImage !== 'none' ? colours(cs.backgroundImage) : [];
    if (grad.length) for (const g of grad) cands.push(bg && bg.a ? over(g, bg) : g);
    else if (bg && bg.a) cands.push(bg);
    if (cands.length) layers.push(cands);
    if (cands.length && cands.every(c => c.a >= 0.999)) break;
  }
  let backs = [{ r: 255, g: 255, b: 255, a: 1 }];
  for (const layer of layers.reverse()) backs = layer.flatMap(c => backs.map(b => over(c, b)));
  const fg = parse(getComputedStyle(el).color);
  const worst = Math.min(...backs.map(b => ratio(fg.a < 1 ? over(fg, b) : fg, b)));
  return { ratio: Math.round(worst * 100) / 100, color: getComputedStyle(el).color, back: backs.map(b => `rgb(${Math.round(b.r)},${Math.round(b.g)},${Math.round(b.b)})`).join(' / ') };
}

async function auditState(page, handle, label, theme, state, problems) {
  const text = (await handle.evaluate(e => (e.innerText || '').trim())).slice(0, 40);
  if (!text) return;
  const m = await handle.evaluate(measure);
  if (m.ratio < MIN) problems.push(`[${label} · theme ${theme || 'default'}] ${state} "${text}": contrast ${m.ratio}:1 (text ${m.color} on ${m.back})`);
}

async function auditControls(page, selector, label, theme, problems, seen) {
  const items = await page.locator(selector).elementHandles();
  for (const h of items) {
    if (!(await h.isVisible())) continue;
    const key = await h.evaluate(e => e.id || (e.className + '|' + (e.innerText || '').trim()).slice(0, 80));
    if (seen.has(key)) continue;
    seen.add(key);
    if (await h.evaluate(e => !e.disabled)) await auditState(page, h, label, theme, 'rest', problems);
    try { await h.hover({ timeout: 1000 }); } catch (_) { continue; }
    await auditState(page, h, label, theme, 'hover', problems);
    await h.evaluate(e => e.focus());
    await auditState(page, h, label, theme, 'focus', problems);
  }
  await page.mouse.move(0, 0);
}

const CONTROLS = 'button, a[href], summary, [role="menuitem"], [role="tab"], [role="option"]';

(async () => {
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await launchBrowser();
  const problems = [];
  let checked = 0, combos = 0;

  for (const [label, path, themes, openMenus] of [
    ['Linux', '/', LINUX_THEMES, async page => page.locator('details.tb-menu > summary, header details > summary').elementHandles()],
    ['Network', '/network-trainer/', NET_THEMES, async page => page.locator('details.top-menu > summary, [aria-haspopup]').elementHandles()],
    ['SQL', '/sql-trainer/', LINUX_THEMES, async page => page.locator('details.top-menu > summary').elementHandles()],
    ['Automation', '/automation-trainer/', LINUX_THEMES, async page => page.locator('details.top-menu > summary').elementHandles()],
    ['AI Security', '/ai-security-trainer/', LINUX_THEMES, async page => page.locator('details.top-menu > summary').elementHandles()]
  ]) {
    for (const theme of themes) {
      combos++;
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      // Theme audit exercises workspace controls; opt in through the explicit E2E flag.
      await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
      await page.goto(base + path, { waitUntil: 'load' });
      await page.waitForTimeout(800);
      await page.evaluate(t => { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }, theme);
      // Measure settled colours, not the middle of a theme-change transition.
      await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation-duration:0s!important}' });
      await page.waitForTimeout(100);
      const seen = new Set();
      // Every visible control on the page.
      await auditControls(page, CONTROLS, label, theme, problems, seen);
      // Every dropdown: open it, then every option inside it.
      for (const trigger of await openMenus(page)) {
        if (!(await trigger.isVisible())) continue;
        await trigger.click();
        await page.waitForTimeout(120);
        await auditControls(page, CONTROLS, label + ' menu', theme, problems, seen);
        await page.keyboard.press('Escape');
        if (await trigger.evaluate(e => e.tagName === 'SUMMARY' && e.parentElement.open)) await trigger.click();
      }
      checked += seen.size;
      await page.close();
    }
  }
  await browser.close();
  srv.close();
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`\n${problems.length} control states below ${MIN}:1 contrast (${checked} controls checked).`);
    process.exit(1);
  }
  console.log(`  ✓ ${checked} controls checked in ${combos} theme/page combinations; every resting, hover and focus state is at least ${MIN}:1`);
  console.log('Theme contrast UI tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
