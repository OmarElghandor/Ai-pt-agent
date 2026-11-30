#!/usr/bin/env npx tsx
/**
 * Free chat v6 acceptance — 6 scripted conversations through real API + model.
 *
 * Requires: next server, V2_ENABLED, Mongo, DeepInfra (or Anthropic via env).
 *
 *   npx tsx scripts/v2/chat-v6-acceptance.ts
 *   npx tsx scripts/v2/chat-v6-acceptance.ts --only=6
 *
 * Writes transcripts to scripts/v2/out/ (never commit those messages).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  chatLineTag,
  extractPtOnly,
  parsePtReply,
} from '../../lib/v2/chat/parsePtSpans';
import { findNonEgyptianDialect } from '../../lib/v2/chat/dialectGuard';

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

/** Proper nouns / brands allowed as Latin outside <pt>. */
const ALLOWED_LATIN_OUTSIDE = new Set(
  [
    'nour',
    'omar',
    'cairo',
    'lisboa',
    'lisbon',
    'egito',
    'egypt',
    'alexandria',
    'portugal',
    'português',
    'portugues',
    'árabe',
    'arabe',
  ].map((s) => s.toLowerCase()),
);

type Step =
  | { kind: 'send'; text: string }
  | { kind: 'hint' }
  | { kind: 'send_last_hint' };

type Conv = {
  id: string;
  title: string;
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

function parseOutName(): string | null {
  const arg = process.argv.find((a) => a.startsWith('--out='));
  if (!arg) return null;
  return arg.slice('--out='.length).trim();
}

function selectOne(token: string): Conv | null {
  const t = token.trim().toLowerCase();
  if (!t) return null;
  if (t === '6' || t === 'praktika') {
    return CONVS.find((c) => c.id === '6-praktika') ?? null;
  }
  const n = Number(t);
  if (Number.isFinite(n) && n >= 1 && n <= CONVS.length) {
    return CONVS[n - 1] ?? null;
  }
  return CONVS.find((c) => c.id === t || c.id.endsWith(t)) ?? null;
}

/** `--only=6` or `--only=2,5` (comma-separated dialogue numbers/ids). */
function selectConvs(only: string | null): Conv[] {
  if (!only) return CONVS;
  const parts = only.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) {
    const one = selectOne(parts[0] ?? only);
    return one ? [one] : CONVS;
  }
  const out: Conv[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const hit = selectOne(p);
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id);
      out.push(hit);
    }
  }
  return out.length ? out : CONVS;
}

function isPortugueseLearnerText(text: string): boolean {
  return /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text);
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
  metrics?: {
    ttft_ms?: number;
    usd_estimate?: number;
    model?: string;
    teach?: boolean;
  };
  message?: string;
};

type CorrectionJson = {
  severity: string;
  corrected_tl: string;
  note_eg?: string;
  ar?: string;
  changes?: unknown;
  main_error?: unknown;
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
  if (suspects.some((re) => re.test(text))) return true;
  // Generic: Latin/pt word immediately followed by (Arabic…)
  return /[A-Za-zÀ-ÖØ-öø-ÿ]<[^>]*>?\s*\([^)]*[\u0600-\u06FF]/.test(text) ||
    /(?:<\/pt>|[A-Za-zÀ-ÖØ-öø-ÿ])\s*\([^)]*[\u0600-\u06FF][^)]*\)/.test(text);
}

function addressesVoce(text: string): boolean {
  if (/voc[eêé]s?\s*vs\s*tu|voc[eêé]\s*\/\s*tu|مش\s*voc/i.test(text)) {
    return false;
  }
  if (/(^|[^\p{L}])voc[eêé](?=[^\p{L}]|$)/iu.test(text)) return true;
  if (/(^|[^\p{L}])o\s+senhor(?=[^\p{L}]|$)/iu.test(text)) return true;
  return false;
}

function arabicInsidePt(reply: string): boolean {
  const re = /<pt>([\s\S]*?)<\/pt>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(reply)) !== null) {
    if (/[\u0600-\u06FF]/.test(m[1]!)) return true;
  }
  return false;
}

function latinOutsidePt(reply: string): string[] {
  // Remove tagged PT content, then find leftover Latin words.
  const stripped = reply.replace(/<pt>[\s\S]*?<\/pt>/gi, ' ');
  const words = stripped.match(/[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'']*/g) ?? [];
  const bad: string[] = [];
  for (const w of words) {
    const low = w.toLowerCase();
    if (ALLOWED_LATIN_OUTSIDE.has(low)) continue;
    // Single-letter leftovers (o/a articles sometimes) still count as PT — fail
    bad.push(w);
  }
  return bad;
}

function countPtAndEgLines(reply: string): { pt: number; eg: number } {
  const lines = parsePtReply(reply);
  let pt = 0;
  let eg = 0;
  for (const line of lines) {
    if (line.kind === 'pt') pt += 1;
    else eg += 1; // eg + mix count as Egyptian / teacher lines
  }
  return { pt, eg };
}

function formatNourTagged(reply: string): string[] {
  const lines = parsePtReply(reply);
  if (lines.length === 0) return ['  Nour: (empty)'];
  const out = ['  Nour:'];
  for (const line of lines) {
    out.push(`    ${chatLineTag(line.kind)} ${line.text}`);
  }
  return out;
}

function formatCorrection(c: CorrectionJson, raw: string): string[] {
  const lines: string[] = [];
  if (!c) {
    lines.push('  correction: no card');
  } else {
    lines.push(
      `  correction [${c.severity}]: corrected: ${c.corrected_tl} | ar: ${c.ar?.trim() || '—'} | note_eg: ${c.note_eg?.trim() || '—'}`,
    );
  }
  lines.push(`  grader_raw: ${raw.trim() ? raw.trim().replace(/\s+/g, ' ').slice(0, 500) : '(empty)'}`);
  return lines;
}

function stepsFor(conv: Conv): Step[] {
  if (conv.steps?.length) return conv.steps;
  return (conv.turns ?? []).map((text) => ({ kind: 'send' as const, text }));
}

async function main() {
  const hasDeep =
    !!process.env.DEEPINFRA_API_KEY?.trim() ||
    !!process.env.OPENAI_API_KEY?.trim();
  const hasAnth = !!process.env.ANTHROPIC_API_KEY?.trim();
  if (!hasDeep && !hasAnth) {
    console.error('Missing DEEPINFRA_API_KEY (or ANTHROPIC_API_KEY)');
    process.exit(1);
  }

  const only = parseOnlyFlag();
  const outName = parseOutName();
  const selected = selectConvs(only);
  const onlyPraktika =
    selected.length === 1 && selected[0]!.id === '6-praktika';

  const modelHeader =
    process.env.V2_CHAT_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';
  const teachHeader =
    process.env.V2_CHAT_TEACH_MODEL?.trim() ||
    '(same as V2_CHAT_MODEL)';
  const correctHeader =
    process.env.V2_CHAT_CORRECT_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';
  const hintHeader =
    process.env.V2_CHAT_HINT_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';
  const translateHeader =
    process.env.V2_CHAT_TRANSLATE_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';

  // Non-prod body overrides so the Next server hits the intended SKU
  // (script env alone never reaches streamChatTurn).
  const chatModelOverride = process.env.V2_CHAT_MODEL?.trim() || undefined;
  const teachModelOverride =
    process.env.V2_CHAT_TEACH_MODEL?.trim() || undefined;

  console.log(`BASE=${BASE}`);
  console.log(`V2_CHAT_MODEL=${modelHeader}`);
  console.log(`V2_CHAT_TEACH_MODEL=${teachHeader}`);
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
      // Unique per run so A/B models don't share the daily message cap.
      email: `chat-v6-accept-${Date.now()}@az-talkie.local`,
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
  const warnings: string[] = [];
  const ttfts: number[] = [];
  let totalUsd = 0;
  let totalTurns = 0;
  let teachTurns = 0;
  let ptLearnerMessages = 0;
  let correctionTimeoutHits = 0;
  const dialogueStats: Array<{
    id: string;
    title: string;
    usd: number;
    ttfts: number[];
    turns: number;
    teachTurns: number;
    models: string[];
  }> = [];
  const out: string[] = [
    onlyPraktika
      ? '# Free chat v6 · Praktika replay (dialogue 6)'
      : '# Free chat v6 · acceptance transcripts',
    '',
    `Generated: ${new Date().toISOString()}`,
    `V2_CHAT_MODEL: ${modelHeader}`,
    `V2_CHAT_TEACH_MODEL: ${teachHeader}`,
    `V2_CHAT_CORRECT_MODEL: ${correctHeader}`,
    `V2_CHAT_HINT_MODEL: ${hintHeader}`,
    `V2_CHAT_TRANSLATE_MODEL: ${translateHeader}`,
    '',
  ];

  for (const conv of selected) {
    console.log(`\n=== ${conv.title} ===`);
    out.push(`## ${conv.title}`, '');
    let convUsd = 0;
    const convTtfts: number[] = [];
    let convTurns = 0;
    let convTeachTurns = 0;
    const convModels = new Set<string>();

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
        step.kind === 'send_last_hint' ? lastHintTl : step.text;
      if (!learner?.trim()) {
        failures.push(`${conv.id}: missing learner text (hint empty?)`);
        out.push('learner: (missing — no hint tl)', '');
        continue;
      }

      sendIndex += 1;
      const label = `T${sendIndex}`;
      const character_tl = lastReply
        ? extractPtOnly(lastReply) || undefined
        : undefined;

      const awaitOrder: string[] = [];
      if (isPortugueseLearnerText(learner)) ptLearnerMessages += 1;

      const correctPromise = fetch(`${BASE}/api/v2/chat/correct`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          session_id: sessionId,
          text: learner,
          character_tl,
        }),
      }).then(async (r) => {
        const json = r.ok
          ? ((await r.json()) as {
              correction?: CorrectionJson;
              raw?: string;
              timeouts?: number;
            })
          : { correction: null, raw: '', timeouts: 0 };
        return json;
      });

      const turnBody: Record<string, string> = {
        session_id: sessionId,
        text: learner,
      };
      if (chatModelOverride) turnBody.chat_model = chatModelOverride;
      if (teachModelOverride) turnBody.teach_model = teachModelOverride;

      const turnRes = await fetch(`${BASE}/api/v2/chat/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(turnBody),
      });
      if (!turnRes.ok) {
        failures.push(`${conv.id} ${label}: turn ${turnRes.status}`);
        out.push(
          `${label} learner: ${learner}`,
          `  ERROR ${turnRes.status}`,
          '',
        );
        await correctPromise.catch(() => null);
        continue;
      }

      const { events, firstByteMs } = await readSse(turnRes);
      awaitOrder.push('turn');

      const done = events.find((e) => e.type === 'done');
      const reply = (done?.reply || '').trim();
      const ttft =
        typeof done?.metrics?.ttft_ms === 'number'
          ? done.metrics.ttft_ms
          : firstByteMs;
      if (ttft >= 0) {
        ttfts.push(ttft);
        convTtfts.push(ttft);
      }
      if (typeof done?.metrics?.usd_estimate === 'number') {
        totalUsd += done.metrics.usd_estimate;
        convUsd += done.metrics.usd_estimate;
      }
      totalTurns += 1;
      convTurns += 1;
      const usedModel = done?.metrics?.model?.trim() || '(unknown)';
      convModels.add(usedModel);
      const wasTeach = done?.metrics?.teach === true;
      if (wasTeach) {
        teachTurns += 1;
        convTeachTurns += 1;
      }

      // Hard checks — any of these fail the run
      if (!reply) failures.push(`${conv.id} ${label}: empty reply`);
      if (arabicInsidePt(reply)) {
        failures.push(`${conv.id} ${label}: Arabic letters inside <pt>`);
      }
      const latinBad = latinOutsidePt(reply);
      if (latinBad.length) {
        // Production promotes untagged Latin to PT — warn, do not fail.
        const promoted = parsePtReply(reply).some((line) =>
          line.spans.some(
            (s) =>
              s.kind === 'pt' &&
              latinBad.some((w) =>
                s.text.toLowerCase().includes(w.toLowerCase()),
              ),
          ),
        );
        const msg = `${conv.id} ${label}: Latin outside <pt> (${latinBad.slice(0, 5).join(', ')})`;
        if (promoted) warnings.push(msg);
        else failures.push(msg);
      }
      const counts = countPtAndEgLines(reply);
      if (counts.pt > 3) {
        failures.push(
          `${conv.id} ${label}: >3 PT sentences (${counts.pt})`,
        );
      }
      if (counts.eg > 2) {
        failures.push(
          `${conv.id} ${label}: >2 Egyptian lines (${counts.eg})`,
        );
      }
      const dialectHits = findNonEgyptianDialect(reply);
      if (dialectHits.length) {
        failures.push(
          `${conv.id} ${label}: non-Egyptian dialect (${dialectHits.join(', ')})`,
        );
      }
      for (const line of parsePtReply(reply)) {
        if (
          (line.kind === 'eg' || line.kind === 'mix') &&
          line.text.length > 140
        ) {
          failures.push(
            `${conv.id} ${label}: Egyptian line >140 chars (${line.text.length})`,
          );
        }
      }
      if (hasArabicLetterPtTranslit(reply)) {
        failures.push(
          `${conv.id} ${label}: Arabic-letter PT transliteration`,
        );
      }
      if (addressesVoce(reply)) {
        failures.push(
          `${conv.id} ${label}: você / o senhor addressed to learner`,
        );
      }

      // Must finish the reply stream before awaiting the correction card.
      const correct = await correctPromise;
      awaitOrder.push('correct');
      if (awaitOrder[0] !== 'turn') {
        failures.push(
          `${conv.id} ${label}: correction awaited before reply finish`,
        );
      }
      if ((correct.timeouts ?? 0) > 0) {
        correctionTimeoutHits += 1;
      }

      lastReply = reply;

      const usdTurn =
        typeof done?.metrics?.usd_estimate === 'number'
          ? `$${done.metrics.usd_estimate.toFixed(5)}`
          : '—';
      const block = [
        `${label} learner: ${learner}`,
        ...formatCorrection(
          correct.correction ?? null,
          correct.raw ?? '',
        ),
        ...formatNourTagged(reply || ''),
        `  first_token_ms: ${ttft}`,
        `  model: ${usedModel}${wasTeach ? ' (teach)' : ''}`,
        `  turn_usd: ${usdTurn}`,
        '',
      ];
      out.push(...block);
      console.log(
        `${label} ttft=${ttft}ms model=${usedModel}${wasTeach ? ' teach' : ''} card=${correct.correction ? 'yes' : 'no'} · ${reply.slice(0, 50).replace(/\n/g, ' ')}…`,
      );
    }

    const convAvg =
      convTtfts.length > 0
        ? convTtfts.reduce((a, b) => a + b, 0) / convTtfts.length
        : 0;
    dialogueStats.push({
      id: conv.id,
      title: conv.title,
      usd: convUsd,
      ttfts: convTtfts,
      turns: convTurns,
      teachTurns: convTeachTurns,
      models: [...convModels],
    });
    out.push(`nour_pt_mistakes: (count — Omar)`);
    out.push(
      `dialogue_cost: $${convUsd.toFixed(4)} · avg_first_token_ms: ${convAvg.toFixed(0)} · teach_turns: ${convTeachTurns}/${convTurns} · models: ${[...convModels].join(', ') || '—'}`,
    );
    out.push('');

    // Light translate probe (first PT span of the dialogue) so all four roles run.
    const ptProbe =
      extractPtOnly(lastReply).split(/\s+/).slice(0, 8).join(' ').trim() ||
      null;
    if (ptProbe) {
      const trRes = await fetch(`${BASE}/api/v2/chat/translate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ text: ptProbe }),
      });
      if (!trRes.ok) {
        warnings.push(`${conv.id}: translate ${trRes.status}`);
        out.push(`translate: ERROR ${trRes.status}`, '');
      } else {
        const tr = (await trRes.json()) as { ar?: string };
        out.push(`translate probe: ${ptProbe}`);
        out.push(`  ar: ${tr.ar?.trim() || '—'}`);
        out.push('');
        console.log(`translate ok · ${ptProbe.slice(0, 40)}…`);
      }
    }
  }

  const avgTtft =
    ttfts.length > 0 ? ttfts.reduce((a, b) => a + b, 0) / ttfts.length : 9999;
  out.push('## Hard checks', '');
  out.push(`- average first token: ${avgTtft.toFixed(0)} ms (limit 2000)`);
  out.push(`- total usd (turns): $${totalUsd.toFixed(4)}`);
  out.push(
    `- teach_turns: ${teachTurns}/${totalTurns} (${totalTurns ? ((100 * teachTurns) / totalTurns).toFixed(0) : 0}%)`,
  );
  for (const d of dialogueStats) {
    const a =
      d.ttfts.length > 0
        ? d.ttfts.reduce((x, y) => x + y, 0) / d.ttfts.length
        : 0;
    out.push(
      `- ${d.id}: $${d.usd.toFixed(4)} · avg first token ${a.toFixed(0)} ms · teach ${d.teachTurns}/${d.turns} · models: ${d.models.join(', ') || '—'}`,
    );
  }
  out.push(
    `- correction timeouts: ${correctionTimeoutHits} / ${ptLearnerMessages} Portuguese messages`,
  );
  if (avgTtft >= 2000) {
    failures.push(`avg first token ${avgTtft.toFixed(0)}ms >= 2000`);
  }
  out.push(
    '- correction parallel: yes (correct fired alongside turn; reply awaited first)',
  );
  out.push(`- warnings: ${warnings.length ? warnings.join('; ') : 'none'}`);
  out.push(`- failures: ${failures.length ? failures.join('; ') : 'none'}`);
  out.push('');

  const outDir = resolve(process.cwd(), 'scripts/v2/out');
  mkdirSync(outDir, { recursive: true });
  const fileName =
    outName ||
    (onlyPraktika ? 'chat-v6-praktika-replay.md' : 'chat-v6-acceptance.md');
  const outPath = resolve(outDir, fileName);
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
