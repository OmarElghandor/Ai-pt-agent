import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import {
  mergeLearnerFacts,
  validateDirectorOutput,
} from '../lib/v2/session/director';
import { filterSessionReply } from '../lib/v2/session/filters';
import { followUpOpeningAllowed } from '../lib/v2/session/followup';
import {
  flushSessionDirector,
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import { sessionRoute } from '../lib/v2/session/route';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';
import { clearMemorySessions, getNourSession } from '../lib/v2/session/store';
import { loadTopicMap } from '../lib/v2/session/topicMap';
import type { NourSession } from '../lib/v2/session/types';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(id = 'nour-n7'): V2User {
  return { id, name: 'Omar', gender: 'm' } as V2User;
}

function stubStream(reply: string | ((input: SessionStreamInput) => string)) {
  return async (input: SessionStreamInput): Promise<SessionStreamResult> => {
    const text = typeof reply === 'function' ? reply(input) : reply;
    return {
      text,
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

function baseSession(): NourSession {
  return {
    id: 'n7',
    user_id: 'n7',
    topic: 'seasons',
    layer_index: 0,
    messages: [
      { role: 'assistant', text: '<pt>Olá</pt>', at: 't' },
      { role: 'user', text: 'Olá', at: 't' },
    ],
    status: 'active',
    word_facts: [
      {
        tl: 'o inverno',
        heard: 2,
        used: 0,
        struggled: false,
        recalled: false,
        shown: true,
      },
    ],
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
    day_key: '2026-12-20',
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

function directorJson(extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    summary: 'They talked about winter.',
    new_facts: [],
    decision: 'stay',
    block_plan: {
      focus: 'Ask about winter',
      introduce: [],
      recall: [],
      revisit: null,
    },
    style_notes: [],
    ...extra,
  });
}

describe('nour session N7', () => {
  beforeEach(() => {
    clearMemorySessions();
  });

  it('routes Arabic facts, not-understood, and howto separately', () => {
    assert.equal(sessionRoute('أنا من إسكندرية'), 'react_arabic');
    assert.equal(sessionRoute('مش فاهم'), 'not_understood');
    assert.equal(sessionRoute('إزاي أقول بحب الصيف'), 'teach:howto');
    assert.equal(sessionRoute('ليه do مش de؟'), 'teach:why');
    assert.equal(sessionRoute('Gosto do verão'), 'chat');
  });

  it('keeps one Egyptian line on a react_arabic reply', async () => {
    const learner = user('react');
    const session = await startNourSession({ user: learner });
    let model = '';
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'أنا من إسكندرية',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: async (input) => {
          model = input.modelId;
          return stubStream(
            'تمام، إنت من إسكندرية.\nبنقولها: <pt>Sou de Alexandria.</pt>\n<pt>E em Lisboa está frio.</pt>\n<pt>Gostas do inverno?</pt>',
          )(input);
        },
      },
    });
    assert.match(model, /235B/);
    assert.equal(result.metrics?.reason, 'react_arabic');
    const lines = result.reply.split('\n');
    assert.equal(lines.filter((line) => !line.includes('<pt>')).length, 1);
    assert.ok(lines.some((line) => line.includes('Sou de Alexandria')));
  });

  it('accumulates facts and rejects session notes', () => {
    const session = baseSession();
    const map = loadTopicMap('seasons');
    const first = validateDirectorOutput(
      directorJson({
        new_facts: [{ text: 'from Alexandria', source_index: 1 }],
      }),
      session,
      map,
    );
    assert.equal(first.ok, true);
    if (!first.ok) return;
    session.notebook.learner_facts = first.value.notebook.learner_facts;
    const second = validateDirectorOutput(
      directorJson({
        new_facts: [{ text: 'goes to the gym', source_index: 1 }],
      }),
      session,
      map,
    );
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.value.notebook.learner_facts.length, 2);
    const rejected = validateDirectorOutput(
      directorJson({
        new_facts: [{ text: 'Omar said خلاص', source_index: 1 }],
      }),
      session,
      map,
    );
    assert.equal(rejected.ok, true);
    if (!rejected.ok) return;
    assert.equal(rejected.value.invented[0]?.text, 'Omar said خلاص');
    const merged = mergeLearnerFacts(
      second.value.notebook.learner_facts,
      [],
    );
    assert.equal(merged.length, 2);
  });

  it('rejects a follow-up opening that quotes a learner sentence', () => {
    const ok = followUpOpeningAllowed(
      "<pt>Olá outra vez.</pt>\n<pt>Lembras-te do gosto de gelado porque calor?</pt>\nنكمل؟",
      [],
      [],
      ['gosto de gelado porque calor'],
    );
    assert.equal(ok, false);
  });

  it('keeps a recall word heard twice', () => {
    const session = baseSession();
    const checked = validateDirectorOutput(
      directorJson({
        block_plan: {
          focus: 'Recall winter',
          introduce: [],
          recall: ['o inverno'],
          revisit: null,
        },
      }),
      session,
      loadTopicMap('seasons'),
    );
    assert.equal(checked.ok, true);
    if (!checked.ok) return;
    assert.deepEqual(checked.value.notebook.block_plan.recall, ['o inverno']);
  });

  it('fails validation when decision is missing', () => {
    const raw = JSON.stringify({
      summary: 'They talked.',
      block_plan: { focus: 'x', introduce: [], recall: [], revisit: null },
    });
    const checked = validateDirectorOutput(raw, baseSession(), loadTopicMap('seasons'));
    assert.equal(checked.ok, false);
  });

  it('drops a sim ou não style note', () => {
    const checked = validateDirectorOutput(
      directorJson({ style_notes: ['ask only sim ou não'] }),
      baseSession(),
      loadTopicMap('seasons'),
    );
    assert.equal(checked.ok, true);
    if (!checked.ok) return;
    assert.deepEqual(checked.value.notebook.style_notes, []);
    assert.ok(checked.value.dropped_words.some((word) => word.startsWith('style:')));
  });

  it('forces next_layer after 2 blocks with no struggle', async () => {
    const learner = user('pace');
    const session = await startNourSession({ user: learner });
    const saved = await getNourSession(session.id, learner.id);
    assert.ok(saved);
    saved.blocks_in_layer = 2;
    const { saveNourSession } = await import('../lib/v2/session/store');
    await saveNourSession(saved);
    const director = async () => ({
      raw: directorJson({ decision: 'stay' }),
      input_tokens: 8,
      output_tokens: 8,
      cached_input_tokens: 0,
    });
    for (let i = 0; i < 6; i += 1) {
      await runNourTurn({
        user: learner,
        sessionId: session.id,
        text: 'Está frio',
        deps: {
          learnerLine: 'Learner: Omar',
          imageLookup: noImage,
          correct: async () => null,
          stream: stubStream('<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>'),
          director,
          awaitDirector: true,
        },
      });
    }
    await flushSessionDirector(session.id);
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Está frio',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream('<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>'),
        director,
        awaitDirector: true,
      },
    });
    const after = await getNourSession(session.id, learner.id);
    assert.equal(after?.layer_index, 1);
    assert.ok(
      after?.director_logs.some((log) => log.validation.includes('forced_next_layer')),
    );
  });

  it('logs a repeated question without a second model call', async () => {
    const learner = user('repeat');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const stream = async (input: SessionStreamInput) => {
      calls += 1;
      const text =
        calls <= 2
          ? '<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>'
          : '<pt>Em Lisboa está frio.</pt>\n<pt>Tens um casaco?</pt>';
      return stubStream(text)(input);
    };
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Olá',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream,
      },
    });
    const before = calls;
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Sim',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream,
      },
    });
    assert.equal(calls, before + 1);
    const saved = await getNourSession(session.id, learner.id);
    assert.ok(saved?.drops.some((drop) => drop.reason === 'repeat_question'));
  });

  it('still filters a closed question the same way', () => {
    const reply = '<pt>Gostas do verão?</pt>';
    assert.equal(filterSessionReply(reply, false).text, reply);
  });
});
