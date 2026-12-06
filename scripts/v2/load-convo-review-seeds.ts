/**
 * Validate + write conversation-review seed packs (21 CR1).
 * Usage: npx tsx scripts/v2/load-convo-review-seeds.ts
 */
import { loadConvoReviewSeeds } from '@/lib/v2/convoReview/loadSeeds';

async function main() {
  const { results } = await loadConvoReviewSeeds({ write: true });
  let failed = 0;
  for (const r of results) {
    const mark = r.ok ? 'PASS' : 'FAIL';
    console.log(`${mark}  window ${r.window_key}`);
    for (const f of r.fatals) console.log(`  fatal  ${f}`);
    for (const w of r.warnings.slice(0, 8)) console.log(`  warn   ${w}`);
    if (r.warnings.length > 8) {
      console.log(`  warn   … +${r.warnings.length - 8} more`);
    }
    if (!r.ok) failed += 1;
  }
  if (failed) {
    console.error(`\n${failed} pack(s) failed validation`);
    process.exit(1);
  }
  console.log('\nAll seed packs written to content/v2/convo-review/packs/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
