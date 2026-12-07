/**
 * Force-rebuild one window (paid). Requires --live.
 *
 *   npx tsx --env-file=.env scripts/v2/convo-review-rebuild-one.ts 7-6-5 --live --max-usd 1.5 --yes
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ConvoReviewPackModel } from '@/lib/v2/mongo/models';
import { ensureConvoReviewPack } from '@/lib/v2/convoReview/ensurePack';
import { confirmConvoPackLive } from '@/lib/v2/convoReview/liveConfirm';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';
import { windowDaysFromKey } from '@/lib/v2/convoReview/windowKey';
import type { PackBuildResult } from '@/lib/v2/convoReview/buildPack';

function parseArgs(argv: string[]) {
  let key = '';
  let live = false;
  let yes = false;
  let maxUsd: number | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--live') live = true;
    else if (a === '--yes' || a === '-y') yes = true;
    else if (a === '--max-usd') {
      const n = Number(argv[++i] ?? '');
      maxUsd = Number.isFinite(n) ? n : null;
    } else if (a === '--window') key = argv[++i] ?? '';
    else if (!a.startsWith('-') && !key) key = a;
  }
  return { key, live, yes, maxUsd };
}

async function main() {
  const { key, live, yes, maxUsd } = parseArgs(process.argv.slice(2));
  if (!key) {
    console.error(
      'Usage: convo-review-rebuild-one.ts <window-key> --live --max-usd <n> [--yes]',
    );
    process.exit(1);
  }
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }

  process.env.V2_CONVO_PACK_MODEL =
    process.env.V2_CONVO_PACK_MODEL?.trim() || 'anthropic:claude-sonnet-5-5';
  process.env.V2_CONVO_CRITIC_MODEL =
    process.env.V2_CONVO_CRITIC_MODEL?.trim() ||
    'openai-compatible:Qwen/Qwen3.8-Max';
  process.env.V2_CONVO_REPAIR_MODEL =
    process.env.V2_CONVO_REPAIR_MODEL?.trim() ||
    'openai-compatible:Qwen/Qwen3.8-Max';

  const ok = await confirmConvoPackLive({
    action: `rebuild ${key}`,
    live,
    yes,
    maxUsd: maxUsd ?? 1.5,
    requireMaxUsd: true,
  });
  if (!ok) process.exit(1);

  await connectMongo();
  const days = windowDaysFromKey(key);
  if (!days.length) {
    console.error('bad key', key);
    process.exit(1);
  }

  // Clear stuck building lock without wiping ready (force keepReady path).
  await V2ConvoReviewPackModel().updateMany(
    { window_key: key, status: 'building' },
    {
      $set: {
        status: 'flagged',
        version: '1',
        warnings: ['cleared_for_rebuild'],
      },
    },
  );

  console.log(
    `Building ${key} pack=${process.env.V2_CONVO_PACK_MODEL} critic=${process.env.V2_CONVO_CRITIC_MODEL} repair=${process.env.V2_CONVO_REPAIR_MODEL}`,
  );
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
  if (result.pack.beats.length && result.pack.status === 'ready') {
    try {
      const c = await criticConvoPack(result.pack);
      for (const e of c.entries) {
        criticByBeat[e.id] = { ok: e.ok, reason: e.reason };
      }
      console.log('critic issues', c.issues.length);
      if (build) build.usage.push(c.usage);
    } catch (err) {
      console.error('post-build critic failed', err);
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
  lines.push(`- pack_model: ${process.env.V2_CONVO_PACK_MODEL}`);
  lines.push(`- critic_model: ${process.env.V2_CONVO_CRITIC_MODEL}`);
  lines.push(`- repair_model: ${process.env.V2_CONVO_REPAIR_MODEL}`);
  if (build) {
    const cost = build.usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0);
    const inn = build.usage.reduce((s, u) => s + u.input_tokens, 0);
    const out = build.usage.reduce((s, u) => s + u.output_tokens, 0);
    const jc = build.usage.reduce((s, u) => s + (u.json_chars ?? 0), 0);
    const cacheR = build.usage.reduce(
      (s, u) => s + (u.cache_read_input_tokens ?? 0),
      0,
    );
    const cacheW = build.usage.reduce(
      (s, u) => s + (u.cache_creation_input_tokens ?? 0),
      0,
    );
    lines.push(`- build_ms: ${build.build_ms}`);
    lines.push(`- tokens in/out: ${inn} / ${out}`);
    lines.push(`- json_chars: ${jc}`);
    lines.push(`- cache_read / cache_write: ${cacheR} / ${cacheW}`);
    lines.push(`- cost_usd: ${cost.toFixed(4)}`);
    lines.push(`- beat_repair: ${build.beat_repair ? 'yes' : 'no'}`);
    lines.push('');
    lines.push('## Calls');
    lines.push('');
    lines.push(
      '| label | model | thinking | in | out | json_chars | cache_read | cache_write | cost_usd | ms |',
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const u of build.usage) {
      lines.push(
        `| ${u.label ?? '—'} | ${u.model} | ${u.thinking ?? 'default'} | ${u.input_tokens} | ${u.output_tokens} | ${u.json_chars ?? '—'} | ${u.cache_read_input_tokens ?? 0} | ${u.cache_creation_input_tokens ?? 0} | ${(u.cost_usd ?? 0).toFixed(4)} | ${u.duration_ms} |`,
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
