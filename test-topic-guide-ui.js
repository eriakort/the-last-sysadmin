// Browser coverage for the topic guide on all four workspaces: it opens from
// each page's own entry point, loads only that workspace's notes, answers
// question-style searches, shows every section of a topic, follows related
// topics, searches all workspaces, opens the topics for the current mission,
// closes with Escape, and works on a phone-sized screen.
'use strict';
const http = require('http');
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');

(async () => {
  const srv = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const ROOT = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await launchBrowser();
  const errors = [];
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => { console.error('  ✗ ' + m); errors.push(m); };

  const dialogOpen = page => page.evaluate(() => { const d = document.querySelector('dialog.tg-dialog'); return !!(d && d.open); });
  const loaded = page => page.waitForFunction(() => document.querySelector('#tgList .tg-item'), null, { timeout: 15000 });
  const search = async (page, q) => { await page.fill('#tgSearch', q); await page.waitForTimeout(300); };
  const firstResult = page => page.locator('#tgList .tg-item').first().getAttribute('data-id');
  const scriptsLoaded = page => page.evaluate(() => [...document.scripts].map(s => s.src).filter(s => /topic-guide\//.test(s)).map(s => s.replace(/^.*topic-guide\//, '').replace(/\?.*$/, '')).sort());

  const PAGES = [
    { name: 'Linux', url: '', open: async p => { await p.locator('#menuHelp summary').click(); await p.locator('#menuHelp [data-topic-guide]').click(); },
      question: 'What does chmod 755 do?', want: 'lx-permissions', mission: async p => p.locator('#pTopics').click(), missionTopic: 'lx-shell' },
    { name: 'Network', url: 'network-trainer/index.html?view=workbench', open: async p => { await p.locator('#menuHelp summary').click(); await p.locator('#btnHelp').click(); await p.locator('#knowledgeView [data-topic-guide]').click(); },
      question: 'Why is my OSPF neighbor stuck?', want: 'net-ospf', mission: null },
    { name: 'SQL', url: 'sql-trainer/', ready: p => p.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 90000 }),
      open: async p => { await p.locator('#menuHelp summary').click(); await p.locator('#menuHelp [data-topic-guide]').click(); },
      question: 'why does NOT IN return no rows', want: 'sql-null', mission: async p => p.locator('#brief [data-topic-guide-mission], .box.objective [data-topic-guide-mission]').first().click(), missionTopic: 'sql-orientation' },
    { name: 'Automation', url: 'automation-trainer/', open: async p => { await p.locator('#menuHelp summary').click(); await p.locator('#menuHelp [data-topic-guide]').click(); },
      question: 'how do I resolve a merge conflict', want: 'auto-git-branches', mission: async p => p.locator('[data-topic-guide-mission]').first().click(), missionTopic: 'auto-json' },
  ];

  try {
    for (const P of PAGES) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
      const page = await context.newPage();
      // Topic-guide coverage needs workspace access; opt in via the explicit E2E flag.
      await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
      page.on('pageerror', e => errors.push(`${P.name}: ${e.message}`));
      await page.goto(ROOT + P.url, { waitUntil: 'load' });
      if (P.ready) await P.ready(page);
      await page.waitForTimeout(400);
      console.log(P.name + ':');

      const before = await scriptsLoaded(page);
      if (before.join() === 'topic-guide.js') ok('only the small guide script loads with the page'); else fail(`${P.name}: unexpected guide scripts at load: ${before}`);

      await P.open(page);
      await loaded(page);
      if (await dialogOpen(page)) ok('the guide opens from the workspace’s own menu'); else fail(`${P.name}: guide did not open`);
      const after = await scriptsLoaded(page);
      const track = P.name.toLowerCase();
      if (after.includes(`topics-${track}.js`) && after.includes('mission-index.js') && after.length === 3) ok(`only the ${P.name} notes are loaded`); else fail(`${P.name}: loaded ${after}`);
      if (await page.locator('#tgList .tg-group').count() >= 4) ok('topics are listed by group before searching'); else fail(`${P.name}: no topic groups`);

      await search(page, P.question);
      const top = await firstResult(page);
      if (top === P.want) ok(`“${P.question}” finds ${P.want}`); else fail(`${P.name}: “${P.question}” found ${top}`);
      await page.locator('#tgList .tg-item').first().click();
      const article = await page.locator('#tgArticle').innerText();
      const sections = ['What does it do?', 'How does it work?', 'How do I do it?', 'Why do I need it?', 'Watch out for', 'Official documentation'];
      const missing = sections.filter(s => !article.includes(s));
      if (!missing.length) ok('the topic shows every section, including official documentation'); else fail(`${P.name}: missing sections ${missing}`);
      const links = await page.locator('#tgArticle a[href^="https://"]').count();
      const targets = await page.locator('#tgArticle a[target="_blank"][rel~="noopener"]').count();
      if (links >= 1 && links === targets) ok(`${links} documentation link(s) open in a new tab`); else fail(`${P.name}: links ${links}, safe targets ${targets}`);
      if (/Practise it in/.test(article)) ok('the topic lists missions to practise it in'); else fail(`${P.name}: no practise list`);

      const related = page.locator('#tgArticle .tg-chips [data-tg="topic"]').first();
      if (await related.count()) {
        const relId = await related.getAttribute('data-id');
        await related.click();
        const title = await page.locator('#tgTopicTitle').innerText();
        const relTitle = await page.evaluate(id => window.TopicGuide.findTopic(id).title, relId);
        if (title === relTitle) ok('a related topic opens in place'); else fail(`${P.name}: related opened ${title}`);
      } else fail(`${P.name}: no related topics`);

      await page.selectOption('#tgScope', 'all');
      await loaded(page);
      await search(page, P.name === 'Linux' ? 'OSPF neighbor' : 'chmod permissions');
      const crossId = await firstResult(page);
      const crossTrack = await page.evaluate(id => window.TopicGuide.findTopic(id).track, crossId);
      if (crossTrack !== track) ok(`“All workspaces” finds another workspace’s topic (${crossId})`); else fail(`${P.name}: all-workspace search found ${crossId}`);

      await search(page, 'zzzz qqqq');
      if (/No topics match/.test(await page.locator('#tgList').innerText())) ok('an unmatched search says so'); else fail(`${P.name}: no empty-state message`);

      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      if (!(await dialogOpen(page))) ok('Escape closes the guide'); else fail(`${P.name}: Escape did not close`);

      if (P.mission) {
        await P.mission(page);
        await loaded(page);
        const note = await page.locator('#tgList .tg-note').innerText();
        const ids = await page.locator('#tgList .tg-item').evaluateAll(els => els.map(e => e.dataset.id));
        const shown = await page.locator('#tgTopicTitle').count();
        if (/Topics for the mission/.test(note) && ids.includes(P.missionTopic) && shown) ok(`“Read about this” opens the mission’s topics (${ids.join(', ')})`);
        else fail(`${P.name}: mission topics ${ids} (${note})`);
        await page.keyboard.press('Escape');
      }
      await context.close();
    }

    // Network: the mission pane button.
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
      const page = await context.newPage();
      // Topic-guide coverage needs workspace access; opt in via the explicit E2E flag.
      await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
      page.on('pageerror', e => errors.push(`Network mission: ${e.message}`));
      await page.goto(ROOT + 'network-trainer/index.html?view=workbench', { waitUntil: 'load' });
      await page.waitForTimeout(400);
      const ids = await page.evaluate(() => [...document.querySelectorAll('#pick option')].map(o => o.value));
      let opened = false;
      for (const id of ids.slice(0, 30)) {
        await page.selectOption('#pick', id);
        await page.waitForTimeout(80);
        const btn = page.locator('[data-topic-guide-mission]');
        if (await btn.count()) {
          const mid = await btn.first().getAttribute('data-topic-guide-mission');
          await btn.first().click();
          await loaded(page);
          const topics = await page.locator('#tgList .tg-item').count();
          if (topics >= 1) ok(`Network: “Read about this” on mission ${mid} opens ${topics} topic(s)`); else fail('Network mission had no topics');
          opened = true;
          break;
        }
      }
      if (!opened) fail('Network: no mission showed a “Read about this” button');
      await context.close();
    }

    // Phone layout: list and article take turns, with a back button.
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const page = await context.newPage();
      // Topic-guide coverage needs workspace access; opt in via the explicit E2E flag.
      await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
      await page.goto(ROOT + 'automation-trainer/', { waitUntil: 'load' });
      await page.waitForTimeout(300);
      await page.evaluate(() => window.TopicGuide.open({ query: 'webhook signature' }));
      await loaded(page);
      const box = await page.locator('dialog.tg-dialog').boundingBox();
      const listVisible = () => page.locator('#tgList').isVisible();
      await page.locator('#tgList .tg-item').first().click();
      const listHidden = !(await listVisible());
      const backVisible = await page.locator('.tg-back').isVisible();
      await page.locator('.tg-back').click();
      if (box && box.width <= 390 && listHidden && backVisible && await listVisible()) ok('phone: full-screen guide, article replaces the list, Back returns to it');
      else fail(`phone layout: width ${box && box.width}, listHidden ${listHidden}, back ${backVisible}`);
      const overflow = await page.evaluate(() => document.querySelector('dialog.tg-dialog').scrollWidth > window.innerWidth + 1);
      if (!overflow) ok('phone: no horizontal overflow'); else fail('phone: guide overflows horizontally');
      await context.close();
    }
  } catch (e) {
    errors.push(e.stack || String(e));
  } finally {
    await browser.close();
    srv.close();
  }
  if (errors.length) { console.error('\nTopic guide UI test FAILED:\n' + errors.map(e => ' - ' + e).join('\n')); process.exit(1); }
  console.log('Topic guide UI tests passed.');
})();
