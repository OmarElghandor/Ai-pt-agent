/**
 * Re-print pack tables for ready windows; write summary.
 * Critic only with --live (costs money).
 *
 *   npx tsx --env-file=.env scripts/v2/convo-review-refresh-reports.ts
 *   npx tsx --env-file=.env scripts/v2/convo-review-refresh-reports.ts --live --yes
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { getPackByWindowKey } from '@/lib/v2/convoReview/packStore';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import { confirmConvoPackLive } from '@/lib/v2/convoReview/liveConfirm';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';

const KEYS = ['4-3-2', '5-4-3', '6-5-4'];

async function main() {
  const argv = process.argv.slice(2);
  const live = argv.includes('--live');
  const yes = argv.includes('--yes') || argv.includes('-y');

  if (!mongoConfigured()) process.exit(1);
  await connectMongo();

  if (live) {
    const ok = await confirmConvoPackLive({
      action: 'refresh-reports critic',
      live: true,
      yes,
      maxUsd: 0.5,
    });
    if (!ok) process.exit(1);
  }

  const outDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(outDir, { recursive: true });

  const summary: string[] = [
    '# Convo-review §7.2 delivery',
    '',
    `Pack model: \`${process.env.V2_CONVO_PACK_MODEL ?? 'anthropic:claude-sonnet-5-5'}\``,
    `Critic model: \`${process.env.V2_CONVO_CRITIC_MODEL ?? 'openai-compatible:Qwen/Qwen3.8-Max'}\``,
    `Repair model: \`${process.env.V2_CONVO_REPAIR_MODEL ?? 'openai-compatible:Qwen/Qwen3.8-Max'}\``,
    '',
    '| window | status | beats | scenes | validate | critic fails | speakers |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const key of KEYS) {
    const pack = await getPackByWindowKey(key);
    if (!pack) {
      summary.push(`| ${key} | missing | — | — | — | — | — |`);
      continue;
    }
    const v = validateConvoReviewPack(pack);
    let criticFails = 'skipped';
    const criticByBeat: Record<string, { ok: boolean; reason: string }> = {};
    if (live && pack.status === 'ready' && pack.beats.length) {
      const c = await criticConvoPack(pack);
      criticFails = String(c.issues.length);
      for (const e of c.entries) {
        criticByBeat[e.id] = { ok: e.ok, reason: e.reason };
      }
    }
    writeFileSync(
      path.join(outDir, `pack-${key}.md`),
      formatPackAsTables(pack, { criticByBeat }),
    );
    const speakers = [
      ...new Set(pack.beats.map((b) => b.speaker).filter(Boolean)),
    ].join(', ');
    summary.push(
      `| ${key} | ${pack.status} | ${pack.beats.length} | ${pack.scenes.length} | ${v.ok ? 'ok' : 'FAIL'} | ${criticFails} | ${speakers || '—'} |`,
    );
    console.log(key, pack.status, 'val', v.ok, 'critic', criticFails);
  }

  summary.push('');
  summary.push('## Cost controls');
  summary.push('');
  summary.push(
    '- Paid pack/critic/repair require `V2_CONVO_LIVE=1` (`--live` on scripts).',
  );
  summary.push(
    '- Daily cap: `V2_CONVO_PACK_DAILY_USD` (default 2). Backfill requires `--max-usd`.',
  );
  summary.push(
    '- Frozen fixtures: `tests/fixtures/convo-review/pack-*-ready.json`.',
  );
  summary.push('');
  summary.push('## Reports');
  summary.push('');
  summary.push(
    '- [pack-4-3-2.md](./pack-4-3-2.md) · [pack-5-4-3.md](./pack-5-4-3.md) · [pack-6-5-4.md](./pack-6-5-4.md)',
  );
  summary.push(
    '- [cost-estimate.md](./cost-estimate.md) when measured on 7-6-5.',
  );

  writeFileSync(path.join(outDir, 'summary.md'), `${summary.join('\n')}\n`);
  console.log('Wrote summary.md');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
