#!/usr/bin/env npx tsx
/**
 * Free chat v6 acceptance — 6 scripted conversations through real API + model.
 *
 * Requires: next server, V2_ENABLED, Mongo, ANTHROPIC_API_KEY.
 *
 *   npx tsx scripts/v2/chat-v6-acceptance.ts
 *   npx tsx scripts/v2/chat-v6-acceptance.ts --only=6
 *
 * Writes transcripts to scripts/v2/out/
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { splitReplyIntoSentences } from '../../lib/v2/chat/splitSentences';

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

type Step =
  | { kind: 'send'; text: string }
  | { kind: 'hint' }
  | { kind: 'send_last_hint' };

type Conv = {
  id: string;
  title: string;
  /** Flat turns (dialogues 1–5) or explicit steps (dialogue 6). */
  turns?: string[];
  steps?: Step[];
};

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
  {
    id: '6-praktika',
    title: '6 · Praktika replay',
    steps: [
      { kind: 'send', text: 'Olá, eu sou Omar.' },
      { kind: 'send', text: 'Eu estou em Cairo, Egito.' },
      {
        kind: 'send',
        text: 'مش عارف أقولها إزاي. عايز أقول إني بحب الحياة.',
      },
      { kind: 'send', text: 'Eu amo o vida no Cairo.' },
      { kind: 'send', text: 'عايزك تعلميني أقول الاتجاهات.' },
      { kind: 'send', text: 'Vai em frente, vira esquerda a rua.' },
      { kind: 'hint' },
      { kind: 'send', text: 'Eu vou de casa esquerda depois em frente.' },
      { kind: 'send', text: 'Sim.' },
      {
        kind: 'send',
        text: 'Eu vou da escola para casa indo em frente, depois viro esquerda.',
      },
      { kind: 'hint' },
      { kind: 'send_last_hint' },
    ],
  },
];

function parseOnlyFlag(): string | null {
  const arg = process.argv.find((a) => a.startsWith('--only='));
  if (!arg) return null;
  return arg.slice('--only='.length).trim().toLowerCase();
}

function selectConvs(only: string | null): Conv[] {
  if (!only) return CONVS;
  if (only === '6' || only === 'praktika') {
    return CONVS.filter((c) => c.id === '6-praktika');
  }
  const n = Number(only);
  if (Number.isFinite(n) && n >= 1 && n <= CONVS.length) {
    return [CONVS[n - 1]!];
  }
  const hit = CONVS.find((c) => c.id === only || c.id.endsWith(only));
  return hit ? [hit] : CONVS;
}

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

type CorrectionJson = {
  severity: string;
  corrected_tl: string;
  note_eg?: string;
  ar?: string;
  changes?: unknown;
} | null;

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

function hasArabicLetterPtTranslit(text: string): boolean {
  const suspects = [
    /أوبريجاد[وا]/,
    /تود[و]? بيم/,
    /كوانتو/,
    /بور فافور/,
    /مويتو برونتو/,
    /فوس[يى]/
  ];
  return suspects.some((re) => re.test(text));
}

function addressesVoce(text: string): boolean {
  if (/voc[eêé]s?\s*vs\s*tu|voc[eêé]\s*\/\s*tu|مش\s*voc/i.test(text)) {
    return false;
  }
  return /(^|[^\p{L}])voc[eêé](?=[^\p{L}]|$)/iu.test(text);
}

function formatNourTagged(reply: string): string[] {
  const sentences = splitReplyIntoSentences(reply);
  if (sentences.length === 0) return ['  Nour: (empty)'];
  const lines = ['  Nour:'];
  for (const s of sentences) {
    const tag = s.lang === 'eg' ? 'EG' : 'PT';
    lines.push(`    [${tag}] ${s.text}`);
  }
  return lines;
}

function formatCorrection(c: CorrectionJson): string {
  if (!c) return '  correction: no card';
  const bits = [
    `corrected: ${c.corrected_tl}`,
    `ar: ${c.ar?.trim() || '—'}`,
    `note_eg: ${c.note_eg?.trim() || '—'}`,
  ];
  return `  correction [${c.severity}]: ${bits.join(' | ')}`;
}

function stepsFor(conv: Conv): Step[] {
  if (conv.steps?.length) return conv.steps;
  return (conv.turns ?? []).map((text) => ({ kind: 'send' as const, text }));
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    console.error('Missing ANTHROPIC_API_KEY');
    process.exit(1);
  }

  const only = parseOnlyFlag();
  const selected = selectConvs(only);
  const onlyPraktika =
    selected.length === 1 && selected[0]!.id === '6-praktika';

  console.log(`BASE=${BASE}`);
  if (only) console.log(`--only=${only}`);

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
    onlyPraktika
      ? '# Free chat v6 · Praktika replay (dialogue 6)'
      : '# Free chat v6 · acceptance transcripts',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
  ];

  for (const conv of selected) {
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
    let lastHintTl: string | null = null;
    let sendIndex = 0;
    const steps = stepsFor(conv);

    for (const step of steps) {
      if (step.kind === 'hint') {
        const hintRes = await fetch(`${BASE}/api/v2/chat/hint`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ session_id: sessionId }),
        });
        if (!hintRes.ok) {
          failures.push(`${conv.id}: hint ${hintRes.status}`);
          out.push(`hint: ERROR ${hintRes.status}`, '');
          console.log(`hint ERROR ${hintRes.status}`);
          lastHintTl = null;
          continue;
        }
        const hint = (await hintRes.json()) as { tl?: string; ar?: string };
        lastHintTl = hint.tl?.trim() || null;
        out.push('hint:');
        out.push(`  tl: ${hint.tl?.trim() || '(empty)'}`);
        out.push(`  ar: ${hint.ar?.trim() || '—'}`);
        out.push('');
        console.log(`hint tl=${hint.tl?.trim() || '(empty)'}`);
        continue;
      }

      const learner =
        step.kind === 'send_last_hint'
          ? lastHintTl
          : step.text;
      if (!learner?.trim()) {
        failures.push(`${conv.id}: missing learner text (hint empty?)`);
        out.push('learner: (missing — no hint tl)', '');
        continue;
      }

      sendIndex += 1;
      const label = `T${sendIndex}`;

      const correctPromise = fetch(`${BASE}/api/v2/chat/correct`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          session_id: sessionId,
          text: learner,
          character_tl: lastReply || undefined,
        }),
      }).then(async (r) => {
        const json = r.ok
          ? ((await r.json()) as { correction?: CorrectionJson })
          : { correction: null };
        return json;
      });

      const turnRes = await fetch(`${BASE}/api/v2/chat/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ session_id: sessionId, text: learner }),
      });
      if (!turnRes.ok) {
        failures.push(`${conv.id} ${label}: turn ${turnRes.status}`);
        out.push(`${label} learner: ${learner}`, `  ERROR ${turnRes.status}`, '');
        await correctPromise.catch(() => null);
        continue;
      }

      const { events, firstByteMs } = await readSse(turnRes);
      const done = events.find((e) => e.type === 'done');
      const reply = (done?.reply || '').trim();
      const ttft =
        typeof done?.metrics?.ttft_ms === 'number'
          ? done.metrics.ttft_ms
          : firstByteMs;
      if (ttft >= 0) ttfts.push(ttft);

      if (!reply) failures.push(`${conv.id} ${label}: empty reply`);
      if (hasArabicLetterPtTranslit(reply)) {
        failures.push(`${conv.id} ${label}: Arabic-letter PT transliteration`);
      }
      if (addressesVoce(reply)) {
        failures.push(`${conv.id} ${label}: Brazilian você`);
      }

      const correct = await correctPromise;
      lastReply = reply;

      const block = [
        `${label} learner: ${learner}`,
        formatCorrection(correct.correction ?? null),
        ...formatNourTagged(reply || ''),
        `  first_token_ms: ${ttft}`,
        '',
      ];
      out.push(...block);
      console.log(
        `${label} ttft=${ttft}ms card=${correct.correction ? 'yes' : 'no'} · ${reply.slice(0, 50).replace(/\n/g, ' ')}…`,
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
  const outPath = resolve(
    outDir,
    onlyPraktika ? 'chat-v6-praktika-replay.md' : 'chat-v6-acceptance.md',
  );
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
