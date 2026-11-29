#!/usr/bin/env npx tsx
/**
 * Live Golden A on Qwen then Haiku (character model A/B).
 * Explain stays on Haiku for both runs.
 *
 *   npx tsx scripts/v2/convo-golden-a-live.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnvFile(name: string) {
  const p = resolve(process.cwd(), name);
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    let v = m[2]!;
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]!]) process.env[m[1]!] = v;
  }
}
loadEnvFile('.env.local');
loadEnvFile('.env');

process.env.GOOGLE_CLIENT_ID ??= 'test-google-id';
process.env.GOOGLE_CLIENT_SECRET ??= 'test-google-secret';
process.env.BETTER_AUTH_SECRET ??= 'test-better-auth-secret-32chars!!';
process.env.BETTER_AUTH_URL ??= 'http://localhost:3000';
process.env.ADMIN_EMAILS ??= 'admin@example.com';
process.env.MONGODB_URI ??=
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/az-talkie-test';
// Live explain — never stub.
delete process.env.V2_EXPLAIN_STUB;
process.env.V2_EXPLAIN_MODEL ??= 'haiku';

async function main() {
  if (!process.env.DEEPINFRA_API_KEY?.trim()) {
    console.error('Missing DEEPINFRA_API_KEY');
    process.exit(1);
  }
  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    console.error('Missing ANTHROPIC_API_KEY');
    process.exit(1);
  }

  const { parseConvoModelSpec } = await import('@/lib/model');
  const harness = await import('@/lib/v2/convo/golden/harness');
  const { formatGoldenTranscript, playGolden } = harness;
  const { clearExplainCache } = await import('@/lib/v2/convo/explain');
  const { resetMemoryGoalBanks } = await import('@/lib/v2/convo/goals/generate');

  const GOLDEN_A: import('@/lib/v2/convo/golden/harness').GoldenScript = {
    id: 'v5-a-directions-live',
    level: 18,
    turns: [
      {
        learner: 'عايز أتعلم الاتجاهات',
        check: { expectQuestion: false },
      },
      {
        learner: 'O café é a direita',
        check: { expectQuestion: false },
      },
      {
        learner: 'طب لو في محل وعايز أسأل دي بكام؟',
        check: { expectQuestion: false },
      },
      {
        learner: 'نجرّبها',
        check: { expectQuestion: false },
      },
      {
        learner: 'ليه à مش a؟',
        check: { expectQuestion: false },
      },
      {
        learner: 'مش عارف',
        check: { expectQuestion: false },
      },
      {
        learner: 'كفاية',
        check: { expectExit: true, expectQuestion: false },
      },
    ],
  };

  for (const label of ['qwen', 'haiku'] as const) {
    clearExplainCache();
    resetMemoryGoalBanks();
    const spec = parseConvoModelSpec(label);
    console.log(
      `\n======== GOLDEN A · ${label.toUpperCase()} (${spec.provider}:${spec.modelId}) ========`,
    );
    console.log(`V2_EXPLAIN_MODEL=${process.env.V2_EXPLAIN_MODEL}`);
    const rows = await playGolden(
      { ...GOLDEN_A, id: `${GOLDEN_A.id}-${label}` },
      { liveModel: label, structuralOnly: true, learnerGender: 'm' },
    );
    console.log(formatGoldenTranscript(GOLDEN_A.id, rows));
    for (const r of rows) {
      if (!r.ok) {
        console.log(`STRUCT FAIL T: ${r.learner} → ${r.failures.join('; ')}`);
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
