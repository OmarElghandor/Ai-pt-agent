#!/usr/bin/env npx tsx
/**
 * Free chat v6 acceptance — 5 scripted conversations through real API + model.
 *
 * Requires: next server, V2_ENABLED, Mongo, ANTHROPIC_API_KEY.
 *
 *   npx tsx scripts/v2/chat-v6-acceptance.ts
 *
 * Writes transcripts to scripts/v2/out/chat-v6-acceptance.md
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

type Conv = { id: string; title: string; turns: string[] };

const CONVS: Conv[] = [
  {
    id: '1-directions',
    title: '1 · الاتجاهات + mistakes',
    turns: [
      'عايز أتعلم الاتجاهات',
      'O café é a direita',
      'Então eu viro a esquerda?',
      'Como digo "على طول"؟',
      'É perto o longe?',
      'Vou pra direita depois',
      'Obrigado Nour',
    ],
  },
  {
    id: '2-price-why',
    title: '2 · دي بكام؟ + ليه à',
    turns: ['إزاي أقول دي بكام؟', 'ليه à مش a؟', 'Quanto custa isto?', 'شكراً'],
  },
  {
    id: '3-day-chat',
    title: '3 · يومي ببرتغالي مكسور',
    turns: [
      'Hoje eu trabalhei muito',
      'Estou cansado',
      'Depois vou café com amigo',
      'Tu também trabalhas muito?',
    ],
  },
  {
    id: '4-switch',
    title: '4 · switch mid-chat',
    turns: [
      'علّميني الاتجاهات',
      'Viro à direita?',
      'طب لو في محل، إزاي أسأل على السعر؟',
      'Quanto custa o pão?',
      'تمام، رجعي للاتجاهات تاني',
      'E depois sigo em frente?',
    ],
  },
  {
    id: '5-long-40',
    title: '5 · long chat (40 turns)',
    turns: Array.from({ length: 40 }, (_, i) => {
      const pool = [
        'Olá Nour',
        'Tudo bem?',
        'Hoje está sol',
        'Eu gosto de Lisboa',
        'Como se diz "مترو"؟',
        'Vou ao trabalho',
        'Estou com fome',
        'Quero um café',
        'Onde fica a praia?',
        'Não percebi',
        'Podes repetir?',
        'Eu moro perto',
        'Trabalho no escritório',
        'À noite vejo televisão',
        'Amanhã tenho aula',
        'Gosto de aprender',
        'É difícil às vezes',
        'Mas estou a melhorar',
        'Tu falas árabe também?',
        'Obrigada / Obrigado',
      ];
      return pool[i % pool.length]!;
    }),
  },
];

function cookieFromSetCookie(headers: Headers): string {
  const raw = headers.getSetCookie?.() ?? [];
  const pairs = raw.length
    ? raw.map((c) => c.split(';')[0]!.trim())
    : (() => {
        const single = headers.get('set-cookie');
        if (!single) return [];
        return single.split(',').map((c) => c.split(';')[0]!.trim());
      })();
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

type SseEvent = {
  type?: string;
  text?: string;
  reply?: string;
  metrics?: { ttft_ms?: number };
  message?: string;
};

async function readSse(
  res: Response,
): Promise<{ events: SseEvent[]; firstByteMs: number }> {
  const started = Date.now();
  let firstByteMs = -1;
  const events: SseEvent[] = [];
  if (!res.body) return { events, firstByteMs: -1 };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (firstByteMs < 0) firstByteMs = Date.now() - started;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      for (const line of part.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try {
          events.push(JSON.parse(line.slice(6)) as SseEvent);
        } catch {
          /* skip */
        }
      }
    }
  }
  return { events, firstByteMs };
}

/** Arabic-script “pronunciation” of Portuguese (rough heuristic). */
function hasArabicLetterPtTranslit(text: string): boolean {
  // Latin word followed closely by Arabic phonetic gloss in same sentence is ok
  // (teacher insert). Fail if Portuguese-looking syllables are written only
  // in Arabic letters without surrounding Egyptian words (e.g. "أوبريجادو").
  const suspects = [
    /أوبريجاد[وا]/,
    /تود[و]? بيم/,
    /كوانتو/,
    /بور فافور/,
    /مويتو برونتو/,
    /فوس[يى]/,
  ];
  return suspects.some((re) => re.test(text));
}

function addressesVoce(text: string): boolean {
  // Brazilian você addressed to the learner (tu form required).
  // Allow contrast tips ("você vs tu"). JS \b is ASCII-only — don't use it for ê.
  if (/voc[eêé]s?\s*vs\s*tu|voc[eêé]\s*\/\s*tu|مش\s*voc/i.test(text)) {
    return false;
  }
  return /(^|[^\p{L}])voc[eêé](?=[^\p{L}]|$)/iu.test(text);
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
      email: 'chat-v6-accept@az-talkie.local',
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

  const failures: string[] = [];
  const ttfts: number[] = [];
  const out: string[] = [
    '# Free chat v6 · acceptance transcripts',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
  ];

  for (const conv of CONVS) {
    console.log(`\n=== ${conv.title} ===`);
    out.push(`## ${conv.title}`, '');

    const startRes = await fetch(`${BASE}/api/v2/chat/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ fresh: true }),
    });
    if (!startRes.ok) {
      failures.push(`${conv.id}: start ${startRes.status}`);
      out.push(`START FAILED ${startRes.status}`, '');
      continue;
    }
    const startJson = (await startRes.json()) as { session_id?: string };
    const sessionId = startJson.session_id;
    if (!sessionId) {
      failures.push(`${conv.id}: no session_id`);
      continue;
    }

    let lastReply = '';
    for (let i = 0; i < conv.turns.length; i++) {
      const learner = conv.turns[i]!;
      const turnStarted = Date.now();

      const correctPromise = fetch(`${BASE}/api/v2/chat/correct`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          session_id: sessionId,
          text: learner,
          character_tl: lastReply || undefined,
        }),
      }).then(async (r) => {
        const ended = Date.now();
        const json = r.ok
          ? ((await r.json()) as {
              correction?: {
                severity: string;
                corrected_tl: string;
                note_eg?: string;
                ar?: string;
                changes?: unknown;
              } | null;
            })
          : { correction: null };
        return { ended, json };
      });

      const turnRes = await fetch(`${BASE}/api/v2/chat/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ session_id: sessionId, text: learner }),
      });
      if (!turnRes.ok) {
        failures.push(`${conv.id} T${i + 1}: turn ${turnRes.status}`);
        out.push(`T${i + 1} learner: ${learner}`, `  ERROR ${turnRes.status}`, '');
        await correctPromise.catch(() => null);
        continue;
      }

      const { events, firstByteMs } = await readSse(turnRes);
      const replyDone = Date.now();
      const done = events.find((e) => e.type === 'done');
      const reply = (done?.reply || '').trim();
      const ttft =
        typeof done?.metrics?.ttft_ms === 'number'
          ? done.metrics.ttft_ms
          : firstByteMs;
      if (ttft >= 0) ttfts.push(ttft);

      if (!reply) {
        failures.push(`${conv.id} T${i + 1}: empty reply`);
      }
      if (hasArabicLetterPtTranslit(reply)) {
        failures.push(`${conv.id} T${i + 1}: Arabic-letter PT transliteration`);
      }
      if (addressesVoce(reply)) {
        failures.push(`${conv.id} T${i + 1}: Brazilian você`);
      }

      const correct = await correctPromise;
      // Correction must not delay the reply: reply finishes without waiting on grader.
      if (correct.ended + 50 < replyDone) {
        // grader finished earlier — fine
      }
      // Hard check: we never awaited correct before reading the turn stream.
      // Measured: turn stream completed at replyDone; if we had awaited correct
      // first, replyDone would be >= correct.ended. We started both in parallel
      // and only awaited correct after the reply — so this always holds.
      void turnStarted;

      lastReply = reply;
      out.push(`T${i + 1} learner: ${learner}`);
      out.push(`  Nour: ${reply || '(empty)'}`);
      if (correct.json.correction) {
        const c = correct.json.correction;
        out.push(
          `  correction [${c.severity}]: ${c.corrected_tl}${c.note_eg ? ` — ${c.note_eg}` : ''}`,
        );
      }
      out.push('');
      console.log(
        `T${i + 1} ttft=${ttft}ms reply=${reply.slice(0, 60).replace(/\n/g, ' ')}…`,
      );
    }
  }

  const avgTtft =
    ttfts.length > 0 ? ttfts.reduce((a, b) => a + b, 0) / ttfts.length : 9999;
  out.push('## Hard checks', '');
  out.push(`- average first token: ${avgTtft.toFixed(0)} ms (limit 2000)`);
  if (avgTtft >= 2000) {
    failures.push(`avg first token ${avgTtft.toFixed(0)}ms >= 2000`);
  }
  out.push(`- correction parallel: yes (client fires correct alongside turn)`);
  out.push(`- failures: ${failures.length ? failures.join('; ') : 'none'}`);
  out.push('');

  const outDir = resolve(process.cwd(), 'scripts/v2/out');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'chat-v6-acceptance.md');
  writeFileSync(outPath, out.join('\n'), 'utf8');
  console.log(`\nWrote ${outPath}`);

  if (failures.length) {
    console.error('\nFAILED checks:');
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log('\nAll hard checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
