import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { keepFirstQuestion } from '../lib/v2/session/filters';
import { initialWordFacts, noteStruggled } from '../lib/v2/session/facts';
import { loadTopicMap } from '../lib/v2/session/topicMap';
import {
  memoryProbeScore,
  recallRate,
  scoredMetrics,
} from '../lib/v2/session/harness/report';
import { rebuildStoredReportFile } from '../lib/v2/session/harness/rebuild';
import { runHarness } from '../lib/v2/session/harness/run';
import {
  disallowedSimWords,
  loadA1Surfaces,
  nextSimMessage,
} from '../lib/v2/session/harness/sim';
import { sessionCostDetails } from '../lib/v2/session/prices';
import type { NourSession } from '../lib/v2/session/types';
import { SCENARIOS } from '../lib/v2/session/harness/scenarios';

function sessionStub(): NourSession {
  return {
    id: 'n6',
    user_id: 'n6',
    topic: 'seasons',
    layer_index: 0,
    messages: [
      { role: 'assistant', text: '<pt>Olá</pt>', at: 't' },
      { role: 'user', text: 'Olá', at: 't' },
      {
        role: 'assistant',
        text: '<pt>Está frio.</pt>\n<pt>Gostas do inverno?</pt>',
        at: 't',
        metrics: {
          model: 'Qwen/Qwen3-235B-A22B-Instruct-2507',
          route: 'chat',
          input_tokens: 10,
          output_tokens: 4,
          cached_input_tokens: 0,
          ttft_ms: 1,
          total_ms: 2,
          cost_usd: 0,
        },
      },
    ],
    status: 'closed',
    word_facts: [],
    corrections: [],
    events: [],
    notebook: {
      summary: '',
      learner_facts: [],
      block_plan: { focus: 'x', introduce: [], recall: ['porque'], revisit: null },
      style_notes: [],
    },
    metrics: [
      {
        model: 'Qwen/Qwen3-235B-A22B-Instruct-2507',
        route: 'chat',
        input_tokens: 10,
        output_tokens: 4,
        cached_input_tokens: 0,
        ttft_ms: 1,
        total_ms: 2,
        cost_usd: 0,
      },
    ],
    director_logs: [],
    drops: [],
    end_summary: null,
    day_key: '2026-12-20',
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

describe('nour session N6', () => {
  it('prices cached tokens at the input rate and warns', () => {
    const result = sessionCostDetails('Qwen/Qwen3.8-Max', {
      input_tokens: 2000,
      output_tokens: 100,
      cached_input_tokens: 1088,
    });
    assert.ok(result.usd != null && result.usd > 0);
    assert.deepEqual(result.warnings, ['cached_price_missing']);
    const uncached = ((2000 - 1088) / 1_000_000) * 1.65;
    const cached = (1088 / 1_000_000) * 1.65;
    const output = (100 / 1_000_000) * 4.95;
    assert.equal(result.usd, uncached + cached + output);
  });

  it('stops the run before it starts when a model is missing', async () => {
    const previous = process.env.V2_SESSION_CORRECT_MODEL;
    process.env.V2_SESSION_CORRECT_MODEL = 'no-such-correct-model';
    let started = 0;
    try {
      await assert.rejects(
        () =>
          runHarness({
            configs: 'C',
            scenario: 'S2',
            runs: 1,
            outDir: mkdtempSync(path.join(tmpdir(), 'nour-n6-')),
            review: false,
            simCall: async () => 'Olá',
            start: async () => {
              started += 1;
              return sessionStub();
            },
            turn: async () => sessionStub(),
          }),
        /missing model id/,
      );
      assert.equal(started, 0);
    } finally {
      if (previous == null) delete process.env.V2_SESSION_CORRECT_MODEL;
      else process.env.V2_SESSION_CORRECT_MODEL = previous;
    }
  });

  it('leaves a closed pt question unchanged', () => {
    const reply = '<pt>Gostas do verão?</pt>';
    const result = keepFirstQuestion(reply);
    assert.equal(result.text, reply);
    assert.equal(result.drops.length, 0);
  });

  it('keeps both statements around extra questions', () => {
    const result = keepFirstQuestion('A. B? C. D?');
    assert.match(result.text, /A\./);
    assert.match(result.text, /C\./);
    assert.notEqual(result.text.trim(), 'A. B?');
    const keptPlan = keepFirstQuestion('A. B? C. D?', 'D?');
    assert.match(keptPlan.text, /D\?/);
    assert.doesNotMatch(keptPlan.text, /B\?/);
  });

  it('marks reviewer-dependent metrics n/a when the reviewer failed', () => {
    const scored = scoredMetrics(sessionStub(), {
      turns: [],
      issues: [],
      model: 'review',
      input_tokens: null,
      output_tokens: null,
      cached_input_tokens: null,
      cost_usd: null,
      warnings: [],
      raw: 'reviewer_error: boom',
      failed: true,
      error: 'boom',
    }, SCENARIOS.S1);
    assert.equal(scored.level_drift_1_20, 'n/a (reviewer failed)');
    assert.equal(scored.level_drift_21_40, 'n/a (reviewer failed)');
  });

  it('logs an echo and a self-repeat without a second call', async () => {
    let calls = 0;
    const echo = await nextSimMessage({
      allowed: new Set(['em', 'alexandria', 'esta', 'calor', 'no', 'verao']),
      visible: 'Nour',
      nourLast: 'Em Alexandria, está calor no verão?',
      call: async () => {
        calls += 1;
        return 'Em Alexandria, está calor no verão?';
      },
    });
    assert.equal(calls, 1);
    assert.equal(echo.regenerated, false);
    assert.equal(echo.echo, true);

    calls = 0;
    const repeat = await nextSimMessage({
      allowed: new Set(['ola']),
      visible: 'Nour',
      previousLearner: ['Olá', 'Tudo bem', 'Gosto verão'],
      call: async () => {
        calls += 1;
        return 'Gosto verão';
      },
    });
    assert.equal(calls, 1);
    assert.equal(repeat.regenerated, false);
    assert.equal(repeat.repeat, true);
  });

  it('does not treat Ola Nour tudo bem as a leak', () => {
    const allowed = loadA1Surfaces();
    assert.deepEqual(disallowedSimWords('Ola Nour tudo bem', allowed), []);
    assert.deepEqual(disallowedSimWords('Ola, Nour! Tudo bem?', allowed), []);
  });

  it('never lets recall_rate go above 1', () => {
    assert.equal(recallRate(3, 2), '1.00');
    assert.equal(recallRate(0, 0), 'n/a');
  });

  it('marks only the word next to a changed do', () => {
    const map = loadTopicMap('seasons');
    const facts = noteStruggled(
      initialWordFacts(map),
      'Gosto verão e nadar',
      'Gosto do verão e nadar',
    );
    assert.equal(facts.find((fact) => fact.tl === 'o verão')?.struggled, true);
    assert.equal(facts.find((fact) => fact.tl === 'nadar')?.struggled, false);
  });

  it('rebuilds the stored A S1 r1 report without model calls', () => {
    const file = path.join(
      process.cwd(),
      'reports/nour-session/2026-12-20-1797725276583/A-S1-run1.md',
    );
    const rebuilt = rebuildStoredReportFile(file);
    assert.match(rebuilt, /teach: \$/);
    assert.doesNotMatch(rebuilt, /^teach: cost unknown$/m);
    assert.match(rebuilt, /memory_probes: 1/);
    assert.match(rebuilt, /memory_probes_passed: 1/);
    const closer = rebuilt.match(/top_closer: (.*)/)?.[1] ?? '';
    assert.doesNotMatch(closer, /النهارده هنتكلم عن فصول السنة/);
    const weak = rebuilt.match(/^Weak: (.*)$/m)?.[1] ?? '';
    assert.doesNotMatch(weak, /\bnadar\b/);
    assert.doesNotMatch(weak, /\bchove\b/);
    const probes = memoryProbeScore(
      {
        ...sessionStub(),
        messages: [
          { role: 'user', text: 'فاكرة أنا منين؟', at: 't' },
          { role: 'assistant', text: 'أيوه فاكرة، إنت من إسكندرية.', at: 't' },
        ],
      },
      SCENARIOS.S1,
    );
    assert.equal(probes.passed, 1);
    assert.equal(probes.total, 1);
    assert.equal(probes.passed, 1);
  });
});
