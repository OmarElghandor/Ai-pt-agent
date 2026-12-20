import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { formatSessionCost, sessionCostUsd } from '../lib/v2/session/prices';
import { averageSummary, renderSummary } from '../lib/v2/session/harness/report';
import { runHarness } from '../lib/v2/session/harness/run';
import { nextSimMessage } from '../lib/v2/session/harness/sim';
import type { NourSession } from '../lib/v2/session/types';

function sessionStub(
  id: string,
  cost: number | null,
  status: NourSession['status'] = 'active',
): NourSession {
  return {
    id,
    user_id: 'harness-test',
    topic: 'seasons',
    layer_index: 0,
    messages: [
      { role: 'assistant', text: '<pt>Olá</pt>', at: 't' },
      {
        role: 'assistant',
        text: '<pt>Gostas do inverno?</pt>',
        at: 't',
        metrics: {
          model: 'missing-model',
          route: 'chat',
          input_tokens: 10,
          output_tokens: 4,
          cached_input_tokens: 0,
          ttft_ms: 1,
          total_ms: 2,
          cost_usd: cost,
        },
      },
    ],
    status,
    word_facts: [],
    corrections: [],
    events: [],
    notebook: {
      summary: '',
      learner_facts: [],
      block_plan: { focus: 'x', introduce: [], recall: [], revisit: null },
      style_notes: [],
    },
    metrics: [
      {
        model: 'missing-model',
        route: 'chat',
        input_tokens: 10,
        output_tokens: 4,
        cached_input_tokens: 0,
        ttft_ms: 1,
        total_ms: 2,
        cost_usd: cost,
      },
    ],
    director_logs: [],
    drops: [],
    end_summary: null,
    day_key: '2026-12-19',
    day_learner_count: 1,
    nour_reply_count: 1,
    not_understood_in_block: 0,
    arabic_only_streak: 0,
    last_director_message_index: 0,
    pending_director: null,
    pending_director_decision: null,
    pending_director_log: null,
    director_skip_streak: 0,
    recall_armed_at: null,
    weak_points_written: false,
    follow_up: false,
    blocks_in_layer: 0,
  };
}

describe('nour session harness N5', () => {
  it('regenerates a disallowed sim word once, then logs sim_leak', async () => {
    let calls = 0;
    const result = await nextSimMessage({
      allowed: new Set(['ola', 'inverno']),
      visible: 'Nour: Olá',
      call: async () => {
        calls += 1;
        return 'xyzzyword';
      },
    });
    assert.equal(calls, 2);
    assert.equal(result.regenerated, true);
    assert.equal(result.leak, true);
  });

  it('stops on budget and still writes reports so far', async () => {
    const outDir = mkdtempSync(path.join(tmpdir(), 'nour-harness-'));
    let turns = 0;
    const result = await runHarness({
      configs: 'C',
      scenario: 'S2',
      runs: 1,
      budget: 0.001,
      outDir,
      review: false,
      simCall: async () => 'Olá',
      start: async () => sessionStub('s1', 0, 'active'),
      turn: async () => {
        turns += 1;
        return sessionStub('s1', 1, 'active');
      },
    });
    assert.equal(result.stoppedForBudget, true);
    assert.ok(turns >= 1);
    assert.ok(result.reports.length >= 1);
    const summary = readFileSync(path.join(outDir, 'summary.md'), 'utf8');
    assert.match(summary, /Summary/);
  });

  it('shows cost unknown when the model is missing from the price table', () => {
    const cost = sessionCostUsd('no-such-model', {
      input_tokens: 100,
      output_tokens: 20,
    });
    assert.equal(cost, null);
    assert.equal(formatSessionCost(cost), 'cost unknown');
  });

  it('averages two summary runs', () => {
    const row = averageSummary([
      { config: 'A', runs: 1, productCost: 0.2, failCount: 1 },
      { config: 'A', runs: 1, productCost: 0.4, failCount: 0 },
    ]);
    assert.equal(row.runs, 2);
    assert.equal(row.productCost, 0.30000000000000004);
    assert.match(renderSummary([row]), /0\.3000/);
  });
});
