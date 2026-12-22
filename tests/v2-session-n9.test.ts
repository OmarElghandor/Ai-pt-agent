import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import { buildDirectorPrompt } from '../lib/v2/session/director';
import { filterSessionReply, keepFirstQuestion } from '../lib/v2/session/filters';
import {
  flushSessionDirector,
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import { sessionRoute } from '../lib/v2/session/route';
import {
  dropTruncatedLine,
  type SessionStreamInput,
  type SessionStreamResult,
} from '../lib/v2/session/stream';
import { clearMemoryNotebooks } from '../lib/v2/session/notebook';
import { clearMemorySessions, getNourSession } from '../lib/v2/session/store';
import { loadTopicMap } from '../lib/v2/session/topicMap';
import type { NourSession } from '../lib/v2/session/types';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(id = 'nour-n9'): V2User {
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

const twoPt =
  '<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>';

const BUILD =
  'Gosto mais da primavera do que do inverno.';
const HOWTO_REPLY = [
  'هنبني الجملة كده:',
  '<pt>Gosto</pt> = بحب',
  '<pt>mais da primavera</pt> = أكتر الربيع',
  `<pt>${BUILD}</pt>`,
].join('\n');

function deps(stream: ReturnType<typeof stubStream>, extra: Record<string, unknown> = {}) {
  return {
    learnerLine: 'Learner: Omar',
    imageLookup: noImage,
    correct: async () => null,
    stream,
    ...extra,
  };
}

function baseSession(): NourSession {
  return {
    id: 'n9',
    user_id: 'n9',
    topic: 'seasons',
    layer_index: 0,
    messages: [
      { role: 'assistant', text: '<pt>Olá</pt>', at: 't' },
      { role: 'user', text: 'Olá', at: 't' },
    ],
    status: 'active',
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

describe('nour session N9', () => {
  beforeEach(() => {
    clearMemorySessions();
    clearMemoryNotebooks();
  });

  it('routes the E9 porque cases', () => {
    assert.equal(sessionRoute('Gosto do verão porque há sol.'), 'chat');
    assert.equal(sessionRoute('Porque é que dizes do?'), 'teach:why');
    assert.equal(sessionRoute('ليه do مش de؟'), 'teach:why');
  });

  it('drops a pure Egyptian line when dropPureEg is set; chat keeps one translation line', async () => {
    const filtered = filterSessionReply(
      `${twoPt}\nتمام كده.`,
      false,
      { dropPureEg: true },
    );
    assert.doesNotMatch(filtered.text, /[\u0600-\u06FF]/);
    const learner = user('chat-eg');
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Gosto do verão',
      deps: deps(stubStream(`${twoPt}\nتمام كده.`)),
    });
    const eg = result.reply
      .split('\n')
      .filter((line) => /[\u0600-\u06FF]/.test(line) && !line.includes('<pt>'));
    assert.equal(eg.length, 1);
    assert.match(result.reply, /تمام كده/);
  });

  it('keeps the Portuguese question over an Egyptian one on not_understood', () => {
    const result = keepFirstQuestion(
      'إيه اللي قلتيه؟\n<pt>Gostas do inverno?</pt>',
      null,
      true,
    );
    assert.match(result.text, /Gostas do inverno\?/);
    assert.doesNotMatch(result.text, /إيه/);
  });

  it('keeps one Egyptian line on react_arabic', async () => {
    const learner = user('react-eg');
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'أنا من إسكندرية',
      deps: deps(
        stubStream(
          'تمام، إنت من إسكندرية.\nكمان الجو حلو.\n<pt>Sou de Alexandria.</pt>\n<pt>Gostas do inverno?</pt>',
        ),
      ),
    });
    const eg = result.reply
      .split('\n')
      .filter((line) => /[\u0600-\u06FF]/.test(line) && !line.includes('<pt>'));
    assert.equal(eg.length, 1);
    assert.ok(result.session.drops.some((drop) => drop.reason === 'extra_eg_dropped'));
  });

  it('routes the E13 Franco how-to to teach:howto', () => {
    assert.equal(sessionRoute('ezzay a2ol gosto'), 'teach:howto');
    assert.equal(sessionRoute('AKOL EZAY verão'), 'teach:howto');
  });

  it('uses the follow-up template after two failed openings', async () => {
    const learner = user('follow-template');
    const first = await startNourSession({ user: learner });
    const director = async () => ({
      raw: JSON.stringify({
        summary: 'وقفنا بعد ما قال إنه من إسكندرية.',
        learner_facts: [{ text: 'أنا من إسكندرية', source_index: 1 }],
        decision: 'stay',
        block_plan: { focus: 'winter', introduce: [], recall: [], revisit: null },
        style_notes: [],
      }),
      input_tokens: 8,
      output_tokens: 8,
      cached_input_tokens: 0,
    });
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'أنا من إسكندرية',
      deps: deps(stubStream(twoPt), { director, awaitDirector: true }),
    });
    await runNourTurn({
      user: learner,
      sessionId: first.id,
      text: 'خلاص',
      deps: {
        director,
        awaitDirector: true,
        writeWeakPoints: async () => 0,
      },
    });
    let openings = 0;
    const second = await startNourSession({
      user: learner,
      deps: {
        learnerLine: 'Learner: Omar',
        opening: async () => {
          openings += 1;
          return 'not json';
        },
      },
    });
    assert.equal(openings, 2);
    assert.equal(second.follow_up, true);
    assert.equal(second.opening_diag?.path, 'followup_template');
    assert.match(second.messages[0]?.text ?? '', /Olá de novo, Omar!/);
    assert.match(
      second.messages[0]?.text ?? '',
      /Da última vez falámos sobre as estações do ano/,
    );
    assert.match(
      second.messages[0]?.text ?? '',
      /أهلاً بيك تاني! المرة اللي فاتت وقفنا عند الفصول والشتا، يلا نكمّل من هنا\./,
    );
    assert.doesNotMatch(second.messages[0]?.text ?? '', /Tudo bem/);
    assert.doesNotMatch(second.messages[0]?.text ?? '', /وقفنا بعد ما قال/);
    assert.doesNotMatch(second.messages[0]?.text ?? '', /Ontem falámos/);
  });

  it('logs a repeated first line without a second model call', async () => {
    const learner = user('repeat-line');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const stream = stubStream((_input, n) => {
      calls = n;
      if (n <= 2) {
        return '<pt>Gosto da chuva, mas não todos os dias.</pt>\n<pt>Gostas da chuva?</pt>';
      }
      return '<pt>Em Lisboa chove no inverno.</pt>\n<pt>Tens um guarda-chuva?</pt>';
    });
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Olá',
      deps: deps(stream),
    });
    const before = calls;
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Sim',
      deps: deps(stream),
    });
    assert.equal(calls, before + 1);
    const saved = await getNourSession(session.id, learner.id);
    assert.match(saved?.messages.at(-1)?.text ?? '', /Gosto da chuva/);
    assert.ok(saved?.drops.some((drop) => drop.reason === 'repeat_question'));
  });

  it('logs a thin reply without a second model call', async () => {
    const learner = user('thin');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Gosto do verão',
      deps: deps(
        stubStream((_input, n) => {
          calls = n;
          return n === 1 ? '<pt>Boa.</pt>' : twoPt;
        }),
      ),
    });
    assert.equal(calls, 1);
    assert.match(result.reply, /Boa/);
    assert.ok(result.session.drops.some((drop) => drop.reason === 'thin_reply'));
  });

  it('logs grammar_quiz when Nour asks há ou tem', async () => {
    const learner = user('quiz');
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Gosto do verão',
      deps: deps(stubStream('<pt>No verão há sol.</pt>\n<pt>há ou tem?</pt>')),
    });
    assert.ok(result.session.drops.some((drop) => drop.reason === 'grammar_quiz'));
    const choice = await startNourSession({ user: user('quiz-choice') });
    const choiceTurn = await runNourTurn({
      user: user('quiz-choice'),
      sessionId: choice.id,
      text: 'Gosto do verão',
      deps: deps(
        stubStream(
          '<pt>Na praia está calor.</pt>\n<pt>Gostas de nadar ou de comer um gelado?</pt>',
        ),
      ),
    });
    assert.equal(
      choiceTurn.session.drops.filter((drop) => drop.reason === 'grammar_quiz')
        .length,
      0,
    );
  });

  it('corrects toward the last Build sentence', async () => {
    const learner = user('build-card');
    const session = await startNourSession({ user: learner });
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'إزاي أقول بحب الربيع أكتر',
      deps: deps(stubStream(HOWTO_REPLY)),
    });
    const saved = await getNourSession(session.id, learner.id);
    assert.equal(saved?.last_build_tl, BUILD);
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'ozeio mais a primavera',
      deps: deps(stubStream(twoPt), {
        correct: async () => ({
          severity: 'error',
          corrected_tl: 'Odeio mais a primavera',
          original: 'ozeio mais a primavera',
        }),
      }),
    });
    const card = result.session.messages.find((message) => message.role === 'user' && message.correction)
      ?.correction;
    assert.equal(card?.corrected_tl, BUILD);
    assert.doesNotMatch(card?.corrected_tl ?? '', /Odeio/);
  });

  it('drops a cut last line', () => {
    const result = dropTruncatedLine(
      '<pt>No verão está calor.</pt>\n<pt>vais à pra',
      'length',
    );
    assert.equal(result.dropped, true);
    assert.doesNotMatch(result.text, /vais à pra/);
    assert.match(result.text, /No verão está calor/);
  });

  it('puts only the current and next layer in the director input', () => {
    const map = loadTopicMap('seasons');
    const prompt = buildDirectorPrompt(baseSession(), map);
    assert.match(prompt, /\bL1\b/);
    assert.match(prompt, /\bL2\b/);
    assert.doesNotMatch(prompt, /\bL3\b/);
    assert.doesNotMatch(prompt, /\bL4\b/);
    assert.doesNotMatch(prompt, /\bL5\b/);
  });

  it('does not fire an early director twice within 3 turns', async () => {
    const learner = user('early-cool');
    const session = await startNourSession({ user: learner });
    let calls = 0;
    const director = async () => {
      calls += 1;
      return {
        raw: JSON.stringify({
          summary: 'They got stuck.',
          decision: 'stay',
          block_plan: { focus: 'slow down', introduce: [], recall: [], revisit: null },
          style_notes: [],
        }),
        input_tokens: 4,
        output_tokens: 4,
        cached_input_tokens: 0,
      };
    };
    const stream = stubStream(
      '<pt>Perguntei se gostas do inverno.</pt>\n<pt>Gostas do inverno?</pt>',
    );
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'مش فاهم',
      deps: deps(stream, { director, awaitDirector: true }),
    });
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'مش فاهم',
      deps: deps(stream, { director, awaitDirector: true }),
    });
    assert.equal(calls, 1);
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'مش فاهم',
      deps: deps(stream, { director, awaitDirector: true }),
    });
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'مش فاهم',
      deps: deps(stream, { director, awaitDirector: true }),
    });
    await flushSessionDirector(session.id);
    assert.equal(calls, 1);
  });
});
