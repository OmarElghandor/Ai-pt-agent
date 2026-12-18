import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  LibraryEpisodePayloadSchema,
  findLineIndexAtTime,
  resolveClockState,
  tokens,
  type LibraryEpisodeView,
} from '@a-z-talkie/shared';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { apiFetch } from '../lib/api';
import { configureAudioSession } from '../audio/session';

export function EpisodePlayer({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const [episode, setEpisode] = useState<LibraryEpisodeView | null>(null);
  const [durationS, setDurationS] = useState(0);
  const [comingSoon, setComingSoon] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);
  const offsetRef = useRef(0);
  const playerRef = useRef<AudioPlayer | null>(null);
  const lastHighlight = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v2/library/episodes/${encodeURIComponent(slug)}`,
      );
      if (!res.ok) throw new Error(`ep_${res.status}`);
      const parsed = LibraryEpisodePayloadSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('ep_shape');
      if (parsed.data.kind === 'coming_soon') {
        setComingSoon(parsed.data.title_ar);
        setEpisode(null);
        return;
      }
      setComingSoon(null);
      setEpisode(parsed.data.episode);
      setDurationS(parsed.data.duration_s);
    } catch {
      setError(t('library.loadError'));
    } finally {
      setLoading(false);
    }
  }, [slug, t]);

  useEffect(() => {
    void load();
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      playerRef.current?.remove();
      playerRef.current = null;
    };
  }, [load]);

  const clockLines = useMemo(
    () =>
      (episode?.lines ?? []).map((l) => ({
        speaker: l.speaker,
        timing: l.timing,
        backchannel: l.backchannel,
        tokens: l.tokens?.map((tok) => ({
          text: tok.text,
          start: tok.start,
          end: tok.end,
        })),
      })),
    [episode],
  );

  const clock = resolveClockState(currentTime, clockLines, {
    paused: !playing,
    lastHighlightSpeaker: lastHighlight.current,
  });

  useEffect(() => {
    if (clock.highlightSpeaker) lastHighlight.current = clock.highlightSpeaker;
  }, [clock.highlightSpeaker]);

  const tick = useCallback(() => {
    if (startRef.current == null) return;
    const elapsed =
      (performance.now() - startRef.current) / 1000 + offsetRef.current;
    if (elapsed >= durationS) {
      setCurrentTime(durationS);
      setPlaying(false);
      startRef.current = null;
      void apiFetch('/api/v2/library/progress', {
        method: 'POST',
        body: JSON.stringify({
          episode_id: slug,
          last_line: Math.max(0, clockLines.length - 1),
          finished: true,
        }),
      }).catch(() => {});
      return;
    }
    setCurrentTime(elapsed);
    rafRef.current = requestAnimationFrame(tick);
  }, [durationS, slug, clockLines.length]);

  async function toggle() {
    if (!episode) return;
    if (playing) {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      if (startRef.current != null) {
        offsetRef.current =
          (performance.now() - startRef.current) / 1000 + offsetRef.current;
      }
      startRef.current = null;
      playerRef.current?.pause();
      setPlaying(false);
      return;
    }

    await configureAudioSession('library');
    const audioUrl = episode.audio_url;
    if (audioUrl) {
      if (!playerRef.current) {
        const p = createAudioPlayer({ uri: audioUrl }, { downloadFirst: true });
        playerRef.current = p;
      }
      playerRef.current.play();
    }
    startRef.current = performance.now();
    setPlaying(true);
    rafRef.current = requestAnimationFrame(tick);
  }

  function seekToLine(index: number) {
    const line = episode?.lines[index];
    if (!line) return;
    offsetRef.current = line.timing.start;
    setCurrentTime(line.timing.start);
    if (playerRef.current && episode?.audio_url) {
      playerRef.current.seekTo(line.timing.start);
    }
    if (playing) {
      startRef.current = performance.now();
    }
    void apiFetch('/api/v2/library/progress', {
      method: 'POST',
      body: JSON.stringify({ episode_id: slug, last_line: index }),
    }).catch(() => {});
  }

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

  if (comingSoon) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{comingSoon}</Text>
        <Text style={styles.meta}>{t('library.comingSoon')}</Text>
      </View>
    );
  }

  if (!episode) return null;

  const activeIndex =
    clock.lineIndex ?? findLineIndexAtTime(currentTime, clockLines);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.titleTl}>{episode.title_tl}</Text>
        <Text style={styles.titleAr}>{episode.title_ar}</Text>
        <Pressable onPress={() => void toggle()} style={styles.btn}>
          <Text style={styles.btnText}>
            {playing ? t('library.pause') : t('library.play')}
          </Text>
        </Pressable>
        <Text style={styles.meta}>
          {Math.floor(currentTime)}s / {Math.floor(durationS)}s
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.lines}>
        {episode.lines.map((line, i) => (
          <Pressable
            key={`${i}-${line.timing.start}`}
            onPress={() => seekToLine(i)}
            style={[styles.line, i === activeIndex && styles.lineActive]}
          >
            <Text style={styles.speaker}>{line.speaker}</Text>
            <Text style={styles.tl}>{line.tl}</Text>
            {line.ar ? <Text style={styles.ar}>{line.ar}</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  header: {
    padding: 16,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
  },
  title: { fontSize: 20, fontWeight: '700', color: tokens.ink },
  titleTl: { fontSize: 20, fontWeight: '700', color: tokens.primary },
  titleAr: { fontSize: 16, color: tokens.ink },
  lines: { padding: 16, gap: 10, paddingBottom: 40 },
  line: {
    borderRadius: 12,
    padding: 12,
    backgroundColor: tokens.panel,
    gap: 4,
  },
  lineActive: {
    backgroundColor: tokens.primaryTint,
    borderWidth: 1,
    borderColor: tokens.primary,
  },
  speaker: { fontSize: 11, color: tokens.inkMuted, fontWeight: '700' },
  tl: { fontSize: 16, color: tokens.ink, fontWeight: '600' },
  ar: { fontSize: 14, color: tokens.inkMuted },
  meta: { fontSize: 13, color: tokens.inkMuted },
  error: { color: tokens.attention },
  btn: {
    alignSelf: 'flex-start',
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 4,
  },
  btnText: { color: tokens.paper, fontWeight: '700' },
});
