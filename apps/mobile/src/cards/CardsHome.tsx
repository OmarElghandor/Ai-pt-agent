import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  CardsHomeContinueSchema,
  DecksListingSchema,
  WorkDeckHomeSchema,
  tokens,
  type CardsHomeContinue,
  type DecksListing,
  type WorkDeckHome,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';

type Tab = 'continue' | 'lessons' | 'work';

export function CardsHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('continue');
  const [listing, setListing] = useState<DecksListing | null>(null);
  const [cont, setCont] = useState<CardsHomeContinue | null>(null);
  const [work, setWork] = useState<WorkDeckHome | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const [decksRes, contRes, workRes] = await Promise.all([
        apiFetch('/api/v2/decks'),
        apiFetch('/api/v2/cards/home', { headers: { 'x-timezone': tz } }),
        apiFetch('/api/v2/work-deck', { headers: { 'x-timezone': tz } }),
      ]);
      if (decksRes.ok) {
        const d = DecksListingSchema.safeParse(await decksRes.json());
        if (d.success) setListing(d.data);
      }
      if (contRes.ok) {
        const c = CardsHomeContinueSchema.safeParse(await contRes.json());
        if (c.success) setCont(c.data);
      }
      if (workRes.ok) {
        const w = WorkDeckHomeSchema.safeParse(await workRes.json());
        if (w.success) setWork(w.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'load_failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openDeck(ref: string, mode: 'study' | 'browse' = 'study') {
    router.push({
      pathname: '/cards/deck/[id]',
      params: { id: ref, mode },
    });
  }

  if (loading && !listing && !cont) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={tokens.primary} />
      </View>
    );
  }

  if (error && !listing) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{t('cards.loadError')}</Text>
        <Pressable onPress={() => void load()} style={styles.retry}>
          <Text style={styles.retryText}>{t('cards.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  const chips = [
    ...(cont?.pinned ? [cont.pinned] : []),
    ...(cont?.chips ?? []),
  ];
  const situations = (listing?.situations ?? []).filter(
    (s) => s.generated !== false && s.total > 0,
  );

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.root}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void load()}
          tintColor={tokens.primary}
        />
      }
    >
      <Text style={styles.title}>{t('cards.title')}</Text>

      <View style={styles.tabs}>
        {(
          [
            ['continue', t('cards.tabContinue')],
            ['lessons', t('cards.tabLessons')],
            ['work', t('cards.tabWork')],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setTab(id)}
            style={[styles.tab, tab === id && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'continue' ? (
        chips.length === 0 ? (
          <Text style={styles.empty}>{t('cards.empty')}</Text>
        ) : (
          chips.map((chip) => (
            <Pressable
              key={chip.deck_ref}
              style={styles.row}
              onPress={() => openDeck(chip.deck_ref, chip.mode)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {chip.title_ar || chip.title_tl}
                </Text>
                <Text style={styles.rowMeta}>
                  {formatCount(chip.learned)}/{formatCount(chip.total)} ·{' '}
                  {chip.mode_label}
                </Text>
              </View>
              <Text style={styles.link}>
                {chip.mode === 'study' ? t('cards.study') : t('cards.browse')}
              </Text>
            </Pressable>
          ))
        )
      ) : null}

      {tab === 'lessons' ? (
        situations.length === 0 ? (
          <Text style={styles.empty}>{t('cards.empty')}</Text>
        ) : (
          situations.map((s) => (
            <Pressable
              key={s.id}
              style={styles.row}
              onPress={() => openDeck(s.id.startsWith('day:') ? s.id : `day:${s.day}`)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {s.title_ar || s.title_tl}
                </Text>
                <Text style={styles.rowMeta}>
                  {t('cards.deckCards', { count: formatCount(s.total) })}
                  {s.graduated != null
                    ? ` · ${formatCount(s.graduated)}`
                    : ''}
                </Text>
              </View>
              <Text style={styles.link}>{t('cards.study')}</Text>
            </Pressable>
          ))
        )
      ) : null}

      {tab === 'work' ? (
        work?.deck_id || work?.deck_ref ? (
          <Pressable
            style={styles.row}
            onPress={() =>
              openDeck(work.deck_ref ?? `official:${work.deck_id}`)
            }
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>
                {work.title_ar || t('cards.workReview')}
              </Text>
              <Text style={styles.rowMeta}>
                {t('cards.deckCards', {
                  count: formatCount(work.due_count ?? work.total ?? 0),
                })}
              </Text>
            </View>
            <Text style={styles.link}>{t('cards.study')}</Text>
          </Pressable>
        ) : (
          <Text style={styles.empty}>{t('cards.empty')}</Text>
        )
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: tokens.paper },
  root: { padding: 20, gap: 12, paddingBottom: 40 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.paper,
    gap: 12,
    padding: 24,
  },
  title: { fontSize: 28, fontWeight: '700', color: tokens.ink },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: tokens.panel,
  },
  tabActive: { backgroundColor: tokens.primaryTint },
  tabText: { fontSize: 13, fontWeight: '600', color: tokens.inkMuted },
  tabTextActive: { color: tokens.primary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: tokens.card,
    borderWidth: 1,
    borderColor: tokens.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  rowTitle: { fontSize: 16, fontWeight: '700', color: tokens.ink },
  rowMeta: { fontSize: 12, color: tokens.inkMuted, marginTop: 2 },
  link: { fontSize: 13, fontWeight: '700', color: tokens.primary },
  empty: { fontSize: 15, color: tokens.inkMuted, lineHeight: 22 },
  error: { fontSize: 16, color: tokens.ink, textAlign: 'center' },
  retry: {
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: tokens.primary, fontWeight: '700' },
});
