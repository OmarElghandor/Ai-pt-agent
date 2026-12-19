import { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens, type FindImageRound } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { formatCount } from '../lib/formatLocale';
import { TargetWord } from '../cards/TargetWord';
import { RichText } from './RichText';
import { playCardTts } from '../cards/tts';
import { postLessonClosedAnswer } from './answers';

export function FindImageGame({
  day,
  rounds,
  situationEg,
  embedded = false,
  muted = false,
  onDone,
}: {
  day: number;
  rounds: FindImageRound[];
  situationEg?: string;
  embedded?: boolean;
  muted?: boolean;
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [solved, setSolved] = useState(false);
  const [firstTry, setFirstTry] = useState(0);
  const [finished, setFinished] = useState(false);
  const round = rounds[index];
  const total = rounds.length;

  useEffect(() => {
    setPicked(new Set());
    setSolved(false);
    if (round && !muted) void playCardTts({ text: round.tl });
  }, [index, round?.tl, muted]);

  if (!rounds.length) {
    return (
      <View style={{ padding: 16, gap: 12 }}>
        <Text style={[{ color: tokens.inkMuted }, uiFont()]}>{t('lesson.findImage')}</Text>
        <Pressable
          onPress={onDone}
          style={{
            borderRadius: 12,
            backgroundColor: tokens.primary,
            padding: 12,
            alignItems: 'center',
          }}
        >
          <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
            {t('lesson.storyContinue')}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (finished || !round) {
    return (
      <View style={{ padding: 12, gap: 12 }}>
        <View
          style={{
            borderRadius: 16,
            backgroundColor: tokens.primary,
            padding: 24,
            alignItems: 'center',
          }}
        >
          <Text style={[{ fontSize: 22, color: tokens.paper }, uiFont('bold')]}>
            {t('lesson.findScore', {
              found: formatCount(firstTry),
              total: formatCount(total),
            })}
          </Text>
          <Text style={[{ marginTop: 8, color: tokens.paper }, uiFont()]}>
            {t('lesson.findFirstTry')}
          </Text>
        </View>
        <Pressable
          onPress={onDone}
          style={{
            borderRadius: 12,
            backgroundColor: tokens.primary,
            padding: 14,
            alignItems: 'center',
          }}
        >
          <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
            {t('lesson.storyContinue')}
          </Text>
        </Pressable>
      </View>
    );
  }

  function onPick(i: number) {
    if (solved || !round) return;
    const next = new Set(picked);
    next.add(i);
    setPicked(next);
    const ok = i === round.correctIndex;
    if (picked.size === 0) {
      if (ok) setFirstTry((n) => n + 1);
      void postLessonClosedAnswer({
        day,
        skill: 'listening',
        optionIndex: i,
        correctIndex: round.correctIndex,
        questionId: `find_image:${day}:${round.targetId}`,
        questionType: 'find_image',
        itemId: round.targetId,
      }).catch(() => {});
    }
    if (ok) setSolved(true);
  }

  return (
    <View style={{ padding: embedded ? 12 : 16, gap: 12 }}>
      <View
        style={{
          borderRadius: 16,
          backgroundColor: tokens.paperDeep,
          padding: 12,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
            {situationEg ?? t('lesson.findImage')}
          </Text>
          <Text style={[{ fontSize: 12, color: tokens.primary }, latinFont]}>
            Dia {day} · {formatCount(index + 1)}/{formatCount(total)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {rounds.map((_, i) => (
            <View
              key={i}
              style={{
                flex: 1,
                height: 8,
                borderRadius: 999,
                backgroundColor:
                  i < index || (i === index && solved)
                    ? tokens.action
                    : i === index
                      ? tokens.primary
                      : tokens.line,
              }}
            />
          ))}
        </View>
      </View>
      <View
        style={{
          alignItems: 'center',
          borderRadius: 16,
          borderWidth: 1,
          borderColor: tokens.line,
          padding: 16,
          gap: 8,
        }}
      >
        <Pressable
          onPress={() => void playCardTts({ text: round.tl })}
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: tokens.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="volume_up" size={24} color={tokens.paper} />
        </Pressable>
        <TargetWord tl={round.tl} gender={round.gender} size="xl" />
        <Text style={[{ fontSize: 13, color: tokens.action }, uiFont()]}>{round.tag}</Text>
        <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
          {t('lesson.findReplay')}
        </Text>
      </View>
      <Text style={[{ fontSize: 15, color: tokens.primary }, uiFont('semibold')]}>
        {t('lesson.findHint')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {round.cards.map((card, i) => {
          const showCorrect = solved && i === round.correctIndex;
          const showWrong = picked.has(i) && i !== round.correctIndex;
          return (
            <Pressable
              key={card.itemId}
              disabled={solved && i !== round.correctIndex}
              onPress={() => onPick(i)}
              style={{
                width: '48%',
                borderRadius: 16,
                borderWidth: showCorrect || showWrong ? 2 : 1,
                borderColor: showCorrect
                  ? tokens.primary
                  : showWrong
                    ? tokens.attention
                    : tokens.line,
                backgroundColor: tokens.card,
                padding: 8,
              }}
            >
              {card.url ? (
                <Image
                  source={{ uri: card.url }}
                  style={{ width: '100%', aspectRatio: 1, borderRadius: 12 }}
                  resizeMode="contain"
                />
              ) : (
                <View
                  style={{
                    width: '100%',
                    aspectRatio: 1,
                    borderRadius: 12,
                    backgroundColor: tokens.paperDeep,
                  }}
                />
              )}
              {showCorrect || showWrong ? (
                <Text
                  style={[
                    {
                      marginTop: 6,
                      fontSize: 12,
                      color: showWrong ? tokens.attention : tokens.primary,
                    },
                    uiFont('semibold'),
                  ]}
                >
                  {showCorrect ? t('lesson.correct') : t('lesson.notThis')}
                </Text>
              ) : (
                <View style={{ height: 18 }} />
              )}
            </Pressable>
          );
        })}
      </View>
      {round.note && solved ? (
        <View style={{ borderRadius: 16, backgroundColor: tokens.attentionBg, padding: 12 }}>
          <Text style={[{ marginBottom: 4 }, uiFont('bold')]}>{t('lesson.findNote')}</Text>
          <RichText segments={round.note} />
        </View>
      ) : null}
      <Pressable
        disabled={!solved}
        onPress={() => {
          if (index + 1 >= total) setFinished(true);
          else setIndex((n) => n + 1);
        }}
        style={{
          borderRadius: 12,
          backgroundColor: tokens.action,
          padding: 14,
          opacity: solved ? 1 : 0.5,
          alignItems: 'center',
        }}
      >
        <Text style={[{ color: tokens.paper }, uiFont('bold')]}>
          {index + 1 >= total ? t('lesson.findResult') : t('lesson.findNext')}
        </Text>
      </Pressable>
    </View>
  );
}
