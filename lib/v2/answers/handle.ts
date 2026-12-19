import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import type { Item } from '@/lib/v2/content/items';
import {
  getLatestLessonPack,
  getPublishedLesson,
} from '@/lib/v2/content/getPublishedLesson';

/** Published pack when present, else newest draft — same rule as lesson pages. */
async function getLessonForPractice(day: number, targetLang = 'pt-PT') {
  return (
    (await getPublishedLesson(day)) ??
    (await getLatestLessonPack(day, targetLang))
  );
}
import type { Skill } from '@/lib/v2/content/lesson';
import {
  V2AnswerIdempotencyModel,
  V2ErrorModel,
  V2ItemStateModel,
} from '@/lib/v2/mongo/models';
import { getPublishedPack } from '@/lib/v2/generation/pack/save';
import {
  createItemState,
  localDateString,
  type ItemState,
  type ProgressError,
} from '@/lib/v2/progress';
import { applyStageEvidence } from '@/lib/v2/progress/stages';
import {
  evaluateAnswer,
  type AnswerVerdict,
  type EvaluateContext,
} from './evaluate';
import { evaluateBeat, type BeatEvaluateResult } from './evaluateBeat';
import { withIdempotency } from './idempotency';
import {
  parseAnswerPayload,
  type AnswerPayload,
  type BeatAnswerPayload,
  type MicroClipFinishPayload,
  type MicroClipSaveLinePayload,
  type ChatMistakePayload,
  type SceneMistakePayload,
} from './payload';
import {
  bumpBeatAttempt,
  completePracticeSession,
  getOrCreatePracticeSession,
  recordSkillResult,
} from './practiceSession';
import { processSceneMistake } from './sceneMistake';
import { recordAnswerLog } from './log';
import { stageMoveFrom } from '@/lib/v2/progress/stages';
import { V2UserDeckModel } from '@/lib/v2/mongo/models';

export type { AnswerVerdict };

export type BeatAnswerBody = BeatEvaluateResult & {
  session_id: string;
  skill_counts?: Record<string, { correct: number; total: number }>;
  duplicate?: boolean;
};

export type SceneMistakeBody = {
  ok: true;
  error_id: string;
  count: number;
  classified: number;
  duplicate?: boolean;
};

function docToState(doc: Record<string, unknown>): ItemState {
  const card = (doc.card ?? {}) as Record<string, unknown>;
  const levels = (doc.levels ?? {}) as Record<string, number>;
  return {
    user_id: String(doc.user_id),
    item_id: String(doc.item_id),
    target_lang: String(doc.target_lang ?? 'pt-PT'),
    introducedDay: Number(doc.introducedDay ?? 1),
    usedCorrectlyIn: Array.isArray(doc.usedCorrectlyIn)
      ? (doc.usedCorrectlyIn as string[])
      : [],
    levels: {
      heard: levels.heard ?? 0,
      understood: levels.understood ?? 0,
      said: levels.said ?? 0,
      used: levels.used ?? 0,
    },
    skills: (doc.skills as ItemState['skills']) ?? {},
    card: {
      interval: Number(card.interval ?? 0),
      dueAt: card.dueAt
        ? new Date(card.dueAt as string | Date).toISOString()
        : null,
      masteryLevel:
        card.masteryLevel === 'mastered' ? 'mastered' : 'learning',
      consecutiveCorrect: Number(card.consecutiveCorrect ?? 0),
      face: String(card.face ?? 'recognize'),
      knowCheckDueAt: card.knowCheckDueAt
        ? new Date(card.knowCheckDueAt as string | Date).toISOString()
        : null,
    },
    lastImplicitReviewLocalDate:
      (doc.lastImplicitReviewLocalDate as string | null) ?? null,
    lastCardReviewLocalDate:
      (doc.lastCardReviewLocalDate as string | null) ?? null,
    weakToolIds: Array.isArray(doc.weakToolIds)
      ? (doc.weakToolIds as string[])
      : [],
    stage: ([1, 2, 3, 4].includes(Number(doc.stage))
      ? Number(doc.stage)
      : 1) as 1 | 2 | 3 | 4,
    stage_at: (doc.stage_at as string | null) ?? null,
    stage_answer_id: (doc.stage_answer_id as string | null) ?? null,
    first_recognition_at: (doc.first_recognition_at as string | null) ?? null,
    first_recall_at: (doc.first_recall_at as string | null) ?? null,
  };
}

async function loadItemState(
  userId: string,
  itemId: string,
): Promise<ItemState | null> {
  const doc = await V2ItemStateModel()
    .findOne({ user_id: userId, item_id: itemId })
    .lean();
  if (!doc) return null;
  return docToState(doc as unknown as Record<string, unknown>);
}

async function saveItemState(state: ItemState): Promise<void> {
  await V2ItemStateModel().findOneAndUpdate(
    { user_id: state.user_id, item_id: state.item_id },
    {
      $set: {
        target_lang: state.target_lang,
        introducedDay: state.introducedDay,
        usedCorrectlyIn: state.usedCorrectlyIn,
        levels: state.levels,
        skills: state.skills,
        card: {
          interval: state.card.interval,
          dueAt: state.card.dueAt ? new Date(state.card.dueAt) : null,
          masteryLevel: state.card.masteryLevel,
          consecutiveCorrect: state.card.consecutiveCorrect,
          face: state.card.face,
          knowCheckDueAt: state.card.knowCheckDueAt
            ? new Date(state.card.knowCheckDueAt)
            : null,
        },
        lastImplicitReviewLocalDate: state.lastImplicitReviewLocalDate,
        lastCardReviewLocalDate: state.lastCardReviewLocalDate ?? null,
        last_sentence_index: state.last_sentence_index ?? null,
        card_review_count: state.card_review_count ?? 0,
        weakToolIds: state.weakToolIds,
        stage: state.stage ?? 1,
        stage_at: state.stage_at ?? null,
        stage_answer_id: state.stage_answer_id ?? null,
        first_recognition_at: state.first_recognition_at ?? null,
        first_recall_at: state.first_recall_at ?? null,
        ...(state.opt_in_card ? { opt_in_card: true } : {}),
      },
    },
    { upsert: true },
  );
}

async function appendErrors(
  errors: ProgressError[],
  opts?: { learnerDay?: number; localDate?: string },
): Promise<string[]> {
  if (!errors.length) return [];
  const inserted = await V2ErrorModel().insertMany(
    errors.map((e) => ({
      user_id: e.user_id,
      item_id: e.item_id,
      tool_id: e.tool_id,
      skill: e.skill,
      category: e.category,
      scope: e.scope,
      wrong: e.wrong,
      right: e.right,
      at: new Date(e.at),
    })),
  );
  const ids = inserted.map((doc) => String(doc._id));
  try {
    const { enqueueClassifyError } = await import(
      '@/lib/v2/progress/classify/enqueue'
    );
    const { learnerCurrentDay } = await import(
      '@/lib/v2/progress/learnerDay'
    );
    for (let i = 0; i < inserted.length; i++) {
      const doc = inserted[i]!;
      const e = errors[i]!;
      const learnerDay =
        opts?.learnerDay ?? (await learnerCurrentDay(e.user_id));
      enqueueClassifyError({
        errorId: String(doc._id),
        userId: e.user_id,
        learnerDay,
        localDate: opts?.localDate ?? new Date().toISOString().slice(0, 10),
        wrong: e.wrong,
        right: e.right,
        isBrazilian: e.scope === 'brazilian',
        itemIds: e.item_id ? [e.item_id] : [],
        questionKey: e.tool_id,
      });
    }
  } catch {
    // Classification is best-effort.
  }
  return ids;
}

async function buildContext(
  payload: AnswerPayload,
  userId: string,
  tz: string,
): Promise<EvaluateContext> {
  const localDate = localDateString(new Date(), tz);

  if (payload.kind === 'card_review') {
    const ctx: EvaluateContext = {
      user_id: userId,
      localDate,
      answerId: payload.answer_id,
      items: [],
      grammarFocusId: null,
    };
    ctx.itemState = await loadItemState(userId, payload.item_id);
    if (!ctx.itemState) {
      ctx.introducedDay = payload.day;
      ctx.itemState = createItemState({
        user_id: userId,
        item_id: payload.item_id,
        introducedDay: payload.day,
      });
      ctx.itemState.opt_in_card = true;
    }
    if (payload.sentence_index === 0 || payload.sentence_index === 1) {
      ctx.shown_sentence_index = payload.sentence_index;
    }
    // Intensive ladder if the item sits in an active intensive official deck (20 §2.3b).
    try {
      const { V2OfficialDeckModel } = await import('@/lib/v2/mongo/models');
      const {
        isIntensiveActive,
        intensiveStepsFromEnv,
      } = await import('@/lib/v2/progress/intensiveLadder');
      const intensiveDeck = await V2OfficialDeckModel()
        .findOne({
          status: 'published',
          ladder: 'intensive',
          item_ids: payload.item_id,
        })
        .select({ ladder: 1, intensive_until: 1 })
        .lean();
      if (isIntensiveActive(intensiveDeck)) {
        ctx.intensiveActive = true;
        ctx.intensiveSteps = intensiveStepsFromEnv();
      }
    } catch {
      // best-effort
    }
    return ctx;
  }

  const published = await getLessonForPractice(payload.day);
  const items: Item[] = published?.pack.items ?? [];
  const grammarFocusId =
    (published?.pack.lesson as { grammar_focus?: string } | undefined)
      ?.grammar_focus ?? null;

  const ctx: EvaluateContext = {
    user_id: userId,
    localDate,
    answerId: payload.answer_id,
    items,
    grammarFocusId,
  };

  if (payload.kind === 'page_ask' && published) {
    const page = published.pack.pages.find((p) => p.id === payload.page_id);
    const step = page?.steps?.[payload.step_index];
    if (step?.kind === 'ask') {
      const opt = step.ask.options[payload.option_index];
      ctx.pageAskCorrect = Boolean(opt?.correct);
      ctx.pageToolId = page?.tool_id ?? null;
    }
  }

  if (payload.kind === 'page_quiz' && published) {
    const q = published.pack.questions.find((x) => x.id === payload.question_id);
    if (q) {
      ctx.pageQuizSkill = q.skill as Skill;
      ctx.pageQuizItemIds = q.tests;
      const opts = Array.isArray(q.options) ? q.options : [];
      const chosen = opts[payload.option_index] as
        | { correct?: boolean }
        | undefined;
      if (chosen && typeof chosen.correct === 'boolean') {
        ctx.pageQuizCorrect = chosen.correct;
      } else if (typeof q.answer === 'number') {
        ctx.pageQuizCorrect = q.answer === payload.option_index;
      } else if (Array.isArray(q.answer)) {
        // Tile / build_sentence: client sends 1 = correct order, 0 = wrong.
        ctx.pageQuizCorrect = payload.option_index === 1;
      } else {
        ctx.pageQuizCorrect = false;
      }
    }
  }

  const itemId =
    payload.kind === 'open' ||
    payload.kind === 'closed' ||
    payload.kind === 'convo'
      ? payload.item_id
      : ctx.pageQuizItemIds?.[0] ?? ctx.pageAskItemId;

  if (itemId) {
    ctx.itemState = await loadItemState(userId, itemId);
    if (!ctx.itemState) {
      ctx.introducedDay = payload.day;
      ctx.itemState = createItemState({
        user_id: userId,
        item_id: itemId,
        introducedDay: payload.day,
      });
    }
    const recent = await V2ErrorModel()
      .find({
        user_id: userId,
        tool_id: { $exists: true },
        source: { $ne: 'roleplay' },
      })
      .sort({ at: -1 })
      .limit(10)
      .lean();
    ctx.recentErrors = recent.map((r) => ({
      user_id: userId,
      item_id: r.item_id ?? undefined,
      tool_id: r.tool_id ?? undefined,
      skill: (r.skill as Skill | undefined) ?? undefined,
      category: r.category as ProgressError['category'],
      scope: r.scope,
      wrong: r.wrong,
      right: r.right,
      at: new Date(r.at).toISOString(),
    }));
  }

  return ctx;
}

async function handleBeat(
  payload: BeatAnswerPayload,
  userId: string,
  tz: string,
): Promise<BeatAnswerBody> {
  const localDate = localDateString(new Date(), tz);
  const pack = await getPublishedPack(payload.day);
  if (!pack) {
    throw Object.assign(new Error('pack_not_found'), { status: 404 });
  }
  const beat = pack.data.beats.find((b) => b.id === payload.beat_id);
  if (!beat) {
    throw Object.assign(new Error('beat_not_found'), { status: 400 });
  }

  const lesson = await getLessonForPractice(payload.day);
  const items = lesson?.pack.items ?? [];

  const session = await getOrCreatePracticeSession({
    userId,
    day: payload.day,
    sessionId: payload.session_id,
    localDate,
    tz,
  });

  const priorAttempts = session.beat_attempts[payload.beat_id] ?? 0;
  const hadPriorError = priorAttempts >= 1;
  const attempt = await bumpBeatAttempt(session.id, payload.beat_id);

  const itemStates = new Map<string, ItemState>();
  const ids = [...new Set([...beat.prompt_ids, ...beat.expected_ids])];
  for (const id of ids) {
    const st = await loadItemState(userId, id);
    if (st) itemStates.set(id, st);
  }

  const recent = await V2ErrorModel()
    .find({
      user_id: userId,
      tool_id: { $exists: true },
      source: { $ne: 'roleplay' },
    })
    .sort({ at: -1 })
    .limit(10)
    .lean();

  const beatIndex = pack.data.beats.findIndex((b) => b.id === payload.beat_id);
  const nextBeat = pack.data.beats[beatIndex + 1];

  const result = await evaluateBeat(payload, {
    user_id: userId,
    localDate,
    beat,
    items,
    attempt,
    hadPriorError,
    itemStates,
    recentErrors: recent.map((r) => ({
      user_id: userId,
      item_id: r.item_id ?? undefined,
      tool_id: r.tool_id ?? undefined,
      skill: (r.skill as Skill | undefined) ?? undefined,
      category: r.category as ProgressError['category'],
      scope: r.scope,
      wrong: r.wrong,
      right: r.right,
      at: new Date(r.at).toISOString(),
    })),
    character_name: pack.data.character.name_tl,
    character_role: pack.data.character.role_eg,
    next_beat_id: nextBeat?.id ?? null,
    grammarFocusId:
      (lesson?.pack.lesson as { grammar_focus?: string } | undefined)
        ?.grammar_focus ?? null,
  });

  for (const st of result.item_states) {
    await saveItemState(st);
  }
  let errorIds: string[] = [];
  if (result.errors.length) {
    errorIds = await appendErrors(result.errors, {
      learnerDay: payload.day,
      localDate,
    });
  }

  let skill_counts = session.skill_counts;
  if (result.advance) {
    skill_counts = await recordSkillResult(
      session.id,
      result.skill,
      result.correct,
    );
    if (!result.next_beat_id) {
      await completePracticeSession(session.id);
    }
  }

  try {
    await recordAnswerLog({
      payload,
      user_id: userId,
      local_date: localDate,
      verdict: result.correct ? 'correct' : 'wrong',
      attempt,
      first_try: attempt === 1,
      error_id: errorIds[0],
      time_ms: payload.time_ms,
      session_id: session.id,
    });
  } catch {
    // Answer log is best-effort relative to grading.
  }

  return {
    ...result,
    session_id: session.id,
    skill_counts,
  };
}

export type MicroClipAnswerBody = {
  ok: true;
  kind: 'micro_clip_finish' | 'micro_clip_save_line';
  clip_id: string;
  marked_seen?: string[];
  item_count?: number;
  item_id?: string;
  duplicate?: boolean;
};

export type ChatMistakeBody = {
  ok: true;
  kind: 'chat_mistake';
  error_id: string;
};

export type HandleAnswerResult =
  | { status: 400 | 401 | 403 | 404 | 503; error: string }
  | {
      status: 200;
      body:
        | AnswerVerdict
        | BeatAnswerBody
        | SceneMistakeBody
        | ChatMistakeBody
        | MicroClipAnswerBody;
    };

async function handleSceneMistake(
  payload: SceneMistakePayload,
  userId: string,
  tz: string,
  opts?: {
    now?: Date;
    store?: import('./sceneMistake').SceneErrorStore;
    enqueue?: import('./sceneMistake').SceneMistakeEnqueue;
  },
): Promise<SceneMistakeBody> {
  const localDate = localDateString(opts?.now ?? new Date(), tz);
  const result = await processSceneMistake({
    userId,
    payload,
    localDate,
    now: opts?.now,
    store: opts?.store,
    enqueue: opts?.enqueue,
  });
  try {
    await recordAnswerLog({
      payload,
      user_id: userId,
      local_date: localDate,
      verdict: 'wrong',
      first_try: payload.first_try ?? true,
      error_id: result.errorId,
      time_ms: payload.time_ms,
      session_id: payload.session_id,
    });
  } catch {
    // Answer log is best-effort relative to grading.
  }
  return {
    ok: true,
    error_id: result.errorId,
    count: result.count,
    classified: result.classifiedIds.length,
  };
}

async function ensureDeckMembership(
  userId: string,
  deckId: string,
  itemIds: string[],
): Promise<void> {
  if (!deckId || itemIds.length === 0) return;
  await V2UserDeckModel().updateOne(
    { user_id: userId, deck_id: deckId },
    {
      $setOnInsert: {
        user_id: userId,
        deck_id: deckId,
        deck_kind: 'official',
        added_at: new Date(),
        new_cards_by_day: {},
        ratings_by_day: {},
      },
    },
    { upsert: true },
  );
}

/** Strip custom:/official: prefix for v2_user_decks.deck_id. */
function bareDeckId(deckRef: string): string {
  if (deckRef.startsWith('custom:')) return deckRef.slice('custom:'.length);
  if (deckRef.startsWith('official:')) return deckRef.slice('official:'.length);
  return deckRef;
}

/**
 * After a deck card_review, bump ratings_by_day; at ≥threshold mark streak (12 §2.6 / 20 §2.5).
 */
export async function maybeMarkDeckSessionStreak(opts: {
  userId: string;
  localDate: string;
  timezone: string;
  deckId: string;
  threshold: number;
}): Promise<{ ratings: number; streak: boolean }> {
  const deck_id = bareDeckId(opts.deckId);
  if (!deck_id || deck_id.startsWith('day:')) {
    return { ratings: 0, streak: false };
  }
  const key = `ratings_by_day.${opts.localDate}`;
  const updated = await V2UserDeckModel().findOneAndUpdate(
    { user_id: opts.userId, deck_id },
    {
      $setOnInsert: {
        user_id: opts.userId,
        deck_id,
        deck_kind: 'official',
        added_at: new Date(),
        new_cards_by_day: {},
      },
      $inc: { [key]: 1 },
    },
    { upsert: true, new: true },
  );
  const ratings = Number(
    (updated?.ratings_by_day as Record<string, number> | undefined)?.[
      opts.localDate
    ] ?? 0,
  );
  if (ratings < opts.threshold) {
    return { ratings, streak: false };
  }
  const { V2ActivityDayModel } = await import('@/lib/v2/mongo/models');
  await V2ActivityDayModel().updateOne(
    { user_id: opts.userId, local_date: opts.localDate },
    {
      $set: { counts_for_streak: true },
      $setOnInsert: {
        user_id: opts.userId,
        local_date: opts.localDate,
        cards_rated: 0,
        questions_answered: 0,
      },
      $inc: { cards_rated: 0 },
    },
    { upsert: true },
  );
  const { onStreakActivity } = await import('@/lib/v2/progress/streak/apply');
  await onStreakActivity({
    userId: opts.userId,
    localDate: opts.localDate,
    timezone: opts.timezone,
  });
  return { ratings, streak: true };
}

async function markItemsSeenOnce(
  userId: string,
  itemIds: string[],
  localDate: string,
  answerId: string,
  introducedDay: number,
): Promise<string[]> {
  const marked: string[] = [];
  for (const itemId of itemIds) {
    let state = await loadItemState(userId, itemId);
    if (!state) {
      state = createItemState({
        user_id: userId,
        item_id: itemId,
        introducedDay,
      });
      state.opt_in_card = true;
    }
    const before = state.stage ?? 1;
    state = applyStageEvidence(state, {
      kind: 'seen',
      localDate,
      answerId,
    });
    await saveItemState(state);
    if ((state.stage ?? 1) >= 1 && before <= 1) {
      marked.push(itemId);
    }
  }
  return marked;
}

async function handleMicroClipFinish(
  payload: MicroClipFinishPayload,
  userId: string,
  tz: string,
): Promise<MicroClipAnswerBody> {
  const localDate = localDateString(new Date(), tz);
  const marked = await markItemsSeenOnce(
    userId,
    payload.item_ids,
    localDate,
    payload.answer_id,
    payload.day || 1,
  );
  if (payload.deck_id) {
    await ensureDeckMembership(userId, payload.deck_id, payload.item_ids);
  }
  try {
    await recordAnswerLog({
      payload,
      user_id: userId,
      local_date: localDate,
      verdict: 'correct',
      first_try: true,
    });
  } catch {
    /* best-effort */
  }
  return {
    ok: true,
    kind: 'micro_clip_finish',
    clip_id: payload.clip_id,
    marked_seen: marked,
    item_count: payload.item_ids.length,
  };
}

async function handleMicroClipSaveLine(
  payload: MicroClipSaveLinePayload,
  userId: string,
  tz: string,
): Promise<MicroClipAnswerBody> {
  const localDate = localDateString(new Date(), tz);
  await markItemsSeenOnce(
    userId,
    [payload.item_id],
    localDate,
    payload.answer_id,
    payload.day || 1,
  );
  if (payload.deck_id) {
    await ensureDeckMembership(userId, payload.deck_id, [payload.item_id]);
  }
  return {
    ok: true,
    kind: 'micro_clip_save_line',
    clip_id: payload.clip_id,
    item_id: payload.item_id,
  };
}

async function handleChatMistake(
  payload: ChatMistakePayload,
  userId: string,
  tz: string,
): Promise<HandleAnswerResult> {
  const at = new Date();
  const created = await V2ErrorModel().create({
    user_id: userId,
    tool_id: payload.tool_id?.trim() || 'chat_free',
    skill: 'speaking',
    category: payload.category,
    scope: payload.scope,
    wrong: payload.wrong,
    right: payload.right,
    at,
    source: payload.source === 'nour_session' ? 'nour_session' : 'free_chat',
    learner_tl: payload.learner_tl,
    corrected_tl: payload.corrected_tl,
  });
  const localDate = localDateString(at, tz);
  await recordAnswerLog({
    payload,
    user_id: userId,
    local_date: localDate,
    verdict: 'wrong',
    first_try: true,
    attempt: 1,
    hint_used: false,
    error_id: String(created._id),
    session_id: payload.session_id,
  });
  return {
    status: 200,
    body: { ok: true, kind: 'chat_mistake', error_id: String(created._id) },
  };
}

export async function handleAnswerRequest(
  body: unknown,
  opts?: {
    timeZone?: string;
    /** Test overrides for scene_mistake. */
    userId?: string;
    now?: Date;
    sceneStore?: import('./sceneMistake').SceneErrorStore;
    sceneEnqueue?: import('./sceneMistake').SceneMistakeEnqueue;
  },
): Promise<HandleAnswerResult> {
  const payload = parseAnswerPayload(body);
  if (!payload) {
    return { status: 400, error: 'invalid' };
  }
  if (payload.kind !== 'scene_mistake' && !mongoConfigured()) {
    return { status: 503, error: 'MongoDB not configured' };
  }
  if (
    payload.kind === 'scene_mistake' &&
    !opts?.sceneStore &&
    !mongoConfigured()
  ) {
    return { status: 503, error: 'MongoDB not configured' };
  }
  const userId = opts?.userId ?? (await getCurrentV2UserId());
  if (!userId) {
    return { status: 401, error: 'unauthorized' };
  }

  if (payload.kind !== 'scene_mistake' || !opts?.sceneStore) {
    await connectMongo();
  }
  const tz = opts?.timeZone ?? 'UTC';

  if (payload.kind === 'chat_mistake') {
    return handleChatMistake(payload, userId, tz);
  }

  if (payload.kind === 'scene_mistake') {
    const store = {
      async get(id: string) {
        const doc = await V2AnswerIdempotencyModel()
          .findOne({ answer_id: id, user_id: userId })
          .lean();
        if (!doc) return undefined;
        return doc.verdict as SceneMistakeBody;
      },
      async set(id: string, verdict: SceneMistakeBody) {
        if (opts?.sceneStore) {
          // In-memory tests: skip idempotency persistence.
          void id;
          void verdict;
          return;
        }
        await V2AnswerIdempotencyModel().create({
          answer_id: id,
          user_id: userId,
          verdict,
        });
      },
    };
    try {
      if (opts?.sceneStore) {
        const bodyOut = await handleSceneMistake(payload, userId, tz, {
          now: opts.now,
          store: opts.sceneStore,
          enqueue: opts.sceneEnqueue,
        });
        return { status: 200, body: bodyOut };
      }
      const verdict = await withIdempotency(
        payload.answer_id,
        store,
        async () =>
          handleSceneMistake(payload, userId, tz, {
            now: opts?.now,
            enqueue: opts?.sceneEnqueue,
          }),
      );
      return { status: 200, body: verdict };
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code: number }).code === 11000
      ) {
        const existing = await store.get(payload.answer_id);
        if (existing) {
          return { status: 200, body: { ...existing, duplicate: true } };
        }
      }
      throw err;
    }
  }

  if (
    payload.kind === 'micro_clip_finish' ||
    payload.kind === 'micro_clip_save_line'
  ) {
    const store = {
      async get(id: string) {
        const doc = await V2AnswerIdempotencyModel()
          .findOne({ answer_id: id, user_id: userId })
          .lean();
        if (!doc) return undefined;
        return doc.verdict as MicroClipAnswerBody;
      },
      async set(id: string, verdict: MicroClipAnswerBody) {
        await V2AnswerIdempotencyModel().create({
          answer_id: id,
          user_id: userId,
          verdict,
        });
      },
    };
    const verdict = await withIdempotency(payload.answer_id, store, async () => {
      if (payload.kind === 'micro_clip_finish') {
        return handleMicroClipFinish(payload, userId, tz);
      }
      return handleMicroClipSaveLine(payload, userId, tz);
    });
    return { status: 200, body: verdict };
  }

  if (payload.kind === 'beat') {
    const store = {
      async get(id: string) {
        const doc = await V2AnswerIdempotencyModel()
          .findOne({ answer_id: id, user_id: userId })
          .lean();
        if (!doc) return undefined;
        return doc.verdict as BeatAnswerBody;
      },
      async set(id: string, verdict: BeatAnswerBody) {
        await V2AnswerIdempotencyModel().create({
          answer_id: id,
          user_id: userId,
          verdict,
        });
      },
    };
    try {
      const verdict = await withIdempotency(
        payload.answer_id,
        store,
        async () => handleBeat(payload, userId, tz),
      );
      return { status: 200, body: verdict };
    } catch (err) {
      if (err && typeof err === 'object' && 'status' in err) {
        const status = (err as { status: number }).status;
        if (status === 404 || status === 400) {
          return {
            status: status as 400 | 404,
            error: err instanceof Error ? err.message : 'error',
          };
        }
      }
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code: number }).code === 11000
      ) {
        const existing = await store.get(payload.answer_id);
        if (existing) {
          return { status: 200, body: { ...existing, duplicate: true } };
        }
      }
      throw err;
    }
  }

  const store = {
    async get(id: string) {
      const doc = await V2AnswerIdempotencyModel()
        .findOne({ answer_id: id, user_id: userId })
        .lean();
      if (!doc) return undefined;
      return doc.verdict as AnswerVerdict;
    },
    async set(id: string, verdict: AnswerVerdict) {
      await V2AnswerIdempotencyModel().create({
        answer_id: id,
        user_id: userId,
        verdict,
      });
    },
  };

  try {
    const verdict = await withIdempotency(payload.answer_id, store, async () => {
      const ctx = await buildContext(payload, userId, tz);
      const beforeState = ctx.itemState;
      const beforeStage = beforeState?.stage;
      const result = await evaluateAnswer(payload, ctx);
      if (!result.duplicate && result.item_state && !result.not_attempt) {
        await saveItemState(result.item_state);
        if (result.item_state.stage !== beforeStage) {
          try {
            const { invalidateMeSummary } = await import(
              '@/lib/v2/progress/summary'
            );
            invalidateMeSummary(userId);
          } catch {
            // cache invalidation is best-effort
          }
        }
        if (
          payload.kind === 'card_review' &&
          result.deck_session_streak?.deck_id
        ) {
          try {
            await maybeMarkDeckSessionStreak({
              userId,
              localDate: ctx.localDate,
              timezone: tz,
              deckId: result.deck_session_streak.deck_id,
              threshold: result.deck_session_streak.threshold,
            });
          } catch {
            // streak is best-effort
          }
        }
        if (payload.kind === 'card_review') {
          try {
            const {
              maybeCompleteDailyReviewSlot,
              parseStoredDailyReview,
            } = await import('@/lib/v2/practice/dailyReviewStore');
            const { V2CardDeckModel } = await import('@/lib/v2/mongo/models');
            const deckDoc = await V2CardDeckModel()
              .findOne({ user_id: userId, local_date: ctx.localDate })
              .select({ daily_review: 1 })
              .lean();
            const stored = parseStoredDailyReview(
              (deckDoc as { daily_review?: unknown } | null)?.daily_review,
            );
            const slot =
              stored?.morning_status !== 'done' ? 'morning' : 'evening';
            const fin = await maybeCompleteDailyReviewSlot({
              user_id: userId,
              local_date: ctx.localDate,
              slot,
              timeZone: tz,
            });
            if (fin.completed) {
              const { onStreakActivity } = await import(
                '@/lib/v2/progress/streak/apply'
              );
              await onStreakActivity({
                userId,
                localDate: ctx.localDate,
                timezone: tz,
              });
              try {
                const { invalidateMeSummary } = await import(
                  '@/lib/v2/progress/summary'
                );
                invalidateMeSummary(userId);
              } catch {
                // cache best-effort
              }
            }
          } catch {
            // daily review completion is best-effort
          }
        }
      }
      let errorIds: string[] = [];
      if (!result.duplicate && !result.not_attempt && result.errors.length) {
        errorIds = await appendErrors(result.errors, {
          learnerDay: payload.day,
          localDate: ctx.localDate,
        });
      }
      if (!result.duplicate && !result.not_attempt) {
        const move = stageMoveFrom(
          beforeState,
          result.item_state,
          payload.answer_id,
        );
        try {
          await recordAnswerLog({
            payload,
            user_id: userId,
            local_date: ctx.localDate,
            verdict: result.verdict,
            first_try: payload.first_try ?? true,
            hint_used:
              payload.kind === 'card_review' ? payload.hint === true : false,
            error_id: errorIds[0],
            time_ms: payload.time_ms,
            session_id:
              'session_id' in payload && typeof payload.session_id === 'string'
                ? payload.session_id
                : undefined,
            stage_moves: move
              ? [
                  {
                    item_id: move.item_id,
                    from: move.from,
                    to: move.to,
                    answer_id: payload.answer_id,
                  },
                ]
              : [],
            score: result.score,
            score_errors: result.score_errors,
            corrected_tl: result.corrected_tl,
            input_mode:
              'input_mode' in payload &&
              (payload.input_mode === 'spoken' ||
                payload.input_mode === 'typed')
                ? payload.input_mode
                : undefined,
          });
        } catch {
          // Answer log is best-effort relative to grading.
        }
      }
      return result;
    });
    return { status: 200, body: verdict };
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code: number }).code === 11000
    ) {
      const existing = await store.get(payload.answer_id);
      if (existing) {
        return { status: 200, body: { ...existing, duplicate: true } };
      }
    }
    throw err;
  }
}
