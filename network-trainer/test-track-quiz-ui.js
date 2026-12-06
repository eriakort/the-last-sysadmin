// Headless Playwright UI verification for "Test Your Knowledge" across tracks.
const path = require('path');
const fs = require('fs');
const http = require('http');
const { URL: NodeURL } = require('url');
const { launchBrowser } = require('../tools/playwright-launch');

const root = path.resolve(__dirname, '..');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const server = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new NodeURL(req.url, 'http://127.0.0.1').pathname); }
  catch { res.writeHead(400).end('Bad request'); return; }
  const file = path.resolve(root, '.' + pathname);
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
});
const listen = () => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

(async () => {
  const port = await listen();
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });

  for (const [trackId, minBank] of [['network', 72], ['ccna', 72], ['ccna-sec', 72], ['ccnp-ent', 72], ['ccnp-sec', 72]]) {
    const url = `http://127.0.0.1:${port}/network-trainer/index.html?track=${encodeURIComponent(trackId)}`;
    await page.goto(url, { waitUntil: 'load' });
    await page.locator('#navQuiz').click();
    await page.waitForSelector('#quizView .tq-shell');
    const visible = await page.locator('#quizView').isVisible();
    if (!visible) throw new Error(`${trackId}: #quizView did not become visible after clicking #navQuiz`);
    if (!page.url().includes('view=quiz')) throw new Error(`${trackId}: URL did not update to view=quiz after clicking #navQuiz`);
    const countText = await page.locator('#quizView .tq-metric-val').first().innerText();
    const bankCount = Number(countText.trim());
    if (!Number.isFinite(bankCount) || bankCount < minBank) {
      throw new Error(`${trackId}: expected >= ${minBank} quiz questions, saw ${countText}`);
    }
    const navCurrent = await page.locator('#navQuiz').getAttribute('aria-current');
    if (navCurrent !== 'page') throw new Error(`${trackId}: #navQuiz missing aria-current="page"`);
  }

  // Exercise clicking from Workbench into Test Knowledge and completing a quiz on CCNP Enterprise
  await page.goto(`http://127.0.0.1:${port}/network-trainer/index.html?track=ccnp-ent`, { waitUntil: 'load' });
  await page.locator('#navWorkbench').click();
  await page.locator('#navQuiz').click();
  await page.waitForSelector('#tqCountSelect');
  await page.selectOption('#tqCountSelect', '10');
  await page.click('#tqStartBtn');
  await page.waitForSelector('#quizView .tq-question-card');
  const firstPrompt = await page.locator('#quizView .tq-q-prompt').innerText();
  if (!firstPrompt.trim()) throw new Error('Empty question prompt in active quiz');

  await page.locator('#quizView .tq-option').first().click();
  await page.waitForSelector('#quizView .tq-feedback');
  const fbText = await page.locator('#quizView .tq-feedback').innerText();
  if (!/(Correct|Incorrect)/.test(fbText)) throw new Error('Expected immediate rationale feedback, got: ' + fbText);

  await page.click('#tqEndBtn');
  await page.waitForSelector('#quizView .tq-review-section');
  const titleText = await page.locator('#quizView .tq-title').innerText();
  if (!/\/ 10/.test(titleText)) throw new Error('Expected scored result out of 10, got: ' + titleText);

  await browser.close();
  server.close();
  if (errors.length) throw new Error('Browser errors: ' + errors.join('; '));
  console.log('Test Your Knowledge UI tests passed across all 5 tracks.');
})().catch(e => { console.error(e); server.close(); process.exit(1); });
