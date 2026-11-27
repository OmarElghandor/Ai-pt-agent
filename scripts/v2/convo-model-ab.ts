#!/usr/bin/env npx tsx
/**
 * Play v5 golden conversation scripts (stub path) and print transcripts
 * labelled for Qwen vs Haiku model targets.
 *
 *   npx tsx scripts/v2/convo-model-ab.ts
 */
process.env.GOOGLE_CLIENT_ID ??= 'test-google-id';
process.env.GOOGLE_CLIENT_SECRET ??= 'test-google-secret';
process.env.BETTER_AUTH_SECRET ??= 'test-better-auth-secret-32chars!!';
process.env.BETTER_AUTH_URL ??= 'http://localhost:3000';
process.env.ADMIN_EMAILS ??= 'admin@example.com';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/az-talkie-test';
process.env.V2_EXPLAIN_STUB = '1';

async function main() {
  const { parseConvoModelSpec } = await import('@/lib/model');
  const harness = await import('@/lib/v2/convo/golden/harness');
  const { formatGoldenTranscript, playGolden } = harness;
  const { clearExplainCache } = await import('@/lib/v2/convo/explain');

  const GOLDEN_A: import('@/lib/v2/convo/golden/harness').GoldenScript = {
    id: 'v5-a-directions',
    level: 18,
    turns: [
      { learner: 'عايز أتعلم الاتجاهات', check: { expectTopicId: 'direcoes', expectQuestion: false } },
      {
        learner: 'O café é a direita',
        modelReply:
          '<eg>آه</eg><tl>O café é à direita. E a estação?</tl>',
        check: { expectQuestion: false },
      },
      {
        learner: 'طب لو في محل وعايز أسأل دي بكام؟',
        check: { expectExplainKind: 'howto', expectQuestion: false },
      },
      { learner: 'كفاية', check: { expectExit: true, expectQuestion: false } },
    ],
  };

  const GOLDEN_B: import('@/lib/v2/convo/golden/harness').GoldenScript = {
    id: 'v5-b-estar-rule',
    level: 18,
    turns: [
      {
        learner: 'عايز المضارع بتاع estar',
        check: {
          expectExplainKind: 'rule',
          expectEstarTable: true,
          expectQuestion: false,
        },
      },
    ],
  };

  const GOLDEN_C: import('@/lib/v2/convo/golden/harness').GoldenScript = {
    id: 'v5-c-chat',
    level: 18,
    turns: [
      {
        learner: 'Olá, tudo bem?',
        check: { expectGreetingReask: true },
      },
    ],
  };

  for (const label of ['qwen', 'haiku'] as const) {
    const spec = parseConvoModelSpec(label);
    console.log(`\n======== ${label.toUpperCase()} (${spec.provider}:${spec.modelId}) ========`);
    for (const script of [GOLDEN_A, GOLDEN_B, GOLDEN_C]) {
      clearExplainCache();
      const rows = await playGolden({
        ...script,
        id: `${script.id}-${label}`,
      });
      console.log(formatGoldenTranscript(script.id, rows));
      const failed = rows.filter((r) => !r.ok);
      console.log(failed.length ? `FAIL ${failed.length}/${rows.length}` : 'OK');
    }
  }

  console.log(
    '\nScene goldens unchanged — run tests/v2-scenes-r4.test.ts with project .env loaded.',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
