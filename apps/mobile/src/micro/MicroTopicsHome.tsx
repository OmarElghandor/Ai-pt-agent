import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  MicroEnsureStatusSchema,
  MicroSeriesListSchema,
  groupByLevel,
  minLevel,
  tokens,
  type MicroEnsureStatus,
  type MicroFinishedClip,
  type MicroSeriesRow,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { captureException } from '../lib/sentry';
import { imageUri } from '../review/imageUri';
import { Icon } from '../ui/Icon';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { microLevelLabel } from './levelLabel';

type Tab = 'all' | 'done';

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function MicroTopicsHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab: Tab = first(params.tab) === 'done' ? 'done' : 'all';
  const [tab, setTab] = useState<Tab>(initialTab);
  const [rows, setRows] = useState<MicroSeriesRow[] | null>(null);
  const [finishedClips, setFinishedClips] = useState<MicroFinishedClip[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ensuring, setEnsuring] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v2/micro/series');
      const json: unknown = await res.json();
      if (!res.ok) {
        const err = json as { error?: string };
        captureException(new Error(err.error ?? `micro_${res.status}`), {
          screen: 'micro-topics',
          status: res.status,
        });
        setError(t('micro.loadError'));
        return;
      }
      const parsed = MicroSeriesListSchema.safeParse(json);
      if (!parsed.success) {
        setError(t('micro.loadError'));
        return;
      }
      setRows(parsed.data.all ?? parsed.data.series ?? []);
      setFinishedClips(parsed.data.finished_clips ?? []);
      setError(null);
    } catch {
      setError(t('micro.loadError'));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setTab(first(params.tab) === 'done' ? 'done' : 'all');
  }, [params.tab]);

  const seriesGroups = useMemo(() => {
    if (!rows) return [];
    const withLevel = rows.map((r) => ({
      ...r,
      level: minLevel(r.levels ?? []),
    }));
    return groupByLevel(withLevel);
  }, [rows]);

  const finishedGroups = useMemo(
    () => groupByLevel(finishedClips),
    [finishedClips],
  );

  function formatEnsureError(json: {
    error?: string;
    clip_errors?: Array<{ slug: string; reason: string; message: string }>;
  }): string {
    if (json.clip_errors?.length || json.error) {
      const firstErr = json.clip_errors?.[0];
      captureException(new Error(json.error ?? firstErr?.reason ?? 'micro_ensure_failed'), {
        screen: 'micro-topics',
        clip_slug: firstErr?.slug,
        clip_reason: firstErr?.reason,
        clip_message: firstErr?.message,
      });
    }
    return t('micro.ensureFailed');
  }

  async function openSeries(row: MicroSeriesRow) {
    if (ensuring) return;
    if (row.status === 'ready') {
      router.push({
        pathname: '/micro/[series]',
        params: { series: row.slug },
      });
      return;
    }
    setEnsuring(row.slug);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v2/micro/series/${encodeURIComponent(row.slug)}/ensure`,
        { method: 'POST' },
      );
      const readEnsure = async (payload: unknown): Promise<MicroEnsureStatus> => {
        const parsed = MicroEnsureStatusSchema.safeParse(payload);
        return parsed.success ? parsed.data : {};
      };
      let status = await readEnsure(await res.json());
      let tries = 0;
      while (
        (status.status === 'generating' || res.status === 202) &&
        tries < 120
      ) {
        await new Promise((r) => setTimeout(r, 1500));
        const poll = await apiFetch(
          `/api/v2/micro/series/${encodeURIComponent(row.slug)}/ensure`,
        );
        status = await readEnsure(await poll.json());
        if (status.status === 'ready') break;
        if (status.status === 'failed' || status.status === 'missing') {
          if (status.status === 'missing' && tries < 2) {
            const again = await apiFetch(
              `/api/v2/micro/series/${encodeURIComponent(row.slug)}/ensure`,
              { method: 'POST' },
            );
            status = await readEnsure(await again.json());
          } else if (status.status === 'failed') {
            break;
          }
        }
        tries += 1;
      }
      if (status.status === 'ready') {
        router.push({
          pathname: '/micro/[series]',
          params: { series: row.slug },
        });
        return;
      }
      setError(formatEnsureError(status));
      await load();
    } catch {
      setError(t('micro.ensureFailed'));
    } finally {
      setEnsuring(null);
    }
  }

  function selectTab(next: Tab) {
    setTab(next);
    router.replace({
      pathname: '/micro',
      params: next === 'done' ? { tab: 'done' } : {},
    });
  }

  if (ensuring) {
    return <ScreenLoading label={t('micro.preparing')} />;
  }

  if (error && !rows) {
    return (
      <View style={styles.center}>
        <Text style={[styles.error, uiFont()]}>{error}</Text>
        <Pressable onPress={() => void load()} style={styles.retry}>
          <Text style={[styles.retryText, uiFont('semibold')]}>
            {t('micro.retry')}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!rows) {
    return <ScreenLoading label={t('micro.loading')} />;
  }

  const readyCount = rows.filter((r) => r.status === 'ready').length;
  const finishedCount = finishedClips.length;
  const totalClips = rows.reduce((n, r) => n + (r.clip_count ?? 0), 0);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.title, uiFont('bold')]}>{t('micro.title')}</Text>
      <Text style={[styles.subtitle, uiFont()]}>{t('micro.subtitle')}</Text>

      <View style={styles.stats}>
        <View style={styles.statsIcon}>
          <Icon name="photo_library" size={18} color={tokens.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.statsMain, uiFont('semibold')]}>
            {t('micro.statsReady', {
              ready: formatCount(readyCount),
              topics: formatCount(rows.length),
            })}
          </Text>
          <Text style={[styles.statsSub, uiFont()]}>
            {t('micro.statsFinished', {
              done: formatCount(finishedCount),
              total: formatCount(totalClips),
            })}
          </Text>
        </View>
      </View>

      <View style={styles.tabs}>
        <Pressable
          onPress={() => selectTab('all')}
          style={[styles.tab, tab === 'all' ? styles.tabOn : null]}
        >
          <Text
            style={[
              styles.tabText,
              uiFont('semibold'),
              tab === 'all' ? styles.tabTextOn : null,
            ]}
          >
            {t('micro.tabAll')}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => selectTab('done')}
          style={[styles.tab, tab === 'done' ? styles.tabOn : null]}
        >
          <Text
            style={[
              styles.tabText,
              uiFont('semibold'),
              tab === 'done' ? styles.tabTextOn : null,
            ]}
          >
            {t('micro.tabDone')}
          </Text>
        </Pressable>
      </View>

      {error ? (
        <Text style={[styles.banner, uiFont()]}>{error}</Text>
      ) : null}

      {tab === 'all' ? (
        <View style={{ gap: 20 }}>
          {seriesGroups.map((group) => (
            <View key={group.level} style={{ gap: 12 }}>
              <Text style={[styles.levelHead, uiFont('semibold')]}>
                {microLevelLabel(group.level, t)}
              </Text>
              {group.items.map((row) => (
                <PosterCard
                  key={row.slug}
                  row={row}
                  onOpen={() => void openSeries(row)}
                />
              ))}
            </View>
          ))}
        </View>
      ) : finishedClips.length === 0 ? (
        <Text style={[styles.empty, uiFont()]}>{t('micro.emptyDone')}</Text>
      ) : (
        <View style={{ gap: 20 }}>
          {finishedGroups.map((group) => (
            <View key={group.level} style={{ gap: 8 }}>
              <Text style={[styles.levelHead, uiFont('semibold')]}>
                {microLevelLabel(group.level, t)}
              </Text>
              {group.items.map((clip) => (
                <Pressable
                  key={clip.id}
                  style={styles.doneRow}
                  onPress={() =>
                    router.push({
                      pathname: '/micro/[series]',
                      params: {
                        series: clip.series_slug,
                        clip: clip.slug,
                        mode: 'review',
                      },
                    })
                  }
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={[styles.doneAr, uiFont('semibold')]}
                      numberOfLines={1}
                    >
                      {clip.title_ar}
                    </Text>
                    <Text
                      style={[styles.doneMeta, uiFont()]}
                      numberOfLines={1}
                    >
                      {clip.series_title_ar}
                      {microLevelLabel(clip.level, t)
                        ? ` · ${microLevelLabel(clip.level, t)}`
                        : ''}
                    </Text>
                  </View>
                  <Text style={[styles.doneTl, latinFont]} numberOfLines={1}>
                    {clip.title_tl}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function PosterCard({
  row,
  onOpen,
}: {
  row: MicroSeriesRow;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const min = minLevel(row.levels ?? []);
  const level = microLevelLabel(min, t);
  const progress =
    row.status === 'ready'
      ? t('micro.progress', {
          done: formatCount(row.finished_count ?? 0),
          total: formatCount(row.clip_count ?? 0),
        })
      : row.status === 'generating'
        ? t('micro.generating')
        : `${t('micro.clipCount', { count: formatCount(row.clip_count ?? 0) })}${
            row.status === 'missing' ? t('micro.missingSuffix') : ''
          }`;
  const cta = row.status === 'ready' ? t('micro.watch') : t('micro.open');
  const samples =
    row.sample_tls && row.sample_tls.length > 0 ? row.sample_tls : null;
  const thumb = imageUri(row.thumb_url);
  const doneAll =
    row.status === 'ready' &&
    (row.finished_count ?? 0) >= (row.clip_count ?? 0) &&
    (row.clip_count ?? 0) > 0;

  return (
    <View style={styles.poster}>
      <View style={styles.posterBar}>
        <View style={styles.posterBarLeft}>
          <Icon name="push_pin" size={18} color={tokens.paper} />
          <Text style={[styles.posterTl, latinFont]} numberOfLines={1}>
            {(row.title_tl ?? row.slug).toUpperCase()}
          </Text>
        </View>
        {level ? (
          <Text style={[styles.levelPill, uiFont('bold')]}>{level}</Text>
        ) : null}
      </View>
      <View style={styles.posterBody}>
        <View style={styles.posterHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.posterAr, uiFont('semibold')]}>
              {row.title_ar}
            </Text>
            <Text style={[styles.posterMeta, uiFont()]}>{progress}</Text>
          </View>
          {doneAll ? (
            <View style={styles.doneBadge}>
              <Icon name="check_circle" size={14} color={tokens.successText} />
              <Text style={[styles.doneBadgeText, uiFont('semibold')]}>
                {t('micro.finishedSeries')}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.thumb}>
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={styles.thumbImg}
              resizeMode="cover"
            />
          ) : (
            <Icon name="movie" size={32} color={tokens.inkMuted} />
          )}
          <View style={styles.thumbBadge}>
            <Text style={[styles.thumbBadgeText, uiFont('semibold')]}>
              {t('micro.clipsCount', {
                count: formatCount(row.clip_count ?? 0),
              })}
            </Text>
          </View>
        </View>
        <View style={styles.samples}>
          {samples
            ? samples.map((tl) => (
                <View key={tl} style={styles.chip}>
                  <Text style={[styles.chipTl, latinFont]}>{tl}</Text>
                </View>
              ))
            : (
              <View style={styles.chip}>
                <Text style={[styles.chipAr, uiFont('semibold')]}>
                  {t('micro.clipCount', {
                    count: formatCount(row.clip_count ?? 0),
                  })}
                </Text>
              </View>
            )}
        </View>
        <Pressable onPress={onOpen} style={styles.cta}>
          <Icon name="play_circle" size={20} color={tokens.paper} />
          <Text style={[styles.ctaText, uiFont('semibold')]}>{cta}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: tokens.paper,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 12,
    backgroundColor: tokens.paper,
  },
  title: { fontSize: 30, color: tokens.ink, marginTop: 8 },
  subtitle: { fontSize: 14, color: tokens.inkMuted },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: tokens.card,
    padding: 12,
  },
  statsIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsMain: { fontSize: 14, color: tokens.ink },
  statsSub: { fontSize: 12, color: tokens.inkMuted },
  tabs: {
    flexDirection: 'row',
    gap: 4,
    borderRadius: 12,
    backgroundColor: tokens.panel,
    padding: 4,
  },
  tab: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  tabOn: { backgroundColor: tokens.card },
  tabText: { fontSize: 14, color: tokens.inkMuted },
  tabTextOn: { color: tokens.ink },
  banner: {
    borderRadius: 12,
    backgroundColor: tokens.attentionBg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: tokens.attention,
    fontSize: 14,
  },
  levelHead: { fontSize: 14, color: tokens.ink },
  empty: {
    borderRadius: 12,
    backgroundColor: tokens.panel,
    paddingHorizontal: 16,
    paddingVertical: 24,
    textAlign: 'center',
    color: tokens.inkMuted,
    fontSize: 14,
  },
  doneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    backgroundColor: tokens.card,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  doneAr: { fontSize: 14, color: tokens.ink },
  doneMeta: { fontSize: 12, color: tokens.inkMuted, marginTop: 2 },
  doneTl: { fontSize: 12, color: tokens.inkMuted, writingDirection: 'ltr' },
  poster: {
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: tokens.card,
  },
  posterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: tokens.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  posterBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  posterTl: {
    color: tokens.paper,
    fontSize: 14,
    fontWeight: '700',
    writingDirection: 'ltr',
    flex: 1,
  },
  levelPill: {
    color: tokens.paper,
    fontSize: 10,
    backgroundColor: tokens.primaryStrong,
    overflow: 'hidden',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  posterBody: { padding: 16, gap: 12 },
  posterHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  posterAr: { fontSize: 18, color: tokens.ink },
  posterMeta: { fontSize: 14, color: tokens.inkMuted, marginTop: 2 },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: tokens.successPanel,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  doneBadgeText: { fontSize: 10, color: tokens.successText },
  thumb: {
    height: 176,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbBadge: {
    position: 'absolute',
    bottom: 8,
    end: 8,
    backgroundColor: tokens.ink,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  thumbBadgeText: { color: tokens.paper, fontSize: 10 },
  samples: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderRadius: 999,
    backgroundColor: tokens.panel,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipTl: {
    fontSize: 11,
    color: tokens.inkMuted,
    fontWeight: '600',
    writingDirection: 'ltr',
  },
  chipAr: { fontSize: 11, color: tokens.inkMuted },
  cta: {
    height: 44,
    borderRadius: 8,
    backgroundColor: tokens.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: { color: tokens.paper, fontSize: 14 },
  error: { color: tokens.inkMuted, textAlign: 'center' },
  retry: {
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: tokens.primary },
});
