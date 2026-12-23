import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import {
  brazilianRegenNote,
  findBrazilianLeak,
} from '@/lib/v2/text/portugueseGuards';
import {
  acceptedStringsForGender,
  advanceLesson,
  advanceRepeat,
  appendChatMessages,
  buildLearnerLine,
  buildLessonTrailerMessage,
  chatDayKey,
  chatTeachDailyCap,
  continueAfterChat,
  countTeachTurnsToday,
  currentTask,
  defaultBankTopicId,
  dialectRegenNote,
  encodeChatSse,
  dropGarbageLines,
  extractLastExplained,
  filterNonTeachReply,
  findNonEgyptianDialect,
  buildBlockRollGuidedLines,
  buildTeachStartGuidedLines,
  genderFromLearnerLine,
  generateChatLessonPlan,
  pickBlockFiller,
  pickOptionalWhyLine,
  getChatSession,
  isLessonContinueCue,
  isExplanationTurn,
  priorTurnWasExplanation,
  isMostlyArabicScript,
  setLastExplained,
  stripArabicInsidePt,
  isNewLessonRequest,
  JUDGE_TIMEOUT_MS,
  judgeLessonAnswer,
  kickPrefetchNextPlan,
  LEAVE_CHIPS,
  loadNourSystemPrompt,
  buildReviewBlock,
  loadLessonBank,
  matchBankTopic,
  mergeTaughtItems,
  nearestBankTopic,
  newLessonState,
  pauseLesson,
  planFromBank,
  resumeLesson,
  setChatLesson,
  createMeaningStreamer,
  streamChatTurn,
  stripCorrectTurnPortuguese,
  stripLessonReplyNoise,
  stripTaskTags,
  stripPtTransliteration,
  writeLessonMiss,
  type AdvanceResult,
  type ChatLessonPlan,
  type ChatLessonState,
  type ChatStreamEvent,
  type ChatTurnMetrics,
} from '@/lib/v2/chat';

export const runtime = 'nodejs';
export const maxDuration = 60;

const PREPARING_MS = 3000;

const QUIT_HIDDEN_NOTE =
  "(App note — not the learner's words: they ended the lesson with «خلّصنا الدرس». Reply as normal free chat. Do not recap the lesson or offer another task.)\n\nAddress the learner in Egyptian with their gender from the learner line: a man is إنت / قول / عايز, a woman is إنتي / قولي / عايزة.";

function pausedChatHiddenNote(
  gender: ReturnType<typeof genderFromLearnerLine>,
): string {
  const addr =
    gender === 'female'
      ? 'Address the learner as a woman: إنتي / قولي / عايزة. Never إنت / قول / عايز.'
      : 'Address the learner as a man: إنت / قول / عايز. Never إنتي / قولي / عايزة.';
  return (
    "(App note — not the learner's words: they left the lesson to chat freely. Reply as a friend. Do not bring them back to the lesson or show a task.)\n\n" +
    addr
  );
}

const QUIT_PHRASE_RE =
  /^(خلاص|كفاية|مش عايز|عايز أدردش|خلّصنا|خلصنا)\b/i;

const CONTINUE_ASK_NOTE =
  "(App note — not the learner's words: they said continue, but there is no next lesson block ready. In Egyptian, briefly ask what they want to learn next. Do not invent a task card or start teaching Portuguese yet.)";

const BANK_NEAR_NOTE =
  'مش لاقية درس مطابق بالظبط — نبدأ بحاجة قريبة من اللي طلبته.';

async function resolveTeachPlan(opts: {
  learnerText: string;
  teachModelOverride?: string | null;
  emit: (e: ChatStreamEvent) => void;
}): Promise<{
  plan: ChatLessonPlan | null;
  bankTopicId: string | null;
  blockIndex: number;
  plannerMs: number;
  plannerRejects: string[];
  bankNearNote: string | null;
  askWhatToLearn: boolean;
}> {
  const matched = await matchBankTopic(opts.learnerText);
  if (matched) {
    const plan = planFromBank(matched.topicId, 0);
    if (plan) {
      return {
        plan,
        bankTopicId: matched.topicId,
        blockIndex: 0,
        plannerMs: 0,
        plannerRejects: [],
        bankNearNote: null,
        askWhatToLearn: false,
      };
    }
  }

  opts.emit({ type: 'status', message: 'Nour بتحضّر الدرس…' });
  const planned = await generateChatLessonPlan({
    learnerText: opts.learnerText,
    modelOverride: opts.teachModelOverride,
  });
  if (planned.plan) {
    return {
      plan: planned.plan,
      bankTopicId: null,
      blockIndex: 0,
      plannerMs: planned.ms,
      plannerRejects: planned.rejects,
      bankNearNote: null,
      askWhatToLearn: false,
    };
  }

  const nearId = await nearestBankTopic(opts.learnerText);
  if (nearId) {
    const plan = planFromBank(nearId, 0);
    if (plan) {
      return {
        plan,
        bankTopicId: nearId,
        blockIndex: 0,
        plannerMs: planned.ms,
        plannerRejects: planned.rejects,
        bankNearNote: BANK_NEAR_NOTE,
        askWhatToLearn: false,
      };
    }
  }

  // Named topic must never become «عايز تتعلم إيه؟» — start a default bank topic.
  const fallbackId = defaultBankTopicId();
  if (fallbackId) {
    const plan = planFromBank(fallbackId, 0);
    if (plan) {
      return {
        plan,
        bankTopicId: fallbackId,
        blockIndex: 0,
        plannerMs: planned.ms,
        plannerRejects: planned.rejects,
        bankNearNote: BANK_NEAR_NOTE,
        askWhatToLearn: false,
      };
    }
  }

  return {
    plan: null,
    bankTopicId: null,
    blockIndex: 0,
    plannerMs: planned.ms,
    plannerRejects: planned.rejects,
    bankNearNote: null,
    // Still false: caller had a named topic; never attach CONTINUE_ASK_NOTE.
    askWhatToLearn: false,
  };
}

function lessonMetricsSlice(
  lesson: ChatLessonState,
  extra?: Partial<ChatTurnMetrics['lesson']>,
  learnerGender?: ReturnType<typeof genderFromLearnerLine>,
): ChatTurnMetrics['lesson'] {
  const task = currentTask(lesson);
  return {
    status: lesson.status,
    step: lesson.step,
    topic_eg: lesson.plan.topic_eg,
    task_index: lesson.task_index,
    attempts: lesson.attempts,
    task_eg: lesson.repeat ? null : task?.eg ?? null,
    accepted_tl: task
      ? acceptedStringsForGender(task.accepted_tl, learnerGender)
      : [],
    verdict: lesson.last_verdict,
    verdict_source: lesson.last_verdict_source,
    block_index: lesson.block_index,
    repeat: lesson.repeat
      ? {
          target_tl: lesson.repeat.target_tl,
          attempts: lesson.repeat.attempts,
          original: lesson.repeat.original,
          changes: lesson.repeat.changes,
        }
      : null,
    ...extra,
  };
}

async function rollToNextBlock(opts: {
  lesson: ChatLessonState;
  advance: AdvanceResult;
  emit: (e: ChatStreamEvent) => void;
  /** Acceptance: skip planner and use this plan for the next block. */
  pinnedNextPlan?: ChatLessonPlan | null;
  modelOverride?: string | null;
}): Promise<{
  lesson: ChatLessonState;
  advance: AdvanceResult;
  plannerMs: number | null;
  plannerPlan: ChatLessonPlan | null;
  plannerRejects: string[];
  isBlockRoll: boolean;
}> {
  const completedPlan = opts.advance.completedPlan ?? opts.lesson.plan;
  const taught = mergeTaughtItems(
    opts.lesson.taught_items,
    completedPlan.items,
  );
  let nextPlan: ChatLessonPlan | null =
    opts.pinnedNextPlan ?? opts.lesson.pending_next_plan;
  let plannerMs: number | null = null;
  let plannerRejects: string[] = [];

  const nextBlockIndex = (opts.lesson.block_index ?? 0) + 1;
  let bankTopicId = opts.lesson.bank_topic_id ?? null;
  // Recover bank id if mongoose stripped it — match topic_eg.
  if (!bankTopicId) {
    bankTopicId =
      loadLessonBank().find((t) => t.topic_eg === completedPlan.topic_eg)?.id ??
      null;
  }

  if (!nextPlan && bankTopicId) {
    nextPlan = planFromBank(bankTopicId, nextBlockIndex);
    if (nextPlan) plannerMs = 0;
  }

  if (!nextPlan) {
    opts.emit({ type: 'status', message: 'Nour بتحضّر الدرس…' });
    const planned = await generateChatLessonPlan({
      topicEg: completedPlan.topic_eg,
      taughtItems: taught,
      learnerText: completedPlan.topic_eg,
      modelOverride: opts.modelOverride,
    });
    plannerMs = planned.ms;
    plannerRejects = planned.rejects;
    nextPlan = planned.plan;
    if (nextPlan) bankTopicId = null;
  } else if (plannerMs == null) {
    plannerMs = 0;
  }

  // Past last bank block + planner fail → review block from topic tasks
  if (!nextPlan && bankTopicId) {
    nextPlan = buildReviewBlock(bankTopicId, taught);
    if (nextPlan) {
      plannerRejects = [...plannerRejects, 'review_block'];
      if (plannerMs == null) plannerMs = 0;
    }
  }

  if (!nextPlan) {
    // Stay on finished block — never plan-less teach
    return {
      lesson: {
        ...opts.lesson,
        pending_next_plan: null,
        taught_items: taught,
      },
      advance: opts.advance,
      plannerMs,
      plannerPlan: null,
      plannerRejects,
      isBlockRoll: false,
    };
  }

  const lesson = newLessonState(nextPlan, {
    taught_items: taught,
    block_index: nextBlockIndex,
    bank_topic_id: bankTopicId,
  });
  // Preserve last verdict from the completing turn for the trailer
  lesson.last_verdict = opts.lesson.last_verdict;
  lesson.last_verdict_source = opts.lesson.last_verdict_source;

  return {
    lesson,
    advance: {
      ...opts.advance,
      needsNextBlock: true,
      includeRecap: true,
      completedPlan,
      lesson,
    },
    plannerMs,
    plannerPlan: nextPlan,
    plannerRejects,
    isBlockRoll: true,
  };
}

/**
 * One streamed free-chat turn (SSE plain-text deltas).
 * Body: { session_id, text, quit_lesson?, continue_lesson?, pause_lesson?, resume_lesson?, … }
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return Response.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return Response.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const user = await getCurrentV2User();
  if (user) {
    const { aiConsentMissingResponse } = await import('@/lib/v2/auth/aiConsent');
    const consentBlock = aiConsentMissingResponse(user);
    if (consentBlock) return consentBlock;
  }
  if (!user?.id) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    session_id?: string;
    text?: string;
    quit_lesson?: boolean;
    continue_lesson?: boolean;
    pause_lesson?: boolean;
    resume_lesson?: boolean;
    /** Custom mode: open bank lesson teach+task1 (after start with bank_topic_id). */
    open_lesson?: boolean;
    chat_model?: string;
    teach_model?: string;
    /** Acceptance: force lesson reaction SKU (planner still Max). */
    lesson_reaction_model?: string;
    /** Acceptance only: skip planner for first block. */
    pinned_lesson_plan?: ChatLessonPlan;
    /** Acceptance only: next block without planner. */
    pinned_next_plan?: ChatLessonPlan;
  } | null;

  const sessionId = body?.session_id?.trim();
  const text = body?.text?.trim() ?? '';
  const chipAction =
    body?.quit_lesson ||
    body?.continue_lesson ||
    body?.pause_lesson ||
    body?.resume_lesson ||
    body?.open_lesson;
  if (!sessionId) {
    return Response.json({ error: 'session_id required' }, { status: 400 });
  }
  if (!text && !chipAction) {
    return Response.json({ error: 'text required' }, { status: 400 });
  }

  const allowModelOverride = process.env.NODE_ENV !== 'production';
  const chatModelOverride = allowModelOverride
    ? body?.chat_model?.trim() || null
    : null;
  const teachModelOverride = allowModelOverride
    ? body?.teach_model?.trim() || null
    : null;
  // Explicit acceptance override only — do not inherit teach_model (Max).
  const lessonReactionOverride = allowModelOverride
    ? body?.lesson_reaction_model?.trim() || null
    : null;
  const pinnedLessonPlan =
    allowModelOverride && body?.pinned_lesson_plan
      ? body.pinned_lesson_plan
      : null;
  const pinnedNextPlan =
    allowModelOverride && body?.pinned_next_plan
      ? body.pinned_next_plan
      : null;

  const session = await getChatSession(sessionId, user.id);
  if (!session || session.status !== 'open') {
    return Response.json({ error: 'session not found' }, { status: 404 });
  }

  const { guardPaidCall, recordUsageSuccess } = await import(
    '@/lib/v2/usage/counters'
  );
  const usageGate = await guardPaidCall(user, req, 'chat_turns');
  if (usageGate.blocked) return usageGate.blocked;
  const usageUser = usageGate.user;
  const dayKey = chatDayKey();
  const teachUsed = await countTeachTurnsToday(user.id, dayKey);
  const teachCap = chatTeachDailyCap();
  const teachCapHit = teachUsed >= teachCap;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatStreamEvent) => {
        controller.enqueue(encoder.encode(encodeChatSse(event)));
      };
      const meanings = createMeaningStreamer(emit);
      try {
        const at = new Date().toISOString();
        const [system, learnerLine] = await Promise.all([
          Promise.resolve(loadNourSystemPrompt()),
          buildLearnerLine(user),
        ]);
        const learnerGender = genderFromLearnerLine(learnerLine);
        const chatMode = session.mode === 'custom' ? 'custom' : 'free';
        const customMode = chatMode === 'custom';

        let lesson = customMode ? (session.lesson ?? null) : null;
        // Free talk §0: never run the lesson engine (clear stray lesson state).
        if (!customMode && session.lesson) {
          await setChatLesson(sessionId, user.id, null);
        }
        // Normalize missing fields (keep paused as paused)
        if (lesson) {
          if (lesson.repeat === undefined) {
            lesson = { ...lesson, repeat: null };
          }
          if (!Array.isArray(lesson.taught_items)) {
            lesson = { ...lesson, taught_items: [] };
          }
          if (lesson.block_index == null) {
            lesson = { ...lesson, block_index: 0 };
          }
          if (lesson.pending_next_plan === undefined) {
            lesson = { ...lesson, pending_next_plan: null };
          }
          if (typeof lesson.chat_away_streak !== 'number') {
            lesson = { ...lesson, chat_away_streak: 0 };
          }
        }

        const learnerText =
          text ||
          (body?.quit_lesson
            ? 'خلّصنا الدرس'
            : body?.continue_lesson
              ? 'نكمل الدرس'
              : body?.pause_lesson
                ? 'ندردش عادي'
                : body?.resume_lesson
                  ? 'كمّل الدرس'
                  : body?.open_lesson
                    ? lesson?.plan.topic_eg
                      ? `علّمني ${lesson.plan.topic_eg}`
                      : 'يلا نبدأ'
                    : '');
        const history = [
          ...session.messages,
          { role: 'user' as const, text: learnerText, at },
        ];

        let plannerMs: number | null = null;
        let plannerPlan: ChatLessonPlan | null = null;
        let plannerRejects: string[] = [];
        let judgeMs: number | null = null;
        let isTeachStart = false;
        let isBlockRoll = false;
        let advance = null as AdvanceResult | null;
        let quitFreeChat = false;
        let pausedFreeChat = false;
        let askWhatToLearn = false;
        let bankNearNote: string | null = null;
        let lastBankTopicId = session.last_bank_topic_id ?? null;
        let lastBankBlockIndex =
          typeof session.last_bank_block_index === 'number'
            ? session.last_bank_block_index
            : null;

        // Bank card open: teach items + task1 without judging.
        if (
          customMode &&
          body?.open_lesson &&
          lesson?.status === 'active'
        ) {
          isTeachStart = true;
          plannerMs = 0;
        }

        // Quit chip — always free-chat (even if lesson already cleared)
        if (customMode && body?.quit_lesson) {
          if (lesson?.status === 'active' || lesson?.status === 'paused') {
            if (lesson.bank_topic_id) {
              lastBankTopicId = lesson.bank_topic_id;
              lastBankBlockIndex = lesson.block_index ?? 0;
            }
            await setChatLesson(sessionId, user.id, null, {
              last_bank_topic_id: lastBankTopicId,
              last_bank_block_index: lastBankBlockIndex,
            });
          }
          lesson = null;
          quitFreeChat = true;
        }

        const newLessonRequest =
          customMode && isNewLessonRequest(learnerText);

        // Paused lesson: resume chip / continue cue, replace on new topic, else free chat
        if (customMode && !quitFreeChat && lesson?.status === 'paused') {
          if (body?.resume_lesson || isLessonContinueCue(learnerText)) {
            advance = resumeLesson(lesson);
            lesson = advance.lesson;
            plannerMs = 0;
            await setChatLesson(sessionId, user.id, lesson);
          } else if (newLessonRequest) {
            const resolved = await resolveTeachPlan({
              learnerText,
              teachModelOverride,
              emit,
            });
            plannerMs = resolved.plannerMs;
            plannerRejects = resolved.plannerRejects;
            plannerPlan = resolved.plan;
            bankNearNote = resolved.bankNearNote;
            if (resolved.plan) {
              lesson = newLessonState(resolved.plan, {
                block_index: resolved.blockIndex,
                bank_topic_id: resolved.bankTopicId,
              });
              lesson.last_verdict = 'new_lesson';
              lesson.last_verdict_source = 'code';
              isTeachStart = true;
              advance = null;
              await setChatLesson(sessionId, user.id, lesson);
            } else {
              pausedFreeChat = true;
            }
          } else {
            pausedFreeChat = true;
          }
        }

        // Active lesson chip actions before judge
        if (
          customMode &&
          !quitFreeChat &&
          !pausedFreeChat &&
          lesson?.status === 'active' &&
          lesson.task_index >= 0 &&
          !isTeachStart
        ) {
          if (body?.pause_lesson) {
            advance = pauseLesson(lesson);
            lesson = advance.lesson;
            await setChatLesson(sessionId, user.id, lesson);
            pausedFreeChat = true;
          } else if (body?.continue_lesson) {
            advance = continueAfterChat(lesson);
            lesson = advance.lesson;
            await setChatLesson(sessionId, user.id, lesson);
          }
        }

        const continueCue =
          customMode &&
          !quitFreeChat &&
          !pausedFreeChat &&
          !lesson &&
          isLessonContinueCue(learnerText);

        // «نكمل» with no active lesson → next bank block or ask
        if (continueCue) {
          const nextIdx =
            typeof lastBankBlockIndex === 'number'
              ? lastBankBlockIndex + 1
              : null;
          const nextPlan =
            lastBankTopicId && nextIdx != null
              ? planFromBank(lastBankTopicId, nextIdx)
              : null;
          if (nextPlan && lastBankTopicId && nextIdx != null) {
            lesson = newLessonState(nextPlan, {
              block_index: nextIdx,
              bank_topic_id: lastBankTopicId,
            });
            isTeachStart = true;
            plannerMs = 0;
            await setChatLesson(sessionId, user.id, lesson);
          } else {
            askWhatToLearn = true;
          }
        }

        // Active lesson → repeat gate or judge
        if (
          customMode &&
          lesson?.status === 'active' &&
          lesson.task_index >= 0 &&
          !isTeachStart &&
          !pausedFreeChat &&
          !advance?.continueAfterChat &&
          !advance?.resumed &&
          !body?.pause_lesson &&
          !body?.continue_lesson
        ) {
          if (lesson.repeat) {
            if (QUIT_PHRASE_RE.test(learnerText.trim())) {
              advance = advanceLesson(lesson, {
                verdict: 'quit',
                source: 'code',
              }, learnerText);
            } else if (newLessonRequest) {
              advance = advanceLesson(lesson, {
                verdict: 'new_lesson',
                source: 'code',
              }, learnerText);
            } else {
              advance = advanceRepeat(lesson, learnerText);
            }
            lesson = advance.lesson;
          } else if (QUIT_PHRASE_RE.test(learnerText.trim())) {
            advance = advanceLesson(lesson, {
              verdict: 'quit',
              source: 'code',
            }, learnerText);
            lesson = advance.lesson;
          } else if (newLessonRequest) {
            advance = advanceLesson(lesson, {
              verdict: 'new_lesson',
              source: 'code',
            }, learnerText);
            lesson = advance.lesson;
          } else if (isLessonContinueCue(learnerText)) {
            advance = advanceLesson(
              lesson,
              {
                verdict: 'off_task',
                source: 'code',
                note: 'continue_cue',
                off_task_reason: 'continue',
              },
              learnerText,
            );
            lesson = advance.lesson;
          } else {
            const task = currentTask(lesson);
            if (task) {
              const judge = await judgeLessonAnswer({
                lesson,
                task,
                learnerText,
                learnerGender,
              });
              judgeMs = judge.judge_ms ?? null;
              advance = advanceLesson(
                lesson,
                judge,
                learnerText,
                learnerGender,
              );
              lesson = advance.lesson;
            }
          }

          if (advance?.missType && advance.giveAnswerTl) {
            await writeLessonMiss({
              userId: user.id,
              sessionId,
              day: 1,
              learnerText,
              givenAnswer: advance.giveAnswerTl,
              missType: advance.missType,
            });
          }

          if (advance?.justPaused) {
            await setChatLesson(sessionId, user.id, lesson);
            pausedFreeChat = true;
          } else if (advance?.startNewLesson) {
            const resolved = await resolveTeachPlan({
              learnerText,
              teachModelOverride,
              emit,
            });
            plannerMs = resolved.plannerMs;
            plannerRejects = resolved.plannerRejects;
            plannerPlan = resolved.plan;
            bankNearNote = resolved.bankNearNote;
            if (resolved.plan) {
              lesson = newLessonState(resolved.plan, {
                block_index: resolved.blockIndex,
                bank_topic_id: resolved.bankTopicId,
              });
              lesson.last_verdict = 'new_lesson';
              lesson.last_verdict_source =
                advance.lesson.last_verdict_source ?? 'code';
              isTeachStart = true;
              advance = null;
              await setChatLesson(sessionId, user.id, lesson);
            } else {
              // Keep prior lesson — never plan-less teach
              await setChatLesson(sessionId, user.id, advance.lesson);
              lesson = advance.lesson;
              advance = null;
            }
          } else if (advance?.freeChat) {
            if (advance.lesson.bank_topic_id) {
              lastBankTopicId = advance.lesson.bank_topic_id;
              lastBankBlockIndex = advance.lesson.block_index ?? 0;
            }
            await setChatLesson(sessionId, user.id, null, {
              last_bank_topic_id: lastBankTopicId,
              last_bank_block_index: lastBankBlockIndex,
            });
            lesson = null;
            quitFreeChat = true;
            advance = null;
          } else if (advance?.needsNextBlock) {
            // Prefer pinned next, else stash it as pending before roll
            if (pinnedNextPlan && lesson && !lesson.pending_next_plan) {
              lesson = { ...lesson, pending_next_plan: pinnedNextPlan };
            }
            const rolled = await rollToNextBlock({
              lesson: lesson!,
              advance,
              emit,
              pinnedNextPlan,
              modelOverride: teachModelOverride,
            });
            lesson = rolled.lesson;
            advance = rolled.advance;
            isBlockRoll = rolled.isBlockRoll;
            if (rolled.plannerMs != null) plannerMs = rolled.plannerMs;
            if (rolled.plannerPlan) plannerPlan = rolled.plannerPlan;
            if (rolled.plannerRejects.length) {
              plannerRejects = rolled.plannerRejects;
            }
            await setChatLesson(sessionId, user.id, lesson);
          } else if (lesson) {
            // Prefetch: use pinned next plan when provided (no planner call)
            if (
              lesson.step === 'task3' &&
              !lesson.repeat &&
              pinnedNextPlan &&
              !lesson.pending_next_plan
            ) {
              lesson = { ...lesson, pending_next_plan: pinnedNextPlan };
            }
            await setChatLesson(sessionId, user.id, lesson);
            if (
              lesson.step === 'task3' &&
              !lesson.repeat &&
              !lesson.pending_next_plan
            ) {
              kickPrefetchNextPlan({
                sessionId,
                userId: user.id,
                lesson,
              });
            }
          }
        }

        // Custom mode only: no lesson + «علّمني…» → bank / live planner / nearest / ask
        // (§0: free talk never starts a lesson; meaning questions stay chat.)
        if (
          customMode &&
          !lesson &&
          !quitFreeChat &&
          !continueCue &&
          (newLessonRequest || pinnedLessonPlan)
        ) {
          if (pinnedLessonPlan) {
            lesson = newLessonState(pinnedLessonPlan);
            if (pinnedNextPlan) {
              lesson = { ...lesson, pending_next_plan: pinnedNextPlan };
            }
            isTeachStart = true;
            plannerMs = 0;
            await setChatLesson(sessionId, user.id, lesson);
          } else {
            const preparingTimer = setTimeout(() => {
              emit({ type: 'status', message: 'Nour بتحضّر الدرس…' });
            }, PREPARING_MS);
            const resolved = await resolveTeachPlan({
              learnerText,
              teachModelOverride,
              emit,
            });
            clearTimeout(preparingTimer);
            plannerMs = resolved.plannerMs;
            plannerRejects = resolved.plannerRejects;
            plannerPlan = resolved.plan;
            bankNearNote = resolved.bankNearNote;
            askWhatToLearn = resolved.askWhatToLearn;
            if (resolved.plan) {
              lesson = newLessonState(resolved.plan, {
                block_index: resolved.blockIndex,
                bank_topic_id: resolved.bankTopicId,
              });
              isTeachStart = true;
              await setChatLesson(sessionId, user.id, lesson);
            }
          }
        }

        const inLesson =
          !quitFreeChat &&
          !pausedFreeChat &&
          lesson?.status === 'active' &&
          (isTeachStart ||
            isBlockRoll ||
            advance?.continueAfterChat ||
            advance?.resumed ||
            lesson.task_index >= 0);

        const trailerOverride =
          inLesson && lesson
            ? buildLessonTrailerMessage({
                lesson,
                advance,
                isTeachStart,
                isBlockRoll,
                completedPlan: advance?.completedPlan ?? null,
                learnerText,
                bankNearNote,
                learnerGender,
                offTaskReason: advance?.offTaskReason ?? null,
              })
            : null;

        const effectiveTrailer = quitFreeChat
          ? QUIT_HIDDEN_NOTE
          : askWhatToLearn
            ? CONTINUE_ASK_NOTE
            : pausedFreeChat
              ? pausedChatHiddenNote(learnerGender)
              : trailerOverride;

        const streamOpts = {
          system,
          learnerLine,
          messages: history,
          learnerText,
          sessionId,
          chatModelOverride,
          teachModelOverride: inLesson
            ? lessonReactionOverride
            : teachModelOverride,
          forceTeach: Boolean(inLesson) && !quitFreeChat,
          forceChat: Boolean(pausedFreeChat || quitFreeChat),
          // Free-talk explain over daily teach cap → chat SKU, keep explain prompt.
          preferChatSku: Boolean(!customMode && teachCapHit),
          freeTalkExplainRouting: !customMode,
          lastExplained: !customMode ? session.last_explained ?? null : null,
          trailerOverride: effectiveTrailer,
        };

        let { text: reply, metrics } = await streamChatTurn({
          ...streamOpts,
          onDelta: (chunk) => {
            emit({ type: 'delta', text: chunk });
            meanings.onDelta(chunk);
          },
        });

        let trimmed = stripPtTransliteration(reply).trim();
        if (!trimmed) {
          meanings.stop();
          emit({ type: 'error', message: 'empty_reply' });
          controller.close();
          return;
        }

        const badDialect = findNonEgyptianDialect(trimmed);
        if (badDialect.length) {
          const regen = await streamChatTurn({
            ...streamOpts,
            system: `${system}\n\n${dialectRegenNote(badDialect)}`,
          });
          const regenTrimmed = stripPtTransliteration(regen.text).trim();
          if (regenTrimmed) {
            trimmed = regenTrimmed;
            metrics = {
              ...regen.metrics,
              ttft_ms: metrics.ttft_ms,
              usd_estimate:
                (metrics.usd_estimate ?? 0) + (regen.metrics.usd_estimate ?? 0),
            };
          }
        }

        const brHit = findBrazilianLeak(trimmed);
        if (brHit) {
          const regen = await streamChatTurn({
            ...streamOpts,
            system: `${system}\n\n${brazilianRegenNote(brHit)}`,
          });
          const regenTrimmed = stripPtTransliteration(regen.text).trim();
          if (regenTrimmed) {
            trimmed = regenTrimmed;
            metrics = {
              ...regen.metrics,
              ttft_ms: metrics.ttft_ms,
              usd_estimate:
                (metrics.usd_estimate ?? 0) + (regen.metrics.usd_estimate ?? 0),
            };
          }
        }

        let teach = metrics.teach === true || Boolean(inLesson);
        const priorExplanation = priorTurnWasExplanation(
          // session messages only — history already includes current user turn
          history.slice(0, -1),
        );
        let explanation =
          !customMode &&
          (metrics.explanation === true ||
            isExplanationTurn(learnerText, { priorExplanation }));
        if (inLesson) {
          trimmed = stripTaskTags(stripLessonReplyNoise(trimmed));
          if (
            lesson?.last_verdict === 'correct' ||
            (advance?.lesson.last_verdict === 'correct' &&
              !advance.giveAnswer)
          ) {
            trimmed = stripCorrectTurnPortuguese(trimmed);
          }
          // Code-owned guided bubbles on teach start / block roll.
          if ((isTeachStart || isBlockRoll) && lesson?.plan.items?.length) {
            const why = pickOptionalWhyLine(trimmed);
            if (isBlockRoll) {
              const completed =
                advance?.completedPlan ?? null;
              trimmed = buildBlockRollGuidedLines({
                completedItems: completed?.items ?? lesson.taught_items ?? [],
                nextTopicEg: lesson.plan.topic_eg,
                nextTitleEg:
                  lesson.plan.title_eg?.trim() || lesson.plan.topic_eg,
                nextItems: lesson.plan.items,
                gender: learnerGender,
                whyLine: why,
                giveAnswerTl: advance?.giveAnswer
                  ? advance.giveAnswerTl
                  : null,
              });
            } else {
              trimmed = buildTeachStartGuidedLines({
                topicEg: lesson.plan.topic_eg,
                items: lesson.plan.items,
                bankNearNote,
                whyLine: why,
              });
            }
          }
        } else {
          // Free talk: always strip hallucinated tasks; filter only non-explain.
          const preFilter = stripArabicInsidePt(stripTaskTags(trimmed));
          const dropPureEg =
            !(teach || explanation) && !isMostlyArabicScript(learnerText);
          trimmed = filterNonTeachReply(preFilter, teach || explanation, {
            dropPureEg,
          });
          trimmed = dropGarbageLines(trimmed);
          // Chat filter emptied a non-empty draft → one explain re-run (Max).
          if (
            !teach &&
            !explanation &&
            !trimmed.trim() &&
            preFilter.trim()
          ) {
            const regen = await streamChatTurn({
              ...streamOpts,
              forceTeach: true,
              forceChat: false,
              preferChatSku: Boolean(teachCapHit),
              onDelta: (chunk) => {
                emit({ type: 'delta', text: chunk });
                meanings.onDelta(chunk);
              },
            });
            const regenTrimmed = stripArabicInsidePt(
              stripTaskTags(stripPtTransliteration(regen.text).trim()),
            );
            if (regenTrimmed) {
              trimmed = dropGarbageLines(regenTrimmed);
              teach = true;
              explanation = true;
              metrics = {
                ...regen.metrics,
                teach: true,
                explanation: true,
                ttft_ms: metrics.ttft_ms,
                usd_estimate:
                  (metrics.usd_estimate ?? 0) +
                  (regen.metrics.usd_estimate ?? 0),
              };
            }
          }
          if (!trimmed.trim()) {
            meanings.stop();
            emit({ type: 'error', message: 'empty_reply' });
            controller.close();
            return;
          }
        }

        // Task cards only from code lesson — never extractTask from model text.
        // First chat / pause turn: no task card. Leave chips only on first chat.
        const offerLeaveChips = Boolean(advance?.offerLeaveChips && inLesson);
        const showRepeat = Boolean(
          lesson?.repeat && inLesson && !offerLeaveChips,
        );
        const suppressTask =
          offerLeaveChips ||
          advance?.justPaused ||
          pausedFreeChat ||
          lesson?.status === 'paused';
        const cardEg =
          inLesson && lesson && !showRepeat && !suppressTask
            ? currentTask(lesson)?.eg ?? null
            : null;

        let blockComplete: {
          stage: number;
          filler_eg: string;
        } | null = null;
        if (isBlockRoll && lesson) {
          const used = session.used_filler_ids ?? [];
          const picked = pickBlockFiller({
            topicId: lesson.bank_topic_id ?? session.last_bank_topic_id,
            gender: learnerGender,
            usedIds: used,
          });
          if (picked) {
            blockComplete = {
              stage: lesson.block_index ?? 1,
              filler_eg: picked.eg,
            };
            void setChatLesson(sessionId, user.id, lesson, {
              used_filler_ids: [...used, picked.id],
            });
          }
        }

        const lessonSlice =
          lesson && (inLesson || lesson.status === 'paused' || advance?.justPaused)
            ? lessonMetricsSlice(
                lesson,
                {
                  task_eg: cardEg,
                  give_answer_tl: advance?.giveAnswerTl ?? null,
                  accepted_tl: currentTask(lesson)
                    ? acceptedStringsForGender(
                        currentTask(lesson)!.accepted_tl,
                        learnerGender,
                      )
                    : [],
                  trailer: inLesson ? effectiveTrailer : null,
                  repeat: showRepeat ? lesson.repeat : null,
                  fix: advance?.showFixCard ? advance.fixCard : null,
                  chips: offerLeaveChips ? LEAVE_CHIPS : null,
                  miss_type: advance?.missType ?? null,
                  chat_away_streak: lesson.chat_away_streak ?? 0,
                  block_complete: blockComplete,
                },
                learnerGender,
              )
            : quitFreeChat
              ? {
                  status: 'done' as const,
                  step: 'done' as const,
                  topic_eg: '',
                  task_index: -1,
                  attempts: 0,
                  task_eg: null,
                  accepted_tl: [] as string[],
                  trailer: effectiveTrailer,
                  repeat: null,
                  chips: null,
                }
              : undefined;

        metrics = {
          ...metrics,
          teach,
          explanation: Boolean(explanation),
          task: Boolean(cardEg) || showRepeat,
          learner_line: learnerLine,
          planner_ms: plannerMs,
          planner_plan: plannerPlan,
          planner_rejects: plannerRejects,
          judge_ms: judgeMs,
          judge_timeout_ms: judgeMs != null ? JUDGE_TIMEOUT_MS : null,
          lesson_paused: customMode && lesson?.status === 'paused',
          ...(customMode && lessonSlice ? { lesson: lessonSlice } : {}),
        };

        if (lesson?.status === 'done') {
          await setChatLesson(sessionId, user.id, null);
        }

        // Meanings for final reply (post-filter / guided rewrite + any leftover).
        meanings.enqueueReply(trimmed);
        await meanings.flush();

        const replyAt = new Date().toISOString();
        await appendChatMessages({
          sessionId,
          userId: user.id,
          messages: [
            { role: 'user', text: learnerText, at },
            { role: 'assistant', text: trimmed, at: replyAt },
          ],
          learnerDelta: 1,
          teachDelta: metrics.teach === true && !inLesson ? 1 : 0,
        });

        if (!customMode && explanation) {
          const nextLast = extractLastExplained(learnerText, trimmed);
          if (nextLast) {
            await setLastExplained(sessionId, user.id, nextLast);
          }
        }

        emit({
          type: 'done',
          reply: trimmed,
          metrics,
          session_id: sessionId,
        });
        await recordUsageSuccess(usageUser, 'chat_turns');
      } catch (err) {
        meanings.stop();
        console.error('[api/v2/chat/turn]', err);
        emit({
          type: 'error',
          message: err instanceof Error ? err.message : 'turn failed',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    },
  });
}
