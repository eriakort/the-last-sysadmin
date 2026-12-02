// Unit tests for device-console prompts and command colouring.
const assert = require('assert');
const T = require('./terminal-console.js');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name); };
const P = (state) => T.prompt(state).text;

t('IOS prompts follow every engine mode', () => {
  const base = { host: 'R1', kind: 'router', family: 'ios', active: true };
  const want = { user: 'R1>', privileged: 'R1#', config: 'R1(config)#', interface: 'R1(config-if)#', vlan: 'R1(config-vlan)#',
    acl: 'R1(config-ext-nacl)#', 'dhcp-pool': 'R1(dhcp-config)#', 'router-ospf': 'R1(config-router)#' };
  for (const [mode, text] of Object.entries(want)) assert.strictEqual(P({ ...base, iosMode: mode }), text, mode);
  assert.strictEqual(T.prompt({ ...base, iosMode: 'config' }).sep, '', 'IOS echoes the command directly after the prompt');
});

t('an inactive device shows its user-mode prompt', () => {
  assert.strictEqual(P({ host: 'R1', kind: 'router', family: 'ios', active: false, iosMode: 'config' }), 'R1>');
});

t('generic network gear uses IOS prompts, endpoints and Linux firewalls use a shell', () => {
  assert.strictEqual(P({ host: 'L', kind: 'router', family: 'linux', active: true, iosMode: 'config' }), 'L(config)#');
  assert.strictEqual(P({ host: 'sw1', kind: 'switch', family: 'linux', active: true, iosMode: 'user' }), 'sw1>');
  assert.strictEqual(P({ host: 'h1', kind: 'host', family: 'linux', active: true, iosMode: 'user' }), 'admin@h1:~$');
  assert.strictEqual(T.prompt({ host: 'srv', kind: 'server', family: 'linux' }).sep, ' ');
  assert.strictEqual(P({ host: 'fw', kind: 'firewall', family: 'linux', active: true, iosMode: 'config' }), 'admin@fw:~$', 'Linux firewalls are shells');
  assert.strictEqual(P({ host: 'h1', kind: 'host', family: 'linux', active: true, iosMode: 'config' }), 'admin@h1:~$', 'hosts never show IOS modes');
  assert.strictEqual(P({ host: 'R1', kind: 'router', family: 'linux', active: true, iosMode: 'router-bgp' }), 'R1(config-router)#');
  assert.strictEqual(P({ host: 'R1', kind: 'router', family: 'ios', active: true, iosMode: 'pki' }), 'R1(ca-trustpoint)#');
});

t('ASA, Junos, PAN-OS and Snort use their native prompts', () => {
  assert.strictEqual(P({ host: 'ASA1', family: 'asa', active: true, asaMode: 'object' }), 'ASA1(config-network-object)#');
  assert.strictEqual(P({ host: 'ASA1', family: 'asa', active: true, asaMode: 'object-group' }), 'ASA1(config-network-object-group)#');
  assert.strictEqual(P({ host: 'srx1', family: 'junos', active: true, cfgMode: false }), 'admin@srx1>');
  assert.strictEqual(P({ host: 'srx1', family: 'junos', active: true, cfgMode: true }), 'admin@srx1#');
  assert.strictEqual(P({ host: 'pa1', family: 'panos', active: true, cfgMode: true }), 'admin@pa1#');
  assert.strictEqual(P({ host: 'ids1', family: 'snort3', active: true }), 'admin@ids1:~$');
});

t('values in a command are classified for colouring', () => {
  const cases = { '192.0.2.123': 't-addr', '10.0.0.0/24': 't-addr', '2001:db8::1': 't-addr', 'aabb.ccdd.eeff': 't-addr',
    'Gi0/1': 't-if', 'GigabitEthernet0/0/1': 't-if', 'eth0': 't-if', 'p1': 't-if', 'ge-0/0/0': 't-if', 'vlan10': 't-if', 'Lo0': 't-if',
    '16384': 't-num', '10-20': 't-num', '|': 't-pipe', '"Uplink to core"': 't-str',
    'logging': '', 'server': '', 'warnings': '', 'interface': '', 'ping': '' };
  for (const [token, cls] of Object.entries(cases)) assert.strictEqual(T.tokenClass(token), cls, token);
});

t('highlight keeps spacing, escapes markup and colours only values', () => {
  assert.strictEqual(T.highlight('logging buffered 16384'), 'logging buffered <span class="t-num">16384</span>');
  assert.strictEqual(T.highlight('ntp  server 192.0.2.123'), 'ntp  server <span class="t-addr">192.0.2.123</span>');
  assert.strictEqual(T.highlight('description <b>'), 'description &lt;b&gt;');
  assert.strictEqual(T.highlight('description "core link"'), 'description <span class="t-str">"core link"</span>');
});

t('rendered lines keep plain-text newlines for copy and download', () => {
  // Every line closes with a newline inside its own span, so concatenated text
  // content is exactly the session transcript.
  assert.strictEqual(T.command({ text: 'R1(config)#', sep: '' }, 'logging trap warnings'),
    '<span class="tl tl-cmd"><span class="t-prompt">R1(config)#</span><span class="t-cmd">logging trap warnings</span>\n</span>');
  assert.strictEqual(T.command({ text: 'admin@h1:~$', sep: ' ' }, 'ping 10.0.0.1'),
    '<span class="tl tl-cmd"><span class="t-prompt">admin@h1:~$</span> <span class="t-cmd">ping <span class="t-addr">10.0.0.1</span></span>\n</span>');
  assert.strictEqual(T.line('% Invalid input', 'err'), '<span class="tl tl-err">% Invalid input\n</span>');
  assert.strictEqual(T.line('— Session —'), '<span class="tl tl-sys">— Session —\n</span>');
  assert.strictEqual(T.line('<b>'), '<span class="tl tl-out">&lt;b&gt;\n</span>');
});

console.log(`TERMINAL CONSOLE OK (${passed} tests).`);
