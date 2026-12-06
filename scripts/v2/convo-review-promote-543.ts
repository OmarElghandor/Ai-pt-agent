/**
 * Re-validate flagged 5-4-3 after narration ban fix; promote if critic clean.
 */
import { writeFileSync } from 'node:fs';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { getPackByWindowKey, saveReadyPack } from '@/lib/v2/convoReview/packStore';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';
import type { ConvoPack } from '@/lib/v2/convoReview/types';

async function main() {
  if (!mongoConfigured()) throw new Error('no mongo');
  await connectMongo();
  const pack = await getPackByWindowKey('5-4-3');
  if (!pack) throw new Error('missing pack');
  console.log('loaded', pack.status, pack.beats.length);
  const v = validateConvoReviewPack(pack);
  console.log(
    'validate',
    v.ok,
    v.fatals.map((f) => `${f.code}:${f.beat_id ?? ''}:${f.message.slice(0, 80)}`),
  );
  if (!v.ok) process.exit(1);
  const c = await criticConvoPack(pack);
  console.log(
    'critic',
    c.issues.length,
    c.issues.map((i) => i.message.slice(0, 80)),
  );
  if (c.issues.length) process.exit(1);
  const ready: ConvoPack = {
    ...pack,
    status: 'ready',
    version: pack.version === 'flagged' ? '1' : pack.version,
    warnings: v.warnings.map((w) => w.message),
  };
  await saveReadyPack(ready, { force: true });
  const criticByBeat: Record<string, { ok: boolean; reason: string }> = {};
  for (const e of c.entries) criticByBeat[e.id] = { ok: e.ok, reason: e.reason };
  writeFileSync(
    'reports/convo-review/pack-5-4-3.md',
    formatPackAsTables(ready, { criticByBeat }),
  );
  console.log('promoted ready', ready.beats.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
