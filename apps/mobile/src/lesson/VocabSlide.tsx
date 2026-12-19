import { useEffect } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens, type Rt } from '@a-z-talkie/shared';
import { latinFont, uiFont } from '../ui/type';
import { TargetWord } from '../cards/TargetWord';
import { AudioChip } from '../cards/AudioChip';
import { MixedText } from './MixedText';
import { RichText } from './RichText';
import { playCardTts } from '../cards/tts';
import { SetCard } from './SetCard';
import { MicroCheckCard, type MicroCheckSlide } from './MicroCheckCard';
import {
  itemAr,
  itemById,
  itemImage,
  itemTl,
  type LessonItem,
  type LessonPage,
} from './pack';

export type VocabSlideData =
  | {
      kind: 'item';
      itemId: string;
      storyContext?: { speakerName?: string; tl?: string };
      teachEg?: string[];
      setRecap?: boolean;
    }
  | {
      kind: 'phrase_in_use';
      itemId: string;
      speakerName?: string;
      tl?: string;
      ar?: string;
    }
  | MicroCheckSlide
  | { kind: 'breather'; chipIds?: string[] }
  | { kind: 'tip'; tipIndex: number };

export function VocabSlide({
  day,
  slide,
  items,
  page,
  targetLang,
  muted,
  active,
  onCheckAnswered,
}: {
  day: number;
  slide: VocabSlideData;
  items: LessonItem[];
  page?: LessonPage;
  targetLang?: string;
  muted?: boolean;
  active: boolean;
  onCheckAnswered?: (ok: boolean) => void;
}) {
  const { t } = useTranslation();
  const item =
    'itemId' in slide ? itemById(items, slide.itemId) : null;

  useEffect(() => {
    if (!active || muted) return;
    if (slide.kind === 'item' || slide.kind === 'phrase_in_use') {
      const tl = itemTl(item);
      if (tl && item?.type !== 'set') void playCardTts({ text: tl, targetLang });
    }
  }, [active, muted, slide, item, targetLang]);

  if (slide.kind === 'micro_check') {
    return (
      <MicroCheckCard
        day={day}
        slide={slide}
        item={itemById(items, slide.itemId)}
        active={active}
        onAnswered={(ok) => onCheckAnswered?.(ok)}
      />
    );
  }

  if (slide.kind === 'tip') {
    const tips = (page?.blocks ?? []).filter((b) => b.type === 'tip');
    const tip = tips[slide.tipIndex];
    const tls = (tip?.body ?? [])
      .filter((s) => s.lang === 'tl' && s.text.trim())
      .map((s) => s.text.trim());
    const examples =
      tls.length >= 2 ? [{ wrong: tls[0]!, right: tls[1]! }] : [];
    return (
      <View style={{ padding: 12, gap: 10 }}>
        <View
          style={{
            borderRadius: 16,
            backgroundColor: tokens.attentionBg,
            padding: 12,
            gap: 6,
          }}
        >
          {tip?.title ? <RichText segments={tip.title as Rt} /> : null}
          {tip?.body ? <RichText segments={tip.body as Rt} /> : null}
        </View>
        {examples.map((ex) => (
          <View
            key={`${ex.wrong}-${ex.right}`}
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: tokens.line,
              backgroundColor: tokens.card,
              padding: 12,
              gap: 4,
            }}
          >
            <Text
              style={[
                {
                  fontSize: 14,
                  color: tokens.attention,
                  textDecorationLine: 'line-through',
                  writingDirection: 'ltr',
                },
                latinFont,
              ]}
            >
              {ex.wrong}
            </Text>
            <Text
              style={[
                { fontSize: 14, color: tokens.success, writingDirection: 'ltr' },
                latinFont,
              ]}
            >
              {ex.right}
            </Text>
          </View>
        ))}
      </View>
    );
  }

  if (slide.kind === 'breather') {
    const words = (slide.chipIds ?? [])
      .map((id) => itemById(items, id))
      .filter((it): it is LessonItem => Boolean(it && (it.type === 'word' || it.type === 'verb')));
    return (
      <View style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
            {t('lesson.pictureGrid')}
          </Text>
          <Text style={[{ fontSize: 11, color: tokens.primary }, uiFont()]}>
            {t('lesson.vocabCount', { count: words.length })}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {words.map((w) => (
            <Pressable
              key={w.id}
              onPress={() => void playCardTts({ text: itemTl(w), targetLang })}
              style={{
                width: '48%',
                borderRadius: 16,
                borderWidth: 1,
                borderColor: tokens.line,
                backgroundColor: tokens.card,
                padding: 8,
              }}
            >
              {itemImage(w) ? (
                <Image
                  source={{ uri: itemImage(w)! }}
                  style={{ width: '100%', aspectRatio: 1, borderRadius: 10 }}
                  resizeMode="contain"
                />
              ) : (
                <View
                  style={{
                    width: '100%',
                    aspectRatio: 1,
                    borderRadius: 10,
                    backgroundColor: tokens.paperDeep,
                  }}
                />
              )}
              <TargetWord tl={itemTl(w)} gender={w.gender} size="sm" nounTone="ink" />
              {itemAr(w) ? (
                <Text style={[{ fontSize: 11, color: tokens.inkMuted }, uiFont()]}>
                  {itemAr(w)}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  if (slide.kind === 'phrase_in_use') {
    return (
      <View style={{ padding: 12, gap: 8 }}>
        <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
          {t('lesson.fromStory', { speaker: slide.speakerName ?? '' })}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[{ flex: 1, fontSize: 18, color: tokens.primary }, latinFont]}>
            {slide.tl}
          </Text>
          {slide.tl ? <AudioChip text={slide.tl} targetLang={targetLang} /> : null}
        </View>
        {slide.ar ? (
          <Text style={[{ fontSize: 15, color: tokens.ink }, uiFont()]}>{slide.ar}</Text>
        ) : null}
      </View>
    );
  }

  if (!item) return null;

  if (item.type === 'set') {
    return (
      <View style={{ padding: 12 }}>
        <SetCard
          item={item}
          items={items}
          hideTeachEg={Boolean(slide.teachEg?.length) || Boolean(slide.setRecap)}
        />
      </View>
    );
  }

  const url = itemImage(item);
  const phrase = item.type === 'phrase';
  return (
    <View>
      {url ? (
        <Image
          source={{ uri: url }}
          style={{
            width: '100%',
            aspectRatio: phrase ? 4 / 3 : 1,
            backgroundColor: tokens.paperDeep,
          }}
          resizeMode="contain"
        />
      ) : typeof item.n === 'number' ? (
        <View
          style={{
            width: '100%',
            aspectRatio: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: tokens.paperDeep,
          }}
        >
          <Text style={[{ fontSize: 56, color: tokens.inkMuted }, latinFont]}>
            {item.n}
          </Text>
        </View>
      ) : (
        <View
          style={{
            width: '100%',
            aspectRatio: phrase ? 4 / 3 : 1,
            backgroundColor: tokens.paperDeep,
          }}
        />
      )}
      <View style={{ padding: 12, gap: 8 }}>
        {slide.kind === 'item' && slide.teachEg?.length
          ? slide.teachEg.map((line) => (
              <MixedText
                key={line}
                text={line}
                style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}
              />
            ))
          : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <View style={{ flex: 1 }}>
            <TargetWord
              tl={itemTl(item)}
              gender={item.gender}
              size="md"
            />
            {item.tl_f ? (
              <Text style={[{ fontSize: 14, color: tokens.inkMuted }, latinFont]}>
                {item.tl_f}
              </Text>
            ) : null}
          </View>
          <AudioChip text={itemTl(item)} targetLang={targetLang} showSlow />
        </View>
        {itemAr(item) ? (
          <Text style={[{ fontSize: 16, color: tokens.ink }, uiFont()]}>
            {itemAr(item)}
          </Text>
        ) : null}
        {slide.kind === 'item' && slide.storyContext?.tl ? (
          <View style={{ gap: 6, paddingTop: 4 }}>
            <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
              {t('lesson.fromStory', {
                speaker: slide.storyContext.speakerName ?? '',
              })}
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: tokens.line,
                backgroundColor: tokens.paper,
                padding: 12,
              }}
            >
              <Text style={[{ flex: 1, fontSize: 18, color: tokens.primary }, latinFont]}>
                {slide.storyContext.tl}
              </Text>
              <AudioChip text={slide.storyContext.tl} targetLang={targetLang} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
