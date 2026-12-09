import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import {
  getLevelsTabHome,
  getLevelsTabMeta,
  setLevelsStartingLevel,
} from '@/lib/v2/decks/levelsTab';
import { isV2Enabled } from '@/lib/v2/flags';
import type { VocabLevel } from '@/lib/v2/decks/importVocabLevels';

export const runtime = 'nodejs';

function parseLevel(raw: string | null): VocabLevel | null {
  if (raw === 'A1' || raw === 'A2' || raw === 'B1') return raw;
  return null;
}

/**
 * GET · progressive levels home
 * - no query → lean meta (path, counts, ordered_keys)
 * - ?level=A1|A2|B1 → one band’s decks
 */
export async function GET(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const user = await getCurrentV2User();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const level = parseLevel(url.searchParams.get('level'));

  if (!level) {
    const meta = await getLevelsTabMeta({ user_id: user.id });
    return NextResponse.json(meta);
  }

  const home = await getLevelsTabHome({
    user_id: user.id,
    level,
  });
  return NextResponse.json(home);
}

/** PATCH · set starting level (A1 | A2 | B1). Returns meta only. */
export async function PATCH(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const user = await getCurrentV2User();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    starting_level?: string;
  };
  const raw = body.starting_level;
  if (raw !== 'A1' && raw !== 'A2' && raw !== 'B1') {
    return NextResponse.json(
      { error: 'starting_level must be A1, A2, or B1' },
      { status: 400 },
    );
  }
  await setLevelsStartingLevel({
    user_id: user.id,
    level: raw as VocabLevel,
  });
  const meta = await getLevelsTabMeta({ user_id: user.id });
  return NextResponse.json(meta);
}
