import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured } from '@/lib/mongo';
import {
  formatVocabImportSummary,
  importAllVocabLevels,
  type VocabLevel,
} from '@/lib/v2/decks/importVocabLevels';

export const runtime = 'nodejs';
/** Full A1+A2+B1 upsert can take a few minutes. */
export const maxDuration = 300;

function parseLevel(raw: unknown): VocabLevel | null {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (s === 'A1' || s === 'A2' || s === 'B1') return s;
  return null;
}

/**
 * Upsert vocab levels from content/v2/vocab JSON into Mongo (same as CLI).
 * Body optional: `{ level?: 'A1'|'A2'|'B1' }` — omit for all three.
 */
export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as { level?: string };
  const one = parseLevel(body.level);
  const levels = one ? [one] : (['A1', 'A2', 'B1'] as VocabLevel[]);

  try {
    const results = await importAllVocabLevels({ levels });
    const levelsOut = results.map((r) => ({
      level: r.level,
      topic_count: r.topic_count,
      deck_count: r.deck_count,
      item_count: r.item_count,
      near_matches: r.report.near_matches.length,
      conjugation_flags: r.report.conjugation_flags.length,
      pool_created: r.report.pool_created,
      pool_updated: r.report.pool_updated,
      summary: formatVocabImportSummary(r),
    }));
    const deck_count = levelsOut.reduce((n, r) => n + r.deck_count, 0);
    const item_count = levelsOut.reduce((n, r) => n + r.item_count, 0);
    return NextResponse.json({
      ok: true,
      levels: levelsOut,
      deck_count,
      item_count,
      message_eg: `اتستوردت المستويات · ${deck_count} مجموعة · ${item_count} عنصر`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[v2-admin levels import]', message);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
