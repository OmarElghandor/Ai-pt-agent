import { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import {
  pathTileStatus,
  tokens,
  type CurrentDayStepsSummary,
  type MicroDailyClip,
  type PathDayRowDto,
} from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';
import { API_BASE_URL } from '../lib/config';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { DailyMicroCard } from './DailyMicroCard';
import { CultureTip } from './CultureTip';
import { dayChatHref, nativeLearnerHref } from './href';

const DAY_ICONS = [
  'waving_hand',
  'local_cafe',
  'local_grocery_store',
  'tram',
  'restaurant',
  'signpost',
  'flag',
  'trophy',
] as const;

function coverUri(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${API_BASE_URL}${url.startsWith('/') ? url : `/${url}`}`;
}

function serpentinePath(height: number): string {
  const midY = Math.max(540, height - 40);
  return `M 90 40
    C 220 70, 260 130, 245 160
    C 230 190, 80 230, 95 280
    C 110 330, 265 370, 245 420
    C 225 470, 100 500, 120 ${midY}`;
}

type HeroCta = {
  label: string;
  href: string | null;
  disabled: boolean;
};

export function PathRoadmap({
  week,
  days,
  currentDay,
  coverUrl = null,
  deckLeft = null,
  deckTotal = null,
  currentDaySteps = null,
  suggestion = null,
  masteryLine = null,
  hideCoachDailyReview = false,
  weekReviewHref = null,
  micro = null,
}: {
  week: number;
  days: PathDayRowDto[];
  currentDay: number | null;
  coverUrl?: string | null;
  deckLeft?: number | null;
  deckTotal?: number | null;
  currentDaySteps?: CurrentDayStepsSummary | null;
  suggestion?: { kind: string; text: string } | null;
  masteryLine?: string | null;
  hideCoachDailyReview?: boolean;
  weekReviewHref?: string | null;
  micro?: MicroDailyClip | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const catalog = days;
  const weekList = useMemo(() => {
    const set = new Set(catalog.map((d) => d.week));
    return [...set].sort((a, b) => a - b);
  }, [catalog]);

  const [viewWeek, setViewWeek] = useState(week);
  const weekIndex = weekList.indexOf(viewWeek);
  const canGoPrev = weekIndex > 0;
  const canGoNext = weekIndex >= 0 && weekIndex < weekList.length - 1;

  const mapDays = useMemo(
    () =>
      catalog
        .filter((d) => d.week === viewWeek)
        .sort((a, b) => (a.seq ?? a.day) - (b.seq ?? b.day)),
    [catalog, viewWeek],
  );

  const nodes = useMemo(() => {
    return mapDays.map((row) => {
      const status = pathTileStatus(
        {
          learner_status: row.learner_status ?? 'locked',
          bakra: Boolean(row.bakra),
          href: row.href,
          status: row.status,
        },
        { isCurrent: row.day === currentDay },
      );
      return { row, status };
    });
  }, [mapDays, currentDay]);

  const current =
    catalog.find((d) => d.day === currentDay) ??
    nodes.find((n) => n.status === 'current')?.row ??
    null;

  const doneCount = nodes.filter((n) => n.status === 'done').length;
  const currentIndexInWeek =
    currentDay != null ? mapDays.findIndex((d) => d.day === currentDay) + 1 : 0;
  const currentIndex =
    currentIndexInWeek > 0 ? currentIndexInWeek : Math.max(1, doneCount);

  const mapDayStart = mapDays[0]?.day ?? null;
  const mapDayEnd = mapDays[mapDays.length - 1]?.day ?? null;

  const bakra = Boolean(
    current?.bakra || current?.learner_status === 'scheduled',
  );
  const restDay = Boolean(current?.is_light || current?.is_story);
  const stationsDone = currentDaySteps?.done ?? 0;
  const stationsTotal = currentDaySteps?.total ?? 0;
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const resolvedCover = coverUri(coverUrl);
  const cover =
    resolvedCover && failedCoverUrl !== resolvedCover ? resolvedCover : null;
  const roadHeight = Math.max(520, mapDays.length * 110 + 80);

  const cardsLabel =
    deckTotal != null && deckTotal > 0
      ? deckLeft === 0
        ? t('home.cardsDoneToday')
        : t('home.cardsReady', {
            count: formatCount(deckLeft ?? deckTotal),
          })
      : t('home.quickReview');

  function heroCta(): HeroCta {
    if (bakra) {
      return {
        label: t('home.heroBakraReview'),
        href: '/(tabs)/review',
        disabled: false,
      };
    }
    if (!currentDaySteps) {
      return { label: t('home.heroStart'), href: null, disabled: true };
    }
    const chatHref = current
      ? `/day/${current.day}/chat`
      : currentDaySteps.day_map_href;
    if (currentDaySteps.completed) {
      return {
        label: t('home.heroReviewLesson'),
        href: chatHref,
        disabled: false,
      };
    }
    if (!currentDaySteps.started) {
      return { label: t('home.heroStart'), href: chatHref, disabled: false };
    }
    if (currentDaySteps.next_step) {
      return {
        label: t('home.heroContinue', {
          title: currentDaySteps.next_step.title,
        }),
        href: chatHref,
        disabled: false,
      };
    }
    return {
      label: t('home.heroReviewLesson'),
      href: chatHref,
      disabled: false,
    };
  }

  const cta = heroCta();

  function go(href: string | null | undefined) {
    const native = nativeLearnerHref(href ?? null);
    if (native) router.push(native);
  }

  return (
    <View style={styles.root}>
      {current ? (
        <View style={styles.hero}>
          <View style={styles.coverWrap}>
            {cover ? (
              <Image
                source={{ uri: cover }}
                style={styles.cover}
                accessibilityLabel=""
                alt=""
                onError={() => setFailedCoverUrl(resolvedCover)}
              />
            ) : (
              <View style={styles.coverFallback} />
            )}
            <Svg
              width="100%"
              height="100%"
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            >
              <Defs>
                <LinearGradient id="heroScrim" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={tokens.heroScrim} stopOpacity="0" />
                  <Stop offset="1" stopColor={tokens.heroScrim} stopOpacity="0.8" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#heroScrim)" />
            </Svg>
            <View style={styles.coverScrim}>
              <View style={styles.levelPill}>
                <Text style={[styles.levelText, uiFont('bold')]}>
                  {t('home.levelA1')}
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.heroBody}>
            <Text style={[styles.kicker, uiFont('semibold')]}>
              {t('home.continueLearning')}
            </Text>
            {restDay ? (
              <Text style={[styles.heroTitle, uiFont('bold')]}>
                {t('home.restDayTitle')}
              </Text>
            ) : (
              <Text style={[styles.heroTitleTl, latinFont]}>
                Dia {current.seq ?? current.day}:{' '}
                {current.situation_tl ?? current.title_tl}
              </Text>
            )}
            <Text style={[styles.heroSub, uiFont()]}>
              {restDay
                ? t('home.restDayBody')
                : current.situation_eg || current.title_ar}
            </Text>

            {restDay ? (
              <View style={{ gap: 8, paddingTop: 4 }}>
                {weekReviewHref ? (
                  <Pressable
                    onPress={() => go(weekReviewHref)}
                    style={styles.primaryBtn}
                  >
                    <Text style={[styles.primaryBtnText, uiFont('semibold')]}>
                      {t('home.weekReviewPlain')}
                    </Text>
                  </Pressable>
                ) : null}
                {current.is_story ? (
                  <Pressable
                    onPress={() => router.push(dayChatHref(current.day))}
                    style={styles.ghostBtn}
                  >
                    <Text style={[styles.ghostBtnText, uiFont('semibold')]}>
                      {t('home.weekStory')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {!restDay && stationsTotal > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={[styles.stations, uiFont('semibold')]}>
                  {stationsDone === 0
                    ? t('home.stationsIdle', {
                        total: formatCount(stationsTotal),
                        minutes: formatCount(
                          currentDaySteps?.total_minutes ?? 0,
                        ),
                      })
                    : t('home.stationsProgress', {
                        done: formatCount(stationsDone),
                        total: formatCount(stationsTotal),
                      })}
                </Text>
                <View style={styles.stationBar}>
                  {Array.from({ length: stationsTotal }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.stationSeg,
                        i < stationsDone
                          ? styles.stationDone
                          : styles.stationTodo,
                      ]}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {!restDay &&
            currentDaySteps?.started &&
            !currentDaySteps.completed &&
            currentDaySteps.last_done_step ? (
              <Text style={[styles.stopped, uiFont()]}>
                {t('home.stoppedAt', {
                  title: currentDaySteps.last_done_step.title,
                })}
              </Text>
            ) : null}

            {!restDay ? (
              <View style={{ gap: 8, paddingTop: 4 }}>
                {cta.disabled || !cta.href ? (
                  <View style={styles.disabledBtn}>
                    <Text style={[styles.disabledBtnText, uiFont('semibold')]}>
                      {cta.label}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => go(cta.href)}
                    style={styles.primaryBtn}
                  >
                    <Text style={[styles.primaryBtnText, uiFont('semibold')]}>
                      {cta.label}
                    </Text>
                    <Icon
                      name="play_arrow"
                      size={20}
                      fill
                      color={tokens.paper}
                    />
                  </Pressable>
                )}
                {bakra && suggestion?.text ? (
                  <Text style={[styles.stopped, uiFont()]}>
                    {suggestion.text}
                  </Text>
                ) : null}
                <Pressable
                  onPress={() =>
                    go(
                      currentDaySteps?.day_map_href ?? `/day/${current.day}`,
                    )
                  }
                >
                  <Text style={[styles.link, uiFont('semibold')]}>
                    {t('home.seeAllStations')}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <DailyMicroCard clip={micro} />

      <View style={styles.quick}>
        <View style={styles.quickHead}>
          <Text style={[styles.quickTitle, uiFont('bold')]}>
            {t('home.quickTitle')}
          </Text>
          <Pressable onPress={() => router.push('/(tabs)/cards')}>
            <Text style={[styles.link, uiFont('semibold')]}>
              {t('home.seeAll')}
            </Text>
          </Pressable>
        </View>
        {masteryLine ? (
          <Text style={[styles.mastery, uiFont('semibold')]}>{masteryLine}</Text>
        ) : null}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
        >
          {hideCoachDailyReview ? (
            weekReviewHref ? (
              <Pressable
                onPress={() => go(weekReviewHref)}
                style={styles.stripCard}
              >
                <View style={styles.stripIcon}>
                  <Icon name="autorenew" size={16} color={tokens.primary} />
                </View>
                <View>
                  <Text style={[styles.stripTitle, uiFont('bold')]}>
                    {t('home.weekReviewPlain')}
                  </Text>
                  <Text style={[styles.stripHint, uiFont()]}>
                    {t('home.weekReviewInstead')}
                  </Text>
                </View>
              </Pressable>
            ) : null
          ) : (
            <Pressable
              onPress={() => router.push('/(tabs)/review')}
              style={styles.stripCard}
            >
              <View style={styles.stripIcon}>
                <Icon name="autorenew" size={16} color={tokens.primary} />
              </View>
              <View>
                <Text style={[styles.stripTitle, uiFont('bold')]}>
                  {t('home.todayReview')}
                </Text>
                <Text style={[styles.stripHint, uiFont()]}>
                  {t('home.todayReviewPriority')}
                </Text>
              </View>
            </Pressable>
          )}
          <Pressable
            onPress={() => router.push('/(tabs)/cards')}
            style={styles.stripCard}
          >
            <View style={styles.stripIcon}>
              <Icon name="layers" size={16} color={tokens.primary} />
            </View>
            <View>
              <Text style={[styles.stripTitle, uiFont('bold')]}>
                {t('home.reviewCards')}
              </Text>
              <Text style={[styles.stripHint, uiFont()]}>{cardsLabel}</Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(tabs)/talk')}
            style={styles.stripCard}
          >
            <View style={styles.stripIcon}>
              <Icon name="mic" size={16} color={tokens.primary} />
            </View>
            <View>
              <Text style={[styles.stripTitle, uiFont('bold')]}>
                {t('home.voiceTalk')}
              </Text>
              <Text style={[styles.stripHint, uiFont()]}>
                {t('home.voiceTalkHint')}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.push('/talk/custom')}
            style={styles.stripCard}
          >
            <View style={styles.stripIcon}>
              <Icon name="bolt" size={16} color={tokens.primary} />
            </View>
            <View>
              <Text style={[styles.stripTitle, uiFont('bold')]}>
                {t('home.vocabChallenge')}
              </Text>
              <Text style={[styles.stripHint, uiFont()]}>
                {t('home.vocabChallengeHint')}
              </Text>
            </View>
          </Pressable>
        </ScrollView>
      </View>

      <CultureTip />

      <View style={styles.map}>
        <View style={styles.mapHead}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.mapTitle, uiFont('bold')]}>
              {t('home.pathMapTitle')}
            </Text>
            <Text style={[styles.mapMeta, uiFont()]}>
              {t('home.pathUnit', { week: formatCount(viewWeek) })}
              {mapDayStart != null && mapDayEnd != null
                ? ` · ${t('home.pathDaysRange', {
                    from: formatCount(mapDayStart),
                    to: formatCount(mapDayEnd),
                  })}`
                : ''}
            </Text>
          </View>
          <View style={styles.stationChip}>
            <Text style={[styles.stationChipText, uiFont('semibold')]}>
              {t('home.pathStation', {
                current: formatCount(Math.max(1, currentIndex)),
                total: formatCount(mapDays.length),
              })}
            </Text>
          </View>
        </View>

        <View style={styles.weekNav}>
          <Pressable
            onPress={() => {
              if (!canGoPrev) return;
              setViewWeek(weekList[weekIndex - 1]!);
            }}
            disabled={!canGoPrev}
            accessibilityLabel={t('home.prevWeek')}
            style={[styles.weekBtn, !canGoPrev && styles.weekBtnOff]}
          >
            <Icon
              name="keyboard_arrow_up"
              size={32}
              color={canGoPrev ? tokens.primary : tokens.sand}
            />
          </Pressable>
          {canGoPrev ? (
            <Text style={[styles.weekHint, uiFont()]}>
              {t('home.prevWeekHint', {
                week: formatCount(weekList[weekIndex - 1]!),
              })}
            </Text>
          ) : null}
        </View>

        <View style={[styles.road, { minHeight: roadHeight }]}>
          <Svg
            width="100%"
            height="100%"
            viewBox={`0 0 340 ${roadHeight}`}
            preserveAspectRatio="none"
            style={StyleSheet.absoluteFill}
          >
            <Path
              d={serpentinePath(roadHeight)}
              stroke={tokens.paperDeep}
              strokeLinecap="round"
              strokeWidth={12}
              fill="none"
            />
            <Path
              d={serpentinePath(roadHeight)}
              stroke={tokens.primaryStrong}
              strokeDasharray="6 6"
              strokeLinecap="round"
              strokeWidth={3}
              fill="none"
              opacity={0.6}
            />
          </Svg>

          <View style={styles.nodes}>
            {nodes.map(({ row, status }, index) => {
              const onStart = index % 2 === 0;
              const icon = DAY_ICONS[index % DAY_ICONS.length]!;
              const isCurrent = status === 'current';
              const isLocked = status === 'locked' || status === 'bakra';
              const isDone = status === 'done';
              const isBakra = status === 'bakra';
              const isCheckpoint =
                Boolean(row.is_test) ||
                (Boolean(row.is_story) && index === mapDays.length - 1) ||
                index === mapDays.length - 1;
              const showStepsFrac =
                row.learner_status === 'in_progress' &&
                typeof row.steps_done === 'number' &&
                typeof row.steps_total === 'number' &&
                row.steps_total > 0;
              const canOpen = Boolean(row.href);

              if (isCheckpoint && isLocked && index === mapDays.length - 1) {
                return (
                  <Pressable
                    key={row.day}
                    disabled={!canOpen}
                    onPress={() => go(row.href)}
                    style={styles.trophy}
                  >
                    <View style={styles.trophyIcon}>
                      <Icon name="trophy" size={24} color={tokens.sand} />
                    </View>
                    <Text style={[styles.trophyTitle, uiFont('bold')]}>
                      {row.is_test
                        ? t('home.weekEndTest', {
                            week: formatCount(viewWeek),
                          })
                        : row.title_ar}
                    </Text>
                    <Text style={[styles.trophySub, uiFont()]}>
                      {isBakra
                        ? t('home.bakra')
                        : row.situation_eg || row.title_tl}
                    </Text>
                  </Pressable>
                );
              }

              return (
                <Pressable
                  key={row.day}
                  disabled={!canOpen}
                  onPress={() => go(row.href)}
                  style={[
                    styles.nodeRow,
                    onStart ? styles.nodeStart : styles.nodeEnd,
                    !canOpen && { opacity: 0.8 },
                  ]}
                >
                  <View
                    style={[
                      styles.tileWrap,
                      onStart ? null : styles.tileReverse,
                    ]}
                  >
                    <View
                      style={[
                        styles.tile,
                        isCurrent && styles.tileCurrent,
                        isDone && styles.tileDone,
                        !isCurrent && !isDone && styles.tileIdle,
                      ]}
                    >
                      <Icon
                        name={isDone ? 'check' : isLocked ? 'lock' : icon}
                        size={isCurrent ? 24 : 20}
                        fill={isDone || isCurrent}
                        color={
                          isCurrent || isDone ? tokens.paper : tokens.sand
                        }
                      />
                      {isCurrent ? (
                        <Text style={[styles.now, uiFont('bold')]}>
                          {t('home.tileCurrentBadge')}
                        </Text>
                      ) : null}
                    </View>
                    <View
                      style={[
                        styles.caption,
                        isCurrent && styles.captionCurrent,
                        isDone && styles.captionDone,
                      ]}
                    >
                      <Text
                        style={[
                          styles.captionKicker,
                          uiFont('bold'),
                          isDone && { color: tokens.success },
                          isCurrent && { color: tokens.primary },
                          isLocked && { color: tokens.sand },
                        ]}
                      >
                        {isDone
                          ? t('home.tileDone', { dia: row.day })
                          : isCurrent
                            ? t('home.tileCurrent', { dia: row.day })
                            : isBakra
                              ? t('home.tileBakra', { dia: row.day })
                              : t('home.tileLocked', { dia: row.day })}
                      </Text>
                      <Text
                        style={[styles.captionTl, latinFont]}
                        numberOfLines={1}
                      >
                        {row.situation_tl ?? row.title_tl}
                      </Text>
                      <Text
                        style={[
                          styles.captionAr,
                          uiFont(),
                          isLocked && { color: tokens.sand },
                        ]}
                      >
                        {row.title_ar}
                      </Text>
                      {showStepsFrac ? (
                        <Text style={[styles.frac, uiFont('semibold')]}>
                          {formatCount(row.steps_done!)}/
                          {formatCount(row.steps_total!)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.weekNav}>
          <Pressable
            onPress={() => {
              if (!canGoNext) return;
              setViewWeek(weekList[weekIndex + 1]!);
            }}
            disabled={!canGoNext}
            accessibilityLabel={t('home.nextWeek')}
            style={[styles.weekBtn, !canGoNext && styles.weekBtnOff]}
          >
            <Icon
              name="keyboard_arrow_down"
              size={32}
              color={canGoNext ? tokens.primary : tokens.sand}
            />
          </Pressable>
          {canGoNext ? (
            <Text style={[styles.weekHint, uiFont()]}>
              {t('home.nextWeekHint', {
                week: formatCount(weekList[weekIndex + 1]!),
              })}
            </Text>
          ) : (
            <Text style={[styles.weekHint, uiFont(), { color: tokens.sand }]}>
              {t('home.lastUnit')}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  hero: {
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
  },
  coverWrap: {
    height: 176,
    width: '100%',
    backgroundColor: tokens.primaryTint,
  },
  cover: { ...StyleSheet.absoluteFill },
  coverFallback: {
    ...StyleSheet.absoluteFill,
    backgroundColor: tokens.primaryFixed,
  },
  coverScrim: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    padding: 16,
    backgroundColor: 'transparent',
  },
  levelPill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: tokens.primary,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  levelText: { fontSize: 11, color: tokens.paper },
  heroBody: { gap: 12, padding: 16 },
  kicker: { fontSize: 12, color: tokens.success },
  heroTitle: { fontSize: 18, color: tokens.ink },
  heroTitleTl: {
    fontSize: 18,
    fontWeight: '600',
    color: tokens.ink,
    writingDirection: 'ltr',
  },
  heroSub: { fontSize: 12, lineHeight: 18, color: tokens.inkMuted },
  stations: { fontSize: 14, color: tokens.ink },
  stationBar: {
    flexDirection: 'row',
    height: 8,
    gap: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  stationSeg: { flex: 1, height: '100%' },
  stationDone: { backgroundColor: tokens.primary },
  stationTodo: { backgroundColor: tokens.primaryTint },
  stopped: { fontSize: 12, color: tokens.inkMuted },
  primaryBtn: {
    height: 40,
    borderRadius: 12,
    backgroundColor: tokens.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { fontSize: 14, color: tokens.paper },
  ghostBtn: {
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: { fontSize: 14, color: tokens.ink },
  disabledBtn: {
    height: 40,
    borderRadius: 12,
    backgroundColor: tokens.paperDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtnText: { fontSize: 14, color: tokens.sand },
  link: { textAlign: 'center', fontSize: 12, color: tokens.primary },
  quick: { paddingVertical: 8, gap: 8 },
  quickHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickTitle: { fontSize: 14, color: tokens.ink },
  mastery: {
    borderRadius: 12,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: tokens.primary,
  },
  strip: { gap: 10, paddingBottom: 8 },
  stripCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  stripIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.card,
  },
  stripTitle: { fontSize: 12, color: tokens.ink },
  stripHint: { fontSize: 10, color: tokens.inkMuted },
  map: { paddingTop: 16, paddingBottom: 8 },
  mapHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  mapTitle: { fontSize: 16, color: tokens.ink },
  mapMeta: { fontSize: 12, color: tokens.inkMuted },
  stationChip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  stationChipText: { fontSize: 12, color: tokens.primary },
  weekNav: { alignItems: 'center', gap: 6, marginBottom: 12 },
  weekBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekBtnOff: {
    backgroundColor: tokens.paperDeep,
    borderColor: tokens.line,
  },
  weekHint: { fontSize: 11, color: tokens.inkMuted },
  road: { width: '100%', paddingVertical: 24 },
  nodes: { gap: 48, zIndex: 1 },
  nodeRow: { flexDirection: 'row', alignItems: 'center' },
  nodeStart: { justifyContent: 'flex-start', paddingEnd: 40 },
  nodeEnd: { justifyContent: 'flex-end', paddingStart: 40 },
  tileWrap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tileReverse: { flexDirection: 'row-reverse' },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: tokens.card,
  },
  tileCurrent: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: tokens.primary,
  },
  tileDone: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: tokens.success,
  },
  tileIdle: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: tokens.paperDeep,
    borderColor: tokens.line,
  },
  now: { marginTop: 2, fontSize: 9, color: tokens.paper },
  caption: {
    maxWidth: 185,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.actionTint,
    padding: 10,
  },
  captionCurrent: {
    borderWidth: 2,
    borderColor: tokens.primary,
    backgroundColor: tokens.card,
    padding: 12,
  },
  captionDone: { backgroundColor: tokens.card },
  captionKicker: { fontSize: 10, color: tokens.sand },
  captionTl: {
    fontSize: 12,
    fontWeight: '700',
    color: tokens.ink,
    writingDirection: 'ltr',
  },
  captionAr: { fontSize: 10, color: tokens.inkMuted },
  frac: { marginTop: 2, fontSize: 10, color: tokens.primary },
  trophy: { alignItems: 'center', gap: 6, paddingTop: 8, opacity: 0.7 },
  trophyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.sand,
    backgroundColor: tokens.paperDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trophyTitle: { fontSize: 12, color: tokens.ink, textAlign: 'center' },
  trophySub: { fontSize: 10, color: tokens.sand, textAlign: 'center' },
});
