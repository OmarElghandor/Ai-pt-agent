import { gradeFreeTextDetailed } from '@/lib/v2/grader';
import { getV2ChatModel } from '@/lib/model';
import { extractUsageTokenCounts } from '@/lib/v2/chat/usageTokens';
import { sessionCostDetails } from './prices';
import { shouldFireFreeTextCorrection } from '@/lib/v2/convo/correction/shouldFire';
import { parsePtReply } from '@/lib/v2/chat/parsePtSpans';
import {
  routeAllowsOneEgyptian,
  routeUsesTeachModel,
  sessionRoute,
} from './route';
import { chatDayKey } from '@/lib/v2/chat/dailyCap';
import { learnerGenderFromUser } from '@/lib/v2/auth/session';
import type { V2User } from '@/lib/v2/auth/types';
import { buildLearnerLine } from '@/lib/v2/chat/prompt';
import { cardsForReply } from './cards';
import { buildEndSummary, closeReply, formatOpening } from './close';
import {
  buildFollowUpOpeningDetailed,
  type OpeningCall,
} from './followup';
import {
  followUpRecall,
  getNourNotebook,
  notebookFromSession,
  saveNourNotebook,
} from './notebook';
import {
  writeSessionWeakPoints,
  type WeakPointWriter,
} from './weakPoints';
import {
  runDirectorOnce,
  type DirectorCall,
} from './director';
import {
  sessionChatModelId,
  sessionCorrectModelId,
  sessionDirectorEvery,
  sessionDirectorSkipOn,
  sessionMaxTurns,
  sessionTeachModelId,
} from './env';
import {
  detectEvents,
  ensureWordFact,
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
import {
  arabicNameOf,
  buildSessionLearnerLine,
  cutPortugueseLine,
  dropInventedMemoryLine,
  enforceOneEgyptianLine,
  hasQuestion,
  isMemoryTurn,
  isStuck,
  knownSessionWords,
  memoryInvention,
  nextLayerQuestion,
  nourQuestionText,
  repeatsRecentQuestion,
  replaceWrongName,
  trimEgyptianOpeners,
  wrongNameHits,
} from './quality';
import { streamSessionTurn, type SessionStreamResult } from './stream';
import {
  getNourSession,
  newSessionId,
  patchDirectorState,
  saveNourSession,
  useMemorySessionStore,
} from './store';
import { loadTopicMap, normalizeTopicTl, type TopicMap } from './topicMap';
import type {
  AddressForm,
  DirectorNotebook,
  NourSession,
  OpeningDiag,
  PlanWord,
  SessionCorrection,
  SessionMetrics,
} from './types';

export type SessionDeps = {
  stream?: typeof streamSessionTurn;
  correct?: (opts: {
    learnerText: string;
    characterTl: string;
    lastBuild?: string | null;
  }) => Promise<SessionCorrection | null>;
  learnerLine?: string;
  imageLookup?: Parameters<typeof cardsForReply>[0]['lookup'];
  now?: () => string;
  director?: DirectorCall;
  /** When true, wait for the director before returning. Live routes leave this off. */
  awaitDirector?: boolean;
  opening?: OpeningCall;
  writeWeakPoints?: WeakPointWriter;
};

const directorInflight = new Map<string, Promise<void>>();

export async function flushSessionDirector(sessionId: string): Promise<void> {
  const pending = directorInflight.get(sessionId);
  if (pending) await pending;
}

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

function tokenOverlap(a: string, b: string): number {
  const left = a
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 1);
  const right = new Set(
    b
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 1),
  );
  if (!left.length || !right.size) return 0;
  return left.filter((token) => right.has(token)).length / left.length;
}

async function defaultCorrect(opts: {
  learnerText: string;
  characterTl: string;
  lastBuild?: string | null;
}): Promise<{
  correction: SessionCorrection | null;
  metrics: SessionMetrics | null;
  meaningChanged?: boolean;
}> {
  if (!shouldFireFreeTextCorrection({ learnerText: opts.learnerText })) {
    return { correction: null, metrics: null };
  }
  const modelId = sessionCorrectModelId();
  const graded = await gradeFreeTextDetailed({
    answer: opts.learnerText,
    character_tl: opts.characterTl,
    level: 'A1',
    model: getV2ChatModel(modelId),
    chatLenient: true,
    last_build: opts.lastBuild ?? undefined,
    target_answers:
      opts.lastBuild && tokenOverlap(opts.learnerText, opts.lastBuild) >= 0.6
        ? [opts.lastBuild]
        : undefined,
  });
  const counts = extractUsageTokenCounts(graded.usage);
  const cost = sessionCostDetails(modelId, {
    input_tokens: counts.inputTokens,
    output_tokens: counts.outputTokens,
    cached_input_tokens: counts.cachedInputTokens,
  });
  const metrics: SessionMetrics = {
    model: modelId,
    route: 'correct',
    reason: 'correct',
    input_tokens: counts.inputTokens,
    output_tokens: counts.outputTokens,
    cached_input_tokens: counts.cachedInputTokens,
    ttft_ms: 0,
    total_ms: 0,
    cost_usd: cost.usd,
    warnings: cost.warnings,
  };
  const correction = graded.correction;
  if (
    !correction.has_error ||
    (correction.severity !== 'accent' && correction.severity !== 'error')
  ) {
    return { correction: null, metrics };
  }
  return {
    correction: {
      severity: correction.severity,
      corrected_tl: correction.corrected_tl,
      original: opts.learnerText,
      note_eg: correction.note_eg,
      ar: correction.ar,
    },
    metrics,
    meaningChanged: Boolean(correction.meaning_changed),
  };
}

export async function startNourSession(opts: {
  user: V2User;
  topic?: string;
  chatModel?: string | null;
  deps?: SessionDeps;
}): Promise<NourSession> {
  const topic = opts.topic?.trim() || 'seasons';
  const map = loadTopicMap(topic);
  const address = addressOf(opts.user);
  const name = firstName(opts.user);
  const at = nowIso(opts.deps);
  const prior = await getNourNotebook(opts.user.id, topic);
  const learnerLine =
    opts.deps?.learnerLine ??
    (prior ? await buildLearnerLine(opts.user) : '');
  let openingText = formatOpening(map, address, name);
  let followUp = false;
  let openingDiag: OpeningDiag = {
    notebook_found: Boolean(prior),
    facts_count: prior?.learner_facts.length ?? 0,
    attempted: false,
    raw: '',
    checks: [],
    path: 'first_session',
  };
  if (prior) {
    const generated = await buildFollowUpOpeningDetailed({
      notebook: prior,
      learnerLine: learnerLine || 'Learner',
      call: opts.deps?.opening,
      modelId: opts.chatModel,
      name,
      topicTl: map.title_tl,
      topic,
      address,
    });
    openingDiag = {
      notebook_found: true,
      facts_count: prior.learner_facts.length,
      attempted: true,
      raw: generated.raw,
      checks: generated.checks,
      path: generated.path,
    };
    if (generated.opening) {
      openingText = generated.opening;
      followUp = true;
    }
  }
  const wordFacts = initialWordFacts(map);
  if (prior) {
    for (const row of prior.word_facts) {
      const key = normalizeTopicTl(row.tl);
      const hit = wordFacts.find((fact) => normalizeTopicTl(fact.tl) === key);
      if (hit) {
        hit.heard = Math.max(hit.heard, row.heard);
        hit.used = Math.max(hit.used, row.used);
        hit.struggled = hit.struggled || row.struggled;
        hit.recalled = hit.recalled || row.recalled;
        hit.shown = hit.shown || row.shown;
      } else {
        wordFacts.push({ ...row });
      }
    }
  }
  const session: NourSession = {
    id: newSessionId(),
    user_id: opts.user.id,
    topic,
    layer_index: 0,
    messages: [
      {
        role: 'assistant',
        text: openingText,
        at,
      },
    ],
    status: 'active',
    word_facts: wordFacts,
    corrections: [],
    events: [],
    notebook: (() => {
      const plan = layerPlan(map, 0);
      if (prior) {
        const recall = followUpRecall(prior);
        if (recall.length) plan.block_plan.recall = recall;
        plan.learner_facts = prior.learner_facts;
        plan.summary = prior.where_we_stopped;
      }
      return plan;
    })(),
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
    pending_director_decision: null,
    pending_director_log: null,
    director_skip_streak: 0,
    recall_armed_at: null,
    weak_points_written: false,
    follow_up: followUp,
    blocks_in_layer: 0,
    opening_diag: openingDiag,
  };
  await saveNourSession(session);
  return session;
}

function directorTrigger(
  session: NourSession,
  events: ReturnType<typeof detectEvents>,
): string | null {
  const turn = learnerTurnCount(session.messages);
  const earlyBlocked =
    session.last_early_director_turn != null &&
    turn - session.last_early_director_turn < 3;
  if (!earlyBlocked && session.not_understood_in_block >= 2) return 'not_understood';
  if (!earlyBlocked && events.some((event) => event.kind === 'topic_change')) {
    return 'topic_change';
  }
  if (!earlyBlocked && session.arabic_only_streak >= 3) return 'arabic_only';
  if (!earlyBlocked && isStuck(session, loadTopicMap(session.topic))) return 'stuck';
  if (
    session.nour_reply_count > 0 &&
    session.nour_reply_count % sessionDirectorEvery() === 0
  ) {
    return 'every';
  }
  return null;
}

function blockWentFine(session: NourSession): boolean {
  const since = session.last_director_message_index;
  const recent = session.messages.slice(since);
  const recentUser = new Set(
    recent.filter((message) => message.role === 'user').map((message) => message.text),
  );
  if (session.events.some((event) => recentUser.has(event.text))) return false;
  const used = new Set<string>();
  for (const message of recent) {
    if (message.role !== 'user') continue;
    for (const word of session.notebook.block_plan.introduce) {
      if (textContainsWord(message.text, word.tl)) used.add(normalizeTopicTl(word.tl));
    }
  }
  if (used.size < 2) return false;
  for (const fact of session.word_facts) {
    if (!fact.struggled) continue;
    const hits = recent.filter(
      (message) => message.role === 'user' && textContainsWord(message.text, fact.tl),
    ).length;
    if (hits > 1) return false;
  }
  return true;
}

function lastBlockStruggle(session: NourSession): boolean {
  const since = session.last_director_message_index;
  const recent = session.messages.slice(since);
  if (
    recent.some(
      (message) => message.role === 'user' && /مش\s*فاهم/.test(message.text),
    )
  ) {
    return true;
  }
  for (const fact of session.word_facts) {
    if (!fact.struggled) continue;
    const hits = recent.filter(
      (message) =>
        message.role === 'user' && textContainsWord(message.text, fact.tl),
    ).length;
    if (hits > 1) return true;
  }
  return false;
}

function nourQuestion(text: string): string {
  const lines = parsePtReply(text);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]?.text.trim() ?? '';
    if (/[?؟]\s*$/.test(line)) return line.toLowerCase();
  }
  return '';
}

function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function questionSimilarity(a: string, b: string): number {
  const left = new Set(a.split(/\s+/).filter(Boolean));
  const right = new Set(b.split(/\s+/).filter(Boolean));
  if (!left.size || !right.size) return 0;
  let hit = 0;
  for (const token of left) if (right.has(token)) hit += 1;
  return hit / Math.max(left.size, right.size);
}

function repeatedQuestion(session: NourSession, reply: string): boolean {
  const question = nourQuestion(reply);
  if (!question) return false;
  const previous = session.messages
    .filter((message) => message.role === 'assistant')
    .slice(-3)
    .map((message) => nourQuestion(message.text))
    .filter(Boolean);
  return previous.some((prior) => questionSimilarity(question, prior) >= 0.8);
}

function firstPortugueseLine(text: string): string {
  const line = parsePtReply(text).find((row) => row.kind === 'pt');
  return (line?.text ?? '').trim().toLowerCase();
}

function repeatedFirstLine(session: NourSession, reply: string): boolean {
  const first = firstPortugueseLine(reply);
  if (!first) return false;
  const previous = session.messages
    .filter((message) => message.role === 'assistant')
    .slice(-3)
    .map((message) => firstPortugueseLine(message.text))
    .filter(Boolean);
  return previous.some((prior) => questionSimilarity(first, prior) >= 0.8);
}

function lastPortugueseQuestion(session: NourSession): string {
  for (let i = session.messages.length - 1; i >= 0; i -= 1) {
    const message = session.messages[i];
    if (message?.role !== 'assistant') continue;
    for (const line of parsePtReply(message.text)) {
      if (line.kind === 'pt' && /\?\s*$/.test(line.text.trim())) {
        return line.text.trim();
      }
    }
  }
  return '';
}

function hasPortugueseQuestion(text: string): boolean {
  return parsePtReply(text).some(
    (line) => line.kind === 'pt' && /\?\s*$/.test(line.text.trim()),
  );
}

function grammarQuiz(text: string): boolean {
  return parsePtReply(text).some((line) => {
    const question = line.text.trim();
    if (!/[?؟]\s*$/.test(question)) return false;
    if (/\bhá\s+ou\s+tem\b/i.test(question)) return true;
    return (
      /[«"'`][^»"'`]+[»"'`]/.test(question) && /\b(ou|ولا)\b/.test(question)
    );
  });
}

function extractBuildSentence(text: string): string | null {
  const lines = parsePtReply(text).filter(
    (line) => line.kind === 'pt' || line.kind === 'mix',
  );
  const full = [...lines]
    .reverse()
    .find(
      (line) =>
        !line.text.includes('=') &&
        line.text.trim().split(/\s+/).filter(Boolean).length >= 3,
    );
  return full?.text.trim() || lines.at(-1)?.text.trim() || null;
}

function portugueseSentenceCount(text: string): number {
  return parsePtReply(text)
    .filter((line) => line.kind === 'pt')
    .flatMap((line) => line.text.split(/(?<=[.!?])\s+/))
    .filter((part) => part.trim()).length;
}

function applyDirectorNotebook(
  session: NourSession,
  map: TopicMap,
  notebook: DirectorNotebook,
  decision: NourSession['pending_director_decision'],
): void {
  session.notebook = notebook;
  for (const word of notebook.block_plan.introduce) {
    session.word_facts = ensureWordFact(session.word_facts, word.tl);
  }
  const struggle = lastBlockStruggle(session);
  let applied = decision;
  if (
    (session.blocks_in_layer ?? 0) >= 2 &&
    applied !== 'next_layer' &&
    applied !== 'wrap' &&
    !struggle
  ) {
    applied = 'next_layer';
    const logForce = [...session.director_logs]
      .reverse()
      .find((row) => row.validation.startsWith('ok'));
    if (logForce) logForce.validation = `${logForce.validation}; forced_next_layer`;
  }
  if (applied === 'next_layer' && session.layer_index < map.layers.length - 1) {
    session.layer_index += 1;
    session.blocks_in_layer = 0;
  } else {
    session.blocks_in_layer = (session.blocks_in_layer ?? 0) + 1;
  }
  const log = [...session.director_logs]
    .reverse()
    .find((row) => row.applied_from_turn == null && row.validation.startsWith('ok'));
  if (log) log.applied_from_turn = learnerTurnCount(session.messages) + 1;
  session.pending_director = null;
  session.pending_director_decision = null;
  session.pending_director_log = null;
  session.director_skip_streak = 0;
}

function scheduleDirector(opts: {
  session: NourSession;
  map: TopicMap;
  trigger: string;
  call?: DirectorCall;
  awaitDirector?: boolean;
  modelId?: string | null;
}): Promise<void> {
  const sessionId = opts.session.id;
  const userId = opts.session.user_id;
  const snapshot = structuredClone(opts.session);
  const run = (async () => {
    const result = await runDirectorOnce({
      session: snapshot,
      map: opts.map,
      trigger: opts.trigger,
      call: opts.call,
      modelId: opts.modelId,
    });
    console.info(
      JSON.stringify({
        tag: 'v2_session_director',
        session_id: sessionId,
        trigger: opts.trigger,
        validation: result.log.validation,
        decision: result.decision,
        invented_fact_drops: result.log.invented_fact_drops.length,
      }),
    );
    await patchDirectorState(sessionId, userId, {
      pending_director: result.notebook,
      pending_director_decision: result.decision,
      pending_director_log: result.log,
      log: result.log,
      metrics: result.metrics,
      last_director_message_index: snapshot.messages.length,
    });
  })().finally(() => {
    directorInflight.delete(sessionId);
  });
  directorInflight.set(sessionId, run);
  if (opts.awaitDirector) return run;
  void run;
  return Promise.resolve();
}

async function finishClose(
  session: NourSession,
  map: TopicMap,
  user: V2User,
  deps?: SessionDeps,
): Promise<NourSession> {
  session.end_summary = buildEndSummary(session, map);
  session.messages.push({
    role: 'assistant',
    text: closeReply(map, addressOf(user), firstName(user), session.end_summary),
    at: nowIso(deps),
  });
  session.status = 'closed';
  await saveNourSession(session);
  return session;
}

async function persistClose(opts: {
  session: NourSession;
  map: TopicMap;
  user: V2User;
  deps?: SessionDeps;
  directorModel?: string | null;
}): Promise<NourSession> {
  if (opts.deps?.director || !useMemorySessionStore()) {
    await scheduleDirector({
      session: opts.session,
      map: opts.map,
      trigger: 'close',
      call: opts.deps?.director,
      awaitDirector: true,
      modelId: opts.directorModel,
    });
  }
  const latest =
    (await getNourSession(opts.session.id, opts.user.id)) ?? opts.session;
  if (latest.pending_director) {
    applyDirectorNotebook(
      latest,
      opts.map,
      latest.pending_director,
      latest.pending_director_decision ??
        latest.pending_director_log?.decision ??
        'stay',
    );
  }
  await saveNourNotebook(notebookFromSession(latest));
  if (!latest.weak_points_written) {
    const writer =
      opts.deps?.writeWeakPoints ??
      (useMemorySessionStore() ? async () => 0 : writeSessionWeakPoints);
    await writer({ userId: opts.user.id, session: latest });
    latest.weak_points_written = true;
  }
  await saveNourSession(latest);
  return latest;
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
  directorModel?: string | null;
  directorSkip?: boolean | null;
  deps?: SessionDeps;
  onDelta?: (chunk: string) => void;
}): Promise<TurnResult> {
  const session = await getNourSession(opts.sessionId, opts.user.id);
  if (!session) throw new Error('session not found');
  if (session.status !== 'active') throw new Error('session closed');

  const map = loadTopicMap(session.topic);
  if (session.pending_director) {
    const decision =
      session.pending_director_decision ??
      session.pending_director_log?.decision ??
      'stay';
    applyDirectorNotebook(
      session,
      map,
      session.pending_director,
      decision,
    );
    if (decision === 'wrap') {
      session.messages.push({
        role: 'user',
        text: opts.text.trim(),
        at: nowIso(opts.deps),
      });
      session.day_learner_count += 1;
      const closed = await finishClose(session, map, opts.user, opts.deps);
      const saved = await persistClose({
        session: closed,
        map,
        user: opts.user,
        deps: opts.deps,
        directorModel: opts.directorModel,
      });
      return {
        session: saved,
        reply: saved.messages.at(-1)?.text ?? '',
        metrics: null,
        closed: true,
      };
    }
    await saveNourSession(session);
  }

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
    const saved = await persistClose({
      session: closed,
      map,
      user: opts.user,
      deps: opts.deps,
      directorModel: opts.directorModel,
    });
    return {
      session: saved,
      reply: saved.messages.at(-1)?.text ?? '',
      metrics: null,
      closed: true,
    };
  }

  const lastNour =
    [...session.messages]
      .reverse()
      .find((message) => message.role === 'assistant')?.text ?? '';
  const correctFn = opts.deps?.correct;
  // Starts with the reply. The first token is never held for this call.
  const correctionPromise = (
    correctFn
      ? correctFn({
          learnerText,
          characterTl: lastNour,
          lastBuild: session.last_build_tl,
        }).then((correction) => ({
          correction,
          metrics: null as SessionMetrics | null,
        }))
      : defaultCorrect({
          learnerText,
          characterTl: lastNour,
          lastBuild: session.last_build_tl,
        })
  ).catch(() => ({ correction: null, metrics: null }));

  const turnRoute = sessionRoute(learnerText);
  const teach = routeUsesTeachModel(turnRoute);
  const baseLearnerLine =
    opts.deps?.learnerLine ?? (await buildLearnerLine(opts.user));
  const learnerLine = buildSessionLearnerLine(opts.user, baseLearnerLine);
  const input = buildSessionModelInput({
    session,
    map,
    learnerLine,
    teach,
    route: turnRoute,
    memoryFacts: isMemoryTurn(learnerText),
  });
  const modelId = teach
    ? sessionTeachModelId(opts.teachModel)
    : sessionChatModelId(opts.chatModel);
  const streamFn = opts.deps?.stream ?? streamSessionTurn;
  const filterOpts = {
    planQuestion: map.layers[session.layer_index]?.questions[0] ?? null,
    allowOneEgyptian: routeAllowsOneEgyptian(turnRoute),
    dropPureEg: turnRoute === 'chat',
    preferPortugueseQuestion: routeAllowsOneEgyptian(turnRoute),
  };
  const chatMax =
    (session.truncated_count ?? 0) > 1 && !teach ? 320 : undefined;

  let streamed: SessionStreamResult = await streamFn({
    system: input.system,
    messages: input.messages,
    modelId,
    route: teach ? 'teach' : 'chat',
    sessionId: session.id,
    onDelta: opts.onDelta,
    maxOutputTokens: chatMax,
  });
  streamed.metrics.reason = turnRoute;
  if (streamed.metrics.warnings?.includes('truncated_line')) {
    session.truncated_count = (session.truncated_count ?? 0) + 1;
    session.drops.push({ reason: 'truncated_line', line: streamed.text });
  }

  const known = knownSessionWords(session, map);
  const cut = cutPortugueseLine(streamed.text, known);
  if (cut.dropped) {
    session.truncated_count = (session.truncated_count ?? 0) + 1;
    session.drops.push({ reason: 'truncated_line', line: cut.dropped });
    streamed = await streamFn({
      system: input.system,
      messages: [
        ...input.messages,
        {
          role: 'user',
          content:
            '(App block, not the learner)\nFinish every Portuguese word. Do not cut a word short.',
        },
      ],
      modelId,
      route: teach ? 'teach' : 'chat',
      sessionId: session.id,
      onDelta: opts.onDelta,
      maxOutputTokens: chatMax,
    });
    streamed.metrics.reason = turnRoute;
    const cutAgain = cutPortugueseLine(streamed.text, known);
    if (cutAgain.dropped) {
      streamed = { ...streamed, text: cutAgain.text };
      session.drops.push({ reason: 'truncated_line', line: cutAgain.dropped });
    }
  }

  let filtered = filterSessionReply(streamed.text, teach, filterOpts);
  const regenerate = async (note: string) => {
    streamed = await streamFn({
      system: input.system,
      messages: [
        ...input.messages,
        { role: 'user', content: `(App block, not the learner)\n${note}` },
      ],
      modelId,
      route: teach ? 'teach' : 'chat',
      sessionId: session.id,
      onDelta: opts.onDelta,
      maxOutputTokens: chatMax,
    });
    streamed.metrics.reason = turnRoute;
    filtered = filterSessionReply(streamed.text, teach, filterOpts);
  };
  if (
    repeatsRecentQuestion(session, filtered.text) ||
    repeatedQuestion(session, filtered.text) ||
    repeatedFirstLine(session, filtered.text)
  ) {
    await regenerate(
      repeatedFirstLine(session, filtered.text) &&
        !repeatsRecentQuestion(session, filtered.text)
        ? 'you already said this; react to his new message'
        : 'you already asked this; ask about something new from the plan',
    );
    if (
      repeatsRecentQuestion(session, filtered.text) ||
      repeatedQuestion(session, filtered.text)
    ) {
      filtered.drops.push({
        reason: 'repeat_question',
        line: nourQuestionText(filtered.text) || nourQuestion(filtered.text),
      });
    }
  }
  const arabicName = arabicNameOf(opts.user);
  if (wrongNameHits(filtered.text, arabicName).length) {
    await regenerate('Call him only by this name, or by nothing.');
    if (wrongNameHits(filtered.text, arabicName).length) {
      filtered = {
        text: replaceWrongName(filtered.text, arabicName),
        drops: [
          ...filtered.drops,
          { reason: 'wrong_name', line: filtered.text },
        ],
      };
    }
  }
  if (isMemoryTurn(learnerText)) {
    const invented = memoryInvention(
      filtered.text,
      session.notebook.learner_facts,
    );
    if (invented) {
      await regenerate('answer only from these facts; add nothing');
      const still = memoryInvention(
        filtered.text,
        session.notebook.learner_facts,
      );
      if (still) {
        filtered = {
          text: dropInventedMemoryLine(filtered.text, still),
          drops: [
            ...filtered.drops,
            { reason: 'invented_fact', line: still },
          ],
        };
      }
    }
  }
  if (
    (turnRoute === 'chat' || turnRoute === 'react_arabic') &&
    portugueseSentenceCount(filtered.text) < 2
  ) {
    await regenerate('Write at least 2 Portuguese sentences.');
    if (portugueseSentenceCount(filtered.text) < 2) {
      filtered.drops.push({ reason: 'thin_reply', line: filtered.text });
    }
  }
  if (
    (turnRoute === 'not_understood' || turnRoute === 'react_arabic') &&
    !hasPortugueseQuestion(filtered.text)
  ) {
    await regenerate('Keep one Portuguese question.');
    if (!hasPortugueseQuestion(filtered.text)) {
      const last = lastPortugueseQuestion(session);
      const mapQuestion = map.layers[session.layer_index]?.questions[0] ?? '';
      const append =
        mapQuestion && last && normalizeQuestionText(last) === normalizeQuestionText(mapQuestion)
          ? mapQuestion
          : last || mapQuestion;
      if (append) {
        filtered = {
          text: `${filtered.text}\n<pt>${append}</pt>`.trim(),
          drops: [
            ...filtered.drops,
            { reason: 'nu_no_pt_question', line: append },
          ],
        };
      }
    }
  }
  if (grammarQuiz(filtered.text)) {
    filtered.drops.push({ reason: 'grammar_quiz', line: filtered.text });
  }
  if (!teach && routeAllowsOneEgyptian(turnRoute)) {
    const oneEg = enforceOneEgyptianLine(filtered.text);
    if (oneEg.dropped.length) {
      filtered = {
        text: oneEg.text,
        drops: [
          ...filtered.drops,
          ...oneEg.dropped.map((line) => ({
            reason: 'extra_eg_dropped',
            line,
          })),
        ],
      };
    }
  }
  if (!teach) {
    const trimmed = trimEgyptianOpeners(session, filtered.text);
    if (trimmed.trimmed.length) {
      filtered = {
        text: trimmed.text,
        drops: [
          ...filtered.drops,
          ...trimmed.trimmed.map((line) => ({
            reason: 'eg_opener_trimmed',
            line,
          })),
        ],
      };
    }
  }
  if (
    (turnRoute === 'chat' || turnRoute === 'react_arabic') &&
    !hasQuestion(filtered.text)
  ) {
    const question = nextLayerQuestion(session, map);
    if (question) {
      filtered = {
        text: `${filtered.text}\n<pt>${question}</pt>`.trim(),
        drops: [
          ...filtered.drops,
          { reason: 'added_question', line: question },
        ],
      };
    }
  }
  if (!filtered.text.trim() && streamed.text.trim()) {
    streamed = await streamFn({
      system: input.system,
      messages: input.messages,
      modelId: sessionTeachModelId(opts.teachModel),
      route: 'teach',
      sessionId: session.id,
      onDelta: opts.onDelta,
    });
    streamed.metrics.reason = turnRoute;
    filtered = filterSessionReply(streamed.text, true, filterOpts);
  }
  if (!filtered.text.trim()) {
    throw new Error('empty_reply');
  }

  const graded = await correctionPromise;
  let correction = graded.correction;
  if (graded.metrics) session.metrics.push(graded.metrics);
  const lastBuild = session.last_build_tl ?? '';
  if (lastBuild && tokenOverlap(learnerText, lastBuild) >= 0.6) {
    const already = tokenOverlap(learnerText, lastBuild) >= 0.95 &&
      tokenOverlap(lastBuild, learnerText) >= 0.8;
    if (already) {
      correction = null;
    } else {
      correction = {
        severity: correction?.severity ?? 'error',
        corrected_tl: lastBuild,
        original: learnerText,
        note_eg: correction?.note_eg,
        ar: correction?.ar,
      };
    }
  } else if (correction) {
    const meaningChanged = Boolean(
      'meaningChanged' in graded && graded.meaningChanged,
    );
    if (
      meaningChanged ||
      tokenOverlap(learnerText, correction.corrected_tl) < 0.4
    ) {
      session.drops.push({
        reason: 'card_suppressed',
        line: correction.corrected_tl,
      });
      correction = null;
    }
  }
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
  if (turnRoute === 'teach:howto') {
    session.last_build_tl = extractBuildSentence(filtered.text);
  }

  const latest = await getNourSession(session.id, session.user_id);
  if (latest?.pending_director && !session.pending_director) {
    session.pending_director = latest.pending_director;
    session.pending_director_decision = latest.pending_director_decision;
    session.pending_director_log = latest.pending_director_log;
    session.director_logs = latest.director_logs;
    session.last_director_message_index = latest.last_director_message_index;
    const haveDirector = session.metrics.filter((metric) => metric.route === 'director').length;
    const latestDirector = latest.metrics.filter((metric) => metric.route === 'director');
    if (latestDirector.length > haveDirector) {
      session.metrics.push(...latestDirector.slice(haveDirector));
    }
  }

  const trigger = directorTrigger(session, events);
  if (
    trigger === 'not_understood' ||
    trigger === 'topic_change' ||
    trigger === 'arabic_only' ||
    trigger === 'stuck'
  ) {
    session.last_early_director_turn = learnerTurnCount(session.messages);
  }
  const skipOn =
    opts.directorSkip == null ? sessionDirectorSkipOn() : opts.directorSkip;
  const canSkip =
    skipOn &&
    session.director_skip_streak < 1 &&
    blockWentFine(session) &&
    session.layer_index < map.layers.length - 1;
  if (trigger && canSkip) {
    session.layer_index += 1;
    session.blocks_in_layer = 0;
    session.notebook = layerPlan(map, session.layer_index);
    session.director_skip_streak = 1;
    session.not_understood_in_block = 0;
    session.arabic_only_streak = 0;
    session.last_director_message_index = session.messages.length;
    session.director_logs.push({
      trigger,
      input_tokens: 0,
      output: session.notebook,
      validation: 'skipped',
      applied_from_turn: learnerTurnCount(session.messages) + 1,
      invented_fact_drops: [],
      skipped: true,
    });
  }

  await saveNourSession(session);

  if (
    trigger &&
    !canSkip &&
    !directorInflight.has(session.id) &&
    (opts.deps?.director || !useMemorySessionStore())
  ) {
    await scheduleDirector({
      session,
      map,
      trigger,
      call: opts.deps?.director,
      awaitDirector: opts.deps?.awaitDirector,
      modelId: opts.directorModel,
    });
  }

  return {
    session,
    reply: filtered.text,
    metrics: streamed.metrics,
    closed: false,
  };
}

export { layerPlan };
