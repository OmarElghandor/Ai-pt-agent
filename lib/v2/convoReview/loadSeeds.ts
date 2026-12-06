import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { SEED_PACKS } from './seedPacks';
import { validateConvoReviewPack } from './validatePack';
import type { ConvoPack } from './types';

export const CONVO_REVIEW_PACKS_DIR = path.join(
  process.cwd(),
  'content/v2/convo-review/packs',
);

/** Validate seeds and write JSON under content/v2/convo-review/packs/. */
export async function loadConvoReviewSeeds(opts?: {
  write?: boolean;
}): Promise<{
  packs: ConvoPack[];
  results: Array<{
    window_key: string;
    ok: boolean;
    fatals: string[];
    warnings: string[];
  }>;
}> {
  const results = [];
  for (const pack of SEED_PACKS) {
    const v = validateConvoReviewPack(pack);
    results.push({
      window_key: pack.window_key,
      ok: v.ok,
      fatals: v.fatals.map((f) => `${f.code}: ${f.message}`),
      warnings: v.warnings.map((w) => `${w.code}: ${w.message}`),
    });
  }

  if (opts?.write !== false) {
    await mkdir(CONVO_REVIEW_PACKS_DIR, { recursive: true });
    for (const pack of SEED_PACKS) {
      const file = path.join(
        CONVO_REVIEW_PACKS_DIR,
        `w${pack.window_key}.json`,
      );
      await writeFile(file, `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
    }
  }

  return { packs: SEED_PACKS, results };
}
