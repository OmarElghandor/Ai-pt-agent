import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  MicroSeriesDetailSchema,
  MicroSeriesListSchema,
  compareClipsByLevelThenOrder,
  tokens,
  type MicroClipView,
  type MicroFinishedClip,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { captureException } from '../lib/sentry';
import { cardsReviewHref } from '../cards/href';
import { ScreenLoading } from '../ui/ScreenLoading';
import { uiFont } from '../ui/type';
import { ClipSheet } from './ClipSheet';

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

type SeriesPayload = {
  series: {
    slug: string;
    title_ar?: string;
    title_tl?: string;
    official_deck_id: string | null;
  };
  clips: Array<
    MicroClipView & {
      revealed_count: number;
      finished: boolean;
    }
  >;
};

export function MicroSeriesPlayer({ seriesSlug }: { seriesSlug: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{
    clip?: string;
    mode?: string;
  }>();
  const clipSlug = first(params.clip);
  const reviewMode = first(params.mode) === 'review';
  const [data, setData] = useState<SeriesPayload | null>(null);
  const [finishedClips, setFinishedClips] = useState<MicroFinishedClip[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const reviewedSent = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [seriesRes, listRes] = await Promise.all([
          apiFetch(
            `/api/v2/micro/series/${encodeURIComponent(seriesSlug)}`,
          ),
          reviewMode
            ? apiFetch('/api/v2/micro/series')
            : Promise.resolve(null),
        ]);
        const json: unknown = await seriesRes.json();
        if (!seriesRes.ok) {
          const err = json as { error?: string };
          captureException(new Error(err.error ?? `micro_series_${seriesRes.status}`), {
            screen: 'micro-series',
            status: seriesRes.status,
            series: seriesSlug,
          });
          if (!cancelled) setError(t('micro.loadError'));
          return;
        }
        const parsed = MicroSeriesDetailSchema.safeParse(json);
        if (!parsed.success) {
          if (!cancelled) setError(t('micro.loadError'));
          return;
        }
        if (!cancelled) {
          const clips = parsed.data.clips
            .slice()
            .sort((a, b) =>
              a.level !== b.level
                ? a.level - b.level
                : (a.order ?? 0) - (b.order ?? 0),
            )
            .map((c) => ({
              ...c,
              revealed_count: c.revealed_count ?? 0,
              finished: Boolean(c.finished),
            }));
          setData({
            series: {
              slug: parsed.data.series.slug,
              title_ar: parsed.data.series.title_ar,
              title_tl: parsed.data.series.title_tl,
              official_deck_id: parsed.data.series.official_deck_id ?? null,
            },
            clips,
          });
          if (clipSlug) {
            const at = clips.findIndex((c) => c.slug === clipSlug);
            setIndex(at >= 0 ? at : 0);
          } else if (!reviewMode) {
            const firstUnfinished = clips.findIndex((c) => !c.finished);
            setIndex(firstUnfinished >= 0 ? firstUnfinished : 0);
          } else {
            setIndex(0);
          }
        }
        if (listRes && listRes.ok) {
          const listParsed = MicroSeriesListSchema.safeParse(
            await listRes.json(),
          );
          if (!cancelled && listParsed.success) {
            setFinishedClips(
              (listParsed.data.finished_clips ?? []).slice().sort((a, b) =>
                compareClipsByLevelThenOrder(
                  {
                    level: a.level,
                    series_order: a.series_order ?? 0,
                    order: a.order ?? 0,
                  },
                  {
                    level: b.level,
                    series_order: b.series_order ?? 0,
                    order: b.order ?? 0,
                  },
                ),
              ),
            );
          }
        }
      } catch {
        if (!cancelled) setError(t('micro.loadError'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seriesSlug, clipSlug, reviewMode, t]);

  const clip = data?.clips[index];

  useEffect(() => {
    if (!clip || reviewMode) return;
    void apiFetch(
      `/api/v2/micro/clips/${encodeURIComponent(clip.id)}/progress`,
      {
        method: 'POST',
        body: JSON.stringify({ action: 'start' }),
      },
    );
  }, [clip?.id, reviewMode]);

  const nextReview = useMemo(() => {
    if (!clip || !finishedClips.length) return null;
    const at = finishedClips.findIndex((c) => c.id === clip.id);
    const next =
      at >= 0
        ? finishedClips[at + 1]
        : finishedClips.find((c) => c.id !== clip.id);
    return next ?? null;
  }, [clip, finishedClips]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={[styles.error, uiFont()]}>{error}</Text>
      </View>
    );
  }
  if (!clip || !data) {
    return <ScreenLoading label={t('micro.loadingClip')} />;
  }

  const seriesTitle =
    data.series.title_ar ?? data.series.title_tl ?? data.series.slug;

  function postProgress(body: Record<string, unknown>) {
    void apiFetch(
      `/api/v2/micro/clips/${encodeURIComponent(clip!.id)}/progress`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  }

  return (
    <ClipSheet
      key={clip.id}
      clip={clip}
      seriesTitle={seriesTitle}
      clipIndex={index}
      clipTotal={data.clips.length}
      initialRevealed={reviewMode ? 0 : clip.revealed_count}
      initialListening={reviewMode ? true : clip.finished}
      reviewMode={reviewMode}
      onClose={() =>
        router.replace({
          pathname: '/micro',
          params: reviewMode ? { tab: 'done' } : {},
        })
      }
      onReveal={
        reviewMode
          ? undefined
          : (count) => {
              postProgress({
                action: 'reveal',
                revealed_count: count,
              });
            }
      }
      onFinished={() => {
        if (reviewMode) {
          if (reviewedSent.current === clip.id) return;
          reviewedSent.current = clip.id;
          postProgress({ action: 'review' });
          return;
        }
        postProgress({ action: 'finish' });
      }}
      onSaveLine={
        reviewMode
          ? undefined
          : (itemId) => {
              postProgress({
                action: 'save_line',
                item_id: itemId,
              });
            }
      }
      onNext={() => {
        if (index + 1 < data.clips.length) setIndex(index + 1);
        else router.replace('/micro');
      }}
      onReviewCards={() => {
        const deckId = data.series.official_deck_id;
        if (!deckId) {
          router.replace({ pathname: '/micro', params: { tab: 'done' } });
          return;
        }
        const items = clip.lines.map((l) => l.item_id).join(',');
        router.push(
          cardsReviewHref({
            deck: deckId.startsWith('official:')
              ? deckId
              : `official:${deckId}`,
            items,
          }),
        );
      }}
      onNextReview={() => {
        if (!nextReview) {
          router.replace({ pathname: '/micro', params: { tab: 'done' } });
          return;
        }
        router.replace({
          pathname: '/micro/[series]',
          params: {
            series: nextReview.series_slug,
            clip: nextReview.slug,
            mode: 'review',
          },
        });
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: tokens.paper,
  },
  error: { color: tokens.ink },
});
