import assert from 'node:assert/strict';
import { describe, it, before } from 'node:test';

process.env.GOOGLE_CLIENT_ID ??= 'test-google-id';
process.env.GOOGLE_CLIENT_SECRET ??= 'test-google-secret';
process.env.BETTER_AUTH_SECRET ??= 'test-better-auth-secret-32chars!!';
process.env.BETTER_AUTH_URL ??= 'http://localhost:3000';
process.env.ADMIN_EMAILS ??= 'admin@example.com';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/az-talkie-test';
process.env.V2_EXPLAIN_STUB = '1';
// Harness passes suggestedWords:[] so startFree never connects.

describe('conversations v5 V9 · golden A/B/C', () => {
  let playGolden: typeof import('@/lib/v2/convo/golden/harness').playGolden;
  let formatGoldenTranscript: typeof import('@/lib/v2/convo/golden/harness').formatGoldenTranscript;
  let clearExplainCache: typeof import('@/lib/v2/convo/explain').clearExplainCache;
  let GOLDEN_A: import('@/lib/v2/convo/golden/harness').GoldenScript;
  let GOLDEN_B: import('@/lib/v2/convo/golden/harness').GoldenScript;
  let GOLDEN_C: import('@/lib/v2/convo/golden/harness').GoldenScript;

  before(async () => {
    const harness = await import('@/lib/v2/convo/golden/harness');
    const explain = await import('@/lib/v2/convo/explain');
    playGolden = harness.playGolden;
    formatGoldenTranscript = harness.formatGoldenTranscript;
    clearExplainCache = explain.clearExplainCache;

    GOLDEN_A = {
      id: 'v5-a-directions',
      level: 18,
      turns: [
        {
          learner: 'عايز أتعلم الاتجاهات',
          check: {
            expectTopicId: 'direcoes',
            expectSegments: true,
            expectQuestion: false,
          },
        },
        {
          learner: 'O café é a direita',
          modelReply:
            '<eg>آه، تقريباً — بنقولها</eg><tl>O café é à direita. E a estação?</tl>',
          check: {
            expectSegments: true,
            forbidOffLevel: true,
          },
        },
        {
          learner: 'طب لو في محل وعايز أسأل دي بكام؟',
          check: {
            expectExplainKind: 'howto',
            expectSegments: true,
            expectPendingPoint: true,
            expectQuestion: false,
          },
        },
        {
          learner: 'نجرّبها',
          check: {
            expectMinThreads: 2,
            expectPendingPoint: true,
            expectQuestion: false,
          },
        },
        {
          learner: 'ليه à مش a؟',
          check: {
            expectExplainKind: 'why',
            expectSegments: true,
            expectQuestion: false,
          },
        },
        {
          learner: 'مش عارف',
          check: {
            expectQuestion: false,
          },
        },
        {
          learner: 'كفاية',
          modelReply: '<eg>تمام، خلصنا كويس</eg><tl>Até já!</tl>',
          check: {
            expectExit: true,
            expectQuestion: false,
          },
        },
      ],
    };

    GOLDEN_B = {
      id: 'v5-b-estar-rule',
      level: 18,
      turns: [
        {
          learner: 'عايز المضارع بتاع estar',
          check: {
            expectExplainKind: 'rule',
            expectEstarTable: true,
            expectSegments: true,
            expectQuestion: false,
          },
        },
        {
          learner: 'نجرّبها',
          check: {
            expectMinThreads: 1,
            expectQuestion: false,
          },
        },
        {
          learner: 'Eu estou bem',
          modelReply:
            '<eg>حلو!</eg><tl>E tu, como estás hoje?</tl>',
          check: {
            expectQuestion: false,
          },
        },
      ],
    };

    GOLDEN_C = {
      id: 'v5-c-chat',
      level: 18,
      turns: [
        {
          learner: 'Olá, tudo bem?',
          check: {
            expectGreetingReask: true,
            expectQuestion: true,
          },
        },
        {
          learner: 'اشتغلت النهارده كتير',
          check: {
            expectQuestion: false,
          },
        },
      ],
    };
  });

  it('Golden A · directions / howto / why / exit', async () => {
    clearExplainCache();
    const rows = await playGolden(GOLDEN_A);
    console.log(formatGoldenTranscript(GOLDEN_A.id, rows));
    for (const r of rows) {
      assert.equal(r.ok, true, `${r.learner}: ${r.failures.join('; ')}`);
    }
  });

  it('Golden B · estar rule card with verified table', async () => {
    clearExplainCache();
    const rows = await playGolden(GOLDEN_B);
    console.log(formatGoldenTranscript(GOLDEN_B.id, rows));
    for (const r of rows) {
      assert.equal(r.ok, true, `${r.learner}: ${r.failures.join('; ')}`);
    }
  });

  it('Golden C · greeting then work chat', async () => {
    clearExplainCache();
    const rows = await playGolden(GOLDEN_C);
    console.log(formatGoldenTranscript(GOLDEN_C.id, rows));
    assert.equal(rows[0]!.ok, true, rows[0]!.failures.join('; '));
    assert.ok(rows[1]);
    assert.ok(rows[1]!.events.length > 0);
  });
});
