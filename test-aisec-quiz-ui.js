// Browser coverage for Test knowledge in the AI Security Sysadmin workspace:
// the dialog offers CompTIA SecAI+ and ISACA AAISM with each exam's own
// domains; a practice round explains every answer and records best scores and
// missed questions; a full mock is weighted like the exam, timed at the exam's
// pace, supports flagging and reports per domain; options are shuffled; scores
// show on the Progress view and survive a reload; the dialog fits a phone.
'use strict';
const http = require('http');
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');
const { QUESTIONS } = require('./ai-security-trainer/aisec-quiz.js');

const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

(async () => {
  const srv = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const BASE = `http://127.0.0.1:${srv.address().port}/ai-security-trainer/`;
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  await context.addInitScript(() => { try { localStorage.setItem('lsa-e2e', '1'); } catch (_) {} });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_TUNNEL|ERR_CONNECTION|ERR_NAME|net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });
  const ok = (m) => console.log('  ✓ ' + m);
  const fail = (m) => errors.push(m);
  const quiz = () => page.evaluate(() => window.__aisec.quiz);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('lastSysadmin.aisec.v1')).quiz);
  const openQuiz = async () => {
    await page.click('#menuProgress summary');
    await page.click('#btnQuiz');
    await page.waitForSelector('#dlg[open] #qzStart');
  };
  // Answer the current practice question: right (or wrong) by the bank's answer index.
  const answerPractice = async (right) => {
    const st = await quiz();
    const q = byId[st.ids[st.i]];
    const pick = right ? q.answer : (q.answer + 1) % 4;
    const order = await page.locator('#qzOpts .opt').evaluateAll((els) => els.map((e) => Number(e.dataset.opt)));
    const pos = order.indexOf(pick);
    await page.click(`#qzOpts .opt[data-opt="${pick}"]`);
    await page.waitForSelector('#qzWhy:not([hidden])');
    return { q, pos, order, why: await page.textContent('#qzWhy') };
  };

  try {
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForSelector('#brief h1');
    await page.evaluate(() => { localStorage.removeItem('lastSysadmin.aisec.v1'); });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#brief h1');

    // The dialog: both exams, each with its own domains.
    await openQuiz();
    const exams = await page.locator('[data-qz-exam]').allTextContents();
    if (exams.length === 2 && /SecAI\+/.test(exams[0]) && /AAISM/.test(exams[1])) ok('Test knowledge offers CompTIA SecAI+ and ISACA AAISM'); else fail('exams: ' + exams.join(' | '));
    const secaiDomains = await page.locator('#qzDomain option').allTextContents();
    await page.click('[data-qz-exam="aaism"]');
    const aaismDomains = await page.locator('#qzDomain option').allTextContents();
    if (secaiDomains.length === 5 && secaiDomains.some((t) => /Securing AI Systems/.test(t)) && aaismDomains.length === 4 && aaismDomains.some((t) => /AI Risk Management/.test(t))) ok('each exam lists its own domains with question counts');
    else fail('domains: ' + secaiDomains.join(' | ') + ' // ' + aaismDomains.join(' | '));
    await page.click('[data-qz-exam="secai"]');

    // Practice: 10 SecAI+ questions on domain 2.0; one wrong answer, the rest right.
    await page.selectOption('#qzDomain', 'S2');
    await page.selectOption('#qzCount', '10');
    await page.click('#qzStart');
    await page.waitForSelector('#qzOpts .opt');
    const positions = [];
    const orders = [];
    let wrongQ = null, explained = true;
    for (let i = 0; i < 10; i++) {
      const res = await answerPractice(i !== 0);
      positions.push(res.pos);
      orders.push(res.order.join(','));
      if (i === 0) { wrongQ = res.q; if (!res.why.includes('Not quite') || !res.why.includes(res.q.options[res.q.answer].slice(0, 20))) explained = false; }
      else if (!res.why.includes('Correct')) explained = false;
      await page.click('#qzNext');
    }
    if (explained) ok('practice explains every answer and shows the right option after a wrong one'); else fail('practice explanations');
    // The correct index can land in the same slot by chance. The shuffle is
    // real when the full option order is not identical across the round.
    if (new Set(orders).size >= 2) ok('options are shuffled (' + new Set(orders).size + ' orders, correct slots ' + positions.join(',') + ')');
    else fail('option order never changed: ' + orders[0]);
    await page.waitForSelector('#qzArea .big');
    const score = await page.textContent('#qzArea .big');
    let s = await stored();
    if (/90%/.test(score) && s.best.S2 === 90 && s.missed.includes(wrongQ.id) && s.history[0].exam === 'secai' && s.history[0].total === 10) ok('the score, best domain score, missed question and session are saved');
    else fail('after practice: ' + score + ' ' + JSON.stringify(s));
    if (await page.locator('#qzMissed').count()) ok('the results offer a round of missed questions'); else fail('no missed-questions button');

    // Missed review: answering it right removes it from the missed list.
    await page.click('#qzMissed');
    await page.waitForSelector('#qzOpts .opt');
    const mq = await quiz();
    if (mq.domain === 'missed' && mq.ids.length === 1 && mq.ids[0] === wrongQ.id) ok('the missed round contains exactly the missed question'); else fail('missed round ' + JSON.stringify(mq));
    await answerPractice(true);
    await page.click('#qzNext');
    await page.waitForSelector('#qzArea .big');
    s = await stored();
    if (!s.missed.includes(wrongQ.id)) ok('answering a missed question correctly clears it'); else fail('still missed');

    // Full SecAI+ mock: 60 questions weighted 17/40/24/19, 60 minutes.
    await page.click('#qzSetup');
    await page.waitForSelector('#qzStart');
    await page.click('[data-qz-mode="exam"]');
    if (await page.inputValue('#qzCount') === '60') ok('the timed mock defaults to the full exam length'); else fail('mock count ' + await page.inputValue('#qzCount'));
    await page.selectOption('#qzDomain', 'all');
    await page.selectOption('#qzCount', '60');
    await page.click('#qzStart');
    await page.waitForSelector('#qzTimer');
    const mock = await quiz();
    const per = {};
    for (const id of mock.ids) per[byId[id].d] = (per[byId[id].d] || 0) + 1;
    if (mock.ids.length === 60 && per.S1 === 10 && per.S2 === 24 && per.S3 === 15 && per.S4 === 11 && mock.ids.every((id) => byId[id].exam === 'secai')) ok('a full SecAI+ mock has 60 questions weighted like the exam (10/24/15/11)');
    else fail('mock weighting ' + JSON.stringify(per));
    const timer = await page.textContent('#qzTimer');
    if (/^(60:00|59:5\d)$/.test(timer)) ok('the mock is timed at the exam pace: ' + timer); else fail('timer ' + timer);
    // Answer the first three (two right, one wrong), flag the third, then submit.
    for (let i = 0; i < 3; i++) {
      const st = await quiz();
      const q = byId[st.ids[st.i]];
      await page.click(`#qzOpts .opt[data-opt="${i === 2 ? (q.answer + 1) % 4 : q.answer}"]`);
      if (i === 2) await page.click('#qzFlag');
      await page.click('#qzNext');
    }
    if ((await page.locator('.quiz-nav button.is-answered').count()) === 3 && (await page.locator('.quiz-nav button.is-flagged').count()) === 1) ok('the navigator shows answered and flagged questions'); else fail('navigator state');
    await page.click('#qzFinish');
    await page.waitForSelector('#qzReview');
    const report = await page.textContent('#qzArea');
    const domRows = await page.locator('#qzArea .dom-row').count();
    if (/2 of 60/.test(report) && domRows >= 1 && /Objectives to review/.test(report)) ok('submitting scores the mock, with per-domain rows and objectives to review'); else fail('mock report ' + report.slice(0, 300));
    await page.click('[data-qz-rev="flagged"]');
    if ((await page.locator('#qzReview .quiz-rev-card').count()) === 1) ok('the review can be filtered to flagged questions'); else fail('flag filter');

    // AAISM mock: 90 questions at 150 minutes.
    await page.click('#qzSetup');
    await page.waitForSelector('#qzStart');
    await page.click('[data-qz-exam="aaism"]');
    await page.click('[data-qz-mode="exam"]');
    await page.selectOption('#qzDomain', 'all');
    await page.selectOption('#qzCount', '90');
    await page.click('#qzStart');
    await page.waitForSelector('#qzTimer');
    const am = await quiz();
    const aper = {};
    for (const id of am.ids) aper[byId[id].d] = (aper[byId[id].d] || 0) + 1;
    const atimer = await page.textContent('#qzTimer');
    if (am.ids.length === 90 && am.ids.every((id) => byId[id].exam === 'aaism') && aper.A3 >= 34 && /^(150:00|149:5\d)$/.test(atimer)) ok(`a full AAISM mock has 90 questions (${aper.A1}/${aper.A2}/${aper.A3}) in 150 minutes`);
    else fail('aaism mock ' + JSON.stringify(aper) + ' ' + atimer);
    await page.click('#dlgClose');
    // The dialog's close event fires a moment after it closes; the session ends there.
    await page.waitForFunction(() => !document.getElementById('dlg').open && window.__aisec.quiz === null, null, { timeout: 5000 }).catch(() => {});
    if ((await quiz()) === null) ok('closing the dialog stops the session and its timer'); else fail('quiz still running after close');

    // Progress view and reload.
    await page.click('#tabProgress');
    await page.waitForSelector('#progress [data-open-quiz]');
    const prog = await page.textContent('#progress');
    if (/Exam practice/.test(prog) && /CompTIA SecAI\+/.test(prog) && /2\.0 90%/.test(prog)) ok('the Progress view shows exam practice scores'); else fail('progress: ' + prog.slice(0, 400));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#brief h1');
    s = await stored();
    if (s.best.S2 === 90 && s.history.length === 3) ok('scores and sessions survive a reload'); else fail('after reload ' + JSON.stringify(s));

    // Phone: the dialog fits.
    await page.setViewportSize({ width: 390, height: 844 });
    await openQuiz();
    await page.click('#qzStart');
    await page.waitForSelector('#qzOpts .opt');
    const overflow = await page.evaluate(() => { const d = document.getElementById('dlg'); return Math.max(document.documentElement.scrollWidth - window.innerWidth, d.scrollWidth - d.clientWidth); });
    if (overflow <= 1) ok('the quiz dialog fits a 390px phone screen'); else fail('phone overflow ' + overflow + 'px');
  } catch (e) {
    errors.push('exception: ' + ((e && e.stack) || e));
  }
  await browser.close();
  srv.close();
  if (errors.length) { console.error('AI Security quiz UI test failed:\n  ' + errors.join('\n  ')); process.exit(1); }
  console.log('AI Security quiz UI test passed.');
})();
