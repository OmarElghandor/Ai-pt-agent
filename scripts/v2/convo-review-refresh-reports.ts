/**
 * Re-print pack tables + critic for ready windows; write summary.
 *   V2_CONVO_PACK_MODEL=openai-compatible:anthropic/claude-sonnet-5-5 \
 *     npx tsx --env-file=.env scripts/v2/convo-review-refresh-reports.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { getPackByWindowKey } from '@/lib/v2/convoReview/packStore';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';

const KEYS = ['4-3-2', '5-4-3', '6-5-4'];

async function main() {
  if (!mongoConfigured()) process.exit(1);
  await connectMongo();
  const outDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(outDir, { recursive: true });

  const summary: string[] = [
    '# Convo-review §7.2 delivery',
    '',
    `Model env: \`${process.env.V2_CONVO_PACK_MODEL ?? 'default'}\``,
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
    let criticFails = 0;
    const criticByBeat: Record<string, { ok: boolean; reason: string }> = {};
    if (pack.status === 'ready' && pack.beats.length) {
      const c = await criticConvoPack(pack);
      criticFails = c.issues.length;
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
  summary.push('## Thinking / tokens');
  summary.push('');
  summary.push(
    '- Pack calls omit Anthropic `thinking` (Sonnet 5.5 rejects `{type:disabled}`; default = no pre-response thinking).',
  );
  summary.push(
    '- See each `build-*.md` for `json_chars` vs `out` tokens on pack/repair calls.',
  );
  summary.push('');
  summary.push('## Reports');
  summary.push('');
  summary.push(
    '- [pack-4-3-2.md](./pack-4-3-2.md) · [pack-5-4-3.md](./pack-5-4-3.md) · [pack-6-5-4.md](./pack-6-5-4.md)',
  );
  summary.push(
    '- [build-4-3-2.md](./build-4-3-2.md) · [build-5-4-3.md](./build-5-4-3.md) · [build-6-5-4.md](./build-6-5-4.md)',
  );
  summary.push(
    '- [run-w654-auto.md](./run-w654-auto.md) · [run-w654-mistakes.md](./run-w654-mistakes.md)',
  );
  writeFileSync(path.join(outDir, 'summary.md'), `${summary.join('\n')}\n`);
  console.log('Wrote summary.md');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
