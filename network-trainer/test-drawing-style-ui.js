// Drawing colours and fills: line colour for every drawing, fill colour and
// opacity for rectangles and ellipses, applied to new drawings or to the
// selected one, with undo, coloured arrowheads, and persistence on reload.
const path = require('path');
const { chromium, firefox, webkit } = require('playwright');
const browserName = process.env.PLAYWRIGHT_BROWSER || 'chromium';
const browserType = { chromium, firefox, webkit }[browserName];
const URL = 'file://' + path.join(process.cwd(), 'index.html') + '?view=workbench';

(async () => {
  const browser = await browserType.launch(process.env.PW_CHROMIUM_PATH && browserName === 'chromium' ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => { console.error('  ✗ ' + m); errors.push(m); };
  const box = () => page.locator('#topo').boundingBox();
  const point = async (rx, ry) => { const b = await box(); return { x: b.x + b.width * rx, y: b.y + b.height * ry }; };
  const draw = async (tool, a, b) => { await page.click('#config [data-draw-tool="' + tool + '"]'); const p = await point(a[0], a[1]), q = await point(b[0], b[1]); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(60); };
  const shape = i => page.locator('#topo .topo-drawing[data-drawing-index="' + i + '"]');
  const attr = (i, a) => shape(i).getAttribute(a);
  const setRange = async (sel, v) => { await page.$eval(sel, (el, val) => { el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, String(v)); await page.waitForTimeout(60); };

  await page.goto(URL, { waitUntil: 'load' });
  await page.click('#btnBuild'); await page.click('#buildMenuOpen');
  await page.waitForSelector('#drawStroke');
  if (await page.locator('#drawStyleWhat').innerText() === 'Style for new drawings') ok('with nothing selected the controls set the style for new drawings');
  else fail('style target label: ' + await page.locator('#drawStyleWhat').innerText());
  if (await page.locator('#drawFill').isDisabled()) ok('fill colour is off until Fill is ticked'); else fail('fill colour should start disabled');

  // Defaults: red line, green fill at 60 %.
  await page.fill('#drawStroke', '#ff0000'); await page.waitForTimeout(60);
  await page.check('#drawFillOn'); await page.waitForTimeout(60);
  await page.fill('#drawFill', '#00ff00'); await page.waitForTimeout(60);
  await setRange('#drawFillOpacity', 60);
  if (await page.locator('#drawFillOpacityOut').innerText() === '60%') ok('opacity shows its value'); else fail('opacity output not updated');

  await draw('rect', [.15, .15], [.35, .35]);
  await draw('ellipse', [.45, .15], [.65, .35]);
  if (await attr(0, 'stroke') === '#ff0000' && await attr(0, 'fill') === '#00ff00' && await attr(0, 'fill-opacity') === '0.6') ok('a new rectangle uses the chosen line colour, fill and opacity');
  else fail('rectangle style: ' + [await attr(0, 'stroke'), await attr(0, 'fill'), await attr(0, 'fill-opacity')].join(' '));
  if (await attr(1, 'fill') === '#00ff00' && await attr(1, 'stroke') === '#ff0000') ok('a new ellipse is filled too'); else fail('ellipse not filled');

  // Arrows take the line colour, including the arrowhead; they cannot be filled.
  await draw('arrow', [.15, .55], [.35, .6]);
  const marker = await attr(2, 'marker-end');
  const head = await page.locator('#topo marker#topoArrow-ff0000 path').getAttribute('fill').catch(() => null);
  if (await attr(2, 'stroke') === '#ff0000' && marker === 'url(#topoArrow-ff0000)' && head === '#ff0000') ok('arrows and their arrowheads use the line colour');
  else fail('arrow colour: ' + marker + ' head=' + head);
  if (await attr(2, 'fill') === 'none') ok('arrows are never filled'); else fail('arrow got a fill');
  if (await page.locator('#drawStyleWhat').innerText() === 'Editing the selected arrow' && await page.locator('#drawFillOn').isDisabled()) ok('with an arrow selected, Fill is unavailable');
  else fail('arrow selection should disable Fill');

  // Select the rectangle and recolour only it.
  await page.click('#config [data-draw-tool="select"]');
  const rb = await shape(0).boundingBox();
  await page.mouse.click(rb.x + rb.width / 2, rb.y + rb.height / 2); await page.waitForTimeout(80);
  if (await page.locator('#drawStyleWhat').innerText() === 'Editing the selected rectangle') ok('clicking inside a filled rectangle selects it'); else fail('rectangle not selected');
  if (await page.inputValue('#drawFill') === '#00ff00' && await page.isChecked('#drawFillOn')) ok('the controls show the selected drawing\'s style'); else fail('controls do not reflect the selection');
  await page.fill('#drawFill', '#0000ff'); await page.waitForTimeout(80);
  await page.fill('#drawStroke', '#ffffff'); await page.waitForTimeout(80);
  if (await attr(0, 'fill') === '#0000ff' && await attr(0, 'stroke') === '#ffffff' && await attr(1, 'fill') === '#00ff00') ok('editing the selection changes only that drawing');
  else fail('selection edit: rect ' + await attr(0, 'fill') + '/' + await attr(0, 'stroke') + ', ellipse ' + await attr(1, 'fill'));

  // Undo the stroke change, then the fill change.
  await page.click('#topoUndo'); await page.waitForTimeout(80);
  if (await attr(0, 'stroke') === '#ff0000' && await attr(0, 'fill') === '#0000ff') ok('undo reverts the last style change'); else fail('undo stroke: ' + await attr(0, 'stroke'));
  await page.click('#topoUndo'); await page.waitForTimeout(80);
  if (await attr(0, 'fill') === '#00ff00') ok('and the one before it'); else fail('undo fill: ' + await attr(0, 'fill'));

  // Clicking inside a filled ellipse selects it; removing its fill leaves an outline.
  const eb = await shape(1).boundingBox();
  await page.mouse.click(eb.x + eb.width / 2, eb.y + eb.height / 2); await page.waitForTimeout(80);
  if (await page.locator('#drawStyleWhat').innerText() === 'Editing the selected ellipse') ok('clicking inside a filled ellipse selects it'); else fail('ellipse not selected by an inside click');
  await page.uncheck('#drawFillOn'); await page.waitForTimeout(80);
  if (await attr(1, 'fill') === 'transparent' && await attr(1, 'stroke') === '#ff0000') ok('unticking Fill leaves just the outline'); else fail('unfill: ' + await attr(1, 'fill'));

  // Everything survives a reload: the drawings and the chosen style for new ones.
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#topo .topo-drawing');
  if (await attr(0, 'fill') === '#00ff00' && await attr(0, 'fill-opacity') === '0.6' && await attr(1, 'fill') === 'transparent' && await attr(2, 'stroke') === '#ff0000') ok('drawing colours are saved with the build');
  else fail('styles lost after reload');
  if (await page.inputValue('#drawStroke') !== '#e5b85c') ok('the chosen style for new drawings is remembered'); else fail('default style was reset');

  await browser.close();
  if (errors.length) { console.error('\n' + errors.length + ' problem(s)'); process.exit(1); }
  console.log('\nDRAWING STYLE UI TEST OK (' + browserName + ').');
})().catch(e => { console.error(e); process.exit(1); });
