import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { tokens, type ReviewSession } from '@a-z-talkie/shared';
import { playCardTts } from '../cards/tts';
import { formatCount } from '../lib/formatLocale';
import { Icon } from '../ui/Icon';
import { uiFont } from '../ui/type';
import { ChatThread } from './ChatThread';
import { ComposerTray } from './ComposerTray';
import { useReviewChatSession } from './useReviewChatSession';

export function ReviewChatShell({
  session,
  learnerName,
}: {
  session: ReviewSession;
  learnerName: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const s = useReviewChatSession({ session, learnerName });
  const autoplayed = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (s.composerKind !== 'image_grid') return;
    const text = s.promptAudio?.trim();
    if (!text) return;
    if (autoplayed.current.has(s.currentStep)) return;
    autoplayed.current.add(s.currentStep);
    void playCardTts({ text });
  }, [s.composerKind, s.promptAudio, s.currentStep]);

  const sessionLessons = session.window.map((w) => ({
    title: t('practice.sessionLessons', { day: formatCount(w.day) }),
    subtitle: `Dia ${w.day}`,
    status: t('practice.reviewedAll'),
  }));

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => router.replace('/(tabs)')}
            accessibilityLabel={t('practice.back')}
            style={styles.back}
          >
            <Icon name="arrow_back" size={24} color={tokens.ink} />
          </Pressable>
          <View style={styles.titles}>
            <Text style={[styles.title, uiFont('bold')]}>
              {t('practice.reviewTitle')}
            </Text>
            <Text style={[styles.sub, uiFont()]}>
              {t('practice.progress', {
                round: formatCount(s.headerRound),
                total: formatCount(s.roundsTotal),
                step: formatCount(s.headerStepInRound),
                stepsInRound: formatCount(s.stepsInRound),
              })}
            </Text>
          </View>
        </View>
        <View style={styles.progress}>
          {Array.from({ length: s.progressSegments }, (_, i) => (
            <View
              key={i}
              style={[
                styles.seg,
                i < s.progressFilled ? styles.segOn : styles.segOff,
              ]}
            />
          ))}
        </View>
      </View>

      <ChatThread
        messages={s.messages}
        onToggleRound={s.toggleRound}
        onRoundContinue={s.continueRound}
        onRoundStop={s.stopSession}
        sessionLessons={sessionLessons}
        typingLabel={s.typingLabel}
        weekCountsBefore={session.week_counts_before}
        weekCountsAfter={session.week_counts_after}
      />

      <View style={{ paddingBottom: insets.bottom }}>
        <ComposerTray
          composerKind={s.composerKind}
          promptAudio={s.promptAudio}
          imageCells={s.imageCells}
          options={s.options}
          chips={s.chips}
          selectedOption={s.selectedOption}
          setSelectedOption={s.setSelectedOption}
          onChipPick={s.onChipPick}
          composerText={s.composerText}
          setComposerText={s.setComposerText}
          submitText={s.submitText}
          submitOption={s.submitOption}
          requestHint={s.requestHint}
          tiles={s.tiles}
          tileOrder={s.tileOrder}
          setTileOrder={s.setTileOrder}
          submitTiles={s.submitTiles}
          onCantSpeak={s.onCantSpeak}
          onMicTranscript={s.onMicTranscript}
          advance={s.advance}
          nextLabel={s.nextLabel}
          footer={s.footer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titles: { flex: 1, minWidth: 0 },
  title: { fontSize: 18, color: tokens.ink },
  sub: { fontSize: 12, color: tokens.inkMuted },
  progress: { marginTop: 12, flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 6, borderRadius: 999 },
  segOn: { backgroundColor: tokens.primary },
  segOff: { backgroundColor: tokens.line },
});
