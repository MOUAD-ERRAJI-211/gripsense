// Screenshot helper (dev tool): node scripts/shoot.mjs <outDir> [width height ...]
// Drives the locally installed Chrome via playwright-core (no browser download).
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const out = process.argv[2] || 'docs/screenshots';
const sizes = process.argv.slice(3).map(Number);
const pairs = sizes.length ? sizes : [1150, 800, 1920, 1080, 412, 915];
fs.mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = process.env.APP_URL || 'http://localhost:5173/';

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
for (let i = 0; i < pairs.length; i += 2) {
  const [w, h] = [pairs[i], pairs[i + 1]];
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 600 ? 2 : 1 });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
  await page.goto(URL);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/idle-${w}x${h}.png`, fullPage: w < 600 });
  await page.click('#connect');
  await page.waitForTimeout(600);
  await page.click('#grips [data-grip="TRIPOD"]');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/grip-${w}x${h}.png`, fullPage: w < 600 });
  await page.close();
}
await browser.close();
console.log('done');
