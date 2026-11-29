#!/usr/bin/env npx tsx
/**
 * Golden A through HTTP API routes with Haiku.
 * Auth: POST /api/auth/dev-signin (00 §0b) — not email/password.
 *
 * Requires: next server running, V2_ENABLED, Mongo, API keys.
 *
 *   npx tsx scripts/v2/convo-golden-a-api.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnvFile(name: string) {
  const p = resolve(process.cwd(), name);
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    let v = m[2]!;
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]!]) process.env[m[1]!] = v;
  }
}
loadEnvFile('.env.local');
loadEnvFile('.env');

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
);

const TURNS = [
  'عايز أتعلم الاتجاهات',
  'O café é a direita',
  'طب لو في محل وعايز أسأل دي بكام؟',
  'نجرّبها',
  'ليه à مش a؟',
  'مش عارف',
  'كفاية',
] as const;

type NdjsonEvent = {
  type?: string;
  pt?: string;
  ar?: string;
  text?: string;
  segments?: Array<{ type: string; text: string }>;
  explain?: {
    sentence_tl?: string;
    why_eg?: string;
    kind?: string;
    formula?: string;
    meaning_eg?: string;
  };
  card?: {
    sentence_tl?: string;
    why_eg?: string;
    kind?: string;
    formula?: string;
    meaning_eg?: string;
    mistake?: { note_eg?: string; right?: string };
  };
  id?: string;
  eg?: string;
};

function cookieFromSetCookie(headers: Headers): string {
  const raw = headers.getSetCookie?.() ?? [];
  const pairs = raw.length
    ? raw.map((c) => c.split(';')[0]!.trim())
    : (() => {
        const single = headers.get('set-cookie');
        if (!single) return [];
        return single.split(',').map((c) => c.split(';')[0]!.trim());
      })();
  // Browsers store decoded cookie values; scripts must decode Set-Cookie too
  // so HMAC signatures with +/=/ verify under better-call getSignedCookie.
  return pairs
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq < 0) return pair;
      const name = pair.slice(0, eq);
      const value = decodeURIComponent(pair.slice(eq + 1));
      return `${name}=${value}`;
    })
    .join('; ');
}

async function parseNdjson(res: Response): Promise<NdjsonEvent[]> {
  const text = await res.text();
  const events: NdjsonEvent[] = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try {
      events.push(JSON.parse(t) as NdjsonEvent);
    } catch {
      /* skip */
    }
  }
  return events;
}

function formatTurn(learner: string, events: NdjsonEvent[]): string {
  const lines = [`T learner: ${learner}`];
  for (const e of events) {
    if (e.type === 'bubble_ar') {
      if (e.segments?.length) {
        for (const s of e.segments) {
          if (s.text?.trim()) lines.push(`     char: [${s.type}] ${s.text.trim()}`);
        }
      } else if (e.pt?.trim()) {
        lines.push(`     char: ${e.pt.trim()}`);
      }
      if (e.explain?.sentence_tl) {
        lines.push(`     char: [explain] ${e.explain.sentence_tl}`);
      }
    }
    if (e.type === 'explain_card' && e.card) {
      if (e.card.sentence_tl) {
        lines.push(`     char: [explain] ${e.card.sentence_tl}`);
      }
      if (e.card.formula) lines.push(`     char: [why] ${e.card.formula}`);
      else if (e.card.why_eg) lines.push(`     char: [why] ${e.card.why_eg}`);
      else if (e.card.mistake?.note_eg) {
        lines.push(`     char: [why] ${e.card.mistake.note_eg}`);
      }
      if (e.card.meaning_eg) {
        lines.push(`     char: [eg] ${e.card.meaning_eg}`);
      }
    }
    if (e.type === 'question' && e.pt?.trim()) {
      lines.push(`     char: ${e.pt.trim()}`);
    }
  }
  return lines.join('\n');
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    console.error('Missing ANTHROPIC_API_KEY');
    process.exit(1);
  }

  console.log(`BASE=${BASE}`);
  const health = await fetch(`${BASE}/api/auth/dev-signin`).catch(() => null);
  if (!health || health.status === 404) {
    console.error(
      'dev-signin not reachable. Start next with V2_ENABLED and non-production NODE_ENV.',
    );
    process.exit(1);
  }

  const signRes = await fetch(`${BASE}/api/auth/dev-signin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'golden-a@az-talkie.local',
      name: 'Omar',
    }),
  });
  if (!signRes.ok) {
    console.error('dev-signin failed', signRes.status, await signRes.text());
    process.exit(1);
  }
  const cookie = cookieFromSetCookie(signRes.headers);
  if (!cookie) {
    console.error('No session cookie from dev-signin');
    process.exit(1);
  }
  console.log('dev-signin ok');

  const { OPEN_TOPIC_ID } = await import('@/lib/v2/convo/topics/openTopic');
  const startRes = await fetch(`${BASE}/api/v2/convo/start`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie,
    },
    body: JSON.stringify({
      module: 'free',
      topic_id: OPEN_TOPIC_ID,
      level: 18,
    }),
  });
  if (!startRes.ok) {
    console.error('start failed', startRes.status, await startRes.text());
    process.exit(1);
  }
  const startJson = (await startRes.json()) as { session_id?: string; id?: string };
  const sessionId = startJson.session_id || startJson.id;
  if (!sessionId) {
    console.error('no session_id', startJson);
    process.exit(1);
  }
  console.log(`session=${sessionId}`);
  console.log('\n======== GOLDEN A · HAIKU (API) ========\n');
  console.log('# Golden v5-a-directions-api-haiku');

  const allText: string[] = [];
  for (let i = 0; i < TURNS.length; i++) {
    const learner = TURNS[i]!;
    const turnRes = await fetch(`${BASE}/api/v2/convo/turn`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
      },
      body: JSON.stringify({
        session_id: sessionId,
        text: learner,
        convo_model: 'haiku',
      }),
    });
    if (!turnRes.ok) {
      console.error(`turn ${i + 1} failed`, turnRes.status, await turnRes.text());
      process.exit(1);
    }
    const events = await parseNdjson(turnRes);
    const block = formatTurn(learner, events).replace(
      /^T learner:/,
      `T${i + 1} learner:`,
    );
    console.log(block);
    allText.push(block);
  }

  const joined = allText.join('\n');
  const checks = [
    {
      name: 'why card',
      ok:
        /\[why\].*(à|a \+ a)/i.test(joined) ||
        (/\[explain\].*à direita/i.test(joined) && /ليه/.test(joined)),
    },
    {
      name: 'مش عارف re-teach',
      ok:
        /مش عارف[\s\S]{0,80}char:/.test(joined) &&
        /Tentas|بطريقة|أبسط|كرّر/.test(joined),
    },
    {
      name: 'نجرّبها situation ?',
      ok: /نجر[\u0651]?بها[\s\S]*\?/.test(joined),
    },
  ];
  console.log('\n--- checks ---');
  for (const c of checks) {
    console.log(`${c.ok ? 'OK' : 'FAIL'}: ${c.name}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
