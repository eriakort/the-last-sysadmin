// Device console: live native prompt, coloured command echo and error lines.
const path = require('path');
const { chromium, firefox, webkit } = require('playwright');
const engine = { chromium, firefox, webkit }[process.env.PLAYWRIGHT_BROWSER || 'chromium'];
const URL = 'file://' + path.join(process.cwd(), 'index.html?track=ccna');

(async () => {
  const browser = await engine.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const fail = m => { throw new Error(m); };
  await page.goto(URL, { waitUntil: 'load' });
  await page.evaluate(() => reloadMission(chapters.findIndex(c => c.id === 'ccna-syslog-collector-recovery')));
  if (!(await page.locator('#tin').isVisible())) await page.click('#workbenchTerminalBtn');
  const prompt = () => page.locator('#termPrompt').textContent();
  const run = async line => { await page.fill('#tin', line); await page.press('#tin', 'Enter'); };

  if (await prompt() !== 'r1>') fail('router console should start at the user-mode prompt, got ' + await prompt());
  if (await page.locator('#termTarget').textContent() !== 'r1') fail('#termTarget must keep naming the selected device');
  await run('enable'); await run('configure terminal');
  if (await prompt() !== 'r1(config)#') fail('prompt did not follow configuration mode: ' + await prompt());
  console.log('  ✓ input line shows the live IOS prompt for the current mode');

  await run('logging host 10.46.10.10');
  const last = page.locator('#tout .tl-cmd').last();
  if (await last.locator('.t-prompt').textContent() !== 'r1(config)#') fail('echoed command is missing its coloured prompt');
  if (await last.locator('.t-addr').textContent() !== '10.46.10.10') fail('IP address in the command was not highlighted');
  if (!(await page.locator('#tout').textContent()).includes('r1(config)#logging host 10.46.10.10\n')) fail('plain-text output must keep the IOS echo format');
  console.log('  ✓ command echo colours the prompt and values and stays plain text for copying');

  await run('definitely not ios');
  if (!(await page.locator('#tout .tl-err').count())) fail('rejected commands should render as error lines');
  const colours = await page.evaluate(() => ({ prompt: getComputedStyle(document.querySelector('#tout .t-prompt')).color, cmd: getComputedStyle(document.querySelector('#tout .tl-cmd')).color }));
  if (colours.prompt === colours.cmd) fail('prompt and command must use different colours');
  console.log('  ✓ errors are marked and prompt/command colours differ');

  await page.fill('#tin', 'ntp server 192.0.2.123');
  await page.waitForTimeout(50);
  if (await page.locator('.tin-mirror .t-addr').textContent() !== '192.0.2.123') fail('typed command is not coloured live');
  console.log('  ✓ the command is coloured while it is typed');

  if (errors.length) fail('Browser errors: ' + errors.join(' | '));
  await browser.close();
  console.log('CONSOLE PROMPT UI OK.');
})().catch(e => { console.error(e); process.exit(1); });
