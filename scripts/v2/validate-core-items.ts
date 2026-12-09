/**
 * Validate day-spec aggregate (shim over content/v2/spec).
 * Usage: npx tsx scripts/v2/validate-core-items.ts
 */
import {
  loadCoreItemsFile,
  resetCoreItemsCache,
  validateCoreItemsFile,
  MAX_CORE_ITEMS_PER_DAY,
} from '@/lib/v2/generation/lesson/coreItems';
import { loadPlan } from '@/lib/v2/generation/lesson/plan';
import { validatePlanCrossRefs } from '@/lib/v2/generation/lesson/planChecks';
import { loadConjugationSeed } from '@/lib/v2/content/conjugations/resolve';
import { resetDaySpecCache } from '@/lib/v2/generation/lesson/daySpec';

async function main() {
  resetDaySpecCache();
  resetCoreItemsCache();
  const file = loadCoreItemsFile();
  const issues = [
    ...validateCoreItemsFile(file),
    ...validatePlanCrossRefs(file, loadPlan(), loadConjugationSeed()),
  ];
  const byRule = new Map<string, number>();
  for (const i of issues) {
    byRule.set(i.rule, (byRule.get(i.rule) ?? 0) + 1);
  }
  const days = file.days ?? [];
  const maxLen = Math.max(
    0,
    ...days.map((d) => d.core_items?.length ?? 0),
  );
  console.log(
    JSON.stringify(
      {
        path: 'content/v2/spec/pt-PT (aggregated)',
        days: days.length,
        max_core_items: maxLen,
        cap: MAX_CORE_ITEMS_PER_DAY,
        issue_count: issues.length,
        by_rule: Object.fromEntries(byRule),
        issues: issues.slice(0, 50),
      },
      null,
      2,
    ),
  );
  if (issues.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
