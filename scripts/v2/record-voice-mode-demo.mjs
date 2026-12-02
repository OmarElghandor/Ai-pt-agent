/**
 * Record a 390px voice-mode demo: directions lesson (mistake + قولها تاني)
 * then one free-talk turn. Uses text input (keyboard) inside voice mode.
 *
 * Usage: node scripts/v2/record-voice-mode-demo.mjs
 * Needs: next on :3000, V2_ENABLED, non-production (dev-signin).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT_DIR = path.resolve('scripts/v2/out');
fs.mkdirSync(OUT_DIR, { recursive: true });

function cookieFromSetCookie(headers) {
  const raw = headers.getSetCookie?.() ?? [];
  const list = raw.length
    ? raw
    : String(headers.get('set-cookie') || '')
        .split(/,(?=\s*[^;]+=)/)
        .map((s) => s.trim())
        .filter(Boolean);
  for (const line of list) {
    const m = line.match(/^(better-auth\.session_token=[^;]+)/);
    if (m) return m[1];
  }
  return null;
}

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function openKeyboardAndSend(page, text) {
  const kb = page.getByRole('button', { name: 'افتح الكتابة' });
  if (await kb.isVisible().catch(() => false)) {
    await kb.click();
    await sleep(400);
  }
  const box = page.locator('textarea');
  await box.waitFor({ state: 'visible', timeout: 15000 });
  await box.fill(text);
  await page.getByRole('button', { name: 'ابعت' }).click();
}

async function waitForText(page, re, timeout = 90000) {
  await page.getByText(re).first().waitFor({ state: 'visible', timeout });
}

async function main() {
  const health = await fetch(`${BASE}/api/auth/dev-signin`).catch(() => null);
  if (!health || health.status === 404) {
    throw new Error('dev-signin not reachable');
  }
  const signRes = await fetch(`${BASE}/api/auth/dev-signin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: `voice-demo-${Date.now()}@az-talkie.local`,
      name: 'Omar',
    }),
  });
  if (!signRes.ok) {
    throw new Error(`dev-signin failed ${signRes.status}`);
  }
  const cookiePair = cookieFromSetCookie(signRes.headers);
  if (!cookiePair) throw new Error('no session cookie');
  const eq = cookiePair.indexOf('=');
  const cookieName = cookiePair.slice(0, eq);
  const cookieValue = decodeURIComponent(cookiePair.slice(eq + 1));

  // Mark onboarded (dev-signin updateOne keys by `id`, but docs use `_id`).
  const onboardRes = await fetch(`${BASE}/api/v2/me`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      cookie: `${cookieName}=${cookieValue}`,
    },
    body: JSON.stringify({
      name: 'Omar',
      gender: 'm',
      coach_dialect: 'eg',
      motivations: ['work'],
      proficiency: 'zero',
      practice: { daily_minutes: 15 },
      onboarded: true,
    }),
  });
  if (!onboardRes.ok) {
    console.warn('onboard patch', onboardRes.status, await onboardRes.text());
  } else {
    console.log('onboarded');
  }

  const videoDir = path.join(OUT_DIR, 'voice-mode-demo-frames');
  fs.rmSync(videoDir, { recursive: true, force: true });
  fs.mkdirSync(videoDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'ar',
    recordVideo: { dir: videoDir, size: { width: 390, height: 844 } },
  });
  await context.addCookies([
    {
      name: cookieName,
      value: cookieValue,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);

  const page = await context.newPage();

  // --- Custom directions lesson ---
  console.log('→ directions lesson');
  await page.goto(`${BASE}/talk/custom/chat?topic=directions`, {
    waitUntil: 'networkidle',
    timeout: 60000,
  });
  await sleep(1500);

  // Ensure voice mode selected
  const voiceTab = page.getByRole('tab', { name: /صوت/ });
  if (await voiceTab.isVisible().catch(() => false)) {
    await voiceTab.click();
  }

  // Wait for task / teaching to appear (orb + captions or task card)
  try {
    await waitForText(page, /جرّب|يمين|direita|الاتجاهات|قولها|Nour/, 120000);
  } catch (e) {
    console.warn('initial lesson wait soft-fail', e.message);
  }
  await sleep(8000); // let TTS / reveal settle

  // Mistake (missing à)
  console.log('→ wrong answer');
  await openKeyboardAndSend(page, 'A direita.');
  try {
    await waitForText(page, /قولها تاني/, 120000);
    console.log('got قولها تاني');
  } catch (e) {
    console.warn('repeat card wait', e.message);
  }
  await sleep(4000);

  // Correct form
  console.log('→ correct repeat');
  await openKeyboardAndSend(page, 'À direita.');
  await sleep(10000);

  // --- Free talk ---
  console.log('→ free talk');
  await page.goto(`${BASE}/talk/chat`, {
    waitUntil: 'networkidle',
    timeout: 60000,
  });
  await sleep(1500);
  if (await voiceTab.isVisible().catch(() => false)) {
    await voiceTab.click();
  }
  await openKeyboardAndSend(page, 'Olá Nour, como estás?');
  try {
    await waitForText(page, /Olá|bem|tudo|أهلا|إزيّ|حياك/, 120000);
  } catch (e) {
    console.warn('free talk reply wait', e.message);
  }
  await sleep(12000);

  const videoPath = await page.video()?.path();
  await context.close();
  await browser.close();

  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('no video written');
  }
  const dest = path.join(OUT_DIR, 'voice-mode-demo.webm');
  fs.renameSync(videoPath, dest);
  // Clean leftover dir noise
  try {
    for (const f of fs.readdirSync(videoDir)) {
      if (f.endsWith('.webm')) fs.unlinkSync(path.join(videoDir, f));
    }
    fs.rmdirSync(videoDir);
  } catch {
    /* ignore */
  }
  console.log('wrote', dest);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
