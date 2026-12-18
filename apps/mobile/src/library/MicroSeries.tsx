import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

type ClipRow = {
  id: string;
  slug: string;
  title_tl: string;
  title_ar: string;
  finished?: boolean;
  lines?: Array<{ tl: string; ar?: string }>;
};

export function MicroSeriesScreen({ seriesSlug }: { seriesSlug: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [clips, setClips] = useState<ClipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v2/micro/series/${encodeURIComponent(seriesSlug)}`,
      );
      if (!res.ok) throw new Error(`series_${res.status}`);
      const raw = (await res.json()) as {
        series?: { title_ar?: string; title_tl?: string };
        clips?: ClipRow[];
      };
      setTitle(raw.series?.title_ar || raw.series?.title_tl || seriesSlug);
      setClips(Array.isArray(raw.clips) ? raw.clips : []);
    } catch {
      setError(t('library.loadError'));
    } finally {
      setLoading(false);
    }
  }, [seriesSlug, t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={tokens.primary} />
      </View>
    );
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

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>{title}</Text>
      {clips.map((c) => (
        <Pressable
          key={c.id}
          style={styles.card}
          onPress={() =>
            router.push({
              pathname: '/micro/[series]/[clip]',
              params: { series: seriesSlug, clip: c.slug },
            })
          }
        >
          <Text style={styles.tl}>{c.title_tl}</Text>
          <Text style={styles.ar}>{c.title_ar}</Text>
          {c.finished ? (
            <Text style={styles.done}>{t('library.finished')}</Text>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function MicroClipScreen({
  seriesSlug,
  clipSlug,
}: {
  seriesSlug: string;
  clipSlug: string;
}) {
  const { t } = useTranslation();
  const [clip, setClip] = useState<ClipRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(
          `/api/v2/micro/series/${encodeURIComponent(seriesSlug)}`,
        );
        if (!res.ok) throw new Error('load');
        const raw = (await res.json()) as { clips?: ClipRow[] };
        const hit = (raw.clips ?? []).find((c) => c.slug === clipSlug) ?? null;
        if (!cancelled) {
          setClip(hit);
          setRevealed(0);
        }
      } catch {
        if (!cancelled) setError(t('library.loadError'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seriesSlug, clipSlug, t]);

  async function markProgress(finished: boolean) {
    if (!clip) return;
    await apiFetch(`/api/v2/micro/clips/${encodeURIComponent(clip.id)}/progress`, {
      method: 'POST',
      body: JSON.stringify({
        revealed_count: revealed + 1,
        finished,
      }),
    }).catch(() => {});
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={tokens.primary} />
      </View>
    );
  }

  if (error || !clip) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error ?? t('library.microEmpty')}</Text>
      </View>
    );
  }

  const lines = clip.lines ?? [];
  const visible = lines.slice(0, Math.max(1, revealed + 1));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.tl}>{clip.title_tl}</Text>
      <Text style={styles.ar}>{clip.title_ar}</Text>
      {visible.map((line, i) => (
        <View key={`${i}-${line.tl}`} style={styles.line}>
          <Text style={styles.lineTl}>{line.tl}</Text>
          {line.ar ? <Text style={styles.lineAr}>{line.ar}</Text> : null}
        </View>
      ))}
      {revealed + 1 < lines.length ? (
        <Pressable
          style={styles.btn}
          onPress={() => {
            setRevealed((n) => n + 1);
            void markProgress(false);
          }}
        >
          <Text style={styles.btnText}>{t('library.microOpen')}</Text>
        </Pressable>
      ) : (
        <Pressable
          style={styles.btn}
          onPress={() => void markProgress(true)}
        >
          <Text style={styles.btnText}>{t('library.finished')}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: tokens.paper,
  },
  content: { padding: 20, gap: 12, backgroundColor: tokens.paper },
  title: { fontSize: 22, fontWeight: '800', color: tokens.ink },
  card: {
    backgroundColor: tokens.panel,
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  tl: { fontSize: 18, fontWeight: '700', color: tokens.primary },
  ar: { fontSize: 15, color: tokens.ink },
  done: { color: tokens.success, fontWeight: '700', fontSize: 13 },
  line: {
    backgroundColor: tokens.primaryTint,
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  lineTl: { fontSize: 17, fontWeight: '700', color: tokens.ink },
  lineAr: { fontSize: 14, color: tokens.inkMuted },
  error: { color: tokens.attention },
  btn: {
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnText: { color: tokens.paper, fontWeight: '700' },
});
