#!/usr/bin/env npx tsx
/**
 * §3.2c lesson acceptance A/B: all 9 dialogues on Max then 235B reactions.
 * Planner stays on V2_CHAT_TEACH_MODEL / Max.
 *
 *   npx tsx scripts/v2/chat-v6-lessons-ab.ts
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnvFile(name: string) {
  const p = resolve(process.cwd(), name);
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    let v = m[2]!;
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]!]) process.env[m[1]!] = v;
  }
}
loadEnvFile('.env.local');
loadEnvFile('.env');

const MAX =
  process.env.V2_CHAT_TEACH_MODEL?.trim() || 'Qwen/Qwen3.8-Max';
const B235 =
  process.env.V2_CHAT_MODEL?.trim() ||
  'Qwen/Qwen3-235B-A22B-Instruct-2507';

const outDir = resolve(process.cwd(), 'scripts/v2/out');
mkdirSync(outDir, { recursive: true });

function run(reaction: string, outFile: string) {
  console.log(`\n=== Lesson reactions: ${reaction} ===\n`);
  const r = spawnSync(
    'npx',
    [
      'tsx',
      'scripts/v2/chat-v6-acceptance.ts',
      '--lessons',
      `--out=${outFile}`,
    ],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        V2_CHAT_TEACH_MODEL: MAX,
        V2_LESSON_REACTION_MODEL: reaction,
      },
      stdio: 'inherit',
    },
  );
  return r.status ?? 1;
}

function summarize(path: string): { avgTtft: number; usd: number } {
  if (!existsSync(path)) return { avgTtft: 0, usd: 0 };
  const text = readFileSync(path, 'utf8');
  const ttft = text.match(/average first token:\s*([\d.]+)\s*ms/);
  const usd = text.match(/total usd \(turns\):\s*\$([\d.]+)/);
  return {
    avgTtft: ttft ? Number(ttft[1]) : 0,
    usd: usd ? Number(usd[1]) : 0,
  };
}

const maxOut = 'chat-v6-lessons-Max.md';
const bOut = 'chat-v6-lessons-235B.md';
const s1 = run(MAX, maxOut);
const s2 = run(B235, bOut);

const a = summarize(resolve(outDir, maxOut));
const b = summarize(resolve(outDir, bOut));
const summary = [
  '# Lesson acceptance A/B (reactions)',
  '',
  `Planner: ${MAX}`,
  '',
  `| Reaction model | Cost (turns) | Avg TTFT |`,
  `| --- | --- | --- |`,
  `| ${MAX} | $${a.usd.toFixed(4)} | ${a.avgTtft.toFixed(0)} ms |`,
  `| ${B235} | $${b.usd.toFixed(4)} | ${b.avgTtft.toFixed(0)} ms |`,
  '',
  `Exit Max=${s1} · 235B=${s2}`,
  '',
].join('\n');

writeFileSync(resolve(outDir, 'chat-v6-lessons-ab-summary.md'), summary);
console.log(summary);

process.exit(s1 !== 0 || s2 !== 0 ? 1 : 0);
