import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { latinFont, uiFont } from '../ui/type';
import { AudioChip } from '../cards/AudioChip';
import { MicBar } from '../practice/MicBar';
import { postLessonClosedAnswer, postLessonOpenAnswer } from './answers';
import { itemTl, type LessonItem } from './pack';

export type MicroCheckSlide = {
  kind: 'micro_check';
  checkType: string;
  itemId: string;
  promptEg: string;
  cue?: string;
  options: Array<{ id?: string; label: string; url?: string | null }>;
  correctIndex: number;
  whyEg: string;
  sayTl?: string;
  skill?: 'listening' | 'reading';
  skipSrs?: boolean;
};

export function MicroCheckCard({
  day,
  slide,
  item,
  active,
  onAnswered,
}: {
  day: number;
  slide: MicroCheckSlide;
  item: LessonItem | null;
  active: boolean;
  onAnswered: (ok: boolean) => void;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<number | null>(null);
  const [solved, setSolved] = useState(false);
  const [scored, setScored] = useState(false);
  const [flash, setFlash] = useState(false);

  async function scoreClosed(optionIndex: number) {
    const correct = optionIndex === slide.correctIndex;
    setPicked(optionIndex);
    if (!scored) {
      setScored(true);
      onAnswered(correct);
      if (!slide.skipSrs) {
        void postLessonClosedAnswer({
          day,
          skill: slide.skill ?? 'reading',
          optionIndex,
          correctIndex: slide.correctIndex,
          questionId: `micro_check:${day}:${slide.itemId}:${slide.checkType}`,
          questionType: 'micro_check',
          itemId: slide.itemId,
        }).catch(() => {});
      }
    }
    if (correct) {
      setSolved(true);
      setFlash(false);
    } else {
      setFlash(true);
    }
  }

  async function scoreSay(text: string) {
    try {
      const data = await postLessonOpenAnswer({
        day,
        skill: 'speaking',
        text,
        questionId: `micro_check:${day}:${slide.itemId}:say_it`,
        questionType: 'say_it',
        accepted: slide.sayTl ? [slide.sayTl] : [],
        inputMode: 'spoken',
        itemId: slide.itemId,
      });
      if (data.not_attempt) {
        setFlash(true);
        return;
      }
      const pass = data.correct === true;
      if (!scored) {
        setScored(true);
        onAnswered(pass);
      }
      if (pass) setSolved(true);
      else setFlash(true);
    } catch {
      setFlash(true);
    }
  }

  const showResult = picked != null;

  return (
    <View style={{ padding: 12, gap: 12 }}>
      <Text style={[{ fontSize: 12, color: tokens.chromeMuted }, uiFont('semibold')]}>
        {t('lesson.quickCheck')}
      </Text>
      <Text style={[{ fontSize: 18, color: tokens.primary }, uiFont('semibold')]}>
        {slide.promptEg}
      </Text>
      {slide.cue ? (
        <Text
          style={[
            {
              fontSize: 24,
              color: tokens.ink,
              writingDirection: slide.checkType === 'pick_tl' ? 'rtl' : 'ltr',
            },
            slide.checkType === 'pick_tl' ? uiFont('semibold') : latinFont,
          ]}
        >
          {slide.cue}
        </Text>
      ) : null}
      {slide.checkType === 'say_it' && slide.sayTl ? (
        <View style={{ gap: 10 }}>
          <AudioChip text={slide.sayTl} showSlow />
          <Text style={[{ fontSize: 20, color: tokens.ink }, latinFont]}>
            {slide.sayTl}
          </Text>
          {active && !solved ? (
            <MicBar
              onTranscript={(text) => void scoreSay(text)}
              onError={() => setFlash(true)}
              onPreferType={() => {
                if (!scored) {
                  setScored(true);
                  onAnswered(false);
                }
                setSolved(true);
              }}
            />
          ) : null}
        </View>
      ) : null}
      {slide.checkType === 'pick_image' && slide.cue ? (
        <AudioChip text={slide.cue} showSlow />
      ) : null}
      {flash && !solved ? (
        <View
          style={{
            borderRadius: 16,
            borderWidth: 1,
            borderColor: tokens.attention,
            backgroundColor: tokens.attentionBg,
            padding: 12,
          }}
        >
          <Text style={[{ color: tokens.attention, fontSize: 14 }, uiFont()]}>
            {t('lesson.notThis')}
          </Text>
          {itemTl(item) ? (
            <Text style={[{ marginTop: 4, color: tokens.primary }, latinFont]}>
              {itemTl(item)}
            </Text>
          ) : null}
        </View>
      ) : null}
      {slide.checkType !== 'say_it' ? (
        <View
          style={
            slide.checkType === 'pick_image'
              ? { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }
              : slide.checkType === 'choose_article'
                ? { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 }
                : { gap: 8 }
          }
        >
          {slide.options.map((opt, oi) => {
            const isPicked = picked === oi;
            const isCorrect = oi === slide.correctIndex;
            let border: string = tokens.line;
            let bg: string = tokens.card;
            let badge: string | null = null;
            if (showResult && isCorrect) {
              border = tokens.success;
              bg = tokens.actionTint;
              badge = t('lesson.correct');
            } else if (showResult && isPicked && !isCorrect) {
              border = tokens.attention;
              bg = tokens.attentionBg;
              badge = t('lesson.notThis');
            } else if (showResult && !isPicked && isCorrect) {
              border = tokens.success;
              badge = t('lesson.wasThis');
            }
            return (
              <Pressable
                key={opt.id ?? `${opt.label}-${oi}`}
                disabled={!active || solved}
                onPress={() => void scoreClosed(oi)}
                style={{
                  borderWidth: 2,
                  borderColor: border,
                  backgroundColor: bg,
                  borderRadius: 16,
                  padding: slide.checkType === 'pick_image' ? 6 : 12,
                  width: slide.checkType === 'pick_image' ? '31%' : undefined,
                  minWidth: slide.checkType === 'choose_article' ? 72 : undefined,
                  opacity: showResult && !isCorrect && !isPicked ? 0.4 : 1,
                }}
              >
                {slide.checkType === 'pick_image' ? (
                  opt.url ? (
                    <Image
                      source={{ uri: opt.url }}
                      style={{ width: '100%', aspectRatio: 1, borderRadius: 10 }}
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
                  )
                ) : (
                  <Text
                    style={[
                      {
                        fontSize: slide.checkType === 'choose_article' ? 24 : 16,
                        color: tokens.ink,
                        writingDirection:
                          slide.checkType === 'pick_tl' ||
                          slide.checkType === 'complete_phrase' ||
                          slide.checkType === 'choose_article'
                            ? 'ltr'
                            : 'rtl',
                      },
                      slide.checkType === 'pick_meaning' ? uiFont('semibold') : latinFont,
                    ]}
                  >
                    {opt.label}
                  </Text>
                )}
                {badge ? (
                  <Text style={[{ marginTop: 4, fontSize: 12, color: tokens.ink }, uiFont('semibold')]}>
                    {badge}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {solved ? (
        <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
          {slide.whyEg}
        </Text>
      ) : null}
    </View>
  );
}
