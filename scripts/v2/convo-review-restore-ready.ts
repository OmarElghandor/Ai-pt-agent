/**
 * Restore 4-3-2 / 5-4-3 to ready from current flagged bodies + 1-beat fixes.
 * Archives the unfixed body as flagged_attempt first.
 *
 *   npx tsx --env-file=.env scripts/v2/convo-review-restore-ready.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  ensureConvoReviewPackIndexes,
  getPackByWindowKey,
  insertFlaggedAttempt,
  saveReadyPack,
} from '@/lib/v2/convoReview/packStore';
import { formatPackAsTables } from '@/lib/v2/convoReview/printPack';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';
import type { ConvoBeat, ConvoPack } from '@/lib/v2/convoReview/types';

function fix432(pack: ConvoPack): ConvoPack {
  const beats = pack.beats.map((b) => {
    if (b.id !== 'w4.s4.b14') return b;
    const hasBolo = b.accepted.some((a) => /\bbolo\b/i.test(a.tl));
    if (hasBolo) return b;
    // Keep ≤5 accepted: replace last slot with bolo
    const next = [...b.accepted];
    if (next.length >= 5) next[next.length - 1] = { tl: 'Queria um bolo, por favor.' };
    else next.push({ tl: 'Queria um bolo, por favor.' });
    return { ...b, accepted: next };
  });
  return { ...pack, beats };
}

function fix543(pack: ConvoPack): ConvoPack {
  const beats = [...pack.beats];
  const idx = beats.findIndex((b) => b.id === 'w5.s1.b7');
  if (idx < 0) return pack;
  const b7 = beats[idx]!;
  // Keep act (learner asks Quanto é?); next beat's character line must answer it.
  beats[idx] = {
    ...b7,
    kind: 'act',
    next_line: b7.next_line || 'Aqui está a conta.',
  };

  const already = beats.some(
    (b) =>
      b.scene === b7.scene &&
      /conta/i.test(b.line_tl || '') &&
      b.id !== b7.id,
  );
  if (!already) {
    const payBeat: ConvoBeat = {
      id: 'w5.s1.b7b',
      scene: b7.scene,
      kind: 'reply',
      speaker: 'manuel',
      narration_eg: 'مانويل حطلك ورقة الحساب وإنت جهزت تدفع.',
      line_tl: 'Aqui está a conta.',
      accepted: [{ tl: 'Pronto, obrigado.' }, { tl: 'Obrigado.' }],
      hint_eg: 'خدت الحساب ودفعت، اشكره',
      targets: [{ item_id: 'phrase.ok_thanks', skill: 'speaking' }],
    };
    beats.splice(idx + 1, 0, payBeat);
  }
  return { ...pack, beats };
}

async function restoreOne(
  key: string,
  fix: (p: ConvoPack) => ConvoPack,
): Promise<void> {
  const live = await getPackByWindowKey(key);
  if (!live) {
    console.error(key, 'missing');
    return;
  }

  await insertFlaggedAttempt(live, {
    warnings: live.warnings ?? ['pre_restore_archive'],
  });

  let pack = fix({
    ...live,
    status: 'draft',
    version: '1',
    warnings: [],
  });

  const v = validateConvoReviewPack(pack);
  if (!v.ok) {
    console.error(key, 'validate still failing — not promoting');
    console.error(v.fatals.map((f) => `${f.code}: ${f.message}`));
    return;
  }
  console.log(key, 'validate ok — promoting (critic deferred to rebuild)');

  pack = { ...pack, status: 'ready', version: '1' };
  await saveReadyPack(pack, { force: true });

  const outDir = path.join(process.cwd(), 'reports/convo-review');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, `pack-${key}.md`), formatPackAsTables(pack));
  console.log(key, 'promoted ready beats=', pack.beats.length);
}

async function main() {
  if (!mongoConfigured()) process.exit(1);
  console.log('connecting…');
  await connectMongo();
  console.log('indexes…');
  await ensureConvoReviewPackIndexes();
  console.log('restoring 4-3-2…');
  await restoreOne('4-3-2', fix432);
  console.log('restoring 5-4-3…');
  await restoreOne('5-4-3', fix543);
  console.log('done');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
