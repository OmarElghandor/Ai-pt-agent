import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  CardsTodaySchema,
  DeckDetailSchema,
  tokens,
  type DeckDetail,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { RichText } from '../lesson/RichText';
import { Icon } from '../ui/Icon';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { AudioChip } from './AudioChip';
import { cardsReviewHref } from './href';
import { TargetWord } from './TargetWord';
import { tzHeaders } from './tz';

export function DeckDetailView({
  deckId,
  group,
}: {
  deckId: string;
  group?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [deck, setDeck] = useState<DeckDetail | null>(null);
  const [todayIds, setTodayIds] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const generateStarted = useRef(false);
  const [targetLang, setTargetLang] = useState('pt-PT');

  const loadDeck = useCallback(async () => {
    const qs = group ? `?group=${encodeURIComponent(group)}` : '';
    const res = await apiFetch(
      `/api/v2/decks/${encodeURIComponent(deckId)}${qs}`,
    );
    if (!res.ok) throw new Error(String(res.status));
    const parsed = DeckDetailSchema.safeParse(await res.json());
    if (!parsed.success) throw new Error('deck_shape');
    return parsed.data;
  }, [deckId, group]);

  const generateDeck = useCallback(async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await apiFetch(
        `/api/v2/decks/${encodeURIComponent(deckId)}/generate`,
        { method: 'POST' },
      );
      const body = (await res.json().catch(() => null)) as {
        status?: string;
        message_eg?: string;
      } | null;
      if (!res.ok || body?.status === 'failed') {
        setGenError(body?.message_eg ?? t('cards.generateFailed'));
        return;
      }
      if (body?.status === 'generating') {
        await new Promise((r) => setTimeout(r, 2000));
        const retry = await apiFetch(
          `/api/v2/decks/${encodeURIComponent(deckId)}/generate`,
          { method: 'POST' },
        );
        const retryBody = (await retry.json().catch(() => null)) as {
          status?: string;
          message_eg?: string;
        } | null;
        if (!retry.ok || retryBody?.status === 'failed') {
          setGenError(retryBody?.message_eg ?? t('cards.generateFailed'));
          return;
        }
      }
      const data = await loadDeck();
      setDeck(data);
      if (data.needs_generate || data.total === 0) {
        setGenError(t('cards.generateFailed'));
      }
    } catch {
      setGenError(t('cards.generateFailed'));
    } finally {
      setGenerating(false);
    }
  }, [deckId, loadDeck, t]);

  useEffect(() => {
    generateStarted.current = false;
    let cancelled = false;
    (async () => {
      try {
        const data = await loadDeck();
        if (cancelled) return;
        setDeck(data);
        if (
          data.kind === 'situation' &&
          (data.needs_generate || data.total === 0) &&
          !generateStarted.current
        ) {
          generateStarted.current = true;
          await generateDeck();
        }
      } catch {
        if (!cancelled) setError('failed');
      }
    })();
    (async () => {
      try {
        const res = await apiFetch('/api/v2/cards/today', {
          headers: tzHeaders(),
        });
        if (!res.ok) return;
        const parsed = CardsTodaySchema.safeParse(await res.json());
        if (!cancelled && parsed.success) {
          setTodayIds(new Set(parsed.data.cards.map((c) => c.item_id)));
        }
      } catch {
        if (!cancelled) setTodayIds(new Set());
      }
    })();
    void apiFetch('/api/v2/me/summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((raw: { target_lang?: string } | null) => {
        if (raw?.target_lang) setTargetLang(raw.target_lang);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [deckId, loadDeck, generateDeck]);

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={[styles.muted, uiFont()]}>{t('cards.deckMissing')}</Text>
      </View>
    );
  }
  if (!deck) return <ScreenLoading label={t('cards.loadingDeck')} />;

  if (generating || (deck.needs_generate && !genError)) {
    return (
      <View style={styles.root}>
        <View style={{ paddingTop: insets.top }}>
          <Header title={deck.title_tl} onBack={() => router.replace('/(tabs)/cards')} />
        </View>
        <ScreenLoading fullScreen={false} label={t('cards.preparingCards')} />
      </View>
    );
  }
  if (genError && (deck.needs_generate || deck.total === 0)) {
    return (
      <View style={styles.root}>
        <View style={{ paddingTop: insets.top }}>
          <Header title={deck.title_tl} onBack={() => router.replace('/(tabs)/cards')} />
        </View>
        <Text style={[styles.muted, uiFont()]}>{genError}</Text>
        <Pressable
          style={styles.primary}
          onPress={() => {
            generateStarted.current = true;
            void generateDeck();
          }}
        >
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.tryAgain')}</Text>
        </Pressable>
      </View>
    );
  }

  const detail = deck;
  const isUgC = detail.kind === 'custom' || detail.kind === 'official';
  const bareId = detail.id.replace(/^(custom|official):/, '');
  const reviewLabel =
    detail.kind === 'verb'
      ? t('cards.reviewVerb')
      : detail.kind === 'weak'
        ? t('cards.reviewWeak')
        : isUgC
          ? t('cards.reviewThisDeck')
          : t('cards.reviewSituation');

  async function addDeck() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch(
        `/api/v2/custom-decks/${encodeURIComponent(bareId)}/add`,
        {
          method: 'POST',
          body: JSON.stringify({
            deck_kind: detail.kind === 'official' ? 'official' : 'custom',
          }),
        },
      );
      if (!res.ok) throw new Error('add');
      setDeck({ ...detail, added: true });
      setMsg(t('cards.addedToMine'));
    } catch {
      setMsg(t('cards.addFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function reportDeck() {
    if (busy || detail.kind !== 'custom') return;
    setBusy(true);
    try {
      const res = await apiFetch(
        `/api/v2/custom-decks/${encodeURIComponent(bareId)}/report`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: 'wrong_word' }),
        },
      );
      if (!res.ok) throw new Error('report');
      setMsg(t('cards.reportThanks'));
    } catch {
      setMsg(t('cards.reportFailed'));
    } finally {
      setBusy(false);
    }
  }

  function resetDeckProgress() {
    if (busy) return;
    Alert.alert(t('cards.resetDeck'), t('cards.resetConfirm'), [
      { text: t('cards.cancel'), style: 'cancel' },
      {
        text: t('cards.resetDeck'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setBusy(true);
            setMsg(null);
            try {
              const res = await apiFetch(
                `/api/v2/decks/${encodeURIComponent(deckId)}/reset`,
                { method: 'POST' },
              );
              if (!res.ok) throw new Error('reset');
              const data = await loadDeck();
              setDeck(data);
              setMsg(t('cards.resetDone'));
            } catch {
              setMsg(t('cards.resetFailed'));
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  }

  const todayCount = todayIds
    ? detail.items.filter((row) => todayIds.has(row.item_id)).length
    : (detail.today ?? 0);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.root, { paddingTop: insets.top + 8 }]}
    >
      <Header
        title={detail.title_tl}
        subtitle={detail.group_title_ar}
        day={detail.day}
        situation={detail.situation_eg}
        onBack={() => router.replace('/(tabs)/cards')}
      />

      <View style={styles.cover}>
        <Icon name="image" size={32} color={tokens.inkMuted} />
      </View>

      <View style={styles.stats}>
        <Stat label={t('cards.statAll')} value={detail.total} />
        <Stat label={t('cards.statToday')} value={todayCount} />
        <Stat label={t('cards.statGraduated')} value={detail.graduated ?? 0} />
      </View>

      {isUgC && !detail.added ? (
        <Pressable style={styles.primary} disabled={busy} onPress={() => void addDeck()}>
          <Text style={[styles.primaryText, uiFont('bold')]}>{t('cards.addDeck')}</Text>
        </Pressable>
      ) : null}

      <Pressable
        style={styles.primary}
        onPress={() =>
          router.push(
            cardsReviewHref({
              deck: deckId,
              group: group || detail.group,
            }),
          )
        }
      >
        <Text style={[styles.primaryText, uiFont('bold')]}>{reviewLabel}</Text>
      </Pressable>

      <Pressable disabled={busy} onPress={resetDeckProgress}>
        <Text style={[styles.link, uiFont()]}>{t('cards.resetDeck')}</Text>
      </Pressable>

      {msg ? <Text style={[styles.muted, uiFont()]}>{msg}</Text> : null}

      {detail.reportable ? (
        <Pressable disabled={busy} onPress={() => void reportDeck()}>
          <Text style={[styles.link, uiFont()]}>{t('cards.reportDeck')}</Text>
        </Pressable>
      ) : null}

      {detail.items.map((row) => (
        <View key={row.item_id} style={styles.itemRow}>
          <AudioChip text={row.tl} targetLang={targetLang} />
          <Pressable
            style={{ flex: 1 }}
            onPress={() =>
              router.push(
                cardsReviewHref({
                  item: row.item_id,
                }),
              )
            }
          >
            <TargetWord tl={row.tl} gender={row.gender} />
          </Pressable>
          <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
            {statusLabel(row.status, t)}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

function statusLabel(
  status: string,
  t: (key: string) => string,
): string {
  if (status === 'new') return t('cards.statusNew');
  if (status === 'reviewing') return t('cards.statusReviewing');
  if (status === 'weak') return t('cards.statusWeak');
  if (status === 'graduated') return t('cards.statusGraduated');
  return status;
}

function Header({
  title,
  subtitle,
  day,
  situation,
  onBack,
}: {
  title: string;
  subtitle?: string;
  day?: number;
  situation?: string;
  onBack: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Pressable onPress={onBack} style={styles.backBtn} accessibilityLabel="back">
        <Icon name="arrow_forward" size={24} color={tokens.primary} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <RichText
          segments={[{ text: title, lang: 'tl', bold: true }]}
          style={{ fontSize: 18, color: tokens.primary }}
        />
        {subtitle ? (
          <Text style={[{ marginTop: 4, fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
            {subtitle}
          </Text>
        ) : null}
        {day ? (
          <RichText
            segments={[
              { text: `Dia ${day}`, lang: 'tl' },
              ...(situation
                ? [
                    { text: ' · ', lang: 'tl' as const },
                    { text: situation, lang: 'eg' as const },
                  ]
                : []),
            ]}
            style={{ marginTop: 4, fontSize: 12, color: tokens.inkMuted }}
          />
        ) : null}
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={[{ fontSize: 20, color: tokens.primary }, latinFont, { fontWeight: '700' }]}>
        {formatCount(value)}
      </Text>
      <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: tokens.paper },
  root: { padding: 16, gap: 16, paddingBottom: 40 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.paper,
    padding: 24,
  },
  muted: { fontSize: 14, color: tokens.inkMuted },
  primary: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: tokens.paper, fontSize: 16 },
  link: {
    minHeight: 44,
    textAlign: 'center',
    color: tokens.inkMuted,
    textDecorationLine: 'underline',
    fontSize: 14,
  },
  cover: {
    height: 140,
    borderRadius: 16,
    backgroundColor: tokens.nested,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: { flexDirection: 'row', gap: 12 },
  stat: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: tokens.card,
    borderWidth: 1,
    borderColor: tokens.line,
    paddingVertical: 12,
    alignItems: 'center',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: tokens.card,
    borderWidth: 1,
    borderColor: tokens.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
