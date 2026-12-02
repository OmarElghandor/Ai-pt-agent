/**
 * Import the official work deck (20 T1).
 *
 *   npx tsx --env-file=.env.local scripts/v2/import-work-deck.ts
 *   npm run v2:import-work-deck -- --file=content/v2/plan/pt-PT.deck.everyday-actions.json
 */
import path from 'node:path';
import mongoose from 'mongoose';
import { mongoConfigured } from '../../lib/mongo';
import {
  formatImportSummary,
  importWorkDeck,
  loadWorkDeckFile,
} from '../../lib/v2/decks/importWorkDeck';

function parseArgs(argv: string[]): { file: string } {
  let file = path.join(
    process.cwd(),
    'content/v2/plan/pt-PT.deck.everyday-actions.json',
  );
  for (const a of argv) {
    if (a.startsWith('--file=')) file = a.slice('--file='.length);
    else if (!a.startsWith('-')) file = a;
  }
  return { file: path.resolve(file) };
}

async function main() {
  const { file } = parseArgs(process.argv.slice(2));
  if (!mongoConfigured()) {
    console.error('MongoDB not configured (set MONGODB_URI)');
    process.exit(1);
  }
  console.log(`Loading ${file}`);
  const json = loadWorkDeckFile(file);
  console.log(
    `Parsed «${json.deck.title_tl}» · ${json.items.length} items · ${json.groups.length} groups`,
  );
  const result = await importWorkDeck(json, {
    onDiffBeforeWrite: (diff) => {
      console.log(
        `Diff (before write): +${diff.added.length} -${diff.removed.length} ~${diff.changed.length}`,
      );
      for (const e of diff.added) {
        console.log(`  + ${e.item_id} [${e.group}]`);
      }
      for (const e of diff.removed) {
        console.log(`  - ${e.item_id} [${e.group}]`);
      }
      for (const c of diff.changed) {
        console.log(
          `  ~ ${c.after.item_id}: group ${c.before.group} → ${c.after.group}`,
        );
      }
    },
  });
  console.log(formatImportSummary(result));
  await mongoose.disconnect().catch(() => undefined);
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
