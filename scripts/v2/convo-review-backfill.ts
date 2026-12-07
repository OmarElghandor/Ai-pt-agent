/**
 * Backfill conversation-review packs for every window from day 2 → newest lesson.
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/v2/convo-review-backfill.ts --dry-run
 *   npx tsx --env-file=.env scripts/v2/convo-review-backfill.ts --live --max-usd 2 --yes
 *   npx tsx --env-file=.env scripts/v2/convo-review-backfill.ts --live --max-usd 1.5 --window 6,5,4
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { listPublishedLessonSummaries } from '@/lib/v2/content/getPublishedLesson';
import { ensureConvoReviewPack } from '@/lib/v2/convoReview/ensurePack';
import { confirmConvoPackLive } from '@/lib/v2/convoReview/liveConfirm';
import {
  getConvoPackRunSpendUsd,
  ConvoPackSpendCapError,
} from '@/lib/v2/convoReview/packModel';
import {
  ensureConvoReviewPackIndexes,
  getPackByWindowKey,
  saveReadyPack,
} from '@/lib/v2/convoReview/packStore';
import { SEED_PACKS, seedPackByWindowKey } from '@/lib/v2/convoReview/seedPacks';
import {
  convoReviewWindow,
  isSeedWindowKey,
  windowKeyFromDays,
} from '@/lib/v2/convoReview/windowKey';
import { PHASE1_STORY_DAYS } from '@/lib/v2/practice/window';

function parseArgs(argv: string[]) {
  let dryRun = false;
  let force = false;
  let live = false;
  let yes = false;
  let only: number[] | null = null;
  let concurrency = 4;
  let maxUsd: number | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--dry-run') dryRun = true;
    else if (a === '--force') force = true;
    else if (a === '--live') live = true;
    else if (a === '--yes' || a === '-y') yes = true;
    else if (a === '--concurrency') {
      concurrency = Math.max(1, Number(argv[++i] ?? 4) || 4);
    } else if (a === '--max-usd') {
      const n = Number(argv[++i] ?? '');
      maxUsd = Number.isFinite(n) ? n : null;
    } else if (a === '--window') {
      const raw = argv[++i] ?? '';
      only = raw
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n >= 1);
    }
  }
  return { dryRun, force, live, yes, only, concurrency, maxUsd };
}

function allWindowsUpTo(maxDay: number): Array<{ days: number[]; key: string }> {
  const out: Array<{ days: number[]; key: string }> = [];
  const seen = new Set<string>();
  for (let currentDay = 2; currentDay <= maxDay + 1; currentDay++) {
    const completedDays = Array.from({ length: currentDay - 1 }, (_, i) => i + 1);
    const win = convoReviewWindow({
      currentDay,
      completedDays,
      storyDays: PHASE1_STORY_DAYS,
    });
    if (!win.key || seen.has(win.key)) continue;
    seen.add(win.key);
    out.push({ days: win.days, key: win.key });
  }
  return out;
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
  shouldStop?: () => boolean,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      if (shouldStop?.()) return;
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}

type Row = {
  key: string;
  status: string;
  turns: number;
  scenes: number;
  firstTry: string;
  cost: string;
  ms: string;
  beatRepair: string;
};

async function main() {
  const { dryRun, force, live, yes, only, concurrency, maxUsd } = parseArgs(
    process.argv.slice(2),
  );
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();
  await ensureConvoReviewPackIndexes();

  process.env.V2_CONVO_PACK_MODEL =
    process.env.V2_CONVO_PACK_MODEL?.trim() || 'anthropic:claude-sonnet-5-5';
  process.env.V2_CONVO_CRITIC_MODEL =
    process.env.V2_CONVO_CRITIC_MODEL?.trim() ||
    'openai-compatible:Qwen/Qwen3.8-Max';
  process.env.V2_CONVO_REPAIR_MODEL =
    process.env.V2_CONVO_REPAIR_MODEL?.trim() ||
    'openai-compatible:Qwen/Qwen3.8-Max';

  if (!dryRun) {
    const ok = await confirmConvoPackLive({
      action: 'convo-review-backfill',
      live,
      yes,
      maxUsd,
      requireMaxUsd: true,
    });
    if (!ok) process.exit(1);
  }

  const seedRows: Row[] = [];
  for (const seed of SEED_PACKS) {
    const existing = await getPackByWindowKey(seed.window_key);
    if (!existing || existing.status !== 'ready' || force) {
      if (!dryRun) await saveReadyPack(seed, { force });
      seedRows.push({
        key: seed.window_key,
        status: 'seed',
        turns: seed.beats.length,
        scenes: seed.scenes.length,
        firstTry: '—',
        cost: '—',
        ms: '—',
        beatRepair: '—',
      });
    } else {
      seedRows.push({
        key: seed.window_key,
        status: 'existing',
        turns: existing.beats.length,
        scenes: existing.scenes.length,
        firstTry: '—',
        cost: '—',
        ms: '—',
        beatRepair: '—',
      });
    }
  }

  let windows: Array<{ days: number[]; key: string }>;
  if (only?.length) {
    windows = [{ days: only, key: windowKeyFromDays(only) }];
  } else {
    const published = await listPublishedLessonSummaries('pt-PT');
    const maxDay = published.reduce((m, p) => Math.max(m, p.day), 3);
    windows = allWindowsUpTo(maxDay);
  }

  const work = windows.filter((w) => !(isSeedWindowKey(w.key) && !force));
  let stopPool = false;

  const rows = await mapPool(
    work,
    dryRun ? 1 : concurrency,
    async (w) => {
      if (dryRun) {
        const existing = await getPackByWindowKey(w.key);
        const status = existing?.status ?? 'missing';
        return {
          key: w.key,
          status: `${status} (dry-run)`,
          turns: existing?.beats.length ?? 0,
          scenes: existing?.scenes.length ?? 0,
          firstTry: '—',
          cost: '—',
          ms: '—',
          beatRepair: '—',
        } satisfies Row;
      }

      if (stopPool) {
        return {
          key: w.key,
          status: 'skipped-cap',
          turns: 0,
          scenes: 0,
          firstTry: '—',
          cost: '—',
          ms: '—',
          beatRepair: '—',
        } satisfies Row;
      }

      const existing = await getPackByWindowKey(w.key);
      if (existing?.status === 'ready' && !force) {
        return {
          key: w.key,
          status: 'existing',
          turns: existing.beats.length,
          scenes: existing.scenes.length,
          firstTry: '—',
          cost: '—',
          ms: '—',
          beatRepair: '—',
        } satisfies Row;
      }

      if (seedPackByWindowKey(w.key) && !force) {
        return {
          key: w.key,
          status: 'seed-skip',
          turns: 0,
          scenes: 0,
          firstTry: '—',
          cost: '—',
          ms: '—',
          beatRepair: '—',
        } satisfies Row;
      }

      try {
        const result = await ensureConvoReviewPack({
          windowKey: w.key,
          windowDays: w.days,
          force,
          forceSeeds: force,
          asyncBuild: false,
        });

        const build = result.build;
        const cost = build
          ? build.usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0)
          : 0;
        const status =
          result.pack.status === 'ready'
            ? result.built
              ? 'built'
              : 'existing'
            : result.pack.status;
        const firstTry = build?.first_try_fatals?.length
          ? String(build.first_try_fatals.length)
          : '0';
        return {
          key: w.key,
          status,
          turns: result.pack.beats.length,
          scenes: result.pack.scenes.length,
          firstTry,
          cost: cost ? cost.toFixed(4) : '—',
          ms: build?.build_ms != null ? String(build.build_ms) : '—',
          beatRepair: build?.beat_repair ? 'yes' : 'no',
        } satisfies Row;
      } catch (err) {
        if (err instanceof ConvoPackSpendCapError) {
          stopPool = true;
          return {
            key: w.key,
            status: 'spend-cap',
            turns: 0,
            scenes: 0,
            firstTry: '—',
            cost: '—',
            ms: '—',
            beatRepair: '—',
          } satisfies Row;
        }
        throw err;
      }
    },
    () => stopPool,
  );

  const all = [...seedRows, ...rows.filter(Boolean)];
  for (const r of all) {
    console.log(
      `${r.key}\t${r.status}\tturns=${r.turns}\tscenes=${r.scenes}\tfirst_try=${r.firstTry}\t${r.ms}\t${r.cost}\tbeat_repair=${r.beatRepair}`,
    );
  }

  const lines: string[] = [
    '# Convo-review backfill',
    '',
    `Model: pack=\`${process.env.V2_CONVO_PACK_MODEL}\` critic=\`${process.env.V2_CONVO_CRITIC_MODEL}\` repair=\`${process.env.V2_CONVO_REPAIR_MODEL}\` · concurrency=${concurrency} · run_spend=$${getConvoPackRunSpendUsd().toFixed(4)} · max_usd=${maxUsd ?? '—'}`,
    '',
    'window | status | cost | ms | first-try fatals | beat_repair',
    '--- | --- | --- | --- | --- | ---',
    ...all.map(
      (r) =>
        `| ${r.key} | ${r.status} | ${r.cost} | ${r.ms} | ${r.firstTry} | ${r.beatRepair} |`,
    ),
  ];

  const outDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'backfill.md'), lines.join('\n') + '\n');
  console.log(`\nWrote reports/convo-review/backfill.md`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
