import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { LEVELS_TAB } from '@/lib/v2/decks/importVocabLevels';
import {
  planLevelsImages,
  type LevelsImageItem,
  type LevelsImageMeta,
} from '@/lib/v2/decks/levelsImages';
import { levelsSentenceImageKey } from '@/lib/v2/decks/sentenceCard';
import {
  V2ImageModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';

/**
 * GET ?scope=A1|A2|B1|deckKey — count missing sentence images for a level or deck.
 * POST { scope } — returns the plan (enqueue wiring can reuse work-deck drain).
 */
async function loadScopeItems(scope: string): Promise<{
  meta: LevelsImageMeta;
  items: LevelsImageItem[];
  deck_ids: string[];
} | null> {
  await connectMongo();
  const filter: Record<string, unknown> = {
    tab: LEVELS_TAB,
    status: 'published',
    source: 'vocab_levels',
  };
  if (scope === 'A1' || scope === 'A2' || scope === 'B1') {
    filter.level = scope;
  } else if (scope) {
    filter.key = scope;
  } else {
    return null;
  }

  const decks = await V2OfficialDeckModel().find(filter).lean();
  if (!decks.length) return null;

  const first = decks[0]!;
  const image = (first.image ?? {}) as {
    style?: string;
    palettes?: string[];
  };
  const meta: LevelsImageMeta = {
    style: String(image.style ?? 'loose watercolour illustration'),
    palettes: Array.isArray(image.palettes)
      ? image.palettes.map(String)
      : ['teal', 'sand', 'coral'],
  };

  const items: LevelsImageItem[] = [];
  let index = 0;
  for (const d of decks) {
    const rows = Array.isArray(d.items) ? d.items : [];
    for (const row of rows as Array<{
      item_id?: string;
      tl?: string;
      sentences?: Array<{
        tl?: string;
        image?: { scene?: string };
        person?: string;
        grammar?: { person?: string };
      }>;
    }>) {
      const id = String(row.item_id ?? '');
      if (!id) continue;
      const sent = row.sentences?.[0];
      const scene = String(sent?.image?.scene ?? '').trim();
      if (!scene) continue;
      items.push({
        item_id: id,
        index: index++,
        scene,
        person: sent?.person ?? sent?.grammar?.person ?? null,
        tl: String(sent?.tl ?? row.tl ?? id),
      });
    }
  }

  return {
    meta,
    items,
    deck_ids: decks.map((d) => String(d._id)),
  };
}

export async function GET(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const url = new URL(req.url);
  const scope = url.searchParams.get('scope')?.trim() || 'A1';
  const loaded = await loadScopeItems(scope);
  if (!loaded) {
    return NextResponse.json({
      scope,
      n_missing: 0,
      ready: 0,
      deck_ids: [],
      keys: [],
    });
  }

  const keys = loaded.items.map((i) => levelsSentenceImageKey(i.item_id, 1));
  const imgs = keys.length
    ? await V2ImageModel()
        .find({ key: { $in: keys } })
        .select({ key: 1, status: 1 })
        .lean()
    : [];
  const statusByKey = new Map(
    imgs.map((d) => [String(d.key), String(d.status ?? 'missing')]),
  );
  const plan = planLevelsImages({
    scope,
    meta: loaded.meta,
    items: loaded.items,
    statusByKey,
  });

  return NextResponse.json({
    scope,
    n_missing: plan.n_missing,
    ready: plan.ready,
    deck_ids: loaded.deck_ids,
    keys: plan.keys,
    to_generate: plan.to_generate.map((t) => ({
      item_id: t.item_id,
      key: t.key,
      status: t.status,
    })),
  });
}

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const body = (await req.json().catch(() => ({}))) as { scope?: string };
  const scope = String(body.scope ?? 'A1').trim();
  const loaded = await loadScopeItems(scope);
  if (!loaded) {
    return NextResponse.json({ error: 'scope not found' }, { status: 404 });
  }
  const keys = loaded.items.map((i) => levelsSentenceImageKey(i.item_id, 1));
  const imgs = keys.length
    ? await V2ImageModel()
        .find({ key: { $in: keys } })
        .select({ key: 1, status: 1 })
        .lean()
    : [];
  const statusByKey = new Map(
    imgs.map((d) => [String(d.key), String(d.status ?? 'missing')]),
  );
  const plan = planLevelsImages({
    scope,
    meta: loaded.meta,
    items: loaded.items,
    statusByKey,
  });

  // Specs are built in-process (no model). Enqueue reuse is admin follow-up;
  // return the plan so the UI can show N and start a drain like work-deck.
  return NextResponse.json({
    scope,
    n_missing: plan.n_missing,
    ready: plan.ready,
    planned: plan.to_generate.length,
    keys: plan.to_generate.map((t) => t.key),
    message_eg: `ولّد الصور الناقصة (${plan.n_missing})`,
  });
}
