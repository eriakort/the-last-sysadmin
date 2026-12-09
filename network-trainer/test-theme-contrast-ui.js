// Theme contrast regression: hovered or focused controls must stay readable in
// every theme. Covers the Build menu, the sidebar, the header tabs and the CCNA
// study links, which once turned invisible (white on white, dark on dark) in
// the light themes because their colours did not follow the theme.
const path = require('path');
const { launchBrowser } = require('../tools/playwright-launch');
const URL = 'file://' + path.join(process.cwd(), 'index.html');
const MIN = 4.5; // WCAG AA for normal text

// Contrast of an element's text against the colour actually behind it
// (alpha-composited backgrounds of the element and its ancestors).
function measure(el) {
  const parse = s => {
    if (!s) return null;
    // color-mix() and other modern colours compute to color(srgb r g b [/ a]) with 0–1 channels.
    const c = s.match(/color\(srgb ([^)]+)\)/);
    if (c) { const v = c[1].split(/[ /]+/).filter(Boolean).map(Number); return { r: v[0] * 255, g: v[1] * 255, b: v[2] * 255, a: v[3] === undefined ? 1 : v[3] }; }
    const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] === undefined ? 1 : v[3] };
  };
  const over = (t, u) => { const a = t.a + u.a * (1 - t.a); return a ? { r: (t.r * t.a + u.r * u.a * (1 - t.a)) / a, g: (t.g * t.a + u.g * u.a * (1 - t.a)) / a, b: (t.b * t.a + u.b * u.a * (1 - t.a)) / a, a } : { r: 0, g: 0, b: 0, a: 0 }; };
  const layers = [];
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const cs = getComputedStyle(n);
    const img = cs.backgroundImage !== 'none' ? parse(cs.backgroundImage) : null; if (img) layers.push(img);
    const c = parse(cs.backgroundColor); if (c && c.a) layers.push(c);
  }
  let bg = { r: 255, g: 255, b: 255, a: 1 };
  for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
  const textEl = [...el.querySelectorAll('*')].find(c => [...c.childNodes].some(x => x.nodeType === 3 && x.textContent.trim())) && ![...el.childNodes].some(x => x.nodeType === 3 && x.textContent.trim())
    ? [...el.querySelectorAll('*')].find(c => [...c.childNodes].some(x => x.nodeType === 3 && x.textContent.trim())) : el;
  const fg = over(parse(getComputedStyle(textEl).color), bg);
  const L = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const a = L(fg), b = L(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => { console.error('  ✗ ' + m); errors.push(m); };
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  const themes = await page.evaluate(() => [...document.querySelectorAll('html')].length && ['', 'halcyon', 'amber', 'green', 'tokyo-night', 'dracula', 'catppuccin', 'gruvbox', 'solarized', 'rose-pine', 'latte', 'solarized-light']);

  const check = async (selector, state, label, theme) => {
    const h = page.locator(selector).filter({ visible: true }).first();
    if (!(await h.count())) return fail(`${label}: ${selector} not found (${theme})`);
    if (state === 'hover') await h.hover(); else await h.focus();
    await page.waitForTimeout(40);
    const r = await h.evaluate(measure);
    if (r < MIN) fail(`${label} (${state}) in ${theme}: contrast ${r.toFixed(2)} is below ${MIN}`);
    await page.mouse.move(2, 2);
    return r;
  };

  for (const theme of themes) {
    const name = theme || 'default';
    await page.evaluate(t => { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }, theme);
    const before = errors.length;
    await page.click('#btnBuild');
    for (const id of ['#buildMenuOpen', '#buildMenuNew', '#terminalRestore']) {
      await check(id, 'hover', 'Build menu item ' + id, name);
      await check(id, 'focus', 'Build menu item ' + id, name);
    }
    await page.keyboard.press('Escape'); await page.mouse.click(700, 500);
    await check('#navIncidents', 'hover', 'Sidebar item', name);
    for (const t of ['linux', 'network', 'sql']) await check(`#top a.apptab[data-track="${t}"]`, 'hover', `Header tab ${t}`, name);
    if (await page.locator('.ct-notes summary').filter({ visible: true }).count()) await check('.ct-notes summary', 'hover', 'Domain summary link', name);
    if (errors.length === before) ok(`hovered and focused controls are readable in the ${name} theme`);
  }
  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('Theme contrast UI tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
