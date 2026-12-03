'use strict';

const fs = require('fs');
const assert = require('assert');
const {
  SUPPORTED_BROWSERS,
  findFallbackChromiumPath,
  getBrowserSelection,
  getLaunchOptions,
  resolveChromiumExecutablePath
} = require('./tools/playwright-launch');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  ✓ ' + name);
}

const fakePlaywright = {
  chromium: { executablePath: () => '/nonexistent/playwright/chrome' },
  firefox: { executablePath: () => '/nonexistent/playwright/firefox' },
  webkit: { executablePath: () => '/nonexistent/playwright/webkit' }
};

function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(vars)) {
    saved[k] = Object.prototype.hasOwnProperty.call(process.env, k) ? process.env[k] : undefined;
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  try {
    return fn();
  } finally {
    for (const k of Object.keys(vars)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

check('SUPPORTED_BROWSERS covers chromium, firefox, and webkit', () => {
  assert.deepStrictEqual([...SUPPORTED_BROWSERS].sort(), ['chromium', 'firefox', 'webkit']);
});

check('getBrowserSelection defaults to chromium and supports firefox/webkit', () => {
  withEnv({ PLAYWRIGHT_BROWSER: undefined }, () => {
    const sel = getBrowserSelection(fakePlaywright);
    assert.strictEqual(sel.browserName, 'chromium');
    assert.strictEqual(sel.browserType, fakePlaywright.chromium);
  });
  withEnv({ PLAYWRIGHT_BROWSER: 'firefox' }, () => {
    const sel = getBrowserSelection(fakePlaywright);
    assert.strictEqual(sel.browserName, 'firefox');
    assert.strictEqual(sel.browserType, fakePlaywright.firefox);
  });
  withEnv({ PLAYWRIGHT_BROWSER: 'webkit' }, () => {
    const sel = getBrowserSelection(fakePlaywright);
    assert.strictEqual(sel.browserName, 'webkit');
    assert.strictEqual(sel.browserType, fakePlaywright.webkit);
  });
});

check('getBrowserSelection rejects unsupported PLAYWRIGHT_BROWSER values', () => {
  withEnv({ PLAYWRIGHT_BROWSER: 'edge' }, () => {
    assert.throws(() => getBrowserSelection(fakePlaywright), /PLAYWRIGHT_BROWSER must be chromium, firefox, or webkit/);
  });
});

check('PW_CHROMIUM_PATH overrides chromium executablePath and does not leak to firefox/webkit', () => {
  withEnv({ PW_CHROMIUM_PATH: '/custom/chrome' }, () => {
    assert.strictEqual(resolveChromiumExecutablePath(fakePlaywright.chromium), '/custom/chrome');
    assert.deepStrictEqual(getLaunchOptions('chromium', fakePlaywright.chromium), { executablePath: '/custom/chrome' });
    assert.deepStrictEqual(getLaunchOptions('firefox', fakePlaywright.firefox), {});
    assert.deepStrictEqual(getLaunchOptions('webkit', fakePlaywright.webkit), {});
  });
});

check('explicit extraOptions.executablePath is preserved over PW_CHROMIUM_PATH', () => {
  withEnv({ PW_CHROMIUM_PATH: '/custom/chrome' }, () => {
    assert.deepStrictEqual(
      getLaunchOptions('chromium', fakePlaywright.chromium, { executablePath: '/explicit/chrome', headless: true }),
      { executablePath: '/explicit/chrome', headless: true }
    );
  });
});

check('default Playwright executablePath is used when present on disk', () => {
  withEnv({ PW_CHROMIUM_PATH: undefined }, () => {
    const existingEngine = { executablePath: () => process.execPath };
    assert.strictEqual(resolveChromiumExecutablePath(existingEngine), undefined);
    assert.deepStrictEqual(getLaunchOptions('chromium', existingEngine), {});
  });
});

check('missing default Playwright binary falls back to container/system Chromium if available', () => {
  withEnv({ PW_CHROMIUM_PATH: undefined }, () => {
    const resolved = resolveChromiumExecutablePath(fakePlaywright.chromium);
    const fallback = findFallbackChromiumPath();
    assert.strictEqual(resolved, fallback);
    if (fallback) {
      assert.strictEqual(fs.existsSync(fallback), true);
      assert.deepStrictEqual(getLaunchOptions('chromium', fakePlaywright.chromium), { executablePath: fallback });
    }
  });
});

check('all Playwright UI test scripts use tools/playwright-launch instead of direct playwright require', () => {
  const roots = fs.readdirSync('.').filter(f => f.endsWith('.js'));
  const nets = fs.readdirSync('network-trainer').filter(f => f.endsWith('.js')).map(f => 'network-trainer/' + f);
  const directPlaywright = [...roots, ...nets].filter(f => /require\(['"]playwright['"]\)/.test(fs.readFileSync(f, 'utf8')));
  assert.deepStrictEqual(directPlaywright, []);
});

console.log('\nPlaywright launcher checks passed (' + passed + ').');
