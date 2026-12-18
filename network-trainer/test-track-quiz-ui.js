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

  for (const [trackId, minBank] of [['network', 172], ['ccna', 172], ['ccna-sec', 82], ['ccnp-ent', 172], ['ccnp-sec', 172]]) {
    const url = `http://127.0.0.1:${port}/network-trainer/index.html?track=${encodeURIComponent(trackId)}`;
    await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto(url, { waitUntil: 'load' });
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
  await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto(`http://127.0.0.1:${port}/network-trainer/index.html?track=ccnp-ent`, { waitUntil: 'load' });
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
  if (!(await page.locator('#tqStudyGuide').isVisible())) throw new Error('Expected #tqStudyGuide link on Network quiz results');
  await page.click('#navKnowledge');
  await page.waitForSelector('#knowledgeView [data-daily-practice]');
  await page.click('#knowledgeView [data-daily-practice]');
  await page.waitForSelector('#dailyPracticeDialog [role="dialog"]');
  await page.click('[data-dp-portfolio]');
  await page.waitForSelector('#portfolioDialog [role="dialog"]');
  await page.click('[data-portfolio-close]');

  // CCNA exam-version toggle: the v1.1 view excludes the v2.0 delta bank, v2.0 adds it.
  // Totals come from the loaded banks so new question batches don't break the check.
  await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto(`http://127.0.0.1:${port}/network-trainer/index.html?track=ccna`, { waitUntil: 'load' });
  await page.locator('#navQuiz').click();
  await page.waitForSelector('#quizView .tq-shell');
  const metricText = async () => Number((await page.locator('#quizView .tq-metric-val').first().innerText()).trim());
  const { v11Total, v2Total } = await page.evaluate(() => {
    const ccna = window.TRACK_QUIZ_BANKS.ccna;
    return { v11Total: ccna.filter(q => !q.v2Only).length, v2Total: ccna.length };
  });
  if (!(v2Total > v11Total && v11Total > 0)) throw new Error(`ccna banks look wrong: v1.1 ${v11Total}, v2.0 ${v2Total}`);
  const v11Count = await metricText();
  if (v11Count !== v11Total) throw new Error(`ccna v1.1 view should hold ${v11Total} questions, saw ${v11Count}`);
  await page.click('[data-tq-version="v2.0"]');
  await page.waitForFunction(n => {
    const el = document.querySelector('#quizView .tq-metric-val');
    return el && el.textContent.trim() === String(n);
  }, v2Total, { timeout: 5000 });
  const v2Domains = await page.locator('#tqDomainSelect option').allInnerTexts();
  const aiDomain = '5.0 AI and Network Operations and Management';
  if (!v2Domains.some(t => t.includes(aiDomain))) {
    throw new Error('v2.0 domain list missing the AI/operations domain: ' + v2Domains.join(' | '));
  }
  if (v2Domains.filter(t => /^[1-5]\.0 /.test(t.trim())).length !== 5) {
    throw new Error('v2.0 domain select should offer exactly five domains plus "all": ' + v2Domains.join(' | '));
  }
  const aiLabel = v2Domains.find(t => t.includes(aiDomain));
  // Switching back to v1.1 must drop the 2027 material again (setup screen is replaced by the review)
  await page.click('[data-tq-version="v1.1"]');
  await page.waitForFunction(n => {
    const el = document.querySelector('#quizView .tq-metric-val');
    return el && el.textContent.trim() === String(n);
  }, v11Total, { timeout: 5000 });
  await page.click('[data-tq-version="v2.0"]');
  await page.waitForFunction(n => {
    const el = document.querySelector('#quizView .tq-metric-val');
    return el && el.textContent.trim() === String(n);
  }, v2Total, { timeout: 5000 });
  await page.selectOption('#tqDomainSelect', { label: aiLabel });
  await page.selectOption('#tqCountSelect', '10');
  await page.click('#tqStartBtn');
  await page.waitForSelector('#quizView .tq-question-card');
  const aiPrompt = await page.locator('#quizView .tq-q-prompt').innerText();
  if (!aiPrompt.trim()) throw new Error('Empty prompt in the v2.0 AI/operations quiz');
  await page.locator('#quizView .tq-option').first().click();
  await page.waitForSelector('#quizView .tq-feedback');
  await page.click('#tqEndBtn');
  await page.waitForSelector('#quizView .tq-review-section');

  await browser.close();
  server.close();
  if (errors.length) throw new Error('Browser errors: ' + errors.join('; '));
  console.log('Test Your Knowledge UI tests passed across all 5 tracks.');
})().catch(e => { console.error(e); server.close(); process.exit(1); });
