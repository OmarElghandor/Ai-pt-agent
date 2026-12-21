import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import {
  buildSessionLearnerLine,
  masculineSelfForm,
  namedCityWithoutLearner,
  replaceWrongName,
  wrongNameHits,
} from '../lib/v2/session/quality';
import { renderSessionMarkdown } from '../lib/v2/session/harness/report';
import { SCENARIOS } from '../lib/v2/session/harness/scenarios';
import { clearMemoryNotebooks } from '../lib/v2/session/notebook';
import {
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import { clearMemorySessions } from '../lib/v2/session/store';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';
import type { NourSession } from '../lib/v2/session/types';
import type { SessionConfig } from '../lib/v2/session/harness/configs';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(id = 'nour-n11'): V2User {
  return { id, name: 'Omar', gender: 'm' } as V2User;
}

function metricsFor(input: SessionStreamInput): SessionStreamResult['metrics'] {
  return {
    model: input.modelId,
    route: input.route,
    input_tokens: 40,
    output_tokens: 12,
    cached_input_tokens: 0,
    ttft_ms: 4,
    total_ms: 8,
    cost_usd: 0,
  };
}

function stubStream(reply: string) {
  let n = 0;
  const stream = async (input: SessionStreamInput): Promise<SessionStreamResult> => {
    n += 1;
    return { text: reply, metrics: metricsFor(input) };
  };
  return { stream, calls: () => n };
}

const noImage = async () => new Map<string, { key: string; url: string }>();

const CONFIG: SessionConfig = {
  id: 'A',
  chat: 'Qwen/Qwen3-235B-A22B-Instruct-2507',
  teach: 'Qwen/Qwen3.8-Max',
  director: 'Qwen/Qwen3.8-Max',
  skip: false,
};

function closedStub(): NourSession {
  return {
    id: 'n11',
    user_id: 'n11',
    topic: 'seasons',
    layer_index: 0,
    messages: [
      { role: 'assistant', text: '<pt>Olá, Omar!</pt>', at: 't' },
      { role: 'user', text: 'Olá', at: 't' },
      {
        role: 'assistant',
        text: '<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>',
        at: 't',
      },
    ],
    status: 'closed',
    word_facts: [],
    corrections: [],
    events: [],
    notebook: {
      summary: '',
      learner_facts: [],
      block_plan: { focus: 'x', introduce: [], recall: [], revisit: null },
      style_notes: [],
    },
    metrics: [],
    director_logs: [],
    drops: [],
    end_summary: null,
    day_key: '2026-12-21',
    day_learner_count: 1,
    nour_reply_count: 1,
    not_understood_in_block: 0,
    arabic_only_streak: 0,
    last_director_message_index: 0,
    pending_director: null,
    pending_director_decision: null,
    pending_director_log: null,
    director_skip_streak: 0,
    recall_armed_at: null,
    weak_points_written: false,
    follow_up: false,
    blocks_in_layer: 0,
  };
}

describe('nour session N11', () => {
  beforeEach(() => {
    clearMemorySessions();
    clearMemoryNotebooks();
  });

  it('leaves شمس مش ما من لما unchanged and replaces يا عمرو with يا عمر', () => {
    const arabic = 'عمر';
    for (const line of ['فيه شمس', 'مش كل يوم', 'ما تقولش', 'من هنا', 'لما تقارن']) {
      assert.equal(replaceWrongName(line, arabic), line);
      assert.deepEqual(wrongNameHits(line, arabic), []);
    }
    assert.equal(replaceWrongName('يا عمرو', arabic), 'يا عمر');
    assert.equal(replaceWrongName('يا عمرو، تمام.', arabic), 'يا عمر، تمام.');
  });

  it('a turn does not call the chat model twice', async () => {
    const learner = user('once');
    const session = await startNourSession({ user: learner });
    const stub = stubStream(
      'يا عمرو، تمام.\n<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>',
    );
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'الجو بارد',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stub.stream,
      },
    });
    assert.equal(stub.calls(), 1);
  });

  it('the report has no INVALID and no FAIL', () => {
    const md = renderSessionMarkdown({
      config: CONFIG,
      scenario: SCENARIOS.S1,
      run: 1,
      session: closedStub(),
      simLeaks: 0,
      review: null,
      overheadUsd: 0,
      gitCommit: 'test',
      startedAt: 't',
      learnerTurns: [{ turn: 1, text: 'Olá', leak: false }],
    });
    assert.doesNotMatch(md, /INVALID/);
    assert.doesNotMatch(md, /FAIL/);
    assert.match(md, /## Checklist/);
    assert.match(md, /learner_pt_share/);
  });

  it('the learner line has no place', () => {
    const line = buildSessionLearnerLine(
      user(),
      'Learner: Omar, gender male, level A1. lives in Lisbon.',
      new Date('2026-12-21T00:00:00Z'),
    );
    assert.match(line, /Omar \/ عمر/);
    assert.match(line, /gender male/);
    assert.match(line, /December, winter/);
    assert.doesNotMatch(line, /Lisbon|Lisboa|lives in/);
  });

  it('logs a Nour line that names Lisboa when the learner never did', async () => {
    const learner = user('city');
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Sim',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(
          '<pt>Em Lisboa está frio.</pt>\n<pt>Gostas do inverno?</pt>',
        ).stream,
      },
    });
    assert.ok(result.session.drops.some((drop) => drop.reason === 'named_city'));
    assert.equal(
      namedCityWithoutLearner(result.reply, result.session),
      'Lisboa',
    );
  });

  it('logs a masculine self-form', async () => {
    const learner = user('masc');
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'الجو بارد',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(
          'أنا متحمس.\n<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>',
        ).stream,
      },
    });
    assert.equal(masculineSelfForm(result.reply), 'متحمس');
    assert.ok(
      result.session.drops.some((drop) => drop.reason === 'masculine_self'),
    );
  });
});
