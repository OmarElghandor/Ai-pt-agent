import { useMemo, useState } from 'react';
import { I18nManager, Image, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  isOpenWriteType,
  isSpeakingType,
  nextUnclearState,
  tokens,
  type Rt,
} from '@a-z-talkie/shared';
import { latinFont, uiFont } from '../ui/type';
import { formatCount } from '../lib/formatLocale';
import { AudioChip } from '../cards/AudioChip';
import { MicBar } from '../practice/MicBar';
import { ChatCardFrame } from './ChatCardFrame';
import { LearnerAnswerBubble } from './LessonChatBubbles';
import { RichText } from './RichText';
import {
  postLessonClosedAnswer,
  postLessonOpenAnswer,
  postPageQuizAnswer,
} from './answers';
import {
  asRt,
  itemById,
  itemImage,
  itemSpeech,
  itemTl,
  plainText,
  type LessonItem,
  type LessonQuestion,
} from './pack';

function optionLabel(opt: unknown): string {
  if (typeof opt === 'string') return opt;
  if (opt && typeof opt === 'object' && !Array.isArray(opt)) {
    const rec = opt as Record<string, unknown>;
    for (const key of ['label', 'tl', 'ar', 'text']) {
      if (typeof rec[key] === 'string') return String(rec[key]);
      const rt = asRt(rec[key]);
      if (rt) return rt.map((s) => s.text).join('');
    }
  }
  const rt = asRt(opt);
  if (rt) return rt.map((s) => s.text).join('');
  return String(opt ?? '');
}

function optionRt(opt: unknown): Rt | null {
  const direct = asRt(opt);
  if (direct) return direct;
  if (opt && typeof opt === 'object' && !Array.isArray(opt)) {
    const rec = opt as Record<string, unknown>;
    for (const key of ['label', 'tl', 'ar', 'text']) {
      const rt = asRt(rec[key]);
      if (rt) return rt;
    }
  }
  return null;
}

function correctIndex(question: LessonQuestion): number {
  if (typeof question.answer === 'number') return question.answer;
  const options = question.options ?? [];
  const hit = options.findIndex(
    (o) =>
      o &&
      typeof o === 'object' &&
      !Array.isArray(o) &&
      (o as { correct?: unknown }).correct === true,
  );
  return hit >= 0 ? hit : 0;
}

function promptRecord(prompt: unknown): Record<string, unknown> | null {
  if (!prompt || typeof prompt !== 'object' || Array.isArray(prompt)) return null;
  return prompt as Record<string, unknown>;
}

function promptAudio(question: LessonQuestion, items: LessonItem[]): string {
  const rec = promptRecord(question.prompt);
  const ref = rec && typeof rec.audio_ref === 'string' ? rec.audio_ref : '';
  if (ref) return itemSpeech(items, ref);
  return '';
}

function fallbackTitle(
  type: string,
  t: (key: string) => string,
): string {
  if (
    type === 'listen_meaning' ||
    type === 'listen_pick_tl' ||
    type === 'listen_digit' ||
    type === 'listen_pick_ar'
  ) {
    return t('lesson.listenChoose');
  }
  if (type === 'digit_to_word' || type === 'cue_ar_to_tl') {
    return t('lesson.digitToWord');
  }
  if (type === 'fill_blank_choice') return t('lesson.fillBlank');
  if (type === 'read_meaning') return t('lesson.readMeaning');
  if (type === 'situation_choice') return t('lesson.situationAsk');
  return t('lesson.answer');
}

export function DayQuestionCard({
  day,
  question,
  items,
  index,
  total,
  onAnswered,
  framed = true,
  hideCounter = false,
  pageId,
}: {
  day: number;
  question: LessonQuestion;
  items: LessonItem[];
  index: number;
  total: number;
  onAnswered: (ok: boolean) => void;
  framed?: boolean;
  hideCounter?: boolean;
  pageId?: string;
}) {
  const { t } = useTranslation();
  const type = String(question.type ?? 'choice');
  const [selected, setSelected] = useState<number | null>(null);
  const [graded, setGraded] = useState(false);
  const [ok, setOk] = useState(false);
  const [draft, setDraft] = useState('');
  const [order, setOrder] = useState<number[]>([]);
  const [preferType, setPreferType] = useState(false);
  const [unclearCount, setUnclearCount] = useState(0);
  const itemMap = useMemo(() => items, [items]);

  const finish = (correct: boolean) => {
    if (graded) return;
    setGraded(true);
    setOk(correct);
    onAnswered(correct);
  };

  const promptRt = asRt(question.prompt);
  const promptRec = promptRecord(question.prompt);
  const promptEg =
    promptRt?.filter((s) => s.lang === 'eg' || s.lang === 'ar') ??
    (typeof promptRec?.eg === 'string'
      ? [{ text: promptRec.eg, lang: 'eg' as const }]
      : null);
  const promptTl = promptRt?.filter((s) => s.lang === 'tl') ?? [];
  const audio = promptAudio(question, itemMap);
  const options = question.options ?? [];
  const pageQuiz = Boolean(pageId);

  async function pick(i: number) {
    if (graded) return;
    setSelected(i);
    const answer = correctIndex(question);
    const correct =
      type === 'listen_pick_image'
        ? optionLabel(options[i]) ===
            itemTl(
              itemById(
                items,
                Array.isArray(question.tests) ? String(question.tests[0] ?? '') : '',
              ),
            ) || i === answer
        : i === answer;
    if (pageQuiz && pageId) {
      void postPageQuizAnswer({
        day,
        pageId,
        questionId: question.id,
        optionIndex: i,
      }).catch(() => {});
    } else {
      void postLessonClosedAnswer({
        day,
        skill: String(question.skill ?? 'reading'),
        optionIndex: i,
        correctIndex: answer,
        questionId: question.id,
        questionType: type,
      }).catch(() => {});
    }
    finish(correct);
  }

  async function submitOpen(text: string, spoken: boolean) {
    if (graded || !text.trim()) return;
    setDraft(text);
    try {
      const data = await postLessonOpenAnswer({
        day,
        skill: String(question.skill ?? (spoken ? 'speaking' : 'writing')),
        text,
        questionId: question.id,
        questionType: type,
        accepted: question.accepted,
        nearMiss: question.near_miss,
        inputMode: spoken ? 'spoken' : 'typed',
        hintEg: typeof question.hint === 'string' ? question.hint : undefined,
      });
      finish(data.correct === true);
    } catch {
      finish(false);
    }
  }

  const tiles = Array.isArray(question.tiles)
    ? question.tiles.filter((x): x is string => typeof x === 'string')
    : options.map(optionLabel);

  const body = (
    <View style={{ padding: framed ? 16 : 0, gap: 12 }}>
      {!hideCounter ? (
        <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
          {t('lesson.questionOf', {
            current: formatCount(index + 1),
            total: formatCount(total),
          })}
        </Text>
      ) : null}
      {promptEg?.length ? (
        <RichText
          segments={promptEg}
          style={{ fontSize: 16, color: tokens.primary }}
        />
      ) : (
        <Text style={[{ fontSize: 16, color: tokens.primary }, uiFont('bold')]}>
          {fallbackTitle(type, t)}
        </Text>
      )}
      {promptTl.length ? (
        <RichText
          segments={promptTl}
          style={{ fontSize: 20, color: tokens.ink }}
        />
      ) : !promptRt && !promptEg?.length && plainText(question.prompt) ? (
        <Text style={[{ fontSize: 16, color: tokens.primary }, uiFont('bold')]}>
          {plainText(question.prompt)}
        </Text>
      ) : null}
      {audio ? <AudioChip text={audio} showSlow /> : null}

      {type === 'listen_pick_image' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {options.map((opt, i) => {
            const id =
              opt && typeof opt === 'object' && !Array.isArray(opt)
                ? String((opt as { id?: unknown; item_id?: unknown }).id ?? (opt as { item_id?: unknown }).item_id ?? '')
                : '';
            const item = itemById(items, id) ?? items.find((it) => itemTl(it) === optionLabel(opt));
            const url = itemImage(item ?? null);
            return (
              <Pressable
                key={i}
                disabled={graded}
                onPress={() => void pick(i)}
                style={{
                  width: '48%',
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor:
                    graded && i === correctIndex(question)
                      ? tokens.success
                      : graded && selected === i
                        ? tokens.attention
                        : tokens.line,
                  padding: 6,
                }}
              >
                {url ? (
                  <Image source={{ uri: url }} style={{ width: '100%', aspectRatio: 1, borderRadius: 8 }} />
                ) : (
                  <View style={{ width: '100%', aspectRatio: 1, backgroundColor: tokens.paperDeep, borderRadius: 8 }} />
                )}
              </Pressable>
            );
          })}
        </View>
      ) : type === 'build_sentence' ? (
        <View style={{ gap: 8 }}>
          <View
            style={{
              minHeight: 48,
              flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row',
              flexWrap: 'wrap',
              gap: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: tokens.line,
              padding: 8,
            }}
          >
            {order.map((tileIndex) => (
              <Pressable
                key={`o-${tileIndex}`}
                disabled={graded}
                onPress={() => setOrder((prev) => prev.filter((x) => x !== tileIndex))}
                style={{
                  borderRadius: 999,
                  backgroundColor: tokens.primary,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text style={[{ color: tokens.paper }, latinFont]}>{tiles[tileIndex]}</Text>
              </Pressable>
            ))}
          </View>
          <View
            style={{
              flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            {tiles.map((tile, i) =>
              order.includes(i) ? null : (
                <Pressable
                  key={`t-${i}`}
                  disabled={graded}
                  onPress={() => setOrder((prev) => [...prev, i])}
                  style={{
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: tokens.line,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                  }}
                >
                  <Text style={[{ color: tokens.ink }, latinFont]}>{tile}</Text>
                </Pressable>
              ),
            )}
          </View>
          {!graded ? (
            <Pressable
              onPress={() => {
                const built = order.map((i) => tiles[i]).join(' ');
                const expected = Array.isArray(question.answer)
                  ? (question.answer as number[]).map((i) => tiles[i]).join(' ')
                  : Array.isArray(question.accepted)
                    ? String(question.accepted[0] ?? '')
                    : '';
                const correct =
                  built.replace(/\s+/g, ' ').trim().toLowerCase() ===
                  expected.replace(/\s+/g, ' ').trim().toLowerCase();
                setDraft(built);
                if (pageQuiz && pageId) {
                  void postPageQuizAnswer({
                    day,
                    pageId,
                    questionId: question.id,
                    optionIndex: correct ? 1 : 0,
                  }).catch(() => {});
                } else {
                  void postLessonClosedAnswer({
                    day,
                    skill: String(question.skill ?? 'grammar'),
                    optionIndex: correct ? 0 : 1,
                    correctIndex: 0,
                    questionId: question.id,
                    questionType: type,
                  }).catch(() => {});
                }
                finish(correct);
              }}
              style={{
                borderRadius: 12,
                backgroundColor: tokens.primary,
                padding: 12,
                alignItems: 'center',
              }}
            >
              <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
                {t('lesson.buildCheck')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : isOpenWriteType(type) ? (
        <View style={{ gap: 8 }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            editable={!graded}
            style={{
              borderWidth: 1,
              borderColor: tokens.line,
              borderRadius: 12,
              padding: 12,
              color: tokens.ink,
              writingDirection: 'ltr',
            }}
          />
          {!graded ? (
            <Pressable
              onPress={() => void submitOpen(draft, false)}
              style={{
                borderRadius: 12,
                backgroundColor: tokens.primary,
                padding: 12,
                alignItems: 'center',
              }}
            >
              <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
                {t('lesson.writeSubmit')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : isSpeakingType(type) ? (
        <View style={{ gap: 8 }}>
          {!graded && !preferType ? (
            <MicBar
              onTranscript={(text) => {
                setUnclearCount(0);
                void submitOpen(text, true);
              }}
              onError={(key) => {
                if (key === 'practice.unclear' || key === 'practice.tooShort') {
                  const next = nextUnclearState(unclearCount);
                  setUnclearCount(next.count);
                  if (next.preferType) setPreferType(true);
                }
              }}
              onPreferType={() => setPreferType(true)}
            />
          ) : null}
          {!graded && preferType ? (
            <View style={{ gap: 8 }}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                style={{
                  borderWidth: 1,
                  borderColor: tokens.line,
                  borderRadius: 12,
                  padding: 12,
                  color: tokens.ink,
                  writingDirection: 'ltr',
                }}
              />
              <Pressable
                onPress={() => void submitOpen(draft, false)}
                style={{
                  borderRadius: 12,
                  backgroundColor: tokens.primary,
                  padding: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
                  {t('lesson.writeSubmit')}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {options.map((opt, i) => {
            const label = optionLabel(opt);
            const rt = optionRt(opt);
            const latin = /[A-Za-zÀ-ÿ]/.test(label);
            return (
              <Pressable
                key={i}
                disabled={graded}
                onPress={() => void pick(i)}
                style={{
                  width: '48%',
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor:
                    graded && i === correctIndex(question)
                      ? tokens.success
                      : graded && selected === i
                        ? tokens.attention
                        : tokens.line,
                  backgroundColor:
                    graded && selected === i && i !== correctIndex(question)
                      ? tokens.attentionBg
                      : tokens.card,
                  paddingVertical: 14,
                  paddingHorizontal: 10,
                  alignItems: 'center',
                }}
              >
                {rt ? (
                  <RichText
                    segments={rt}
                    style={{
                      fontSize: 16,
                      color: tokens.ink,
                      textAlign: 'center',
                    }}
                  />
                ) : (
                  <Text
                    style={[
                      {
                        fontSize: 16,
                        color: tokens.ink,
                        writingDirection: latin ? 'ltr' : 'rtl',
                        textAlign: 'center',
                      },
                      latin ? latinFont : uiFont('semibold'),
                    ]}
                  >
                    {label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      {graded && draft.trim() ? (
        <LearnerAnswerBubble
          text={draft.trim()}
          result={ok ? t('lesson.great') : t('lesson.nearMiss')}
          nearMiss={!ok}
        />
      ) : null}
    </View>
  );

  if (!framed) return body;
  return <ChatCardFrame>{body}</ChatCardFrame>;
}
