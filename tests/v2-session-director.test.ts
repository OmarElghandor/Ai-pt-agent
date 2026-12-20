import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import type { DirectorCall } from '../lib/v2/session/director';
import {
  flushSessionDirector,
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';
import { clearMemorySessions, getNourSession } from '../lib/v2/session/store';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(id = 'nour-director-user'): V2User {
  return {
    id,
    name: 'Omar',
    email: 'omar@az-talkie.local',
    gender: 'm',
  } as V2User;
}

function stubStream(reply: string) {
  return async (input: SessionStreamInput): Promise<SessionStreamResult> => {
    input.onDelta?.(reply);
    return {
      text: reply,
      metrics: {
        model: input.modelId,
        route: input.route,
        input_tokens: 40,
        output_tokens: 12,
        cached_input_tokens: 0,
        ttft_ms: 4,
        total_ms: 8,
        cost_usd: 0,
      },
    };
  };
}

const noImage = async () => new Map<string, { key: string; url: string }>();

function planJson(focus: string, facts: Array<{ text: string; source_index: number }> = []) {
  return JSON.stringify({
    summary: 'They greeted and talked about the cold.',
    learner_facts: facts,
    decision: 'stay',
    block_plan: {
      focus,
      introduce: [
        {
          tl: 'o inverno',
          meaning_ar: 'ignored',
          concept_en: 'ignored',
        },
      ],
      recall: [],
      revisit: null,
    },
    style_notes: ['vary the opener'],
  });
}

function baseDeps(director: DirectorCall) {
  return {
    learnerLine: 'Learner: Omar, gender m, level A1.',
    imageLookup: noImage,
    correct: async () => null,
    stream: stubStream('<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>'),
    director,
    awaitDirector: true,
  };
}

describe('nour session director N3', () => {
  beforeEach(() => {
    clearMemorySessions();
    delete process.env.V2_SESSION_DIRECTOR_SKIP;
  });

  it('drops a fact whose source is a Nour message', async () => {
    const learner = user();
    const session = await startNourSession({ user: learner });
    const director: DirectorCall = async () => ({
      raw: planJson('Ask about winter', [
        { text: 'lives in Lisbon', source_index: 0 },
        { text: 'from Alexandria', source_index: 1 },
      ]),
      input_tokens: 10,
      output_tokens: 10,
      cached_input_tokens: 0,
    });
    for (let i = 0; i < 6; i += 1) {
      await runNourTurn({
        user: learner,
        sessionId: session.id,
        text: 'Olá',
        deps: baseDeps(director),
      });
    }
    await flushSessionDirector(session.id);
    const after = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Olá',
      deps: baseDeps(director),
    });
    const saved = await getNourSession(session.id, learner.id);
    assert.ok(saved);
    assert.equal(saved.notebook.learner_facts.length, 1);
    assert.equal(saved.notebook.learner_facts[0]?.text, 'from Alexandria');
    assert.ok(
      saved.director_logs.some((log) =>
        log.invented_fact_drops.some((fact) => fact.text === 'lives in Lisbon'),
      ),
    );
    assert.equal(after.session.notebook.block_plan.focus, 'Ask about winter');
  });

  it('does not delay the reply and applies a slow plan one turn later', async () => {
    const learner = user('slow-director');
    const session = await startNourSession({ user: learner });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const director: DirectorCall = async () => {
      await gate;
      return {
        raw: planJson('Slow plan'),
        input_tokens: 8,
        output_tokens: 8,
        cached_input_tokens: 0,
      };
    };
    const deps = { ...baseDeps(director), awaitDirector: false };
    const started = Date.now();
    for (let i = 0; i < 6; i += 1) {
      await runNourTurn({
        user: learner,
        sessionId: session.id,
        text: 'Olá',
        deps,
      });
    }
    assert.ok(Date.now() - started < 500, 'director blocked the reply');
    const during = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Olá',
      deps,
    });
    assert.notEqual(during.session.notebook.block_plan.focus, 'Slow plan');
    release();
    await flushSessionDirector(session.id);
    const applied = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Olá',
      deps,
    });
    assert.equal(applied.session.notebook.block_plan.focus, 'Slow plan');
  });

  it('keeps the old plan after invalid JSON twice', async () => {
    const learner = user('bad-json');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const director: DirectorCall = async () => {
      calls += 1;
      return {
        raw: 'not json',
        input_tokens: 4,
        output_tokens: 2,
        cached_input_tokens: 0,
      };
    };
    const before = session.notebook.block_plan.focus;
    for (let i = 0; i < 6; i += 1) {
      await runNourTurn({
        user: learner,
        sessionId: session.id,
        text: 'Olá',
        deps: baseDeps(director),
      });
    }
    assert.equal(calls, 2);
    const saved = await getNourSession(session.id, learner.id);
    assert.equal(saved?.notebook.block_plan.focus, before);
    assert.equal(saved?.pending_director, null);
    assert.match(saved?.director_logs[0]?.validation ?? '', /invalid JSON/);
  });

  it('runs early on the second مش فاهم', async () => {
    const learner = user('early-director');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const director: DirectorCall = async () => {
      calls += 1;
      return {
        raw: planJson('After confusion'),
        input_tokens: 4,
        output_tokens: 4,
        cached_input_tokens: 0,
      };
    };
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'مش فاهم',
      deps: baseDeps(director),
    });
    assert.equal(calls, 0);
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'مش فاهم',
      deps: baseDeps(director),
    });
    assert.equal(calls, 1);
    const saved = await getNourSession(session.id, learner.id);
    assert.equal(saved?.director_logs[0]?.trigger, 'not_understood');
  });

  it('never skips the director twice in a row', async () => {
    process.env.V2_SESSION_DIRECTOR_SKIP = 'on';
    const learner = user('skip-director');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const director: DirectorCall = async () => {
      calls += 1;
      return {
        raw: planJson('Director plan'),
        input_tokens: 4,
        output_tokens: 4,
        cached_input_tokens: 0,
      };
    };
    const deps = {
      ...baseDeps(director),
      stream: stubStream('<pt>O inverno está frio.</pt>\n<pt>Gostas do inverno?</pt>'),
    };
    for (let i = 0; i < 6; i += 1) {
      await runNourTurn({
        user: learner,
        sessionId: session.id,
        text: 'Gosto o inverno e está frio',
        deps,
      });
    }
    const afterFirst = await getNourSession(session.id, learner.id);
    assert.equal(afterFirst?.director_logs.filter((log) => log.skipped).length, 1);
    assert.equal(calls, 0);
    assert.equal(afterFirst?.layer_index, 1);

    for (let i = 0; i < 6; i += 1) {
      await runNourTurn({
        user: learner,
        sessionId: session.id,
        text: 'está calor e há sol',
        deps,
      });
    }
    const afterSecond = await getNourSession(session.id, learner.id);
    assert.equal(afterSecond?.director_logs.filter((log) => log.skipped).length, 1);
    assert.equal(calls, 1);
  });
});
