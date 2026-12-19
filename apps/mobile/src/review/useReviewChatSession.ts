import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  coachFooter,
  coachNext,
  coachTyping,
  composerForType,
  correctOptionIndex,
  deriveThread,
  gradeClosed,
  gradeOpenLocal,
  gradeTiles,
  imageUrlFromOption,
  isClosedQuestionType,
  isLlmGradedType,
  isOpenWriteType,
  isSpeakingType,
  optionsFromQuestion,
  resolveOptionIndex,
  tilesFromQuestion,
  type ComposerKind,
  type FeedbackVerdict,
  type LocalAnswerState,
  type ReviewQuestion,
  type ReviewSession,
  type ReviewStepDisplay,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { answerId } from '../practice/answers';
import { postReviewProgressEvent } from './progress';

function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

type UseOpts = {
  session: ReviewSession;
  learnerName: string;
  onSessionChange?: (patch: Partial<ReviewSession>) => void;
};

export function useReviewChatSession({
  session,
  learnerName,
  onSessionChange,
}: UseOpts) {
  const [currentStep, setCurrentStep] = useState(session.resume?.step ?? 0);
  const [expandedRounds, setExpandedRounds] = useState<Set<number>>(new Set());
  const [localByStep, setLocalByStep] = useState<Map<number, LocalAnswerState>>(
    () => new Map(),
  );
  const [awaitingNext, setAwaitingNext] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [tileOrder, setTileOrder] = useState<number[]>([]);
  const [showRoundEnd, setShowRoundEnd] = useState(false);
  const [showSessionEnd, setShowSessionEnd] = useState(
    session.status === 'done',
  );
  const [writingFallback, setWritingFallback] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localRef = useRef(localByStep);
  localRef.current = localByStep;

  useEffect(() => {
    setCurrentStep(session.resume?.step ?? 0);
  }, [session.resume?.step, session.local_date]);

  const step = session.steps[currentStep];
  const question = step?.question ?? undefined;
  const qType = String(question?.type ?? '');

  const { messages, headerRound, headerStepInRound, stepsInRound } = useMemo(
    () =>
      deriveThread({
        session,
        currentStep,
        expandedRounds,
        localByStep,
        learnerName,
        showTypingStep: null,
        showRoundEnd,
        showSessionEnd,
      }),
    [
      session,
      currentStep,
      expandedRounds,
      localByStep,
      learnerName,
      showRoundEnd,
      showSessionEnd,
    ],
  );

  const composerKind: ComposerKind = useMemo(() => {
    if (showSessionEnd) return 'session_end';
    if (showRoundEnd) return 'round_end';
    if (awaitingNext) return 'next';
    const local = localByStep.get(currentStep);
    if (local?.verdict && !local.pending) return 'next';
    if (!question) return 'none';
    if (writingFallback && isSpeakingType(qType)) return 'text';
    return composerForType(qType);
  }, [
    awaitingNext,
    localByStep,
    currentStep,
    question,
    qType,
    showRoundEnd,
    showSessionEnd,
    writingFallback,
  ]);

  const persistAnswer = useCallback(
    async (
      body: Record<string, unknown>,
      stepIndex: number,
      correct: boolean,
    ) => {
      const id = answerId();
      const hint_used = Boolean(localRef.current.get(stepIndex)?.hintUsed);
      void apiFetch('/api/v2/answers', {
        method: 'POST',
        headers: { 'x-timezone': timezone() },
        body: JSON.stringify({ ...body, answer_id: id, hint_used }),
      }).catch(() => {});
      const st = session.steps[stepIndex];
      if (st) {
        void postReviewProgressEvent({
          kind: 'review_step_answered',
          event_id: id,
          step_index: stepIndex,
          lesson_day: st.lesson_day,
          item_id: st.pairs[0]?.item_id ?? 'unknown',
          skill: st.pairs[0]?.skill ?? 'reading',
          question_type: String(st.question?.type ?? ''),
          correct: hint_used ? false : correct,
          answer_id: id,
          local_date: session.local_date,
          ...(session.kind === 'week'
            ? { review_kind: 'week' as const, week: session.week }
            : { review_kind: 'day' as const }),
        });
      }
      return id;
    },
    [session],
  );

  const applyAnswer = useCallback(
    (
      stepIndex: number,
      learnerText: string,
      display: ReviewStepDisplay,
      pending = false,
    ) => {
      setLocalByStep((prev) => {
        const next = new Map(prev);
        const cur = prev.get(stepIndex);
        next.set(stepIndex, {
          stepIndex,
          learnerText,
          verdict: display.verdict,
          feedback: display,
          pending,
          firstTryPosted: true,
          hintUsed: cur?.hintUsed,
        });
        return next;
      });
      if (!pending) {
        setAwaitingNext(true);
      }
    },
    [],
  );

  const finishTyping = useCallback(
    (stepIndex: number, text: string, q: ReviewQuestion) => {
      const graded = gradeOpenLocal(q, text);
      applyAnswer(stepIndex, text, graded.display);
    },
    [applyAnswer],
  );

  const submitText = useCallback(
    async (text: string) => {
      if (!question || !step) return;
      applyAnswer(
        currentStep,
        text,
        {
          verdict: 'unclear',
          learner_text: text,
        },
        true,
      );
      const useServerScore = isLlmGradedType(qType) || isSpeakingType(qType);
      if (useServerScore) {
        typingTimer.current = setTimeout(() => {
          finishTyping(currentStep, text, question);
        }, 8000);
        try {
          const res = await apiFetch('/api/v2/answers', {
            method: 'POST',
            headers: { 'x-timezone': timezone() },
            body: JSON.stringify({
              kind: 'open',
              answer_id: answerId(),
              day: step.lesson_day,
              skill: String(
                question.skill ??
                  (isSpeakingType(qType) ? 'speaking' : 'writing'),
              ),
              text,
              question_id: String(question.id ?? ''),
              question_type: qType,
              accepted: question.accepted,
              near_miss: question.near_miss,
              input_mode: isSpeakingType(qType) ? 'spoken' : 'typed',
              use_score: true,
              hint_eg:
                typeof question.hint === 'string' ? question.hint : undefined,
              hint_used: Boolean(localRef.current.get(currentStep)?.hintUsed),
            }),
          });
          const data = (await res.json()) as {
            not_attempt?: boolean;
            feedback_eg?: string;
            verdict?: string;
            corrected_tl?: string;
            stage_labels?: string[];
          };
          if (typingTimer.current) clearTimeout(typingTimer.current);
          if (data.not_attempt) {
            applyAnswer(currentStep, text, {
              verdict: 'unclear',
              learner_text: text,
              why_eg:
                typeof data.feedback_eg === 'string'
                  ? data.feedback_eg
                  : undefined,
              model_tl: question.accepted?.[0],
            });
            return;
          }
          const raw = String(data.verdict ?? 'unclear');
          const verdict: FeedbackVerdict =
            raw === 'correct' ||
            raw === 'correct_fixed' ||
            raw === 'near_miss' ||
            raw === 'wrong'
              ? raw
              : 'unclear';
          const display: ReviewStepDisplay = {
            verdict,
            learner_text: text,
            correct_tl:
              verdict === 'correct' ? question.accepted?.[0] : undefined,
            corrected_tl:
              typeof data.corrected_tl === 'string'
                ? data.corrected_tl
                : question.accepted?.[0],
            model_tl: question.accepted?.[0],
            why_eg:
              typeof data.feedback_eg === 'string'
                ? data.feedback_eg
                : undefined,
            logged_weak: verdict === 'wrong',
            stage_labels: Array.isArray(data.stage_labels)
              ? data.stage_labels
              : undefined,
          };
          applyAnswer(currentStep, text, display);
          void postReviewProgressEvent({
            kind: 'review_step_answered',
            step_index: currentStep,
            lesson_day: step.lesson_day,
            item_id: step.pairs[0]?.item_id ?? 'unknown',
            skill: step.pairs[0]?.skill ?? 'reading',
            question_type: qType,
            correct:
              Boolean(localRef.current.get(currentStep)?.hintUsed)
                ? false
                : verdict === 'correct' ||
                  verdict === 'correct_fixed' ||
                  verdict === 'near_miss',
            local_date: session.local_date,
            ...(session.kind === 'week'
              ? { review_kind: 'week' as const, week: session.week }
              : { review_kind: 'day' as const }),
          });
        } catch {
          if (typingTimer.current) clearTimeout(typingTimer.current);
          finishTyping(currentStep, text, question);
        }
      } else {
        const graded = gradeOpenLocal(question, text);
        applyAnswer(currentStep, text, graded.display);
        void persistAnswer(
          {
            kind: 'open',
            day: step.lesson_day,
            skill: String(question.skill ?? 'writing'),
            text,
            question_id: String(question.id ?? ''),
            question_type: qType,
            accepted: question.accepted,
          },
          currentStep,
          graded.correct,
        );
      }
      setComposerText('');
    },
    [
      question,
      step,
      applyAnswer,
      currentStep,
      qType,
      finishTyping,
      persistAnswer,
      session,
    ],
  );

  const submitOption = useCallback(
    async (optionIndex: number) => {
      if (!question || !step) return;
      if (!Number.isInteger(optionIndex) || optionIndex < 0) return;
      const graded = gradeClosed(question, optionIndex);
      applyAnswer(currentStep, graded.learnerText, graded.display);
      void persistAnswer(
        {
          kind: 'closed',
          day: step.lesson_day,
          skill: String(question.skill ?? 'reading'),
          option_index: optionIndex,
          correct_index: correctOptionIndex(question),
          question_id: String(question.id ?? ''),
          question_type: qType,
        },
        currentStep,
        graded.correct,
      );
      setSelectedOption(null);
    },
    [question, step, applyAnswer, currentStep, persistAnswer, qType],
  );

  const advance = useCallback(() => {
    setAwaitingNext(false);
    setWritingFallback(false);
    const next = currentStep + 1;
    const roundSteps = session.steps.filter(
      (s) => s.round === (step?.round ?? 1),
    );
    const idxInRound = roundSteps.findIndex(
      (_, i) => session.steps.indexOf(roundSteps[i]!) === currentStep,
    );
    if (idxInRound === roundSteps.length - 1) {
      void postReviewProgressEvent({
        kind: 'review_round_done',
        round: step?.round ?? 1,
        local_date: session.local_date,
        ...(session.kind === 'week'
          ? { review_kind: 'week' as const, week: session.week }
          : { review_kind: 'day' as const }),
      });
      if (next >= session.steps.length) {
        setShowSessionEnd(true);
        onSessionChange?.({ status: 'done' });
      } else {
        setShowRoundEnd(true);
      }
      return;
    }
    if (next >= session.steps.length) {
      setShowSessionEnd(true);
      onSessionChange?.({ status: 'done' });
      void postReviewProgressEvent({
        kind: 'review_round_done',
        round: step?.round ?? 1,
        local_date: session.local_date,
        ...(session.kind === 'week'
          ? { review_kind: 'week' as const, week: session.week }
          : { review_kind: 'day' as const }),
      });
      return;
    }
    setCurrentStep(next);
  }, [currentStep, session, step, onSessionChange]);

  useEffect(() => {
    if (!awaitingNext) return;
    const t = setTimeout(() => {
      advance();
    }, 1000);
    return () => clearTimeout(t);
  }, [awaitingNext, advance]);

  const continueRound = useCallback(() => {
    setShowRoundEnd(false);
    setAwaitingNext(false);
    const next = currentStep + 1;
    if (next >= session.steps.length) {
      setShowSessionEnd(true);
      onSessionChange?.({ status: 'done' });
      return;
    }
    setCurrentStep(next);
  }, [currentStep, session.steps.length, onSessionChange]);

  const stopSession = useCallback(() => {
    setShowRoundEnd(false);
    setShowSessionEnd(true);
    onSessionChange?.({ status: 'done' });
  }, [onSessionChange]);

  const toggleRound = useCallback((round: number) => {
    setExpandedRounds((prev) => {
      const next = new Set(prev);
      if (next.has(round)) next.delete(round);
      else next.add(round);
      return next;
    });
  }, []);

  const promptAudio = useMemo(() => {
    if (!question) return '';
    if (
      Array.isArray(question.accepted) &&
      typeof question.accepted[0] === 'string'
    ) {
      return question.accepted[0].trim();
    }
    if (typeof question.prompt_tl === 'string') return question.prompt_tl.trim();
    return '';
  }, [question]);

  return {
    messages,
    headerRound,
    headerStepInRound,
    stepsInRound,
    roundsTotal: session.rounds_total,
    progressSegments: stepsInRound,
    progressFilled: headerStepInRound,
    composerKind,
    question,
    qType,
    promptAudio,
    currentStep,
    composerText,
    setComposerText,
    selectedOption,
    setSelectedOption,
    tileOrder,
    setTileOrder,
    submitText,
    submitOption,
    submitTiles: () => {
      if (!question) return;
      const graded = gradeTiles(question, tileOrder);
      applyAnswer(currentStep, graded.text, graded.display);
      void persistAnswer(
        {
          kind: 'closed',
          day: step?.lesson_day ?? 1,
          skill: 'grammar',
          option_index: graded.ok ? 1 : 0,
          correct_index: 1,
          question_id: String(question.id ?? ''),
          question_type: 'build_sentence',
        },
        currentStep,
        graded.ok,
      );
    },
    advance,
    continueRound,
    stopSession,
    toggleRound,
    expandedRounds,
    footer: coachFooter(currentStep),
    nextLabel: coachNext(currentStep),
    typingLabel: coachTyping(currentStep),
    onMicTranscript: (text: string) => {
      void submitText(text);
    },
    onCantSpeak: () => setWritingFallback(true),
    options: question ? optionsFromQuestion(question) : [],
    chips: question ? optionsFromQuestion(question) : [],
    imageCells: question
      ? optionsFromQuestion(question).map((o, i) => ({
          id: o.id,
          label: o.label,
          url: imageUrlFromOption(question.options?.[i]),
        }))
      : [],
    tiles: tilesFromQuestion(question),
    requestHint: () => {
      if (!question) return;
      const hint =
        typeof question.hint === 'string'
          ? question.hint
          : question.rule_chip
            ? String(question.rule_chip)
            : '';
      if (!hint) return;
      setLocalByStep((prev) => {
        const next = new Map(prev);
        const cur = next.get(currentStep);
        next.set(currentStep, {
          stepIndex: currentStep,
          learnerText: cur?.learnerText ?? '',
          verdict: cur?.verdict,
          feedback: cur?.feedback,
          pending: false,
          firstTryPosted: cur?.firstTryPosted ?? false,
          hintUsed: true,
        });
        return next;
      });
    },
    isClosed: isClosedQuestionType(qType) || qType === 'build_sentence',
    isOpen: isOpenWriteType(qType),
    isSpeaking: isSpeakingType(qType),
    awaitingNext,
    showRoundEnd,
    writingFallback,
    onChipPick: (id: string) => {
      if (!question) return;
      if (composerKind !== 'chips') return;
      const idx = resolveOptionIndex(question, id);
      if (idx < 0) return;
      void submitOption(idx);
    },
  };
}
