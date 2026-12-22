import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  CardsHomeContinueSchema,
  CardsTodaySchema,
  DecksListingSchema,
  LevelsTabHomeSchema,
  LevelsTabMetaSchema,
  MeSummarySchema,
  MicroSeriesListingSchema,
  PublicDecksListingSchema,
  WeekSessionCountsSchema,
  chunkLevelsDecks,
  isEntitlementActive,
  tokens,
  type CardsHomeContinue,
  type CardsToday,
  type DecksListing,
  type LevelsDeckRow,
  type LevelsTabHome,
  type LevelsTabMeta,
  type MeSummary,
  type MicroSeriesTile,
  type PublicDeckTile,
  type SituationDeckSummary,
  type VerbDeckSummary,
  type VocabLevel,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { clientErrorMessage } from '../lib/errors';
import { formatCount } from '../lib/formatLocale';
import { Icon } from '../ui/Icon';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { WeekProgressBar } from '../home/WeekProgressBar';
import { UpgradeButton } from '../paywall/UpgradeButton';
import { cardsDeckHref, cardsReviewHref } from './href';
import { tzHeaders } from './tz';
import { WorkDeckTab } from './WorkDeckTab';

type Tab = 'levels' | 'lessons' | 'work' | 'verbs' | 'themes' | 'learners';

const TABS: Tab[] = ['levels', 'lessons', 'work', 'verbs', 'themes', 'learners'];

function titleMatches(q: string, ...titles: Array<string | null | undefined>) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return titles.some((t) => (t ?? '').toLowerCase().includes(needle));
}

function pickShorter(a: string, b: string) {
  const aa = a.trim();
  const bb = b.trim();
  if (!aa) return bb;
  if (!bb) return aa;
  return aa.length <= bb.length ? aa : bb;
}

function mergeLevels(
  meta: LevelsTabMeta,
  bands: Partial<Record<VocabLevel, LevelsTabHome>>,
): LevelsTabHome {
  const levels: NonNullable<LevelsTabHome['levels']> = [];
  const decks: LevelsDeckRow[] = [];
  for (const lv of ['A1', 'A2', 'B1'] as VocabLevel[]) {
    const band = bands[lv];
    if (!band?.levels?.length && !band?.decks?.length) continue;
    if (band.levels?.length) levels.push(...band.levels);
    decks.push(...(band.decks ?? []));
  }
  return {
    empty: meta.empty && decks.length === 0,
    needs_starting_level: meta.needs_starting_level,
    starting_level: meta.starting_level,
    path_deck_key: meta.path_deck_key,
    path_topic_title: meta.path_topic_title,
    path_deck_title: meta.path_deck_title,
    say_count: meta.say_count,
    understand_count: meta.understand_count,
    pace: meta.pace,
    pace_line: meta.pace_line,
    levels,
    topics: levels.flatMap((l) => l.topics),
    decks,
    level: meta.starting_level,
  };
}

export function CardsHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab = TABS.includes(params.tab as Tab)
    ? (params.tab as Tab)
    : 'levels';
  const [tab, setTab] = useState<Tab>(initialTab);
  const [searchQ, setSearchQ] = useState('');
  const [listing, setListing] = useState<DecksListing | null>(null);
  const [today, setToday] = useState<CardsToday | null>(null);
  const [summary, setSummary] = useState<MeSummary | null>(null);
  const [cont, setCont] = useState<CardsHomeContinue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [learnerDecks, setLearnerDecks] = useState<PublicDeckTile[]>([]);
  const [themeDecks, setThemeDecks] = useState<PublicDeckTile[]>([]);
  const [microSeries, setMicroSeries] = useState<MicroSeriesTile[]>([]);
  const [learnerSort, setLearnerSort] = useState<'popular' | 'new'>('popular');
  const [levelsHome, setLevelsHome] = useState<LevelsTabHome | null>(null);
  const [levelsLoading, setLevelsLoading] = useState(false);
  const [graduatedOpen, setGraduatedOpen] = useState(false);
  const [closedWeeks, setClosedWeeks] = useState<Set<number>>(() => new Set());
  const [weekCounts, setWeekCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (params.tab && TABS.includes(params.tab as Tab)) {
      setTab(params.tab as Tab);
    }
  }, [params.tab]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, tRes, sRes, homeRes] = await Promise.all([
        apiFetch('/api/v2/decks'),
        apiFetch('/api/v2/cards/today', { headers: tzHeaders() }),
        apiFetch('/api/v2/me/summary'),
        apiFetch('/api/v2/cards/home', { headers: tzHeaders() }),
      ]);
      if (!dRes.ok) throw new Error(`decks ${dRes.status}`);
      if (!tRes.ok) throw new Error(`today ${tRes.status}`);
      const d = DecksListingSchema.safeParse(await dRes.json());
      const td = CardsTodaySchema.safeParse(await tRes.json());
      if (!d.success) throw new Error('decks_shape');
      if (!td.success) throw new Error('today_shape');
      setListing(d.data);
      setToday(td.data);
      if (homeRes.ok) {
        const c = CardsHomeContinueSchema.safeParse(await homeRes.json());
        if (c.success) setCont(c.data);
      }
      if (sRes.ok) {
        const s = MeSummarySchema.safeParse(await sRes.json());
        if (s.success) setSummary(s.data);
      }
    } catch (err) {
      setError(clientErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLevels = useCallback(async (force = false) => {
    setLevelsLoading(true);
    try {
      const metaRes = await apiFetch('/api/v2/levels-deck');
      if (!metaRes.ok) throw new Error('meta');
      const metaParsed = LevelsTabMetaSchema.safeParse(await metaRes.json());
      if (!metaParsed.success) throw new Error('meta_shape');
      const meta = metaParsed.data;
      const bands: Partial<Record<VocabLevel, LevelsTabHome>> = {};
      setLevelsHome(mergeLevels(meta, bands));
      if (meta.needs_starting_level) {
        setLevelsLoading(false);
        return;
      }
      const a1 = await apiFetch('/api/v2/levels-deck?level=A1');
      if (a1.ok) {
        const parsed = LevelsTabHomeSchema.safeParse(await a1.json());
        if (parsed.success) bands.A1 = parsed.data;
      }
      setLevelsHome(mergeLevels(meta, bands));
      const [a2, b1] = await Promise.all([
        apiFetch('/api/v2/levels-deck?level=A2'),
        apiFetch('/api/v2/levels-deck?level=B1'),
      ]);
      if (a2.ok) {
        const parsed = LevelsTabHomeSchema.safeParse(await a2.json());
        if (parsed.success) bands.A2 = parsed.data;
      }
      if (b1.ok) {
        const parsed = LevelsTabHomeSchema.safeParse(await b1.json());
        if (parsed.success) bands.B1 = parsed.data;
      }
      setLevelsHome(mergeLevels(meta, bands));
    } catch {
      if (force) setLevelsHome(null);
    } finally {
      setLevelsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const searching = Boolean(searchQ.trim());
  const levelBand = (levelsHome?.level ??
    levelsHome?.starting_level ??
    'A1') as VocabLevel;

  useEffect(() => {
    if (
      tab !== 'levels' ||
      !levelsHome ||
      levelsHome.empty ||
      levelsHome.needs_starting_level ||
      searching
    ) {
      return;
    }
    let cancelled = false;
    void apiFetch(
      `/api/v2/levels/week-session?counts=1&level=${encodeURIComponent(levelBand)}`,
      { headers: tzHeaders() },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        const parsed = WeekSessionCountsSchema.safeParse(raw);
        if (!cancelled && parsed.success && parsed.data.weeks) {
          setWeekCounts(parsed.data.weeks);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tab, levelsHome, levelBand, searching]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (tab === 'learners') {
          const res = await apiFetch(
            `/api/v2/custom-decks/public?sort=${learnerSort}`,
          );
          if (res.ok && !cancelled) {
            const parsed = PublicDecksListingSchema.safeParse(await res.json());
            if (parsed.success) setLearnerDecks(parsed.data.decks);
          }
        }
        if (tab === 'themes') {
          const [res, microRes] = await Promise.all([
            apiFetch('/api/v2/custom-decks/official'),
            apiFetch('/api/v2/micro/series'),
          ]);
          if (res.ok && !cancelled) {
            const parsed = PublicDecksListingSchema.safeParse(await res.json());
            if (parsed.success) setThemeDecks(parsed.data.decks);
          }
          if (microRes.ok && !cancelled) {
            const parsed = MicroSeriesListingSchema.safeParse(
              await microRes.json(),
            );
            if (parsed.success) setMicroSeries(parsed.data.all ?? []);
          }
        }
        if (tab === 'levels') {
          await loadLevels();
        }
      } catch {
        /* tab load is best-effort */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, learnerSort, loadLevels]);

  async function pickStartingLevel(level: VocabLevel) {
    setLevelsLoading(true);
    const res = await apiFetch('/api/v2/levels-deck', {
      method: 'PATCH',
      body: JSON.stringify({ starting_level: level }),
    });
    if (!res.ok) {
      setLevelsLoading(false);
      return;
    }
    await loadLevels(true);
  }

  if (loading && !listing && !today) {
    return <ScreenLoading label={t('cards.loadingCards')} />;
  }

  if (error && !listing) {
    return (
      <View style={styles.centered}>
        <Text style={[styles.error, uiFont()]}>{t('cards.loadError')}</Text>
        <Pressable onPress={() => void load()} style={styles.retry}>
          <Text style={[styles.retryText, uiFont('bold')]}>{t('cards.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  const total = today?.progress.total ?? 0;
  const remaining = Math.max(0, total - (today?.progress.rated ?? 0));
  const done = today?.status === 'done' || (total > 0 && remaining === 0);
  const queueIds = new Set((today?.cards ?? []).map((c) => c.item_id));
  const duePillCount = remaining > 0 ? remaining : total;
  const review = summary?.review ?? null;
  const reviewMinutes = review?.budget_minutes ?? 14;
  const reviewRounds = review?.rounds_total ?? 3;
  const reviewRound = Math.max(1, (review?.rounds_done ?? 0) + 1);
  const reviewDone = Boolean(review?.done);
  const reviewInProgress = Boolean(review?.in_progress);
  const masteryLine = summary?.mastery.line_eg ?? null;

  const situations = (listing?.situations ?? []).filter((d) =>
    titleMatches(searchQ, d.situation_tl, d.situation_eg, d.title_tl, d.title_ar),
  );
  const verbs = (listing?.verbs ?? []).filter((v) =>
    titleMatches(searchQ, v.lemma, v.meaning_ar),
  );
  const themesFiltered = themeDecks.filter((d) =>
    titleMatches(searchQ, d.title_tl, d.title_ar),
  );
  const learnersFiltered = learnerDecks.filter((d) =>
    titleMatches(searchQ, d.title_tl, d.title_ar),
  );
  const levelsDecksFiltered = (levelsHome?.decks ?? []).filter((d) =>
    titleMatches(searchQ, d.title_tl, d.title_ar, d.level, d.topic_id, d.key),
  );
  const microFiltered = microSeries.filter((s) =>
    titleMatches(searchQ, s.title_tl, s.title_ar),
  );

  const extraChips = (cont?.chips ?? []).filter(
    (chip) => chip.deck_ref !== cont?.pinned?.deck_ref,
  );
  const weekChunks =
    tab === 'levels' && !searching
      ? chunkLevelsDecks(levelsDecksFiltered, 6)
      : [];

  const header = (
    <View style={{ gap: 12 }}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, uiFont('semibold')]}>{t('cards.title')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {summary?.entitlement?.paywall_visible &&
          !isEntitlementActive(summary.entitlement) ? (
            <UpgradeButton />
          ) : null}
          <View style={styles.pill}>
            <View style={styles.pillDot} />
            <Text style={[styles.pillText, uiFont('semibold')]}>
              {duePillCount > 0
                ? t('cards.dueToday', { count: formatCount(duePillCount) })
                : t('cards.dueNone')}
            </Text>
          </View>
        </View>
      </View>

      {cont?.pinned ? (
        <View style={{ gap: 8 }}>
          <Pressable
            style={styles.continueCard}
            onPress={() =>
              router.push(
                cardsReviewHref({
                  deck: cont.pinned!.deck_ref,
                  mode: cont.pinned!.mode === 'study' ? 'study' : undefined,
                }),
              )
            }
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.mutedSm, uiFont()]}>
                {t('cards.continueFrom')}
              </Text>
              <Text style={[styles.continueTitle, uiFont('semibold')]}>
                {cont.pinned.title_ar}
                {cont.pinned.total > 0
                  ? ` · ${t('cards.continueProgress', {
                      learned: formatCount(cont.pinned.learned),
                      total: formatCount(cont.pinned.total),
                    })}`
                  : ''}
                {` · ${
                  cont.pinned.mode === 'study'
                    ? t('cards.study')
                    : t('cards.browse')
                }`}
              </Text>
            </View>
            <View style={styles.playBtn}>
              <Icon name="play_arrow" size={24} fill color={tokens.paper} />
            </View>
          </Pressable>
          {extraChips.length > 0 ? (
            <View style={styles.chipWrap}>
              {extraChips.map((chip) => (
                <Pressable
                  key={chip.deck_ref}
                  style={styles.chip}
                  onPress={() =>
                    router.push(
                      cardsReviewHref({
                        deck: chip.deck_ref,
                        mode: chip.mode === 'study' ? 'study' : undefined,
                      }),
                    )
                  }
                >
                  <Text style={[styles.chipText, uiFont('semibold')]}>
                    {chip.title_ar}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {today?.return_after_break_line ? (
        <Text style={[styles.mutedSm, uiFont()]}>
          {today.return_after_break_line}
        </Text>
      ) : null}

      <Banner
        icon="bolt"
        fill
        title={
          done
            ? t('cards.todayDone', {
                done: formatCount(total),
                tomorrow: formatCount(today?.tomorrow ?? 0),
              })
            : total === 0
              ? t('cards.todayNone')
              : t('cards.todayBanner', { count: formatCount(total) })
        }
        subtitle={t('cards.todayBannerSub')}
        cta={done || total === 0 ? null : t('cards.start')}
        onPress={() => router.push(cardsReviewHref())}
        tinted
      />

      <Banner
        icon="layers"
        title={
          reviewDone
            ? t('cards.reviewDone')
            : reviewInProgress
              ? t('cards.reviewRound', {
                  round: formatCount(reviewRound),
                  total: formatCount(reviewRounds),
                })
              : t('cards.reviewBanner', { minutes: formatCount(reviewMinutes) })
        }
        subtitle={t('cards.reviewBannerSub')}
        cta={reviewDone ? null : reviewInProgress ? t('cards.continue') : t('cards.start')}
        onPress={() => router.push('/(tabs)/review')}
      />

      <View style={styles.search}>
        <Icon name="search" size={20} color={tokens.inkMuted} />
        <TextInput
          value={searchQ}
          onChangeText={setSearchQ}
          placeholder={t('cards.searchPlaceholder')}
          placeholderTextColor={tokens.inkMuted}
          style={[styles.searchInput, uiFont()]}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
      >
        {TABS.map((id) => (
          <Pressable
            key={id}
            onPress={() => setTab(id)}
            style={[styles.tab, tab === id && styles.tabActive]}
          >
            <Text
              style={[
                styles.tabText,
                uiFont('semibold'),
                tab === id && styles.tabTextActive,
              ]}
            >
              {t(
                id === 'levels'
                  ? 'cards.tabLevels'
                  : id === 'lessons'
                    ? 'cards.tabLessons'
                    : id === 'work'
                      ? 'cards.tabWork'
                      : id === 'verbs'
                        ? 'cards.tabVerbs'
                        : id === 'themes'
                          ? 'cards.tabThemes'
                          : 'cards.tabLearners',
              )}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {tab === 'learners' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={() => setLearnerSort('popular')}
            style={[styles.sortBtn, learnerSort === 'popular' && styles.sortOn]}
          >
            <Text
              style={[
                styles.sortText,
                uiFont('semibold'),
                learnerSort === 'popular' && styles.sortTextOn,
              ]}
            >
              {t('cards.sortPopular')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setLearnerSort('new')}
            style={[styles.sortBtn, learnerSort === 'new' && styles.sortOn]}
          >
            <Text
              style={[
                styles.sortText,
                uiFont('semibold'),
                learnerSort === 'new' && styles.sortTextOn,
              ]}
            >
              {t('cards.sortNew')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {tab === 'work' ? (
        titleMatches(searchQ, 'Mãos à obra', 'الشغل', 'كلام الشغل', 'Work') ||
        !searchQ.trim() ? (
          <WorkDeckTab />
        ) : (
          <EmptyHint text={t('cards.searchEmpty')} />
        )
      ) : null}

      {tab === 'levels' ? (
        <LevelsPanel
          home={levelsHome}
          loading={levelsLoading}
          searchQ={searchQ}
          filteredDecks={levelsDecksFiltered}
          onPickLevel={pickStartingLevel}
          onOpenDeck={(deckRef) =>
            router.push(cardsReviewHref({ deck: deckRef }))
          }
        />
      ) : null}

      {tab === 'lessons' ? (
        <View style={styles.grid}>
          {situations.map((deck) => (
            <SituationTile
              key={deck.id}
              deck={deck}
              queueIds={queueIds}
              onPress={() =>
                router.push(
                  cardsDeckHref(
                    deck.id.startsWith('day:') ? deck.id : `day:${deck.day}`,
                  ),
                )
              }
            />
          ))}
        </View>
      ) : null}

      {tab === 'verbs' || tab === 'themes' || tab === 'learners' ? (
        <View style={styles.grid}>
          {tab === 'verbs'
            ? verbs.map((v) => (
                <VerbTile
                  key={v.id}
                  verb={v}
                  onPress={() => router.push(cardsDeckHref(v.id))}
                />
              ))
            : null}
          {tab === 'themes'
            ? microFiltered.map((s) => (
                <View key={s.id ?? s.slug} style={styles.tile}>
                  <View style={[styles.tileImage, styles.microTileImage]}>
                    <Text
                      style={[
                        { color: tokens.paper, textAlign: 'center' },
                        latinFont,
                      ]}
                    >
                      {s.title_tl}
                    </Text>
                  </View>
                  <Text style={[styles.tileTitleAr, uiFont()]} numberOfLines={1}>
                    {s.title_ar}
                  </Text>
                  <Text style={[styles.tileMeta, uiFont()]}>
                    {t('cards.microClips', {
                      done: formatCount(s.finished_count ?? 0),
                      total: formatCount(s.clip_count ?? 0),
                    })}
                  </Text>
                  <View style={styles.microActions}>
                    <Pressable
                      style={styles.microWatch}
                      onPress={() =>
                        router.push({
                          pathname: '/micro/[series]',
                          params: { series: s.slug },
                        })
                      }
                    >
                      <Text style={[styles.microWatchText, uiFont('semibold')]}>
                        {t('cards.microWatch')}
                      </Text>
                    </Pressable>
                    {s.official_deck_id ? (
                      <Pressable
                        style={styles.microReview}
                        onPress={() =>
                          router.push(
                            cardsReviewHref({
                              deck: `official:${s.official_deck_id}`,
                            }),
                          )
                        }
                      >
                        <Text
                          style={[styles.microReviewText, uiFont('semibold')]}
                        >
                          {t('cards.microReview')}
                        </Text>
                      </Pressable>
                    ) : (
                      <View style={[styles.microReview, styles.microReviewOff]}>
                        <Text
                          style={[styles.microReviewText, uiFont('semibold')]}
                        >
                          {t('cards.microReview')}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              ))
            : null}
          {tab === 'themes'
            ? themesFiltered
                .filter(
                  (d) =>
                    !microSeries.some((s) => s.official_deck_id === d.id),
                )
                .map((d) => (
                  <PublicTile
                    key={d.id}
                    deck={d}
                    hideAdded
                    onPress={() =>
                      router.push(cardsDeckHref(`official:${d.id}`))
                    }
                  />
                ))
            : null}
          {tab === 'learners'
            ? learnersFiltered.map((d) => (
                <PublicTile
                  key={d.id}
                  deck={d}
                  onPress={() => router.push(cardsDeckHref(`custom:${d.id}`))}
                />
              ))
            : null}
        </View>
      ) : null}

      {tab === 'lessons' && situations.length === 0 ? (
        <EmptyHint text={t('cards.lessonsEmpty')} />
      ) : null}
      {tab === 'verbs' && verbs.length === 0 ? (
        <EmptyHint text={t('cards.verbsEmpty')} />
      ) : null}
      {tab === 'themes' &&
      microFiltered.length === 0 &&
      themesFiltered.length === 0 ? (
        <EmptyHint text={t('cards.themesEmpty')} />
      ) : null}
      {tab === 'learners' && learnersFiltered.length === 0 ? (
        <EmptyHint text={t('cards.learnersEmpty')} />
      ) : null}
    </View>
  );

  const footer = (
    <View style={{ gap: 12, paddingTop: 12 }}>
      {masteryLine ? (
        <Text style={[styles.mastery, uiFont('semibold')]}>{masteryLine}</Text>
      ) : null}

      {(listing?.weakCount ?? 0) > 0 ? (
        <Pressable
          style={styles.weakRow}
          onPress={() => router.push(cardsDeckHref('weak'))}
        >
          <Text style={[{ color: tokens.action, fontSize: 14 }, uiFont('semibold')]}>
            {t('cards.weakRow', { count: formatCount(listing!.weakCount!) })}
          </Text>
          <Icon name="arrow_back" size={20} color={tokens.action} />
        </Pressable>
      ) : null}

      <Pressable
        style={styles.createRow}
        onPress={() => router.push('/cards/create')}
      >
        <Text style={[{ color: tokens.primary, fontSize: 14 }, uiFont('semibold')]}>
          {t('cards.createDeck')}
        </Text>
        <Icon name="arrow_back" size={20} color={tokens.primary} />
      </Pressable>

      <Pressable
        style={styles.graduated}
        onPress={() => setGraduatedOpen((v) => !v)}
      >
        <Text style={[{ color: tokens.primary, fontSize: 14 }, uiFont('semibold')]}>
          {t('cards.graduatedSummary', {
            count: formatCount(listing?.graduatedTotal ?? 0),
          })}
        </Text>
        {graduatedOpen ? (
          <Text style={[{ marginTop: 8, color: tokens.inkMuted, fontSize: 12 }, uiFont()]}>
            {t('cards.understoodSaid', {
              understood: formatCount(listing?.understood ?? 0),
              said: formatCount(listing?.said ?? 0),
            })}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );

  return (
    <FlatList
      style={styles.scroll}
      contentContainerStyle={[styles.root, { paddingTop: insets.top + 12 }]}
      data={weekChunks}
      keyExtractor={(chunk) => `week-${chunk.week}`}
      initialNumToRender={2}
      windowSize={4}
      maxToRenderPerBatch={2}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void load()}
          tintColor={tokens.primary}
        />
      }
      renderItem={({ item: chunk }) => (
        <LevelsWeekCard
          chunk={chunk}
          open={!closedWeeks.has(chunk.week)}
          count={weekCounts[String(chunk.week)] ?? 0}
          onToggle={() =>
            setClosedWeeks((prev) => {
              const next = new Set(prev);
              if (next.has(chunk.week)) next.delete(chunk.week);
              else next.add(chunk.week);
              return next;
            })
          }
          onOpenDeck={(deckRef) =>
            router.push(cardsReviewHref({ deck: deckRef }))
          }
          onWeekReview={(includeNew) =>
            router.push(
              cardsReviewHref({
                deck: `week:${levelBand}:${chunk.week}`,
                mode: 'study',
                include_new: includeNew ? '1' : undefined,
              }),
            )
          }
        />
      )}
    />
  );
}

function Banner({
  icon,
  fill,
  title,
  subtitle,
  cta,
  onPress,
  tinted,
}: {
  icon: string;
  fill?: boolean;
  title: string;
  subtitle: string;
  cta: string | null;
  onPress: () => void;
  tinted?: boolean;
}) {
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: tinted ? tokens.panel : tokens.card },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
        <View style={styles.bannerIcon}>
          <Icon name={icon} size={20} fill={fill} color={tokens.primaryStrong} />
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[styles.bannerTitle, uiFont('semibold')]}>
            {title}
          </Text>
          <Text style={[styles.bannerSub, uiFont()]}>{subtitle}</Text>
        </View>
      </View>
      {cta ? (
        <Pressable onPress={onPress} style={styles.bannerCta}>
          <Text style={[{ color: tokens.paper, fontSize: 12 }, uiFont('semibold')]}>
            {cta}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function EmptyHint({ text }: { text: string }) {
  return <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>{text}</Text>;
}

function MasteryFooter({ graduated, total }: { graduated: number; total: number }) {
  const { t } = useTranslation();
  const width = total > 0 ? Math.max(0, Math.min(100, Math.round((graduated / total) * 100))) : 0;
  return (
    <View style={{ gap: 6, paddingTop: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[{ fontSize: 10, color: tokens.inkMuted }, uiFont('bold')]}>
          {t('cards.cardCount', { count: formatCount(total) })}
        </Text>
        <Text style={[{ fontSize: 10, color: tokens.primary }, uiFont('bold')]}>
          {t('cards.studiedOf', {
            learned: formatCount(graduated),
            total: formatCount(total),
          })}
        </Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${width}%` }]} />
      </View>
    </View>
  );
}

function SituationTile({
  deck,
  queueIds,
  onPress,
}: {
  deck: SituationDeckSummary;
  queueIds: Set<string>;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const todayCount = (deck.item_ids ?? []).filter((id) => queueIds.has(id)).length;
  const titleTl = pickShorter(deck.title_tl, deck.situation_tl ?? '');
  const titleAr = pickShorter(deck.title_ar, deck.situation_eg ?? '');
  return (
    <Pressable onPress={onPress} style={styles.tile}>
      <View style={styles.dayBadge}>
        <Text style={[{ color: tokens.paper, fontSize: 11 }, uiFont('bold')]}>
          {formatCount(deck.day)}
        </Text>
      </View>
      {todayCount > 0 ? (
        <View style={styles.todayBadge}>
          <Text style={[{ color: tokens.primary, fontSize: 10 }, uiFont('bold')]}>
            {formatCount(todayCount)}
          </Text>
        </View>
      ) : null}
      <View style={styles.tileImage}>
        <Icon name="image" size={24} color={tokens.inkMuted} />
      </View>
      <Text style={[{ fontSize: 11, color: tokens.primary, textAlign: 'center' }, uiFont('semibold')]}>
        {t('cards.dayN', { day: formatCount(deck.day) })}
      </Text>
      <Text numberOfLines={2} style={[styles.tileTitleTl, latinFont]}>
        {titleTl}
      </Text>
      <Text numberOfLines={1} style={[styles.tileTitleAr, uiFont()]}>
        {titleAr}
      </Text>
      <MasteryFooter graduated={deck.graduated ?? 0} total={deck.total} />
    </Pressable>
  );
}

function VerbTile({
  verb,
  onPress,
}: {
  verb: VerbDeckSummary;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const done = verb.graduated >= verb.total && verb.total > 0;
  return (
    <Pressable onPress={onPress} style={styles.tile}>
      <View style={styles.verbHero}>
        <Text style={[{ color: tokens.paper, fontSize: 20, fontWeight: '700' }, latinFont]}>
          {verb.lemma}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[styles.miniChip, uiFont('bold')]}>{t('cards.verbsChip')}</Text>
        {done ? (
          <Text style={[styles.doneChip, uiFont('bold')]}>{t('cards.complete')}</Text>
        ) : verb.irregular ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            <Icon name="bolt" size={16} color={tokens.attention} />
            <Text style={[{ fontSize: 10, color: tokens.attention }, uiFont('bold')]}>
              {t('cards.irregular')}
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.tileTitleTl, latinFont]}>{verb.lemma}</Text>
      <Text numberOfLines={1} style={[styles.tileTitleAr, uiFont()]}>
        {verb.meaning_ar}
      </Text>
      <MasteryFooter graduated={verb.graduated} total={verb.total} />
    </Pressable>
  );
}

function PublicTile({
  deck,
  hideAdded,
  onPress,
}: {
  deck: PublicDeckTile;
  hideAdded?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.tile}>
      <View style={styles.tileImage}>
        <Text numberOfLines={2} style={[{ color: tokens.inkMuted, textAlign: 'center' }, latinFont]}>
          {deck.title_tl}
        </Text>
      </View>
      <Text numberOfLines={2} style={[styles.tileTitleTl, latinFont]}>
        {deck.title_tl}
      </Text>
      <Text numberOfLines={1} style={[styles.tileTitleAr, uiFont()]}>
        {deck.title_ar}
      </Text>
      <MasteryFooter
        graduated={hideAdded ? 0 : deck.added_count ?? 0}
        total={deck.word_count ?? 0}
      />
    </Pressable>
  );
}

function LevelsPanel({
  home,
  loading,
  searchQ,
  filteredDecks,
  onPickLevel,
  onOpenDeck,
}: {
  home: LevelsTabHome | null;
  loading: boolean;
  searchQ: string;
  filteredDecks: LevelsDeckRow[];
  onPickLevel: (level: VocabLevel) => void;
  onOpenDeck: (deckRef: string) => void;
}) {
  const { t } = useTranslation();
  const searching = Boolean(searchQ.trim());

  if ((loading && !home) || (loading && (home?.decks?.length ?? 0) === 0 && !searching)) {
    return <EmptyHint text={t('cards.levelsLoading')} />;
  }
  if (!home || home.empty) return <EmptyHint text={t('cards.levelsEmpty')} />;

  if (home.needs_starting_level) {
    return (
      <View style={styles.levelCard}>
        <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont('semibold')]}>
          {t('cards.startFrom')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['A1', 'A2', 'B1'] as const).map((lv) => (
            <Pressable
              key={lv}
              onPress={() => onPickLevel(lv)}
              style={styles.levelBtn}
            >
              <Text style={[{ color: tokens.paper, fontWeight: '700' }, latinFont]}>
                {lv}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.levelCard}>
        <Text style={[{ fontSize: 14, color: tokens.primary }, latinFont, { fontWeight: '700' }]}>
          {home.starting_level}
          {home.path_topic_title ? ` · ${home.path_topic_title}` : ''}
          {home.path_deck_title ? ` · ${home.path_deck_title}` : ''}
        </Text>
        <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
          {t('cards.sayUnderstand', {
            said: formatCount(home.say_count),
            understood: formatCount(home.understand_count),
          })}
        </Text>
        {home.pace_line ? (
          <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
            {home.pace_line}
          </Text>
        ) : null}
      </View>

      {filteredDecks.length === 0 ? (
        <EmptyHint
          text={searching ? t('cards.searchEmpty') : t('cards.levelsBandEmpty')}
        />
      ) : searching ? (
        <View style={styles.grid}>
          {filteredDecks.map((deck) => (
            <LevelsDeckTile
              key={deck.key}
              deck={deck}
              onPress={() => onOpenDeck(deck.deck_ref)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function LevelsWeekCard({
  chunk,
  open,
  count,
  onToggle,
  onOpenDeck,
  onWeekReview,
}: {
  chunk: {
    week: number;
    decks: LevelsDeckRow[];
    total: number;
    learned: number;
  };
  open: boolean;
  count: number;
  onToggle: () => void;
  onOpenDeck: (deckRef: string) => void;
  onWeekReview: (includeNew?: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.weekCard}>
      <Pressable onPress={onToggle} style={styles.weekHead}>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont('bold')]}>
              {t('cards.weekN', { week: formatCount(chunk.week) })}
            </Text>
            <Text style={[styles.miniChip, uiFont('semibold')]}>
              {t('cards.decksCount', { count: formatCount(chunk.decks.length) })}
            </Text>
          </View>
          <Text style={[{ fontSize: 11, color: tokens.inkMuted }, uiFont()]}>
            {t('cards.studiedOf', {
              learned: formatCount(chunk.learned),
              total: formatCount(chunk.total),
            })}
          </Text>
          <WeekProgressBar
            total={chunk.total}
            studied={chunk.learned}
            mastered={0}
          />
        </View>
        <Icon
          name={open ? 'expand_less' : 'expand_more'}
          size={24}
          color={tokens.inkMuted}
        />
      </Pressable>
      {open ? (
        <View style={{ gap: 12, padding: 12, borderTopWidth: 1, borderTopColor: tokens.line }}>
          <View style={styles.grid}>
            {chunk.decks.map((deck) => (
              <LevelsDeckTile
                key={deck.key}
                deck={deck}
                onPress={() => onOpenDeck(deck.deck_ref)}
              />
            ))}
          </View>
          {count > 0 ? (
            <Pressable
              onPress={() => onWeekReview()}
              style={styles.weekReviewBtn}
            >
              <Text style={[{ color: tokens.paper, fontSize: 14 }, uiFont('bold')]}>
                {t('cards.weekReview', {
                  week: formatCount(chunk.week),
                  count: formatCount(count),
                })}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.weekEmpty}>
              <Text style={[{ fontSize: 14, color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
                {t('cards.weekReviewEmpty')}
              </Text>
              <Pressable onPress={() => onWeekReview(true)}>
                <Text style={[{ color: tokens.primary, fontSize: 14 }, uiFont('semibold')]}>
                  {t('cards.addNewFromWeek')}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

function LevelsDeckTile({
  deck,
  onPress,
}: {
  deck: LevelsDeckRow;
  onPress: () => void;
}) {
  const studied = deck.learned > 0 || Boolean(deck.image_url);
  const unstudiedGreen = !deck.image_url && !studied;
  if (unstudiedGreen) {
    return (
      <Pressable onPress={onPress} style={[styles.tile, styles.greenTile]}>
        <Text style={[styles.levelBadgeLight, latinFont]}>{deck.level}</Text>
        {deck.locked ? (
          <View style={styles.lock}>
            <Icon name="lock" size={20} color={tokens.paper} />
          </View>
        ) : null}
        <Text
          numberOfLines={3}
          style={[{ color: tokens.paper, fontSize: 22, fontWeight: '700', textAlign: 'center' }, latinFont]}
        >
          {deck.title_tl}
        </Text>
        <Text numberOfLines={1} style={[{ color: tokens.paper, fontSize: 12, textAlign: 'center' }, uiFont()]}>
          {deck.title_ar}
        </Text>
      </Pressable>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tile, deck.is_current ? styles.currentTile : null]}
    >
      <Text style={[styles.levelBadge, latinFont]}>{deck.level}</Text>
      {deck.locked ? (
        <View style={styles.lock}>
          <Icon name="lock" size={20} color={tokens.inkMuted} />
        </View>
      ) : null}
      {deck.image_url ? (
        <Image source={{ uri: deck.image_url }} style={styles.cover} />
      ) : (
        <View style={styles.tileImage}>
          <Text style={[{ color: tokens.inkMuted }, latinFont]}>{deck.level}</Text>
        </View>
      )}
      <Text numberOfLines={2} style={[styles.tileTitleTl, latinFont]}>
        {deck.title_tl}
      </Text>
      <Text numberOfLines={1} style={[styles.tileTitleAr, uiFont()]}>
        {deck.title_ar}
      </Text>
      <MasteryFooter graduated={deck.learned} total={deck.total} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: tokens.paper },
  root: { padding: 16, gap: 12, paddingBottom: 40 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.paper,
    gap: 12,
    padding: 24,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 24, color: tokens.ink },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.panel,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: tokens.primary,
  },
  pillText: { fontSize: 12, color: tokens.inkMuted },
  continueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  continueTitle: { fontSize: 14, color: tokens.ink },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.panel,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 12, color: tokens.ink },
  mutedSm: { fontSize: 12, color: tokens.inkMuted },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: tokens.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: { fontSize: 14, color: tokens.ink },
  bannerSub: { fontSize: 14, color: tokens.inkMuted },
  bannerCta: {
    height: 36,
    borderRadius: 8,
    backgroundColor: tokens.primary,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.input,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontSize: 14, color: tokens.ink, padding: 0 },
  tabs: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  tab: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.panel,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  tabActive: { backgroundColor: tokens.primary, borderColor: tokens.primary },
  tabText: { fontSize: 12, color: tokens.inkMuted },
  tabTextActive: { color: tokens.paper },
  sortBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.card,
  },
  sortOn: { backgroundColor: tokens.primary, borderColor: tokens.primary },
  sortText: { fontSize: 12, color: tokens.ink },
  sortTextOn: { color: tokens.paper },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    width: '47.5%',
    flexGrow: 1,
    maxWidth: '48.5%',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    padding: 14,
    gap: 8,
  },
  greenTile: {
    minHeight: 220,
    backgroundColor: tokens.primary,
    borderColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentTile: {
    borderColor: tokens.primary,
    backgroundColor: tokens.primaryTint,
  },
  tileImage: {
    height: 128,
    width: '100%',
    borderRadius: 12,
    backgroundColor: tokens.nested,
    alignItems: 'center',
    justifyContent: 'center',
  },
  microTileImage: { backgroundColor: tokens.primary },
  microActions: { flexDirection: 'row', gap: 8 },
  microWatch: {
    flex: 1,
    borderRadius: 8,
    backgroundColor: tokens.primary,
    paddingVertical: 8,
    alignItems: 'center',
  },
  microWatchText: { fontSize: 12, color: tokens.paper },
  microReview: {
    flex: 1,
    borderRadius: 8,
    backgroundColor: tokens.panel,
    paddingVertical: 8,
    alignItems: 'center',
  },
  microReviewOff: { opacity: 0.5 },
  microReviewText: { fontSize: 12, color: tokens.ink },
  cover: { height: 128, width: '100%', borderRadius: 12 },
  tileTitleTl: {
    fontSize: 14,
    fontWeight: '600',
    color: tokens.ink,
    textAlign: 'center',
  },
  tileTitleAr: { fontSize: 14, color: tokens.inkMuted, textAlign: 'center' },
  tileMeta: { fontSize: 12, color: tokens.inkMuted, textAlign: 'center' },
  dayBadge: {
    position: 'absolute',
    start: 8,
    top: 8,
    zIndex: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBadge: {
    position: 'absolute',
    end: 8,
    top: 8,
    zIndex: 2,
    borderRadius: 999,
    backgroundColor: tokens.panel,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  verbHero: {
    height: 80,
    borderRadius: 12,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniChip: {
    fontSize: 10,
    color: tokens.attention,
    backgroundColor: tokens.attentionBg,
    overflow: 'hidden',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  doneChip: {
    fontSize: 10,
    color: tokens.success,
    backgroundColor: tokens.secondaryFixed,
    overflow: 'hidden',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  mastery: {
    borderRadius: 12,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 12,
    textAlign: 'center',
    color: tokens.primary,
    fontSize: 14,
  },
  weakRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.action,
    backgroundColor: tokens.actionTint,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  createRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  graduated: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  barTrack: {
    height: 6,
    width: '100%',
    borderRadius: 999,
    backgroundColor: tokens.nested,
    overflow: 'hidden',
  },
  barFill: { height: '100%', backgroundColor: tokens.primary },
  error: { fontSize: 16, color: tokens.ink, textAlign: 'center' },
  retry: {
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: tokens.primary },
  levelCard: {
    gap: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    padding: 16,
  },
  levelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    overflow: 'hidden',
  },
  weekHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  weekReviewBtn: {
    borderRadius: 12,
    backgroundColor: tokens.primary,
    paddingVertical: 12,
    alignItems: 'center',
  },
  weekEmpty: {
    gap: 8,
    borderRadius: 12,
    backgroundColor: tokens.paperDeep,
    padding: 12,
    alignItems: 'center',
  },
  levelBadge: {
    position: 'absolute',
    start: 8,
    top: 8,
    zIndex: 2,
    fontSize: 10,
    fontWeight: '700',
    color: tokens.primary,
    backgroundColor: tokens.panel,
    overflow: 'hidden',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  levelBadgeLight: {
    position: 'absolute',
    start: 8,
    top: 8,
    fontSize: 10,
    fontWeight: '700',
    color: tokens.paper,
  },
  lock: { position: 'absolute', end: 8, top: 8, zIndex: 2 },
});
