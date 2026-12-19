import { gradeFreeTextDetailed } from '@/lib/v2/grader';
import { getV2ChatModel } from '@/lib/model';
import { shouldFireFreeTextCorrection } from '@/lib/v2/convo/correction/shouldFire';
import { isExplanationTurn } from '@/lib/v2/chat/teachRequest';
import { chatDayKey } from '@/lib/v2/chat/dailyCap';
import { learnerGenderFromUser } from '@/lib/v2/auth/session';
import type { V2User } from '@/lib/v2/auth/types';
import { buildLearnerLine } from '@/lib/v2/chat/prompt';
import { cardsForReply } from './cards';
import { buildEndSummary, closeLine, formatOpening } from './close';
import {
  sessionChatModelId,
  sessionCorrectModelId,
  sessionMaxTurns,
  sessionTeachModelId,
} from './env';
import {
  detectEvents,
  initialWordFacts,
  isClosePhrase,
  learnerTurnCount,
  noteHeard,
  noteStruggled,
  noteUsed,
  textContainsWord,
} from './facts';
import { filterSessionReply } from './filters';
import { buildSessionModelInput } from './prompt';
import { streamSessionTurn, type SessionStreamResult } from './stream';
import {
  getNourSession,
  newSessionId,
  saveNourSession,
} from './store';
import { loadTopicMap, normalizeTopicTl, type TopicMap } from './topicMap';
import type {
  AddressForm,
  DirectorNotebook,
  NourSession,
  PlanWord,
  SessionCorrection,
  SessionMetrics,
} from './types';

export type SessionDeps = {
  stream?: typeof streamSessionTurn;
  correct?: (opts: {
    learnerText: string;
    characterTl: string;
  }) => Promise<SessionCorrection | null>;
  learnerLine?: string;
  imageLookup?: Parameters<typeof cardsForReply>[0]['lookup'];
  now?: () => string;
};

function nowIso(deps?: SessionDeps): string {
  return deps?.now?.() ?? new Date().toISOString();
}

function addressOf(user: V2User): AddressForm {
  return learnerGenderFromUser(user) === 'f' ? 'female' : 'male';
}

function firstName(user: V2User): string {
  return user.name?.trim().split(/\s+/)[0] || user.username?.trim() || 'Omar';
}

function layerPlan(map: TopicMap, layerIndex: number): DirectorNotebook {
  const layer = map.layers[layerIndex] ?? map.layers[0]!;
  const introduce: PlanWord[] = layer.words.map((word) => ({
    tl: word.tl,
    meaning_ar: word.meaning_ar,
    concept_en: word.concept_en,
  }));
  return {
    summary: '',
    learner_facts: [],
    block_plan: {
      focus: layer.default_plan,
      introduce,
      recall: [...layer.recall],
      revisit: null,
    },
    style_notes: [],
  };
}

async function defaultCorrect(opts: {
  learnerText: string;
  characterTl: string;
}): Promise<SessionCorrection | null> {
  if (!shouldFireFreeTextCorrection({ learnerText: opts.learnerText })) {
    return null;
  }
  const modelId = sessionCorrectModelId();
  const { correction } = await gradeFreeTextDetailed({
    answer: opts.learnerText,
    character_tl: opts.characterTl,
    level: 'A1',
    model: getV2ChatModel(modelId),
    chatLenient: true,
  });
  if (
    !correction.has_error ||
    (correction.severity !== 'accent' && correction.severity !== 'error')
  ) {
    return null;
  }
  return {
    severity: correction.severity,
    corrected_tl: correction.corrected_tl,
    original: opts.learnerText,
    note_eg: correction.note_eg,
    ar: correction.ar,
  };
}

export async function startNourSession(opts: {
  user: V2User;
  topic?: string;
  deps?: SessionDeps;
}): Promise<NourSession> {
  const topic = opts.topic?.trim() || 'seasons';
  const map = loadTopicMap(topic);
  const address = addressOf(opts.user);
  const name = firstName(opts.user);
  const at = nowIso(opts.deps);
  const session: NourSession = {
    id: newSessionId(),
    user_id: opts.user.id,
    topic,
    layer_index: 0,
    messages: [
      {
        role: 'assistant',
        text: formatOpening(map, address, name),
        at,
      },
    ],
    status: 'active',
    word_facts: initialWordFacts(map),
    corrections: [],
    events: [],
    notebook: layerPlan(map, 0),
    metrics: [],
    director_logs: [],
    drops: [],
    end_summary: null,
    day_key: chatDayKey(),
    day_learner_count: 0,
    nour_reply_count: 0,
    not_understood_in_block: 0,
    arabic_only_streak: 0,
    last_director_message_index: 0,
    pending_director: null,
    pending_director_log: null,
    director_skip_streak: 0,
    recall_armed_at: null,
    weak_points_written: false,
    follow_up: false,
  };
  await saveNourSession(session);
  return session;
}

async function finishClose(
  session: NourSession,
  map: TopicMap,
  user: V2User,
  deps?: SessionDeps,
): Promise<NourSession> {
  const line = closeLine(map, addressOf(user), firstName(user));
  session.messages.push({
    role: 'assistant',
    text: `<pt>${line}</pt>`,
    at: nowIso(deps),
  });
  session.status = 'closed';
  session.end_summary = buildEndSummary(session, map);
  await saveNourSession(session);
  return session;
}

export type TurnResult = {
  session: NourSession;
  reply: string;
  metrics: SessionMetrics | null;
  closed: boolean;
};

export async function runNourTurn(opts: {
  user: V2User;
  sessionId: string;
  text: string;
  chatModel?: string | null;
  teachModel?: string | null;
  deps?: SessionDeps;
  onDelta?: (chunk: string) => void;
}): Promise<TurnResult> {
  const session = await getNourSession(opts.sessionId, opts.user.id);
  if (!session) throw new Error('session not found');
  if (session.status !== 'active') throw new Error('session closed');

  const map = loadTopicMap(session.topic);
  const learnerText = opts.text.trim();
  const at = nowIso(opts.deps);
  session.messages.push({ role: 'user', text: learnerText, at });
  session.day_learner_count += 1;

  const turn = learnerTurnCount(session.messages);
  const events = detectEvents(learnerText, turn);
  session.events.push(...events);
  if (events.some((event) => event.kind === 'not_understood')) {
    session.not_understood_in_block += 1;
  }
  if (events.some((event) => event.kind === 'arabic_only')) {
    session.arabic_only_streak += 1;
  } else {
    session.arabic_only_streak = 0;
  }

  const shouldClose =
    isClosePhrase(learnerText) || turn >= sessionMaxTurns();
  if (shouldClose) {
    const closed = await finishClose(session, map, opts.user, opts.deps);
    return {
      session: closed,
      reply: closed.messages.at(-1)?.text ?? '',
      metrics: null,
      closed: true,
    };
  }

  const lastNour =
    [...session.messages]
      .reverse()
      .find((message) => message.role === 'assistant')?.text ?? '';
  const correctFn = opts.deps?.correct ?? defaultCorrect;
  // Starts with the reply. The first token is never held for this call.
  const correctionPromise = correctFn({
    learnerText,
    characterTl: lastNour,
  }).catch(() => null);

  const teach = isExplanationTurn(learnerText);
  const learnerLine =
    opts.deps?.learnerLine ?? (await buildLearnerLine(opts.user));
  const input = buildSessionModelInput({
    session,
    map,
    learnerLine,
    teach,
  });
  const modelId = teach
    ? sessionTeachModelId(opts.teachModel)
    : sessionChatModelId(opts.chatModel);
  const streamFn = opts.deps?.stream ?? streamSessionTurn;

  let streamed: SessionStreamResult = await streamFn({
    system: input.system,
    messages: input.messages,
    modelId,
    route: teach ? 'teach' : 'chat',
    sessionId: session.id,
    onDelta: opts.onDelta,
  });

  let filtered = filterSessionReply(streamed.text, teach);
  if (!filtered.text.trim() && streamed.text.trim()) {
    streamed = await streamFn({
      system: input.system,
      messages: input.messages,
      modelId: sessionTeachModelId(opts.teachModel),
      route: 'teach',
      sessionId: session.id,
      onDelta: opts.onDelta,
    });
    filtered = filterSessionReply(streamed.text, true);
  }
  if (!filtered.text.trim()) {
    throw new Error('empty_reply');
  }

  const correction = await correctionPromise;
  if (correction) {
    session.corrections.push(correction);
    const lastUser = session.messages.at(-1);
    if (lastUser?.role === 'user') lastUser.correction = correction;
    session.word_facts = noteStruggled(
      session.word_facts,
      learnerText,
      correction.corrected_tl,
    );
  }
  const recallSaid = new Set(
    session.notebook.block_plan.recall
      .filter((word) => textContainsWord(lastNour, word))
      .map((word) => normalizeTopicTl(word)),
  );
  session.word_facts = noteUsed(
    session.word_facts,
    learnerText,
    session.notebook.block_plan.recall,
    recallSaid,
  );

  const carded = await cardsForReply({
    reply: filtered.text,
    planWords: session.notebook.block_plan.introduce,
    facts: session.word_facts,
    lookup: opts.deps?.imageLookup,
  });
  session.word_facts = noteHeard(carded.facts, filtered.text);
  session.drops.push(...filtered.drops);
  session.metrics.push(streamed.metrics);
  session.nour_reply_count += 1;
  session.messages.push({
    role: 'assistant',
    text: filtered.text,
    at: nowIso(opts.deps),
    cards: carded.cards,
    metrics: streamed.metrics,
    drops: filtered.drops,
  });

  await saveNourSession(session);
  return {
    session,
    reply: filtered.text,
    metrics: streamed.metrics,
    closed: false,
  };
}

export { layerPlan };
