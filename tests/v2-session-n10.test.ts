import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import { filterSessionReply } from '../lib/v2/session/filters';
import {
  learnerPtShare,
  questionOverlap,
  repeatsRecentQuestion,
  stuckOnPlanWord,
  buildSessionLearnerLine,
  cutPortugueseLine,
  knownSessionWords,
} from '../lib/v2/session/quality';
import {
  renderSessionMarkdown,
  scoredMetrics,
} from '../lib/v2/session/harness/report';
import { nextSimMessage } from '../lib/v2/session/harness/sim';
import { SCENARIOS } from '../lib/v2/session/harness/scenarios';
import { clearMemoryNotebooks } from '../lib/v2/session/notebook';
import {
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import { clearMemorySessions, saveNourSession } from '../lib/v2/session/store';
import { loadTopicMap } from '../lib/v2/session/topicMap';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';
import type { NourSession } from '../lib/v2/session/types';
import type { SessionConfig } from '../lib/v2/session/harness/configs';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(id = 'nour-n10'): V2User {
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

function stubStream(reply: string | ((input: SessionStreamInput, n: number) => string)) {
  let n = 0;
  return async (input: SessionStreamInput): Promise<SessionStreamResult> => {
    n += 1;
    const text = typeof reply === 'function' ? reply(input, n) : reply;
    return { text, metrics: metricsFor(input) };
  };
}

const noImage = async () => new Map<string, { key: string; url: string }>();

function deps(stream: ReturnType<typeof stubStream>) {
  return {
    learnerLine: 'Learner: Omar',
    imageLookup: noImage,
    correct: async () => null,
    stream,
  };
}

const CONFIG: SessionConfig = {
  id: 'A',
  chat: 'Qwen/Qwen3-235B-A22B-Instruct-2507',
  teach: 'Qwen/Qwen3.8-Max',
  director: 'Qwen/Qwen3.8-Max',
  skip: false,
};

function closedStub(turns: string[]): NourSession {
  const messages: NourSession['messages'] = [
    { role: 'assistant', text: '<pt>Olá, Omar!</pt>', at: 't' },
  ];
  for (const text of turns) {
    messages.push({ role: 'user', text, at: 't' });
    messages.push({
      role: 'assistant',
      text: 'هنبني الجملة كده:\n<pt>Gosto do verão?</pt>',
      at: 't',
      metrics: {
        model: 'Qwen/Qwen3.8-Max',
        route: 'teach',
        reason: 'teach:howto',
        input_tokens: 10,
        output_tokens: 4,
        cached_input_tokens: 0,
        ttft_ms: 1,
        total_ms: 2,
        cost_usd: 0,
      },
    });
  }
  return {
    id: 'n10',
    user_id: 'n10',
    topic: 'seasons',
    layer_index: 0,
    messages,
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
    day_learner_count: turns.length,
    nour_reply_count: turns.length,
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

describe('nour session N10', () => {
  beforeEach(() => {
    clearMemorySessions();
    clearMemoryNotebooks();
  });

  it('logs a free-play Arabic-only simulator message without a second call', async () => {
    let calls = 0;
    const result = await nextSimMessage({
      allowed: new Set(['ola', 'verao']),
      visible: 'Nour asked about summer',
      turn: 4,
      arabicOnlyUsed: 1,
      call: async () => {
        calls += 1;
        return 'أنا بحب الصيف';
      },
    });
    assert.equal(result.regenerated, false);
    assert.equal(calls, 1);
    assert.equal(result.simArabicOnly, true);
    assert.match(result.text, /الصيف/);
  });

  it('prints learner_pt_share 0.4 without skipping the logs', () => {
    const turns = ['Olá', 'Sim', 'أنا هنا', 'بذهب', 'الجو'];
    assert.equal(learnerPtShare(turns), 0.4);
    const md = renderSessionMarkdown({
      config: CONFIG,
      scenario: SCENARIOS.S2,
      run: 1,
      session: closedStub(turns),
      simLeaks: 0,
      review: null,
      overheadUsd: 0,
      gitCommit: 'test',
      startedAt: 't',
      learnerTurns: turns.map((text, index) => ({
        turn: index + 1,
        text,
        leak: false,
      })),
    });
    assert.doesNotMatch(md, /INVALID/);
    assert.doesNotMatch(md, /FAIL/);
    assert.match(md, /learner_pt_share: 0.40/);
  });

  it('does not count the Build header as a repeated opener', () => {
    const session = closedStub(['Como?', 'Como?', 'Como?']);
    const scored = scoredMetrics(session, null, SCENARIOS.S1);
    assert.doesNotMatch(String(scored.top_opener), /هنبني الجملة كده/);
  });

  it('replaces يا عمرو with يا عمر without a second model call', async () => {
    const learner = user('wrong-name');
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'الجو بارد',
      deps: deps(
        stubStream(
          'يا عمرو، تمام.\n<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>',
        ),
      ),
    });
    assert.match(result.reply, /عمر/);
    assert.doesNotMatch(result.reply, /عمرو/);
    assert.ok(result.session.drops.some((drop) => drop.reason === 'wrong_name'));
  });

  it('counts a reworded beach question as a repeat', () => {
    const session = closedStub([]);
    session.messages.push({
      role: 'assistant',
      text: '<pt>Em junho e setembro, vais à praia?</pt>',
      at: 't',
    });
    assert.equal(
      questionOverlap(
        'Tu vais à praia em junho e setembro?',
        'Em junho e setembro, vais à praia?',
      ) >= 0.6,
      true,
    );
    assert.equal(
      repeatsRecentQuestion(
        session,
        '<pt>Tu vais à praia em junho e setembro?</pt>',
      ),
      true,
    );
  });

  it('treats 3 questions on a praia as stuck', () => {
    const map = loadTopicMap('seasons');
    const session = closedStub([]);
    session.layer_index = 1;
    for (let i = 0; i < 3; i += 1) {
      session.messages.push({
        role: 'assistant',
        text: '<pt>Vais à praia no verão?</pt>',
        at: 't',
      });
    }
    assert.equal(stuckOnPlanWord(session, map), true);
  });

  it('trims أكيد when it opened a recent Egyptian line', async () => {
    const learner = user('eg-opener');
    const session = await startNourSession({ user: learner });
    session.messages.push({
      role: 'user',
      text: 'أنا من إسكندرية',
      at: 't',
    });
    session.messages.push({
      role: 'assistant',
      text: 'أكيد، إنت من إسكندرية.\n<pt>És de Alexandria.</pt>\n<pt>Gostas do inverno?</pt>',
      at: 't',
    });
    await saveNourSession(session);
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'الجو بارد',
      deps: deps(
        stubStream(
          'أكيد، الشتاء بارد.\n<pt>Está frio agora.</pt>\n<pt>Gostas do inverno?</pt>',
        ),
      ),
    });
    assert.doesNotMatch(result.reply, /^أكيد/);
    assert.ok(
      result.session.drops.some((drop) => drop.reason === 'eg_opener_trimmed'),
    );
  });

  it('drops a memory answer with الشاطئ when it is not in the facts', async () => {
    const learner = user('memory');
    const session = await startNourSession({ user: learner });
    session.notebook.learner_facts = [
      { text: 'Omar goes to the gym every morning.', source_index: `${session.id}:1` },
    ];
    await saveNourSession(session);
    let calls = 0;
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'فاكرة أنا بعمل إيه الصبح؟',
      deps: deps(
        stubStream(() => {
          calls += 1;
          return 'بتمشّي على الشاطئ.\n<pt>Vais ao ginásio de manhã.</pt>\n<pt>Gostas do frio?</pt>';
        }),
      ),
    });
    assert.equal(calls, 1);
    assert.doesNotMatch(result.reply, /الشاطئ/);
    assert.match(result.reply, /ginásio/);
    assert.ok(result.session.drops.some((drop) => drop.reason === 'invented_fact'));
  });

  it('fires stuck when the learner gives the same answer twice', async () => {
    const { isStuck } = await import('../lib/v2/session/quality');
    const session = closedStub([]);
    session.messages.push({ role: 'user', text: 'Gosto verão', at: 't' });
    session.messages.push({ role: 'user', text: 'Gosto verão', at: 't' });
    assert.equal(isStuck(session, loadTopicMap('seasons')), true);
  });

  it('puts December, winter on the session learner line', () => {
    const line = buildSessionLearnerLine(
      user(),
      'Learner: Omar, gender male, level A1.',
      new Date('2026-12-21T00:00:00Z'),
    );
    assert.match(line, /December, winter/);
    assert.match(line, /Omar \/ عمر/);
    assert.doesNotMatch(line, /Lisbon|Lisboa|lives in/);
  });

  it('ends two Egyptian lines as one after a regeneration', () => {
    const filtered = filterSessionReply(
      'أنا فاكرة!\nكل يوم بتصبح بتمشّي على الشاطئ.\n<pt>Vais ao ginásio?</pt>',
      false,
      { allowOneEgyptian: true, preferPortugueseQuestion: true },
    );
    const eg = filtered.text
      .split('\n')
      .filter((line) => /[\u0600-\u06FF]/.test(line) && !/<pt>/.test(line));
    assert.equal(eg.length, 1);
  });

  it('drops à pra? without a second model call', async () => {
    const learner = user('cut');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Sim',
      deps: deps(
        stubStream(() => {
          calls += 1;
          return '<pt>Quando vais à pra?</pt>';
        }),
      ),
    });
    assert.equal(calls, 1);
    assert.doesNotMatch(result.reply, /pra\?/);
    assert.ok(result.session.drops.some((drop) => drop.reason === 'truncated_line'));
  });

  it('adds a layer question to a chat reply with no question', async () => {
    const learner = user('add-q');
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Sim, está frio.',
      deps: deps(stubStream('<pt>Hoje está frio.</pt>\n<pt>O inverno é agora.</pt>')),
    });
    assert.match(result.reply, /\?/);
    assert.ok(result.session.drops.some((drop) => drop.reason === 'added_question'));
  });

  it('flags a cut Portuguese token that is not a known word', () => {
    const session = closedStub([]);
    const known = knownSessionWords(session, loadTopicMap('seasons'));
    const cut = cutPortugueseLine('<pt>Quando vais à pra?</pt>', known);
    assert.equal(cut.dropped != null, true);
  });
});
