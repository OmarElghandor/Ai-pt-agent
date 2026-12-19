import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { WorkDeckHomeSchema, tokens, type WorkDeckHome } from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { Icon } from '../ui/Icon';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { cardsDeckHref } from './href';
import { tzHeaders } from './tz';

export function WorkDeckTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const [home, setHome] = useState<WorkDeckHome | null>(null);
  const [error, setError] = useState(false);
  const [groupId, setGroupId] = useState<string | 'all'>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch('/api/v2/work-deck', { headers: tzHeaders() });
        if (!res.ok) throw new Error(String(res.status));
        const parsed = WorkDeckHomeSchema.safeParse(await res.json());
        if (!parsed.success) throw new Error('shape');
        if (!cancelled) setHome(parsed.data);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedGroup = useMemo(() => {
    if (!home || home.empty || groupId === 'all') return null;
    return home.groups?.find((x) => x.id === groupId) ?? null;
  }, [home, groupId]);

  const dueToday = selectedGroup?.due_today ?? home?.due_today ?? 0;
  const newToday = selectedGroup?.new_today ?? home?.new_today ?? 0;

  if (error) {
    return (
      <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
        {t('cards.workLoadError')}
      </Text>
    );
  }
  if (!home) {
    return <ScreenLoading fullScreen={false} label={t('cards.workLoading')} />;
  }
  if (home.empty || !home.deck_ref) {
    return (
      <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
        {t('cards.workEmpty')}
      </Text>
    );
  }

  const deckRef = home.deck_ref;
  function open(group?: string) {
    router.push(cardsDeckHref(deckRef, group));
  }

  return (
    <View style={{ gap: 16 }}>
      <View
        style={{
          borderRadius: 16,
          backgroundColor: tokens.card,
          padding: 16,
          borderWidth: 1,
          borderColor: tokens.line,
        }}
      >
        <Text style={[{ fontSize: 18, color: tokens.ink }, latinFont, { fontWeight: '600' }]}>
          {home.title_tl}
        </Text>
        <Text style={[{ marginTop: 4, fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
          {home.title_ar}
        </Text>
        <Text style={[{ marginTop: 12, fontSize: 14, color: tokens.primary }, uiFont('semibold')]}>
          {t('cards.sayUnderstand', {
            said: formatCount(home.said ?? 0),
            understood: formatCount(home.understood ?? 0),
          })}
        </Text>
        <Text style={[{ marginTop: 4, fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
          {t('cards.workToday', {
            due: formatCount(dueToday),
            fresh: formatCount(newToday),
          })}
        </Text>
      </View>

      <Pressable
        onPress={() => open(groupId === 'all' ? undefined : groupId)}
        style={{
          borderRadius: 16,
          backgroundColor: tokens.primary,
          paddingVertical: 16,
          alignItems: 'center',
        }}
      >
        <Text style={[{ fontSize: 16, color: tokens.paper }, uiFont('bold')]}>
          {groupId === 'all'
            ? t('cards.workReview')
            : t('cards.workReviewGroup', { chip: selectedGroup?.chip_ar ?? '' })}
        </Text>
      </Pressable>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip
          label={t('cards.workAll')}
          active={groupId === 'all'}
          onPress={() => setGroupId('all')}
        />
        {(home.groups ?? []).map((g) => (
          <Chip
            key={g.id}
            label={g.chip_ar}
            active={groupId === g.id}
            onPress={() => setGroupId(g.id)}
          />
        ))}
      </View>

      <Pressable
        onPress={() => open()}
        style={{
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          borderRadius: 16,
          backgroundColor: tokens.card,
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderWidth: 1,
          borderColor: tokens.line,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[{ fontSize: 16, color: tokens.ink }, latinFont, { fontWeight: '600' }]}>
            {home.title_tl}
          </Text>
          <Text numberOfLines={1} style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
            {home.title_ar}
          </Text>
        </View>
        <Icon name="arrow_back" size={20} color={tokens.primary} />
      </Pressable>

      {(home.groups ?? [])
        .filter((g) => groupId === 'all' || g.id === groupId)
        .map((g) => (
          <Pressable
            key={g.id}
            onPress={() => open(g.id)}
            style={{
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              borderRadius: 16,
              backgroundColor: tokens.paperDeep,
              paddingHorizontal: 16,
              paddingVertical: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont('semibold')]}>
                {g.title_ar}
              </Text>
              <Text style={[{ marginTop: 2, fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
                {t('cards.workGroupMeta', {
                  due: formatCount(g.due_today),
                  fresh: formatCount(g.new_today),
                  learned: formatCount(g.learned),
                  total: formatCount(g.total),
                })}
              </Text>
            </View>
            <Icon name="arrow_back" size={20} color={tokens.primary} />
          </Pressable>
        ))}

      {dueToday + newToday === 0 ? (
        <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
          {t('cards.workNoCardsToday')}
        </Text>
      ) : (
        <Pressable
          onPress={() => open(groupId === 'all' ? undefined : groupId)}
          style={{
            borderRadius: 16,
            backgroundColor: tokens.primary,
            paddingVertical: 14,
            alignItems: 'center',
          }}
        >
          <Text style={[{ fontSize: 16, color: tokens.paper }, uiFont('bold')]}>
            {t('cards.startReview')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        minHeight: 44,
        borderRadius: 999,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? tokens.primary : tokens.card,
        borderWidth: active ? 0 : 1,
        borderColor: tokens.line,
      }}
    >
      <Text
        style={[
          { fontSize: 13, color: active ? tokens.paper : tokens.ink },
          uiFont('semibold'),
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
