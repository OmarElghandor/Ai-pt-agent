/**
 * Read-only lesson-vs-day-spec check.
 * Usage:
 *   npm run check:days
 *   npm run check:day -- 8
 * Never generates, never calls a model, never writes to the DB.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

function parseDays(argv: string[]): number[] | null {
  const nums = argv
    .map((a) => Number(a))
    .filter((n) => Number.isInteger(n) && n > 0);
  return nums.length ? nums : null;
}

async function main() {
  const { mongoConfigured, connectMongo } = await import('../../lib/mongo');
  if (!mongoConfigured()) {
    console.error('MongoDB not configured (set MONGODB_URI)');
    process.exit(1);
  }
  await connectMongo();

  const { getDaySpec } = await import(
    '../../lib/v2/generation/lesson/daySpec'
  );
  const { checkLessonAgainstSpec } = await import(
    '../../lib/v2/generation/lesson/specCheck'
  );
  const { getLatestLesson, listLatestLessons } = await import(
    '../../lib/v2/generation/lesson/save'
  );
  const { getStoryVersion } = await import(
    '../../lib/v2/generation/lesson/storySave'
  );

  const lang = 'pt-PT';
  const wanted = parseDays(process.argv.slice(2));
  const lessons = wanted
    ? (
        await Promise.all(wanted.map((d) => getLatestLesson(d, lang)))
      ).filter((l): l is NonNullable<typeof l> => Boolean(l))
    : await listLatestLessons(lang);

  if (!lessons.length) {
    console.log(wanted ? 'No stored lessons for those days.' : 'No stored lessons.');
    process.exit(0);
  }

  let failed = 0;
  for (const lesson of lessons.sort((a, b) => a.day - b.day)) {
    const day = lesson.day;
    let spec;
    try {
      spec = getDaySpec(lang, day);
    } catch (e) {
      console.log(`day ${day}: no day file (${e instanceof Error ? e.message : e})`);
      failed += 1;
      continue;
    }

    const storyDoc = await getStoryVersion({
      day,
      version: lesson.version,
      targetLang: lang,
    });
    let result;
    try {
      result = checkLessonAgainstSpec(spec, {
        items: lesson.data.items ?? [],
        pages: (lesson.data.pages as unknown[]) ?? [],
        questions: lesson.data.questions ?? [],
        story: storyDoc
          ? {
              cast: storyDoc.cast.map((c) => c.id),
              lines: storyDoc.lines.map((l) => ({
                tl: l.tl,
                ids: l.ids ?? undefined,
              })),
            }
          : undefined,
      });
    } catch (e) {
      failed += 1;
      console.log(
        `day ${day}: check error (${e instanceof Error ? e.message : e})`,
      );
      continue;
    }

    const missN = result.missing.length + result.wrong.length;
    if (missN === 0) {
      console.log(`day ${day}: ok`);
      continue;
    }
    failed += 1;
    console.log(`day ${day}: ${missN} miss(es)`);
    for (const m of result.missing) console.log(`  missing: ${m}`);
    for (const w of result.wrong) console.log(`  wrong: ${w}`);
  }

  if (failed > 0) {
    console.log(`\n${failed} day(s) with misses`);
    process.exit(1);
  }
  console.log(`\n${lessons.length} day(s) ok`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
