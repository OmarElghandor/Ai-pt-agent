import { Image, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { AudioChip } from '../cards/AudioChip';
import { itemAr, itemImage, itemTl, type LessonItem } from './pack';

export function CollapsedItemRow({
  item,
  targetLang,
  onExpand,
}: {
  item: LessonItem;
  targetLang?: string;
  onExpand: () => void;
}) {
  const url = itemImage(item);
  const tl = itemTl(item);
  const ar = itemAr(item);
  return (
    <Pressable
      onPress={onExpand}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: tokens.line,
        backgroundColor: tokens.card,
        paddingHorizontal: 16,
        paddingVertical: 8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
        {url ? (
          <Image
            source={{ uri: url }}
            style={{ width: 32, height: 32, borderRadius: 16 }}
          />
        ) : (
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: tokens.primary,
            }}
          />
        )}
        <Text
          numberOfLines={1}
          style={[{ flexShrink: 1, fontSize: 14, color: tokens.ink }, latinFont]}
        >
          {tl}
        </Text>
        {ar ? (
          <>
            <Text style={{ color: tokens.inkMuted }}>·</Text>
            <Text
              numberOfLines={1}
              style={[{ flexShrink: 1, fontSize: 14, color: tokens.inkMuted }, uiFont()]}
            >
              {ar}
            </Text>
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <AudioChip text={tl} targetLang={targetLang} />
        <Icon name="expand_more" size={20} color={tokens.inkMuted} />
      </View>
    </Pressable>
  );
}

export function ResumeItemCard({ item }: { item: LessonItem }) {
  return (
    <View
      style={{
        borderRadius: 28,
        borderWidth: 1,
        borderColor: tokens.line,
        backgroundColor: tokens.card,
        padding: 16,
        gap: 8,
      }}
    >
      <Text style={[{ fontSize: 20, color: tokens.ink }, latinFont]}>
        {itemTl(item)}
      </Text>
      {itemAr(item) ? (
        <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
          {itemAr(item)}
        </Text>
      ) : null}
    </View>
  );
}

export function EndSummaryCard({
  day,
  words,
  learnerName,
  tomorrowEg,
}: {
  day: number;
  words: Array<{ tl: string }>;
  learnerName?: string | null;
  tomorrowEg?: string | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const name = learnerName?.trim();
  return (
    <View
      style={{
        borderRadius: 28,
        borderWidth: 1,
        borderColor: tokens.line,
        backgroundColor: tokens.card,
        padding: 16,
        gap: 16,
      }}
    >
      {name ? (
        <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
          {t('lesson.endNamed', { name })}
        </Text>
      ) : null}
      <Text style={[{ fontSize: 18, color: tokens.ink }, uiFont('semibold')]}>
        {t('lesson.endLearned')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {words.slice(0, 8).map((w) => (
          <View
            key={w.tl}
            style={{
              borderRadius: 999,
              borderWidth: 1,
              borderColor: tokens.line,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Text style={[{ fontSize: 12, color: tokens.ink }, latinFont]}>
              {w.tl}
            </Text>
          </View>
        ))}
      </View>
      <Text style={[{ fontSize: 14, color: tokens.success }, uiFont()]}>
        {t('lesson.endCards')}
      </Text>
      {tomorrowEg ? (
        <View
          style={{
            borderRadius: 16,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: tokens.line,
            backgroundColor: tokens.paper,
            padding: 12,
          }}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
              {t('lesson.tomorrow')}
            </Text>
            <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
              {tomorrowEg}
            </Text>
          </View>
        </View>
      ) : null}
      <Pressable
        onPress={() => router.push('/cards/review')}
        style={{
          borderRadius: 999,
          borderWidth: 1,
          borderColor: tokens.primary,
          paddingVertical: 12,
          alignItems: 'center',
        }}
      >
        <Text style={[{ fontSize: 14, color: tokens.primary }, uiFont('semibold')]}>
          {t('lesson.endReview')}
        </Text>
      </Pressable>
      <Pressable
        onPress={() =>
          router.replace({ pathname: '/day/[day]', params: { day: String(day) } })
        }
        style={{
          borderRadius: 999,
          backgroundColor: tokens.primary,
          paddingVertical: 12,
          alignItems: 'center',
        }}
      >
        <Text style={[{ fontSize: 14, color: tokens.paper }, uiFont('semibold')]}>
          {t('lesson.endPath')}
        </Text>
      </Pressable>
    </View>
  );
}
