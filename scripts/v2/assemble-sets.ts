/**
 * Code-only re-assemble of set days: hydrate sets + rebuild set questions.
 * No model calls. Usage: npx tsx scripts/v2/assemble-sets.ts [day...]
 * Default days: 8 35 42
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnvFile(name: string) {
  const path = resolve(process.cwd(), name);
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const DAYS = (process.argv.slice(2).map(Number).filter((n) => n > 0).length
  ? process.argv.slice(2).map(Number).filter((n) => n > 0)
  : [8, 35, 42]) as number[];

async function assembleDay(DAY: number) {
  const { getCoreItemsDay } = await import(
    '@/lib/v2/generation/lesson/coreItems'
  );
  const { runAssembleJob } = await import(
    '@/lib/v2/generation/lesson/jobs/runAssemble'
  );
  const { getLatestLesson, updateDraft } = await import(
    '@/lib/v2/generation/lesson/save'
  );
  const { publishLesson } = await import(
    '@/lib/v2/generation/lesson/publish'
  );
  const { chatCharacterFromSpec, getDaySpec } = await import(
    '@/lib/v2/generation/lesson/daySpec'
  );
  const { isSetQuestionType } = await import(
    '@/lib/v2/generation/lesson/setQuestions'
  );
  type OutlineResult =
    import('@/lib/v2/generation/lesson/stages/types').OutlineResult;

  const lesson = await getLatestLesson(DAY);
  if (!lesson?.data) {
    console.warn(`No stored lesson for day ${DAY} — skip`);
    return;
  }

  const items = [...(lesson.data.items ?? [])];
  const questions = [...(lesson.data.questions ?? [])];
  const coreDay = getCoreItemsDay(DAY);
  const spec = getDaySpec('pt-PT', DAY);

  const draftOutline =
    (lesson.meta?.outline as OutlineResult | undefined) ??
    ({
      lesson: lesson.data.lesson,
      items,
      pages: lesson.data.pages
        .filter((p) => p.role !== 'test')
        .map((p, index) => ({
          index,
          page_id: p.id,
          preset: p.preset,
          role: p.role,
          introduces: [],
          assumes: [],
          purpose: 'sets-fix',
          handoff: '',
          title: p.id,
          mode: p.mode,
        })),
    } as OutlineResult);

  const outlineForAssemble = {
    ...draftOutline,
    items,
    lesson: {
      ...draftOutline.lesson,
      ...(lesson.data.lesson.story_id
        ? { story_id: lesson.data.lesson.story_id }
        : {}),
    },
  };

  const pagesIn = lesson.data.pages.filter((p) => p.role !== 'test');

  const assemble = runAssembleJob({
    day: DAY,
    targetLang: lesson.target_lang,
    outline: outlineForAssemble,
    items,
    pages: pagesIn,
    questions,
    micro: lesson.data.micro,
    speak_prompts: lesson.data.speak_prompts,
    coreIds: coreDay.core_items.map((c) => c.id),
    coreItems: coreDay.core_items,
    recycleIds: coreDay.recycle_ids,
    chatCharacter: chatCharacterFromSpec(spec),
    storyId: lesson.data.lesson.story_id,
    flow: spec.flow,
    expectedPages: spec.pages,
    maxQuestions: spec.questions?.count ?? null,
  });

  const setQs = assemble.pack.questions.filter((q) =>
    isSetQuestionType(String(q.type)),
  );
  const sets = assemble.pack.items.filter((i) => i.type === 'set');
  const wordCards = assemble.pack.items.filter(
    (i) =>
      i.type === 'word' &&
      (i.id.startsWith('word.') || /^set\.[^.]+\./.test(i.id)) &&
      sets.some(
        (s) =>
          s.set_type === 'words' &&
          s.values.some((v) => v.id === i.id),
      ),
  );
  console.log(
    `Day ${DAY}: ${sets.length} sets, ${setQs.length} set Qs, ${wordCards.length} value cards`,
  );
  for (const s of sets) {
    const teach = (s as { teach_eg?: string[] }).teach_eg;
    console.log(
      `  ${s.id} (${s.set_type}): values=${s.values.length} teach_eg=${teach?.length ?? 0}`,
    );
  }
  for (const q of setQs.slice(0, 8)) {
    console.log(`  Q ${q.id} type=${q.type} tests=${JSON.stringify(q.tests)}`);
  }

  const hardOnly = assemble.issues.filter((i) => i.severity === 'error');
  await updateDraft({
    day: DAY,
    version: lesson.version,
    pack: {
      ...assemble.pack,
      outline: outlineForAssemble,
    } as typeof assemble.pack & { outline: OutlineResult },
    meta: {
      flagged: hardOnly.length > 0,
      issues: [...hardOnly, ...assemble.warnings],
      text_ready: true,
      outline: outlineForAssemble,
    },
    mergeMeta: true,
  });

  const after = await getLatestLesson(DAY);
  if (!after) {
    console.error('Lost lesson after update day', DAY);
    return;
  }

  const pub = await publishLesson({
    day: DAY,
    version: after.version,
    force: true,
  });
  console.log('Published day', DAY, pub.lesson?.version, pub.lesson?.status);
}

async function main() {
  for (const day of DAYS) {
    await assembleDay(day);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
