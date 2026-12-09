/**
 * Read-only: re-plan question slots from the stored lesson + day spec.
 * No model calls, no DB writes.
 *
 * Usage: npx tsx scripts/v2/dry-run-plan-slots.ts 8 9 39
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import type { Item } from '@/lib/v2/content/items';
import { buildLessonBrief } from '@/lib/v2/generation/lesson/brief';
import { getDaySpec } from '@/lib/v2/generation/lesson/daySpec';
import { fillPatternsInBank } from '@/lib/v2/generation/lesson/patternFill';
import {
  coveredCountFor,
  planQuestionSlots,
} from '@/lib/v2/generation/lesson/questionSlots';
import { getLatestLesson } from '@/lib/v2/generation/lesson/save';
import type { OutlineResult } from '@/lib/v2/generation/lesson/stages/types';

function loadEnv(name: string) {
  const p = resolve(process.cwd(), name);
  if (!existsSync(p)) return;
  for (const raw of readFileSync(p, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (!k || process.env[k] !== undefined) continue;
    let v = line.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

loadEnv('.env.local');
loadEnv('.env');

function minimalOutline(
  items: Item[],
  pages: Array<{ preset?: string; introduces?: string[] }>,
  patternIds: string[],
): OutlineResult {
  const introduces =
    pages.find((p) => p.preset === 'vocab_flow')?.introduces ??
    items
      .filter((i) => i.type !== 'pattern')
      .map((i) => i.id);
  return {
    items: items.map((i) => ({
      type: i.type,
      id: i.id,
      tl: 'tl' in i && typeof i.tl === 'string' ? i.tl : '',
    })) as OutlineResult['items'],
    pages: (pages.length
      ? pages
      : [
          { preset: 'story' },
          { preset: 'vocab_flow', introduces },
          { preset: 'pattern', introduces: patternIds },
        ]
    ).map((p, i) => ({
      index: i,
      page_id: `p${i}_${p.preset ?? 'free'}`,
      preset: p.preset ?? 'free',
      mode: p.preset === 'story' ? 'story' : 'static',
      ...(p.preset === 'story' ? { role: 'intro' as const } : {}),
      title: '',
      purpose: '',
      introduces: p.introduces ?? (p.preset === 'pattern' ? patternIds : []),
      assumes: [],
      handoff: '',
    })),
  };
}

async function dryRunDay(day: number) {
  const spec = getDaySpec('pt-PT', day);
  const brief = buildLessonBrief(spec);
  const lesson = await getLatestLesson(day);
  if (!lesson?.data) {
    return { day, error: 'no stored lesson' };
  }
  const storedItems = (lesson.data.items as Item[]) ?? [];
  const storedPages =
    (lesson.data.pages as Array<{ preset?: string; introduces?: string[] }>) ??
    [];
  const storedOutline = (lesson.data as { outline?: OutlineResult }).outline;

  // Re-apply authored examples_tl so grammar picks match the spec even if
  // the stored bank was generated before that cutover.
  const bank = fillPatternsInBank(storedItems, {
    coreItems: brief.core_items,
  });
  const patternIds = brief.core_items
    .filter((c) => c.kind === 'pattern')
    .map((c) => c.id);
  const outline =
    storedOutline?.pages?.length
      ? { ...storedOutline, items: bank as OutlineResult['items'] }
      : minimalOutline(bank, storedPages, patternIds);

  const { slots, warnings } = planQuestionSlots({
    outline,
    items: bank,
    priorityIds: brief.core_items.map((c) => c.id),
    coreItems: brief.core_items,
    targetCount: brief.questions_count,
    grammarFocusId: brief.grammar_id ?? undefined,
  });

  const testableCore = brief.core_items.filter(
    (c) => c.kind !== 'pattern' && c.kind !== 'number_set',
  );
  const untested_core_ids = testableCore
    .map((c) => c.id)
    .filter((id) => coveredCountFor(slots, id, bank) < 1);
  const untested_essential_ids = untested_core_ids.filter((id) =>
    brief.core_items.some(
      (c) => c.id === id && c.priority === 'essential',
    ),
  );

  return {
    day,
    version: lesson.version,
    targetCount: brief.questions_count,
    planned: slots.length,
    warnings,
    slots: slots.map((s) => `${s.type}:${s.tests}`),
    untested_core_ids,
    untested_essential_ids,
  };
}

async function main() {
  const days = process.argv
    .slice(2)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  const list = days.length ? days : [8, 9, 39];
  if (!mongoConfigured()) throw new Error('Mongo not configured');
  await connectMongo();

  const rows = [];
  for (const day of list) rows.push(await dryRunDay(day));
  console.log(JSON.stringify({ days: rows }, null, 2));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
