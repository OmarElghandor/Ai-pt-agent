import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  DECK_SESSION_RELEARN,
  WORK_INTENSIVE_RELEARN,
  advanceDeckSessionQueue,
  requeueFailedSaveCard,
  tokens,
  type CardFace,
  type CardRating,
  DailyReviewPlaySchema,
  DeckSessionSchema,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { postCardReview } from './answers';

type Face = 'front' | 'hint' | 'back';

type SessionCard = {
  item_id: string;
  kind?: 'due' | 'new' | 'early';
  face: CardFace | null;
};

export function ReviewSession({
  dailySession,
  deckId,
}: {
  dailySession?: 'morning' | 'evening';
  deckId?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cards, setCards] = useState<SessionCard[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [rated, setRated] = useState(0);
  const [done, setDone] = useState(false);
  const [face, setFace] = useState<Face>('front');
  const [hintUsed, setHintUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [intensive, setIntensive] = useState(false);
  const [early, setEarly] = useState(false);
  const [day, setDay] = useState(1);
  const againCounts = useRef(new Map<string, number>());
  const showCounts = useRef(new Map<string, number>());
  const inFlight = useRef(new Set<string>());

  const facesById = useMemo(() => {
    const m = new Map<string, CardFace | null>();
    for (const c of cards) m.set(c.item_id, c.face);
    return m;
  }, [cards]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    againCounts.current = new Map();
    showCounts.current = new Map();
    try {
      if (dailySession) {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const sp = new URLSearchParams({
          play: '1',
          session: dailySession,
          tz,
        });
        const res = await apiFetch(`/api/v2/daily-review?${sp}`, {
          headers: { 'x-timezone': tz },
        });
        if (res.status === 409) {
          // Soft-lock: ack and retry once (same as web confirm).
          await apiFetch('/api/v2/daily-review', {
            method: 'POST',
            body: JSON.stringify({ action: 'ack_soft_lock', tz }),
          });
          const retry = await apiFetch(`/api/v2/daily-review?${sp}`, {
            headers: { 'x-timezone': tz },
          });
          if (!retry.ok) throw new Error(`daily_${retry.status}`);
          const parsed = DailyReviewPlaySchema.safeParse(await retry.json());
          if (!parsed.success) throw new Error('daily_shape');
          applyDaily(parsed.data);
          return;
        }
        if (!res.ok) throw new Error(`daily_${res.status}`);
        const parsed = DailyReviewPlaySchema.safeParse(await res.json());
        if (!parsed.success) throw new Error('daily_shape');
        applyDaily(parsed.data);
        return;
      }

      if (!deckId) throw new Error('no_deck');

      if (deckId.startsWith('week:')) {
        const [, level, week] = deckId.split(':');
        const sp = new URLSearchParams({
          level: level ?? 'A1',
          week: week ?? '1',
        });
        const res = await apiFetch(`/api/v2/levels/week-session?${sp}`);
        if (!res.ok) throw new Error(`week_${res.status}`);
        const raw = (await res.json()) as {
          cards?: SessionCard[];
          week?: number;
          level?: string;
        };
        const list = Array.isArray(raw.cards) ? raw.cards : [];
        setCards(list);
        setQueue(list.map((c) => c.item_id));
        setTitle(
          t('home.weekReview', { week: formatCount(Number(raw.week ?? 1)) }),
        );
        setRated(0);
        setDone(list.length === 0);
        setEarly(true);
        return;
      }

      let resolvedId = deckId;
      if (deckId === 'work') {
        const work = await apiFetch('/api/v2/work-deck');
        if (!work.ok) throw new Error('work_home');
        const wh = (await work.json()) as {
          deck_ref?: string;
          deck_id?: string | null;
        };
        resolvedId =
          wh.deck_ref ??
          (wh.deck_id ? `official:${wh.deck_id}` : '');
        if (!resolvedId) throw new Error('work_missing');
        setIntensive(true);
      }

      const sessionUrl = resolvedId.startsWith('day:')
        ? `/api/v2/decks/${encodeURIComponent(resolvedId)}/session`
        : `/api/v2/custom-decks/${encodeURIComponent(resolvedId)}/session`;
      const res = await apiFetch(sessionUrl);
      if (!res.ok) throw new Error(`deck_${res.status}`);
      const parsed = DeckSessionSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('deck_shape');
      applyDeck(parsed.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'load_failed');
    } finally {
      setLoading(false);
    }

    function applyDaily(data: {
      session: string;
      cards: Array<{ item_id: string; face?: CardFace | null }>;
      progress: { rated: number; total: number };
    }) {
      const open = data.cards.filter((c) => !(c as { rating?: string | null }).rating);
      setCards(
        open.map((c) => ({
          item_id: c.item_id,
          face: c.face ?? null,
        })),
      );
      setQueue(open.map((c) => c.item_id));
      setRated(data.progress.rated);
      setDone(open.length === 0);
      setTitle(
        data.session === 'evening' ? t('home.evening') : t('home.morning'),
      );
      setDay(1);
    }

    function applyDeck(data: {
      deck_id: string;
      title_tl?: string;
      title_ar?: string;
      cards: Array<{
        item_id: string;
        kind?: 'due' | 'new' | 'early';
        face?: CardFace | null;
      }>;
      intensive_session?: boolean;
      early_review?: boolean;
    }) {
      const list: SessionCard[] = data.cards.map((c) => ({
        item_id: c.item_id,
        kind: c.kind,
        face: c.face ?? null,
      }));
      setCards(list);
      setQueue(list.map((c) => c.item_id));
      setRated(0);
      setDone(list.length === 0);
      setTitle(data.title_ar || data.title_tl || data.deck_id);
      setIntensive(Boolean(data.intensive_session));
      setEarly(Boolean(data.early_review));
      if (data.deck_id.startsWith('day:')) {
        setDay(Number(data.deck_id.slice(4)) || 1);
      }
    }
  }, [dailySession, deckId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const currentId = queue[0] ?? null;
  const currentFace = currentId ? facesById.get(currentId) ?? null : null;

  async function rate(rating: CardRating) {
    if (!currentId || busy || done) return;
    if (hintUsed && (rating === 'easy' || rating === 'know')) return;
    if (inFlight.current.has(currentId)) return;
    inFlight.current.add(currentId);
    setBusy(true);
    setError(null);

    const plan = intensive ? WORK_INTENSIVE_RELEARN : DECK_SESSION_RELEARN;
    const advanced = advanceDeckSessionQueue({
      queue,
      item_id: currentId,
      rating,
      againCounts: againCounts.current,
      showCounts: showCounts.current,
      plan,
    });
    againCounts.current = advanced.againCounts;
    showCounts.current = advanced.showCounts;
    setQueue(advanced.remaining);
    setRated((n) => n + 1);
    setFace('front');
    setHintUsed(false);
    if (advanced.done) setDone(true);
    setBusy(false);

    try {
      await postCardReview({
        day,
        item_id: currentId,
        rating,
        deck_id: deckId ?? (dailySession ? `daily:${dailySession}` : undefined),
        hint: hintUsed,
        early_review: early,
      });
    } catch {
      setQueue((cur) => requeueFailedSaveCard(cur, currentId));
      setDone(false);
      setError(t('cards.rateFailed'));
    } finally {
      inFlight.current.delete(currentId);
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={tokens.primary} />
      </View>
    );
  }

  if (error && cards.length === 0) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{t('cards.loadError')}</Text>
        <Pressable onPress={() => void load()} style={styles.retry}>
          <Text style={styles.retryText}>{t('cards.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  if (done || !currentId) {
    return (
      <View style={styles.centered}>
        <Text style={styles.doneTitle}>{t('cards.sessionDone')}</Text>
        <Text style={styles.meta}>
          {t('cards.progress', {
            rated: formatCount(rated),
            total: formatCount(rated),
          })}
        </Text>
        <Pressable
          style={styles.primaryBtn}
          onPress={() => router.replace('/(tabs)/cards')}
        >
          <Text style={styles.primaryBtnText}>{t('cards.backCards')}</Text>
        </Pressable>
        <Pressable
          style={styles.ghostBtn}
          onPress={() => router.replace('/(tabs)')}
        >
          <Text style={styles.ghostBtnText}>{t('cards.backHome')}</Text>
        </Pressable>
      </View>
    );
  }

  const total = rated + queue.length;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.meta}>
          {t('cards.progress', {
            rated: formatCount(rated),
            total: formatCount(total),
          })}
        </Text>
      </View>

      <Pressable
        style={styles.card}
        onPress={() => {
          if (face === 'front') setFace('back');
          else if (face === 'hint') setFace('back');
        }}
      >
        {face === 'front' ? (
          <>
            <Text style={styles.tl}>{currentFace?.tl ?? currentId}</Text>
            <Text style={styles.hint}>{t('cards.frontHint')}</Text>
          </>
        ) : null}
        {face === 'hint' || face === 'back' ? (
          <>
            <Text style={styles.tl}>{currentFace?.tl ?? currentId}</Text>
            <Text style={styles.ar}>{currentFace?.ar ?? '—'}</Text>
            {currentFace?.example ? (
              <Text style={styles.example}>{currentFace.example}</Text>
            ) : null}
          </>
        ) : null}
      </Pressable>

      {error ? <Text style={styles.errorInline}>{error}</Text> : null}

      <View style={styles.actions}>
        {face === 'front' ? (
          <>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                setHintUsed(true);
                setFace('hint');
              }}
            >
              <Text style={styles.secondaryBtnText}>{t('cards.showHint')}</Text>
            </Pressable>
            <Pressable
              style={styles.primaryBtn}
              onPress={() => setFace('back')}
            >
              <Text style={styles.primaryBtnText}>{t('cards.showBack')}</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.rateRow}>
            <RateButton
              label={t('cards.rateAgain')}
              onPress={() => void rate('again')}
              tone="attention"
            />
            <RateButton
              label={t('cards.rateHard')}
              onPress={() => void rate('hard')}
              tone="muted"
            />
            <RateButton
              label={t('cards.rateEasy')}
              onPress={() => void rate('easy')}
              tone="primary"
              disabled={hintUsed}
            />
            <RateButton
              label={t('cards.rateKnow')}
              onPress={() => void rate('know')}
              tone="success"
              disabled={hintUsed}
            />
          </View>
        )}
      </View>
    </View>
  );
}

function RateButton({
  label,
  onPress,
  tone,
  disabled,
}: {
  label: string;
  onPress: () => void;
  tone: 'attention' | 'muted' | 'primary' | 'success';
  disabled?: boolean;
}) {
  const bg =
    tone === 'attention'
      ? tokens.attentionBg
      : tone === 'success'
        ? tokens.primaryTint
        : tone === 'primary'
          ? tokens.primary
          : tokens.panel;
  const color =
    tone === 'primary'
      ? '#fff'
      : tone === 'attention'
        ? tokens.attention
        : tone === 'success'
          ? tokens.success
          : tokens.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.rateBtn,
        { backgroundColor: bg, opacity: disabled ? 0.35 : 1 },
      ]}
    >
      <Text style={[styles.rateBtnText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper, padding: 16, gap: 16 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.paper,
    gap: 12,
    padding: 24,
  },
  header: { gap: 4 },
  title: { fontSize: 20, fontWeight: '700', color: tokens.ink },
  meta: { fontSize: 13, color: tokens.inkMuted },
  card: {
    flex: 1,
    backgroundColor: tokens.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  tl: { fontSize: 32, fontWeight: '700', color: tokens.ink, textAlign: 'center' },
  ar: {
    fontSize: 20,
    color: tokens.inkMuted,
    textAlign: 'center',
    lineHeight: 30,
  },
  example: { fontSize: 14, color: tokens.meta, textAlign: 'center' },
  hint: { fontSize: 14, color: tokens.meta, textAlign: 'center' },
  actions: { gap: 10 },
  rateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rateBtn: {
    flexGrow: 1,
    minWidth: '45%',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  rateBtnText: { fontWeight: '700', fontSize: 15 },
  primaryBtn: {
    backgroundColor: tokens.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondaryBtn: {
    backgroundColor: tokens.panel,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { color: tokens.ink, fontWeight: '600', fontSize: 15 },
  ghostBtn: {
    backgroundColor: tokens.panel,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  ghostBtnText: { color: tokens.ink, fontWeight: '600' },
  retry: {
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: tokens.primary, fontWeight: '700' },
  error: { fontSize: 16, color: tokens.ink, textAlign: 'center' },
  errorInline: { color: tokens.attention, fontSize: 13 },
  doneTitle: { fontSize: 24, fontWeight: '700', color: tokens.ink },
});
