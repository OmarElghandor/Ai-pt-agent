import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ReviewTodayResponseSchema,
  composerForType,
  isSpeechPassVerdict,
  isSpeakingType,
  tokens,
  type ReviewQuestion,
  type ReviewTodayResponse,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { ScreenLoading } from '../ui/ScreenLoading';
import { formatCount } from '../lib/formatLocale';
import { postClosedAnswer, postOpenAnswer } from './answers';
import { MicBar } from './MicBar';
import { reportAiReply } from '../lib/reportAiReply';
import {
  correctOptionIndex,
  optionsFromQuestion,
  promptText,
} from './options';

type Feedback = {
  verdict: string;
  learnerText: string;
  whyEg?: string;
  modelTl?: string;
  notAttempt?: boolean;
};

export function PracticeSession() {
  const { t } = useTranslation();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<ReviewTodayResponse | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [preferType, setPreferType] = useState(false);
  const [draft, setDraft] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await apiFetch('/api/v2/review/today', {
        headers: { 'x-timezone': tz },
      });
      if (!res.ok) throw new Error(`review_${res.status}`);
      const parsed = ReviewTodayResponseSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('review_shape');
      setSession(parsed.data);
      setStepIndex(parsed.data.resume?.step ?? 0);
      setDone(parsed.data.status === 'done');
      setFeedback(null);
      setPreferType(false);
      setDraft('');
    } catch {
      setError(t('practice.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const steps = session?.steps ?? [];
  const step = steps[stepIndex] ?? null;
  const question = (step?.question ?? null) as ReviewQuestion | null;
  const qType = String(question?.type ?? '');
  const composer = useMemo(() => {
    if (done) return 'session_end' as const;
    if (feedback && !feedback.notAttempt) return 'next' as const;
    if (!question) return 'none' as const;
    if (preferType && isSpeakingType(qType)) return 'text' as const;
    return composerForType(qType);
  }, [done, feedback, question, preferType, qType]);

  const options = useMemo(
    () => (question ? optionsFromQuestion(question) : []),
    [question],
  );

  const roundSteps = useMemo(() => {
    if (!step) return [];
    return steps.filter((s) => s.round === step.round);
  }, [steps, step]);

  const stepInRound =
    roundSteps.findIndex((s) => s === step) >= 0
      ? roundSteps.findIndex((s) => s === step) + 1
      : stepIndex + 1;

  async function scoreSpokenOrTyped(
    text: string,
    inputMode: 'spoken' | 'typed',
  ) {
    if (!question || !step || busy) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    setMicError(null);
    setFeedback({
      verdict: 'pending',
      learnerText: trimmed,
    });
    try {
      const useScore =
        isSpeakingType(qType) ||
        inputMode === 'spoken' ||
        composerForType(qType) === 'text';
      const data = await postOpenAnswer({
        day: step.lesson_day,
        question,
        text: trimmed,
        inputMode,
        useScore,
      });
      if (data.not_attempt) {
        setFeedback({
          verdict: 'unclear',
          learnerText: trimmed,
          whyEg:
            typeof data.feedback_eg === 'string' ? data.feedback_eg : undefined,
          notAttempt: true,
        });
        return;
      }
      const verdict = String(data.verdict ?? 'unclear');
      setFeedback({
        verdict,
        learnerText: trimmed,
        whyEg:
          typeof data.feedback_eg === 'string' ? data.feedback_eg : undefined,
        modelTl:
          typeof data.corrected_tl === 'string'
            ? data.corrected_tl
            : question.accepted?.[0],
      });
      setDraft('');
      setPreferType(false);
    } catch {
      setMicError(t('practice.sttError'));
      setFeedback(null);
    } finally {
      setBusy(false);
    }
  }

  async function onPickOption(index: number) {
    if (!question || !step || busy || feedback) return;
    setBusy(true);
    setMicError(null);
    const correctIdx = correctOptionIndex(question);
    const label = options.find((o) => o.index === index)?.label ?? '';
    const correct = index === correctIdx;
    setFeedback({
      verdict: correct ? 'correct' : 'wrong',
      learnerText: label,
      modelTl: options.find((o) => o.index === correctIdx)?.label,
    });
    try {
      await postClosedAnswer({
        day: step.lesson_day,
        question,
        optionIndex: index,
        correctIndex: correctIdx,
      });
    } catch {
      // Local feedback already shown; save can retry later.
    } finally {
      setBusy(false);
    }
  }

  function advance() {
    setFeedback(null);
    setMicError(null);
    setPreferType(false);
    setDraft('');
    const next = stepIndex + 1;
    if (next >= steps.length) {
      setDone(true);
      return;
    }
    setStepIndex(next);
  }

  if (loading) {
    return <ScreenLoading label={t('practice.loading')} />;
  }

  if (error || !session) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{error ?? t('practice.loadError')}</Text>
        <Pressable onPress={() => void load()} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>{t('practice.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  if (session.locked) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t('practice.emptySteps')}</Text>
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('practice.backHome')}</Text>
        </Pressable>
      </View>
    );
  }

  if (session.empty || steps.length === 0) {
    const ctaDay = session.current_day ?? 1;
    return (
      <View style={styles.center}>
        <Text style={styles.title}>
          {session.empty_reason === 'empty_steps'
            ? t('practice.emptySteps')
            : t('practice.emptyTitle')}
        </Text>
        <Text style={styles.meta}>{t('practice.emptyDetail')}</Text>
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/day/[day]/chat',
              params: { day: String(ctaDay) },
            })
          }
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('practice.goLesson')}</Text>
        </Pressable>
      </View>
    );
  }

  if (done) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{t('practice.sessionDone')}</Text>
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{t('practice.backHome')}</Text>
        </Pressable>
      </View>
    );
  }

  const pass = feedback ? isSpeechPassVerdict(feedback.verdict) : false;
  const showAmber =
    feedback &&
    !feedback.notAttempt &&
    !pass &&
    feedback.verdict !== 'pending';

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.progress}>
          {t('practice.progress', {
            round: formatCount(step?.round ?? 1),
            total: formatCount(session.rounds_total),
            step: formatCount(stepInRound),
            stepsInRound: formatCount(roundSteps.length || 1),
          })}
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        {question?.character?.name ? (
          <Text style={styles.character}>{question.character.name}</Text>
        ) : null}
        <Text style={styles.prompt}>{promptText(question)}</Text>
        {typeof question?.hint === 'string' && question.hint ? (
          <Text style={styles.hintLine}>
            {t('practice.hint')}: {question.hint}
          </Text>
        ) : null}

        {feedback ? (
          <View
            style={[
              styles.feedback,
              pass && styles.feedbackPass,
              showAmber && styles.feedbackAmber,
              feedback.notAttempt && styles.feedbackMuted,
            ]}
          >
            {feedback.verdict === 'pending' || busy ? (
              <View style={styles.row}>
                <ActivityIndicator color={tokens.primary} />
                <Text style={styles.feedbackText}>{t('practice.scoring')}</Text>
              </View>
            ) : (
              <>
                <Text style={styles.feedbackTitle}>
                  {feedback.notAttempt
                    ? t('practice.unclear')
                    : pass
                      ? feedback.verdict === 'correct_fixed'
                        ? t('practice.passFixed')
                        : t('practice.pass')
                      : t('practice.fail')}
                </Text>
                {feedback.learnerText ? (
                  <Text style={styles.learnerLine}>{feedback.learnerText}</Text>
                ) : null}
                {feedback.whyEg ? (
                  <Text style={styles.why}>{feedback.whyEg}</Text>
                ) : null}
                {!pass && feedback.modelTl ? (
                  <Text style={styles.model}>
                    {t('practice.modelAnswer', { tl: feedback.modelTl })}
                  </Text>
                ) : null}
                {feedback.whyEg || feedback.modelTl ? (
                  <Pressable
                    onPress={() => {
                      const text = [feedback.whyEg, feedback.modelTl]
                        .filter(Boolean)
                        .join(' ');
                      Alert.alert(t('common.reportReply'), undefined, [
                        { text: t('settings.deleteConfirmNo'), style: 'cancel' },
                        {
                          text: t('common.reportReply'),
                          onPress: () => {
                            void reportAiReply({
                              messageText: text,
                              surface: 'practice',
                              note: t('common.reportReason'),
                            }).then((ok) =>
                              Alert.alert(
                                ok
                                  ? t('common.reportSent')
                                  : t('common.reportFailed'),
                              ),
                            );
                          },
                        },
                      ]);
                    }}
                  >
                    <Text style={styles.why}>{t('common.reportReply')}</Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {micError ? <Text style={styles.error}>{t(micError)}</Text> : null}
      </ScrollView>

      <View style={styles.composer}>
        {composer === 'next' ? (
          <Pressable onPress={advance} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>{t('practice.next')}</Text>
          </Pressable>
        ) : null}

        {(composer === 'choice' ||
          composer === 'chips' ||
          composer === 'image_grid') &&
        !feedback ? (
          <View style={styles.optionList}>
            {options.map((o) => (
              <Pressable
                key={o.index}
                disabled={busy}
                onPress={() => void onPickOption(o.index)}
                style={styles.option}
              >
                <Text style={styles.optionText}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {composer === 'tiles' && !feedback ? (
          <View style={styles.optionList}>
            <Text style={styles.meta}>{t('practice.typeInstead')}</Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={(question?.tiles ?? []).join(' · ')}
              placeholderTextColor={tokens.meta}
              style={styles.input}
              editable={!busy}
            />
            <Pressable
              disabled={busy || !draft.trim()}
              onPress={() => void scoreSpokenOrTyped(draft, 'typed')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>{t('practice.send')}</Text>
            </Pressable>
          </View>
        ) : null}

        {composer === 'text' && !feedback ? (
          <View style={styles.optionList}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={t('practice.typePlaceholder')}
              placeholderTextColor={tokens.meta}
              style={styles.input}
              editable={!busy}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              disabled={busy || !draft.trim()}
              onPress={() => void scoreSpokenOrTyped(draft, 'typed')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>{t('practice.send')}</Text>
            </Pressable>
            {preferType ? (
              <Pressable
                onPress={() => setPreferType(false)}
                style={styles.typeLink}
              >
                <Text style={styles.typeLinkText}>{t('practice.holdToTalk')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {composer === 'mic' && !feedback ? (
          <MicBar
            disabled={busy}
            sttPrompt={
              Array.isArray(question?.accepted)
                ? question?.accepted?.join(', ')
                : undefined
            }
            onTranscript={(text) => {
              setMicError(null);
              void scoreSpokenOrTyped(text, 'spoken');
            }}
            onPreferType={() => setPreferType(true)}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: tokens.paper,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
  },
  progress: { fontSize: 13, color: tokens.inkMuted, fontWeight: '600' },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, gap: 12, paddingBottom: 32 },
  character: { fontSize: 14, fontWeight: '700', color: tokens.primary },
  prompt: { fontSize: 20, fontWeight: '700', color: tokens.ink, lineHeight: 28 },
  hintLine: { fontSize: 13, color: tokens.inkMuted },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: tokens.ink,
    textAlign: 'center',
  },
  meta: { fontSize: 14, color: tokens.inkMuted, textAlign: 'center' },
  feedback: {
    borderRadius: 14,
    padding: 14,
    gap: 6,
    backgroundColor: tokens.panel,
  },
  feedbackPass: { backgroundColor: tokens.primaryTint },
  feedbackAmber: { backgroundColor: tokens.attentionBg },
  feedbackMuted: { backgroundColor: tokens.panel },
  feedbackTitle: { fontSize: 16, fontWeight: '700', color: tokens.ink },
  feedbackText: { fontSize: 14, color: tokens.inkMuted },
  learnerLine: { fontSize: 15, color: tokens.ink },
  why: { fontSize: 14, color: tokens.attention },
  model: { fontSize: 14, color: tokens.ink, fontWeight: '600' },
  error: { fontSize: 14, color: tokens.attention },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  composer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: tokens.line,
    gap: 10,
    backgroundColor: tokens.paper,
  },
  optionList: { gap: 8 },
  option: {
    backgroundColor: tokens.primaryTint,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  optionText: { fontSize: 16, color: tokens.ink, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.input,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: tokens.ink,
  },
  primaryBtn: {
    backgroundColor: tokens.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: tokens.paper,
    fontSize: 16,
    fontWeight: '700',
  },
  typeLink: { alignItems: 'center', paddingVertical: 4 },
  typeLinkText: { color: tokens.primary, fontWeight: '600' },
});
