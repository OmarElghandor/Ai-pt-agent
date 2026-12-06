/**
 * Force-rebuild one window. Usage:
 *   V2_CONVO_PACK_MODEL=kimi:moonshotai/Kimi-K3 npx tsx --env-file=.env \
 *     scripts/v2/convo-review-rebuild-one.ts 5-4-3
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ConvoReviewPackModel } from '@/lib/v2/mongo/models';
import { ensureConvoReviewPack } from '@/lib/v2/convoReview/ensurePack';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';
import { windowDaysFromKey } from '@/lib/v2/convoReview/windowKey';
import type { PackBuildResult } from '@/lib/v2/convoReview/buildPack';

async function main() {
  const key = process.argv[2];
  if (!key) {
    console.error('Usage: convo-review-rebuild-one.ts <window-key>');
    process.exit(1);
  }
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();
  const days = windowDaysFromKey(key);
  if (!days.length) {
    console.error('bad key', key);
    process.exit(1);
  }

  // Clear stuck building lock
  await V2ConvoReviewPackModel().findOneAndUpdate(
    { window_key: key },
    {
      $set: {
        status: 'flagged',
        version: '1',
        scenes: [],
        beats: [],
        warnings: ['cleared_for_rebuild'],
      },
    },
  );

  console.log(`Building ${key} with ${process.env.V2_CONVO_PACK_MODEL}`);
  const result = await ensureConvoReviewPack({
    windowKey: key,
    windowDays: days,
    force: true,
    asyncBuild: false,
  });
  const build = result.build as PackBuildResult | undefined;
  console.log('status', result.pack.status, 'beats', result.pack.beats.length);
  const v = validateConvoReviewPack(result.pack);
  console.log(
    'validate',
    v.ok,
    v.fatals
      .slice(0, 10)
      .map((f) => `${f.code}:${f.beat_id ?? f.message.slice(0, 40)}`),
  );

  const criticByBeat: Record<string, { ok: boolean; reason: string }> = {};
  if (result.pack.beats.length) {
    try {
      const c = await criticConvoPack(result.pack);
      for (const e of c.entries) {
        criticByBeat[e.id] = { ok: e.ok, reason: e.reason };
      }
      console.log('critic issues', c.issues.length);
      if (build) build.usage.push(c.usage);
    } catch (err) {
      console.error('critic failed', err);
    }
  }

  const outDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    path.join(outDir, `pack-${key}.md`),
    formatPackAsTables(result.pack, { criticByBeat }),
  );

  const lines: string[] = [`# Build log · \`${key}\``, ''];
  lines.push(`- status: **${result.pack.status}**`);
  lines.push(`- model_env: ${process.env.V2_CONVO_PACK_MODEL ?? '(default)'}`);
  if (build) {
    const cost = build.usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0);
    const inn = build.usage.reduce((s, u) => s + u.input_tokens, 0);
    const out = build.usage.reduce((s, u) => s + u.output_tokens, 0);
    const jc = build.usage.reduce((s, u) => s + (u.json_chars ?? 0), 0);
    lines.push(`- build_ms: ${build.build_ms}`);
    lines.push(`- tokens in/out: ${inn} / ${out}`);
    lines.push(`- json_chars: ${jc}`);
    lines.push(`- cost_usd: ${cost.toFixed(4)}`);
    lines.push('');
    lines.push('## Calls');
    lines.push('');
    lines.push(
      '| label | model | thinking | in | out | json_chars | cost_usd | ms |',
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const u of build.usage) {
      lines.push(
        `| ${u.label ?? '—'} | ${u.model} | ${u.thinking ?? 'default'} | ${u.input_tokens} | ${u.output_tokens} | ${u.json_chars ?? '—'} | ${(u.cost_usd ?? 0).toFixed(4)} | ${u.duration_ms} |`,
      );
    }
    lines.push('');
    lines.push('## First-try fatals');
    lines.push('');
    for (const f of build.first_try_fatals ?? []) lines.push(`- ${f}`);
    if (!build.first_try_fatals?.length) lines.push('- (none)');
    if (build.failed_checks?.length) {
      lines.push('');
      lines.push('## Final failed checks');
      lines.push('');
      for (const f of build.failed_checks) lines.push(`- ${f}`);
    }
  }
  writeFileSync(path.join(outDir, `build-${key}.md`), `${lines.join('\n')}\n`);
  console.log(`Wrote pack-${key}.md + build-${key}.md`);
  process.exit(result.pack.status === 'ready' ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
