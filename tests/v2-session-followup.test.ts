import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import type { DirectorCall } from '../lib/v2/session/director';
import { runNourTurn, startNourSession } from '../lib/v2/session/orchestrator';
import { clearMemoryNotebooks, getNourNotebook } from '../lib/v2/session/notebook';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';
import { clearMemorySessions } from '../lib/v2/session/store';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(): V2User {
  return { id: 'nour-follow-user', name: 'Omar', gender: 'm' } as V2User;
}

function stubStream() {
  return async (input: SessionStreamInput): Promise<SessionStreamResult> => ({
    text: '<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>',
    metrics: {
      model: input.modelId,
      route: input.route,
      input_tokens: 20,
      output_tokens: 8,
      cached_input_tokens: 0,
      ttft_ms: 3,
      total_ms: 6,
      cost_usd: 0,
    },
  });
}

const director: DirectorCall = async ({ prompt }) => {
  const match = prompt.match(/(\d+) user: أنا من إسكندرية/);
  const source = match ? Number(match[1]) : 1;
  return {
    raw: JSON.stringify({
      summary: 'Stopped after the learner said where he is from.',
      learner_facts: [{ text: 'أنا من إسكندرية', source_index: source }],
      decision: 'stay',
      block_plan: {
        focus: 'Keep talking about winter.',
        introduce: [],
        recall: [],
        revisit: null,
      },
      style_notes: [],
    }),
    input_tokens: 10,
    output_tokens: 10,
    cached_input_tokens: 0,
  };
};

describe('nour session follow-up N4', () => {
  beforeEach(() => {
    clearMemorySessions();
    clearMemoryNotebooks();
  });

  it('opens the second session with a fact from the first', async () => {
    const learner = user();
    const first = await startNourSession({
      user: learner,
      deps: { learnerLine: 'Learner: Omar' },
    });
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'أنا من إسكندرية',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: async () => new Map(),
        correct: async () => null,
        stream: stubStream(),
        director,
        awaitDirector: true,
      },
    });
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'خلاص',
      deps: {
        learnerLine: 'Learner: Omar',
        director,
        awaitDirector: true,
        writeWeakPoints: async () => 0,
      },
    });
    const notebook = await getNourNotebook(learner.id, 'seasons');
    assert.equal(notebook?.learner_facts[0]?.text, 'أنا من إسكندرية');

    const second = await startNourSession({
      user: learner,
      deps: {
        learnerLine: 'Learner: Omar',
        opening: async () =>
          JSON.stringify({
            opening:
              '<pt>Olá outra vez.</pt>\n<pt>Vamos continuar.</pt>\nقلت إنك من إسكندرية.',
            facts_used: ['أنا من إسكندرية'],
          }),
      },
    });
    assert.equal(second.follow_up, true);
    assert.match(second.messages[0]?.text ?? '', /إسكندرية/);
  });

  it('never puts a fact that is not in the notebook into the opening', async () => {
    const learner = user();
    const first = await startNourSession({ user: learner });
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'أنا من إسكندرية',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: async () => new Map(),
        correct: async () => null,
        stream: stubStream(),
        director,
        awaitDirector: true,
      },
    });
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'خلاص',
      deps: { director, awaitDirector: true, writeWeakPoints: async () => 0 },
    });

    const second = await startNourSession({
      user: learner,
      deps: {
        learnerLine: 'Learner: Omar',
        opening: async () =>
          JSON.stringify({
            opening: '<pt>Olá.</pt>\nYou work at a bank.',
            facts_used: ['works at a bank'],
          }),
      },
    });
    assert.doesNotMatch(second.messages[0]?.text ?? '', /bank/);
    assert.equal(second.follow_up, true);
    assert.equal(second.opening_diag?.path, 'followup_template');
    assert.match(second.messages[0]?.text ?? '', /Olá de novo/);
    assert.match(
      second.messages[0]?.text ?? '',
      /Da última vez falámos sobre as estações do ano/,
    );
  });

  it('writes weak points once per close', async () => {
    const learner = user();
    let writes = 0;
    const first = await startNourSession({ user: learner });
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'Gosto o inverno',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: async () => new Map(),
        correct: async () => ({
          severity: 'error',
          corrected_tl: 'Gosto do inverno',
          original: 'Gosto o inverno',
        }),
        stream: stubStream(),
      },
    });
    const closeDeps = {
      writeWeakPoints: async () => {
        writes += 1;
        return 1;
      },
    };
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'خلاص',
      deps: closeDeps,
    });
    assert.equal(writes, 1);
    await assert.rejects(() =>
      runNourTurn({
        user: learner,
        sessionId: first.id,
        text: 'خلاص',
        deps: closeDeps,
      }),
    );
    assert.equal(writes, 1);
  });
});
