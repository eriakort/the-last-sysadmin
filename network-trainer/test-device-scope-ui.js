// Every surface around the console speaks the selected device's language:
// Command help, the side panel and the command library.
const path = require('path');
const { chromium, firefox, webkit } = require('playwright');
const engine = { chromium, firefox, webkit }[process.env.PLAYWRIGHT_BROWSER || 'chromium'];

(async () => {
  const browser = await engine.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const fail = m => { throw new Error(m); };
  await page.goto('file://' + path.join(process.cwd(), 'index.html'), { waitUntil: 'load' });
  await page.evaluate(() => reloadMission(chapters.findIndex(c => c.id === 'lock-the-door')));
  if (!(await page.locator('#tin').isVisible())) await page.click('#workbenchTerminalBtn');
  const select = async id => { await page.click(`#topo .node[data-dev="${id}"]`); await page.waitForTimeout(80); };
  const helpFor = async id => {
    await select(id); await page.click('#termHelp'); await page.waitForTimeout(80);
    const text = await page.locator('#modal').innerText(); return text;
  };

  // Linux firewall: iptables, never IOS.
  let help = await helpFor('fw');
  if (!/iptables -L/.test(help) || /router ospf|configure terminal/.test(help)) fail('Linux firewall help should list only Linux tools: ' + help.slice(0, 300));
  await page.click('#modal [data-help-cmd="iptables -L"]');
  if ((await page.locator('#tin').inputValue()) !== 'iptables -L') fail('picking a help entry should place it in the terminal');
  console.log('  ✓ Command help on a Linux firewall lists Linux tools and fills the terminal');

  // Side panel on the Linux firewall uses iptables vocabulary.
  await page.click('#config [data-inspector-tab="security"]');
  let panel = await page.locator('#config').innerText();
  if (!/iptables · INPUT chain/i.test(panel) || !/ACCEPT/.test(panel) || /permit/.test(panel)) fail('Linux firewall panel should use iptables terms: ' + panel.slice(0, 300));
  console.log('  ✓ Linux firewall side panel speaks iptables');

  // Host: Linux help; no IOS anywhere.
  help = await helpFor('h1'); await page.click('#closeS');
  if (!/ip addr add/.test(help) || /enable|show ip/.test(help)) fail('host help should be Linux only');
  console.log('  ✓ Command help on a host lists only Linux commands');

  // Switch: IOS switching, no routing, no Linux.
  help = await helpFor('sw1'); await page.click('#closeS');
  if (!/switchport mode access\|trunk/.test(help) || /router ospf|ip addr add|iptables/.test(help)) fail('switch help should be IOS switching only: ' + help.slice(0, 300));
  console.log('  ✓ Command help on a switch lists only IOS switching commands');

  // A router in another mission: IOS access lists, permit/deny.
  await page.evaluate(() => reloadMission(chapters.findIndex(c => c.id === 'add-a-route')));
  await select('r1'); await page.click('#config [data-inspector-tab="security"]');
  panel = await page.locator('#config').innerText();
  if (!/Access list · inbound/i.test(panel) || !/permit/.test(panel) || /DROP|ALLOW|iptables/.test(panel)) fail('router panel should use IOS ACL terms: ' + panel.slice(0, 300));
  await page.click('#config [data-inspector-tab="routing"]');
  if (!/ip route <net> <mask> <next-hop>/.test(await page.locator('#config').innerText())) fail('router routing tab should show the IOS route command');
  help = await helpFor('r1'); await page.click('#closeS');
  if (!/router bgp <asn>/.test(help) || /ip addr add|iptables|switchport/.test(help)) fail('router help should be IOS routing only');
  console.log('  ✓ Router side panel and help speak IOS');

  // The command library starts with the selected device's operating system.
  await page.click('#termHelp'); await page.click('#helpLibrary'); await page.waitForTimeout(150);
  if ((await page.locator('#knowledgeOs').inputValue()) !== 'Cisco IOS') fail('library should default to the router OS');
  const lib = await page.locator('#knowledgeCommands').innerText();
  if (/ip addr|traceroute 192/.test(lib) || !/show ip route/.test(lib)) fail('library should list IOS commands for a router first');
  console.log('  ✓ Command library defaults to the selected device operating system');

  if (errors.length) fail('Browser errors: ' + errors.join(' | '));
  await browser.close();
  console.log('DEVICE SCOPE UI OK.');
})().catch(e => { console.error(e); process.exit(1); });
