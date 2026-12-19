import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  optionIsArabic,
  optionLabel,
  tokens,
  type ReviewQuestion,
} from '@a-z-talkie/shared';
import { AudioChip } from '../cards/AudioChip';
import { formatCount } from '../lib/formatLocale';
import { latinFont, uiFont } from '../ui/type';
import { AudioPrompt } from './AudioPrompt';
import { CoachMessage } from './CoachMessage';
import { ImageGrid } from './ImageGrid';
import {
  BlankSentence,
  PictureSlot,
  QuotedMessage,
  ReadingCard,
  SituationBox,
  SlotLine,
} from './QuestionBits';

function optionList(q: ReviewQuestion): Array<{ label: string; ar?: boolean }> {
  const raw = q.options;
  if (!Array.isArray(raw)) return [];
  return raw.map((o) => ({
    label: optionLabel(o),
    ar: optionIsArabic(o),
  }));
}

function buildSentenceSlots(q: ReviewQuestion): { labels: string[] } {
  const tiles = Array.isArray(q.tiles)
    ? q.tiles.map(String)
    : Array.isArray(q.options)
      ? q.options.map((o) => optionLabel(o)).filter(Boolean)
      : [];
  let slotCount = 0;
  if (Array.isArray(q.answer) && q.answer.length > 0) {
    slotCount = q.answer.length;
  } else if (Array.isArray(q.accepted) && typeof q.accepted[0] === 'string') {
    slotCount = q.accepted[0].trim().split(/\s+/).filter(Boolean).length;
  } else {
    slotCount = tiles.length;
  }
  if (slotCount < 1) slotCount = 1;
  return { labels: Array.from({ length: slotCount }, () => '…') };
}

function skillLabel(skill: string, t: (k: string) => string): string {
  switch (skill) {
    case 'listening':
      return t('practice.skillListening');
    case 'reading':
      return t('practice.skillReading');
    case 'writing':
      return t('practice.skillWriting');
    case 'speaking':
      return t('practice.skillSpeaking');
    case 'grammar':
      return t('practice.skillGrammar');
    default:
      return t('practice.skillReview');
  }
}

export function QuestionCard({
  question,
  lessonDay,
  stepInRound,
  stepsInRound,
  compact,
  audioText,
  learnerText,
}: {
  question?: ReviewQuestion;
  lessonDay?: number;
  stepInRound?: number;
  stepsInRound?: number;
  compact?: boolean;
  audioText?: string;
  learnerText?: string;
}) {
  const { t } = useTranslation();
  if (!question) return null;
  const type = String(question.type ?? '');
  const skill = skillLabel(String(question.skill ?? 'reading'), t);
  const opts = optionList(question);
  const promptEg = String(question.prompt_eg ?? '');
  const promptTl = String(question.prompt_tl ?? '');
  const reading = question.reading as
    | { kind?: string; lines?: { tl?: string; price?: string }[]; total?: string }
    | undefined;
  const sentenceSlots = type === 'build_sentence' ? buildSentenceSlots(question) : null;
  const filledSlots =
    compact && learnerText
      ? learnerText.trim().split(/\s+/).filter(Boolean)
      : compact &&
          Array.isArray(question.accepted) &&
          typeof question.accepted[0] === 'string'
        ? question.accepted[0].trim().split(/\s+/).filter(Boolean)
        : undefined;

  const listenTypes = [
    'listen_meaning',
    'listen_pick_tl',
    'listen_pick_image',
    'dictation',
  ];
  const listenText =
    audioText ??
    String(question.accepted?.[0] ?? question.prompt_tl ?? '');

  return (
    <CoachMessage>
      <View style={[styles.card, compact ? styles.compact : null]}>
        <View style={styles.meta}>
          <View style={styles.skill}>
            <Text style={[styles.skillText, uiFont('semibold')]}>{skill}</Text>
          </View>
          {lessonDay ? (
            <View style={styles.dayChip}>
              <Text style={[styles.dayText, latinFont]}>Dia {lessonDay}</Text>
            </View>
          ) : null}
          {stepInRound && stepsInRound ? (
            <Text style={[styles.stepOf, uiFont()]}>
              {t('practice.questionOf', {
                n: formatCount(stepInRound),
                total: formatCount(stepsInRound),
              })}
            </Text>
          ) : null}
        </View>

        {listenTypes.includes(type) && listenText ? (
          <AudioPrompt text={listenText} />
        ) : null}

        {type === 'listen_pick_image' && compact ? (
          <ImageGrid
            cells={opts.map((o, i) => ({
              id: String(i),
              label: o.label,
            }))}
            disabled
          />
        ) : null}

        {type === 'situation_choice' && question.situation_eg ? (
          <SituationBox text={String(question.situation_eg)} />
        ) : null}

        {type === 'read_meaning' && reading ? (
          <ReadingCard
            kind={reading.kind}
            lines={reading.lines}
            total={reading.total}
          />
        ) : null}

        {type === 'pick_meaning' && question.prompt_tl ? (
          <View style={styles.pickMeaning}>
            <View style={styles.pickTl}>
              <AudioChip text={String(question.prompt_tl)} />
              <Text style={[styles.tl, latinFont]}>
                {String(question.prompt_tl)}
              </Text>
            </View>
            <Text style={[styles.ask, uiFont()]}>{t('practice.meaningAsk')}</Text>
          </View>
        ) : null}

        {type === 'pick_tl' && question.prompt_ar ? (
          <View>
            <Text style={[styles.prompt, uiFont('semibold')]}>
              {String(question.prompt_ar)}
            </Text>
            <Text style={[styles.ask, uiFont()]}>{t('practice.sayInPt')}</Text>
          </View>
        ) : null}

        {(type === 'choose_article' ||
          type === 'complete_phrase' ||
          type === 'fill_blank_choice') &&
        promptTl ? (
          <BlankSentence
            template={
              promptTl.includes('___')
                ? promptTl
                : `${promptTl.replace(/_$/, '')} ___`
            }
          />
        ) : null}

        {type === 'fill_blank_choice' && question.rule_chip ? (
          <View style={styles.rule}>
            <Text style={[styles.ruleText, uiFont()]}>
              {String(question.rule_chip)}
            </Text>
          </View>
        ) : null}

        {type === 'build_sentence' && sentenceSlots ? (
          <>
            {promptEg ? (
              <Text style={[styles.prompt, uiFont('semibold')]}>{promptEg}</Text>
            ) : null}
            <SlotLine labels={sentenceSlots.labels} filled={filledSlots} />
          </>
        ) : null}

        {(type === 'fill_blank_write' || type === 'dictation') && promptTl ? (
          <BlankSentence template={promptTl} />
        ) : null}
        {type === 'fill_blank_write' && question.rule_chip ? (
          <View style={styles.rule}>
            <Text style={[styles.ruleText, uiFont()]}>
              {String(question.rule_chip)}
            </Text>
          </View>
        ) : null}
        {type === 'fill_blank_write' && question.think_eg ? (
          <Text style={[styles.think, uiFont()]}>
            {t('practice.thinkHint', { hint: String(question.think_eg) })}
          </Text>
        ) : null}

        {type === 'translate_write' && question.situation_eg ? (
          <SituationBox text={String(question.situation_eg)} />
        ) : null}

        {type === 'reply_write' && question.character ? (
          <QuotedMessage
            name={String((question.character as { name?: string }).name ?? '')}
            tl={String((question.character as { tl?: string }).tl ?? '')}
          />
        ) : null}
        {type === 'reply_write' ? (
          <Text style={[styles.promptSm, uiFont('semibold')]}>
            {t('practice.reply')}
          </Text>
        ) : null}

        {type === 'describe_image_write' || type === 'describe_image_speak' ? (
          <>
            <PictureSlot url={question.image_url as string | undefined} />
            <Text style={[styles.promptSm, uiFont('semibold')]}>
              {type === 'describe_image_write'
                ? t('practice.writeAboutImage')
                : t('practice.sayAboutImage')}
            </Text>
          </>
        ) : null}

        {type === 'image_pick_tl' ||
        type === 'image_write' ||
        type === 'image_say' ? (
          <PictureSlot url={question.image_url as string | undefined} />
        ) : null}

        {type === 'say_it' && question.situation_eg ? (
          <>
            <Text style={[styles.kicker, latinFont]}>
              {t('practice.situationContext')}
            </Text>
            <SituationBox text={String(question.situation_eg)} />
          </>
        ) : null}

        {type === 'reply_speak' ? (
          <Text style={[styles.promptSm, uiFont('semibold')]}>
            {t('practice.reply')}
          </Text>
        ) : null}

        {type === 'read_aloud' && question.prompt_tl ? (
          <View>
            <AudioChip text={String(question.prompt_tl)} showSlow />
            <Text style={[styles.tlRead, latinFont]}>
              {String(question.prompt_tl)}
            </Text>
          </View>
        ) : null}

        {promptEg &&
        !['read_meaning', 'build_sentence', 'translate_write', 'say_it'].includes(
          type,
        ) ? (
          <Text style={[styles.promptSm, uiFont('semibold')]}>{promptEg}</Text>
        ) : null}

        {type === 'read_meaning' && promptEg ? (
          <Text style={[styles.promptSm, uiFont('semibold')]}>{promptEg}</Text>
        ) : null}

        {compact && opts.length && type !== 'build_sentence' ? (
          <View style={styles.compactOpts}>
            {opts.map((o, i) => (
              <View key={i} style={styles.compactOpt}>
                <Text
                  style={[
                    styles.compactOptText,
                    o.ar ? uiFont() : latinFont,
                  ]}
                >
                  {o.label}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </CoachMessage>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    gap: 12,
    borderRadius: 28,
    borderTopEndRadius: 4,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    padding: 16,
  },
  compact: { opacity: 0.95 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  skill: {
    borderRadius: 999,
    backgroundColor: tokens.panel,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  skillText: { fontSize: 12, color: tokens.primary },
  dayChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dayText: { fontSize: 12, color: tokens.inkMuted },
  stepOf: { marginStart: 'auto', fontSize: 11, color: tokens.meta },
  pickMeaning: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    backgroundColor: tokens.panel,
    padding: 12,
  },
  pickTl: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tl: { fontSize: 16, fontWeight: '600', color: tokens.ink, writingDirection: 'ltr' },
  tlRead: {
    marginTop: 8,
    fontSize: 18,
    fontWeight: '600',
    color: tokens.ink,
    writingDirection: 'ltr',
  },
  ask: { fontSize: 14, color: tokens.inkMuted },
  prompt: { fontSize: 16, color: tokens.ink },
  promptSm: { fontSize: 14, color: tokens.ink },
  rule: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: tokens.panel,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  ruleText: { fontSize: 12, color: tokens.inkMuted },
  think: { fontSize: 12, color: tokens.inkMuted },
  kicker: { fontSize: 10, fontWeight: '700', color: tokens.meta },
  compactOpts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  compactOpt: {
    borderRadius: 8,
    backgroundColor: tokens.panel,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  compactOptText: { fontSize: 12, color: tokens.inkMuted },
});
