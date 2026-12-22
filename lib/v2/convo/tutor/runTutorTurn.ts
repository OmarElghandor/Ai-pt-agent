/**
 * Conversations v5 · tutor talk orchestrator (free talk).
 * Role-play stays on runSceneTurn; this file owns non-scene free talk.
 */
import { getLangifyUserFirstName } from '@/lib/langifyRead';
import { fillNameSlot } from '@/lib/v2/convo/free';
import {
  estimateConvoPromptTokens,
  pickGoalAskLines,
} from '@/lib/v2/convo/prompt';
import {
  emitVisibleStreamDelta,
} from '@/lib/v2/convo/output/parseOpen';
import {
  parseGoalConvoTurn,
  visibleGoalStreamText,
} from '@/lib/v2/convo/output/parseGoal';
import {
  freeTopicById,
  isOpenTopicId,
  requirePersona,
  type FreeTopic,
} from '@/lib/v2/convo/topics';
import type { ConvoSession, ConvoSessionStore } from '@/lib/v2/convo/session';
import { resolveFreeGoalBank } from '@/lib/v2/convo/session/freeInit';
import { sessionHasGoals } from '@/lib/v2/convo/turn/freeMode';
import {
  applyRouterLock,
  isExplicitTopicRequest,
  isGreetingOrSmallTalk,
  routeTopic,
} from '@/lib/v2/convo/router';
import { loadAuthoredTopicBank } from '@/lib/v2/convo/goals/loadTopicBank';
import { oneChatOpeningFrame } from '@/lib/v2/convo/topics/openingChips';
import { isLearnerExitRequest } from '@/lib/v2/convo/exit/detect';
import { buildExitSummary } from '@/lib/v2/convo/exit/summary';
import {
  acceptModelReportedGoals,
  applyCompletedGoals,
  checkGoals,
  firstOpenGoalId,
  GOALS_DONE_COACH_EG,
  goalStatesFromBank,
  isStuckHelpRequest,
  loadGoalsForDay,
  loadGoalsForTopic,
  messageCompletesGoal,
  openGoalsFromSession,
  pendingFrameFromGoal,
  refillSessionGoals,
} from '@/lib/v2/convo/goals';
import {
  checkSceneGoals,
  goalExamplesIncludeRepeat,
  isSceneBank,
  isSceneRepeatRequest,
  loadSceneBank,
  reactionInventedNumbers,
  stripRepeatedOpener,
} from '@/lib/v2/convo/scenes';
import {
  CORE_DONE_COACH_EG,
  allTierDone,
} from '@/lib/v2/convo/goals/tiers';
import { checkReplyLevel } from '@/lib/v2/convo/guard/levelGuard';
import { loadSuggestedSurfacesForUser } from '@/lib/v2/convo/session/suggestedWords';
import { getCharacter } from '@/lib/v2/characters/registry';
import {
  appendConvoCorrectionError,
  awaitAndEmitCorrection,
  matchesAcceptedForm,
  shouldFireFreeTextCorrection,
  startFreeTextCorrection,
} from '@/lib/v2/convo/correction';
import {
  FREE_TEXT_TIMEOUT_MS,
  type FreeTextCorrection,
  type FreeTextGrader,
} from '@/lib/v2/grader';
import {
  classifySideChannel,
  collectFreeContextCandidates,
  detectExplainRequest,
  isTopicRequestText,
  normalizeAr,
} from '@/lib/v2/convo/sideChannel';
import {
  recordExplainedId,
  runExplain,
  stubExplainCaller,
} from '@/lib/v2/convo/explain';
import {
  consumeCoachPhraseOnLearnerTurn,
  extractFreeFact,
  handleFreeArabicSide,
  isLearnerQuestionToCharacter,
  isNonLearningRequest,
  NON_LEARNING_COACH_EG,
  pushFreeFact,
  setCoachPhrase,
} from '@/lib/v2/convo/free';
import {
  maybeRecastPair,
  pushLearnerLine,
} from '@/lib/v2/convo/result/summary';
import type { ConvoCoachCaller } from '@/lib/v2/convo/sideChannel/coachCall';
import type {
  ConvoStreamModel,
  ConvoTurnMetrics,
  ConvoTurnStreamEvent,
} from '@/lib/v2/convo/turn/types';
import {
  buildTutorPrompt,
  tutorPromptPartsToMessages,
} from '@/lib/v2/convo/tutor/buildTutorPrompt';
import { callTutorModel } from '@/lib/v2/convo/tutor/callTutorModel';
import {
  applyHumanFeel,
  replyHasPraise,
} from '@/lib/v2/convo/tutor/humanFeel';
import { FREE_TALK_PERSONA_ID } from '@/lib/v2/convo/tutor/types';
import type { TutorSegment } from '@/lib/v2/convo/tutor/types';
import {
  activeTutorThread,
  answersPausedPendingPoint,
  createTutorThread,
  ensureTutorThreadFields,
  goalsFromIds,
  isReturnToMainRequest,
  normalizeThreadStack,
  popSideThread,
  pushOrReplaceSideThread,
  setThreadPendingPoint,
} from '@/lib/v2/convo/tutor/threadStack';
import type { TutorThread } from '@/lib/v2/convo/tutor/threadTypes';
import { resolveTutorGoalBank } from '@/lib/v2/convo/tutor/bankForTutor';
import {
  egFromSegments,
  ptFromSegments,
  segmentsForExplainTry,
  segmentsForTeachTry,
  segmentsForTryOnly,
  stitchReactionAndPlan,
} from '@/lib/v2/convo/tutor/emitPlanBeat';
import {
  afterTeachShown,
  clearPendingTalkTurn,
  currentRhythmGoal,
  formatNowLine,
  goalsUsedInMessage,
  isPlanDone,
  markAssistedAndAdvance,
  nudgeKind,
  recordCorrectUse,
  recordOffPlan,
  recordOnPlan,
} from '@/lib/v2/convo/tutor/rhythm';

function pushExchange(
  session: ConvoSession,
  role: 'character' | 'learner',
  tl: string,
): void {
  if (!tl.trim()) return;
  session.last_exchanges = [
    ...session.last_exchanges,
    { role, tl: tl.trim() },
  ].slice(-3);
}

export type SceneTurnGuard =
  | 'accepted'
  | 'dropped_question'
  | 'dropped_length'
  | 'dropped_script'
  | 'dropped_level'
  | 'dropped_numbers'
  | 'ask_only'
  /** @deprecated kept for older logs / tests */
  | 'parse_regen'
  | 'force_closed'
  | 'numbers'
  | 'level'
  | 'ask_fallback';

export type SceneTurnModelLog = {
  model_called: boolean;
  raw: string[];
  guard: SceneTurnGuard;
  final_pt: string;
  current_goal: string | null;
};

function sceneGuardFromParse(
  parsed: ReturnType<typeof parseGoalConvoTurn>,
): SceneTurnGuard {
  if (parsed.extraIssues.includes('has_question')) return 'dropped_question';
  if (parsed.issues.includes('length')) return 'dropped_length';
  if (
    parsed.extraIssues.some((e) =>
      [
        'missing_ar',
        'not_arabic',
        'ar_not_arabic',
        'cjk',
        'cyrillic',
        'forbidden_script',
        'pt_not_latin',
      ].includes(e),
    ) ||
    parsed.issues.includes('brazilian') ||
    parsed.issues.includes('english')
  ) {
    return 'dropped_script';
  }
  return 'ask_only';
}

async function callGoalModel(opts: {
  model: ConvoStreamModel;
  system: string;
  prompt: string;
  emit: (event: ConvoTurnStreamEvent) => void;
  knownWords?: string[];
  allowFormal?: boolean;
  /** Verbatim ask line after two failed model checks (F4). */
  fallbackAsk?: { tl: string; ar: string } | null;
  /** Scenes: reaction only; code appends ask_tl (no regen). */
  sceneMode?: boolean;
}): Promise<{
  pt: string;
  ar: string;
  reported_goal_ids: string[];
  unknownWords: string[];
  metricsPartial: Pick<
    ConvoTurnMetrics,
    'ttft_ms' | 'input_tokens' | 'cached_input_tokens' | 'output_tokens'
  >;
  usedAskFallback?: boolean;
  /** Scene diagnostics: raw model outputs + why we fell back. */
  sceneLog?: Pick<SceneTurnModelLog, 'model_called' | 'raw' | 'guard'>;
}> {
  const { model, system, prompt, emit } = opts;
  const parseOpts = {
    knownWords: opts.knownWords,
    allowFormal: opts.allowFormal,
    sceneMode: opts.sceneMode,
  };
  const maxTokens = opts.sceneMode ? 120 : 180;
  const raws: string[] = [];
  let guard: SceneTurnGuard = 'accepted';

  let rawAcc = '';
  let visibleAcc = '';
  const onChunk = (chunk: string) => {
    rawAcc += chunk;
    const nextVisible = visibleGoalStreamText(rawAcc);
    visibleAcc = emitVisibleStreamDelta({
      nextVisible,
      visibleAcc,
      emit,
    });
  };

  const streamFn = model.stream?.bind(model) ?? model.complete.bind(model);
  let result = await streamFn({
    system,
    prompt,
    maxTokens,
    onChunk,
  });
  raws.push(result.text);

  let parsed = parseGoalConvoTurn(result.text, parseOpts);

  // Scenes: never regenerate — drop a bad reaction; caller appends ask_tl.
  if (opts.sceneMode) {
    const inputTokens =
      result.usage?.inputTokens ??
      estimateConvoPromptTokens(`${system}\n${prompt}`);
    const cachedInputTokens =
      typeof result.usage?.cachedInputTokens === 'number'
        ? result.usage.cachedInputTokens
        : null;
    const outputTokens =
      result.usage?.outputTokens ?? estimateConvoPromptTokens(result.text);
    const dropped = parsed.decision !== 'ok';
    if (dropped) {
      guard = sceneGuardFromParse(parsed);
      emit({ type: 'reaction_reset', text: '' });
    }
    return {
      pt: dropped ? '' : parsed.pt,
      ar: dropped ? '' : parsed.ar,
      // Keep GOALS even when the reaction is dropped (look-ahead).
      reported_goal_ids: parsed.reported_goal_ids,
      unknownWords: parsed.unknownWords,
      sceneLog: {
        model_called: true,
        raw: raws,
        guard,
      },
      metricsPartial: {
        ttft_ms: result.ttftMs,
        input_tokens: inputTokens,
        cached_input_tokens: cachedInputTokens,
        output_tokens: outputTokens,
      },
    };
  }

  if (parsed.decision === 'regenerate' && parsed.regenerateReason) {
    if (guard === 'accepted') guard = 'parse_regen';
    emit({ type: 'reaction_reset', text: '' });
    rawAcc = '';
    visibleAcc = '';
    result = await streamFn({
      system,
      prompt,
      maxTokens,
      regenerateReason: parsed.regenerateReason,
      onChunk,
    });
    raws.push(result.text);
    parsed = parseGoalConvoTurn(result.text, parseOpts);
    if (parsed.decision === 'regenerate') {
      emit({ type: 'reaction_reset', text: '' });
      const ask = opts.fallbackAsk;
      if (ask?.tl) {
        const pt = `Hmm… ${ask.tl}`.trim();
        emit({ type: 'reaction_reset', text: pt });
        const inputTokens =
          result.usage?.inputTokens ??
          estimateConvoPromptTokens(`${system}\n${prompt}`);
        const cachedInputTokens =
          typeof result.usage?.cachedInputTokens === 'number'
            ? result.usage.cachedInputTokens
            : null;
        const outputTokens =
          result.usage?.outputTokens ?? estimateConvoPromptTokens(result.text);
        return {
          pt,
          ar: ask.ar || '',
          reported_goal_ids: [],
          unknownWords: [],
          usedAskFallback: true,
          sceneLog: {
            model_called: true,
            raw: raws,
            guard: 'ask_fallback',
          },
          metricsPartial: {
            ttft_ms: result.ttftMs,
            input_tokens: inputTokens,
            cached_input_tokens: cachedInputTokens,
            output_tokens: outputTokens,
          },
        };
      }
      parsed = { ...parsed, pt: '', ar: '', decision: 'drop' };
    }
  }

  const inputTokens =
    result.usage?.inputTokens ??
    estimateConvoPromptTokens(`${system}\n${prompt}`);
  const cachedInputTokens =
    typeof result.usage?.cachedInputTokens === 'number'
      ? result.usage.cachedInputTokens
      : null;
  const outputTokens =
    result.usage?.outputTokens ?? estimateConvoPromptTokens(result.text);

  const dropped = parsed.decision === 'drop';
  return {
    pt: dropped ? '' : parsed.pt,
    sceneLog: {
      model_called: true,
      raw: raws,
      guard,
    },
    ar: dropped ? '' : parsed.ar,
    reported_goal_ids: dropped ? [] : parsed.reported_goal_ids,
    unknownWords: parsed.unknownWords,
    metricsPartial: {
      ttft_ms: result.ttftMs,
      input_tokens: inputTokens,
      cached_input_tokens: cachedInputTokens,
      output_tokens: outputTokens,
    },
  };
}

/**
 * One Module C free-chat turn (v4: opening → router → lock → goals → exit).
 */


export type RunTutorTurnInput = {
  session: ConvoSession;
  learnerText: string;
  store: ConvoSessionStore;
  model: ConvoStreamModel;
  emit: (event: ConvoTurnStreamEvent) => void;
  topic: FreeTopic;
  assisted?: boolean;
  coachCaller?: ConvoCoachCaller;
  learnerTurnId?: string;
  freeTextGrader?: FreeTextGrader;
  learnerGender?: 'm' | 'f';
};

/**
 * Conversations v5 · free-talk tutor orchestrator.
 * Called from runFreeConvoTurn for non-scene sessions (batch-v5 §3.8).
 */
export async function runTutorTurn(
  input: RunTutorTurnInput,
): Promise<{ session: ConvoSession; metrics: ConvoTurnMetrics }> {
  const started = Date.now();
  let session = structuredClone(input.session);
  const topic = input.topic;

  // Free talk always uses Nour (batch-v5 §3.1).
  session.character_id = FREE_TALK_PERSONA_ID;
  session.persona_id = FREE_TALK_PERSONA_ID;
  ensureTutorThreadFields(session);
  normalizeThreadStack(session);

  const hasGoals = sessionHasGoals(session);

  const emit = input.emit;
  let metrics: ConvoTurnMetrics = {
    input_tokens: 0,
    cached_input_tokens: null,
    output_tokens: 0,
    ttft_ms: 0,
    total_ms: 0,
  };

  let correctionJob: {
    promise: Promise<FreeTextCorrection>;
    learner_turn_id: string;
    original: string;
  } | null = null;
  let longCorrectionFlush = false;

  const flushCorrection = async (waitMs?: number) => {
    if (!correctionJob) return;
    const job = correctionJob;
    correctionJob = null;
    const corr = await awaitAndEmitCorrection({
      promise: job.promise,
      learner_turn_id: job.learner_turn_id,
      original: job.original,
      emit,
      ...(waitMs != null ? { waitMs } : {}),
    });
    if (corr.has_error && corr.severity === 'error' && corr.corrected_tl) {
      session.recasts = [
        ...(session.recasts ?? []),
        {
          original: job.original,
          corrected: corr.corrected_tl,
          ...(corr.ar ? { ar: corr.ar } : {}),
        },
      ].slice(-8);
      void appendConvoCorrectionError({
        userId: session.user_id,
        correction: corr,
        toolId: 'convo_free',
      });
    }
  };

  const flushCorrectionAuthored = () =>
    flushCorrection(FREE_TEXT_TIMEOUT_MS + 500);

  const finish = async (ok: boolean, error?: string) => {
    await flushCorrection(
      longCorrectionFlush ? FREE_TEXT_TIMEOUT_MS + 500 : undefined,
    );
    session.updated_at = new Date().toISOString();
    session = await input.store.save(session);
    metrics.total_ms = Date.now() - started;
    emit({
      type: 'session',
      session: {
        id: session.id,
        rungs: session.rungs,
        phase: session.phase,
        status: session.status,
        help_ladder: session.help_ladder,
        current_group: session.current_group,
        pending_question: session.pending_question,
        correct_streak: session.correct_streak,
        struggled: session.struggled,
        said_once: session.said_once,
        survival_used: session.survival_used,
        goals: session.goals,
        current_goal: session.current_goal,
        character_id: session.character_id,
      },
    });
    emit({ type: 'metrics', ...metrics });
    emit({ type: 'done', ok, ...(error ? { error } : {}) });
    return { session, metrics };
  };


  const emitSidePopReopen = (
    reopen: { eg: string; tl: string },
    main: TutorThread,
  ) => {
    const segments: TutorSegment[] = [
      { type: 'eg', text: reopen.eg },
      ...(reopen.tl.trim()
        ? [{ type: 'tl' as const, text: reopen.tl.trim() }]
        : []),
    ];
    const pt = reopen.tl.trim();
    emit({
      type: 'bubble_ar',
      ar: '',
      pt: pt || reopen.eg,
      segments,
    });
    if (pt) {
      pushExchange(session, 'character', pt);
      setThreadPendingPoint(session, {
        tl: pt,
        eg: reopen.eg,
        goal_id: main.goals[main.plan_pointer]?.id ?? session.current_goal,
      });
      session.pending_question = {
        id: main.goals[main.plan_pointer]?.id ?? 'reopen',
        kind: 'open',
        item_id: main.goals[main.plan_pointer]?.id ?? 'reopen',
      };
    }
  };

  const restoreMainAfterPop = (main: TutorThread) => {
    session.topic_id = main.topic_slug;
    session.topic_locked = main.type !== 'chat';
    const bank =
      main.topic_slug === 'day-1'
        ? loadGoalsForDay(1)
        : (loadAuthoredTopicBank(main.topic_slug) ??
          (() => {
            try {
              return loadGoalsForTopic(main.topic_slug);
            } catch {
              return null;
            }
          })());
    if (bank) {
      session.goals = bank.goals.map((g) => {
        const tg = main.goals.find((x) => x.id === g.id);
        if (tg?.move === 'done') return { id: g.id, status: 'done' as const };
        if (tg?.move === 'assisted')
          return { id: g.id, status: 'assisted' as const };
        return { id: g.id, status: 'open' as const };
      });
      const ptr = main.goals[main.plan_pointer]?.id;
      session.current_goal =
        ptr && session.goals.some((g) => g.id === ptr && g.status === 'open')
          ? ptr
          : firstOpenGoalId(session.goals);
      session.turns_on_goal = 0;
      session.pending_frame =
        pendingFrameFromGoal(
          bank.goals.find((g) => g.id === session.current_goal),
        ) ?? session.pending_frame;
    }
  };

  // —— v5: pop side thread (نرجع / كمّل / answer old pending) ——
  {
    const text = input.learnerText.trim();
    if (
      text &&
      (session.threads?.length ?? 0) >= 2 &&
      (isReturnToMainRequest(text) ||
        answersPausedPendingPoint(session, text))
    ) {
      const popped = popSideThread(session);
      if (popped) {
        if (text) {
          pushExchange(session, 'learner', text);
          session.learner_lines = pushLearnerLine(
            session.learner_lines ?? [],
            text,
          );
        }
        restoreMainAfterPop(popped.main);
        emitSidePopReopen(popped.reopen, popped.main);
        return finish(true);
      }
    }
  }

  // —— v4 exit: خلّص / كفاية (before Arabic side-channel) ——
  {
    const exitText = input.learnerText.trim();
    if (
      (hasGoals || session.topic_locked) &&
      exitText &&
      isLearnerExitRequest(exitText)
    ) {
      const bank =
        resolveFreeGoalBank({
          topic,
          lessonDay: session.lesson_day,
          timeOfDay: session.scene?.time_of_day,
        }) ??
        (session.topic_id === 'day-1' ? loadGoalsForDay(1) : null);
      const summary = buildExitSummary({
        goals: session.goals,
        defs: bank?.goals ?? [],
        suggestedWords: session.suggested_words,
      });
      const learnerName =
        (await getLangifyUserFirstName(session.user_id)) ?? 'Omar';
      const closingTl = fillNameSlot(
        bank?.closing?.tl?.trim() ||
          'Ok! Foi um prazer falar contigo. Até logo!',
        learnerName,
      );
      const closingAr = fillNameSlot(
        bank?.closing?.ar?.trim() ||
          'حسناً! سررت بالحديث معك. إلى اللقاء!',
        learnerName,
      );
      emit({
        type: 'bubble_ar',
        ar: closingAr,
        pt: closingTl,
        segments: [
          { type: 'eg', text: closingAr },
          { type: 'tl', text: closingTl },
        ],
      });
      emit({
        type: 'question',
        id: 'exit.closing',
        tl: closingTl,
        kind: 'open',
        item_id: 'exit',
        audio_key: `free:${session.id}:exit`,
      });
      emit({
        type: 'coach',
        id: 'exit_summary',
        eg: summary.coach_eg,
        moment: 'summary',
      });
      session.status = 'done';
      session.phase = 'closing';
      session.topic_locked = false;
      return finish(true);
    }
  }

  // v5 rhythm: «مش عارف» → re-teach differently; second time → give + assisted.
  // Always emit a bubble — never silent.
  if (
    hasGoals &&
    input.learnerText.trim().length > 0 &&
    isStuckHelpRequest(input.learnerText.trim())
  ) {
    const stuckBank = await resolveTutorGoalBank({
      topicId: session.topic_id || topic.id,
      topicLabel: topic.title_tl,
      lessonDay: session.lesson_day,
    });
    const thread = activeTutorThread(session);
    const cur = thread ? currentRhythmGoal(thread) : null;
    const currentDefEarly =
      stuckBank?.goals.find((g) => g.id === (cur?.id ?? session.current_goal)) ??
      stuckBank?.goals.find((g) => g.id === session.current_goal) ??
      stuckBank?.goals[0];
    if (currentDefEarly && thread && cur) {
      cur.stuck = (cur.stuck ?? 0) + 1;
      if (cur.stuck >= 2) {
        const example =
          currentDefEarly.examples_tl[0]?.trim() ||
          currentDefEarly.teach?.tl?.trim()?.replace(/\s*👉\s*$/, '') ||
          '';
        emit({
          type: 'bubble_ar',
          ar: '',
          pt: example,
          segments: [
            {
              type: 'eg',
              text: `خلاص قولّها معايا: **${example}** — كرّرها.`,
            },
            ...(example
              ? [{ type: 'tl' as const, text: example }]
              : []),
          ],
        });
        markAssistedAndAdvance(thread, cur.id);
        applyCompletedGoals(session, stuckBank!, [cur.id], {
          assisted: true,
          learnerGender: input.learnerGender ?? 'm',
        });
        const next = currentRhythmGoal(thread);
        if (next) session.current_goal = next.id;
        session.turns_on_goal = 0;
        return finish(true);
      }
      const alt =
        currentDefEarly.examples_tl[1]?.trim() ||
        currentDefEarly.examples_tl[0]?.trim() ||
        currentDefEarly.teach?.tl ||
        '';
      const teachEg =
        currentDefEarly.teach?.meaning_eg?.trim() ||
        currentDefEarly.help.eg ||
        'خليني أقولها بطريقة تانية';
      const askTry =
        currentDefEarly.ask_tl?.trim() ||
        (alt ? `Como dizes: ${alt.replace(/\s*👉\s*$/, '')}?` : 'Tentas outra vez?');
      const segs = [
        {
          type: 'eg' as const,
          text: `طيب خليني أقولها بطريقة تانية: ${teachEg}`,
        },
        ...(alt
          ? [{ type: 'tl' as const, text: alt.replace(/\s*👉\s*$/, '') }]
          : []),
        { type: 'tl' as const, text: askTry },
      ].filter((s) => s.text.trim());
      emit({
        type: 'bubble_ar',
        ar: '',
        pt: askTry,
        segments: segs,
      });
      afterTeachShown(thread, cur.id);
      session.pending_frame = pendingFrameFromGoal(currentDefEarly);
      if (session.pending_frame) {
        emit({
          type: 'free_frame',
          tl: session.pending_frame.tl,
          eg: session.pending_frame.eg,
          chips: session.pending_frame.chips,
        });
      }
      return finish(true);
    }
    // Fallback — never leave the learner with silence.
    emit({
      type: 'bubble_ar',
      ar: '',
      pt: 'Tentas outra vez?',
      segments: [
        { type: 'eg', text: 'مش مشكلة — نجرّب تاني بطريقة أبسط.' },
        { type: 'tl', text: 'Tentas outra vez?' },
      ],
    });
    return finish(true);
  }

  const learnerText = input.learnerText.trim();
  if (input.assisted) {
    session.assisted = true;
  }

  const emitTopicReask = (opts: {
    kind: 'greeting' | 'chips';
    level: number;
  }) => {
    const frame = oneChatOpeningFrame(opts.level);
    const replyTl =
      opts.kind === 'greeting'
        ? 'Olá! 😊 Sobre o que queres falar hoje?'
        : 'Sobre o que queres falar? Escolhe um tema.';
    const replyAr =
      opts.kind === 'greeting'
        ? 'مرحباً! عن ماذا تريد أن تتحدث اليوم؟'
        : 'عن ماذا تريد أن تتحدث؟ اختر موضوعاً.';
    emit({ type: 'bubble_ar', ar: replyAr, pt: replyTl });
    emit({
      type: 'question',
      id: 'open.topic',
      tl: replyTl,
      kind: 'open',
      item_id: 'open.topic',
      audio_key: `free:${session.id}:open.topic`,
    });
    emit({
      type: 'free_frame',
      tl: frame.tl,
      eg: frame.eg,
      chips: frame.chips,
    });
    if (opts.kind === 'greeting') {
      emit({
        type: 'coach',
        id: 'topic_reask',
        eg: 'قول عايز تتكلم عن إيه — أو دوس موضوع من تحت',
        moment: 'nudge',
      });
    }
    session.pending_frame = frame;
    if (learnerText) {
      session.last_exchanges = [
        ...session.last_exchanges,
        { role: 'learner' as const, tl: learnerText },
        { role: 'character' as const, tl: replyTl },
      ].slice(-6);
    }
  };

  const applyTopicLockFromRouter = async (
    decision: Extract<
      Awaited<ReturnType<typeof routeTopic>>,
      { kind: 'lock' }
    >,
    level: number,
  ): Promise<{ session: ConvoSession; metrics: ConvoTurnMetrics }> => {
    const emitClarifyUnknownTopic = () => {
      const frame = oneChatOpeningFrame(level);
      const replyTl = 'Boa ideia! Sobre o que queres falar exactamente?';
      emit({
        type: 'bubble_ar',
        ar: 'فكرة جيدة! عن ماذا تريد أن تتحدث بالضبط؟',
        pt: replyTl,
      });
      emit({
        type: 'question',
        id: 'open.topic',
        tl: replyTl,
        kind: 'open',
        item_id: 'open.topic',
        audio_key: `free:${session.id}:open.topic`,
      });
      emit({
        type: 'free_frame',
        tl: frame.tl,
        eg: frame.eg,
        chips: frame.chips,
      });
      session.topic_locked = false;
      session.teaching_mode = false;
      session.pending_frame = frame;
      return finish(true);
    };

    if (decision.is_new && decision.topic_id === 'new') {
      return emitClarifyUnknownTopic();
    }

    applyRouterLock(session, decision, { learnerLevel: level });
    const lockedTopicEarly = freeTopicById(decision.topic_id);
    const bank = await resolveTutorGoalBank({
      topicId: decision.topic_id,
      topicLabel:
        lockedTopicEarly?.title_tl ??
        decision.new_topic_title ??
        decision.topic_id,
      lessonDay: decision.topic_id === 'day-1' ? 1 : session.lesson_day,
    });
    if (!bank && decision.is_new) {
      return emitClarifyUnknownTopic();
    }
    if (!bank) {
      return finish(false, `goal bank missing for ${decision.topic_id}`);
    }

    const lockedTopic = lockedTopicEarly;
    const titleTl =
      bank.title_tl?.trim() || lockedTopic?.title_tl || decision.topic_id;
    const titleAr =
      bank.title_ar?.trim() || lockedTopic?.title_ar || decision.topic_id;

    // v5: mid-chat topic request → push/replace side thread; keep main + pending.
    const alreadyInThread =
      (session.threads?.length ?? 0) >= 1 &&
      Boolean(session.topic_locked || session.threads[0]?.type === 'topic');
    if (alreadyInThread) {
      const lastChar = [...session.last_exchanges]
        .reverse()
        .find((e) => e.role === 'character');
      const pendingTl =
        session.pending_frame?.tl?.trim() ||
        lastChar?.tl?.trim() ||
        '';
      if (pendingTl && session.threads[0]) {
        session.threads[0]!.pending_point = {
          tl: pendingTl,
          eg: session.pending_frame?.eg,
          goal_id: session.current_goal,
        };
      }
      // Snapshot main goal moves from session.goals
      if (session.threads[0] && session.goals.length) {
        session.threads[0]!.goals = session.goals.map((g) => {
          const prev = session.threads[0]!.goals.find((x) => x.id === g.id);
          return {
            id: g.id,
            move:
              g.status === 'done'
                ? ('done' as const)
                : g.status === 'assisted'
                  ? ('assisted' as const)
                  : prev?.move ?? ('teach' as const),
            correct_uses: prev?.correct_uses ?? 0,
            stuck: prev?.stuck ?? 0,
          };
        });
        const curIdx = session.threads[0]!.goals.findIndex(
          (g) => g.id === session.current_goal,
        );
        if (curIdx >= 0) session.threads[0]!.plan_pointer = curIdx;
      }
      const side = createTutorThread({
        type: 'topic',
        topic_slug: decision.topic_id,
        title: titleTl,
        goals: goalsFromIds(
          bank.goals.map((g) => g.id),
          'teach',
        ),
      });
      pushOrReplaceSideThread(session, side);
    } else {
      session.threads = [
        createTutorThread({
          type: 'topic',
          topic_slug: decision.topic_id,
          title: titleTl,
          goals: goalsFromIds(
            bank.goals.map((g) => g.id),
            'teach',
          ),
        }),
      ];
      session.active_thread = 0;
    }

    session.topic_id = decision.topic_id;
    if (decision.topic_id === 'day-1') {
      session.lesson_day = 1;
    }
    session.goals = goalStatesFromBank(bank);
    session.current_goal = firstOpenGoalId(session.goals);
    session.turns_on_goal = 0;
    session.teach_shown_for = null;
    session.teaching_mode = false;
    // Tutor never takes bank scene cast / intro — Nour only.
    session.scene = {
      character_id: FREE_TALK_PERSONA_ID,
      time_of_day: session.scene?.time_of_day ?? 'morning',
      address: 'tu',
    };
    session.character_id = FREE_TALK_PERSONA_ID;
    session.persona_id = FREE_TALK_PERSONA_ID;
    session.suggested_words = bank.suggested_words?.length
      ? bank.suggested_words
      : session.suggested_words;
    emit({
      type: 'topic_lock',
      topic_id: decision.topic_id,
      title_tl: titleTl,
      title_ar: titleAr,
      teaching_mode: false,
    });
    const currentDef = bank.goals.find((g) => g.id === session.current_goal);
    if (currentDef) {
      session.pending_frame = pendingFrameFromGoal(currentDef);
    }
    pushExchange(session, 'learner', learnerText);
    session.learner_lines = pushLearnerLine(
      session.learner_lines ?? [],
      learnerText,
    );
    const thread = activeTutorThread(session);
    if (currentDef) {
      const segments = segmentsForTeachTry(currentDef);
      const tryTl =
        currentDef.ask_tl?.trim() || ptFromSegments(segments);
      emit({
        type: 'bubble_ar',
        ar: '',
        pt: tryTl,
        segments,
        teach_goal_id: currentDef.id,
      });
      if (thread) afterTeachShown(thread, currentDef.id);
      if (session.pending_frame) {
        emit({
          type: 'free_frame',
          tl: session.pending_frame.tl,
          eg: session.pending_frame.eg,
          chips: session.pending_frame.chips,
        });
      }
      return finish(true);
    }
    return finish(false, 'no current goal after lock');
  };

  // «نجرّبها؟» after an explain → push howto/rule side thread (2–3 tries).
  if (
    learnerText &&
    /نجربها|نجرّبها|نجربها\؟/.test(normalizeAr(learnerText))
  ) {
    const lastExplain = session.explained?.[0];
    const sideKind =
      lastExplain?.startsWith('rule:') || lastExplain?.includes('rule')
        ? ('rule' as const)
        : ('howto' as const);
    const lastChar = [...session.last_exchanges]
      .reverse()
      .find((e) => e.role === 'character');
    const pendingTl =
      session.pending_frame?.tl?.trim() || lastChar?.tl?.trim() || '';
    if (pendingTl && session.threads?.[0]) {
      session.threads[0]!.pending_point = {
        tl: pendingTl,
        eg: session.pending_frame?.eg,
        goal_id: session.current_goal,
      };
    }
    const tryGoals = goalsFromIds(
      ['explain.try.1', 'explain.try.2', 'explain.try.3'],
      'try',
    );
    pushOrReplaceSideThread(
      session,
      createTutorThread({
        type: sideKind,
        topic_slug: lastExplain || 'explain',
        title: sideKind === 'rule' ? 'قاعدة' : 'جملة',
        goals: tryGoals,
      }),
    );
    const trySegs = segmentsForExplainTry({
      tryEg: session.last_explain_try?.try_eg,
      tryTl: session.last_explain_try?.try_tl,
      sentenceTl: session.last_explain_try?.sentence_tl,
    });
    emit({
      type: 'bubble_ar',
      ar: '',
      pt: ptFromSegments(trySegs),
      segments: trySegs,
    });
    return finish(true);
  }

  // v5: explain detection before topic router (howto / why / rule / unknown).
  // meaning falls through to the existing model-free item path.
  const explainReq = learnerText ? detectExplainRequest(learnerText) : null;
  if (
    explainReq &&
    (explainReq.kind === 'howto' ||
      explainReq.kind === 'why' ||
      explainReq.kind === 'rule' ||
      explainReq.kind === 'unknown')
  ) {
    const lastChar = [...session.last_exchanges]
      .reverse()
      .find((e) => e.role === 'character');
    const pendingTl =
      session.pending_frame?.tl?.trim() || lastChar?.tl?.trim() || '';
    if (pendingTl) {
      setThreadPendingPoint(session, {
        tl: pendingTl,
        eg: session.pending_frame?.eg,
        goal_id: session.current_goal,
      });
    }
    const last3 = session.last_exchanges.slice(-3).map(
      (e) => `${e.role}: ${e.tl}`,
    );
    const { card } = await runExplain({
      question: explainReq.text,
      kind: explainReq.kind,
      level: session.learner_level ?? 1,
      last3,
      grounding: '',
      caller:
        process.env.NODE_ENV === 'test' || process.env.V2_EXPLAIN_STUB === '1'
          ? stubExplainCaller(
              explainReq.kind === 'rule' || /estar/i.test(explainReq.text)
                ? { lemma: 'estar', sentence_tl: 'Como estás?' }
                : undefined,
            )
          : undefined,
    });
    const explainedId =
      card.lemma || card.audio_key || `${explainReq.kind}:${explainReq.focus || explainReq.text.slice(0, 24)}`;
    session.explained = recordExplainedId(
      session.explained ?? [],
      `${explainReq.kind}:${explainedId}`,
    );
    session.last_explain_try = {
      try_eg: card.try_eg,
      try_tl: card.try_tl,
      sentence_tl: card.sentence_tl,
    };
    // Never write a learner error via answers API from explain.
    emit({
      type: 'bubble_ar',
      ar: '',
      pt: card.sentence_tl || '',
      segments: [
        {
          type: 'eg',
          text:
            (card.why_rt?.length
              ? card.why_rt.map((s) => s.text).join('')
              : '') ||
            card.meaning_eg ||
            (explainReq.kind === 'why' ? 'هشرحلك ليه' : 'هشرحهالك'),
        },
        ...(card.sentence_tl
          ? [{ type: 'tl' as const, text: card.sentence_tl }]
          : []),
      ],
      explain: card,
    });
    emit({ type: 'explain_card', card });
    return finish(true);
  }

  // Topic requests go to the v4 router before the Arabic side channel
  // (and re-run when already locked = switch topic). Scenes never re-route.
  const isSceneTopic =
    topic.id.startsWith('cena-') ||
    (session.topic_id?.startsWith('cena-') ?? false);
  if (
    learnerText &&
    !isSceneTopic &&
    (isExplicitTopicRequest(learnerText) || isTopicRequestText(learnerText))
  ) {
    const level = session.learner_level ?? 1;
    const decision = await routeTopic({
      message: learnerText,
      level,
    });
    if (decision.kind === 'greeting' || decision.kind === 'chips') {
      emitTopicReask({ kind: decision.kind, level });
      return finish(true);
    }
    if (decision.kind === 'lock') {
      return applyTopicLockFromRouter(decision, level);
    }
  }

  if (learnerText && isNonLearningRequest(learnerText)) {
    emit({
      type: 'coach',
      id: 'free_non_learning',
      eg: NON_LEARNING_COACH_EG,
      moment: 'non_learning',
    });
    return finish(true);
  }

  const sideKind = classifySideChannel(input.learnerText);
  const pendingLine = {
    line_id: session.current_goal ?? `${topic.id}.open`,
    tl: '',
    ar: '',
    bubble_tl: '',
    bubble_ar: '',
    frame: session.pending_frame ?? undefined,
  };

  if (
    sideKind === 'arabic_answer' ||
    sideKind === 'other' ||
    sideKind === 'language_question'
  ) {
    const frame = session.pending_frame ?? pendingLine.frame;
    const recentCharacterTls = session.last_exchanges
      .filter((e) => e.role === 'character')
      .slice(-3)
      .map((e) => e.tl);
    const candidates = collectFreeContextCandidates({
      share: null,
      ask: null,
      followUps: [],
      frame: frame ?? null,
      recentCharacterTls,
      arByTl: new Map(),
    });
    const characterId = session.character_id ?? topic.character_id;
    const characterName =
      getCharacter(characterId)?.name ??
      (characterId
        ? characterId.charAt(0).toUpperCase() + characterId.slice(1)
        : null);

    const side = await handleFreeArabicSide({
      kind: sideKind,
      learnerText: input.learnerText.trim(),
      frame,
      emit,
      context: { candidates, characterName },
      ...(input.coachCaller ? { coachCaller: input.coachCaller } : {}),
    });
    if (side.coachPhrase) {
      session.coach_phrase = setCoachPhrase(side.coachPhrase);
    }
    return finish(true);
  }

  // K2: start free-text correction in parallel with the character reply.
  {
    const frame = session.pending_frame ?? pendingLine.frame;
    let chips = frame?.chips ?? [];
    let frameTl = frame?.tl;
    const isSceneTopicId =
      typeof session.topic_id === 'string' &&
      session.topic_id.startsWith('cena-');
    if (isSceneTopicId) {
      longCorrectionFlush = true;
      try {
        const sceneBank = loadSceneBank(session.topic_id!);
        const g = sceneBank.goals.find((x) => x.id === session.current_goal);
        if (g) {
          frameTl = g.help.frame_tl || frameTl;
          chips = [
            ...(g.help.chips ?? []),
            ...(g.examples_tl ?? []),
          ].filter(Boolean);
        }
      } catch {
        /* keep pending frame */
      }
    }
    const exactAccepted = matchesAcceptedForm(learnerText, chips);
    if (
      shouldFireFreeTextCorrection({
        learnerText,
        assisted: input.assisted || session.assisted,
        exactAccepted,
      })
    ) {
      const lastChar = session.last_exchanges
        .filter((e) => e.role === 'character')
        .at(-1)?.tl;
      correctionJob = {
        promise: startFreeTextCorrection(
          {
            answer: learnerText,
            character_tl: lastChar,
            frame_tl: frameTl,
            frame_chips: chips,
          },
          input.freeTextGrader,
        ),
        learner_turn_id:
          input.learnerTurnId?.trim() ||
          `lt_${Date.now().toString(36)}`,
        original: learnerText,
      };
    }
  }

  // —— v4 router: unlocked greeting / small talk → reask ——
  // Scenes never use the greeting pre-filter (batch-rp-2).
  if (
    !isSceneTopic &&
    !session.topic_locked &&
    !hasGoals &&
    learnerText &&
    isGreetingOrSmallTalk(learnerText)
  ) {
    const level = session.learner_level ?? 1;
    emitTopicReask({ kind: 'greeting', level });
    return finish(true);
  }

  // After a same-turn lock, resolve goals against the locked bank id.
  const lockedTopicForBank =
    session.topic_locked && session.topic_id
      ? ({ id: session.topic_id } as FreeTopic)
      : topic;

  const hasGoalsNow = sessionHasGoals(session);

  // —— v3 goal-directed free talk ——
  if (hasGoalsNow) {
    const bank =
      resolveFreeGoalBank({
        topic: lockedTopicForBank,
        lessonDay: session.lesson_day,
        timeOfDay: session.scene?.time_of_day,
      }) ??
      (session.topic_id === 'day-1'
        ? loadGoalsForDay(1)
        : loadAuthoredTopicBank(session.topic_id ?? '') ??
          (() => {
            try {
              return session.topic_id
                ? loadGoalsForTopic(session.topic_id)
                : null;
            } catch {
              return null;
            }
          })());
    if (!bank) {
      return finish(false, 'goal bank missing');
    }

    const currentDefEarly = bank.goals.find(
      (g) => g.id === session.current_goal,
    );

    let eventLine = learnerText
      ? 'learner replied; continue toward the current goal'
      : 'conversation started; steer toward the current goal';
    if (learnerText && isLearnerQuestionToCharacter(learnerText)) {
      eventLine =
        'learner asked you a question; answer briefly then steer toward the current goal';
    } else if (session.assisted) {
      eventLine = 'learner used the help chips';
    }

    const openDefs = openGoalsFromSession(session, bank);
    const sceneMode = isSceneBank(bank);
    const gender = input.learnerGender ?? 'm';
    if (sceneMode) longCorrectionFlush = true;

    const sceneAsk = currentDefEarly
      ? pickGoalAskLines(currentDefEarly, gender)
      : null;

    const emitSceneAskBubble = (opts: {
      pt: string;
      ar?: string;
      playback?: 'slow';
      cue?: boolean;
    }) => {
      pushExchange(session, 'character', opts.pt);
      emit({
        type: 'bubble_ar',
        ar: opts.ar ?? sceneAsk?.ar ?? '',
        pt: opts.pt,
        ...(opts.playback ? { playback: opts.playback } : {}),
        ...(opts.cue && currentDefEarly?.cue_eg?.trim()
          ? { coach_eg: currentDefEarly.cue_eg.trim() }
          : {}),
      });
      emit({
        type: 'question',
        id: session.current_goal ?? `${topic.id}.goal`,
        tl: opts.pt,
        kind: 'open',
        item_id: session.current_goal ?? topic.id,
        audio_key: `free:${topic.id}:${session.current_goal ?? 'ask'}`,
        ...(opts.playback ? { playback: opts.playback } : {}),
      });
    };

    // Scene repeat / slow / didn’t-understand → replay ask_tl slowly; never complete.
    if (
      sceneMode &&
      learnerText &&
      isSceneRepeatRequest(learnerText) &&
      !goalExamplesIncludeRepeat(currentDefEarly, learnerText)
    ) {
      pushExchange(session, 'learner', learnerText);
      session.learner_lines = pushLearnerLine(
        session.learner_lines ?? [],
        learnerText,
      );
      const askTl = sceneAsk?.tl?.trim() || currentDefEarly?.ask_tl || '';
      if (askTl) {
        emitSceneAskBubble({
          pt: askTl,
          ar: sceneAsk?.ar,
          playback: 'slow',
          cue: true,
        });
      }
      return finish(true);
    }

    const sceneSideQuestion =
      sceneMode &&
      Boolean(learnerText) &&
      isLearnerQuestionToCharacter(learnerText);
    const sceneFacts = bank.goals.flatMap((g) => g.facts_tl ?? []);

    // Teaching mode: only the current goal may complete (bank order, no skips).
    // Scenes: ordered matching (current full; look-ahead only fuzzy≥2 / GOALS).
    const codeCompleted = learnerText
      ? sceneMode
        ? checkSceneGoals(learnerText, bank.goals, session.goals)
            .completedIds
        : session.teaching_mode && currentDefEarly
          ? messageCompletesGoal(learnerText, currentDefEarly)
            ? [currentDefEarly.id]
            : []
          : checkGoals(learnerText, openDefs).completedIds
      : [];
    const acceptedFromModel: string[] = [];

    // Side question with no facts_tl → neutral (never invent «Claro, temos…»).
    // Exception: ask-style goals (examples contain ?) e.g. «Quanto é?» may complete.
    const completedAskStyle =
      codeCompleted.length > 0 &&
      codeCompleted.every((id) => {
        const g = bank.goals.find((x) => x.id === id);
        return (g?.examples_tl ?? []).some((ex) => ex.includes('?'));
      });
    if (
      sceneSideQuestion &&
      sceneFacts.length === 0 &&
      !completedAskStyle &&
      learnerText &&
      sceneAsk?.tl?.trim()
    ) {
      pushExchange(session, 'learner', learnerText);
      session.learner_lines = pushLearnerLine(
        session.learner_lines ?? [],
        learnerText,
      );
      const neutral = 'Isso não sei, desculpe.';
      const pt = `${neutral} ${sceneAsk.tl.trim()}`.trim();
      emitSceneAskBubble({
        pt,
        ar: sceneAsk.ar,
        cue: true,
      });
      return finish(true);
    }

    // Scene single miss → Desculpe? + ask_tl (one bubble).
    // Skip repeat / stuck / side-Q (handled above or earlier).
    if (
      sceneMode &&
      learnerText &&
      !sceneSideQuestion &&
      !isStuckHelpRequest(learnerText) &&
      !isSceneRepeatRequest(learnerText) &&
      codeCompleted.length === 0 &&
      sceneAsk?.tl?.trim()
    ) {
      pushExchange(session, 'learner', learnerText);
      session.learner_lines = pushLearnerLine(
        session.learner_lines ?? [],
        learnerText,
      );
      const pt = `Desculpe? ${sceneAsk.tl.trim()}`.trim();
      emitSceneAskBubble({
        pt,
        ar: sceneAsk.ar,
        cue: true,
      });
      return finish(true);
    }

    // Scene farewell: learner goodbye → closing + end card; no model turn.
    if (
      sceneMode &&
      learnerText &&
      currentDefEarly?.farewell &&
      codeCompleted.includes(currentDefEarly.id)
    ) {
      pushExchange(session, 'learner', learnerText);
      session.learner_lines = pushLearnerLine(
        session.learner_lines ?? [],
        learnerText,
      );
      applyCompletedGoals(session, bank, codeCompleted, {
        learnerGender: gender,
      });
      const closingTl =
        bank.closing?.tl?.trim() || 'Até logo!';
      const closingAr = bank.closing?.ar?.trim() || 'إلى اللقاء!';
      pushExchange(session, 'character', closingTl);
      emit({ type: 'bubble_ar', ar: closingAr, pt: closingTl });
      emit({
        type: 'question',
        id: 'scene.closing',
        tl: closingTl,
        kind: 'open',
        item_id: 'closing',
        audio_key: `free:${topic.id}:closing`,
      });
      const summary = buildExitSummary({
        goals: session.goals,
        defs: bank.goals,
        suggestedWords: session.suggested_words,
      });
      emit({
        type: 'coach',
        id: 'scene_done',
        eg: `خلصت ✓. ${summary.said.length ? `قلت: ${summary.said.slice(0, 8).join(' · ')}` : 'خلصت المكالمة.'}`,
        moment: 'summary',
      });
      session.status = 'done';
      session.phase = 'closing';
      session.pending_frame = null;
      return finish(true);
    }

    // v5: teach→try→talk via NOW line (no yellow coach / teaching_mode path).
    session.teaching_mode = false;
    session.teach_shown_for = null;

    // v5 rhythm: no turn-count escalation. Soft/plain nudge via NOW line only.
    const rhythmThread = activeTutorThread(session);
    let softNudge = false;
    let plainNudge = false;
    if (rhythmThread && learnerText) {
      const used = goalsUsedInMessage(
        learnerText,
        bank.goals,
        rhythmThread.goals,
      );
      if (used.length) {
        for (const id of used) recordCorrectUse(rhythmThread, id);
        recordOnPlan(rhythmThread);
        const next = currentRhythmGoal(rhythmThread);
        if (next) session.current_goal = next.id;
        if (isPlanDone(rhythmThread)) {
          eventLine = 'plan finished — celebrate briefly, then continue or offer 2 chips';
        }
      } else {
        const off = recordOffPlan(rhythmThread);
        const nk = nudgeKind(off);
        softNudge = nk === 'soft';
        plainNudge = nk === 'plain';
      }
    }

    if (learnerText) {
      const practised = consumeCoachPhraseOnLearnerTurn(
        session.coach_phrase,
        learnerText,
      );
      session.coach_phrase = practised.next;
      if (practised.eventLine) eventLine = practised.eventLine;
      session.off_topic_streak = 0;
      pushExchange(session, 'learner', learnerText);
      session.learner_lines = pushLearnerLine(
        session.learner_lines ?? [],
        learnerText,
      );
      const fact = extractFreeFact({
        learnerText,
        hints: [
          ...(session.pending_frame?.chips ?? []),
          ...session.suggested_words.slice(0, 8),
        ],
      });
      session.facts = pushFreeFact(session.facts, fact);
    }

    // Scenes: advance completed goals BEFORE prompt/model so ask_tl / fallback
    // target the next open goal (fixes off-by-one). Snapshot pre-advance
    // states so post-model look-ahead still uses ordered rules (not a weak
    // re-match of the same text against the new current goal).
    const sceneGoalsBeforeEarly = sceneMode
      ? session.goals.map((g) => ({ ...g }))
      : null;
    const sceneAppliedEarly =
      sceneMode && codeCompleted.length > 0
        ? [...codeCompleted]
        : ([] as string[]);
    if (sceneAppliedEarly.length) {
      applyCompletedGoals(session, bank, sceneAppliedEarly, {
        learnerGender: gender,
      });
    }

    const currentDef = bank.goals.find((g) => g.id === session.current_goal);
    const askLines = currentDef
      ? pickGoalAskLines(currentDef, gender)
      : null;
    // Prompt reacts to the goal just answered when we advanced; ask_tl is still
    // the next open goal's line (currentDef / askLines above).
    const nowLine = formatNowLine({
      thread: activeTutorThread(session),
      defs: bank.goals,
      softNudge,
      plainNudge,
    });

    const characterId = FREE_TALK_PERSONA_ID;
    const topicTitle =
      bank.title_tl?.trim() || topic.title_tl;
    const promptBuilt = buildTutorPrompt({
      personaJson: JSON.stringify(requirePersona(characterId)),
      topicTitle,
      place: session.scene?.place,
      facts: session.facts,
      eventLine,
      nowLine,
      lastExchanges: session.last_exchanges,
      learnerAnswer: learnerText || '(ready)',
      learnerGender: gender,
    });
    const { system, prompt } = tutorPromptPartsToMessages(promptBuilt);
    const rhythmNow = activeTutorThread(session);
    const curMove = rhythmNow ? currentRhythmGoal(rhythmNow)?.move : null;
    const isTalkTurn = Boolean(
      rhythmNow?.pending_talk_turn || curMove === 'talk',
    );
    const modelOut = await callTutorModel({
      model: input.model,
      system,
      prompt,
      emit,
      fallbackAsk: askLines,
      learnerAnswer: learnerText,
      parseMode:
        isTalkTurn || !session.topic_locked ? 'talk' : 'reaction',
    });
    metrics = { ...metrics, ...modelOut.metricsPartial };
    let replyPt = modelOut.pt;
    let replyAr = modelOut.ar;
    let replySegments: TutorSegment[] = modelOut.segments;
    let sceneGuard: SceneTurnGuard = 'accepted';
    const sceneRaws: string[] = [];

    // Scenes: reaction (model) + next open goal's ask_tl (file). Dropped
    // reaction → ask_tl alone. Goals already advanced above when completing.
    if (sceneMode && askLines?.tl?.trim()) {
      const askTl = askLines.tl.trim();
      const askAr = (askLines.ar || '').trim();
      const reactionPt = replyPt.trim();
      const reactionAr = replyAr.trim();

      const level = session.learner_level ?? 1;
      const extraAllowed = [
        ...(bank.required_items ?? []),
        ...(bank.new_items_tl ?? []),
        ...bank.goals.flatMap((g) => [
          ...(g.examples_tl ?? []),
          ...(g.keywords ?? []),
          ...(g.facts_tl ?? []),
          g.ask_tl ?? '',
          g.ask_tl_f ?? '',
        ]),
        ...session.suggested_words,
      ];

      if (reactionPt) {
        const numberAllowed = bank.goals.flatMap((g) => [
          ...(g.facts_tl ?? []),
          g.ask_tl ?? '',
          g.ask_tl_f ?? '',
          ...(g.examples_tl ?? []),
        ]);
        const levelGuard = checkReplyLevel({
          text: reactionPt,
          level,
          extraAllowed,
        });
        if (!levelGuard.ok) {
          // Outside scene words → drop reaction; ask_tl alone.
          replyPt = askTl;
          replyAr = askAr;
          sceneGuard = 'dropped_level';
          emit({ type: 'reaction_reset', text: replyPt });
        } else if (reactionInventedNumbers(reactionPt, numberAllowed)) {
          // Invented price/time → drop; ask_tl carries the file facts.
          replyPt = askTl;
          replyAr = askAr;
          sceneGuard = 'dropped_numbers';
          emit({ type: 'reaction_reset', text: replyPt });
        } else {
          const prevCharTl = session.last_exchanges
            .filter((e) => e.role === 'character')
            .at(-1)?.tl;
          const stripped = stripRepeatedOpener(prevCharTl, reactionPt);
          if (!stripped) {
            replyPt = askTl;
            replyAr = askAr;
            if (sceneGuard === 'accepted') sceneGuard = 'ask_only';
            emit({ type: 'reaction_reset', text: replyPt });
          } else {
            replyPt = `${stripped} ${askTl}`.trim();
            replyAr = [reactionAr, askAr].filter(Boolean).join(' ').trim();
            emit({ type: 'reaction_reset', text: replyPt });
            if (sceneGuard === 'accepted' || sceneGuard === 'ask_only') {
              sceneGuard = 'accepted';
            }
          }
        }
      } else {
        replyPt = askTl;
        replyAr = askAr;
        if (sceneGuard === 'accepted') sceneGuard = 'ask_only';
        emit({ type: 'reaction_reset', text: replyPt });
      }
    } else {
      // Free-talk goals: v4 V6 level guard on model replies only.
      const authoredAskTl = askLines?.tl?.trim() || '';
      const authoredClosingTl = bank.closing?.tl?.trim() || '';
      const isAuthoredLine =
        (authoredAskTl &&
          (replyPt.trim() === authoredAskTl ||
            replyPt.trim().endsWith(authoredAskTl))) ||
        (authoredClosingTl && replyPt.includes(authoredClosingTl));
      if (!isAuthoredLine) {
        const level = session.learner_level ?? 1;
        const extraAllowed = [
          ...(bank.required_items ?? []),
          ...(bank.new_items_tl ?? []),
          ...bank.goals.flatMap((g) => [
            ...(g.examples_tl ?? []),
            ...(g.keywords ?? []),
            ...(g.facts_tl ?? []),
            g.ask_tl ?? '',
            g.ask_tl_f ?? '',
            g.teach?.tl ?? '',
            g.teach?.tl_f ?? '',
          ]),
          ...session.suggested_words,
        ];
        const egFromSegments = replySegments
          .filter((s) => s.type === 'eg')
          .map((s) => s.text)
          .join(' ');
        let levelGuard = checkReplyLevel({
          text: replyPt,
          level,
          extraAllowed,
          mode: 'free',
          egText: egFromSegments || replyAr,
        });
        if (!levelGuard.ok && replyPt.trim()) {
          const regenSystem = `${system}\n\nLEVEL GUARD: gloss or drop these unglossed words (max 3 unglossed): ${levelGuard.offLevel.join(', ')}. Or add معناها؟ / an Egyptian gloss in the same reply.`;
          const regen = await callTutorModel({
            model: input.model,
            system: regenSystem,
            prompt,
            emit,
            fallbackAsk: askLines,
            learnerAnswer: learnerText,
          });
          metrics = { ...metrics, ...regen.metricsPartial };
          replyPt = regen.pt;
          replyAr = regen.ar;
          replySegments = regen.segments;
          const eg2 = replySegments
            .filter((s) => s.type === 'eg')
            .map((s) => s.text)
            .join(' ');
          levelGuard = checkReplyLevel({
            text: replyPt,
            level,
            extraAllowed,
            mode: 'free',
            egText: eg2 || replyAr,
          });
          if (!levelGuard.ok) {
            const fb = askLines?.tl?.trim() || currentDefEarly?.ask_tl || '';
            if (fb) {
              replyPt = `Ah, ok! ${fb}`;
              replyAr = askLines?.ar || currentDefEarly?.ask_ar || replyAr;
              replySegments = [{ type: 'tl', text: replyPt }];
              emit({ type: 'reaction_reset', text: replyPt });
            }
          }
        }

        // v5 V7: anti-robot opener / stock / praise checks (per PT segment).
        if (replyPt.trim()) {
          const lastCharReplies = session.last_exchanges
            .filter((e) => e.role === 'character')
            .slice(-3)
            .map((e) => e.tl);
          const prevPraise = lastCharReplies.length
            ? replyHasPraise(lastCharReplies[lastCharReplies.length - 1]!)
            : false;
          const felt = await applyHumanFeel({
            replyPt,
            lastCharacterReplies: lastCharReplies,
            prevHadPraise: prevPraise,
            regenerate: async (reason) => {
              const regen = await callTutorModel({
                model: input.model,
                system: `${system}\n\nHUMAN FEEL: ${reason}`,
                prompt,
                emit,
                fallbackAsk: askLines,
                learnerAnswer: learnerText,
              });
              metrics = { ...metrics, ...regen.metricsPartial };
              replyAr = regen.ar || replyAr;
              replySegments = regen.segments;
              return regen.pt;
            },
          });
          if (felt.text !== replyPt.trim()) {
            replyPt = felt.text;
            // Keep EG segments; replace last TL segment or append.
            const egOnly = replySegments.filter((s) => s.type === 'eg');
            replySegments = [
              ...egOnly,
              ...(replyPt ? [{ type: 'tl' as const, text: replyPt }] : []),
            ];
            emit({ type: 'reaction_reset', text: replyPt });
          }
        }
      }
    }

    if (learnerText) {
      acceptedFromModel.push(
        ...acceptModelReportedGoals(
          learnerText,
          modelOut.reported_goal_ids,
          openDefs,
        ),
      );
    }
    let completedIds = sceneMode
      ? [...acceptedFromModel]
      : [...new Set([...codeCompleted, ...acceptedFromModel])];
    // Teaching: never complete a non-current goal out of bank order.
    if (session.teaching_mode && session.current_goal) {
      completedIds = completedIds.filter((id) => id === session.current_goal);
    }
    applyCompletedGoals(session, bank, completedIds, {
      learnerGender: gender,
    });

    // Scene: farewell / all goals done → closing + end; no refill / free flow.
    if (sceneMode) {
      const farewellCompleted = [...sceneAppliedEarly, ...completedIds].some(
        (id) => bank.goals.find((g) => g.id === id)?.farewell,
      );
      const allDone =
        session.goals.length > 0 &&
        session.goals.every((g) => g.status !== 'open');
      if (farewellCompleted || allDone) {
        const closingTl = bank.closing?.tl?.trim() || 'Até logo!';
        const closingAr = bank.closing?.ar?.trim() || 'إلى اللقاء!';
        pushExchange(session, 'character', closingTl);
        emit({ type: 'bubble_ar', ar: closingAr, pt: closingTl });
        emit({
          type: 'question',
          id: 'scene.closing',
          tl: closingTl,
          kind: 'open',
          item_id: 'closing',
          audio_key: `free:${topic.id}:closing`,
        });
        const summary = buildExitSummary({
          goals: session.goals,
          defs: bank.goals,
          suggestedWords: session.suggested_words,
        });
        emit({
          type: 'coach',
          id: 'scene_done',
          eg: `خلصت ✓. ${summary.said.length ? `قلت: ${summary.said.slice(0, 8).join(' · ')}` : 'خلصت المكالمة.'}`,
          moment: 'summary',
        });
        session.status = 'done';
        session.phase = 'closing';
        session.pending_frame = null;
        return finish(true);
      }
    }

    // v4: core goals done → note + move to extended (no auto next-topic).
    if (
      !sceneMode &&
      session.goal_tier === 'core' &&
      allTierDone(session.goals, bank.goals, 'core')
    ) {
      const coachId = 'core_goals_done';
      if (session.coach_recent_ids.at(-1) !== coachId) {
        session.coach_recent_ids = [
          ...session.coach_recent_ids,
          coachId,
        ].slice(-8);
        emit({
          type: 'coach',
          id: coachId,
          eg: CORE_DONE_COACH_EG,
          moment: 'summary',
        });
      }
      session.goal_tier = 'extended';
      const nextExt = bank.goals.find(
        (g) =>
          (g.tier === 'extended') &&
          session.goals.some((s) => s.id === g.id && s.status === 'open'),
      );
      if (nextExt) {
        session.current_goal = nextExt.id;
        session.turns_on_goal = 0;
      } else {
        session.goal_tier = 'free';
      }
    }

    // All goals done → coach note + weak refill; no authored closing (only on خلّص/كفاية).
    if (
      !sceneMode &&
      session.goals.length > 0 &&
      session.goals.every((g) => g.status !== 'open')
    ) {
      const coachId = 'goals_done';
      if (session.coach_recent_ids.at(-1) !== coachId) {
        session.coach_recent_ids = [
          ...session.coach_recent_ids,
          coachId,
        ].slice(-8);
        emit({
          type: 'coach',
          id: coachId,
          eg: GOALS_DONE_COACH_EG,
          moment: 'summary',
        });
      }
      session.goal_tier = 'free';
      const weak =
        session.suggested_words.length > 0
          ? session.suggested_words
          : await loadSuggestedSurfacesForUser(session.user_id, 8);
      const refill = refillSessionGoals({
        existingStates: session.goals,
        existingDefs: bank.goals,
        weakSurfaces: weak.length
          ? weak
          : ['esquerda', 'ao lado de', 'em frente'],
        topicSlug: topic.id,
      });
      if (refill.newGoals.length) {
        session.goals = refill.states;
        session.current_goal = refill.current_goal;
        session.turns_on_goal = 0;
        bank.goals.push(...refill.newGoals);
        const next = refill.newGoals.find((g) => g.id === refill.current_goal);
        if (next) {
          session.pending_frame = {
            tl: next.help.frame_tl,
            eg: next.help.eg,
            chips: [...next.help.chips],
          };
          session.pending_question = {
            id: next.id,
            kind: 'open',
            item_id: next.id,
          };
        }
      }
    }

    if (replyPt) {
      pushExchange(session, 'character', replyPt);
      if (learnerText) {
        const pair = maybeRecastPair(learnerText, replyPt);
        if (pair) {
          session.recasts = [...(session.recasts ?? []), pair].slice(-8);
        }
      }
      // v5: pending point on the active thread (for side-thread return).
      if (/[?؟]/.test(replyPt) || session.pending_frame?.tl) {
        setThreadPendingPoint(session, {
          tl: session.pending_frame?.tl?.trim() || replyPt,
          eg: session.pending_frame?.eg,
          goal_id: session.current_goal,
        });
      }
    }

    // Free tutor (§3.3): stitch code-owned plan beat onto reaction.
    if (!sceneMode && session.topic_locked && bank) {
      const thr = activeTutorThread(session);
      if (thr?.pending_talk_turn) {
        clearPendingTalkTurn(thr);
        // Talk turn only — no plan append this turn.
      } else {
        const curG = thr ? currentRhythmGoal(thr) : null;
        const curDef =
          (curG && bank.goals.find((g) => g.id === curG.id)) ||
          bank.goals.find((g) => g.id === session.current_goal);
        const tryHit =
          Boolean(learnerText) &&
          curDef &&
          messageCompletesGoal(learnerText, curDef);
        let planSegs: TutorSegment[] = [];
        if (curDef && curG?.move === 'try' && !tryHit) {
          planSegs = segmentsForTryOnly(curDef);
        } else if (curDef && (curG?.move === 'teach' || tryHit)) {
          const nextId = tryHit
            ? currentRhythmGoal(thr!)?.id
            : curDef.id;
          const nextDef =
            (nextId && bank.goals.find((g) => g.id === nextId)) || curDef;
          if (nextDef) {
            planSegs =
              nextDef.id === curDef.id && curG?.move === 'try' && tryHit
                ? segmentsForTeachTry(
                    bank.goals.find(
                      (g) => g.id === currentRhythmGoal(thr!)?.id,
                    ) ?? nextDef,
                  )
                : curG?.move === 'teach' || tryHit
                  ? segmentsForTeachTry(nextDef)
                  : segmentsForTryOnly(curDef);
          }
          if (tryHit && thr && nextDef && nextDef.id !== curDef.id) {
            afterTeachShown(thr, nextDef.id);
            session.pending_frame = pendingFrameFromGoal(nextDef);
          }
        }
        if (planSegs.length) {
          replySegments = stitchReactionAndPlan(replySegments, planSegs);
          replyPt = ptFromSegments(replySegments) || replyPt;
          const egJoined = egFromSegments(replySegments);
          if (egJoined) {
            /* keep replyAr as model AR for reaction */
          }
          emit({ type: 'reaction_reset', text: replyPt });
        }
      }
    }

    const lineId = session.current_goal ?? `${topic.id}.goal`;
    if (!replySegments.length && replyPt) {
      replySegments = [{ type: 'tl', text: replyPt }];
    }
    const askForQuestion =
      replySegments.filter((s) => s.type === 'tl').at(-1)?.text?.trim() ||
      replyPt;
    emit({
      type: 'bubble_ar',
      ar: replyAr || '',
      pt: replyPt,
      segments: replySegments,
    });
    emit({
      type: 'question',
      id: lineId,
      tl: askForQuestion,
      kind: 'open',
      item_id: lineId,
      audio_key: `free:${topic.id}:${lineId}`,
      ...(modelOut.unknownWords.length
        ? { unknown_words: modelOut.unknownWords }
        : {}),
    });
    if (session.pending_frame) {
      emit({
        type: 'free_frame',
        tl: session.pending_frame.tl,
        eg: session.pending_frame.eg,
        chips: session.pending_frame.chips,
      });
    }
    return finish(true);
  }

  // —— Unlocked fallback: ask for a topic (no open-mode / thread path) ——
  {
    const level = session.learner_level ?? 1;
    emitTopicReask({ kind: 'chips', level });
    return finish(true);
  }
}

