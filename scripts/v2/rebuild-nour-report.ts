#!/usr/bin/env npx tsx
/**
 * Rebuild a stored Nour session report with no model calls.
 *
 *   npx tsx scripts/v2/rebuild-nour-report.ts reports/nour-session/<run>/A-S1-run1.md
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { rebuildStoredReportAsync } from '../../lib/v2/session/harness/rebuild';

function loadEnvFile(name: string) {
  const file = path.join(process.cwd(), name);
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    if (process.env[match[1]!] != null) continue;
    process.env[match[1]!] = match[2]!.replace(/^['"]|['"]$/g, '');
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const file = process.argv[2];
if (!file) {
  console.error('usage: rebuild-nour-report.ts <session.md>');
  process.exit(1);
}
const out = process.argv[3] ?? file.replace(/\.md$/, '.rebuilt.md');
rebuildStoredReportAsync(readFileSync(path.resolve(file), 'utf8'))
  .then((markdown) => {
    writeFileSync(out, markdown);
    console.log(out);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
