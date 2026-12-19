import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  LibraryHomeResponseSchema,
  MicroDailyResponseSchema,
  MicroSeriesListSchema,
  tokens,
  type LibraryHomeEpisode,
  type MicroDailyResponse,
  type MicroSeriesList,
} from '@a-z-talkie/shared';

import { apiFetch } from '../lib/api';
import { flushAnswerQueue } from '../offline/answerQueue';
import { ScreenLoading } from '../ui/ScreenLoading';

export function LibraryHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const [episodes, setEpisodes] = useState<LibraryHomeEpisode[]>([]);
  const [daily, setDaily] = useState<MicroDailyResponse | null>(null);
  const [series, setSeries] = useState<MicroSeriesList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flushNote, setFlushNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      void flushAnswerQueue().then((r) => {
        if (r.sent > 0) setFlushNote(t('library.offlineFlushing'));
      });
      const [homeRes, dailyRes, seriesRes] = await Promise.all([
        apiFetch('/api/v2/library/home'),
        apiFetch('/api/v2/micro/daily'),
        apiFetch('/api/v2/micro/series'),
      ]);
      if (!homeRes.ok) throw new Error(`home_${homeRes.status}`);
      const home = LibraryHomeResponseSchema.safeParse(await homeRes.json());
      if (!home.success) throw new Error('home_shape');
      setEpisodes(home.data.episodes);

      if (dailyRes.ok) {
        const d = MicroDailyResponseSchema.safeParse(await dailyRes.json());
        if (d.success) setDaily(d.data);
      }
      if (seriesRes.ok) {
        const s = MicroSeriesListSchema.safeParse(await seriesRes.json());
        if (s.success) setSeries(s.data);
      }
    } catch {
      setError(t('library.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <ScreenLoading label={t('library.loading')} />;
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
        <Pressable onPress={() => void load()} style={styles.btn}>
          <Text style={styles.btnText}>{t('library.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  const seriesRows = series?.all ?? series?.series ?? [];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t('library.title')}</Text>
      {flushNote ? <Text style={styles.meta}>{flushNote}</Text> : null}

      <Text style={styles.section}>{t('library.microTitle')}</Text>
      {daily?.clip ? (
        <Pressable
          style={styles.card}
          onPress={() =>
            router.push({
              pathname: '/micro/[series]',
              params: {
                series: daily.clip!.series_slug,
                clip: daily.clip!.clip_slug,
              },
            })
          }
        >
          <Text style={styles.cardEyebrow}>{t('library.microDaily')}</Text>
          <Text style={styles.cardTl}>{daily.clip.title_tl}</Text>
          <Text style={styles.cardAr}>{daily.clip.title_ar}</Text>
          <Text style={styles.link}>{t('library.microOpen')}</Text>
        </Pressable>
      ) : (
        <Text style={styles.meta}>{t('library.microEmpty')}</Text>
      )}
      <Pressable
        onPress={() => router.push('/micro')}
        style={styles.topicsLink}
      >
        <Text style={styles.link}>{t('library.microTopics')}</Text>
      </Pressable>

      {seriesRows.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.section}>{t('library.microSeries')}</Text>
          {seriesRows.map((s) => (
            <Pressable
              key={s.slug}
              style={styles.row}
              onPress={() =>
                router.push({
                  pathname: '/micro/[series]',
                  params: { series: s.slug },
                })
              }
            >
              <Text style={styles.rowTitle}>
                {s.title_ar || s.title_tl || s.slug}
              </Text>
              <Text style={styles.meta}>
                {s.ready_clip_count ?? s.clip_count ?? 0}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={styles.section}>{t('library.title')}</Text>
      {episodes.length === 0 ? (
        <Text style={styles.meta}>{t('library.empty')}</Text>
      ) : (
        episodes.map((ep) => (
          <Pressable
            key={ep.slug}
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: '/library/[slug]',
                params: { slug: ep.slug },
              })
            }
          >
            <Text style={styles.cardTl}>{ep.title_tl}</Text>
            <Text style={styles.cardAr}>{ep.title_ar}</Text>
            <View style={styles.metaRow}>
              {ep.duration_sec != null ? (
                <Text style={styles.meta}>
                  {t('library.duration', {
                    mins: Math.max(1, Math.round(ep.duration_sec / 60)),
                  })}
                </Text>
              ) : null}
              {ep.finished ? (
                <Text style={styles.done}>{t('library.finished')}</Text>
              ) : null}
            </View>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: tokens.paper,
  },
  content: { padding: 20, gap: 12, backgroundColor: tokens.paper },
  title: { fontSize: 28, fontWeight: '800', color: tokens.ink },
  section: {
    fontSize: 16,
    fontWeight: '700',
    color: tokens.inkMuted,
    marginTop: 12,
  },
  block: { gap: 8 },
  card: {
    backgroundColor: tokens.card,
    borderWidth: 1,
    borderColor: tokens.line,
    borderRadius: 14,
    padding: 16,
    gap: 4,
  },
  cardEyebrow: { fontSize: 12, color: tokens.primary, fontWeight: '700' },
  cardTl: { fontSize: 18, fontWeight: '700', color: tokens.primary },
  cardAr: { fontSize: 15, color: tokens.ink },
  link: { marginTop: 6, color: tokens.primary, fontWeight: '600' },
  topicsLink: { paddingVertical: 4 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: tokens.panel,
    borderRadius: 12,
    padding: 12,
  },
  rowTitle: { fontSize: 15, fontWeight: '600', color: tokens.ink, flex: 1 },
  meta: { fontSize: 13, color: tokens.inkMuted },
  metaRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  done: { fontSize: 13, color: tokens.success, fontWeight: '700' },
  error: { color: tokens.attention },
  btn: {
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  btnText: { color: tokens.paper, fontWeight: '700' },
});
