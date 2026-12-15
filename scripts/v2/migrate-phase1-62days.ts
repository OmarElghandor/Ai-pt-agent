/**
 * Remap v2 phase-1 days from the 56-day numbering to the 62-day
 * picture-card curriculum (2026-12-15).
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/v2/migrate-phase1-62days.ts           # dry run
 *   npx tsx --env-file=.env scripts/v2/migrate-phase1-62days.ts --apply   # write
 *
 * Process highest day first. Stale days are archived (cloned) before any
 * move that lands on them. Card id rename: numbers.0_10 → numbers.1_10.
 */
import { MongoClient, type Db, type Document } from 'mongodb';
import { storySceneKey } from '../../lib/v2/images/keys';
import { storyIdFor } from '../../lib/v2/content/story';

const LANG = 'pt-PT';
const OLD_ID = 'numbers.0_10';
const NEW_ID = 'numbers.1_10';

/** Days whose content changed or split — archive live docs, then regenerate. */
const STALE = new Set([8, 9, 39, 42, 45, 48]);

/** Build old→new map from the current 56-day numbering. */
function buildMoveMap(): Map<number, number> {
  const moves = new Map<number, number>();
  for (let old = 10; old <= 38; old++) moves.set(old, old + 2);
  moves.set(40, 43);
  moves.set(41, 44);
  moves.set(43, 47);
  moves.set(44, 48);
  moves.set(46, 51);
  moves.set(47, 52);
  for (let old = 49; old <= 56; old++) moves.set(old, old + 6);
  return moves;
}

function dayPad(day: number): string {
  return String(day).padStart(2, '0');
}

function rewriteDayInString(s: string, from: number, to: number): string {
  const fromPad = dayPad(from);
  const toPad = dayPad(to);
  // Only padded forms (day-01) so day-1 never eats day-10 / day-11.
  return s.replaceAll(`day-${fromPad}`, `day-${toPad}`);
}

function renameNumbersId(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.split(OLD_ID).join(NEW_ID);
  }
  if (Array.isArray(value)) {
    return value.map(renameNumbersId);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = renameNumbersId(v);
    }
    return out;
  }
  return value;
}

type PlanOp =
  | { kind: 'archive'; day: number; coll: string; count: number }
  | {
      kind: 'move';
      from: number;
      to: number;
      coll: string;
      count: number;
    }
  | { kind: 'rename_id'; coll: string; count: number };

async function countLessons(db: Db, day: number): Promise<number> {
  return db.collection('v2_lessons').countDocuments({ day, target_lang: LANG });
}

async function countStories(db: Db, day: number): Promise<number> {
  return db.collection('v2_stories').countDocuments({ day, target_lang: LANG });
}

async function countProgress(db: Db, day: number): Promise<number> {
  return db
    .collection('v2_lesson_progress')
    .countDocuments({ day, target_lang: LANG });
}

async function countIntroduced(db: Db, day: number): Promise<number> {
  return db.collection('v2_item_state').countDocuments({
    introducedDay: day,
    target_lang: LANG,
  });
}

async function archiveDay(db: Db, day: number, apply: boolean): Promise<PlanOp[]> {
  const ops: PlanOp[] = [];
  const stamp = '2026-12-15-cards-62';

  for (const coll of ['v2_lessons', 'v2_stories'] as const) {
    const filter =
      coll === 'v2_lessons'
        ? { day, target_lang: LANG }
        : { day, target_lang: LANG };
    const docs = await db.collection(coll).find(filter).toArray();
    if (!docs.length) continue;
    ops.push({ kind: 'archive', day, coll, count: docs.length });
    if (!apply) continue;
    for (const doc of docs) {
      const { _id, ...rest } = doc;
      await db.collection(coll).insertOne({
        ...rest,
        meta: {
          ...((rest.meta as object) ?? {}),
          curriculum_archive: stamp,
          archived_from_day: day,
          archived_at: new Date().toISOString(),
          archived_source_id: String(_id),
        },
        status: 'archived',
        // Keep day for history but mark so live queries can ignore.
        day,
      } as Document);
    }
  }
  return ops;
}

async function moveLessonDocs(
  db: Db,
  from: number,
  to: number,
  apply: boolean,
): Promise<PlanOp[]> {
  const ops: PlanOp[] = [];
  const n = await countLessons(db, from);
  if (n) {
    ops.push({ kind: 'move', from, to, coll: 'v2_lessons', count: n });
    if (apply) {
      const docs = await db
        .collection('v2_lessons')
        .find({ day: from, target_lang: LANG, status: { $ne: 'archived' } })
        .toArray();
      for (const doc of docs) {
        const data = doc.data as Document | undefined;
        const nextData = data
          ? (renameNumbersId(
              JSON.parse(
                rewriteDayInString(JSON.stringify(data), from, to),
              ),
            ) as Document)
          : data;
        if (nextData?.lesson && typeof nextData.lesson === 'object') {
          (nextData.lesson as Document).day = to;
          (nextData.lesson as Document).story_id = storyIdFor(to, LANG);
        }
        await db.collection('v2_lessons').updateOne(
          { _id: doc._id },
          {
            $set: {
              day: to,
              ...(nextData ? { data: nextData } : {}),
            },
          },
        );
      }
    }
  }
  return ops;
}

async function moveStoryDocs(
  db: Db,
  from: number,
  to: number,
  apply: boolean,
): Promise<PlanOp[]> {
  const ops: PlanOp[] = [];
  const n = await countStories(db, from);
  if (!n) return ops;
  ops.push({ kind: 'move', from, to, coll: 'v2_stories', count: n });
  if (!apply) return ops;

  const oldId = storyIdFor(from, LANG);
  const newId = storyIdFor(to, LANG);
  const oldKey = storySceneKey(from, LANG);
  const newKey = storySceneKey(to, LANG);

  const docs = await db
    .collection('v2_stories')
    .find({ day: from, target_lang: LANG, status: { $ne: 'archived' } })
    .toArray();

  for (const doc of docs) {
    const image = doc.image as { key?: string; url?: string } | undefined;
    const nextImage =
      image?.key && image.key.includes(`day-${dayPad(from)}`)
        ? { ...image, key: image.key.split(oldKey).join(newKey) }
        : image;

    await db.collection('v2_stories').updateOne(
      { _id: doc._id },
      {
        $set: {
          day: to,
          id: newId,
          ...(nextImage ? { image: nextImage } : {}),
        },
      },
    );
  }

  // Image keys + used_by tags that embed the old day.
  const images = await db
    .collection('v2_images')
    .find({
      $or: [
        { key: { $regex: `day-${dayPad(from)}` } },
        { used_by: { $regex: `day-${dayPad(from)}` } },
        { used_by: oldId },
        { used_by: { $regex: `story:${oldId}` } },
      ],
    })
    .toArray();

  for (const img of images) {
    const key =
      typeof img.key === 'string'
        ? rewriteDayInString(img.key, from, to)
        : img.key;
    const used_by = Array.isArray(img.used_by)
      ? img.used_by.map((tag: unknown) =>
          typeof tag === 'string'
            ? rewriteDayInString(
                tag.split(oldId).join(newId),
                from,
                to,
              )
            : tag,
        )
      : img.used_by;
    await db.collection('v2_images').updateOne(
      { _id: img._id },
      { $set: { key, used_by } },
    );
  }

  return ops;
}

async function moveProgress(
  db: Db,
  from: number,
  to: number,
  apply: boolean,
): Promise<PlanOp[]> {
  const ops: PlanOp[] = [];
  const n = await countProgress(db, from);
  if (n) {
    ops.push({ kind: 'move', from, to, coll: 'v2_lesson_progress', count: n });
    if (apply) {
      await db
        .collection('v2_lesson_progress')
        .updateMany(
          { day: from, target_lang: LANG },
          { $set: { day: to } },
        );
    }
  }
  const ni = await countIntroduced(db, from);
  if (ni) {
    ops.push({ kind: 'move', from, to, coll: 'v2_item_state', count: ni });
    if (apply) {
      await db
        .collection('v2_item_state')
        .updateMany(
          { introducedDay: from, target_lang: LANG },
          { $set: { introducedDay: to } },
        );
    }
  }
  return ops;
}

async function renameNumbersEverywhere(
  db: Db,
  apply: boolean,
): Promise<PlanOp[]> {
  const ops: PlanOp[] = [];

  // Lessons: rewrite data JSON that still contains the old id.
  const lessonHits = await db
    .collection('v2_lessons')
    .countDocuments({
      target_lang: LANG,
      $or: [
        { 'data.items.id': OLD_ID },
        { [`data`]: { $regex: OLD_ID } },
      ],
    })
    .catch(async () => {
      // Fallback without $regex on whole data
      return db.collection('v2_lessons').countDocuments({
        target_lang: LANG,
        'data.items.id': OLD_ID,
      });
    });

  const itemStateHits = await db.collection('v2_item_state').countDocuments({
    target_lang: LANG,
    item_id: OLD_ID,
  });

  const imageHits = await db.collection('v2_images').countDocuments({
    $or: [
      { key: { $regex: OLD_ID.replace(/\./g, '\\.') } },
      { used_by: OLD_ID },
      { used_by: { $regex: OLD_ID.replace(/\./g, '\\.') } },
    ],
  });

  if (lessonHits) {
    ops.push({ kind: 'rename_id', coll: 'v2_lessons', count: lessonHits });
  }
  if (itemStateHits) {
    ops.push({ kind: 'rename_id', coll: 'v2_item_state', count: itemStateHits });
  }
  if (imageHits) {
    ops.push({ kind: 'rename_id', coll: 'v2_images', count: imageHits });
  }

  if (!apply) return ops;

  const lessons = await db
    .collection('v2_lessons')
    .find({ target_lang: LANG })
    .toArray();
  for (const doc of lessons) {
    const raw = JSON.stringify(doc.data ?? {});
    if (!raw.includes(OLD_ID)) continue;
    const next = renameNumbersId(doc.data);
    await db
      .collection('v2_lessons')
      .updateOne({ _id: doc._id }, { $set: { data: next } });
  }

  if (itemStateHits) {
    await db
      .collection('v2_item_state')
      .updateMany(
        { target_lang: LANG, item_id: OLD_ID },
        { $set: { item_id: NEW_ID } },
      );
  }

  const images = await db
    .collection('v2_images')
    .find({
      $or: [
        { key: { $regex: OLD_ID.replace(/\./g, '\\.') } },
        { used_by: { $regex: OLD_ID.replace(/\./g, '\\.') } },
      ],
    })
    .toArray();
  for (const img of images) {
    const key =
      typeof img.key === 'string'
        ? img.key.split(OLD_ID).join(NEW_ID)
        : img.key;
    const used_by = Array.isArray(img.used_by)
      ? img.used_by.map((t: unknown) =>
          typeof t === 'string' ? t.split(OLD_ID).join(NEW_ID) : t,
        )
      : img.used_by;
    await db
      .collection('v2_images')
      .updateOne({ _id: img._id }, { $set: { key, used_by } });
  }

  return ops;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGODB_URI?.trim().replace(/^['"]|['"]$/g, '');
  if (!uri) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }

  const moves = buildMoveMap();
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db();

  console.log(apply ? 'MODE: apply' : 'MODE: dry-run');
  console.log('Phase-1 56→62 day remap + numbers.0_10→numbers.1_10');
  console.log('');
  console.log('Unchanged: 1–7');
  console.log('Stale (archive then regenerate):', [...STALE].join(', '));
  console.log(
    'Moves:',
    [...moves.entries()]
      .map(([a, b]) => `${a}→${b}`)
      .join(', '),
  );
  console.log(
    'New empty days (admin generate): 10, 11, 41, 46, 49, 50, 53, 54',
  );
  console.log('');

  const allOps: PlanOp[] = [];

  // 1) Archive stale targets first (so moves onto 39/48 keep a history clone).
  for (const day of [...STALE].sort((a, b) => b - a)) {
    allOps.push(...(await archiveDay(db, day, apply)));
  }

  // 2) Moves, highest day first.
  const fromDays = [...moves.keys()].sort((a, b) => b - a);
  for (const from of fromDays) {
    const to = moves.get(from)!;
    allOps.push(...(await moveLessonDocs(db, from, to, apply)));
    allOps.push(...(await moveStoryDocs(db, from, to, apply)));
    allOps.push(...(await moveProgress(db, from, to, apply)));
  }

  // 3) Id rename (after moves so rewritten lesson JSON still catches old id).
  allOps.push(...(await renameNumbersEverywhere(db, apply)));

  console.log('Plan / results:');
  if (!allOps.length) {
    console.log('  (no matching documents)');
  }
  for (const op of allOps) {
    if (op.kind === 'archive') {
      console.log(`  archive day ${op.day} · ${op.coll} × ${op.count}`);
    } else if (op.kind === 'move') {
      console.log(
        `  move ${op.from} → ${op.to} · ${op.coll} × ${op.count}`,
      );
    } else {
      console.log(`  rename ${OLD_ID}→${NEW_ID} · ${op.coll} × ${op.count}`);
    }
  }

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
