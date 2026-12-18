import { ReviewSession } from '@/components/v2/cards/ReviewSession';
import { getCurrentV2User, getCurrentV2UserId } from '@/lib/v2/auth/session';
import { hydrateCardFaces } from '@/lib/v2/decks';
import {
  dayOverrideFromSearch,
  resolveLearnerDay,
} from '@/lib/v2/progress/learnerDay';

type Props = {
  searchParams: Promise<{
    day?: string;
    deck?: string;
    item?: string;
    items?: string;
    group?: string;
    mode?: string;
    session?: string;
    include_new?: string;
    offset?: string;
  }>;
};

function isCustomOrOfficialDeck(deckId: string | undefined): boolean {
  if (!deckId) return false;
  return (
    deckId.startsWith('custom:') ||
    deckId.startsWith('official:') ||
    /^[a-f0-9]{24}$/i.test(deckId)
  );
}

export default async function CardsReviewPage({ searchParams }: Props) {
  const sp = await searchParams;
  const dayOverride = sp.day != null ? dayOverrideFromSearch(sp.day) : null;
  const itemId = sp.item ? decodeURIComponent(sp.item) : undefined;
  const deckId = sp.deck ? decodeURIComponent(sp.deck) : undefined;
  const itemIds = sp.items
    ? decodeURIComponent(sp.items)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  const group = sp.group ? decodeURIComponent(sp.group).trim() : undefined;
  const modeRaw = sp.mode ? decodeURIComponent(sp.mode).trim() : undefined;
  const mode =
    modeRaw === 'study' || modeRaw === 'browse' || modeRaw === 'early'
      ? modeRaw
      : undefined;
  const sessionRaw = sp.session
    ? decodeURIComponent(sp.session).trim()
    : undefined;
  const dailySession =
    sessionRaw === 'morning' || sessionRaw === 'evening'
      ? sessionRaw
      : undefined;
  const weekIncludeNew = sp.include_new === '1';
  const weekOffsetRaw = Number(sp.offset ?? '0');
  const weekOffset =
    Number.isFinite(weekOffsetRaw) && weekOffsetRaw > 0
      ? Math.floor(weekOffsetRaw)
      : 0;

  let previewFace = null;
  const user = await getCurrentV2User();
  const userId = user?.id ?? (await getCurrentV2UserId());
  const isAdmin = user?.role === 'admin';
  if (itemId && userId && !isCustomOrOfficialDeck(deckId)) {
    const day = await resolveLearnerDay(userId, dayOverride);
    const faces = await hydrateCardFaces([itemId], day);
    previewFace = faces.get(itemId) ?? null;
  }

  return (
    <ReviewSession
      dayOverride={dayOverride}
      deckId={deckId}
      itemId={itemId}
      previewFace={previewFace}
      itemIds={itemIds}
      group={group || undefined}
      mode={mode}
      dailySession={dailySession}
      isAdmin={isAdmin}
      weekIncludeNew={weekIncludeNew}
      weekOffset={weekOffset}
    />
  );
}
