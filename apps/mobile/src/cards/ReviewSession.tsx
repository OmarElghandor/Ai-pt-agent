import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CardFaceLookupSchema,
  CardsTodaySchema,
  DECK_SESSION_RELEARN,
  DeckDetailSchema,
  DeckSessionSchema,
  DailyReviewPlaySchema,
  EARLY_REVIEW_RELEARN,
  UserDeckStateSchema,
  WORK_INTENSIVE_RELEARN,
  advanceDeckSessionQueue,
  isDailyReviewQueueDone,
  requeueFailedSaveCard,
  shouldShowCustomSessionDone,
  shouldShowDeckSessionIdle,
  summarizeSessionCards,
  tokens,
  type CardFace,
  type CardRating,
  type CardsToday,
  type DeckDetail,
  type DeckSession,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { Icon } from '../ui/Icon';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { postCardReview } from './answers';
import { BackFace, FrontFace } from './CardFaces';
import { cardsDeckHref, cardsReviewHref } from './href';
import { scheduleEveningReviewNotification } from './notifications';
import { playCardTts, stopCardAudio } from './tts';
import { deviceTimeZone, tzHeaders } from './tz';

type Face = 'front' | 'hint' | 'back';
type Mode = 'study' | 'browse' | 'early';

function isWeekDeckId(deckId: string | undefined): boolean {
  return Boolean(deckId?.startsWith('week:'));
}

function isCustomOrOfficialDeck(deckId: string | undefined): boolean {
  if (!deckId) return false;
  return (
    deckId.startsWith('custom:') ||
    deckId.startsWith('official:') ||
    /^[a-f0-9]{24}$/i.test(deckId)
  );
}

function isDeckSessionMode(deckId: string | undefined): boolean {
  if (!deckId) return false;
  if (deckId.startsWith('day:')) return true;
  if (isWeekDeckId(deckId)) return true;
  return isCustomOrOfficialDeck(deckId);
}

function parseWeekDeckId(deckId: string): {
  level: 'A1' | 'A2' | 'B1';
  week: number;
} | null {
  const m = /^week:(A1|A2|B1):(\d+)$/.exec(deckId);
  if (!m) return null;
  return { level: m[1] as 'A1' | 'A2' | 'B1', week: Number(m[2]) };
}

export function ReviewSession({
  dailySession,
  deckId,
  itemId,
  itemIds,
  group,
  mode,
  weekIncludeNew = false,
  weekOffset = 0,
}: {
  dailySession?: 'morning' | 'evening';
  deckId?: string;
  itemId?: string;
  itemIds?: string[];
  group?: string;
  mode?: Mode;
  weekIncludeNew?: boolean;
  weekOffset?: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const deckSessionMode = isDeckSessionMode(deckId);
  // Item tap is a lookup/preview of one card, same as web `/cards/review?item=`.
  const customMode = deckSessionMode && !itemId;
  const weekMode = isWeekDeckId(deckId);
  const needsGate =
    Boolean(deckId) &&
    !itemId &&
    isCustomOrOfficialDeck(deckId) &&
    !deckId?.startsWith('day:') &&
    !weekMode;

  const [activeMode, setActiveMode] = useState<Mode | null>(mode ?? null);
  const [needsChoice, setNeedsChoice] = useState(false);
  const [choiceBusy, setChoiceBusy] = useState(false);
  const [choiceMeta, setChoiceMeta] = useState<{
    title_ar: string;
    title_tl: string;
    card_count: number;
  } | null>(null);
  const [deckStudyState, setDeckStudyState] = useState('none');
  const [deckStateReady, setDeckStateReady] = useState(!needsGate);
  const gateReady = !needsGate || deckStateReady;
  const browseOnly = (activeMode ?? mode) === 'browse';
  const earlyMode = (activeMode ?? mode) === 'early';

  const [data, setData] = useState<CardsToday | null>(null);
  const [loadedDeckMeta, setLoadedDeckMeta] = useState<
    DeckDetail | null | undefined
  >(deckId && !customMode ? undefined : null);
  const deckMeta = !deckId || customMode ? null : loadedDeckMeta;
  const [customSession, setCustomSession] = useState<DeckSession | null>(null);
  const [customRated, setCustomRated] = useState(0);
  const [customDone, setCustomDone] = useState(false);
  const [customQueue, setCustomQueue] = useState<string[]>([]);
  const againCountsRef = useRef(new Map<string, number>());
  const showCountsRef = useRef(new Map<string, number>());
  const sessionLockedRef = useRef(false);
  const [face, setFace] = useState<Face>('front');
  const [hintUsed, setHintUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deckMenuOpen, setDeckMenuOpen] = useState(false);
  const [pickBusy, setPickBusy] = useState(false);
  const [pickedItems, setPickedItems] = useState<Set<string>>(() => new Set());
  const [pauseBusy, setPauseBusy] = useState(false);
  const [weekAfter, setWeekAfter] = useState<{
    studied: number;
    learned: number;
    total: number;
  } | null>(null);
  const weekAfterFetched = useRef(false);
  const playedOnFlip = useRef<string | null>(null);
  const ratingInFlight = useRef(new Set<string>());
  const [preview, setPreview] = useState<{
    itemId: string;
    face: CardFace | null;
  } | null>(null);
  const [targetLang, setTargetLang] = useState('pt-PT');
  const [currentDay, setCurrentDay] = useState(1);

  const bareDeckId = deckId ? deckId.replace(/^(custom|official):/, '') : '';
  const deckKind = deckId?.startsWith('custom:') ? 'custom' : 'official';

  useEffect(() => {
    void apiFetch('/api/v2/me/summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((raw: { target_lang?: string; current_day?: number | null } | null) => {
        if (raw?.target_lang) setTargetLang(raw.target_lang);
        if (raw?.current_day) setCurrentDay(raw.current_day);
      })
      .catch(() => undefined);
  }, []);

  const reloadToday = useCallback(async () => {
    if (dailySession) {
      const tz = deviceTimeZone();
      const sp = new URLSearchParams({
        play: '1',
        session: dailySession,
        tz,
      });
      const res = await apiFetch(`/api/v2/daily-review?${sp}`, {
        headers: tzHeaders(),
      });
      if (res.status === 409) {
        await apiFetch('/api/v2/daily-review', {
          method: 'POST',
          body: JSON.stringify({ action: 'ack_soft_lock', tz }),
        });
        const retry = await apiFetch(`/api/v2/daily-review?${sp}`, {
          headers: tzHeaders(),
        });
        if (!retry.ok) throw new Error(String(retry.status));
        const parsed = DailyReviewPlaySchema.safeParse(await retry.json());
        if (!parsed.success) throw new Error('daily_shape');
        return {
          status: 'open',
          progress: parsed.data.progress,
          tomorrow: 0,
          cards: parsed.data.cards,
        } satisfies CardsToday;
      }
      if (!res.ok) throw new Error(String(res.status));
      const parsed = DailyReviewPlaySchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('daily_shape');
      return {
        status: 'open',
        progress: parsed.data.progress,
        tomorrow: 0,
        cards: parsed.data.cards,
      } satisfies CardsToday;
    }
    const res = await apiFetch('/api/v2/cards/today', { headers: tzHeaders() });
    if (!res.ok) throw new Error(String(res.status));
    const parsed = CardsTodaySchema.safeParse(await res.json());
    if (!parsed.success) throw new Error('today_shape');
    return parsed.data;
  }, [dailySession]);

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
      const res = await apiFetch(`/api/v2/levels/week-session?${sp}`, {
        headers: tzHeaders(),
      });
      if (!res.ok) throw new Error(String(res.status));
      const session = DeckSessionSchema.safeParse(await res.json());
      if (!session.success) throw new Error('week_shape');
      return session.data;
    }
    const base = deckId.startsWith('day:')
      ? `/api/v2/decks/${encodeURIComponent(deckId)}/session`
      : `/api/v2/custom-decks/${encodeURIComponent(deckId)}/session`;
    const sp = new URLSearchParams();
    if (itemIds && itemIds.length > 0) sp.set('items', itemIds.join(','));
    if (group) sp.set('group', group);
    const resolved = activeMode ?? mode;
    if (resolved === 'browse') sp.set('browse', '1');
    if (resolved === 'early') sp.set('early', '1');
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    const res = await apiFetch(`${base}${qs}`, { headers: tzHeaders() });
    if (!res.ok) throw new Error(String(res.status));
    const session = DeckSessionSchema.safeParse(await res.json());
    if (!session.success) throw new Error('deck_shape');
    return session.data;
  }, [deckId, itemIds, group, activeMode, mode, weekIncludeNew, weekOffset]);

  const postDeckAction = useCallback(
    async (action: 'study' | 'browse') => {
      if (!bareDeckId) return;
      await apiFetch('/api/v2/user-decks/state', {
        method: 'POST',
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
        if (payload.current_day) setCurrentDay(payload.current_day);
      } catch {
        if (!cancelled) setError(t('cards.loadError'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customMode, reloadToday, t]);

  useEffect(() => {
    if (!needsGate || !deckId) {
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
        const res = await apiFetch(
          `/api/v2/user-decks/state?deck_id=${encodeURIComponent(bareDeckId)}`,
        );
        const body = UserDeckStateSchema.safeParse(
          await res.json().catch(() => ({})),
        );
        const state = body.success ? (body.data.state ?? 'none') : 'none';
        if (cancelled) return;
        setDeckStudyState(state);
        if (state === 'studying') {
          setActiveMode('study');
          setNeedsChoice(false);
          setDeckStateReady(true);
        } else {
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

  useEffect(() => {
    if (!weekMode || !customDone || !deckId || weekAfterFetched.current) return;
    const parsed = parseWeekDeckId(deckId);
    if (!parsed) return;
    weekAfterFetched.current = true;
    let cancelled = false;
    void apiFetch(
      `/api/v2/levels/week-session?level=${parsed.level}&week=${parsed.week}&progress=1`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((raw: { before?: { studied: number; learned: number; total: number } } | null) => {
        if (!cancelled && raw?.before) setWeekAfter(raw.before);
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
        const res = await apiFetch(`/api/v2/decks/${encodeURIComponent(deckId)}`);
        if (!res.ok) return;
        const parsed = DeckDetailSchema.safeParse(await res.json());
        if (!parsed.success || cancelled) return;
        setChoiceMeta({
          title_ar: String(parsed.data.title_ar ?? ''),
          title_tl: String(parsed.data.title_tl ?? ''),
          card_count: Number(parsed.data.total ?? parsed.data.items.length),
        });
      } catch {
        // titles optional
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsChoice, deckId]);

  useEffect(() => {
    if (!customMode || !deckId || !gateReady || needsChoice) return;
    if (sessionLockedRef.current) return;
    let cancelled = false;
    (async () => {
      try {
        const session = await loadDeckSession();
        if (cancelled || sessionLockedRef.current) return;
        const cards = session.cards.filter((row) => Boolean(row.face));
        setCustomSession({ ...session, cards });
        setCustomQueue(cards.map((c) => c.item_id));
        setCustomRated(0);
        againCountsRef.current = new Map();
        showCountsRef.current = new Map();
        setCustomDone(false);
        sessionLockedRef.current = true;
      } catch {
        if (!cancelled) setError(t('cards.loadError'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customMode, deckId, loadDeckSession, gateReady, needsChoice, activeMode, t]);

  useEffect(() => {
    if (customMode || !deckId) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/api/v2/decks/${encodeURIComponent(deckId)}`);
        if (!res.ok) throw new Error(String(res.status));
        const parsed = DeckDetailSchema.safeParse(await res.json());
        if (!parsed.success) throw new Error('detail');
        if (!cancelled) setLoadedDeckMeta(parsed.data);
      } catch {
        if (!cancelled) setLoadedDeckMeta(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customMode, deckId]);

  useEffect(() => {
    return () => stopCardAudio();
  }, []);

  const deckIds =
    !deckId || customMode
      ? new Set<string>()
      : deckMeta === undefined
        ? null
        : new Set((deckMeta?.items ?? []).map((row) => row.item_id));

  const pool = (data?.cards ?? []).filter((row) => {
    if (itemId) return row.item_id === itemId;
    if (!row.face) return false;
    if (deckId && !customMode) return deckIds?.has(row.item_id) ?? false;
    return true;
  });
  const open = pool.filter((row) => !row.rating);
  const curriculumCard = open[0];
  const customCardId = customMode ? customQueue[0] : undefined;
  const customCard = customCardId
    ? customSession?.cards.find((c) => c.item_id === customCardId)
    : undefined;
  const lookup =
    !customMode &&
    Boolean(itemId) &&
    data != null &&
    !data.cards.some((c) => c.item_id === itemId);

  useEffect(() => {
    if (!lookup || !itemId) return;
    let cancelled = false;
    (async () => {
      let found: CardFace | null = null;
      try {
        const faceRes = await apiFetch(
          `/api/v2/cards/${encodeURIComponent(itemId)}`,
        );
        if (faceRes.ok) {
          const parsed = CardFaceLookupSchema.safeParse(await faceRes.json());
          if (parsed.success) found = parsed.data.face;
        }
        if (!found && deckId?.startsWith('day:')) {
          const res = await apiFetch(
            `/api/v2/decks/${encodeURIComponent(deckId)}/session`,
            { headers: tzHeaders() },
          );
          if (res.ok) {
            const parsed = DeckSessionSchema.safeParse(await res.json());
            found = parsed.success
              ? (parsed.data.cards.find((c) => c.item_id === itemId)?.face ??
                null)
              : null;
          }
        } else if (!found && deckId && isCustomOrOfficialDeck(deckId)) {
          const res = await apiFetch(
            `/api/v2/custom-decks/${encodeURIComponent(deckId)}/session?browse=1&items=${encodeURIComponent(itemId)}`,
            { headers: tzHeaders() },
          );
          if (res.ok) {
            const parsed = DeckSessionSchema.safeParse(await res.json());
            found = parsed.success ? (parsed.data.cards[0]?.face ?? null) : null;
          }
        }
      } catch {
        /* preview optional */
      }
      if (!cancelled) setPreview({ itemId, face: found });
    })();
    return () => {
      cancelled = true;
    };
  }, [lookup, itemId, deckId]);

  const previewFace =
    lookup && itemId && preview?.itemId === itemId ? preview.face : null;
  const previewLoading = Boolean(lookup && itemId && preview?.itemId !== itemId);

  const card = customMode ? customCard : curriculumCard;
  const activeFace = card?.face ?? (lookup ? previewFace : null);
  const playId = card?.item_id ?? (lookup ? itemId : undefined);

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
    !itemId &&
    Boolean(deckId) &&
    deckIds != null &&
    data != null &&
    !data.cards.some((c) => deckIds.has(c.item_id) && Boolean(c.face));

  useEffect(() => {
    if (face !== 'back' || !activeFace?.tl || !playId) return;
    if (playedOnFlip.current === playId) return;
    playedOnFlip.current = playId;
    const sentence = activeFace.sentence;
    const text = sentence
      ? sentence.tl.includes('______')
        ? sentence.tl.replace('______', sentence.highlight ?? '')
        : sentence.tl
      : activeFace.tl;
    void playCardTts({
      text,
      targetLang,
      cacheKey: sentence
        ? activeFace.audio_sentence_key
        : activeFace.audio_word_key,
    });
  }, [face, activeFace, playId, targetLang]);

  async function pauseStudying() {
    if (!bareDeckId || pauseBusy) return;
    setPauseBusy(true);
    setDeckMenuOpen(false);
    try {
      await apiFetch('/api/v2/user-decks/state', {
        method: 'POST',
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
      const res = await apiFetch('/api/v2/user-decks/pick-item', {
        method: 'POST',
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
    if (rest.length === 0) setCustomDone(true);
    else {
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
      // still open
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

  function startEarlyReview() {
    sessionLockedRef.current = false;
    setCustomSession(null);
    setCustomQueue([]);
    setCustomRated(0);
    setCustomDone(false);
    againCountsRef.current = new Map();
    showCountsRef.current = new Map();
    setActiveMode('early');
    setNeedsChoice(false);
    setDeckStateReady(true);
    setFace('front');
    setError(null);
    weekAfterFetched.current = false;
  }

  async function rescheduleEvening() {
    try {
      const res = await apiFetch('/api/v2/daily-review', {
        headers: tzHeaders(),
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        home?: {
          evening?: { status?: string; count?: number; unlock_hour?: number };
        };
        evening?: { status?: string; count?: number; unlock_hour?: number };
      };
      const evening = body.home?.evening ?? body.evening;
      if (evening && evening.status !== 'done') {
        void scheduleEveningReviewNotification({
          unlockHour: evening.unlock_hour ?? 18,
          cardCount: evening.count ?? 0,
          title: t('cards.eveningNotifTitle'),
          body: t('cards.eveningNotifBody', {
            count: formatCount(evening.count ?? 0),
          }),
        });
      }
    } catch {
      /* optional */
    }
  }

  async function rate(rating: CardRating) {
    const itemIdRated = customMode ? customCard?.item_id : curriculumCard?.item_id;
    if (!itemIdRated || busy) return;
    if (hintUsed && (rating === 'easy' || rating === 'know')) return;
    if (ratingInFlight.current.has(itemIdRated)) return;
    ratingInFlight.current.add(itemIdRated);
    setBusy(true);
    setError(null);
    stopCardAudio();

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
      setCustomQueue(advanced.remaining);
      setCustomRated(nextRated);
      if (advanced.done) setCustomDone(true);
      else {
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
        : currentDay;
      try {
        await postCardReview({
          day: answerDay,
          item_id: itemIdRated,
          rating,
          deck_id: deckId,
          hint: hintUsed,
          early_review:
            earlyMode ||
            customCard?.kind === 'early' ||
            (!weekMode && customCard?.kind === 'due'),
          target_lang: targetLang,
        });
      } catch {
        setCustomQueue((cur) => requeueFailedSaveCard(cur, itemIdRated));
        setCustomDone(false);
        setError(t('cards.rateFailed'));
      } finally {
        ratingInFlight.current.delete(itemIdRated);
      }
      if (advanced.done) void rescheduleEvening();
      return;
    }

    const usedHint = hintUsed;
    const answerDay = data?.current_day ?? currentDay;
    setData((cur) => {
      if (!cur) return cur;
      const cards = cur.cards.map((row) =>
        row.item_id === itemIdRated ? { ...row, rating } : row,
      );
      const playable = cards.filter((c) => Boolean(c.face));
      const rated = playable.filter((c) => c.rating).length;
      const allRated = playable.length > 0 && playable.every((c) => c.rating);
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

    try {
      await postCardReview({
        day: answerDay,
        item_id: itemIdRated,
        rating,
        hint: usedHint,
        target_lang: targetLang,
        daily: true,
      });
    } catch {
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
      setError(t('cards.rateFailed'));
    } finally {
      ratingInFlight.current.delete(itemIdRated);
    }
    void rescheduleEvening();
  }

  function closeToCards() {
    router.replace('/(tabs)/cards');
  }

  if (needsChoice && customMode && deckId) {
    return (
      <View style={[styles.choice, { paddingTop: insets.top + 16 }]}>
        <Pressable onPress={closeToCards} style={styles.backRow}>
          <Icon name="arrow_forward" size={20} color={tokens.primary} />
          <Text style={[{ color: tokens.primary }, uiFont()]}>{t('cards.back')}</Text>
        </Pressable>
        <Text style={[{ fontSize: 24, color: tokens.ink, textAlign: 'center' }, uiFont('bold')]}>
          {choiceMeta?.title_ar || t('cards.reviewThisDeck')}
        </Text>
        {choiceMeta?.title_tl ? (
          <Text style={[{ fontSize: 16, color: tokens.inkMuted, textAlign: 'center' }, latinFont]}>
            {choiceMeta.title_tl}
          </Text>
        ) : null}
        {choiceMeta && choiceMeta.card_count > 0 ? (
          <Text style={[{ color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
            {t('cards.cardCount', { count: formatCount(choiceMeta.card_count) })}
          </Text>
        ) : null}
        <View style={styles.choiceBox}>
          <Text style={[{ fontSize: 14, color: tokens.ink, lineHeight: 22 }, uiFont()]}>
            {t('cards.choiceStudy')}
          </Text>
          <Text style={[{ fontSize: 14, color: tokens.inkMuted, lineHeight: 22 }, uiFont()]}>
            {t('cards.choiceBrowse')}
          </Text>
        </View>
        <View style={{ marginTop: 'auto', gap: 12, paddingBottom: insets.bottom + 16 }}>
          <Pressable
            disabled={choiceBusy}
            onPress={() => void chooseMode('study')}
            style={styles.primary}
          >
            <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.study')}</Text>
          </Pressable>
          <Pressable
            disabled={choiceBusy}
            onPress={() => void chooseMode('browse')}
            style={styles.secondary}
          >
            <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
              {t('cards.browse')}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const loading = customMode
    ? (!gateReady || !customSession) && !error
    : !data ||
      (Boolean(deckId) && deckMeta === undefined) ||
      (lookup && previewLoading);

  if (error && (customMode ? !customSession : !data)) {
    return (
      <View style={styles.centered}>
        <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
          {t('cards.openReviewFailed')}
        </Text>
      </View>
    );
  }
  if (loading) return <ScreenLoading label={t('cards.loadingSession')} />;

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
    const nextLabel = customSession.next_review_label ?? t('cards.tomorrow');
    const idleMsg =
      customSession.empty_reason === 'group_empty'
        ? t('cards.groupEmpty')
        : t('cards.idleLine', { label: nextLabel });
    return (
      <EndWrap>
        <Text style={[{ fontSize: 18, color: tokens.primary, textAlign: 'center' }, uiFont()]}>
          {idleMsg}
        </Text>
        <Pressable style={styles.primary} onPress={closeToCards}>
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.idleOk')}</Text>
        </Pressable>
        {deckId ? (
          <Pressable
            onPress={() =>
              router.replace(
                cardsReviewHref({
                  deck: deckId,
                  mode: 'browse',
                  group: customSession.group ?? group,
                }),
              )
            }
          >
            <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
              {t('cards.browse')}
            </Text>
          </Pressable>
        ) : null}
        {customSession.empty_reason !== 'group_empty' ? (
          <Pressable onPress={startEarlyReview}>
            <Text style={[{ color: tokens.inkMuted }, uiFont('semibold')]}>
              {t('cards.reviewEarly')}
            </Text>
          </Pressable>
        ) : null}
      </EndWrap>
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
        <EndWrap>
          <Text style={[{ fontSize: 18, color: tokens.primary, textAlign: 'center' }, uiFont()]}>
            {t('cards.weekReviewEmpty')}
          </Text>
          {(customSession.rated_today_skipped ?? 0) > 0 ? (
            <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
              {t('cards.ratedTodaySkipped', {
                count: formatCount(customSession.rated_today_skipped ?? 0),
              })}
            </Text>
          ) : null}
          <Pressable
            onPress={() =>
              router.replace(
                cardsReviewHref({
                  deck: deckId,
                  mode: 'study',
                  include_new: '1',
                }),
              )
            }
          >
            <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
              {t('cards.addNewFromWeekLong')}
            </Text>
          </Pressable>
          <Pressable style={styles.primary} onPress={closeToCards}>
            <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.idleOk')}</Text>
          </Pressable>
        </EndWrap>
      );
    }
    const emptyMsg =
      customSession.empty_reason === 'group_empty'
        ? t('cards.groupEmpty')
        : earlyMode
          ? t('cards.idleLine', {
              label: customSession.next_review_label ?? t('cards.tomorrow'),
            })
          : group
            ? t('cards.noCardsTodayGroup')
            : t('cards.noCardsToday');
    return (
      <EndWrap>
        <Text style={[{ fontSize: 18, color: tokens.primary, textAlign: 'center' }, uiFont()]}>
          {emptyMsg}
        </Text>
        <Pressable style={styles.primary} onPress={closeToCards}>
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.idleOk')}</Text>
        </Pressable>
      </EndWrap>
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
      t('cards.reviewThisDeck');
    const counts = summarizeSessionCards(
      (customSession?.cards ?? []).map((c) => ({
        item_id: c.item_id,
        kind: c.kind === 'early' ? 'due' : c.kind === 'new' ? 'new' : 'due',
      })),
    );
    const nextLabel = customSession?.next_review_label ?? t('cards.tomorrow');
    const weekNum = customSession?.week;
    const doneTitle =
      weekMode && weekNum
        ? t('cards.weekDone', { week: formatCount(weekNum) })
        : dailySession
          ? t('cards.dailyDone')
          : t('cards.deckDone', { title: titleAr });
    const leftover = customSession?.leftover ?? 0;
    const skipped = customSession?.rated_today_skipped ?? 0;
    const before = customSession?.before;
    const after = weekAfter ?? before;
    return (
      <EndWrap>
        <Icon name="check_circle" size={32} color={tokens.primary} />
        <Text style={[{ fontSize: 28, color: tokens.primary, textAlign: 'center' }, uiFont('bold')]}>
          {doneTitle}
        </Text>
        <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
          {t('cards.newCount', { count: formatCount(counts.newCount) })}
        </Text>
        <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
          {t('cards.reviewCount', { count: formatCount(counts.reviewCount) })}
        </Text>
        <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
          {t('cards.nextReview', { label: nextLabel })}
        </Text>
        {weekMode && before && after ? (
          <Text style={[{ color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
            {t('cards.weekDelta', {
              beforeStudied: formatCount(before.studied),
              afterStudied: formatCount(after.studied),
              beforeLearned: formatCount(before.learned),
              afterLearned: formatCount(after.learned),
            })}
          </Text>
        ) : null}
        {weekMode && skipped > 0 ? (
          <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
            {t('cards.ratedTodaySkipped', { count: formatCount(skipped) })}
          </Text>
        ) : null}
        <Pressable
          style={styles.primary}
          onPress={() =>
            weekMode || !deckId
              ? closeToCards()
              : router.replace(
                  cardsDeckHref(deckId, customSession?.group ?? group),
                )
          }
        >
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.idleOk')}</Text>
        </Pressable>
        {weekMode && leftover > 0 && deckId ? (
          <Pressable
            onPress={() =>
              router.replace(
                cardsReviewHref({
                  deck: deckId,
                  include_new: weekIncludeNew ? '1' : undefined,
                  offset: String(
                    (customSession?.offset ?? 0) + (customSession?.cards.length ?? 0),
                  ),
                }),
              )
            }
          >
            <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
              {t('cards.continueLeft', { count: formatCount(leftover) })}
            </Text>
          </Pressable>
        ) : null}
        {!weekMode && deckId ? (
          <Pressable
            onPress={() =>
              router.replace(
                cardsReviewHref({
                  deck: deckId,
                  mode: 'browse',
                  group: customSession?.group ?? group,
                }),
              )
            }
          >
            <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
              {t('cards.browseCards')}
            </Text>
          </Pressable>
        ) : null}
      </EndWrap>
    );
  }

  if (fullDone && !itemId && !deckId) {
    return (
      <EndWrap>
        <Text style={[{ fontSize: 28, color: tokens.primary }, uiFont('bold')]}>
          {dailySession ? t('cards.dailyDone') : t('cards.sessionDone')}
        </Text>
        <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
          {t('cards.progress', {
            rated: formatCount(data?.progress.rated ?? 0),
            total: formatCount(data?.progress.total ?? 0),
          })}
        </Text>
        <Pressable style={styles.primary} onPress={closeToCards}>
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.backCards')}</Text>
        </Pressable>
        <Pressable onPress={() => router.replace('/(tabs)')}>
          <Text style={[{ color: tokens.inkMuted }, uiFont()]}>{t('cards.backHome')}</Text>
        </Pressable>
      </EndWrap>
    );
  }

  if (deckMiss) {
    return (
      <EndWrap>
        <Text style={[{ fontSize: 18, color: tokens.primary, textAlign: 'center' }, uiFont()]}>
          {t('cards.deckMiss')}
        </Text>
        <Pressable style={styles.primary} onPress={closeToCards}>
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.backCards')}</Text>
        </Pressable>
      </EndWrap>
    );
  }

  if (!customMode && (deckId || itemId) && !lookup && open.length === 0) {
    return (
      <EndWrap>
        <Text style={[{ fontSize: 28, color: tokens.primary }, uiFont('bold')]}>
          {t('cards.doneShort')}
        </Text>
        <Pressable style={styles.primary} onPress={closeToCards}>
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.backCards')}</Text>
        </Pressable>
      </EndWrap>
    );
  }

  const showRating = Boolean(card) && !lookup;
  const position = lookup
    ? 1
    : Math.min(ratedInPool + (card ? 1 : 0), Math.max(total, 1));
  const progressValue = total ? ratedInPool / total : 0;
  const day = customMode
    ? deckId?.startsWith('day:')
      ? Number(deckId.slice(4)) || currentDay
      : null
    : (data?.current_day ?? currentDay);
  const headerTitle = customMode
    ? customSession?.group_title_tl?.trim() ||
      customSession?.group_title_ar?.trim() ||
      customSession?.title_tl?.trim() ||
      customSession?.title_ar?.trim() ||
      t('cards.reviewDeckFallback')
    : !deckId
      ? t('cards.todayCardsTitle')
      : deckId === 'weak'
        ? t('cards.reviewWeak')
        : deckMeta?.title_tl?.trim() ||
          deckMeta?.title_ar?.trim() ||
          t('cards.todayCardsTitle');
  const closeDeck =
    customMode && deckId
      ? cardsDeckHref(deckId, customSession?.group ?? group)
      : '/(tabs)/cards';

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      {customMode && deckStudyState === 'studying' && deckId ? (
        <View style={styles.strip}>
          <Text style={[{ flex: 1, color: tokens.ink, fontSize: 14 }, uiFont('semibold')]}>
            {t('cards.continueStudy', {
              position: formatCount(position),
              total: formatCount(total),
            })}
          </Text>
          <Pressable
            onPress={() =>
              router.replace(cardsReviewHref({ deck: deckId, mode: 'browse' }))
            }
          >
            <Text style={[{ color: tokens.primary, fontSize: 12 }, uiFont('semibold')]}>
              {t('cards.browse')}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.replace(closeDeck)}
          style={styles.iconBtn}
        >
          <Icon name="close" size={24} color={tokens.primary} />
        </Pressable>
        <Text numberOfLines={1} style={[{ flex: 1, color: tokens.primary, fontSize: 14 }, uiFont('semibold')]}>
          {headerTitle} · {formatCount(position)} / {formatCount(total)}
        </Text>
        {customMode && deckStudyState === 'studying' && bareDeckId ? (
          <Pressable
            onPress={() => setDeckMenuOpen((v) => !v)}
            style={styles.iconBtn}
          >
            <Icon name="more_vert" size={24} color={tokens.primary} />
          </Pressable>
        ) : (
          <View style={styles.iconBtn} />
        )}
      </View>
      {deckMenuOpen ? (
        <Pressable onPress={() => void pauseStudying()} style={styles.menu}>
          <Text style={[{ color: tokens.ink }, uiFont()]}>{t('cards.pauseStudy')}</Text>
        </Pressable>
      ) : null}
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.round(progressValue * 100)}%` }]} />
      </View>
      {!customMode && !deckId && !itemId && data?.return_after_break_line ? (
        <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
          {data.return_after_break_line}
        </Text>
      ) : null}
      {customMode &&
      !browseOnly &&
      customCard?.kind === 'new' &&
      customSession?.past_budget_line ? (
        <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
          {customSession.past_budget_line}
        </Text>
      ) : null}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
        <View style={styles.card}>
          {face === 'front' || face === 'hint' ? (
            <FrontFace
              face={activeFace}
              showHint={face === 'hint'}
              targetLang={targetLang}
              onFlip={() => setFace('back')}
              onHint={() => {
                setHintUsed(true);
                setFace('hint');
              }}
            />
          ) : (
            <BackFace
              key={playId ?? 'back'}
              face={activeFace}
              hintUsed={hintUsed}
              day={day}
              deckId={customMode ? deckId : undefined}
              targetLang={targetLang}
            />
          )}
        </View>
        {lookup && face === 'back' ? (
          <Pressable style={[styles.primary, { marginTop: 16 }]} onPress={closeToCards}>
            <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.back')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {error ? (
        <Text style={[{ color: tokens.attention, fontSize: 13 }, uiFont()]}>{error}</Text>
      ) : null}

      {face === 'back' && showRating && browseOnly ? (
        <View style={[styles.footer, { paddingBottom: Math.max(16, insets.bottom) }]}>
          <Pressable
            disabled={pickBusy || !card || pickedItems.has(card.item_id)}
            onPress={() => card && void pickItemForStudy(card.item_id)}
            style={styles.secondary}
          >
            <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
              {card && pickedItems.has(card.item_id)
                ? t('cards.inStudy')
                : t('cards.addToStudy')}
            </Text>
          </Pressable>
          <Pressable disabled={busy} onPress={advanceBrowse} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={[{ textAlign: 'center', color: tokens.ink }, uiFont('semibold')]}>
              {t('cards.nextCard')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {face === 'back' && showRating && !browseOnly ? (
        <View style={[styles.footer, { paddingBottom: Math.max(16, insets.bottom) }]}>
          <Text style={[{ textAlign: 'center', fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
            {hintUsed ? t('cards.rateHintLocked') : t('cards.ratePrompt')}
          </Text>
          <View style={styles.rateRow}>
            <RateBtn
              label={t('cards.rateAgain')}
              icon="replay"
              disabled={busy}
              onPress={() => void rate('again')}
            />
            <RateBtn
              label={t('cards.rateHard')}
              icon="sentiment_neutral"
              disabled={busy}
              onPress={() => void rate('hard')}
            />
            <RateBtn
              label={t('cards.rateEasy')}
              icon="sentiment_very_satisfied"
              disabled={busy || hintUsed}
              onPress={() => void rate('easy')}
            />
          </View>
          <Pressable
            disabled={busy || hintUsed}
            onPress={() => void rate('know')}
            style={{ minHeight: 44, justifyContent: 'center', opacity: hintUsed ? 0.4 : 1 }}
          >
            <Text style={[{ textAlign: 'center', color: tokens.inkMuted }, uiFont()]}>
              {t('cards.rateKnow')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function EndWrap({ children }: { children: ReactNode }) {
  return <View style={styles.end}>{children}</View>;
}

function RateBtn({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[styles.rateBtn, disabled && { opacity: 0.4 }]}
    >
      <Icon name={icon} size={24} color={tokens.primary} />
      <Text style={[{ marginTop: 4, color: tokens.primary, fontSize: 14 }, uiFont('semibold')]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper, paddingHorizontal: 16 },
  choice: { flex: 1, backgroundColor: tokens.paper, paddingHorizontal: 16, gap: 16 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.paper,
    padding: 24,
  },
  end: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
    backgroundColor: tokens.paper,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  choiceBox: {
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    padding: 16,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: tokens.panel,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  menu: {
    alignSelf: 'flex-end',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 8,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: tokens.paperDeep,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: { height: '100%', backgroundColor: tokens.primary },
  card: {
    borderRadius: 20,
    backgroundColor: tokens.card,
    padding: 16,
    minHeight: 360,
    borderWidth: 1,
    borderColor: tokens.line,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: tokens.line,
    paddingTop: 12,
    gap: 8,
  },
  rateRow: { flexDirection: 'row', gap: 12 },
  rateBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: tokens.paperDeep,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  primary: {
    minHeight: 48,
    minWidth: 160,
    borderRadius: 14,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryText: { color: tokens.paper, fontSize: 16 },
  secondary: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
