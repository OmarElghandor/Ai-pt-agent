import { getLangifyUserFirstName } from '@/lib/langifyRead';
import { freeTopicById, type FreeTopic } from '@/lib/v2/convo/topics';
import type { ConvoSession, ConvoSessionStore } from '@/lib/v2/convo/session';
import { resolveFreeGoalBank } from '@/lib/v2/convo/session/freeInit';
import {
  isSceneBank,
  loadSceneBank,
} from '@/lib/v2/convo/scenes';
import type { ConvoCoachCaller } from '@/lib/v2/convo/sideChannel/coachCall';
import type {
  FreeTextGrader,
} from '@/lib/v2/grader';
import type {
  ConvoStreamModel,
  ConvoTurnMetrics,
  ConvoTurnStreamEvent,
} from './types';

export type RunFreeConvoTurnInput = {
  session: ConvoSession;
  learnerText: string;
  store: ConvoSessionStore;
  model: ConvoStreamModel;
  emit: (event: ConvoTurnStreamEvent) => void;
  topic?: FreeTopic;
  /** When true, learner used ساعدني أرد chips this turn. */
  assisted?: boolean;
  coachCaller?: ConvoCoachCaller;
  /** @deprecated v5: free talk always uses Nour; ignored for non-scene. */
  characterId?: string;
  /** Client learner bubble id — echoed on correction events (K2). */
  learnerTurnId?: string;
  /** Role-play mistake writer (batch-rp-5). */
  writeMistake?: import('@/lib/v2/convo/progress').SceneMistakeWriter;
  /** Learner curriculum day for scene mistakes. */
  learnerDay?: number;
  /** Injected free-text grader (tests). */
  freeTextGrader?: FreeTextGrader;
  /** Learner gender for tl / tl_f ask lines; default m. */
  learnerGender?: 'm' | 'f';
  /** Scene tests: force PT/AR/GOAL without calling the model. */
  stubSceneReaction?: { pt: string; ar?: string; goal?: string };
  /** Live check: observe raw scene Qwen JSON. */
  onSceneQwen?: (raw: {
    kind: 'answer' | 'side_question' | 'other';
    goal: string | null;
    option: string | null;
    corrected: string;
    has_error: boolean;
    note_eg: string;
  } | null) => void;
  /** Format 3 scene: stub the Qwen JSON match+correction call. */
  stubSceneQwen?:
    | {
        kind: 'answer' | 'side_question' | 'other';
        goal: string | null;
        option: string | null;
        corrected: string;
        has_error: boolean;
        note_eg: string;
      }
    | Promise<{
        kind: 'answer' | 'side_question' | 'other';
        goal: string | null;
        option: string | null;
        corrected: string;
        has_error: boolean;
        note_eg: string;
      }>;
  /** Format 3 scene: stub language-help Qwen (or 'timeout'). */
  stubSceneLangHelp?:
    | { pt: string; note_eg: string }
    | Promise<{ pt: string; note_eg: string } | null>
    | 'timeout';
};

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

/**
 * One free-chat turn: scenes → runSceneTurn; otherwise → runTutorTurn (v5).
 */
export async function runFreeConvoTurn(
  input: RunFreeConvoTurnInput,
): Promise<{ session: ConvoSession; metrics: ConvoTurnMetrics }> {
  let session = structuredClone(input.session);
  const topicId = session.topic_id;
  if (!topicId) throw new Error('free session missing topic_id');

  const topic = input.topic ?? freeTopicById(topicId);
  if (!topic) throw new Error(`Unknown free topic: ${topicId}`);

  const emit = input.emit;

  // —— Scenes: FINAL SPEC turn (A–E) — dedicated path ——
  {
    const sceneBank =
      resolveFreeGoalBank({
        topic,
        lessonDay: session.lesson_day,
        timeOfDay: session.scene?.time_of_day,
      }) ??
      (topic.id.startsWith('cena-')
        ? (() => {
            try {
              return loadSceneBank(topic.id);
            } catch {
              return null;
            }
          })()
        : null);
    if (sceneBank && isSceneBank(sceneBank)) {
      const { runSceneTurn } = await import('@/lib/v2/convo/scenes/runSceneTurn');
      const learnerName = await getLangifyUserFirstName(session.user_id).catch(
        () => null,
      );
      return runSceneTurn({
        session,
        bank: sceneBank,
        learnerText: input.learnerText,
        store: input.store,
        model: input.model,
        emit,
        learnerGender: input.learnerGender,
        learnerName,
        assisted: input.assisted,
        learnerTurnId: input.learnerTurnId,
        coachCaller: input.coachCaller,
        stubReaction: input.stubSceneReaction,
        stubQwen: input.stubSceneQwen,
        stubLangHelp: input.stubSceneLangHelp,
        onSceneQwen: input.onSceneQwen,
        writeMistake: input.writeMistake,
        learnerDay: input.learnerDay,
      });
    }
  }

  // —— Conversations v5: tutor path for free talk ——
  const { runTutorTurn } = await import('@/lib/v2/convo/tutor/runTutorTurn');
  return runTutorTurn({
    session,
    learnerText: input.learnerText,
    store: input.store,
    model: input.model,
    emit,
    topic,
    assisted: input.assisted,
    coachCaller: input.coachCaller,
    learnerTurnId: input.learnerTurnId,
    freeTextGrader: input.freeTextGrader,
    learnerGender: input.learnerGender,
  });
}
