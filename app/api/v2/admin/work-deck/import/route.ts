import path from 'node:path';
import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured } from '@/lib/mongo';
import {
  formatImportSummary,
  importWorkDeck,
  loadWorkDeckFile,
} from '@/lib/v2/decks/importWorkDeck';

export const runtime = 'nodejs';
export const maxDuration = 60;

const DEFAULT_FILE = path.join(
  process.cwd(),
  'content/v2/plan/pt-PT.deck.everyday-actions.json',
);

/**
 * Re-import the work deck from the committed JSON (overwrites content).
 * Does not enqueue or wipe images — use «صور كروت الشغل» force generate for that.
 */
export async function POST() {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  try {
    const json = loadWorkDeckFile(DEFAULT_FILE);
    const result = await importWorkDeck(json);
    const sentence_count = result.items.reduce(
      (n, e) => n + (e.sentences?.length ?? 0),
      0,
    );
    return NextResponse.json({
      ok: true,
      deck_id: result.deck_id,
      title_tl: result.title_tl,
      title_ar: result.title_ar,
      item_count: result.item_count,
      sentence_count,
      exact_matches: result.exact_matches.length,
      near_matches: result.near_matches.length,
      pool_created: result.pool_created,
      pool_updated: result.pool_updated,
      diff: {
        added: result.diff.added.length,
        removed: result.diff.removed.length,
        changed: result.diff.changed.length,
      },
      summary: formatImportSummary(result),
      images_touched: false,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[v2-admin work-deck import]', message);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
