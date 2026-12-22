import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  loadConvoItemSurfaces,
  requireConvoPack,
} from '@/lib/v2/convo/pack';
import { setConvoPromptBudgetTestExtra } from '@/lib/v2/convo/prompt';
import {
  MemoryConvoSessionStore,
  startConvoSession,
  startFreeConvoSession,
  type ConvoSession,
} from '@/lib/v2/convo/session';
import {
  createStubConvoStreamModel,
  runConvoTurn,
  runFreeConvoTurn,
  type ConvoTurnStreamEvent,
} from '@/lib/v2/convo/turn';
import {
  createStubFreeTextGrader,
  gradeFreeTextDetailed,
  noFreeTextCorrection,
} from '@/lib/v2/grader';
import { reportServerWarning } from '@/lib/v2/monitoring/sentryServer';
import path from 'node:path';
import { surfaceTl, DAY18_SURFACES } from './fixtures/convo/day18-script';

const FIXTURE_DIR = path.join(process.cwd(), 'tests/fixtures/convo');
const pack = requireConvoPack('pt-PT.day-18', {
  itemSurfaces: DAY18_SURFACES,
  baseDir: FIXTURE_DIR,
});
const surfaces = DAY18_SURFACES;

/** Cycle: correct, wrong direction, unclear, off-topic, Arabic. */
const MIXED: string[] = [
  '__correct__',
  'esquerda',
  'asdfqwerzzz',
  'hello how are you',
  'يمين',
];

function learnerForTurn(turnIndex: number, session: ConvoSession): string {
  const kind = MIXED[turnIndex % MIXED.length];
  if (kind === '__correct__') {
    const pending = session.pending_question;
    if (pending) return surfaceTl(pending.item_id);
    return 'ok';
  }
  return kind;
}

/**
 * Play `n` model-backed turns on day 33 (restart a session if one ends early).
 * Returns input_tokens per turn (index 0 = turn 1).
 */
async function playBudgetTurns(n: number): Promise<number[]> {
  const inputTokens: number[] = [];
  let sessionNum = 0;
  const MAX_SESSIONS = n * 2;
  const freeTextGrader = createStubFreeTextGrader(noFreeTextCorrection());

  while (inputTokens.length < n) {
    sessionNum += 1;
    if (sessionNum > MAX_SESSIONS) {
      assert.fail(
        `playBudgetTurns exceeded ${MAX_SESSIONS} sessions with only ${inputTokens.length}/${n} model turns`,
      );
    }
    const store = new MemoryConvoSessionStore();
    const started = await startConvoSession({
      userId: `budget-${sessionNum}`,
      pack,
      store,
      newId: () => `budget-sess-${sessionNum}`,
    });
    let session = started.session;
    const model = createStubConvoStreamModel({
      byCandidate: (ids) => `[${ids[0]}] Ok!`,
    });

    {
      const events: ConvoTurnStreamEvent[] = [];
      const out = await runConvoTurn({
        session,
        pack,
        surfaces,
        learnerText: '',
        store,
        model,
        freeTextGrader,
        emit: (e) => events.push(e),
      });
      session = out.session;
      const m = events.find((e) => e.type === 'metrics');
      if (m && m.type === 'metrics' && m.input_tokens > 0) {
        inputTokens.push(m.input_tokens);
      }
    }

    let guard = 0;
    while (
      inputTokens.length < n &&
      session.status !== 'done' &&
      guard < n + 5
    ) {
      guard += 1;
      if (!session.pending_question) break;
      const text = learnerForTurn(inputTokens.length, session);
      const events: ConvoTurnStreamEvent[] = [];
      const out = await runConvoTurn({
        session,
        pack,
        surfaces,
        learnerText: text,
        store,
        model,
        freeTextGrader,
        emit: (e) => events.push(e),
      });
      session = out.session;
      const m = events.find((e) => e.type === 'metrics');
      if (m && m.type === 'metrics' && m.input_tokens > 0) {
        inputTokens.push(m.input_tokens);
      }
    }
  }

  return inputTokens.slice(0, n);
}

function budgetOk(turn3: number, turn40: number): boolean {
  return turn40 <= turn3 * 1.1;
}

describe('v2 convo · 40-turn budget (T2.2)', () => {
  it('Arabic learner turns never enter the character prompt', async () => {
    const store = new MemoryConvoSessionStore();
    const started = await startConvoSession({
      userId: 'budget-ar',
      pack,
      store,
      newId: () => 'budget-ar-sess',
    });
    let session = started.session;
    const model = createStubConvoStreamModel({
      byCandidate: (ids) => `[${ids[0]}] Ok!`,
    });
    {
      const events: ConvoTurnStreamEvent[] = [];
      const out = await runConvoTurn({
        session,
        pack,
        surfaces,
        learnerText: '',
        store,
        model,
        emit: (e) => events.push(e),
      });
      session = out.session;
    }
    assert.ok(session.pending_question);
    const callsBefore = model.calls;
    const events: ConvoTurnStreamEvent[] = [];
    const out = await runConvoTurn({
      session,
      pack,
      surfaces,
      learnerText: 'يمين',
      store,
      model,
      emit: (e) => events.push(e),
    });
    assert.equal(model.calls, callsBefore);
    assert.ok(!String(model.lastPrompt ?? '').includes('يمين'));
    for (const ex of out.session.last_exchanges) {
      assert.doesNotMatch(ex.tl, /[\u0600-\u06FF]/);
    }
    assert.ok(events.some((e) => e.type === 'coach'));
  });

  it('turn 40 input tokens stay within 10% of turn 3', async () => {
    const prevFlag = process.env.V2_LEARN_MODEL_REACTIONS;
    process.env.V2_LEARN_MODEL_REACTIONS = 'true';
    setConvoPromptBudgetTestExtra(null);
    try {
      const tokens = await playBudgetTurns(40);
      assert.equal(tokens.length, 40);
      const turn3 = tokens[2];
      const turn40 = tokens[39];
      assert.ok(turn3 > 0, `turn 3 tokens=${turn3}`);
      assert.ok(turn40 > 0, `turn 40 tokens=${turn40}`);
      assert.ok(
        budgetOk(turn3, turn40),
        `budget blown: turn3=${turn3} turn40=${turn40} (limit ${turn3 * 1.1})`,
      );
    } finally {
      setConvoPromptBudgetTestExtra(null);
      if (prevFlag == null) delete process.env.V2_LEARN_MODEL_REACTIONS;
      else process.env.V2_LEARN_MODEL_REACTIONS = prevFlag;
    }
  });

  it('fails the same check when a growing line is added to the prompt', async () => {
    const prevFlag = process.env.V2_LEARN_MODEL_REACTIONS;
    process.env.V2_LEARN_MODEL_REACTIONS = 'true';
    let call = 0;
    setConvoPromptBudgetTestExtra(() => {
      call += 1;
      // Grows every build so later turns exceed turn 3 by >10%.
      return 'GROW ' + 'x'.repeat(call * 40);
    });
    try {
      const tokens = await playBudgetTurns(40);
      assert.equal(tokens.length, 40);
      const turn3 = tokens[2];
      const turn40 = tokens[39];
      assert.equal(
        budgetOk(turn3, turn40),
        false,
        `expected intentional fail: turn3=${turn3} turn40=${turn40}`,
      );
    } finally {
      setConvoPromptBudgetTestExtra(null);
      if (prevFlag == null) delete process.env.V2_LEARN_MODEL_REACTIONS;
      else process.env.V2_LEARN_MODEL_REACTIONS = prevFlag;
    }
  });
});

describe('v2 convo · 30-turn free-chat budget (T7.2)', () => {
  async function playFreeBudgetTurns(n: number): Promise<number[]> {
    const inputTokens: number[] = [];
    const store = new MemoryConvoSessionStore();
    const started = await startFreeConvoSession({
      userId: 'budget-free',
      topicId: 'comida',
      store,
      newId: () => 'budget-free-sess',
    });
    let session = started.session;
    const model = createStubConvoStreamModel({
      byCandidate: () => 'Bom! E tu?',
    });
    const freeTextGrader = createStubFreeTextGrader(noFreeTextCorrection());
    for (let i = 0; i < n; i++) {
      const events: ConvoTurnStreamEvent[] = [];
      const out = await runFreeConvoTurn({
        session,
        learnerText: i === 0 ? '' : 'Sim.',
        store,
        model,
        freeTextGrader,
        emit: (e) => events.push(e),
      });
      session = out.session;
      const m = events.find((e) => e.type === 'metrics');
      if (m && m.type === 'metrics' && m.input_tokens > 0) {
        inputTokens.push(m.input_tokens);
      }
    }
    return inputTokens;
  }

  it('turn 30 input tokens stay within 10% of turn 3', async () => {
    setConvoPromptBudgetTestExtra(null);
    try {
      const tokens = await playFreeBudgetTurns(30);
      assert.equal(tokens.length, 30);
      assert.ok(budgetOk(tokens[2]!, tokens[29]!));
    } finally {
      setConvoPromptBudgetTestExtra(null);
    }
  });

  it('push + pop side thread keeps free-talk tokens flat', async () => {
    const {
      createTutorThread,
      goalsFromIds,
      pushOrReplaceSideThread,
      popSideThread,
      setThreadPendingPoint,
    } = await import('@/lib/v2/convo/tutor/threadStack');
    setConvoPromptBudgetTestExtra(null);
    try {
      const store = new MemoryConvoSessionStore();
      const started = await startFreeConvoSession({
        userId: 'budget-side',
        topicId: 'comida',
        store,
        newId: () => 'budget-side-sess',
      });
      let session = started.session;
      session.threads = [
        createTutorThread({
          type: 'topic',
          topic_slug: 'comida',
          title: 'Comida',
          goals: goalsFromIds(['g1', 'g2'], 'talk'),
        }),
      ];
      session.active_thread = 0;
      setThreadPendingPoint(session, {
        tl: 'O que queres comer?',
        eg: 'عايز تاكل إيه؟',
        goal_id: 'g1',
      });
      pushOrReplaceSideThread(
        session,
        createTutorThread({
          type: 'howto',
          topic_slug: 'estar',
          title: 'estar',
          goals: goalsFromIds(['h1'], 'teach'),
        }),
      );
      const model = createStubConvoStreamModel({
        byCandidate: () =>
          '<eg>تمام</eg><tl>Ok!</tl>',
      });
      const tokens: number[] = [];
      const freeTextGrader = createStubFreeTextGrader(noFreeTextCorrection());
      for (let i = 0; i < 12; i++) {
        if (i === 6) {
          popSideThread(session);
        }
        const events: ConvoTurnStreamEvent[] = [];
        const out = await runFreeConvoTurn({
          session,
          learnerText: i === 0 ? '' : 'Sim.',
          store,
          model,
          freeTextGrader,
          emit: (e) => events.push(e),
        });
        session = out.session;
        const m = events.find((e) => e.type === 'metrics');
        if (m && m.type === 'metrics' && m.input_tokens > 0) {
          tokens.push(m.input_tokens);
        }
      }
      assert.ok(tokens.length >= 8);
      const early = tokens[2]!;
      const late = tokens[tokens.length - 1]!;
      assert.ok(
        budgetOk(early, late),
        `side push/pop blew budget: early=${early} late=${late}`,
      );
    } finally {
      setConvoPromptBudgetTestExtra(null);
    }
  });
});

describe('RF5 · offline grader fallback and server warning guard', () => {
  it('returns immediately without network when DEEPINFRA_API_KEY is unset', async () => {
    const prevKey = process.env.DEEPINFRA_API_KEY;
    delete process.env.DEEPINFRA_API_KEY;
    try {
      const fixed = await gradeFreeTextDetailed({ answer: 'agua' });
      assert.equal(fixed.timeouts, 0);
      assert.equal(fixed.correction.has_error, true);
      assert.equal(fixed.correction.corrected_tl, 'água');

      const clean = await gradeFreeTextDetailed({ answer: 'Sim.' });
      assert.equal(clean.timeouts, 0);
      assert.equal(clean.correction.has_error, false);
    } finally {
      if (prevKey == null) delete process.env.DEEPINFRA_API_KEY;
      else process.env.DEEPINFRA_API_KEY = prevKey;
    }
  });

  it('reportServerWarning is a no-op outside production', () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
      assert.doesNotThrow(() =>
        reportServerWarning('test_tag', 'should not fire outside prod'),
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
