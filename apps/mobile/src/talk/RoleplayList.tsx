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
import {
  SceneCatalogSchema,
  tokens,
  type SceneCatalog,
  type SceneCatalogEntry,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

export function RoleplayList() {
  const { t } = useTranslation();
  const router = useRouter();
  const [catalog, setCatalog] = useState<SceneCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v2/roleplay/catalog');
      if (!res.ok) throw new Error(`catalog_${res.status}`);
      const parsed = SceneCatalogSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('catalog_shape');
      setCatalog(parsed.data);
    } catch {
      setError(t('talk.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  function openScene(s: SceneCatalogEntry) {
    router.push({
      pathname: '/roleplay/[id]',
      params: { id: s.id },
    });
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={tokens.primary} />
        <Text style={styles.meta}>{t('talk.loading')}</Text>
      </View>
    );
  }

  if (error || !catalog) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error ?? t('talk.loadError')}</Text>
        <Pressable onPress={() => void load()} style={styles.btn}>
          <Text style={styles.btnText}>{t('talk.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  const next = catalog.next ?? null;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {catalog.path_finished ? (
        <Text style={styles.title}>{t('talk.pathDone')}</Text>
      ) : null}

      {next ? (
        <Pressable onPress={() => openScene(next)} style={styles.nextCard}>
          <Text style={styles.emoji}>{next.emoji}</Text>
          <Text style={styles.titleTl}>{next.title_tl}</Text>
          <Text style={styles.titleAr}>{next.title_ar}</Text>
          {next.place_eg ? (
            <Text style={styles.meta}>{next.place_eg}</Text>
          ) : null}
          <View style={styles.cta}>
            <Text style={styles.ctaText}>{t('talk.startCall')}</Text>
          </View>
        </Pressable>
      ) : null}

      <View style={styles.path}>
        {catalog.path.map((s) => (
          <Pressable
            key={s.id}
            onPress={() => openScene(s)}
            style={[styles.row, s.finished && styles.rowDone]}
          >
            <Text style={styles.rowEmoji}>{s.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTl}>{s.title_tl}</Text>
              <Text style={styles.rowAr}>{s.title_ar}</Text>
            </View>
            {s.finished ? (
              <Text style={styles.doneMark}>✓</Text>
            ) : null}
          </Pressable>
        ))}
      </View>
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
  content: { padding: 20, gap: 16, backgroundColor: tokens.paper },
  nextCard: {
    backgroundColor: tokens.card,
    borderWidth: 1,
    borderColor: tokens.line,
    borderRadius: 16,
    padding: 20,
    gap: 8,
  },
  emoji: { fontSize: 36 },
  title: { fontSize: 20, fontWeight: '800', color: tokens.ink },
  titleTl: {
    fontSize: 20,
    fontWeight: '700',
    color: tokens.primary,
  },
  titleAr: { fontSize: 16, color: tokens.ink },
  meta: { fontSize: 13, color: tokens.inkMuted },
  cta: {
    marginTop: 8,
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: { color: tokens.paper, fontWeight: '700', fontSize: 16 },
  path: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: tokens.panel,
    borderRadius: 12,
    padding: 12,
  },
  rowDone: { opacity: 0.65 },
  rowEmoji: { fontSize: 22 },
  rowTl: { fontSize: 15, fontWeight: '700', color: tokens.primary },
  rowAr: { fontSize: 13, color: tokens.inkMuted },
  doneMark: { color: tokens.success, fontWeight: '800', fontSize: 16 },
  error: { color: tokens.attention, textAlign: 'center' },
  btn: {
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  btnText: { color: tokens.paper, fontWeight: '700' },
});
