import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { resolveFactSource } from '../lib/v2/session/factSource';
import { initialWordFacts, noteStruggled } from '../lib/v2/session/facts';
import { validateDirectorOutput } from '../lib/v2/session/director';
import {
  averageSummary,
  hardChecks,
  renderSessionMarkdown,
  renderSummary,
  summaryFromSession,
} from '../lib/v2/session/harness/report';
import { sanitizeReviewTurns } from '../lib/v2/session/harness/reviewer';
import { runHarness } from '../lib/v2/session/harness/run';
import { exactLearnerText, SCENARIOS, scriptedFor } from '../lib/v2/session/harness/scenarios';
import {
  disallowedSimWords,
  loadA1Surfaces,
  nextSimMessage,
} from '../lib/v2/session/harness/sim';
import { loadTopicMap } from '../lib/v2/session/topicMap';
import type { NourSession } from '../lib/v2/session/types';

function sessionStub(id = 'n8'): NourSession {
  return {
    id,
    user_id: 'n8',
    topic: 'seasons',
    layer_index: 0,
    messages: [
      { role: 'assistant', text: '<pt>Olá, Omar!</pt>\nالنهارده هنتكلم عن فصول السنة.', at: 't' },
      { role: 'user', text: 'Olá Nour', at: 't' },
      {
        role: 'assistant',
        text: '<pt>Gostas do verão?</pt>',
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
      block_plan: { focus: 'x', introduce: [], recall: [], revisit: null },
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

describe('nour session N8', () => {
  it('sends a scripted probe verbatim with no simulator call', async () => {
    const probe = exactLearnerText(scriptedFor(SCENARIOS.S1, 35));
    assert.equal(probe, 'فاكرة أنا منين؟');
    let simCalls = 0;
    let probeSimCalls = 0;
    const seen: string[] = [];
    const outDir = mkdtempSync(path.join(tmpdir(), 'nour-n8-'));
    await runHarness({
      configs: 'C',
      scenario: 'S1',
      runs: 1,
      outDir,
      review: false,
      simCall: async () => {
        simCalls += 1;
        if (seen.length === 34) probeSimCalls += 1;
        return 'Gosto verão';
      },
      start: async () => {
        const started = sessionStub('probe');
        started.status = 'active';
        started.messages = [
          { role: 'assistant', text: '<pt>Olá, Omar!</pt>', at: 't' },
        ];
        return started;
      },
      turn: async ({ text }) => {
        seen.push(text);
        const next = sessionStub('probe');
        next.status = seen.length >= 35 ? 'closed' : 'active';
        next.messages = [
          { role: 'assistant', text: '<pt>Olá, Omar!</pt>', at: 't' },
        ];
        for (const line of seen) {
          next.messages.push({ role: 'user', text: line, at: 't' });
          next.messages.push({
            role: 'assistant',
            text: '<pt>Gostas do verão?</pt>',
            at: 't',
            metrics: next.metrics[0],
          });
        }
        return next;
      },
    });
    assert.equal(seen[34], 'فاكرة أنا منين؟');
    const report = readFileSync(path.join(outDir, 'C-S1-run1.md'), 'utf8');
    assert.match(report, /Memory probe A · scripted/);
    assert.ok(simCalls > 0);
    assert.equal(probeSimCalls, 0);
  });

  it('drops a reviewer quote that is not in Nour text', () => {
    const session = sessionStub();
    const sanitized = sanitizeReviewTurns(session, [
      {
        turn: 1,
        invented_fact: [{ quote: 'voce gosta', fix: 'x', target: 'learner' }],
        pt_errors: [],
        brazilian: [],
        wrong_explanation: [],
        egyptian_issues: [],
        card_wrong: [],
        ignored_learner: [],
        quiz_feel: [],
        nour_inconsistent: [],
      },
    ]);
    assert.equal(sanitized.issues.length, 0);
    assert.ok(sanitized.warnings.includes('reviewer_bad_quote'));
  });

  it('does not fail the hard check for a target nour finding', () => {
    const session = sessionStub();
    const checks = hardChecks(
      session,
      {
        turns: [],
        issues: [
          {
            turn: 1,
            category: 'invented_fact',
            quote: 'Gostas do verão?',
            fix: 'about Nour',
            target: 'nour',
          },
        ],
        model: 'Qwen/Qwen3.8-Max',
        input_tokens: 1,
        output_tokens: 1,
        cached_input_tokens: 0,
        cost_usd: 0,
        warnings: [],
        raw: '',
        failed: false,
        error: null,
      },
      SCENARIOS.S1,
    );
    const invented = checks.find((check) => check.name === 'no invented fact in Nour text');
    assert.equal(invented?.ok, true);
  });

  it('does not review template lines', () => {
    const session = sessionStub();
    const sanitized = sanitizeReviewTurns(session, [
      {
        turn: 0,
        pt_errors: [{ quote: 'Olá, Omar!', fix: 'greeting' }],
        brazilian: [],
        wrong_explanation: [],
        egyptian_issues: [],
        card_wrong: [],
        ignored_learner: [],
        quiz_feel: [],
        invented_fact: [],
        nour_inconsistent: [],
      },
    ]);
    assert.equal(sanitized.issues.length, 0);
  });

  it('fails first_session on a topic with a notebook', () => {
    const session = sessionStub();
    session.notebook.learner_facts = [
      { text: 'goes to the gym every morning', source_index: 's1:5' },
    ];
    session.follow_up = false;
    session.opening_diag = {
      notebook_found: true,
      facts_count: 1,
      attempted: true,
      raw: '{}',
      checks: [],
      path: 'first_session',
    };
    const checks = hardChecks(session, null, SCENARIOS.S2);
    const opening = checks.find(
      (check) => check.name === 'follow-up opening is not first session',
    );
    assert.equal(opening?.ok, false);
  });

  it('averages every summary metric per scenario', () => {
    const row = averageSummary([
      {
        config: 'A',
        scenario: 'S1',
        runs: 1,
        productCost: 0.2,
        perReplyCost: 0.005,
        failCount: 1,
        ptEgRatio: '1.00',
        recallRate: '0.10',
        reviewerIssues: { brazilian: 2 },
        levelDrift: '0.10 / 0.20',
      },
      {
        config: 'A',
        scenario: 'S1',
        runs: 1,
        productCost: 0.4,
        perReplyCost: 0.015,
        failCount: 0,
        ptEgRatio: '2.00',
        recallRate: '0.30',
        reviewerIssues: { brazilian: 0 },
        levelDrift: '0.30 / 0.40',
      },
    ]);
    assert.equal(row.ptEgRatio, '1.50');
    assert.equal(row.recallRate, '0.20');
    assert.equal(row.reviewerIssues?.brazilian, 1);
    assert.equal(row.levelDrift, '0.20 / 0.30');
    assert.match(renderSummary([row]), /normalized per 40/);
  });

  it('does not treat Olá, Nour! Tudo bem? as a leak', () => {
    const allowed = loadA1Surfaces();
    assert.deepEqual(disallowedSimWords('Olá, Nour! Tudo bem?', allowed), []);
  });

  it('logs a Franco-Arabic simulator message without a second call', async () => {
    let calls = 0;
    const result = await nextSimMessage({
      allowed: loadA1Surfaces(),
      visible: 'Nour',
      turn: 4,
      call: async () => {
        calls += 1;
        return 'ezzay a2ol verao';
      },
    });
    assert.equal(calls, 1);
    assert.equal(result.regenerated, false);
    assert.equal(result.franco, true);
  });

  it('resolves namespaced source ids per session', () => {
    const s1 = sessionStub('s1');
    s1.messages = [
      { role: 'assistant', text: 'a', at: 't' },
      { role: 'user', text: 'أنا من إسكندرية', at: 't' },
    ];
    const s2 = sessionStub('s2');
    s2.messages = [
      { role: 'assistant', text: 'b', at: 't' },
      { role: 'user', text: 'Olá Nour', at: 't' },
    ];
    const hit = resolveFactSource('s1:1', { s1, s2 });
    assert.equal(hit?.role, 'user');
    const miss = resolveFactSource('s2:1', { s1, s2 });
    assert.equal(miss?.role, 'user');
    assert.notEqual(s1.messages[1]?.text, s2.messages[1]?.text);

    const validated = validateDirectorOutput(
      JSON.stringify({
        summary: 'He said where he is from.',
        new_facts: [{ text: 'from Alexandria', source_index: 1 }],
        decision: 'stay',
        block_plan: {
          focus: 'Keep talking.',
          introduce: [],
          recall: [],
          revisit: null,
        },
        style_notes: [],
      }),
      s1,
      loadTopicMap('seasons'),
    );
    assert.equal(validated.ok, true);
    if (validated.ok) {
      assert.equal(validated.value.notebook.learner_facts[0]?.source_index, 's1:1');
    }
  });

  it('marks H15 weak-word cases', () => {
    const map = loadTopicMap('seasons');
    const article = noteStruggled(
      initialWordFacts(map),
      'Gosto verão',
      'Gosto do verão',
    );
    assert.equal(article.find((fact) => fact.tl === 'o verão')?.struggled, true);
    const weather = noteStruggled(
      initialWordFacts(map),
      'no verão faz calor',
      'no verão está calor',
    );
    assert.equal(weather.find((fact) => fact.tl === 'o verão')?.struggled, false);
  });

  it('sends the S1 greeting verbatim with no simulator call', async () => {
    assert.equal(
      exactLearnerText(scriptedFor(SCENARIOS.S1, 1)),
      'Olá, Nour! Tudo bem?',
    );
    assert.equal(exactLearnerText(scriptedFor(SCENARIOS.S2, 1)), 'Olá Nour');
    let simCalls = 0;
    const seen: string[] = [];
    const outDir = mkdtempSync(path.join(tmpdir(), 'nour-n8b-'));
    await runHarness({
      configs: 'C',
      scenario: 'S1',
      runs: 1,
      outDir,
      review: false,
      simCall: async () => {
        simCalls += 1;
        return 'Gosto do verão';
      },
      start: async () => {
        const started = sessionStub('greet');
        started.status = 'active';
        started.messages = [
          { role: 'assistant', text: '<pt>Olá, Omar!</pt>', at: 't' },
        ];
        return started;
      },
      turn: async ({ text }) => {
        seen.push(text);
        const next = sessionStub('greet');
        next.status = seen.length >= 1 ? 'closed' : 'active';
        next.messages = [
          { role: 'assistant', text: '<pt>Olá, Omar!</pt>', at: 't' },
          { role: 'user', text, at: 't' },
          {
            role: 'assistant',
            text: '<pt>Gostas do verão?</pt>',
            at: 't',
            metrics: next.metrics[0],
          },
        ];
        return next;
      },
    });
    assert.equal(seen[0], 'Olá, Nour! Tudo bem?');
    assert.equal(simCalls, 0);
    const report = readFileSync(path.join(outDir, 'C-S1-run1.md'), 'utf8');
    assert.match(report, /Greeting · scripted/);
  });

  it('uses the T29 fallback after two failed instruction checks', async () => {
    const fallback = scriptedFor(SCENARIOS.S1, 29)?.fallback;
    assert.equal(fallback, 'في إسكندرية الجو مختلف شوية عن هنا');
    let calls = 0;
    const result = await nextSimMessage({
      allowed: loadA1Surfaces(),
      visible: 'Nour',
      instruction: scriptedFor(SCENARIOS.S1, 29)?.instruction,
      fallback,
      turn: 29,
      call: async () => {
        calls += 1;
        return 'Gosto do verão';
      },
    });
    assert.equal(calls, 1);
    assert.equal(result.simFallback, true);
    assert.equal(result.text, fallback);
    assert.equal(
      scriptedFor(SCENARIOS.S1, 30)?.fallback,
      'أنا بحب الربيع أكتر حاجة',
    );
    assert.equal(
      scriptedFor(SCENARIOS.S1, 31)?.fallback,
      'الصراحة أنا مش متعود على المطر الكتير ده',
    );
  });

  it('prints a Brazilian form as info and does not fail the session', () => {
    const session = sessionStub('br');
    session.status = 'closed';
    session.messages[2] = {
      role: 'assistant',
      text: '<pt>Você gosta do verão?</pt>',
      at: 't',
    };
    const checks = hardChecks(session, null, SCENARIOS.S1);
    const brazilian = checks.find((check) => check.name === 'Brazilian form');
    assert.equal(brazilian?.info, true);
    assert.equal(brazilian?.ok, false);
    const row = summaryFromSession({
      config: 'A',
      session,
      review: null,
      file: 'A-S1-run1.md',
      scenario: SCENARIOS.S1,
    });
    const without = summaryFromSession({
      config: 'A',
      session: { ...session, messages: sessionStub('br').messages },
      review: null,
      file: 'A-S1-run1.md',
      scenario: SCENARIOS.S1,
    });
    assert.equal(row.failCount, without.failCount);
    const markdown = renderSessionMarkdown({
      config: { id: 'A', chat: 'c', teach: 't', director: 'd', skip: false },
      scenario: SCENARIOS.S1,
      run: 1,
      session,
      simLeaks: 0,
      review: null,
      overheadUsd: 0,
      gitCommit: 'test',
      startedAt: 't',
      learnerTurns: [],
    });
    assert.match(markdown, /info \(Brazilian form seen\) Brazilian form/);
    assert.doesNotMatch(markdown, /FAIL Brazilian/);
  });
});
