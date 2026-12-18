'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/v2/Icon';
import { PrimaryButton } from '@/components/v2/PrimaryButton';
import { ProgressBar } from '@/components/v2/ProgressBar';
import { ScreenLoading } from '@/components/v2/ScreenLoading';
import {
  BackFace,
  FrontFace,
  RateBtn,
} from '@/components/v2/cards/CardFaces';
import { apiQuery, cardsHref } from '@/components/v2/cards/href';
import {
  shouldShowCustomSessionDone,
  shouldShowDeckSessionIdle,
} from '@/components/v2/cards/reviewSessionHelpers';
import type { CardFacePayload, DeckDetail } from '@/lib/v2/decks';
import { costLinePastBudget } from '@/lib/v2/decks/deckStudy';
import {
  advanceDeckSessionQueue,
  dailyReviewSessionDoneLine,
  DECK_SESSION_RELEARN,
  EARLY_REVIEW_RELEARN,
  WORK_INTENSIVE_RELEARN,
  deckSessionIdleLine,
  deckSessionNextReviewLine,
  deckSessionSummaryTitle,
  isDailyReviewQueueDone,
  requeueFailedSaveCard,
  summarizeSessionCards,
} from '@/lib/v2/decks/sessionEnd';
import {
  weekProgressDeltaLine,
  weekReviewEndTitle,
} from '@/lib/v2/decks/weekReviewCopy';
import { toArDigits } from '@/lib/v2/formatAr';

export { shouldShowCustomSessionDone } from '@/components/v2/cards/reviewSessionHelpers';

type CardRow = {
  item_id: string;
  bucket: string;
  rating: string | null;
  face: CardFacePayload | null;
};

type TodayPayload = {
  status: string;
  current_day?: number;
  progress: { rated: number; total: number };
  tomorrow: number;
  return_after_break_line?: string | null;
  cards: CardRow[];
};

type CustomSessionCard = {
  item_id: string;
  kind: 'due' | 'new' | 'early';
  face: CardFacePayload | null;
};

type WeekBeforeCounts = {
  studied: number;
  learned: number;
  total: number;
};

type CustomSessionPayload = {
  deck_id: string;
  title_tl: string;
  title_ar: string;
  cards: CustomSessionCard[];
  empty_reason?: 'no_cards_today' | 'group_empty';
  group?: string;
  group_title_tl?: string;
  group_title_ar?: string;
  past_budget_line?: string | null;
  early_review?: boolean;
  next_review_label?: string;
  intensive_session?: boolean;
  /** Layer C */
  week?: number;
  level?: string;
  leftover?: number;
  rated_today_skipped?: number;
  before?: WeekBeforeCounts;
  no_streak?: boolean;
  include_new?: boolean;
  offset?: number;
};

type Face = 'front' | 'hint' | 'back';
type Rating = 'again' | 'hard' | 'easy' | 'know';

function isWeekDeckId(
  deckId: string | undefined,
): deckId is `week:${string}` {
  return Boolean(deckId?.startsWith('week:'));
}

function isCustomOrOfficialDeck(deckId: string | undefined): deckId is string {
  if (!deckId) return false;
  return (
    deckId.startsWith('custom:') ||
    deckId.startsWith('official:') ||
    /^[a-f0-9]{24}$/i.test(deckId)
  );
}

/** Per-deck session (due+new), not the curriculum daily 15. */
function isDeckSessionMode(deckId: string | undefined): deckId is string {
  if (!deckId) return false;
  if (deckId.startsWith('day:')) return true;
  if (isWeekDeckId(deckId)) return true;
  return isCustomOrOfficialDeck(deckId);
}

function parseWeekDeckId(deckId: string): {
  level: 'A1' | 'A2' | 'B1';
  week: number;
} | null {
  // week:A1:8
  const m = /^week:(A1|A2|B1):(\d+)$/.exec(deckId);
  if (!m) return null;
  return { level: m[1] as 'A1' | 'A2' | 'B1', week: Number(m[2]) };
}

function ContinueStudyStrip({
  deckId,
  position,
  total,
  dayOverride,
}: {
  deckId: string;
  position: number;
  total: number;
  dayOverride: number | null;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F2F5F4] px-3 py-2">
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
        كمّل المذاكرة · {toArDigits(position)} من {toArDigits(total)}
      </p>
      <Link
        href={cardsHref('/cards/review', dayOverride, {
          deck: deckId,
          mode: 'browse',
        })}
        className="font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-primary"
      >
        تصفّح
      </Link>
    </div>
  );
}

function newAnswerId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function ReviewSession({
  dayOverride,
  deckId,
  itemId,
  previewFace,
  itemIds,
  group,
  mode,
  dailySession,
  isAdmin = false,
  weekIncludeNew = false,
  weekOffset = 0,
}: {
  dayOverride: number | null;
  deckId?: string;
  itemId?: string;
  previewFace?: CardFacePayload | null;
  /** Limit a deck session to these item ids (micro clip review). */
  itemIds?: string[];
  /** Official/work deck group id (e.g. verbs). */
  group?: string;
  /** 21 §6: study writes SRS; browse flips only; early = راجع بدري. */
  mode?: 'study' | 'browse' | 'early';
  /** Path-home morning/evening slot (21-daily-review). */
  dailySession?: 'morning' | 'evening';
  /** Admin-only scene image regenerate on work/levels cards. */
  isAdmin?: boolean;
  /** Layer C: optional new cards from the week. */
  weekIncludeNew?: boolean;
  /** Layer C: continue offset for «كمّل». */
  weekOffset?: number;
}) {
  const deckSessionMode = isDeckSessionMode(deckId);
  const customMode = deckSessionMode;
  const weekMode = isWeekDeckId(deckId);
  const needsGate =
    Boolean(deckId) &&
    isCustomOrOfficialDeck(deckId) &&
    !deckId.startsWith('day:') &&
    !weekMode;

  const [activeMode, setActiveMode] = useState<
    'study' | 'browse' | 'early' | null
  >(() => mode ?? null);
  const [needsChoice, setNeedsChoice] = useState(false);
  const [choiceBusy, setChoiceBusy] = useState(false);
  const [choiceMeta, setChoiceMeta] = useState<{
    title_ar: string;
    title_tl: string;
    card_count: number;
  } | null>(null);
  const [deckStudyState, setDeckStudyState] = useState<string>('none');
  const [deckStateReady, setDeckStateReady] = useState(() => {
    if (!needsGate) return true;
    if (mode === 'study' || mode === 'browse' || mode === 'early') return false;
    return false;
  });
  const browseOnly = (activeMode ?? mode) === 'browse';
  const earlyMode = (activeMode ?? mode) === 'early';

  const [data, setData] = useState<TodayPayload | null>(null);
  const [deckMeta, setDeckMeta] = useState<DeckDetail | null | undefined>(
    deckId && !customMode ? undefined : null,
  );
  const [customSession, setCustomSession] = useState<CustomSessionPayload | null>(
    null,
  );
  const [customIndex, setCustomIndex] = useState(0);
  const [customRated, setCustomRated] = useState(0);
  const [customDone, setCustomDone] = useState(false);
  /** Remaining item ids for in-session relearn (21 §6.2.1). */
  const [customQueue, setCustomQueue] = useState<string[]>([]);
  const againCountsRef = useRef(new Map<string, number>());
  const showCountsRef = useRef(new Map<string, number>());
  /** Lock session after first load so effects don't reset mid-session. */
  const sessionLockedRef = useRef(false);
  const [face, setFace] = useState<Face>('front');
  const [hintUsed, setHintUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deckMenuOpen, setDeckMenuOpen] = useState(false);
  const [pickBusy, setPickBusy] = useState(false);
  const [pickedItems, setPickedItems] = useState<Set<string>>(() => new Set());
  const [pauseBusy, setPauseBusy] = useState(false);
  const [weekAfter, setWeekAfter] = useState<WeekBeforeCounts | null>(null);
  const weekAfterFetched = useRef(false);
  const playedOnFlip = useRef<string | null>(null);
  /** item_ids with a rating POST in flight — blocks double-tap, not the next card. */
  const ratingInFlight = useRef(new Set<string>());

  const bareDeckId = deckId
    ? deckId.replace(/^(custom|official):/, '')
    : '';
  const deckKind = deckId?.startsWith('custom:') ? 'custom' : 'official';

  const reloadToday = useCallback(async () => {
    if (dailySession) {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const sp = new URLSearchParams({
        play: '1',
        session: dailySession,
        tz,
      });
      const res = await fetch(`/api/v2/daily-review?${sp.toString()}`, {
        headers: { 'x-timezone': tz },
      });
      if (res.status === 409) {
        const body = (await res.json()) as {
          soft_lock_needed?: boolean;
          soft_lock?: {
            message: string;
            continue_label: string;
            wait_label: string;
          };
        };
        if (body.soft_lock_needed && body.soft_lock) {
          const go = window.confirm(
            `${body.soft_lock.message}\n\n${body.soft_lock.continue_label}؟`,
          );
          if (go) {
            await fetch('/api/v2/daily-review', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: 'ack_soft_lock', tz }),
            });
            const retry = await fetch(`/api/v2/daily-review?${sp.toString()}`, {
              headers: { 'x-timezone': tz },
            });
            if (!retry.ok) throw new Error(String(retry.status));
            const payload = (await retry.json()) as {
              progress: { rated: number; total: number };
              cards: CardRow[];
            };
            return {
              status: 'open',
              progress: payload.progress,
              tomorrow: 0,
              cards: payload.cards,
            } satisfies TodayPayload;
          }
          throw new Error('evening_locked');
        }
        throw new Error('evening_locked');
      }
      if (!res.ok) throw new Error(String(res.status));
      const payload = (await res.json()) as {
        progress: { rated: number; total: number };
        cards: CardRow[];
      };
      return {
        status: 'open',
        progress: payload.progress,
        tomorrow: 0,
        cards: payload.cards,
      } satisfies TodayPayload;
    }
    const res = await fetch(`/api/v2/cards/today${apiQuery(dayOverride)}`);
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()) as TodayPayload;
  }, [dayOverride, dailySession]);

  const loadDeckSession = useCallback(async () => {
    if (!deckId) throw new Error('missing_deck');
    if (isWeekDeckId(deckId)) {
      const parsed = parseWeekDeckId(deckId);
      if (!parsed) throw new Error('bad_week');
      const sp = new URLSearchParams({
        level: parsed.level,
        week: String(parsed.week),
      });
      if (weekIncludeNew) sp.set('include_new', '1');
      if (weekOffset > 0) sp.set('offset', String(weekOffset));
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await fetch(`/api/v2/levels/week-session?${sp}`, {
        headers: { 'x-timezone': tz },
      });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as CustomSessionPayload;
    }
    const base = deckId.startsWith('day:')
      ? `/api/v2/decks/${encodeURIComponent(deckId)}/session`
      : `/api/v2/custom-decks/${encodeURIComponent(deckId)}/session`;
    const sp = new URLSearchParams();
    if (itemIds && itemIds.length > 0) {
      sp.set('items', itemIds.join(','));
    }
    if (group) sp.set('group', group);
    const resolved = activeMode ?? mode;
    if (resolved === 'browse') sp.set('browse', '1');
    if (resolved === 'early') sp.set('early', '1');
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    const res = await fetch(`${base}${qs}`);
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()) as CustomSessionPayload;
  }, [deckId, itemIds, group, activeMode, mode, weekIncludeNew, weekOffset]);

  const postDeckAction = useCallback(
    async (action: 'study' | 'browse') => {
      if (!bareDeckId) return;
      await fetch('/api/v2/user-decks/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: bareDeckId,
          deck_kind: deckKind,
          action,
        }),
      });
    },
    [bareDeckId, deckKind],
  );

  useEffect(() => {
    if (customMode) return;
    let cancelled = false;
    (async () => {
      try {
        const payload = await reloadToday();
        if (cancelled) return;
        setData(payload);
      } catch {
        if (!cancelled) setError('failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customMode, reloadToday]);

  /** Resolve study/browse/early: deep-link mode, or GET state → choice / continue. */
  useEffect(() => {
    if (!needsGate || !deckId) {
      setDeckStateReady(true);
      return;
    }
    let cancelled = false;
    (async () => {
      if (mode === 'early') {
        if (!cancelled) {
          setActiveMode('early');
          setNeedsChoice(false);
          setDeckStateReady(true);
        }
        return;
      }
      if (mode === 'study' || mode === 'browse') {
        try {
          await postDeckAction(mode);
        } catch {
          // Non-fatal.
        }
        if (!cancelled) {
          setActiveMode(mode);
          setNeedsChoice(false);
          setDeckStateReady(true);
        }
        return;
      }
      try {
        const res = await fetch(
          `/api/v2/user-decks/state?deck_id=${encodeURIComponent(bareDeckId)}`,
        );
        const body = (await res.json().catch(() => ({}))) as {
          state?: string;
        };
        const state = body.state ?? 'none';
        if (cancelled) return;
        setDeckStudyState(state);
        if (state === 'studying') {
          setActiveMode('study');
          setNeedsChoice(false);
          setDeckStateReady(true);
        } else if (state === 'browsing') {
          setNeedsChoice(true);
          setDeckStateReady(false);
        } else {
          // none | browsing | paused → choice screen (21 §6.0)
          setNeedsChoice(true);
          setDeckStateReady(false);
        }
      } catch {
        if (!cancelled) {
          setNeedsChoice(true);
          setDeckStateReady(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsGate, deckId, mode, bareDeckId, postDeckAction]);

  async function pauseStudying() {
    if (!bareDeckId || pauseBusy) return;
    setPauseBusy(true);
    setDeckMenuOpen(false);
    try {
      await fetch('/api/v2/user-decks/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: bareDeckId,
          deck_kind: deckKind,
          action: 'pause',
        }),
      });
      setDeckStudyState('paused');
    } finally {
      setPauseBusy(false);
    }
  }

  async function pickItemForStudy(itemIdPick: string) {
    if (!bareDeckId || pickBusy) return;
    setPickBusy(true);
    try {
      const res = await fetch('/api/v2/user-decks/pick-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: bareDeckId,
          item_id: itemIdPick,
          deck_kind: deckKind,
        }),
      });
      if (res.ok) {
        setPickedItems((prev) => new Set(prev).add(itemIdPick));
      }
    } finally {
      setPickBusy(false);
    }
  }

  function advanceBrowse() {
    if (!card || busy) return;
    const rest = customQueue.slice(1);
    setCustomQueue(rest);
    if (rest.length === 0) {
      setCustomDone(true);
    } else {
      setCustomIndex((i) => i + 1);
      setFace('front');
      setHintUsed(false);
      playedOnFlip.current = null;
    }
  }

  async function chooseMode(choice: 'study' | 'browse') {
    if (choiceBusy) return;
    setChoiceBusy(true);
    try {
      await postDeckAction(choice);
    } catch {
      // Still open the session.
    }
    sessionLockedRef.current = false;
    setCustomSession(null);
    setCustomQueue([]);
    setCustomRated(0);
    setCustomDone(false);
    againCountsRef.current = new Map();
    showCountsRef.current = new Map();
    setActiveMode(choice);
    setNeedsChoice(false);
    setDeckStateReady(true);
    setChoiceBusy(false);
  }

  useEffect(() => {
    if (!weekMode || !customDone || !deckId || weekAfterFetched.current) return;
    const parsed = parseWeekDeckId(deckId);
    if (!parsed) return;
    weekAfterFetched.current = true;
    let cancelled = false;
    void fetch(
      `/api/v2/levels/week-session?level=${parsed.level}&week=${parsed.week}&progress=1`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { before?: WeekBeforeCounts } | null) => {
        if (!cancelled && data?.before) setWeekAfter(data.before);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [weekMode, customDone, deckId]);

  useEffect(() => {
    if (!needsChoice || !deckId || !isCustomOrOfficialDeck(deckId)) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/v2/decks/${encodeURIComponent(deckId)}${apiQuery(dayOverride)}`,
        );
        if (!res.ok) return;
        const detail = (await res.json()) as DeckDetail & {
          title_ar?: string;
          title_tl?: string;
          total?: number;
          items?: unknown[];
        };
        if (cancelled) return;
        setChoiceMeta({
          title_ar: String(detail.title_ar ?? ''),
          title_tl: String(detail.title_tl ?? ''),
          card_count: Number(
            detail.total ??
              (Array.isArray(detail.items) ? detail.items.length : 0),
          ),
        });
      } catch {
        // Titles optional on choice screen.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsChoice, deckId, dayOverride]);

  useEffect(() => {
    if (!customMode || !deckId || !deckStateReady || needsChoice) return;
    // U3: queue is built once; never reset mid-session or after done.
    if (sessionLockedRef.current) return;
    let cancelled = false;
    (async () => {
      try {
        const session = await loadDeckSession();
        if (cancelled || sessionLockedRef.current) return;
        const cards = session.cards.filter((row) => Boolean(row.face));
        setCustomSession({ ...session, cards });
        setCustomQueue(cards.map((c) => c.item_id));
        setCustomIndex(0);
        setCustomRated(0);
        againCountsRef.current = new Map();
        showCountsRef.current = new Map();
        // Empty queue → idle/empty, not a fake «خلّصت ٠».
        setCustomDone(false);
        sessionLockedRef.current = true;
      } catch {
        if (!cancelled) setError('failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customMode, deckId, loadDeckSession, deckStateReady, needsChoice, activeMode]);

  function startEarlyReview() {
    sessionLockedRef.current = false;
    setCustomSession(null);
    setCustomQueue([]);
    setCustomIndex(0);
    setCustomRated(0);
    setCustomDone(false);
    againCountsRef.current = new Map();
    showCountsRef.current = new Map();
    setActiveMode('early');
    setNeedsChoice(false);
    setDeckStateReady(true);
    setFace('front');
    setError(null);
  }

  useEffect(() => {
    if (customMode || !deckId) {
      if (!deckId) setDeckMeta(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/v2/decks/${encodeURIComponent(deckId)}${apiQuery(dayOverride)}`,
        );
        if (!res.ok) throw new Error(String(res.status));
        const detail = (await res.json()) as DeckDetail;
        if (!cancelled) setDeckMeta(detail);
      } catch {
        if (!cancelled) setDeckMeta(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customMode, deckId, dayOverride]);

  const deckIds = !deckId || customMode
    ? new Set<string>()
    : deckMeta === undefined
      ? null
      : new Set((deckMeta?.items ?? []).map((row) => row.item_id));

  const pool = (data?.cards ?? []).filter((row) => {
    if (itemId) return row.item_id === itemId;
    // Skip unhydratable rows so a null face never blocks the session.
    if (!row.face) return false;
    if (deckId && !customMode) return deckIds?.has(row.item_id) ?? false;
    return true;
  });
  const open = pool.filter((row) => !row.rating);
  const curriculumCard = open[0];
  // U3: never fall back to the original cards list when the queue is empty.
  const customCardId = customMode ? customQueue[0] : undefined;
  const customCard = customCardId
    ? customSession?.cards.find((c) => c.item_id === customCardId)
    : undefined;
  const lookup =
    !customMode &&
    Boolean(itemId) &&
    data != null &&
    !data.cards.some((c) => c.item_id === itemId);

  const card = customMode ? customCard : curriculumCard;
  const activeFace =
    card?.face ?? (lookup ? previewFace ?? null : null);
  const playId =
    card?.item_id ?? (lookup ? itemId : undefined);

  const total = customMode
    ? (customSession?.cards.length ?? 0)
    : itemId
      ? 1
      : pool.length;
  const ratedInPool = customMode
    ? customRated
    : pool.filter((c) => c.rating).length;
  const remainingUnrated = open.length;
  const fullDone =
    !customMode &&
    data != null &&
    (data.status === 'done' ||
      isDailyReviewQueueDone({
        remainingUnrated,
        totalPlayable: pool.length,
      }) ||
      (data.cards.length > 0 && pool.length === 0 && !itemId));
  const deckMiss =
    !customMode &&
    Boolean(deckId) &&
    deckIds != null &&
    data != null &&
    !data.cards.some((c) => deckIds.has(c.item_id) && Boolean(c.face));

  useEffect(() => {
    if (face !== 'back' || !activeFace?.tl || !playId) return;
    if (playedOnFlip.current === playId) return;
    playedOnFlip.current = playId;
    void fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: activeFace.tl, lang: 'pt' }),
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => URL.revokeObjectURL(url);
        void audio.play().catch(() => URL.revokeObjectURL(url));
      })
      .catch(() => undefined);
  }, [face, playId, activeFace?.tl]);

  function rate(rating: Rating) {
    if (!card || busy) return;
    if (hintUsed && (rating === 'easy' || rating === 'know')) return;
    const itemIdRated = card.item_id;
    if (ratingInFlight.current.has(itemIdRated)) return;
    ratingInFlight.current.add(itemIdRated);
    setBusy(true);
    setError(null);

    if (customMode && deckId) {
      const nextRated = customRated + 1;
      const plan = earlyMode
        ? EARLY_REVIEW_RELEARN
        : customSession?.intensive_session
          ? WORK_INTENSIVE_RELEARN
          : DECK_SESSION_RELEARN;
      const advanced = advanceDeckSessionQueue({
        queue: customQueue,
        item_id: itemIdRated,
        rating,
        againCounts: againCountsRef.current,
        showCounts: showCountsRef.current,
        plan,
      });
      againCountsRef.current = advanced.againCounts;
      showCountsRef.current = advanced.showCounts;
      const nextQueue = advanced.remaining;
      setCustomQueue(nextQueue);
      setCustomRated(nextRated);
      // Streak ≥10 is marked server-side in /api/v2/answers (deck_session_streak).
      if (advanced.done) {
        setCustomDone(true);
      } else {
        setCustomIndex((i) => i + 1);
        setFace('front');
        setHintUsed(false);
        playedOnFlip.current = null;
      }
      setBusy(false);

      if (browseOnly) {
        ratingInFlight.current.delete(itemIdRated);
        return;
      }

      const answerDay = deckId.startsWith('day:')
        ? Number(deckId.slice(4)) || 1
        : 1;
      void fetch('/api/v2/answers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'card_review',
          answer_id: newAnswerId(),
          day: answerDay,
          item_id: itemIdRated,
          rating,
          deck_id: deckId,
          hint: hintUsed,
          early_review:
            earlyMode ||
            customCard?.kind === 'early' ||
            (!weekMode && customCard?.kind === 'due'),
        }),
      })
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
        })
        .catch(() => {
          // 25 §3: put back only this card; never restore an older queue.
          setCustomQueue((cur) => requeueFailedSaveCard(cur, itemIdRated));
          setCustomDone(false);
          setError('rate_failed');
        })
        .finally(() => {
          ratingInFlight.current.delete(itemIdRated);
        });
      return;
    }

    const usedHint = hintUsed;
    const answerDay = data?.current_day ?? dayOverride ?? 1;
    setData((cur) => {
      if (!cur) return cur;
      const cards = cur.cards.map((row) =>
        row.item_id === itemIdRated ? { ...row, rating } : row,
      );
      const playable = cards.filter((c) => Boolean(c.face));
      const rated = playable.filter((c) => c.rating).length;
      const allRated =
        playable.length > 0 && playable.every((c) => c.rating);
      return {
        ...cur,
        cards,
        progress: { rated, total: playable.length },
        status: allRated ? 'done' : cur.status,
      };
    });
    setFace('front');
    setHintUsed(false);
    playedOnFlip.current = null;
    setBusy(false);

    // Item state + answer log via /api/v2/answers; deck progress via cards/review.
    void fetch('/api/v2/answers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'card_review',
        answer_id: newAnswerId(),
        day: answerDay,
        item_id: itemIdRated,
        rating,
        hint: usedHint,
      }),
    }).catch(() => {
      // Log/SRS best-effort; deck route still owns session resume.
    });

    // Do not reload /today after accept — job may not have applied yet.
    void fetch(`/api/v2/cards/${encodeURIComponent(itemIdRated)}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating }),
    })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
      })
      .catch(() => {
        setData((cur) => {
          if (!cur) return cur;
          const cards = cur.cards.map((row) =>
            row.item_id === itemIdRated ? { ...row, rating: null } : row,
          );
          const playable = cards.filter((c) => Boolean(c.face));
          const rated = playable.filter((c) => c.rating).length;
          return {
            ...cur,
            cards,
            progress: { rated, total: playable.length },
            status: 'open',
          };
        });
        setFace('back');
        setError('rate_failed');
      })
      .finally(() => {
        ratingInFlight.current.delete(itemIdRated);
      });
  }

  if (needsChoice && customMode && deckId) {
    return (
      <main className="flex flex-1 flex-col gap-6 px-4 py-8">
        <Link
          href={cardsHref('/cards', dayOverride)}
          className="inline-flex min-h-11 w-fit items-center gap-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary"
        >
          <Icon name="arrow_forward" size={20} />
          رجوع
        </Link>
        <div className="space-y-2 text-center">
          <h1 className="font-[family-name:var(--font-v2-arabic)] text-2xl font-bold text-v2-ink">
            {choiceMeta?.title_ar || 'المجموعة'}
          </h1>
          {choiceMeta?.title_tl ? (
            <p
              dir="ltr"
              className="font-[family-name:var(--font-v2-target)] text-base text-[#5F6B67]"
            >
              {choiceMeta.title_tl}
            </p>
          ) : null}
          {choiceMeta && choiceMeta.card_count > 0 ? (
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-[#5F6B67]">
              {toArDigits(choiceMeta.card_count)} كارت
            </p>
          ) : null}
        </div>
        <div className="space-y-3 rounded-2xl border border-[#D5DEDA] bg-white p-4">
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm leading-6 text-v2-ink">
            <strong>ذاكر:</strong> الكروت تدخل مراجعتك اليومية · حوالي +٣ دقايق
            في اليوم
          </p>
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm leading-6 text-[#5F6B67]">
            <strong>تصفّح:</strong> تقلّب الكروت بس، من غير ما تدخل المراجعة
          </p>
        </div>
        <div className="mt-auto flex flex-col gap-3 pb-4">
          <PrimaryButton
            className="w-full"
            disabled={choiceBusy}
            onClick={() => void chooseMode('study')}
          >
            ذاكر
          </PrimaryButton>
          <button
            type="button"
            disabled={choiceBusy}
            onClick={() => void chooseMode('browse')}
            className="flex min-h-11 w-full items-center justify-center rounded-xl bg-[#F2F5F4] font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary disabled:opacity-50"
          >
            تصفّح
          </button>
        </div>
      </main>
    );
  }

  const loading = customMode
    ? (!deckStateReady || !customSession) && !error
    : !data || (Boolean(deckId) && deckMeta === undefined);

  if (error && (customMode ? !customSession : !data)) {
    return (
      <p className="p-4 font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
        مش قادرين نفتح المراجعة.
      </p>
    );
  }

  if (loading) {
    return <ScreenLoading fullScreen label="بنجهّز الجلسة…" />;
  }

  if (
    customMode &&
    customSession &&
    !weekMode &&
    shouldShowDeckSessionIdle({
      cardsLength: customSession.cards.length,
      customDone,
      customRated,
      browseOnly,
      earlyMode,
    })
  ) {
    const nextLabel = customSession.next_review_label ?? 'بكرة';
    const idleMsg =
      customSession.empty_reason === 'group_empty'
        ? 'المجموعة دي فاضية.'
        : deckSessionIdleLine(nextLabel);
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
        <p className="font-[family-name:var(--font-v2-arabic)] text-lg text-v2-primary">
          {idleMsg}
        </p>
        <div className="flex flex-col items-center gap-3">
          <PrimaryButton href={cardsHref('/cards', dayOverride)}>
            تمام
          </PrimaryButton>
          {deckId ? (
            <Link
              href={cardsHref('/cards/review', dayOverride, {
                deck: deckId,
                mode: 'browse',
                group: customSession.group ?? group,
              })}
              className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary"
            >
              تصفّح
            </Link>
          ) : null}
          {customSession.empty_reason !== 'group_empty' ? (
            <button
              type="button"
              onClick={startEarlyReview}
              className="font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-ink-muted underline-offset-2 hover:underline"
            >
              راجع بدري
            </button>
          ) : null}
        </div>
      </main>
    );
  }

  if (
    customMode &&
    customSession &&
    customSession.cards.length === 0 &&
    !customDone &&
    (browseOnly || earlyMode || weekMode)
  ) {
    if (weekMode && deckId && !weekIncludeNew) {
      return (
        <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
          <p className="font-[family-name:var(--font-v2-arabic)] text-lg text-v2-primary">
            مفيش حاجة تتراجع في الأسبوع ده دلوقتي
          </p>
          {(customSession.rated_today_skipped ?? 0) > 0 ? (
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
              {toArDigits(customSession.rated_today_skipped ?? 0)} كارت اتراجع
              النهارده
            </p>
          ) : null}
          <Link
            href={cardsHref('/cards/review', dayOverride, {
              deck: deckId,
              mode: 'study',
              include_new: '1',
            })}
            className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary"
          >
            ضيف كروت جديدة من الأسبوع
          </Link>
          <PrimaryButton href={cardsHref('/cards', dayOverride)}>
            تمام
          </PrimaryButton>
        </main>
      );
    }
    const emptyMsg =
      customSession.empty_reason === 'group_empty'
        ? 'المجموعة دي فاضية.'
        : earlyMode
          ? deckSessionIdleLine(customSession.next_review_label ?? 'بكرة')
          : group
            ? 'مفيش كروت للنهارده في المجموعة دي'
            : 'مفيش كروت للنهارده';
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
        <p className="font-[family-name:var(--font-v2-arabic)] text-lg text-v2-primary">
          {emptyMsg}
        </p>
        <PrimaryButton href={cardsHref('/cards', dayOverride)}>
          تمام
        </PrimaryButton>
      </main>
    );
  }

  if (
    customMode &&
    shouldShowCustomSessionDone({
      cardsLength: customSession?.cards.length ?? 0,
      customDone,
      customRated,
      queueLength: customQueue.length,
    })
  ) {
    const titleAr =
      customSession?.title_ar?.trim() ||
      choiceMeta?.title_ar ||
      'الديك';
    const counts = summarizeSessionCards(
      (customSession?.cards ?? []).map((c) => ({
        item_id: c.item_id,
        kind: c.kind === 'early' ? 'due' : c.kind,
      })),
    );
    const nextLabel = customSession?.next_review_label ?? 'بكرة';
    const weekNum = customSession?.week;
    const doneTitle =
      weekMode && weekNum
        ? weekReviewEndTitle(weekNum)
        : dailySession
          ? 'خلصت مراجعة النهارده 🔥'
          : deckSessionSummaryTitle(titleAr);

    const leftover = customSession?.leftover ?? 0;
    const skipped = customSession?.rated_today_skipped ?? 0;
    const before = customSession?.before;
    const after = weekAfter ?? before;

    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
        <Icon name="check_circle" size={32} className="text-v2-primary" />
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl font-bold text-v2-primary">
          {doneTitle}
        </h1>
        <div className="space-y-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          <p>جديد: {toArDigits(counts.newCount)}</p>
          <p>مراجعة: {toArDigits(counts.reviewCount)}</p>
          <p>{deckSessionNextReviewLine(nextLabel)}</p>
          {weekMode && before && after ? (
            <p>{weekProgressDeltaLine(before, after)}</p>
          ) : null}
          {weekMode && skipped > 0 ? (
            <p>{toArDigits(skipped)} كارت اتراجع النهارده</p>
          ) : null}
        </div>
        <div className="flex flex-col items-center gap-3">
          <PrimaryButton
            href={
              weekMode
                ? cardsHref('/cards', dayOverride)
                : deckId
                  ? cardsHref(`/cards/deck/${deckId}`, dayOverride, {
                      group: customSession?.group ?? group,
                    })
                  : cardsHref('/cards', dayOverride)
            }
          >
            تمام
          </PrimaryButton>
          {weekMode && leftover > 0 && deckId ? (
            <Link
              href={cardsHref('/cards/review', dayOverride, {
                deck: deckId,
                include_new: weekIncludeNew ? '1' : undefined,
                offset: String(
                  (customSession?.offset ?? 0) +
                    (customSession?.cards.length ?? 0),
                ),
              })}
              className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary"
            >
              كمّل · {toArDigits(leftover)} كارت
            </Link>
          ) : null}
          {!weekMode && deckId ? (
            <Link
              href={cardsHref('/cards/review', dayOverride, {
                deck: deckId,
                mode: 'browse',
                group: customSession?.group ?? group,
              })}
              className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary"
            >
              تصفّح الكروت
            </Link>
          ) : null}
        </div>
      </main>
    );
  }

  if (fullDone && !itemId && !deckId) {
    return (
      <EndScreen
        total={data!.progress.total}
        tomorrow={data!.tomorrow}
        dayOverride={dayOverride}
        dailyDone={Boolean(dailySession)}
      />
    );
  }

  if (deckMiss) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
        <p className="font-[family-name:var(--font-v2-arabic)] text-lg text-v2-primary">
          مفيش كروت من الموقف ده في مراجعة النهارده
        </p>
        <PrimaryButton href={cardsHref('/cards', dayOverride)}>
          رجوع للكروت
        </PrimaryButton>
      </main>
    );
  }

  if (
    !customMode &&
    (deckId || itemId) &&
    !lookup &&
    open.length === 0
  ) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl font-bold text-v2-primary">
          خلّصت
        </h1>
        <PrimaryButton href={cardsHref('/cards', dayOverride)}>
          رجوع للكروت
        </PrimaryButton>
      </main>
    );
  }

  const showRating = Boolean(card) && !lookup;
  const position = lookup
    ? 1
    : Math.min(ratedInPool + (card ? 1 : 0), Math.max(total, 1));
  const progressValue = total ? ratedInPool / total : 0;
  const day = customMode
    ? deckId?.startsWith('day:')
      ? Number(deckId.slice(4)) || dayOverride || 1
      : null
    : (data?.current_day ?? dayOverride ?? 1);
  const headerTitle = customMode
    ? customSession?.group_title_tl?.trim() ||
      customSession?.group_title_ar?.trim() ||
      customSession?.title_tl?.trim() ||
      customSession?.title_ar?.trim() ||
      'راجع المجموعة دي'
    : reviewHeaderTitle(deckId, deckMeta);
  const closeHref =
    customMode && deckId
      ? cardsHref(`/cards/deck/${deckId}`, dayOverride, {
          group: customSession?.group ?? group,
        })
      : cardsHref('/cards', dayOverride);
  const pastBudgetLine =
    customMode && !browseOnly && customCard?.kind === 'new'
      ? customSession?.past_budget_line ??
        costLinePastBudget({
          extraNewCards: 1,
          avgReviewSeconds: 20,
          expectedReviewsNext7Days: 3,
        })
      : null;
  const breakLine =
    !customMode && !deckId && !itemId ? data?.return_after_break_line : null;
  const showPastBudget =
    Boolean(pastBudgetLine) &&
    customCard?.kind === 'new' &&
    Boolean(customSession?.past_budget_line);

  return (
    <main className="flex min-h-dvh flex-1 flex-col px-4 pt-4">
      <header className="mb-4 shrink-0 flex flex-col gap-2">
        {customMode && deckStudyState === 'studying' && deckId ? (
          <ContinueStudyStrip
            deckId={deckId}
            position={position}
            total={total}
            dayOverride={dayOverride}
          />
        ) : null}
        <div className="relative flex items-center gap-2">
          <Link
            href={closeHref}
            aria-label="قفل"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-v2-primary"
          >
            <Icon name="close" size={24} />
          </Link>
          <p className="min-w-0 flex-1 truncate font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary">
            {headerTitle} · {toArDigits(position)} / {toArDigits(total)}
          </p>
          {customMode && deckStudyState === 'studying' && bareDeckId ? (
            <button
              type="button"
              aria-label="قائمة الديك"
              onClick={() => setDeckMenuOpen((v) => !v)}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-v2-primary"
            >
              <Icon name="more_vert" size={24} />
            </button>
          ) : null}
          {deckMenuOpen ? (
            <div className="absolute end-0 top-12 z-20 min-w-[11rem] rounded-xl border border-[#D5DEDA] bg-white py-1 shadow-lg">
              <button
                type="button"
                disabled={pauseBusy}
                onClick={() => void pauseStudying()}
                className="block w-full px-4 py-2 text-end font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink disabled:opacity-50"
              >
                وقّف المذاكرة
              </button>
            </div>
          ) : null}
        </div>
        <ProgressBar value={progressValue} label="تقدم المراجعة" />
        {breakLine ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-[#5F6B67]">
            {breakLine}
          </p>
        ) : null}
        {showPastBudget && pastBudgetLine ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-[#5F6B67]">
            {pastBudgetLine}
          </p>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        <article className="flex w-full flex-col rounded-v2-card bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]">
          {face === 'front' || face === 'hint' ? (
            <FrontFace
              face={activeFace}
              showHint={face === 'hint'}
              onFlip={() => setFace('back')}
              onHint={() => {
                setHintUsed(true);
                setFace('hint');
              }}
            />
          ) : (
            <BackFace
              face={activeFace}
              hintUsed={hintUsed}
              day={day}
              deckId={customMode ? deckId : undefined}
              isAdmin={isAdmin}
            />
          )}
        </article>

        {lookup && face === 'back' ? (
          <PrimaryButton
            href={cardsHref('/cards', dayOverride)}
            className="mt-6 w-full"
          >
            رجوع
          </PrimaryButton>
        ) : null}
      </div>

      {face === 'back' && showRating && browseOnly ? (
        <div className="shrink-0 border-t border-v2-line bg-v2-paper px-0 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <button
            type="button"
            disabled={
              pickBusy ||
              !card ||
              pickedItems.has(card.item_id)
            }
            onClick={() => card && void pickItemForStudy(card.item_id)}
            className="min-h-11 w-full rounded-xl bg-[#F2F5F4] font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary disabled:opacity-50"
          >
            {card && pickedItems.has(card.item_id)
              ? '✓ في المذاكرة'
              : 'ضيفه للمذاكرة'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => advanceBrowse()}
            className="mt-2 min-h-11 w-full font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink"
          >
            الكارت اللي بعده
          </button>
        </div>
      ) : null}
      {face === 'back' && showRating && !browseOnly ? (
        <div className="shrink-0 border-t border-v2-line bg-v2-paper px-0 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <p className="text-center font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
            {hintUsed
              ? 'التلميح قفل التقييم على صعب أو متوسط'
              : 'قدّر قد إيه كانت سهلة'}
          </p>
          <div className="mt-2 grid grid-cols-3 gap-3" dir="rtl">
            <RateBtn
              label="صعب"
              icon="replay"
              disabled={busy}
              onClick={() => void rate('again')}
            />
            <RateBtn
              label="متوسط"
              icon="sentiment_neutral"
              disabled={busy}
              onClick={() => void rate('hard')}
            />
            <RateBtn
              label="سهل"
              icon="sentiment_very_satisfied"
              disabled={busy || hintUsed}
              onClick={() => void rate('easy')}
            />
          </div>
          <button
            type="button"
            disabled={busy || hintUsed}
            onClick={() => void rate('know')}
            className="mt-1 min-h-11 w-full font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted disabled:opacity-40"
          >
            عارفها
          </button>
        </div>
      ) : null}
    </main>
  );
}

function reviewHeaderTitle(
  deckId: string | undefined,
  deckMeta: DeckDetail | null | undefined,
): string {
  if (!deckId) return 'كروت النهارده';
  if (deckId === 'weak') return 'اللي بتغلط فيه';
  if (deckMeta?.title_tl?.trim()) return deckMeta.title_tl.trim();
  if (deckMeta?.title_ar?.trim()) return deckMeta.title_ar.trim();
  return 'كروت النهارده';
}

function EndScreen({
  total,
  tomorrow,
  dayOverride,
  dailyDone,
}: {
  total: number;
  tomorrow: number;
  dayOverride: number | null;
  dailyDone?: boolean;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
      <Icon name="check_circle" size={32} className="text-v2-primary" />
      <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl font-bold text-v2-primary">
        {dailyDone
          ? dailyReviewSessionDoneLine()
          : `خلّصت ${toArDigits(total)} · بكرة ${toArDigits(tomorrow)}`}
      </h1>
      <PrimaryButton href={cardsHref('/cards', dayOverride)}>
        تمام
      </PrimaryButton>
    </main>
  );
}
