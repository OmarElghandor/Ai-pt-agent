import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { generateText } from 'ai';
import { getV2ChatModel } from '@/lib/model';
import { extractUsageTokenCounts } from '@/lib/v2/chat/usageTokens';
import {
  sessionChatModelId,
  sessionCorrectModelId,
  sessionDirectorModelId,
  sessionTeachModelId,
} from '../env';
import { assertPriceModels, sessionCostDetails } from '../prices';
import { reviewModelId } from './reviewer';
import type { NourSession } from '../types';
import { budgetUsd, overBudget } from './budget';
import { parseConfigList, type SessionConfig } from './configs';
import {
  averageSummary,
  renderSessionMarkdown,
  renderSummary,
  sessionProductCost,
  summaryFromSession,
  type SummaryRow,
} from './report';
import {
  reviewSession,
  type ReviewerCall,
  type SessionReviewResult,
} from './reviewer';
import {
  exactLearnerText,
  parseScenarioList,
  scriptedFor,
  type Scenario,
} from './scenarios';
import {
  loadA1Surfaces,
  nextSimMessage,
  rememberHeard,
  type SimCall,
} from './sim';

export type HarnessTurn = (opts: {
  sessionId: string;
  text: string;
  config: SessionConfig;
}) => Promise<NourSession>;

export type HarnessStart = (opts: {
  config: SessionConfig;
  scenario: Scenario;
  run: number;
}) => Promise<NourSession>;

export type HarnessOptions = {
  configs?: string;
  scenario?: string;
  runs?: number;
  budget?: number;
  outDir: string;
  start: HarnessStart;
  turn: HarnessTurn;
  simCall?: SimCall;
  review?: ReviewerCall | false;
  reviewMode?: 'sample' | 'full';
  gitCommit?: string;
  onBeforeRun?: (opts: {
    config: SessionConfig;
    run: number;
  }) => Promise<void>;
};

function learnerVisible(session: NourSession): string {
  const lines: string[] = [];
  for (const message of session.messages.slice(-12)) {
    if (message.role !== 'assistant') {
      if (message.correction) {
        lines.push(`correction: ${message.correction.corrected_tl}`);
      }
      continue;
    }
    lines.push(message.text);
    for (const card of message.cards ?? []) {
      lines.push(`card: ${card.tl} = ${card.meaning_ar}`);
    }
  }
  return lines.join('\n');
}

const liveSimUsage: {
  model: string;
  input: ReturnType<typeof extractUsageTokenCounts> | null;
} = { model: '', input: null };

const SIM_DEFAULT = 'Qwen/Qwen3-235B-A22B-Instruct-2507';
const SIM_MAX = 'Qwen/Qwen3.8-Max';
let liveSimModel = SIM_DEFAULT;

async function liveSimCall(prompt: string): Promise<string> {
  const modelId =
    liveSimModel ||
    process.env.V2_SESSION_LEARNER_SIM_MODEL?.trim() ||
    SIM_DEFAULT;
  const result = await generateText({
    model: getV2ChatModel(modelId),
    prompt,
    maxOutputTokens: 80,
    temperature: 0.7,
  });
  liveSimUsage.input = extractUsageTokenCounts(result.usage);
  liveSimUsage.model = modelId;
  return (result.text ?? '').trim();
}

export async function runHarness(opts: HarnessOptions): Promise<{
  stoppedForBudget: boolean;
  reports: string[];
  summary: SummaryRow[];
}> {
  const configs = parseConfigList(opts.configs);
  const scenarios = parseScenarioList(opts.scenario);
  const runs = opts.runs && opts.runs > 0 ? opts.runs : 2;
  const budget = opts.budget ?? budgetUsd();
  const modelIds = new Set<string>();
  for (const config of configs) {
    modelIds.add(config.chat || sessionChatModelId());
    modelIds.add(config.teach || sessionTeachModelId());
    modelIds.add(config.director || sessionDirectorModelId());
    modelIds.add(sessionCorrectModelId());
    modelIds.add(
      process.env.V2_SESSION_LEARNER_SIM_MODEL?.trim() || SIM_DEFAULT,
    );
    modelIds.add(SIM_MAX);
    if (opts.review !== false) modelIds.add(reviewModelId());
  }
  assertPriceModels([...modelIds]);
  mkdirSync(opts.outDir, { recursive: true });

  let spent = 0;
  let stoppedForBudget = false;
  const reports: string[] = [];
  const raw: unknown[] = [];
  const byConfigScenario = new Map<string, SummaryRow[]>();
  liveSimModel =
    process.env.V2_SESSION_LEARNER_SIM_MODEL?.trim() || SIM_DEFAULT;
  const gitCommit = opts.gitCommit ?? 'unknown';

  outer: for (const config of configs) {
    for (let run = 1; run <= runs; run += 1) {
      await opts.onBeforeRun?.({ config, run });
      for (const scenario of scenarios) {
        const startedAt = new Date().toISOString();
        const spentBeforeSession = spent;
        let session = await opts.start({ config, scenario, run });
        const allowed = loadA1Surfaces();
        for (const message of session.messages) {
          if (message.role === 'assistant') rememberHeard(allowed, message.text);
        }
        let simLeaks = 0;
        let overhead = 0;
        let overheadUnknown = false;
        const learnerTurns: Array<{
          turn: number;
          text: string;
          leak: boolean;
          scripted?: boolean;
          simFallback?: boolean;
          simArabicOnly?: boolean;
        }> = [];
        const previousLearner: string[] = [];
        let loops = 0;
        let simSwitchedToMax = false;
        const freePlayArabic: boolean[] = [];

        for (let turnNo = 1; turnNo <= scenario.turns; turnNo += 1) {
          if (session.status === 'closed') break;
          const scripted = scriptedFor(scenario, turnNo);
          const exact = exactLearnerText(scripted);
          const nourLast =
            [...session.messages]
              .reverse()
              .find((message) => message.role === 'assistant')?.text ?? '';
          let text = '';
          let leak = false;
          let scriptedTurn = false;
          let simFallback = false;
          let simArabicOnly = false;
          if (exact) {
            text = exact;
            scriptedTurn = true;
          } else {
            const sim = await nextSimMessage({
              allowed,
              visible: learnerVisible(session),
              instruction: scripted?.instruction ?? null,
              call: opts.simCall ?? liveSimCall,
              nourLast,
              previousLearner,
              turn: turnNo,
              fallback: scripted?.fallback ?? null,
              arabicOnlyUsed: freePlayArabic.slice(-6).filter(Boolean).length,
            });
            leak = sim.leak || sim.echo || sim.repeat || sim.greeting || sim.franco;
            simArabicOnly = sim.simArabicOnly;
            if (!scripted?.instruction) {
              freePlayArabic.push(/[\u0600-\u06FF]/.test(sim.text) && !/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(sim.text));
            }
            if (leak) simLeaks += 1;
            if (sim.repeat || sim.echo || sim.greeting) loops += 1;
            if (!opts.simCall && liveSimUsage.input) {
              const simCost = sessionCostDetails(liveSimUsage.model, {
                input_tokens: liveSimUsage.input.inputTokens,
                output_tokens: liveSimUsage.input.outputTokens,
                cached_input_tokens: liveSimUsage.input.cachedInputTokens,
              });
              if (simCost.usd == null) overheadUnknown = true;
              else overhead += simCost.usd * (sim.regenerated ? 2 : 1);
            }
            text = sim.text || scripted?.fallback || scripted?.instruction || 'Olá';
            simFallback = sim.simFallback;
            if (loops > 3 && liveSimModel !== SIM_MAX) {
              liveSimModel = SIM_MAX;
              simSwitchedToMax = true;
            }
          }
          learnerTurns.push({
            turn: turnNo,
            text,
            leak,
            scripted: scriptedTurn,
            simFallback,
            simArabicOnly,
          });
          previousLearner.push(text);
          session = await opts.turn({
            sessionId: session.id,
            text,
            config,
          });
          const last = [...session.messages]
            .reverse()
            .find((message) => message.role === 'assistant');
          rememberHeard(allowed, last?.text ?? '');
          for (const card of last?.cards ?? []) rememberHeard(allowed, card.tl);
          const product = sessionProductCost(session);
          if (product != null) {
            spent = spentBeforeSession + product + overhead;
          }
          raw.push({
            config: config.id,
            scenario: scenario.id,
            run,
            turn: turnNo,
            learner: text,
            sim_leak: leak,
            session_id: session.id,
            metrics: session.metrics.at(-1) ?? null,
          });
          if (product != null && overBudget(spent, budget)) {
            stoppedForBudget = true;
            break;
          }
        }

        let review: SessionReviewResult | null = null;
        if (opts.review !== false) {
          const reviewer = opts.review ?? reviewSession;
          review = await reviewer({
            session,
            scenario: scenario.id,
            mode: opts.reviewMode ?? 'full',
          });
          if (review.failed) {
            console.error(
              `reviewer failed ${config.id} ${scenario.id} run ${run}: ${review.error}`,
            );
          }
          if (review.cost_usd == null) overheadUnknown = true;
          else overhead += review.cost_usd;
        }

        const product = sessionProductCost(session);
        if (product != null) spent = spentBeforeSession + product + overhead;

        const file = `${config.id}-${scenario.id}-run${run}.md`;
        writeFileSync(
          path.join(opts.outDir, file),
          renderSessionMarkdown({
            config,
            scenario,
            run,
            session,
            simLeaks,
            review,
            overheadUsd: overheadUnknown ? null : overhead,
            gitCommit,
            startedAt,
            learnerTurns,
            warnings: simSwitchedToMax
              ? ['simulator switched to Max after more than 3 loops']
              : [],
          }),
        );
        reports.push(file);
        const key = `${config.id}:${scenario.id}`;
        const rows = byConfigScenario.get(key) ?? [];
        rows.push(
          summaryFromSession({
            config: config.id,
            session,
            review,
            file,
            scenario,
          }),
        );
        byConfigScenario.set(key, rows);
        raw.push({
          config: config.id,
          scenario: scenario.id,
          run,
          session,
          review,
        });
        if (stoppedForBudget) break outer;
      }
    }
  }

  const summary = [...byConfigScenario.values()].map((rows) => averageSummary(rows));
  writeFileSync(path.join(opts.outDir, 'summary.md'), renderSummary(summary));
  writeFileSync(path.join(opts.outDir, 'raw.json'), JSON.stringify(raw, null, 2));
  return { stoppedForBudget, reports, summary };
}
