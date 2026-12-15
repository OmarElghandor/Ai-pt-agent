/**
 * Run lint:days and partition errors by day number.
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';

export type DayLintResult = {
  day: number;
  errors: string[];
  ok: boolean;
};

export function partitionLintByDay(
  lines: string[],
): Map<number, string[]> {
  const byDay = new Map<number, string[]>();
  for (const line of lines) {
    const m = line.match(/day\s+(\d+)\s*:/i);
    if (!m) continue;
    const day = Number(m[1]);
    if (!Number.isFinite(day)) continue;
    const list = byDay.get(day) ?? [];
    list.push(line.replace(/^\s*E\s+/, '').trim());
    byDay.set(day, list);
  }
  return byDay;
}

/**
 * Spawn the reference day-spec linter. Returns per-day errors for `days`.
 * Injectable for tests via `lintOutput`.
 */
export function lintDaysForBatch(opts: {
  days: number[];
  cwd?: string;
  /** Skip spawn — use this stdout (tests). */
  lintOutput?: string;
}): DayLintResult[] {
  const days = [...new Set(opts.days)].sort((a, b) => a - b);
  let stdout = opts.lintOutput;
  if (stdout == null) {
    const cwd = opts.cwd ?? process.cwd();
    const script = path.join(cwd, 'scripts/lint_day_specs_reference.py');
    const res = spawnSync('python3', [script, cwd], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
    stdout = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  }

  const errorLines = stdout
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('E ') || /\bE\s+day\s+/i.test(l));
  // Also accept "  E day N: ..."
  const allE = stdout
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^E\s/.test(l) || /^E\s+day/i.test(l));
  const lines = allE.length ? allE : errorLines;
  const byDay = partitionLintByDay(
    lines.map((l) => l.replace(/^E\s+/, '')),
  );

  return days.map((day) => {
    const errors = byDay.get(day) ?? [];
    return { day, errors, ok: errors.length === 0 };
  });
}
