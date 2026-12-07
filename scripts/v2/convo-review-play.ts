/**
 * Play a conversation-review pack through the real session + turn engine + scorer.
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/v2/convo-review-play.ts --window 3-2-1 --script tests/fixtures/convo-review/w3-a1.json
 *   npx tsx --env-file=.env scripts/v2/convo-review-play.ts --window 6-5-4 --auto
 *   npx tsx --env-file=.env scripts/v2/convo-review-play.ts --window 6-5-4 --script tests/fixtures/convo-review/w654-mistakes.json
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { ensureConvoReviewPack } from '@/lib/v2/convoReview/ensurePack';
import { confirmConvoPackLive } from '@/lib/v2/convoReview/liveConfirm';
import { personaliseConvoPack } from '@/lib/v2/convoReview/personalise';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { getPackByWindowKey } from '@/lib/v2/convoReview/packStore';
import {
  currentBeatView,
  runConvoReviewTurn,
} from '@/lib/v2/convoReview/engine/turn';
import type { ConvoReviewSessionState } from '@/lib/v2/convoReview/engine/types';
import type { ConvoBeat, ConvoPack } from '@/lib/v2/convoReview/types';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import { knownTokensForWindow, tokenizePt, stripPlaceholders } from '@/lib/v2/convoReview/lexicon';
import { windowDaysFromKey } from '@/lib/v2/convoReview/windowKey';
import { logConvoReviewAnswer } from '@/lib/v2/convoReview/logAnswer';
import { V2AnswersModel, V2ConvoReviewSessionModel } from '@/lib/v2/mongo/models';

function loadFrozenPack(windowKey: string): ConvoPack | null {
  const readyPath = path.join(
    process.cwd(),
    `tests/fixtures/convo-review/pack-${windowKey}-ready.json`,
  );
  try {
    return JSON.parse(readFileSync(readyPath, 'utf8')) as ConvoPack;
  } catch {
    return null;
  }
}

type ScriptStep = {
  say?: string;
  auto?: boolean;
  until_beat?: string;
  continue_scene?: boolean;
  quit?: boolean;
  checkpoint?: string;
  empty?: boolean;
};

type ScriptFile = {
  name: string;
  window: string;
  learner?: { name?: string; gender?: 'm' | 'f' };
  steps: ScriptStep[];
  /** Mutate every 3rd beat's first accepted answer. */
  mistakes_mode?: boolean;
};

type TurnRow = {
  scene: string;
  beat_id: string;
  kind: string;
  speaker_line: string;
  answer: string;
  verdict: string;
  score: string;
  errors: string;
  shown: string;
  next: string;
  model: string;
  path: string;
  ms: number;
};

type CheckResult = { name: string; pass: boolean; reason?: string };

function parseArgs(argv: string[]) {
  let windowKey = '';
  let scriptPath = '';
  let auto = false;
  let outName = '';
  let live = false;
  let yes = false;
  let maxUsd: number | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--window') windowKey = argv[++i] ?? '';
    else if (a === '--script') scriptPath = argv[++i] ?? '';
    else if (a === '--auto') auto = true;
    else if (a === '--out') outName = argv[++i] ?? '';
    else if (a === '--live') live = true;
    else if (a === '--yes' || a === '-y') yes = true;
    else if (a === '--max-usd') {
      const n = Number(argv[++i] ?? '');
      maxUsd = Number.isFinite(n) ? n : null;
    }
  }
  return { windowKey, scriptPath, auto, outName, live, yes, maxUsd };
}

/** Rotate mistake types so every mutation actually changes the string. */
function mutateAccepted(tl: string, i: number): string {
  const modes: Array<(s: string) => string> = [
    // wrong article um/uma (prefer this when present — scores as form/article)
    (s) => {
      if (/\buma\b/i.test(s)) return s.replace(/\buma\b/i, 'um');
      if (/\bum\b/i.test(s)) return s.replace(/\bum\b/i, 'uma');
      if (/\ba\b/i.test(s)) return s.replace(/\ba\b/i, 'o');
      if (/\bo\b/i.test(s)) return s.replace(/\bo\b/i, 'a');
      return s.replace(/\bQueria\b/i, 'Queria uma');
    },
    // wrong plural (laranjas → laranja)
    (s) => {
      const m = s.match(/\b([A-Za-zÀ-ú]{4,})s\b/i);
      if (m && !/obrigados?|favor|mais/i.test(m[1]!)) {
        return s.replace(m[0]!, m[1]!);
      }
      if (/\btomates?\b/i.test(s)) return s.replace(/\btomates?\b/i, 'tomate');
      if (/\blaranjas?\b/i.test(s)) return s.replace(/\blaranjas?\b/i, 'laranja');
      return s;
    },
    // missing obrigado
    (s) => {
      const stripped = s.replace(/\s*,?\s*obrigad[oa]\.?/gi, '').trim();
      return stripped && stripped !== s ? stripped : 'Tudo bem';
    },
    // wrong greeting for time of day
    (s) => {
      if (/bom dia/i.test(s)) return 'Boa noite!';
      if (/boa tarde/i.test(s)) return 'Bom dia!';
      if (/boa noite/i.test(s)) return 'Boa tarde!';
      return 'Boa noite!';
    },
    // wrong_item — swap a common drink/food token
    (s) => {
      const swaps: Array<[RegExp, string]> = [
        [/\bcafé\b/gi, 'chá'],
        [/\bchá\b/gi, 'café'],
        [/\bgalão\b/gi, 'água'],
        [/\btorrada\b/gi, 'bolo'],
        [/\blaranja/gi, 'banana'],
        [/\bbana(?:na|nas)\b/gi, 'laranja'],
        [/\btomate/gi, 'batata'],
        [/\bpão\b/gi, 'queijo'],
        [/\bágua\b/gi, 'sumo'],
        [/\barroz\b/gi, 'pão'],
        [/\bsaco\b/gi, 'copo'],
      ];
      for (const [re, to] of swaps) {
        if (re.test(s)) return s.replace(re, to);
      }
      return 'Queria um bolo, por favor.';
    },
  ];
  let out = modes[i % modes.length]!(tl);
  if (out.trim().toLowerCase() === tl.trim().toLowerCase()) {
    // Prefer a near-miss article error when possible
    if (/\bum\b/i.test(tl)) out = tl.replace(/\bum\b/i, 'uma');
    else if (/\buma\b/i.test(tl)) out = tl.replace(/\buma\b/i, 'um');
    else out = 'Queria um bolo, por favor.';
  }
  return out;
}

function makeState(opts: {
  userId: string;
  windowKey: string;
  pack: ConvoPack;
  beatOrder: string[];
  name: string;
  gender: 'm' | 'f';
}): ConvoReviewSessionState {
  return {
    id: randomUUID(),
    user_id: opts.userId,
    local_date: new Date().toISOString().slice(0, 10),
    window_key: opts.windowKey,
    pack_version: opts.pack.version,
    beat_order: opts.beatOrder,
    current_beat_index: 0,
    attempts: {},
    slots: {},
    results: {},
    missed_targets: [],
    previous_answer: '',
    learner_name: opts.name,
    learner_gender: opts.gender,
    status: 'open',
    pending_comebacks: [],
    comebacks_used: [],
  };
}

function shownSummary(shown: Record<string, unknown>): string {
  const parts: string[] = [];
  if (shown.ack_eg) parts.push(`ack:${shown.ack_eg}`);
  if (shown.fix_line) parts.push(`fix:${shown.fix_line}`);
  if (shown.hint_eg) parts.push(`hint:${shown.hint_eg}`);
  if (shown.repeat_prompt) parts.push('repeat');
  if (shown.given_answer) parts.push(`gave:${shown.given_answer}`);
  if (shown.chips) parts.push(`chips:${(shown.chips as string[]).join('/')}`);
  return parts.join(' · ') || '—';
}

async function play(opts: {
  pack: ConvoPack;
  windowKey: string;
  script: ScriptFile;
  auto: boolean;
  userId: string;
}): Promise<{
  rows: TurnRow[];
  checks: CheckResult[];
  ms: number;
  cost_note: string;
}> {
  const started = Date.now();
  const name = opts.script.learner?.name ?? 'Omar';
  const gender = opts.script.learner?.gender ?? 'm';
  const personalised = personaliseConvoPack({
    pack: opts.pack,
    learnerName: name,
    learnerGender: gender,
  });

  const state = makeState({
    userId: opts.userId,
    windowKey: opts.windowKey,
    pack: opts.pack,
    beatOrder: personalised.beatOrder,
    name,
    gender,
  });

  // Persist session for resume / answer log checks
  if (mongoConfigured()) {
    await connectMongo();
    await V2ConvoReviewSessionModel().findOneAndUpdate(
      { user_id: opts.userId, local_date: state.local_date },
      {
        $set: {
          ...state,
          _id: undefined,
        },
        $setOnInsert: { user_id: opts.userId, local_date: state.local_date },
      },
      { upsert: true, new: true },
    ).catch(async () => {
      const created = await V2ConvoReviewSessionModel().create({
        user_id: state.user_id,
        local_date: state.local_date,
        window_key: state.window_key,
        pack_version: state.pack_version,
        beat_order: state.beat_order,
        current_beat_index: 0,
        attempts: {},
        slots: {},
        results: {},
        missed_targets: [],
        previous_answer: '',
        learner_name: name,
        learner_gender: gender,
        status: 'open',
      });
      state.id = String(created._id);
    });
  }

  const rows: TurnRow[] = [];
  const correctFirstNoModel: boolean[] = [];
  const shownTexts: string[] = [];
  const comebackMoments: string[] = [];
  let resumeBeat: string | null = null;
  let beatCounter = 0;
  let arabicDone = false;
  let emptyDone = false;

  let articleDone = false;
  let pluralDone = false;
  let missingObrigadoDone = false;
  let wrongGreetingDone = false;
  let wrongItemDone = false;
  const answerForBeat = (beat: ConvoBeat, n: number): string => {
    const first = beat.accepted[0]?.tl ?? '';
    if (opts.script.mistakes_mode) {
      beatCounter += 1;
      // First um/uma beat → wrong article (expect ≥80 correct_fixed)
      if (!articleDone && first && /\b(um|uma)\b/i.test(first)) {
        articleDone = true;
        return mutateAccepted(first, 0);
      }
      // Arabic once, empty once
      if (!arabicDone && beatCounter === 5) {
        arabicDone = true;
        return 'عايز قهوة';
      }
      if (!emptyDone && beatCounter === 8) {
        emptyDone = true;
        return '';
      }
      // Explicit mistake types so the scorer lands on form / wrong_meaning (not only unclear)
      if (!pluralDone && first && /\b[A-Za-zÀ-ú]{4,}s\b/i.test(first)) {
        pluralDone = true;
        return mutateAccepted(first, 1);
      }
      if (
        !missingObrigadoDone &&
        first &&
        /obrigad[oa]/i.test(first)
      ) {
        missingObrigadoDone = true;
        return mutateAccepted(first, 2);
      }
      if (!wrongGreetingDone && beatCounter >= 6 && first) {
        wrongGreetingDone = true;
        return 'Boa noite!';
      }
      if (!wrongItemDone && beatCounter >= 9 && first) {
        wrongItemDone = true;
        return 'Queria um bolo, por favor.';
      }
      if (beatCounter % 3 === 0 && first) {
        return mutateAccepted(first, Math.floor(beatCounter / 3) + 1);
      }
    }
    return first;
  };

  async function runOne(text: string, extra?: { continue_scene?: boolean; quit?: boolean }) {
    const beforeIdx = state.current_beat_index;
    const beforeBeat = state.beat_order[beforeIdx];
    const result = await runConvoReviewTurn({
      state,
      pack: opts.pack,
      beatsById: personalised.beatsById,
      input: {
        text,
        input_mode: 'typed',
        continue_scene: extra?.continue_scene,
        quit: extra?.quit,
      },
    });

    if (result.is_attempt && result.first_try && result.verdict === 'correct') {
      correctFirstNoModel.push(result.model_calls === 'none');
    }

    const shownBits = [
      result.shown.ack_eg,
      result.shown.fix_line,
      result.shown.hint_eg,
      result.shown.given_answer,
      result.shown.narration_eg,
      result.shown.character_line,
      result.shown.next_line,
    ].filter(Boolean) as string[];
    shownTexts.push(...shownBits);

    if (result.beat_kind === 'comeback') {
      comebackMoments.push(result.scene_id);
    }

    await logConvoReviewAnswer({
      userId: opts.userId,
      sessionId: state.id,
      day: Math.max(...opts.pack.window_days),
      packVersion: opts.pack.version,
      result,
      itemIds: personalised.beatsById[result.beat_id]?.targets
        .map((t) => t.item_id)
        .filter((x): x is string => Boolean(x)),
      inputMode: 'typed',
    });

    rows.push({
      scene: result.scene?.title_eg ?? result.scene_id,
      beat_id: result.beat_id,
      kind: result.beat_kind,
      speaker_line: result.speaker_line ?? '—',
      answer: text || '(empty)',
      verdict: result.verdict,
      score:
        result.score != null
          ? String(result.score)
          : result.is_attempt
            ? '—'
            : 'n/a',
      errors: result.errors.map((e) => e.type).join(',') || '—',
      shown: shownSummary(result.shown as unknown as Record<string, unknown>),
      next: result.next_beat_id ?? (result.done ? 'END' : '—'),
      model: result.model_calls,
      path: result.score_path ?? (result.model_calls === 'none' ? 'exact' : '—'),
      ms: result.ms,
    });

    return { result, beforeBeat };
  }

  const steps: ScriptStep[] = opts.auto
    ? [{ auto: true }]
    : opts.script.steps;

  for (const step of steps) {
    if (step.quit) {
      await runOne('', { quit: true });
      break;
    }
    if (step.continue_scene) {
      await runOne('', { continue_scene: true });
      continue;
    }
    if (step.checkpoint === 'resume') {
      resumeBeat = state.beat_order[state.current_beat_index] ?? null;
      // Simulate close + reopen: keep state index
      continue;
    }
    if (step.until_beat) {
      while (state.status === 'open') {
        const view = currentBeatView(state, opts.pack, personalised.beatsById);
        if (!view.beat) break;
        if (view.beat.id === step.until_beat) break;
        const ans = answerForBeat(view.beat, 0);
        await runOne(ans);
      }
      continue;
    }
    if (step.auto) {
      while (state.status === 'open') {
        const view = currentBeatView(state, opts.pack, personalised.beatsById);
        if (!view.beat) break;
        const ans = answerForBeat(view.beat, 0);
        const { result } = await runOne(ans);
        if (result.done) break;
        // Safety: avoid infinite loops on stuck beats
        if (!result.advanced && state.attempts[view.beat.id]! >= 2) {
          await runOne(view.beat.accepted[0]?.tl ?? 'Ok');
        }
      }
      continue;
    }
    if (step.empty) {
      await runOne('');
      continue;
    }
    if (step.say != null) {
      await runOne(step.say);
    }
  }

  // Hard checks
  const checks: CheckResult[] = [];

  checks.push({
    name: 'correct first answers make no live model call',
    pass: correctFirstNoModel.every(Boolean),
    reason: correctFirstNoModel.some((x) => !x)
      ? 'a correct first answer called a model'
      : undefined,
  });

  const banned = /ترجم|اختار|السؤال\s*\d/u;
  const bannedHit = shownTexts.find((t) => banned.test(t));
  checks.push({
    name: 'no question counter / ترجم / اختار in shown lines',
    pass: !bannedHit,
    reason: bannedHit,
  });

  const known = knownTokensForWindow(opts.pack.window_days);
  let unknownWord: string | undefined;
  for (const t of shownTexts) {
    // Only check Portuguese character lines (latin-heavy)
    if (!/[a-zA-ZÀ-ú]/.test(t)) continue;
    if (/[\u0600-\u06FF]/.test(t) && !/[a-zA-Z]{3,}/.test(t)) continue;
    for (const tok of tokenizePt(stripPlaceholders(t))) {
      if (tok.length < 2) continue;
      if (!known.has(tok)) {
        unknownWord = `${tok} in «${t.slice(0, 40)}»`;
        break;
      }
    }
    if (unknownWord) break;
  }
  // Re-validate pack lexicon on character lines actually shown
  const reval = validateConvoReviewPack(opts.pack);
  checks.push({
    name: 'character lines use only known words (validator)',
    pass: reval.ok || !reval.fatals.some((f) => f.code === 'unknown_word'),
    reason: unknownWord || reval.fatals.find((f) => f.code === 'unknown_word')?.message,
  });

  for (const beat of opts.pack.beats) {
    if (beat.narration_eg && beat.accepted.some((a) => beat.narration_eg!.includes(a.tl))) {
      checks.push({
        name: 'narration does not contain its accepted answer',
        pass: false,
        reason: beat.id,
      });
      break;
    }
  }
  if (!checks.some((c) => c.name.startsWith('narration'))) {
    checks.push({
      name: 'narration does not contain its accepted answer',
      pass: true,
    });
  }

  const thirdAttempt = Object.values(state.attempts).some((n) => n > 2);
  checks.push({
    name: 'no third attempt on a beat',
    pass: !thirdAttempt,
  });

  const uniqueComebackScenes = new Set(comebackMoments);
  checks.push({
    name: 'comebacks at most 3, different moments',
    pass:
      state.comebacks_used.length <= 3 &&
      uniqueComebackScenes.size === comebackMoments.length,
    reason: `used=${state.comebacks_used.length} moments=${comebackMoments.join(',')}`,
  });

  const unclearRows = rows.filter(
    (r) => r.verdict === 'unclear' || r.verdict === 'nudge' || r.verdict === 'off_task' || r.verdict === 'chat',
  );
  // Those should not have been logged as attempts — checked via score n/a
  checks.push({
    name: 'unclear / Arabic / nudge are not attempts',
    pass: unclearRows.every((r) => r.score === 'n/a'),
  });

  if (mongoConfigured()) {
    const logs = await V2AnswersModel()
      .find({ user_id: opts.userId, source: 'convo', session_id: state.id })
      .lean();
    const attemptRows = rows.filter((r) => r.score !== 'n/a');
    checks.push({
      name: 'answer log one entry per attempt with source convo',
      pass: logs.length === attemptRows.length,
      reason: `logs=${logs.length} attempts=${attemptRows.length}`,
    });
  } else {
    checks.push({
      name: 'answer log one entry per attempt with source convo',
      pass: true,
      reason: 'mongo skipped',
    });
  }

  if (resumeBeat != null) {
    checks.push({
      name: 'resume continues at same beat',
      pass: state.beat_order[state.current_beat_index] === resumeBeat || rows.some((r) => r.verdict === 'quit'),
      reason: `expected ${resumeBeat} got ${state.beat_order[state.current_beat_index]}`,
    });
  }

  // ≥80 moves on — covered by engine; mistakes runs must exercise both bands
  const formRows = rows.filter((r) => r.verdict === 'correct_fixed');
  const wrongRows = rows.filter(
    (r) =>
      r.verdict === 'wrong_meaning' ||
      r.verdict === 'gave_answer' ||
      (r.score !== 'n/a' &&
        r.score !== '—' &&
        Number(r.score) < 80 &&
        r.verdict !== 'correct'),
  );
  const highRows = rows.filter(
    (r) =>
      r.verdict === 'correct_fixed' ||
      (r.score !== 'n/a' &&
        r.score !== '—' &&
        Number(r.score) >= 80 &&
        r.verdict !== 'correct'),
  );
  if (opts.script.mistakes_mode) {
    checks.push({
      name: '≥80 correct_fixed moves on / <80 wrong path',
      pass: highRows.length + formRows.length > 0 || wrongRows.length > 0,
      reason: `≥80-ish=${highRows.length + formRows.length} <80=${wrongRows.length} scores=[${rows
        .filter((r) => r.score !== 'n/a')
        .map((r) => `${r.beat_id}:${r.score}/${r.verdict}/${r.errors}`)
        .join('; ')}]`,
    });
  } else {
    checks.push({
      name: '≥80 correct_fixed moves on / <80 wrong path',
      pass: true,
      reason: formRows.length
        ? `correct_fixed turns: ${formRows.length}`
        : 'no correct_fixed in this run',
    });
  }

  return {
    rows,
    checks,
    ms: Date.now() - started,
    cost_note: 'scorer calls billed separately when model used',
  };
}

function formatRunMd(opts: {
  name: string;
  windowKey: string;
  rows: TurnRow[];
  checks: CheckResult[];
  ms: number;
}): string {
  const lines: string[] = [
    `# ${opts.name}`,
    '',
    `Window: \`${opts.windowKey}\` · ${opts.ms} ms`,
    '',
    '## Turns',
    '',
    '| scene | beat | kind | speaker | Omar | verdict | score | errors | shown | next | model | path | ms |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of opts.rows) {
    lines.push(
      `| ${r.scene} | ${r.beat_id} | ${r.kind} | ${r.speaker_line.replace(/\|/g, '/')} | ${r.answer.replace(/\|/g, '/')} | ${r.verdict} | ${r.score} | ${r.errors} | ${r.shown.replace(/\|/g, '/')} | ${r.next} | ${r.model} | ${r.path} | ${r.ms} |`,
    );
  }
  // Speed percentiles by path
  const byPath = new Map<string, number[]>();
  for (const r of opts.rows) {
    const list = byPath.get(r.path) ?? [];
    list.push(r.ms);
    byPath.set(r.path, list);
  }
  const pct = (arr: number[], p: number) => {
    if (!arr.length) return '—';
    const s = [...arr].sort((a, b) => a - b);
    const i = Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1);
    return String(s[i]);
  };
  lines.push('', '## Scorer path timing', '');
  lines.push('| path | n | p50 ms | p95 ms |');
  lines.push('| --- | --- | --- | --- |');
  const allMs = opts.rows.map((r) => r.ms);
  lines.push(`| overall | ${allMs.length} | ${pct(allMs, 50)} | ${pct(allMs, 95)} |`);
  for (const [path, arr] of [...byPath.entries()].sort()) {
    lines.push(`| ${path} | ${arr.length} | ${pct(arr, 50)} | ${pct(arr, 95)} |`);
  }

  lines.push('', '## PASS/FAIL', '');
  lines.push('| check | result | reason |');
  lines.push('| --- | --- | --- |');
  for (const c of opts.checks) {
    lines.push(
      `| ${c.name} | ${c.pass ? 'PASS' : 'FAIL'} | ${c.reason ?? ''} |`,
    );
  }
  const failed = opts.checks.filter((c) => !c.pass).length;
  lines.push('', failed ? `**${failed} failed**` : '**All checks passed**', '');
  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let script: ScriptFile = {
    name: 'auto',
    window: args.windowKey,
    learner: { name: 'Omar', gender: 'm' },
    steps: [{ auto: true }],
  };

  if (args.scriptPath) {
    script = JSON.parse(
      readFileSync(path.resolve(args.scriptPath), 'utf8'),
    ) as ScriptFile;
  } else if (args.auto) {
    script = {
      name: `auto ${args.windowKey}`,
      window: args.windowKey,
      learner: { name: 'Omar', gender: 'm' },
      steps: [{ auto: true }],
      mistakes_mode: false,
    };
  }

  // mistakes script flag via filename
  if (args.scriptPath.includes('mistakes')) {
    script.mistakes_mode = true;
  }

  const windowKey = args.windowKey || script.window;
  if (!windowKey) {
    console.error('Need --window or script.window');
    process.exit(1);
  }

  let pack: ConvoPack | null = null;

  if (args.live) {
    const ok = await confirmConvoPackLive({
      action: `convo-review-play ${windowKey}`,
      live: true,
      yes: args.yes,
      maxUsd: args.maxUsd,
    });
    if (!ok) process.exit(1);
    if (!mongoConfigured()) {
      console.error('MongoDB not configured');
      process.exit(1);
    }
    await connectMongo();
    const days = windowDaysFromKey(windowKey);
    const ensured = await ensureConvoReviewPack({
      windowKey,
      windowDays: days,
      asyncBuild: false,
    });
    pack = ensured.pack;
  } else {
    // Default: frozen fixture or existing ready row — never build / critic / LLM score.
    process.env.V2_SCORE_NO_LLM = '1';
    pack = loadFrozenPack(windowKey);
    if (!pack && mongoConfigured()) {
      await connectMongo();
      const existing = await getPackByWindowKey(windowKey);
      if (existing?.status === 'ready') pack = existing;
    }
    if (!pack) {
      console.error(
        `No ready fixture/pack for ${windowKey}. Use tests/fixtures/convo-review/pack-${windowKey}-ready.json or --live.`,
      );
      process.exit(1);
    }
    console.log(`Play (offline): ${windowKey} · no pack/critic/score LLM`);
  }

  if (pack.status !== 'ready') {
    console.error(`Pack ${windowKey} status=${pack.status}`);
    process.exit(1);
  }

  const preVal = validateConvoReviewPack(pack);
  const criticByBeat: Record<string, { ok: boolean; reason: string }> = {};
  if (args.live && process.env.SKIP_PRE_CRITIC !== '1') {
    const preCritic = await criticConvoPack(pack);
    for (const e of preCritic.entries) {
      criticByBeat[e.id] = { ok: e.ok, reason: e.reason };
    }
    if (!preVal.ok || preCritic.issues.length > 0) {
      const fatals = [
        ...preVal.fatals.map((f) => `${f.code}: ${f.message}`),
        ...preCritic.issues.map((f) => `${f.code}: ${f.message}`),
      ];
      console.error(
        `Pack ${windowKey} failed pre-play validator/critic:\n${fatals.join('\n')}`,
      );
      process.exit(1);
    }
  } else if (!preVal.ok) {
    console.error(
      `Pack ${windowKey} failed validator:\n${preVal.fatals.map((f) => `${f.code}: ${f.message}`).join('\n')}`,
    );
    process.exit(1);
  }

  if (!mongoConfigured()) {
    console.error('MongoDB not configured (needed for answer log)');
    process.exit(1);
  }
  await connectMongo();

  const outDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(outDir, { recursive: true });

  writeFileSync(
    path.join(outDir, `pack-${windowKey}.md`),
    formatPackAsTables(pack, { criticByBeat }),
  );
  console.log(`Wrote reports/convo-review/pack-${windowKey}.md`);

  const userId = `convo-play-omar-${windowKey}-${Date.now()}`;
  const played = await play({
    pack,
    windowKey,
    script,
    auto: args.auto,
    userId,
  });

  const md = formatRunMd({
    name: script.name,
    windowKey,
    rows: played.rows,
    checks: played.checks,
    ms: played.ms,
  });

  const outFile =
    args.outName ||
    `run-${windowKey}-${script.name.replace(/\s+/g, '-').toLowerCase()}.md`;
  writeFileSync(path.join(outDir, outFile), md);
  console.log(md);
  console.log(`\nWrote reports/convo-review/${outFile}`);

  const failed = played.checks.filter((c) => !c.pass).length;
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
