import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2UserDeckModel } from '@/lib/v2/mongo/models';
import {
  applyStudyChoice,
  normalizeDeckStudyState,
  pauseStudying,
  pathStartsStudying,
} from '@/lib/v2/decks/deckStudy';
import { isV2Enabled } from '@/lib/v2/flags';
import { getAuthDb } from '@/lib/v2/auth/getAuthDb';
import { findV2UserDoc, updateV2UserDoc } from '@/lib/v2/auth/v2UserDoc';
import { normalizePractice } from '@/lib/v2/auth/types';
import { pushLastDeck } from '@/lib/v2/decks/deckStudy';

export const runtime = 'nodejs';

/** GET · current study/browse state for one deck. */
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
  const deck_id = String(url.searchParams.get('deck_id') ?? '').trim();
  if (!deck_id) {
    return NextResponse.json({ error: 'deck_id required' }, { status: 400 });
  }
  await connectMongo();
  const doc = await V2UserDeckModel()
    .findOne({ user_id: user.id, deck_id })
    .lean();
  return NextResponse.json({
    deck_id,
    state: normalizeDeckStudyState(doc?.state),
    started_at: doc?.started_at ?? null,
    paused_at: doc?.paused_at ?? null,
  });
}

/** POST · set deck study/browse/pause state (21 §6). Does not write item SRS. */
export async function POST(req: Request) {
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
    deck_id?: string;
    deck_kind?: 'custom' | 'official' | 'situation';
    action?: 'study' | 'browse' | 'pause' | 'path_start';
  };
  const deck_id = String(body.deck_id ?? '').trim();
  if (!deck_id) {
    return NextResponse.json({ error: 'deck_id required' }, { status: 400 });
  }
  const action = body.action;
  if (
    action !== 'study' &&
    action !== 'browse' &&
    action !== 'pause' &&
    action !== 'path_start'
  ) {
    return NextResponse.json({ error: 'invalid action' }, { status: 400 });
  }

  await connectMongo();
  const now = new Date();
  let patch: Record<string, unknown>;
  if (action === 'pause') {
    patch = { ...pauseStudying(now), last_opened_at: now, last_mode: 'study' };
  } else if (action === 'path_start') {
    patch = {
      ...pathStartsStudying(now),
      last_opened_at: now,
      last_mode: 'study',
    };
  } else {
    const choice = applyStudyChoice(action === 'study' ? 'study' : 'browse', now);
    patch = {
      ...choice,
      last_opened_at: now,
      last_mode: action === 'study' ? 'study' : 'browse',
    };
  }

  const doc = await V2UserDeckModel().findOneAndUpdate(
    { user_id: user.id, deck_id },
    {
      $set: patch,
      $setOnInsert: {
        user_id: user.id,
        deck_id,
        deck_kind: body.deck_kind ?? 'official',
        added_at: now,
      },
    },
    { upsert: true, new: true },
  );

  if (action === 'study' || action === 'browse') {
    try {
      const db = await getAuthDb();
      const userDoc = await findV2UserDoc(db, user.id);
      const practice = normalizePractice(userDoc?.practice, {
        local_date: now.toISOString().slice(0, 10),
      });
      const prev = Array.isArray(practice?.last_decks) ? practice!.last_decks! : [];
      const chip = {
        deck_id,
        opened_at: now.toISOString(),
        mode: (action === 'study' ? 'study' : 'browse') as 'study' | 'browse',
      };
      await updateV2UserDoc(db, user.id, {
        'practice.last_decks': pushLastDeck(prev, chip),
      });
    } catch {
      // best-effort continue chips
    }
  }

  return NextResponse.json({
    deck_id,
    state: normalizeDeckStudyState(doc?.state),
    started_at: doc?.started_at ?? null,
    paused_at: doc?.paused_at ?? null,
  });
}
