'use strict';

const fs = require('fs');
const path = require('path');

const SUPPORTED_BROWSERS = new Set(['chromium', 'firefox', 'webkit']);

function loadPlaywright() {
  return require('playwright');
}

function getBrowserSelection(playwrightPkg = loadPlaywright()) {
  const browserName = process.env.PLAYWRIGHT_BROWSER || 'chromium';
  if (!SUPPORTED_BROWSERS.has(browserName)) {
    throw new Error('PLAYWRIGHT_BROWSER must be chromium, firefox, or webkit (got: ' + browserName + ')');
  }
  const browserType = playwrightPkg[browserName];
  if (!browserType) {
    throw new Error('Unsupported PLAYWRIGHT_BROWSER: ' + browserName);
  }
  return { browserName, browserType };
}

function findFallbackChromiumPath() {
  const directCandidates = [
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable'
  ];
  for (const candidate of directCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  if (fs.existsSync('/ms-playwright')) {
    try {
      const entries = fs.readdirSync('/ms-playwright').sort();
      for (const entry of entries) {
        if (entry.startsWith('chromium_headless_shell-')) {
          const p = path.join('/ms-playwright', entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
          if (fs.existsSync(p)) return p;
        }
        if (entry.startsWith('chromium-')) {
          const p = path.join('/ms-playwright', entry, 'chrome-linux64', 'chrome');
          if (fs.existsSync(p)) return p;
        }
      }
    } catch (_) {
      // Ignore directory read errors and let Playwright use its default resolution.
    }
  }
  return undefined;
}

function resolveChromiumExecutablePath(chromiumEngine) {
  if (process.env.PW_CHROMIUM_PATH) {
    return process.env.PW_CHROMIUM_PATH;
  }
  if (chromiumEngine && typeof chromiumEngine.executablePath === 'function') {
    try {
      const defaultPath = chromiumEngine.executablePath();
      if (defaultPath && fs.existsSync(defaultPath)) {
        return undefined;
      }
    } catch (_) {
      // Fall through to fallback binary discovery.
    }
  }
  return findFallbackChromiumPath();
}

function getLaunchOptions(browserName, browserType, extraOptions = {}) {
  const options = Object.assign({}, extraOptions);
  if (browserName === 'chromium' && !options.executablePath) {
    const executablePath = resolveChromiumExecutablePath(browserType);
    if (executablePath) {
      options.executablePath = executablePath;
    }
  }
  return options;
}

async function launchBrowserWithMeta(extraOptions = {}, playwrightPkg) {
  const { browserName, browserType } = getBrowserSelection(playwrightPkg);
  const options = getLaunchOptions(browserName, browserType, extraOptions);
  const browser = await browserType.launch(options);
  return { browser, browserName, browserType };
}

async function launchBrowser(extraOptions = {}, playwrightPkg) {
  const { browser } = await launchBrowserWithMeta(extraOptions, playwrightPkg);
  return browser;
}

module.exports = {
  SUPPORTED_BROWSERS,
  findFallbackChromiumPath,
  getBrowserSelection,
  getLaunchOptions,
  launchBrowser,
  launchBrowserWithMeta,
  resolveChromiumExecutablePath
};
