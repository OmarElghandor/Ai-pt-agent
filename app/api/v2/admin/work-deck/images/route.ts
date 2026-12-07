import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { cancelWorkDeckWordImageJobs } from '@/lib/v2/decks/cancelWorkDeckWordJobs';
import { healWorkDeckImageRefs } from '@/lib/v2/decks/healWorkDeckImageRefs';
import {
  deckHasSentenceCards,
  deckMissingConceptEn,
  importWorkDeck,
  loadBundledWorkDeck,
  WORK_DECK_KEY,
  WORK_DECK_TAB,
} from '@/lib/v2/decks/importWorkDeck';
import {
  drainWorkDeckSentenceStep,
  enqueueWorkDeckSentenceImages,
  loadWorkDeckSentencePlan,
  WORK_DECK_DRAIN_STEP_MAX,
} from '@/lib/v2/decks/sentenceImages';
import { sentenceImageKey, workDeckConceptFor } from '@/lib/v2/decks/sentenceCard';
import { cloudinaryConfigured } from '@/lib/v2/images/storage';
import {
  V2CustomItemModel,
  V2ImageModel,
  V2JobModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';
/** One drain step ≤2 images; keep room under Vercel limits. */
export const maxDuration = 60;

async function resolveDeck(): Promise<{
  id: string;
  title_tl?: string;
  title_ar?: string;
  items?: unknown[];
} | null> {
  await connectMongo();
  const deck = await V2OfficialDeckModel()
    .findOne({ $or: [{ key: WORK_DECK_KEY }, { tab: WORK_DECK_TAB }] })
    .lean();
  if (!deck) return null;
  return {
    id: String(deck._id),
    title_tl: deck.title_tl ? String(deck.title_tl) : undefined,
    title_ar: deck.title_ar ? String(deck.title_ar) : undefined,
    items: (deck.items as unknown[]) ?? [],
  };
}

/**
 * Auto-import bundled JSON when the deck is missing, has no sentences, or any
 * sentence entry lacks concept_en (legacy list shape → N=0).
 */
async function ensureWorkDeckSentences(): Promise<{
  deckId: string;
  imported: boolean;
}> {
  let deck = await resolveDeck();
  const items = (deck?.items ?? []) as Array<{
    sentences?: unknown;
    concept_en?: string | null;
  }>;
  const needsImport =
    !deck ||
    !deckHasSentenceCards({ items }) ||
    deckMissingConceptEn({ items });
  if (!needsImport && deck) {
    return { deckId: deck.id, imported: false };
  }
  const json = loadBundledWorkDeck();
  await importWorkDeck(json);
  deck = await resolveDeck();
  if (!deck) throw new Error('work deck import produced no deck');
  return { deckId: deck.id, imported: true };
}

export async function GET() {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const plan = await loadWorkDeckSentencePlan({ mode: 'all' });
  if (!plan) {
    return NextResponse.json({
      deck_id: null,
      n_missing: 0,
      ready: 0,
      failed: 0,
      last_error: null,
      grid: [],
      cost_usd: 0,
      needs_import: true,
    });
  }

  await connectMongo();
  const deck = await V2OfficialDeckModel().findById(plan.deck_id).lean();
  const grid: Array<{
    item_id: string;
    concept_en: string;
    slot: 1 | 2;
    key: string;
    tl: string;
    status: string;
    url: string | null;
    reason: string | null;
  }> = [];

  let last_error: string | null = null;
  if (deck) {
    const keys: string[] = [];
    const entries: Array<{
      item_id: string;
      concept_en: string;
      slot: 1 | 2;
      key: string;
      tl: string;
    }> = [];
    const rawEntries = (deck.items ?? []) as Array<{
      item_id?: string;
      concept_en?: string;
      tl?: string;
      sentences?: Array<{ tl?: string }>;
    }>;
    const ugcIds = rawEntries
      .map((e) => (e.item_id ? String(e.item_id) : ''))
      .filter((id) => id.startsWith('ugc.'));
    const poolMeta = new Map<string, { concept_en?: string }>();
    if (ugcIds.length) {
      const metaDocs = await V2CustomItemModel()
        .find({ id: { $in: ugcIds } })
        .select({ id: 1, concept_en: 1 })
        .lean();
      for (const d of metaDocs) {
        poolMeta.set(String(d.id), {
          concept_en: d.concept_en ? String(d.concept_en) : undefined,
        });
      }
    }
    for (const entry of rawEntries) {
      const item_id = entry.item_id ? String(entry.item_id) : '';
      if (!item_id) continue;
      const concept = workDeckConceptFor(entry, poolMeta.get(item_id));
      if (!concept) continue;
      for (const slot of [1, 2] as const) {
        const s = entry.sentences?.[slot - 1];
        if (!s?.tl) continue;
        const key = sentenceImageKey(concept, slot);
        keys.push(key);
        entries.push({
          item_id,
          concept_en: concept,
          slot,
          key,
          tl: String(s.tl),
        });
      }
    }
    const docs = keys.length
      ? await V2ImageModel()
          .find({ key: { $in: keys } })
          .select({ key: 1, status: 1, url: 1, reason: 1, updatedAt: 1 })
          .lean()
      : [];
    const byKey = new Map(
      docs.map((d) => [
        String(d.key),
        {
          status: String(d.status),
          url: (d.url as string | null) ?? null,
          reason: (d.reason as string | null) ?? null,
          updatedAt: (d as { updatedAt?: Date }).updatedAt,
        },
      ]),
    );
    let latestFailAt = 0;
    for (const e of entries) {
      const img = byKey.get(e.key);
      const status = img?.status ?? 'missing';
      const reason = img?.reason ?? null;
      grid.push({
        ...e,
        status,
        url: img?.url ?? null,
        reason,
      });
      if ((status === 'failed' || status === 'blocked') && reason) {
        const t = img?.updatedAt ? new Date(img.updatedAt).getTime() : 0;
        if (t >= latestFailAt) {
          latestFailAt = t;
          last_error = reason;
        }
      }
    }
  }

  const queued_left = await V2JobModel().countDocuments({
    kind: 'image',
    status: { $in: ['queued', 'running'] },
    'input.source': 'work_deck_sentences',
    'input.deck_id': plan.deck_id,
  });

  const jobCost = await V2JobModel().aggregate([
    {
      $match: {
        kind: 'image',
        'input.source': 'work_deck_sentences',
        'input.deck_id': plan.deck_id,
        status: 'done',
      },
    },
    { $group: { _id: null, total: { $sum: { $ifNull: ['$usd', 0] } } } },
  ]);

  const n_missing = plan.counts.n_missing ?? plan.to_generate.length;

  return NextResponse.json({
    deck_id: plan.deck_id,
    title_tl: deck?.title_tl ?? 'Mãos à obra',
    title_ar: deck?.title_ar ?? 'الشغل',
    n_missing,
    ready: plan.counts.ready,
    failed: plan.counts.failed + (plan.counts.blocked ?? 0),
    last_error,
    grid,
    cost_usd: jobCost[0]?.total ?? 0,
    left: queued_left,
    job_active: plan.job_active || queued_left > 0,
    drain_step_max: WORK_DECK_DRAIN_STEP_MAX,
    quality: plan.quality,
    model: plan.model,
    needs_import:
      !deckHasSentenceCards({
        items: (deck?.items ?? []) as Array<{ sentences?: unknown }>,
      }) ||
      deckMissingConceptEn({
        items: (deck?.items ?? []) as Array<{
          sentences?: unknown;
          concept_en?: string | null;
        }>,
      }),
  });
}

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as {
    action?: 'generate_missing' | 'drain_step';
    deck_id?: string;
  } | null;

  const action = body?.action ?? 'generate_missing';

  if (action === 'drain_step') {
    let deckId = body?.deck_id;
    if (!deckId) {
      const deck = await resolveDeck();
      deckId = deck?.id;
    }
    if (!deckId) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    const step = await drainWorkDeckSentenceStep({ deckId });
    return NextResponse.json({
      ok: true,
      ...step,
      drain_step_max: WORK_DECK_DRAIN_STEP_MAX,
    });
  }

  if (action !== 'generate_missing') {
    return NextResponse.json(
      { error: 'unknown_action', hint: 'use generate_missing or drain_step' },
      { status: 400 },
    );
  }

  let imported = false;
  let deckId: string;
  try {
    const ensured = await ensureWorkDeckSentences();
    deckId = ensured.deckId;
    imported = ensured.imported;
  } catch (err) {
    return NextResponse.json(
      {
        error: 'import_failed',
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }

  // Cancel leftover word-image jobs for this deck (sentence images only).
  const cancelled_words = await cancelWorkDeckWordImageJobs(deckId);

  // Heal style anchors before first enqueue (local-dev URLs → Cloudinary / regen).
  const heal = await healWorkDeckImageRefs({ characterIds: [] });

  const result = await enqueueWorkDeckSentenceImages({
    mode: 'all',
    deckId,
  });

  if (!result.ok) {
    const status =
      result.reason === 'not_found'
        ? 404
        : result.reason === 'nothing'
          ? 200
          : 400;
    if (result.reason === 'nothing') {
      return NextResponse.json({
        ok: true,
        started: false,
        enqueued: 0,
        imported,
        heal,
        cancelled_words,
        n_missing: result.plan?.counts.n_missing ?? 0,
        message: 'Nothing to generate — all sentence images ready or in flight.',
      });
    }
    return NextResponse.json(result, { status });
  }

  const storage = cloudinaryConfigured() ? 'cloudinary' : 'local';

  // Recount N after enqueue
  const plan = await loadWorkDeckSentencePlan({ mode: 'all', deckId });
  const n_missing = plan?.counts.n_missing ?? result.enqueued;
  const started = result.enqueued > 0 || (plan?.job_active ?? false);

  return NextResponse.json({
    ok: true,
    started,
    enqueued: result.enqueued,
    keys: result.keys,
    imported,
    heal,
    cancelled_words,
    n_missing,
    estimate_usd: result.estimate_usd,
    quality: result.quality,
    model: result.model,
    storage,
    drain: 'page_driven',
    message: started
      ? 'Jobs enqueued. Keep this page open — it drains ≤2 images per step.'
      : 'Nothing left to drain.',
  });
}
