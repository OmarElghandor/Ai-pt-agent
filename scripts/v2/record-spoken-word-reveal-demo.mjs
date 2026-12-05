/**
 * Record spoken-word reveal demos:
 * 1) Mixed line («الـ à دي معناها…») in chat mode
 * 2) Multi-line (3+) casual reply in chat mode
 *
 * Usage: node scripts/v2/record-spoken-word-reveal-demo.mjs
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
  for (const name of ['افتح الكتابة', 'اكتب']) {
    const kb = page.getByRole('button', { name });
    if (await kb.isVisible().catch(() => false)) {
      await kb.click();
      await sleep(400);
      break;
    }
  }
  const box = page.locator('textarea');
  await box.waitFor({ state: 'visible', timeout: 20000 });
  await box.fill(text);
  await page.getByRole('button', { name: 'ابعت' }).click();
}

async function waitForText(page, re, timeout = 120000) {
  await page.getByText(re).first().waitFor({ state: 'visible', timeout });
}

async function ensureMode(page, mode) {
  const name = mode === 'chat' ? /شات/ : /صوت/;
  const tab = page.getByRole('tab', { name });
  if (await tab.isVisible().catch(() => false)) {
    await tab.click();
    await sleep(400);
  }
}

async function signIn() {
  const health = await fetch(`${BASE}/api/auth/dev-signin`).catch(() => null);
  if (!health || health.status === 404) {
    throw new Error('dev-signin not reachable — is next running with V2?');
  }
  const signRes = await fetch(`${BASE}/api/auth/dev-signin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: `spoken-reveal-${Date.now()}@az-talkie.local`,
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
  return { cookieName, cookieValue };
}

async function recordClip({ cookieName, cookieValue, label, run }) {
  const videoDir = path.join(OUT_DIR, `${label}-frames`);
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
  await run(page);

  const videoPath = await page.video()?.path();
  await context.close();
  await browser.close();

  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error(`no video for ${label}`);
  }
  const dest = path.join(OUT_DIR, `${label}.webm`);
  fs.renameSync(videoPath, dest);
  try {
    for (const f of fs.readdirSync(videoDir)) {
      if (f.endsWith('.webm')) fs.unlinkSync(path.join(videoDir, f));
    }
    fs.rmdirSync(videoDir);
  } catch {
    /* ignore */
  }
  console.log('wrote', dest);
  return dest;
}

async function main() {
  const auth = await signIn();

  // 1) Mixed-line explain — word/span reveal with «الـ à دي معناها…»
  await recordClip({
    ...auth,
    label: 'spoken-reveal-mixed',
    run: async (page) => {
      console.log('→ mixed line (chat mode)');
      await page.goto(`${BASE}/talk/chat`, {
        waitUntil: 'networkidle',
        timeout: 60000,
      });
      await sleep(1200);
      await ensureMode(page, 'chat');
      await openKeyboardAndSend(page, 'إزاي أقول على؟');
      try {
        await waitForText(page, /à|على|معناها|هنبني|جملة/, 120000);
        console.log('mixed/explain text visible');
      } catch (e) {
        console.warn('mixed wait', e.message);
      }
      await sleep(24000);
    },
  });

  // 2) Multi-line casual reply (expect ~3 lines / bubbles)
  await recordClip({
    ...auth,
    label: 'spoken-reveal-3lines',
    run: async (page) => {
      console.log('→ 3-line chat reply');
      await page.goto(`${BASE}/talk/chat`, {
        waitUntil: 'networkidle',
        timeout: 60000,
      });
      await sleep(1200);
      await ensureMode(page, 'chat');
      await openKeyboardAndSend(
        page,
        'احكيلي تلات جمل عن الطقس في لشبونة النهارده',
      );
      try {
        await waitForText(
          page,
          /Lisboa|tempo|chuva|sol|طقس|لشبونة|كويس|أهلا|Olá|hoje/,
          120000,
        );
        console.log('multi-line reply visible');
      } catch (e) {
        console.warn('3lines wait', e.message);
      }
      await sleep(22000);
    },
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
