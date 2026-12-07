import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  drainWorkDeckSentenceStep,
  enqueueWorkDeckSentenceImages,
  loadWorkDeckSentencePlan,
  pauseWorkDeckSentenceJobs,
  resumeWorkDeckSentenceJobs,
  WORK_DECK_DRAIN_STEP_MAX,
  type SentenceImageMode,
} from '@/lib/v2/decks/sentenceImages';
import { cloudinaryConfigured } from '@/lib/v2/images/storage';
import {
  V2ImageModel,
  V2JobModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import { WORK_DECK_KEY, WORK_DECK_TAB } from '@/lib/v2/decks/importWorkDeck';
import { sentenceImageKey } from '@/lib/v2/decks/sentenceCard';

export const runtime = 'nodejs';
/** One drain step ≤2 images; keep room under Vercel limits. */
export const maxDuration = 60;

function parseMode(v: unknown): SentenceImageMode {
  if (v === 'second' || v === 'failed') return v;
  return 'first';
}

async function resolveDeckId(explicit?: string): Promise<string | undefined> {
  if (explicit) return explicit;
  await connectMongo();
  const deck = await V2OfficialDeckModel()
    .findOne({ $or: [{ key: WORK_DECK_KEY }, { tab: WORK_DECK_TAB }] })
    .select({ _id: 1 })
    .lean();
  return deck ? String(deck._id) : undefined;
}

export async function GET(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const url = new URL(req.url);
  const mode = parseMode(url.searchParams.get('mode') ?? 'first');
  const force = url.searchParams.get('force') === '1';
  const plan = await loadWorkDeckSentencePlan({ mode, force });
  if (!plan) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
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

  if (deck) {
    const keys: string[] = [];
    const entries: Array<{
      item_id: string;
      concept_en: string;
      slot: 1 | 2;
      key: string;
      tl: string;
    }> = [];
    for (const entry of (deck.items ?? []) as Array<{
      item_id?: string;
      concept_en?: string;
      tl?: string;
      sentences?: Array<{ tl?: string }>;
    }>) {
      const item_id = entry.item_id ? String(entry.item_id) : '';
      const concept =
        (entry.concept_en ? String(entry.concept_en) : '') ||
        (entry.tl ? String(entry.tl) : '');
      if (!item_id || !concept) continue;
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
          .select({ key: 1, status: 1, url: 1, reason: 1 })
          .lean()
      : [];
    const byKey = new Map(
      docs.map((d) => [
        String(d.key),
        {
          status: String(d.status),
          url: (d.url as string | null) ?? null,
          reason: (d.reason as string | null) ?? null,
        },
      ]),
    );
    for (const e of entries) {
      const img = byKey.get(e.key);
      grid.push({
        ...e,
        status: img?.status ?? 'missing',
        url: img?.url ?? null,
        reason: img?.reason ?? null,
      });
    }
  }

  const reasonCounts = new Map<
    string,
    { status: string; reason: string; n: number }
  >();
  let blocked_images = 0;
  for (const cell of grid) {
    const status = cell.status;
    if (status === 'blocked') blocked_images += 1;
    if (status === 'blocked' || status === 'failed') {
      const reason = String(cell.reason ?? status).slice(0, 120);
      const mapKey = `${status}|${reason}`;
      const prev = reasonCounts.get(mapKey);
      if (prev) prev.n += 1;
      else reasonCounts.set(mapKey, { status, reason, n: 1 });
    }
  }
  const top_reasons = [...reasonCounts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 5);

  const queued_left = await V2JobModel().countDocuments({
    kind: 'image',
    status: 'queued',
    'input.source': 'work_deck_sentences',
    'input.deck_id': plan.deck_id,
  });
  const running_left = await V2JobModel().countDocuments({
    kind: 'image',
    status: 'running',
    'input.source': 'work_deck_sentences',
    'input.deck_id': plan.deck_id,
  });
  const paused_left = await V2JobModel().countDocuments({
    kind: 'image',
    status: 'paused',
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

  return NextResponse.json({
    deck_id: plan.deck_id,
    title_tl: deck?.title_tl ?? 'Mãos à obra',
    title_ar: deck?.title_ar ?? 'الشغل',
    mode: plan.mode,
    quality: plan.quality,
    model: plan.model,
    counts: {
      ...plan.counts,
      blocked: blocked_images,
    },
    top_reasons,
    estimate_usd: plan.estimate_usd,
    job_active: plan.job_active || queued_left + running_left > 0,
    queued_left,
    running_left,
    paused_left,
    drain_step_max: WORK_DECK_DRAIN_STEP_MAX,
    daily_cap_left: plan.daily_cap_left,
    within_cap: plan.within_cap,
    over_cap: plan.over_cap,
    n_generate: plan.to_generate.length,
    keys: plan.keys,
    force,
    grid,
    job_total_usd: jobCost[0]?.total ?? 0,
  });
}

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as {
    mode?: SentenceImageMode;
    action?:
      | 'enqueue'
      | 'pause'
      | 'resume'
      | 'retry_failed'
      | 'drain_step';
    confirm_over_cap?: boolean;
    force?: boolean;
    deck_id?: string;
  } | null;

  const action = body?.action ?? 'enqueue';
  const deckId = await resolveDeckId(body?.deck_id);

  if (!deckId) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  if (action === 'pause') {
    const n = await pauseWorkDeckSentenceJobs(deckId);
    return NextResponse.json({ ok: true, paused: n });
  }
  if (action === 'resume') {
    const n = await resumeWorkDeckSentenceJobs(deckId);
    // Page resumes drain-step polling — no fire-and-forget drain on Vercel.
    return NextResponse.json({ ok: true, resumed: n, drain: 'page_driven' });
  }
  if (action === 'drain_step') {
    const step = await drainWorkDeckSentenceStep({ deckId });
    return NextResponse.json({
      ok: true,
      ...step,
      drain_step_max: WORK_DECK_DRAIN_STEP_MAX,
    });
  }

  const mode: SentenceImageMode =
    action === 'retry_failed' ? 'failed' : parseMode(body?.mode);

  const result = await enqueueWorkDeckSentenceImages({
    mode,
    deckId,
    confirm_over_cap: Boolean(body?.confirm_over_cap),
    force: Boolean(body?.force),
  });

  if (!result.ok) {
    const status =
      result.reason === 'not_found'
        ? 404
        : result.reason === 'needs_confirm_over_cap' ||
            result.reason === 'job_active'
          ? 409
          : 400;
    return NextResponse.json(result, { status });
  }

  const storage = cloudinaryConfigured() ? 'cloudinary' : 'local';
  const started = result.enqueued > 0;

  return NextResponse.json({
    ...result,
    started,
    storage,
    drain: 'page_driven',
    message: started
      ? 'Jobs enqueued. Keep this page open — it drains ≤2 images per step.'
      : result.reused > 0
        ? 'Ready keys reused; nothing new to generate.'
        : 'No images to generate.',
  });
}
