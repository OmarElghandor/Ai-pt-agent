import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  SceneCatalogSchema,
  tokens,
  type SceneCatalog,
  type SceneCatalogEntry,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { ScreenLoading } from '../ui/ScreenLoading';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { TalkPageHeader } from './TalkHeader';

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
      setError(t('talk.roleplayError'));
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
    return <ScreenLoading label={t('talk.preparingRoleplay')} />;
  }

  if (error || !catalog) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          gap: 12,
          padding: 24,
          backgroundColor: tokens.paper,
        }}
      >
        <Text style={[{ color: tokens.attention }, uiFont()]}>
          {error ?? t('talk.roleplayError')}
        </Text>
        <Pressable
          onPress={() => void load()}
          style={{
            backgroundColor: tokens.primary,
            borderRadius: 12,
            paddingHorizontal: 20,
            paddingVertical: 12,
          }}
        >
          <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
            {t('talk.retry')}
          </Text>
        </Pressable>
      </View>
    );
  }

  const next = catalog.next ?? null;
  const rest = catalog.path.filter((s) => s.id !== next?.id);

  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper }}>
      <TalkPageHeader
        title={t('talk.roleplay')}
        subtitle={t('talk.roleplaySubtitle')}
        onBack={() => router.replace('/(tabs)/talk')}
        backLabel={t('talk.back')}
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 32 }}>
        {next ? (
          <Pressable
            onPress={() => openScene(next)}
            style={{
              borderRadius: 20,
              backgroundColor: tokens.card,
              paddingHorizontal: 20,
              paddingVertical: 24,
              gap: 16,
              shadowColor: tokens.ink,
              shadowOpacity: 0.08,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 2 },
              elevation: 2,
            }}
          >
            <Text style={{ fontSize: 36 }}>{next.emoji}</Text>
            <View>
              <Text style={[{ fontSize: 20, color: tokens.primary }, latinFont]}>
                {next.title_tl}
              </Text>
              <Text style={[{ fontSize: 16, color: tokens.ink, marginTop: 4 }, uiFont()]}>
                {next.title_ar}
              </Text>
              {next.place_eg ? (
                <Text
                  style={[
                    { fontSize: 14, color: tokens.inkMuted, marginTop: 8 },
                    uiFont(),
                  ]}
                >
                  {next.place_eg}
                </Text>
              ) : null}
            </View>
            <View
              style={{
                minHeight: 48,
                borderRadius: 16,
                backgroundColor: tokens.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={[{ color: tokens.paper, fontSize: 16 }, uiFont('semibold')]}>
                {t('talk.startCall')}
              </Text>
            </View>
          </Pressable>
        ) : (
          <View
            style={{
              borderRadius: 20,
              backgroundColor: tokens.card,
              padding: 24,
            }}
          >
            <Text
              style={[
                { textAlign: 'center', fontSize: 16, color: tokens.ink },
                uiFont(),
              ]}
            >
              {t('talk.pathDone')}
            </Text>
          </View>
        )}

        {rest.length ? (
          <View style={{ gap: 12 }}>
            <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont('semibold')]}>
              {t('talk.allCalls')}
            </Text>
            {rest.map((s) => (
              <Pressable
                key={s.id}
                onPress={() => openScene(s)}
                style={{
                  minHeight: 48,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  borderRadius: 16,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  backgroundColor: s.finished ? tokens.paper : tokens.card,
                  borderWidth: 1,
                  borderColor: tokens.line,
                  opacity: s.finished ? 0.75 : 1,
                }}
              >
                <Text style={{ fontSize: 20, opacity: s.finished ? 0.6 : 1 }}>
                  {s.emoji}
                </Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    numberOfLines={1}
                    style={[
                      {
                        fontSize: 14,
                        color: s.finished ? tokens.inkMuted : tokens.primary,
                      },
                      latinFont,
                    ]}
                  >
                    {s.title_tl}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}
                  >
                    {s.title_ar}
                  </Text>
                </View>
                {s.finished ? (
                  <Text style={[{ color: tokens.action, fontSize: 12 }, uiFont('semibold')]}>
                    ✓
                  </Text>
                ) : (
                  <Icon name="arrow_back" size={20} color={tokens.action} />
                )}
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
