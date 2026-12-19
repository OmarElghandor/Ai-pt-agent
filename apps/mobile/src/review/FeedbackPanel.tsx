import { StyleSheet, Text, View } from 'react-native';
import {
  coachFeedbackLabel,
  coachLoggedWeak,
  tokens,
  type ReviewStepDisplay,
} from '@a-z-talkie/shared';
import { AudioChip } from '../cards/AudioChip';
import { latinFont, uiFont } from '../ui/type';

export function FeedbackPanel({
  display,
  stepIndex,
}: {
  display: ReviewStepDisplay;
  stepIndex: number;
}) {
  if (display.verdict === 'correct_fixed' && display.corrected_tl) {
    return (
      <View style={styles.col}>
        <View style={[styles.panel, styles.warn]}>
          <Text style={[styles.learner, latinFont]}>{display.learner_text}</Text>
          <Text style={[styles.corrected, latinFont]}>{display.corrected_tl}</Text>
          {display.why_eg ? (
            <Text style={[styles.why, uiFont()]}>{display.why_eg}</Text>
          ) : null}
        </View>
        {display.logged_weak ? (
          <View style={styles.chip}>
            <Text style={[styles.chipText, uiFont()]}>
              {coachLoggedWeak(stepIndex)}
            </Text>
          </View>
        ) : null}
        {display.stage_labels?.map((s) => (
          <View key={s} style={styles.stage}>
            <Text style={[styles.stageText, uiFont('bold')]}>{s}</Text>
          </View>
        ))}
      </View>
    );
  }

  const label = coachFeedbackLabel(display.verdict, stepIndex);
  const isCorrect = display.verdict === 'correct';
  const isAccentOk = display.verdict === 'accent_ok';
  const isNear = display.verdict === 'near_miss';
  const isWrong = display.verdict === 'wrong';
  const isUnclear = display.verdict === 'unclear';
  const panel = isCorrect
    ? styles.ok
    : isAccentOk || isNear || isWrong
      ? styles.warn
      : styles.neutral;
  const playTl = display.correct_tl ?? display.corrected_tl;

  return (
    <View style={styles.col}>
      <View style={[styles.panel, panel]}>
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text style={[styles.label, uiFont('semibold')]}>{label}</Text>
            {display.correct_tl ? (
              <Text style={[styles.tl, latinFont]}>{display.correct_tl}</Text>
            ) : null}
            {display.meaning_eg ? (
              <Text style={[styles.meaning, uiFont()]}>
                {display.meaning_eg}
              </Text>
            ) : null}
          </View>
          {playTl && (isCorrect || isAccentOk) ? (
            <AudioChip text={playTl} />
          ) : null}
        </View>
        {display.corrected_tl && !isCorrect ? (
          <Text style={[styles.tl, latinFont]}>{display.corrected_tl}</Text>
        ) : null}
        {display.why_eg ? (
          <Text style={[styles.why, uiFont()]}>{display.why_eg}</Text>
        ) : null}
        {isUnclear && display.model_tl ? (
          <Text style={[styles.tl, latinFont]}>{display.model_tl}</Text>
        ) : null}
        {display.grammar_note ? (
          <View style={styles.grammar}>
            <Text style={[styles.grammarRule, uiFont('bold')]}>
              {display.grammar_note.rule_eg}
            </Text>
            <Text style={[styles.wrongTl, latinFont]}>
              {display.grammar_note.wrong_tl}
            </Text>
            <Text style={[styles.rightTl, latinFont]}>
              {display.grammar_note.right_tl}
            </Text>
          </View>
        ) : null}
      </View>
      {display.logged_weak ? (
        <View style={styles.chip}>
          <Text style={[styles.chipText, uiFont()]}>
            {coachLoggedWeak(stepIndex)}
          </Text>
        </View>
      ) : null}
      {display.stage_labels?.map((s) => (
        <View key={s} style={styles.stage}>
          <Text style={[styles.stageText, uiFont('bold')]}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  col: { alignItems: 'flex-start', gap: 6, paddingStart: 40 },
  panel: {
    width: '85%',
    gap: 8,
    borderRadius: 20,
    borderTopEndRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ok: {
    borderColor: tokens.success,
    backgroundColor: tokens.successPanel,
  },
  warn: {
    borderColor: tokens.warning,
    backgroundColor: tokens.warningPanel,
  },
  neutral: {
    borderColor: tokens.line,
    backgroundColor: tokens.panel,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  headText: { flex: 1, gap: 4 },
  label: { fontSize: 14, color: tokens.ink },
  tl: { fontSize: 14, color: tokens.ink, writingDirection: 'ltr' },
  meaning: { fontSize: 13, color: tokens.ink },
  why: { fontSize: 12, color: tokens.ink, lineHeight: 18 },
  learner: { fontSize: 14, color: tokens.inkMuted, writingDirection: 'ltr' },
  corrected: {
    fontSize: 16,
    fontWeight: '700',
    color: tokens.primaryStrong,
    writingDirection: 'ltr',
  },
  grammar: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.grammarNoteBorder,
    backgroundColor: tokens.grammarNote,
    padding: 12,
    gap: 4,
  },
  grammarRule: { fontSize: 12, color: tokens.grammarNoteText },
  wrongTl: {
    fontSize: 14,
    color: tokens.inkMuted,
    textDecorationLine: 'line-through',
    writingDirection: 'ltr',
  },
  rightTl: {
    fontSize: 14,
    fontWeight: '700',
    color: tokens.primaryStrong,
    writingDirection: 'ltr',
  },
  chip: {
    borderRadius: 999,
    backgroundColor: tokens.panel,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  chipText: { fontSize: 11, color: tokens.inkMuted },
  stage: {
    borderRadius: 999,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  stageText: { fontSize: 12, color: tokens.primaryStrong },
});
