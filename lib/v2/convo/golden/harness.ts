import {
  MemoryConvoSessionStore,
  startFreeConvoSession,
} from '@/lib/v2/convo/session';
import {
  createLiveConvoStreamModel,
  createStubConvoStreamModel,
  runFreeConvoTurn,
  type ConvoStreamModel,
  type ConvoTurnStreamEvent,
} from '@/lib/v2/convo/turn';
import { checkReplyLevel } from '@/lib/v2/convo/guard/levelGuard';
import { isGreetingOrSmallTalk } from '@/lib/v2/convo/router';
import { OPEN_TOPIC_ID } from '@/lib/v2/convo/topics/openTopic';

export type GoldenTurnCheck = {
  expectGreetingReask?: boolean;
  expectTopicId?: string;
  expectTeaching?: boolean;
  expectExit?: boolean;
  expectQuestion?: boolean;
  forbidOffLevel?: boolean;
  forbidTopicDrift?: string[];
  /** Character teach.tl for this goal id must appear. */
  expectTeachGoalId?: string;
  /** Teach coach id `teach:<id>` must not appear again. */
  expectNoTeachReplay?: string;
  expectCurrentGoal?: string;
  expectTeachShownFor?: string;
  /** Goal id must be done after this turn. */
  expectGoalDone?: string;
  /** v5: explain_card kind present. */
  expectExplainKind?: string;
  /** v5: bilingual segments on a bubble. */
  expectSegments?: boolean;
  /** v5: at least this many threads (main + side). */
  expectMinThreads?: number;
  /** v5: main thread still has a pending point. */
  expectPendingPoint?: boolean;
  /** v5: estar present table forms in explain card. */
  expectEstarTable?: boolean;
};

export type GoldenScript = {
  id: string;
  level: number;
  /** Start topic; default open one-chat. */
  topicId?: string;
  turns: Array<{
    learner: string;
    /** Stub model PT/AR/GOALS block for this turn (when the model is called). */
    modelReply?: string;
    check?: GoldenTurnCheck;
  }>;
};

export type GoldenTurnResult = {
  learner: string;
  events: ConvoTurnStreamEvent[];
  topic_id: string | null;
  topic_locked: boolean;
  teaching_mode: boolean;
  teach_shown_for: string | null;
  current_goal: string | null;
  goals_done: number;
  goals_open: number;
  status: string;
  character_tls: string[];
  ok: boolean;
  failures: string[];
};

function characterTls(events: ConvoTurnStreamEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.type === 'bubble_ar') {
      if (e.segments?.length) {
        for (const s of e.segments) {
          if (s.text.trim()) out.push(`[${s.type}] ${s.text.trim()}`);
        }
      } else if (e.pt?.trim()) {
        out.push(e.pt.trim());
      }
      if (e.explain?.sentence_tl?.trim()) {
        out.push(`[explain] ${e.explain.sentence_tl.trim()}`);
      }
    }
    if (e.type === 'explain_card' && e.card.sentence_tl?.trim()) {
      out.push(`[explain] ${e.card.sentence_tl.trim()}`);
    }
    if (e.type === 'question' && e.tl?.trim()) out.push(e.tl.trim());
    if (e.type === 'reaction_reset' && e.text?.trim()) out.push(e.text.trim());
  }
  return out;
}

function hasQuestion(events: ConvoTurnStreamEvent[]): boolean {
  return events.some((e) => e.type === 'question' && e.tl.includes('?'));
}

function teachGoalIds(events: ConvoTurnStreamEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.type === 'bubble_ar' && e.teach_goal_id) {
      out.push(e.teach_goal_id);
      continue;
    }
    // Legacy coach id form (pre merge).
    if (e.type === 'coach' && e.id.startsWith('teach:')) {
      out.push(e.id.slice('teach:'.length));
    }
  }
  return out;
}

export type PlayGoldenOpts = {
  /** Live character model override (`qwen` / `haiku`). Ignores turn.modelReply. */
  liveModel?: string | null;
  /** Injected model (tests). */
  model?: ConvoStreamModel;
  learnerGender?: 'm' | 'f';
  /** Soft structural checks only (for live runs). */
  structuralOnly?: boolean;
};

/**
 * Play a golden script through startFree + runFreeTurn only.
 * Never injects `input.topic` — the real freeTopicById resolver must work.
 */
export async function playGolden(
  script: GoldenScript,
  opts?: PlayGoldenOpts,
): Promise<GoldenTurnResult[]> {
  const store = new MemoryConvoSessionStore();
  const started = await startFreeConvoSession({
    userId: `golden:${script.id}`,
    topicId: script.topicId ?? OPEN_TOPIC_ID,
    store,
    learnerLevel: script.level,
    newId: () => `golden-${script.id}`,
    learnerName: 'Omar',
    learnerGender: opts?.learnerGender ?? 'm',
    // Avoid Mongo weak-item lookup in unit/golden runs.
    suggestedWords: [],
  });
  let session = started.session;
  const results: GoldenTurnResult[] = [];
  const live =
    opts?.model ??
    (opts?.liveModel
      ? createLiveConvoStreamModel({ modelOverride: opts.liveModel })
      : null);

  for (let i = 0; i < script.turns.length; i++) {
    const turn = script.turns[i]!;
    const events: ConvoTurnStreamEvent[] = [];
    const model =
      live ??
      createStubConvoStreamModel({
        byCandidate: () =>
          turn.modelReply ??
          'Ok! E tu?\nAR: حسناً!\nGOALS: -',
      });
    const out = await runFreeConvoTurn({
      session,
      learnerText: turn.learner,
      store,
      model,
      learnerGender: opts?.learnerGender ?? 'm',
      emit: (e) => events.push(e),
    });
    session = out.session;
    const tls = characterTls(events);
    const failures: string[] = [];
    const check = turn.check ?? {};

    if (check.expectGreetingReask) {
      if (!isGreetingOrSmallTalk(turn.learner) && turn.learner.trim()) {
        /* still allow explicit */
      }
      if (session.topic_locked) {
        failures.push('greeting should not lock topic');
      }
      if (!hasQuestion(events)) {
        failures.push('greeting reask missing question');
      }
    }
    if (check.expectTopicId && session.topic_id !== check.expectTopicId) {
      failures.push(
        `expected topic ${check.expectTopicId}, got ${session.topic_id}`,
      );
    }
    if (check.expectTeaching != null) {
      if (session.teaching_mode !== check.expectTeaching) {
        failures.push(
          `teaching_mode expected ${check.expectTeaching}, got ${session.teaching_mode}`,
        );
      }
    }
    if (check.expectExit) {
      if (session.status !== 'done') {
        failures.push('expected session done after exit');
      }
      const coach = events.find(
        (e) => e.type === 'coach' && e.id === 'exit_summary',
      );
      if (!coach) failures.push('missing exit summary coach');
    }
    if (check.expectQuestion !== false && !check.expectExit) {
      if (!hasQuestion(events) && tls.every((t) => !t.includes('?'))) {
        if (!tls.some((t) => t.includes('?'))) {
          failures.push('missing question');
        }
      }
    }
    if (check.expectTeachGoalId) {
      const ids = teachGoalIds(events);
      if (!ids.includes(check.expectTeachGoalId)) {
        failures.push(
          `expected teach for ${check.expectTeachGoalId}, got [${ids.join(',')}]`,
        );
      }
    }
    if (check.expectNoTeachReplay) {
      const ids = teachGoalIds(events);
      if (ids.includes(check.expectNoTeachReplay)) {
        failures.push(
          `teach replayed for ${check.expectNoTeachReplay}`,
        );
      }
    }
    if (
      check.expectCurrentGoal &&
      session.current_goal !== check.expectCurrentGoal
    ) {
      failures.push(
        `current_goal expected ${check.expectCurrentGoal}, got ${session.current_goal}`,
      );
    }
    if (
      check.expectTeachShownFor &&
      session.teach_shown_for !== check.expectTeachShownFor
    ) {
      failures.push(
        `teach_shown_for expected ${check.expectTeachShownFor}, got ${session.teach_shown_for}`,
      );
    }
    if (check.expectGoalDone) {
      const g = session.goals.find((x) => x.id === check.expectGoalDone);
      if (!g || g.status === 'open') {
        failures.push(`expected goal ${check.expectGoalDone} done`);
      }
    }
    if (check.forbidOffLevel) {
      for (const tl of tls) {
        const g = checkReplyLevel({
          text: tl,
          level: script.level,
          extraAllowed: session.suggested_words,
          mode: 'free',
        });
        if (!g.ok) {
          failures.push(`off-level words: ${g.offLevel.join(', ')}`);
        }
      }
    }
    for (const bad of check.forbidTopicDrift ?? []) {
      const joined = tls.join(' ').toLowerCase();
      if (joined.includes(bad.toLowerCase())) {
        failures.push(`topic drift: found «${bad}»`);
      }
    }
    if (check.expectExplainKind) {
      const card = events.find((e) => e.type === 'explain_card');
      if (!card || card.type !== 'explain_card') {
        failures.push('missing explain_card');
      } else if (card.card.kind !== check.expectExplainKind) {
        failures.push(
          `explain kind expected ${check.expectExplainKind}, got ${card.card.kind}`,
        );
      }
    }
    if (check.expectEstarTable) {
      const card = events.find((e) => e.type === 'explain_card');
      if (!card || card.type !== 'explain_card' || !card.card.table) {
        failures.push('missing estar table on explain_card');
      } else {
        const forms = card.card.table.map((r) => r.tl);
        const expected = ['estou', 'estás', 'está', 'estamos', 'estão'];
        if (forms.join('|') !== expected.join('|')) {
          failures.push(`estar table got [${forms.join(', ')}]`);
        }
      }
    }
    if (check.expectSegments) {
      const has = events.some(
        (e) =>
          e.type === 'bubble_ar' &&
          Array.isArray(e.segments) &&
          e.segments.length > 0,
      );
      if (!has) failures.push('missing bilingual segments');
    }
    if (
      check.expectMinThreads != null &&
      (session.threads?.length ?? 0) < check.expectMinThreads
    ) {
      failures.push(
        `expected ≥${check.expectMinThreads} threads, got ${session.threads?.length ?? 0}`,
      );
    }
    if (check.expectPendingPoint) {
      const main = session.threads?.[0];
      if (!main?.pending_point?.tl) {
        failures.push('main thread missing pending_point');
      }
    }

    // Structural tutor checks (live + stub).
    if (session.character_id && session.character_id !== 'nour') {
      failures.push(`tutor character_id=${session.character_id}, expected nour`);
    }
    const joined = [
      ...tls,
      ...events
        .filter((e) => e.type === 'bubble_ar')
        .flatMap((e) =>
          e.type === 'bubble_ar'
            ? (e.segments ?? []).map((s) => s.text)
            : [],
        ),
    ].join(' ');
    if (/Vens à minha casa/i.test(joined)) {
      failures.push('Inês house teach leaked into tutor');
    }
    if (/جرّب تقولها/.test(joined)) {
      failures.push('forbidden جرّب تقولها suffix');
    }
    if (opts?.structuralOnly) {
      // Drop soft expectQuestion / explain stubs for live model variance.
      const soft = new Set([
        'missing question',
        'missing explain_card',
        'missing bilingual segments',
      ]);
      for (let fi = failures.length - 1; fi >= 0; fi--) {
        if ([...soft].some((s) => failures[fi]!.includes(s))) {
          failures.splice(fi, 1);
        }
      }
    }

    results.push({
      learner: turn.learner,
      events,
      topic_id: session.topic_id,
      topic_locked: session.topic_locked,
      teaching_mode: session.teaching_mode,
      teach_shown_for: session.teach_shown_for ?? null,
      current_goal: session.current_goal,
      goals_done: session.goals.filter((g) => g.status !== 'open').length,
      goals_open: session.goals.filter((g) => g.status === 'open').length,
      status: session.status,
      character_tls: tls,
      ok: failures.length === 0,
      failures,
    });
  }

  return results;
}

/** Print a compact transcript for A/B model comparison. */
export function formatGoldenTranscript(
  scriptId: string,
  rows: GoldenTurnResult[],
): string {
  const lines = [`# Golden ${scriptId}`];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    lines.push(`T${i + 1} learner: ${r.learner}`);
    for (const tl of r.character_tls) {
      lines.push(`     char: ${tl}`);
    }
    if (!r.ok) lines.push(`     FAIL: ${r.failures.join('; ')}`);
  }
  return lines.join('\n');
}
