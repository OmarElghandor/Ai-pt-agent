/**
 * Capture convo-review preview screenshots (no paid APIs).
 * Usage: node scripts/v2/capture-convo-ui-previews.mjs
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.resolve('reports/convo-review/ui');
const UIS = [
  ['02-correct', 'correct'],
  ['03-correct-fixed', 'fixed'],
  ['07-gave-answer', 'gave'],
  ['08-courtesy-tip', 'courtesy'],
  ['09-fits-context', 'fits'],
  ['10-ltr-bubble', 'ltr'],
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});

for (const [file, ui] of UIS) {
  const url = `${BASE}/dev/convo-preview?ui=${ui}`;
  console.log('capture', url);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
  await page.waitForTimeout(400);
  const dest = path.join(OUT, `${file}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('wrote', dest);
}

await browser.close();
console.log('done');
