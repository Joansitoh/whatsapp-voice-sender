#!/usr/bin/env node
'use strict';

// Renders store-assets/src/assets.html to PNGs with a headless Chromium (Chrome or Edge).
// Usage: node store-assets/render.js [asset-id ...]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const SIZES = {
  'screenshot-1-send': [1280, 800],
  'screenshot-2-library': [1280, 800],
  'screenshot-3-trim': [1280, 800],
  'screenshot-4-effects': [1280, 800],
  'screenshot-5-files': [1280, 800],
  'marquee-1400x560': [1400, 560],
  'promo-tile-440x280': [440, 280],
};

const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const browser = BROWSERS.find((p) => fs.existsSync(p));
if (!browser) {
  console.error('[store-assets] No Chrome/Edge found. Set CHROME_PATH.');
  process.exit(1);
}

const page = pathToFileURL(path.join(__dirname, 'src', 'assets.html')).href;
const outDir = path.join(__dirname, 'png');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wvs-assets-'));
fs.mkdirSync(outDir, { recursive: true });

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SIZES);
for (const id of ids) {
  const [w, h] = SIZES[id];
  for (const lang of ['en', 'es']) {
    const out = path.join(outDir, `${id}-${lang}.png`);
    execFileSync(browser, [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--allow-file-access-from-files',
      '--force-device-scale-factor=1',
      `--user-data-dir=${profile}`,
      `--window-size=${w},${h}`,
      '--virtual-time-budget=6000',
      `--screenshot=${out}`,
      `${page}?a=${id}&lang=${lang}`,
    ], { stdio: 'ignore' });
    console.log(`[store-assets] ${path.relative(process.cwd(), out)}`);
  }
}
fs.rmSync(profile, { recursive: true, force: true });
