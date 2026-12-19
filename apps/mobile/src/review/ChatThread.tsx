import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { tokens, type ThreadMessage } from '@a-z-talkie/shared';
import { AudioChip } from '../cards/AudioChip';
import { latinFont, uiFont } from '../ui/type';
import { CoachMessage } from './CoachMessage';
import { FeedbackPanel } from './FeedbackPanel';
import { MixedLine } from './MixedLine';
import { QuestionCard } from './QuestionCard';
import { RoundEndCard, SessionEndCard } from './EndCards';

export function ChatThread({
  messages,
  onToggleRound,
  onRoundContinue,
  onRoundStop,
  sessionLessons,
  typingLabel,
  weekCountsBefore,
  weekCountsAfter,
}: {
  messages: ThreadMessage[];
  onToggleRound: (round: number) => void;
  onRoundContinue?: () => void;
  onRoundStop?: () => void;
  sessionLessons?: Array<{ title: string; subtitle?: string; status: string }>;
  typingLabel: string;
  weekCountsBefore?: { studied: number; mastered: number; total: number } | null;
  weekCountsAfter?: { studied: number; mastered: number; total: number } | null;
}) {
  const scroller = useRef<{
    scrollToEnd: (opts?: { animated?: boolean }) => void;
  } | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      scroller.current?.scrollToEnd({ animated: true });
    });
    return () => cancelAnimationFrame(id);
  }, [messages]);

  return (
    <ScrollView
      ref={scroller as never}
      style={styles.scroller}
      contentContainerStyle={styles.content}
    >
      {messages.map((m) => {
        switch (m.kind) {
          case 'opening':
            return (
              <CoachMessage key={m.id}>
                <View style={styles.bubble}>
                  <MixedLine
                    text={m.text ?? ''}
                    style={[styles.bubbleText, uiFont()]}
                  />
                </View>
              </CoachMessage>
            );
          case 'round_divider':
            return (
              <View key={m.id} style={styles.dividerWrap}>
                <View style={styles.divider}>
                  <Text style={[styles.dividerText, uiFont('semibold')]}>
                    {m.text}
                  </Text>
                </View>
              </View>
            );
          case 'round_collapsed':
            return (
              <Pressable
                key={m.id}
                onPress={() => m.round != null && onToggleRound(m.round)}
                style={styles.dividerWrap}
              >
                <View style={styles.divider}>
                  <Text style={[styles.dividerText, uiFont('semibold')]}>
                    {m.text}
                  </Text>
                </View>
              </Pressable>
            );
          case 'character':
            return (
              <View key={m.id} style={styles.charRow}>
                <View style={styles.charAvatar} />
                <View style={styles.charBubble}>
                  <Text style={[styles.charName, latinFont]} numberOfLines={1}>
                    {m.characterName}
                  </Text>
                  {m.characterHidden ? (
                    <AudioChip text={m.characterTl ?? ''} />
                  ) : (
                    <Text style={[styles.charTl, latinFont]}>
                      {m.characterTl}
                    </Text>
                  )}
                </View>
              </View>
            );
          case 'question':
            return (
              <QuestionCard
                key={m.id}
                question={m.question}
                lessonDay={m.lessonDay}
                stepInRound={m.stepInRound}
                stepsInRound={m.stepsInRound}
                compact={m.compact}
                audioText={m.audioText}
                learnerText={m.learnerText}
              />
            );
          case 'learner':
            return (
              <View key={m.id} style={styles.learnerWrap}>
                <View style={styles.learner}>
                  <Text style={[styles.learnerText, uiFont()]}>{m.text}</Text>
                </View>
              </View>
            );
          case 'feedback':
            return m.display ? (
              <FeedbackPanel
                key={m.id}
                display={m.display}
                stepIndex={m.stepIndex ?? 0}
              />
            ) : null;
          case 'typing':
            return (
              <View key={m.id} style={styles.typingRow}>
                <View style={styles.typingAvatar} />
                <View style={styles.typing}>
                  <Text style={[styles.typingText, uiFont()]}>
                    {typingLabel}…
                  </Text>
                </View>
              </View>
            );
          case 'hint':
            return (
              <CoachMessage key={m.id}>
                <View style={styles.hint}>
                  <MixedLine
                    text={m.text ?? ''}
                    style={[styles.bubbleText, uiFont()]}
                  />
                </View>
              </CoachMessage>
            );
          case 'round_end':
            return (
              <RoundEndCard
                key={m.id}
                round={m.round ?? 1}
                count={m.answeredCount ?? 0}
                nextRound={(m.round ?? 1) + 1}
                onContinue={() => onRoundContinue?.()}
                onStop={() => onRoundStop?.()}
              />
            );
          case 'session_end':
            return (
              <SessionEndCard
                key={m.id}
                lessons={sessionLessons ?? []}
                weekCountsBefore={weekCountsBefore}
                weekCountsAfter={weekCountsAfter}
              />
            );
          default:
            return null;
        }
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroller: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 20 },
  bubble: {
    borderRadius: 20,
    borderTopEndRadius: 4,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bubbleText: { fontSize: 14, lineHeight: 22, color: tokens.ink },
  dividerWrap: { alignItems: 'center', paddingVertical: 4 },
  divider: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.panel,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  dividerText: { fontSize: 12, color: tokens.primary },
  charRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  charAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: tokens.nested,
  },
  charBubble: {
    maxWidth: '78%',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  charName: { fontSize: 12, fontWeight: '600', color: tokens.inkMuted },
  charTl: {
    marginTop: 4,
    fontSize: 16,
    fontWeight: '500',
    color: tokens.ink,
    writingDirection: 'ltr',
  },
  learnerWrap: { alignItems: 'flex-end' },
  learner: {
    maxWidth: '78%',
    borderRadius: 20,
    borderTopStartRadius: 4,
    backgroundColor: tokens.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  learnerText: { fontSize: 14, color: tokens.paper, lineHeight: 22 },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  typingAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.primary,
  },
  typing: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  typingText: { fontSize: 14, color: tokens.inkMuted },
  hint: {
    borderRadius: 20,
    borderTopEndRadius: 4,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.panel,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
