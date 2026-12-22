#!/usr/bin/env npx tsx
/**
 * Re-report stored Nour transcripts with the Max reviewer only.
 *
 *   npx tsx scripts/v2/rereport-nour-session.ts reports/nour-session/<run>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { SummaryRow } from '../../lib/v2/session/harness/report';
import type { ScenarioId } from '../../lib/v2/session/harness/scenarios';
import type { NourSession } from '../../lib/v2/session/types';
import type { SessionReviewResult } from '../../lib/v2/session/harness/reviewer';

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

async function loadModules() {
  const configs = await import('../../lib/v2/session/harness/configs');
  const report = await import('../../lib/v2/session/harness/report');
  const reviewer = await import('../../lib/v2/session/harness/reviewer');
  const scenarios = await import('../../lib/v2/session/harness/scenarios');
  const facts = await import('../../lib/v2/session/factSource');
  return { configs, report, reviewer, scenarios, facts };
}

type RawRow = {
  config?: string;
  scenario?: string;
  run?: number;
  session?: NourSession;
  review?: SessionReviewResult | null;
};

async function main() {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: rereport-nour-session.ts <run-dir>');
    process.exit(1);
  }
  const { configs, report, reviewer, scenarios, facts } = await loadModules();
  const rawPath = path.join(path.resolve(dir), 'raw.json');
  const rows = JSON.parse(readFileSync(rawPath, 'utf8')) as RawRow[];
  const sessions = rows.filter((row) => row.session);
  const stamp = new Date().toISOString().slice(0, 10);
  const outDir = path.join(
    process.cwd(),
    'reports/nour-session',
    `${stamp}-rereport-${Date.now()}`,
  );
  mkdirSync(outDir, { recursive: true });
  const grouped = new Map<string, SummaryRow[]>();

  for (const row of sessions) {
    const session = row.session!;
    session.notebook.learner_facts = facts.coerceLearnerFacts(
      session.notebook.learner_facts,
      session.id,
    );
    const scenarioId = (row.scenario ?? 'S1') as ScenarioId;
    const scenario = scenarios.SCENARIOS[scenarioId] ?? scenarios.SCENARIOS.S1;
    const config =
      configs.SESSION_CONFIGS[(row.config ?? 'A') as 'A'] ??
      configs.SESSION_CONFIGS.A;
    const run = row.run ?? 1;
    if (!session.opening_diag && scenario.followUp) {
      session.opening_diag = {
        notebook_found: session.notebook.learner_facts.length > 0,
        facts_count: session.notebook.learner_facts.length,
        attempted: true,
        raw: 'raw output not stored in this run',
        checks: [],
        path: session.follow_up ? 'followup_model' : 'first_session',
      };
    }
    const review = await reviewer.reviewSession({ session, scenario: scenario.id });
    const file = `${config.id}-${scenario.id}-run${run}.md`;
    writeFileSync(
      path.join(outDir, file),
      report.renderSessionMarkdown({
        config,
        scenario,
        run,
        session,
        simLeaks: 0,
        review,
        overheadUsd: review.cost_usd,
        gitCommit: 'rereport',
        startedAt: new Date().toISOString(),
        learnerTurns: [],
      }),
    );
    const key = `${config.id}:${scenario.id}`;
    const list = grouped.get(key) ?? [];
    list.push(
      report.summaryFromSession({
        config: config.id,
        session,
        review,
        file,
        scenario,
      }),
    );
    grouped.set(key, list);
    console.log(file, review.failed ? review.error : `issues ${review.issues.length}`);
  }

  const summary = [...grouped.values()].map((list) => report.averageSummary(list));
  writeFileSync(path.join(outDir, 'summary.md'), report.renderSummary(summary));
  console.log(outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
