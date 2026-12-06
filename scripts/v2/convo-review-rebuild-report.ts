/**
 * Force-rebuild windows [4,3,2], [5,4,3], [6,5,4] with Sonnet and write reports.
 *
 *   npx tsx --env-file=.env scripts/v2/convo-review-rebuild-report.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { ensureConvoReviewPack } from '@/lib/v2/convoReview/ensurePack';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';
import { windowKeyFromDays } from '@/lib/v2/convoReview/windowKey';
import type { PackBuildResult } from '@/lib/v2/convoReview/buildPack';

const WINDOWS: number[][] = [
  [4, 3, 2],
  [5, 4, 3],
  [6, 5, 4],
];

function formatBuildLog(
  key: string,
  build: PackBuildResult | undefined,
): string {
  const lines: string[] = [
    `# Build log · \`${key}\``,
    '',
  ];
  if (!build) {
    lines.push('No build result (pack already ready / seed).');
    return lines.join('\n');
  }
  const cost = build.usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0);
  const inn = build.usage.reduce((s, u) => s + u.input_tokens, 0);
  const out = build.usage.reduce((s, u) => s + u.output_tokens, 0);
  const cacheR = build.usage.reduce(
    (s, u) => s + (u.cache_read_input_tokens ?? 0),
    0,
  );
  const cacheW = build.usage.reduce(
    (s, u) => s + (u.cache_creation_input_tokens ?? 0),
    0,
  );
  lines.push(`- status: **${build.pack.status}**`);
  lines.push(`- build_ms: ${build.build_ms}`);
  lines.push(`- calls: ${build.usage.length}`);
  const jsonChars = build.usage.reduce((s, u) => s + (u.json_chars ?? 0), 0);
  lines.push(`- tokens in/out: ${inn} / ${out}`);
  lines.push(`- json_chars (sum of pack/repair payloads): ${jsonChars}`);
  lines.push(
    `- thinking: ${build.usage.map((u) => `${u.label ?? '?'}=${u.thinking ?? 'default'}`).join(', ')}`,
  );
  lines.push(`- cache read/write: ${cacheR} / ${cacheW}`);
  lines.push(`- cost_usd: ${cost.toFixed(4)}`);
  lines.push('');
  lines.push('## Calls');
  lines.push('');
  lines.push(
    '| label | model | thinking | in | out | json_chars | cache_read | cache_write | cost_usd | ms |',
  );
  lines.push(
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const u of build.usage) {
    lines.push(
      `| ${u.label ?? '—'} | ${u.model} | ${u.thinking ?? 'default'} | ${u.input_tokens} | ${u.output_tokens} | ${u.json_chars ?? '—'} | ${u.cache_read_input_tokens ?? 0} | ${u.cache_creation_input_tokens ?? 0} | ${(u.cost_usd ?? 0).toFixed(4)} | ${u.duration_ms} |`,
    );
  }
  lines.push('');
  lines.push('## First-try fatals');
  lines.push('');
  if (build.first_try_fatals?.length) {
    for (const f of build.first_try_fatals) lines.push(`- ${f}`);
  } else {
    lines.push('- (none)');
  }
  lines.push('');
  lines.push('## Repair notes');
  lines.push('');
  if (build.repair_notes?.length) {
    for (const n of build.repair_notes) lines.push(`- ${n}`);
  } else {
    lines.push('- (none)');
  }
  if (build.failed_checks.length) {
    lines.push('');
    lines.push('## Final failed checks');
    lines.push('');
    for (const f of build.failed_checks) lines.push(`- ${f}`);
  }
  lines.push('');
  return lines.join('\n');
}

async function main() {
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();

  process.env.V2_CONVO_PACK_MODEL =
    process.env.V2_CONVO_PACK_MODEL?.trim() ||
    'anthropic:claude-sonnet-5-5';

  const outDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(outDir, { recursive: true });

  const summaryRows: string[] = [
    '# Sonnet rebuild summary',
    '',
    '| window | status | turns | scenes | cost_usd | ms | first-try fatals |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const days of WINDOWS) {
    const key = windowKeyFromDays(days);
    console.log(`\n=== Building ${key} ===`);
    const result = await ensureConvoReviewPack({
      windowKey: key,
      windowDays: days,
      force: true,
      forceSeeds: false,
      asyncBuild: false,
    });

    const build = result.build;
    writeFileSync(
      path.join(outDir, `build-${key}.md`),
      formatBuildLog(key, build),
    );

    let criticByBeat: Record<string, { ok: boolean; reason: string }> = {};
    if (result.pack.status === 'ready' && result.pack.beats.length) {
      const v = validateConvoReviewPack(result.pack);
      const c = await criticConvoPack(result.pack);
      for (const e of c.entries) {
        criticByBeat[e.id] = { ok: e.ok, reason: e.reason };
      }
      if (!v.ok || c.issues.length) {
        console.warn(
          `${key} ready but re-check failed:`,
          [...v.fatals, ...c.issues].map((f) => f.message),
        );
      }
    }

    writeFileSync(
      path.join(outDir, `pack-${key}.md`),
      formatPackAsTables(result.pack, { criticByBeat }),
    );

    const cost = build
      ? build.usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0)
      : 0;
    summaryRows.push(
      `| ${key} | ${result.pack.status} | ${result.pack.beats.length} | ${result.pack.scenes.length} | ${cost.toFixed(4)} | ${build?.build_ms ?? '—'} | ${(build?.first_try_fatals?.length ?? 0) || '0'} |`,
    );
    console.log(
      `Wrote pack-${key}.md + build-${key}.md status=${result.pack.status}`,
    );
  }

  writeFileSync(
    path.join(outDir, 'rebuild-summary.md'),
    summaryRows.join('\n') + '\n',
  );
  console.log('\nWrote reports/convo-review/rebuild-summary.md');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
