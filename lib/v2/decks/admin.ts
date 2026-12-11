import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2CustomDeckJobModel,
  V2CustomDeckModel,
  V2CustomItemModel,
  V2ImageModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import { isCustomItemId } from './keys';
import {
  imageKeyForConcept,
  posGetsImage,
} from './images';
import { sceneImageKey } from './sentenceCard';

/** Scene keys for a vocab_levels deck from embedded items (21 §8 / scene.*). */
export function sceneKeysFromVocabLevelsDeck(deck: {
  items?: unknown;
}): string[] {
  const keys = new Set<string>();
  for (const row of Array.isArray(deck.items) ? deck.items : []) {
    const r = row as {
      concept?: string;
      concept_en?: string;
      sentences?: Array<{ image?: { scene?: string } }>;
    };
    const concept = String(r.concept ?? r.concept_en ?? '').trim();
    if (!concept) continue;
    const scene = String(r.sentences?.[0]?.image?.scene ?? '').trim();
    if (!scene) continue;
    keys.add(sceneImageKey(concept));
  }
  return [...keys];
}

export async function listAdminCustomDecks(opts?: {
  filter?: 'popular' | 'reported' | 'not_promoted' | 'all';
}) {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const filter = opts?.filter ?? 'all';
  const q: Record<string, unknown> = {};
  if (filter === 'reported') q.report_count = { $gte: 1 };
  if (filter === 'not_promoted') q.status = 'custom';
  if (filter === 'popular') {
    /* sort only */
  }
  const docs = await V2CustomDeckModel()
    .find(q)
    .sort({ added_count: -1 })
    .limit(200)
    .lean();
  return docs.map((d) => ({
    id: String(d._id),
    title_tl: d.title_tl,
    title_ar: d.title_ar,
    topic: d.topic ?? null,
    visibility: d.visibility,
    status: d.status,
    report_count: d.report_count ?? 0,
    added_count: d.added_count ?? 0,
    images_status: d.images_status ?? 'none',
    word_count: (d.item_ids ?? []).length,
    created_by: d.created_by ?? null,
    promoted_to: d.promoted_to ?? null,
  }));
}

export async function setDeckVisibility(
  deckId: string,
  visibility: 'public' | 'hidden',
): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const res = await V2CustomDeckModel().updateOne(
    { _id: deckId },
    { $set: { visibility } },
  );
  return (res.modifiedCount ?? 0) > 0 || (res.matchedCount ?? 0) > 0;
}

export async function deleteCustomDeck(deckId: string): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const res = await V2CustomDeckModel().deleteOne({ _id: deckId });
  return (res.deletedCount ?? 0) > 0;
}

export async function removeWordFromDeck(
  deckId: string,
  itemId: string,
): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const res = await V2CustomDeckModel().updateOne(
    { _id: deckId },
    { $pull: { item_ids: itemId } },
  );
  await V2CustomItemModel().updateOne(
    { id: itemId },
    { $pull: { deck_ids: deckId } },
  );
  return (res.modifiedCount ?? 0) > 0 || (res.matchedCount ?? 0) > 0;
}

export async function costPerDay(local_date: string): Promise<{
  jobs: number;
  quota_jobs: number;
}> {
  if (!mongoConfigured()) return { jobs: 0, quota_jobs: 0 };
  await connectMongo();
  const [jobs, quota_jobs] = await Promise.all([
    V2CustomDeckJobModel().countDocuments({ local_date }),
    V2CustomDeckJobModel().countDocuments({
      local_date,
      counts_for_quota: true,
    }),
  ]);
  return { jobs, quota_jobs };
}

export type AdminImageReasonRow = {
  status: string;
  reason: string;
  n: number;
};

/**
 * Official themed decks for admin flashcards hub.
 * Themed/custom: missing_images from word.<concept_en>.
 * vocab_levels: missing_images from scene.<concept> on embedded items.
 */
export async function listAdminOfficialDecks(opts?: {
  tab?: string;
}): Promise<
  {
    id: string;
    title_tl: string;
    title_ar: string;
    status: string;
    word_count: number;
    source_deck: string | null;
    tab: string | null;
    key: string | null;
    source: string | null;
    level: string | null;
    import_near_matches: number;
    import_conj_flags: number;
    groups: Array<{ id: string; title_ar: string }>;
    missing_images: number;
    images_ready: number;
    images_total: number;
    blocked_images: number;
    failed_images: number;
    top_reasons: AdminImageReasonRow[];
    images_status: 'none' | 'partial' | 'ready';
  }[]
> {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const tabFilter = opts?.tab?.trim();
  const query = tabFilter ? { tab: tabFilter } : {};
  const docs = await V2OfficialDeckModel()
    .find(query)
  .sort(
      tabFilter === 'levels'
        ? { level: 1, topic_order: 1, deck_order: 1 }
        : { updatedAt: -1 },
    )
    .limit(tabFilter === 'levels' ? 400 : 200)
    .lean();

  const out: {
    id: string;
    title_tl: string;
    title_ar: string;
    status: string;
    word_count: number;
    source_deck: string | null;
    tab: string | null;
    key: string | null;
    source: string | null;
    groups: Array<{ id: string; title_ar: string }>;
    missing_images: number;
    images_ready: number;
    images_total: number;
    blocked_images: number;
    failed_images: number;
    top_reasons: AdminImageReasonRow[];
    images_status: 'none' | 'partial' | 'ready';
    level: string | null;
    import_near_matches: number;
    import_conj_flags: number;
  }[] = [];

  for (const d of docs) {
    const report = d.import_report as
      | { near_matches?: unknown[]; conjugation_flags?: unknown[] }
      | null
      | undefined;
    const isVocabLevels =
      String(d.source ?? '') === 'vocab_levels' ||
      String(d.tab ?? '') === 'levels';

    let keyList: string[];
    if (isVocabLevels) {
      keyList = sceneKeysFromVocabLevelsDeck(d);
    } else {
      const customIds = (d.item_ids ?? []).filter(isCustomItemId);
      const items = customIds.length
        ? await V2CustomItemModel()
            .find({ id: { $in: customIds } })
            .select({ id: 1, pos: 1, concept_en: 1 })
            .lean()
        : [];
      const keys = new Set<string>();
      for (const item of items) {
        if (!posGetsImage(String(item.pos))) continue;
        const concept = item.concept_en ? String(item.concept_en) : '';
        if (!concept) continue;
        keys.add(imageKeyForConcept(concept));
      }
      keyList = [...keys];
    }

    let ready = 0;
    let blocked_images = 0;
    let failed_images = 0;
    const reasonCounts = new Map<string, AdminImageReasonRow>();
    if (keyList.length) {
      const imgs = await V2ImageModel()
        .find({ key: { $in: keyList } })
        .select({ key: 1, status: 1, reason: 1 })
        .lean();
      const byKey = new Map(
        imgs.map((img) => [String(img.key), img] as const),
      );
      for (const key of keyList) {
        const img = byKey.get(key);
        const status = img ? String(img.status) : 'missing';
        if (status === 'ready') ready += 1;
        else if (status === 'blocked') blocked_images += 1;
        else if (status === 'failed') failed_images += 1;
        if (status === 'blocked' || status === 'failed') {
          const reason = String(img?.reason ?? status).slice(0, 120);
          const mapKey = `${status}|${reason}`;
          const prev = reasonCounts.get(mapKey);
          if (prev) prev.n += 1;
          else reasonCounts.set(mapKey, { status, reason, n: 1 });
        }
      }
    }
    const missing_images = Math.max(0, keyList.length - ready);
    const top_reasons = [...reasonCounts.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, 5);
    const images_status =
      keyList.length === 0
        ? 'none'
        : missing_images === 0
          ? 'ready'
          : ready > 0
            ? 'partial'
            : 'none';
    out.push({
      id: String(d._id),
      title_tl: d.title_tl,
      title_ar: d.title_ar,
      status: d.status,
      word_count: (d.item_ids ?? []).length,
      source_deck: d.source_deck ? String(d.source_deck) : null,
      tab: d.tab ? String(d.tab) : null,
      key: d.key ? String(d.key) : null,
      source: d.source ? String(d.source) : null,
      level: d.level ? String(d.level) : null,
      import_near_matches: Array.isArray(report?.near_matches)
        ? report!.near_matches!.length
        : 0,
      import_conj_flags: Array.isArray(report?.conjugation_flags)
        ? report!.conjugation_flags!.length
        : 0,
      groups: Array.isArray(d.groups)
        ? d.groups.map((g) => ({
            id: String(g.id),
            title_ar: String(g.title_ar),
          }))
        : [],
      missing_images,
      images_ready: ready,
      images_total: keyList.length,
      blocked_images,
      failed_images,
      top_reasons,
      images_status,
    });
  }
  return out;
}
