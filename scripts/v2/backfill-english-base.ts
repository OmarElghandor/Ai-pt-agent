/**
 * One-time English base backfill for legacy flashcard pool items (21 X0).
 *
 * Usage: npx tsx scripts/v2/backfill-english-base.ts [--dry-run]
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  backfillEnglishBaseItems,
  pickLang,
  type EnglishBackfillModel,
} from '@/lib/v2/englishBase';
import { V2CustomItemModel } from '@/lib/v2/mongo/models';

export const stubEnglishBackfillModel: EnglishBackfillModel = async (item) => ({
  meaning_en: `EN:${item.tl}`,
  example_en: `EN example: ${item.example_tl || item.tl}`,
  transfer: 'yes',
});

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();

  const docs = await V2CustomItemModel()
    .find({
      $or: [{ en_status: { $exists: false } }, { en_status: 'draft' }],
    })
    .select({
      id: 1,
      tl: 1,
      ar: 1,
      example_tl: 1,
      example_ar: 1,
      meaning: 1,
      en_status: 1,
      concept: 1,
      concept_en: 1,
    })
    .lean();

  const used = new Set<string>();
  for (const d of docs) {
    const c = String(d.concept ?? d.concept_en ?? '').trim();
    if (c) used.add(c);
  }

  const items = docs.map((d) => ({
    id: String(d.id),
    tl: String(d.tl ?? ''),
    ar: String(d.ar ?? ''),
    example_tl: String(d.example_tl ?? ''),
    example_ar: String(d.example_ar ?? ''),
    meaning: (d.meaning as Record<string, string> | undefined) ?? {},
    en_status: d.en_status as 'draft' | 'approved' | undefined,
  }));

  const result = await backfillEnglishBaseItems({
    items,
    used_concepts: used,
    model: stubEnglishBackfillModel,
  });

  if (!dryRun) {
    for (const row of items) {
      if (!result.updated.includes(row.id)) continue;
      const doc = docs.find((d) => String(d.id) === row.id);
      const patch = row as typeof row & {
        concept?: string;
        concept_en?: string;
        pivot?: unknown;
        transfer?: string;
        en_status?: string;
      };
      if (!patch.concept) continue;
      await V2CustomItemModel().updateOne(
        { id: row.id },
        {
          $set: {
            meaning: patch.meaning,
            concept: patch.concept,
            concept_en: patch.concept_en ?? patch.concept,
            pivot: patch.pivot,
            transfer: patch.transfer ?? 'yes',
            en_status: 'draft',
          },
        },
      );
      void doc;
    }
  }

  const stillMissing = items.filter((i) => !pickLang(i.meaning, 'en')).length;
  console.log(
    JSON.stringify(
      {
        dry_run: dryRun,
        ...result,
        still_missing_en: stillMissing,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});