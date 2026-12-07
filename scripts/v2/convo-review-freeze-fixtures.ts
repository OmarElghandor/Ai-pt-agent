/**
 * Export live ready packs to tests/fixtures (no model calls).
 *
 *   npx tsx --env-file=.env scripts/v2/convo-review-freeze-fixtures.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { mongoConfigured } from '@/lib/mongo';
import { getPackByWindowKey } from '@/lib/v2/convoReview/packStore';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';

const KEYS = ['4-3-2', '5-4-3', '6-5-4'] as const;

async function main() {
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  const fixDir = path.join(process.cwd(), 'tests/fixtures/convo-review');
  const reportDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(fixDir, { recursive: true });
  mkdirSync(reportDir, { recursive: true });

  for (const key of KEYS) {
    const pack = await getPackByWindowKey(key);
    if (!pack || pack.status !== 'ready') {
      console.error(key, 'not ready:', pack?.status ?? 'missing');
      process.exit(1);
    }
    const v = validateConvoReviewPack(pack);
    const fixture = path.join(fixDir, `pack-${key}-ready.json`);
    writeFileSync(fixture, `${JSON.stringify(pack, null, 2)}\n`);
    writeFileSync(
      path.join(reportDir, `pack-${key}.md`),
      [
        `# Pack ${key}`,
        '',
        `status: ready · val_ok: ${v.ok} · beats: ${pack.beats.length} · scenes: ${pack.scenes.length}`,
        '',
        '(frozen fixture; no critic)',
        '',
        formatPackAsTables(pack),
        '',
      ].join('\n'),
    );
    console.log(key, '→', fixture, `val=${v.ok}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
