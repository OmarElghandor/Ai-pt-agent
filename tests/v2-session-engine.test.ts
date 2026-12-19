import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import { filterSessionReply, keepFirstQuestion } from '../lib/v2/session/filters';
import {
  flushSessionDirector,
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';
import { clearMemorySessions, getNourSession } from '../lib/v2/session/store';
import type { SessionMetrics } from '../lib/v2/session/types';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(): V2User {
  return {
    id: 'nour-session-test-user',
    name: 'Omar',
    email: 'omar@az-talkie.local',
    emailVerified: true,
    image: null,
    role: 'learner',
    gender: 'm',
    username: 'omar',
    native_lang: 'ar',
    target_lang: 'pt',
    coach_dialect: 'eg',
    motivations: [],
    proficiency: 'A1',
    reminders: { enabled: false, hour: 20 },
    onboarded_at: null,
    langify_user_id: null,
    timezone: 'Africa/Cairo',
    ui_locale: 'ar-EG',
    active_course: 'arz-pt-PT-portugal',
    ai_consent_at: null,
    streak: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  } as V2User;
}

function metricsFor(input: SessionStreamInput): SessionMetrics {
  const chars =
    input.system.length +
    input.messages.reduce((sum, message) => sum + message.content.length, 0);
  return {
    model: input.modelId,
    route: input.route,
    input_tokens: chars,
    output_tokens: 24,
    cached_input_tokens: 0,
    ttft_ms: 5,
    total_ms: 12,
    cost_usd: 0,
  };
}

function stubStream(replyFor: (input: SessionStreamInput, n: number) => string) {
  let n = 0;
  return async (input: SessionStreamInput): Promise<SessionStreamResult> => {
    n += 1;
    const text = replyFor(input, n);
    input.onDelta?.(text);
    return { text, metrics: metricsFor(input) };
  };
}

const noImage = async () => new Map<string, { key: string; url: string }>();

describe('nour session engine N2', () => {
  beforeEach(() => {
    clearMemorySessions();
  });

  it('keeps only the first question', () => {
    const result = keepFirstQuestion(
      '<pt>Gostas do inverno?</pt>\n<pt>E do verão?</pt>',
    );
    assert.match(result.text, /Gostas do inverno\?/);
    assert.doesNotMatch(result.text, /verão/);
    assert.equal(result.drops[0]?.reason, 'extra_question');
  });

  it('drops a você line and logs it', () => {
    const result = filterSessionReply(
      '<pt>Olá!</pt>\n<pt>Você gosta do inverno?</pt>\n<pt>E tu?</pt>',
      false,
    );
    assert.match(result.text, /Olá/);
    assert.doesNotMatch(result.text, /você/i);
    assert.ok(result.drops.some((drop) => drop.reason.startsWith('brazilian:')));
  });

  it('keeps input size flat across 30 stub turns', async () => {
    const learner = user();
    const session = await startNourSession({ user: learner });
    const tokens: number[] = [];
    for (let i = 1; i <= 30; i += 1) {
      const result = await runNourTurn({
        user: learner,
        sessionId: session.id,
        text: `Está frio ${i}`,
        deps: {
          learnerLine: 'Learner: Omar, gender m, level A1.',
          imageLookup: noImage,
          correct: async () => null,
          stream: stubStream(() => '<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>'),
        },
      });
      tokens.push(result.metrics?.input_tokens ?? 0);
    }
    const turn10 = tokens[9]!;
    const turn30 = tokens[29]!;
    assert.ok(turn10 > 0);
    const drift = Math.abs(turn30 - turn10) / turn10;
    assert.ok(drift <= 0.15, `turn 30 drifted ${(drift * 100).toFixed(1)}% from turn 10`);
  });

  it('cards a plan word once', async () => {
    const learner = user();
    const session = await startNourSession({ user: learner });
    const deps = {
      learnerLine: 'Learner: Omar, gender m, level A1.',
      imageLookup: noImage,
      correct: async () => null,
      stream: stubStream(() => '<pt>O inverno é frio.</pt>\n<pt>Gostas do inverno?</pt>'),
    };
    const first = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Olá',
      deps,
    });
    const firstCards = first.session.messages.at(-1)?.cards ?? [];
    assert.equal(firstCards.filter((card) => card.tl === 'o inverno').length, 1);
    const second = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Sim',
      deps,
    });
    const secondCards = second.session.messages.at(-1)?.cards ?? [];
    assert.equal(secondCards.filter((card) => card.tl === 'o inverno').length, 0);
  });

  it('counts heard, used and struggled on a scripted stub', async () => {
    const learner = user();
    const session = await startNourSession({ user: learner });
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Olá',
      deps: {
        learnerLine: 'Learner: Omar, gender m, level A1.',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(() => '<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>'),
      },
    });
    await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'Gosto o inverno',
      deps: {
        learnerLine: 'Learner: Omar, gender m, level A1.',
        imageLookup: noImage,
        correct: async () => ({
          severity: 'error',
          corrected_tl: 'Gosto do inverno',
          original: 'Gosto o inverno',
        }),
        stream: stubStream(() => '<pt>Boa.</pt>\n<pt>Está frio hoje?</pt>'),
      },
    });
    const saved = await getNourSession(session.id, learner.id);
    assert.ok(saved);
    const winter = saved.word_facts.find((fact) => fact.tl === 'o inverno');
    const cold = saved.word_facts.find((fact) => fact.tl === 'está frio');
    assert.ok(winter && winter.heard >= 1);
    assert.equal(winter?.used, 1);
    assert.equal(winter?.struggled, true);
    assert.ok(cold && cold.heard >= 1);
    assert.equal(saved.corrections.length, 1);
  });

  it('closes on خلاص with the map line', async () => {
    const learner = user();
    const session = await startNourSession({ user: learner });
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'خلاص',
      deps: {
        learnerLine: 'Learner: Omar, gender m, level A1.',
        imageLookup: noImage,
        correct: async () => null,
        stream: stubStream(() => '<pt>should not run</pt>'),
      },
    });
    assert.equal(result.closed, true);
    assert.equal(result.session.status, 'closed');
    assert.match(result.reply, /quatro estações/);
    assert.ok(result.session.end_summary);
  });
});
