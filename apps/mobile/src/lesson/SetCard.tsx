import { Image, Pressable, Text, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { latinFont, uiFont } from '../ui/type';
import { playCardTts } from '../cards/tts';
import { itemById, itemImage, type LessonItem } from './pack';

export function SetCard({
  item,
  items,
  hideTeachEg,
}: {
  item: LessonItem;
  items: LessonItem[];
  hideTeachEg?: boolean;
}) {
  const values = item.values ?? [];
  const teach = !hideTeachEg && Array.isArray(item.teach_eg) ? item.teach_eg : [];
  return (
    <View style={{ gap: 10 }}>
      {teach.map((line) => (
        <Text key={line} style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
          {line}
        </Text>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {values.map((value, i) => {
          const linked = value.id ? itemById(items, value.id) : null;
          const url =
            value.image?.url ||
            itemImage(linked) ||
            null;
          return (
            <Pressable
              key={value.id ?? `${value.tl}-${i}`}
              onPress={() => value.tl && void playCardTts({ text: value.tl })}
              style={{
                width: '48%',
                borderRadius: 16,
                borderWidth: 1,
                borderColor: tokens.line,
                backgroundColor: tokens.card,
                padding: 8,
                gap: 6,
              }}
            >
              {typeof value.n === 'number' ? (
                <Text
                  style={[
                    { fontSize: 28, color: tokens.primary, writingDirection: 'ltr' },
                    latinFont,
                  ]}
                >
                  {value.n}
                </Text>
              ) : null}
              {url ? (
                <Image
                  source={{ uri: url }}
                  style={{ width: '100%', aspectRatio: 1, borderRadius: 10 }}
                  resizeMode="contain"
                />
              ) : null}
              <Text style={[{ fontSize: 14, color: tokens.ink }, latinFont]}>
                {value.tl}
              </Text>
              {value.ar ? (
                <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
                  {value.ar}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {item.note_eg ? (
        <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
          {item.note_eg}
        </Text>
      ) : null}
    </View>
  );
}
