import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import { filterSessionReply } from '../lib/v2/session/filters';
import {
  cutPortugueseLine,
  isMemoryTurn,
  knownSessionWords,
} from '../lib/v2/session/quality';
import { clearMemoryNotebooks } from '../lib/v2/session/notebook';
import {
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import { clearMemorySessions, saveNourSession } from '../lib/v2/session/store';
import { loadTopicMap } from '../lib/v2/session/topicMap';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(id = 'nour-ui-fixes'): V2User {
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
  return async (input: SessionStreamInput): Promise<SessionStreamResult> => ({
    text: reply,
    metrics: metricsFor(input),
  });
}

const noImage = async () => new Map<string, { key: string; url: string }>();

describe('nour session leftover UI fixes', () => {
  beforeEach(() => {
    clearMemorySessions();
    clearMemoryNotebooks();
  });

  it('keeps the Egyptian memory answer and drops the other question', async () => {
    const filtered = filterSessionReply(
      'طبعاً فاكرك.\nأنت في إسكندرية، وعايز تقولي إنك فاكر إن أنا نسيتك؟\n<pt>O verão é a melhor estação para ir à praia.</pt>\n<pt>O verão é mais longo que o inverno?</pt>',
      false,
      {
        allowOneEgyptian: true,
        preferPortugueseQuestion: true,
        keepMemoryAnswer: true,
      },
    );
    assert.match(filtered.text, /أنت في إسكندرية/);
    assert.doesNotMatch(filtered.text, /mais longo que o inverno\?/);

    const learner = user('memory-keep');
    const session = await startNourSession({ user: learner });
    session.notebook.learner_facts = [
      { text: 'Lives in Alexandria', source_index: `${session.id}:1` },
    ];
    await saveNourSession(session);
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'فاكرة أنا منين؟',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(
          'طبعاً فاكرك.\nأنت في إسكندرية، وعايز تقولي إنك فاكر إن أنا نسيتك؟\n<pt>O verão é a melhor estação para ir à praia.</pt>\n<pt>O verão é mais longo que o inverno?</pt>',
        ),
      },
    });
    assert.match(result.reply, /أنت في إسكندرية/);
  });

  it('answers a pending wrap turn before the close line', async () => {
    const learner = user('wrap-answer');
    const session = await startNourSession({ user: learner });
    session.pending_director = session.notebook;
    session.pending_director_decision = 'wrap';
    await saveNourSession(session);
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'إزاي أقول بحب الربيع أكتر من الشتا؟',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(
          [
            'هنبني الجملة كده:',
            '<pt>Gosto</pt> = بحب',
            '<pt>mais da primavera</pt> = أكتر الربيع',
            '<pt>Gosto mais da primavera do que do inverno.</pt>',
          ].join('\n'),
        ),
      },
    });
    const texts = result.session.messages.map((message) => message.text);
    const answerAt = texts.findIndex((text) => /Gosto mais da primavera/.test(text));
    const closeAt = texts.findIndex((text) => /Já sabes falar das quatro estações/.test(text));
    assert.ok(answerAt >= 0);
    assert.ok(closeAt > answerAt);
    assert.equal(result.closed, true);
    assert.equal(result.session.status, 'closed');
    assert.match(result.reply, /Gosto mais da primavera/);
  });

  it('drops cut and broken Portuguese lines and logs them', async () => {
    const learner = user('cut-lines');
    const session = await startNourSession({ user: learner });
    const known = knownSessionWords(session, loadTopicMap('seasons'));
    for (const line of [
      '<pt>Vais à pra no verão?</pt>',
      '<pt>A praia é.</pt>',
      '<pt>não-se gostas</pt>',
    ]) {
      const cut = cutPortugueseLine(line, known);
      assert.equal(cut.dropped != null, true, line);
    }

    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Sim',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(
          '<pt>Hoje está frio.</pt>\n<pt>Vais à pra no verão?</pt>\n<pt>A praia é.</pt>\n<pt>Gostas do inverno?</pt>',
        ),
      },
    });
    assert.doesNotMatch(result.reply, /pra no verão/);
    assert.doesNotMatch(result.reply, /A praia é\./);
    assert.ok(result.session.drops.some((drop) => drop.reason === 'truncated_line'));
  });

  it('keeps a Portuguese line whose last word is a place name', () => {
    const known = knownSessionWords(
      {
        messages: [],
        word_facts: [],
      } as never,
      loadTopicMap('seasons'),
    );
    const cut = cutPortugueseLine('<pt>Sou de Alexandria.</pt>', known);
    assert.equal(cut.dropped, null);
  });

  it('detects mid-sentence memory probes and keeps the Egyptian answer', async () => {
    assert.equal(isMemoryTurn('طيب فاكرة أنا منين؟'), true);
    assert.equal(isMemoryTurn('ممكن تقولي أنا بعمل إيه الصبح؟'), true);
    assert.equal(isMemoryTurn('منين أنا؟'), true);
    assert.equal(isMemoryTurn('Gosto do verão'), false);

    const learner = user('memory-mid');
    const session = await startNourSession({ user: learner });
    session.notebook.learner_facts = [
      { text: 'Lives in Alexandria', source_index: `${session.id}:1` },
    ];
    await saveNourSession(session);
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'طيب فاكرة أنا منين؟',
      deps: {
        learnerLine: 'Learner: Omar',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(
          'طبعاً فاكرك.\nأنت في إسكندرية، وعايز تقولي إنك فاكر إن أنا نسيتك؟\n<pt>O verão é a melhor estação para ir à praia.</pt>\n<pt>O verão é mais longo que o inverno?</pt>',
        ),
      },
    });
    assert.match(result.reply, /أنت في إسكندرية/);
    assert.doesNotMatch(result.reply, /mais longo que o inverno\?/);
  });

  it('keeps short valid known Portuguese lines', () => {
    const known = knownSessionWords(
      {
        messages: [],
        word_facts: [],
      } as never,
      loadTopicMap('seasons'),
    );
    assert.equal(cutPortugueseLine('<pt>Sim.</pt>', known).dropped, null);
    assert.equal(
      cutPortugueseLine('<pt>Gostas do inverno?</pt>', known).dropped,
      null,
    );
  });
});
