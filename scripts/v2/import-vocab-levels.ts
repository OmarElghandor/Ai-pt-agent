/**
 * Import A1 → A2 → B1 vocab levels as small official decks (21 L1 rev. 2).
 * Topics → decks (~10 items); retires legacy vocab-a1/a2/b1 mega-decks.
 *
 *   npm run v2:import-vocab-levels
 *   npm run v2:import-vocab-levels -- --level=A1
 */
import path from 'node:path';
import mongoose from 'mongoose';
import { mongoConfigured } from '../../lib/mongo';
import {
  formatVocabImportSummary,
  importAllVocabLevels,
  importVocabLevel,
  loadVocabGroupsFile,
  type VocabLevel,
} from '../../lib/v2/decks/importVocabLevels';

function parseArgs(argv: string[]): { level: VocabLevel | null; file: string | null } {
  let level: VocabLevel | null = null;
  let file: string | null = null;
  for (const a of argv) {
    if (a.startsWith('--level=')) {
      level = a.slice('--level='.length).toUpperCase() as VocabLevel;
    } else if (a.startsWith('--file=')) {
      file = path.resolve(a.slice('--file='.length));
    }
  }
  return { level, file };
}

async function main() {
  const { level, file } = parseArgs(process.argv.slice(2));
  if (!mongoConfigured()) {
    console.error('MongoDB not configured (set MONGODB_URI)');
    process.exit(1);
  }

  if (file) {
    const json = loadVocabGroupsFile(file);
    console.log(`Loading ${file} · level=${json.level}`);
    const result = await importVocabLevel(json);
    console.log(formatVocabImportSummary(result));
  } else if (level) {
    console.log(`Importing level ${level} only`);
    const results = await importAllVocabLevels({ levels: [level] });
    for (const r of results) console.log(formatVocabImportSummary(r));
  } else {
    console.log('Importing A1 → A2 → B1');
    const results = await importAllVocabLevels();
    for (const r of results) {
      console.log(formatVocabImportSummary(r));
      console.log('---');
    }
  }

  await mongoose.disconnect().catch(() => undefined);
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
