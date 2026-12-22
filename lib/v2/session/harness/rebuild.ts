import { readFileSync } from 'node:fs';
import { buildEndSummary } from '../close';
import {
  initialWordFacts,
  noteHeard,
  noteStruggled,
  noteUsed,
} from '../facts';
import { loadTopicMap } from '../topicMap';
import type {
  DirectorLog,
  NourSession,
  SessionCorrection,
  SessionMessage,
  SessionMetrics,
} from '../types';
import { SESSION_CONFIGS, type SessionConfig } from './configs';
import { renderSessionMarkdown } from './report';
import type { SessionReviewResult } from './reviewer';
import { SCENARIOS, type Scenario } from './scenarios';

const METRIC_RE =
  /^(Qwen\/\S+|anthropic:\S+) · (\S+) · (\d+|—)\/(\d+|—) \(cached (\d+)\) · TTFT (\d+) · (\d+)ms · (\S+)/;

function emptySession(): NourSession {
  return {
    id: 'rebuild',
    user_id: 'rebuild',
    topic: 'seasons',
    layer_index: 0,
    messages: [],
    status: 'closed',
    word_facts: [],
    corrections: [],
    events: [],
    notebook: {
      summary: '',
      learner_facts: [],
      block_plan: { focus: '', introduce: [], recall: [], revisit: null },
      style_notes: [],
    },
    metrics: [],
    director_logs: [],
    drops: [],
    end_summary: null,
    day_key: 'rebuild',
    day_learner_count: 0,
    nour_reply_count: 0,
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
    opening_diag: null,
  };
}

function num(raw: string): number | null {
  if (raw === '—') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseStoredReport(markdown: string): {
  session: NourSession;
  config: SessionConfig;
  scenario: Scenario;
  run: number;
  startedAt: string;
  gitCommit: string;
  simLeaks: number;
  review: SessionReviewResult | null;
} {
  const lines = markdown.split(/\n/);
  const session = emptySession();
  const header = (label: string) =>
    lines.find((line) => line.startsWith(`${label}:`))?.slice(label.length + 1).trim() ??
    '';
  const configId = header('Config') as SessionConfig['id'];
  const scenarioId = header('Scenario') as Scenario['id'];
  const config = SESSION_CONFIGS[configId] ?? SESSION_CONFIGS.A;
  const scenario = SCENARIOS[scenarioId] ?? SCENARIOS.S1;
  const runMatch = lines[0]?.match(/run (\d+)/);
  const simLeaks = Number(
    lines.find((line) => line.startsWith('- sim_leak:'))?.split(':')[1]?.trim() ?? '0',
  );

  let i = 0;
  while (i < lines.length && lines[i] !== '## Transcript') i += 1;
  i += 1;

  let pendingLearner: SessionMessage | null = null;
  let pendingNour: SessionMessage | null = null;
  const flushNour = () => {
    if (!pendingNour) return;
    session.messages.push(pendingNour);
    if (pendingNour.metrics) session.metrics.push(pendingNour.metrics);
    pendingNour = null;
  };

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.startsWith('## ')) break;

    if (line.startsWith('**Learner T')) {
      flushNour();
      const text = line.replace(/^\*\*Learner T\d+(?: · [^:]+)?:\*\*\s*/, '');
      pendingLearner = {
        role: 'user',
        text,
        at: 'rebuild',
      };
      session.messages.push(pendingLearner);
      i += 1;
      continue;
    }
    if (line === 'sim_leak') {
      i += 1;
      continue;
    }
    if (line.startsWith('✎ ') && pendingLearner) {
      const correction: SessionCorrection = {
        severity: 'error',
        corrected_tl: line.slice(2).trim(),
        original: pendingLearner.text,
      };
      pendingLearner.correction = correction;
      session.corrections.push(correction);
      i += 1;
      continue;
    }
    if (line.startsWith('**Nour:**')) {
      flushNour();
      pendingNour = {
        role: 'assistant',
        text: line.slice('**Nour:**'.length).trim(),
        at: 'rebuild',
        cards: [],
        drops: [],
      };
      i += 1;
      continue;
    }
    if (pendingNour && line.startsWith('🃏 ')) {
      const body = line.slice(2).trim();
      const [tl, rest] = body.split(' = ');
      pendingNour.cards = pendingNour.cards ?? [];
      pendingNour.cards.push({
        tl: tl?.trim() ?? '',
        meaning_ar: rest?.split(' · ')[0]?.trim() ?? '',
        concept_en: '',
        image_url: rest?.includes('image yes') ? 'yes' : null,
      });
      i += 1;
      continue;
    }
    if (pendingNour && METRIC_RE.test(line)) {
      const match = line.match(METRIC_RE)!;
      const route = match[2] === 'teach' ? 'teach' : 'chat';
      const metrics: SessionMetrics = {
        model: match[1]!,
        route,
        reason: match[2],
        input_tokens: num(match[3]!),
        output_tokens: num(match[4]!),
        cached_input_tokens: Number(match[5]),
        ttft_ms: Number(match[6]),
        total_ms: Number(match[7]),
        cost_usd: null,
      };
      pendingNour.metrics = metrics;
      const dropped = line.split(' · dropped ')[1];
      if (dropped) {
        pendingNour.drops = dropped.split(' | ').map((item) => {
          const cut = item.indexOf(':');
          return {
            reason: cut >= 0 ? item.slice(0, cut) : item,
            line: cut >= 0 ? item.slice(cut + 1).trim() : '',
          };
        });
      }
      i += 1;
      continue;
    }
    if (line.startsWith('Director · ')) {
      flushNour();
      const tokens = Number(line.match(/tokens (\d+)/)?.[1] ?? '');
      const validation = line.split(' · ').find((part) => part.startsWith('ok') || part.includes('fail')) ?? 'ok';
      i += 1;
      let json = '';
      if (lines[i] === '```json') {
        i += 1;
        while (i < lines.length && lines[i] !== '```') {
          json += `${lines[i]}\n`;
          i += 1;
        }
        i += 1;
      }
      let output: unknown = json;
      try {
        output = JSON.parse(json);
      } catch {
        output = json;
      }
      const recall =
        output && typeof output === 'object'
          ? ((output as { block_plan?: { recall?: string[] } }).block_plan?.recall ?? [])
          : [];
      if (recall.length) session.notebook.block_plan.recall = recall;
      const log: DirectorLog = {
        trigger: line.split(' · ')[1] ?? 'every',
        input_tokens: Number.isFinite(tokens) ? tokens : null,
        output,
        validation,
        applied_from_turn: null,
        invented_fact_drops: [],
      };
      session.director_logs.push(log);
      const directorLine = line.match(
        /· (\d+|—)\/(\d+|—) \(cached (\d+)\) · (\$[0-9.]+|cost unknown)/,
      );
      if (directorLine) {
        session.metrics.push({
          model: config.director,
          route: 'director',
          reason: 'director',
          input_tokens: num(directorLine[1]!),
          output_tokens: num(directorLine[2]!),
          cached_input_tokens: Number(directorLine[3]),
          ttft_ms: 0,
          total_ms: 0,
          cost_usd: null,
        });
      } else if (Number.isFinite(tokens)) {
        session.metrics.push({
          model: config.director,
          route: 'director',
          reason: 'director',
          input_tokens: tokens,
          output_tokens: null,
          cached_input_tokens: 0,
          ttft_ms: 0,
          total_ms: 0,
          cost_usd: null,
        });
      }
      continue;
    }
    if (pendingNour && line && !line.startsWith('review:') && !line.startsWith('Director')) {
      pendingNour.text = `${pendingNour.text}\n${line}`.trim();
    }
    i += 1;
  }
  flushNour();

  const map = loadTopicMap(session.topic);
  session.word_facts = initialWordFacts(map);
  let lastNour = '';
  for (const message of session.messages) {
    if (message.role === 'assistant') {
      session.word_facts = noteHeard(session.word_facts, message.text);
      lastNour = message.text;
      session.nour_reply_count += 1;
      continue;
    }
    session.word_facts = noteUsed(
      session.word_facts,
      message.text,
      session.notebook.block_plan.recall,
      new Set(),
    );
    if (message.correction) {
      session.word_facts = noteStruggled(
        session.word_facts,
        message.text,
        message.correction.corrected_tl,
      );
    }
    void lastNour;
  }
  session.end_summary = buildEndSummary(session, map);
  session.day_learner_count = session.messages.filter((m) => m.role === 'user').length;

  if (session.corrections.length && !session.metrics.some((m) => m.route === 'correct')) {
    session.metrics.push({
      model: config.chat,
      route: 'correct',
      reason: 'correct',
      input_tokens: null,
      output_tokens: null,
      cached_input_tokens: null,
      ttft_ms: 0,
      total_ms: 0,
      cost_usd: null,
    });
  }

  const reviewNone = markdown.includes('## Reviewer\n\n- none');
  const review: SessionReviewResult | null = reviewNone
    ? {
        turns: [],
        issues: [],
        model: '',
        input_tokens: null,
        output_tokens: null,
        cached_input_tokens: null,
        cost_usd: null,
        warnings: [],
        raw: '',
        failed: true,
        error: 'reviewer did not run',
      }
    : null;

  return {
    session,
    config,
    scenario,
    run: Number(runMatch?.[1] ?? '1'),
    startedAt: header('Started'),
    gitCommit: header('Git'),
    simLeaks: Number.isFinite(simLeaks) ? simLeaks : 0,
    review,
  };
}

export async function attachStoredMetrics(
  session: NourSession,
  firstLearner: string,
): Promise<NourSession> {
  try {
    const { connectMongo, mongoConfigured } = await import('@/lib/mongo');
    const { V2NourSessionModel } = await import('@/lib/v2/mongo/models');
    if (!mongoConfigured()) return session;
    await connectMongo();
    const rows = await V2NourSessionModel().find({ topic: session.topic }).lean();
    const firstDirector = session.director_logs[0]?.input_tokens;
    const hit = rows.find((row) => {
      const messages = (row.messages ?? []) as NourSession['messages'];
      const learner = messages.find((message) => message.role === 'user');
      if (!learner || learner.text !== firstLearner) return false;
      const logs = (row.director_logs ?? []) as NourSession['director_logs'];
      return firstDirector == null || logs[0]?.input_tokens === firstDirector;
    });
    if (!hit) {
      const mongoose = await import('mongoose');
      await mongoose.default.disconnect();
      return session;
    }
    const metrics = (hit.metrics ?? []) as NourSession['metrics'];
    const director = metrics.filter((metric) => metric.route === 'director');
    const correct = metrics.filter((metric) => metric.route === 'correct');
    const kept = session.metrics.filter((metric) => {
      if (metric.route === 'director') return false;
      if (metric.route === 'correct') return correct.length === 0;
      return true;
    });
    const mongoose = await import('mongoose');
    await mongoose.default.disconnect();
    return {
      ...session,
      metrics: [...kept, ...director, ...correct],
      director_logs: ((hit.director_logs ?? session.director_logs) as NourSession['director_logs']),
    };
  } catch (err) {
    console.error('stored session lookup failed', err);
    return session;
  }
}

export async function rebuildStoredReportAsync(markdown: string): Promise<string> {
  const parsed = parseStoredReport(markdown);
  const firstLearner =
    parsed.session.messages.find((message) => message.role === 'user')?.text ?? '';
  const session = await attachStoredMetrics(parsed.session, firstLearner);
  return renderSessionMarkdown({
    config: parsed.config,
    scenario: parsed.scenario,
    run: parsed.run,
    session,
    simLeaks: parsed.simLeaks,
    review: parsed.review,
    overheadUsd: null,
    gitCommit: parsed.gitCommit,
    startedAt: parsed.startedAt,
    learnerTurns: [],
  });
}

export function rebuildStoredReport(markdown: string): string {
  const parsed = parseStoredReport(markdown);
  return renderSessionMarkdown({
    config: parsed.config,
    scenario: parsed.scenario,
    run: parsed.run,
    session: parsed.session,
    simLeaks: parsed.simLeaks,
    review: parsed.review,
    overheadUsd: null,
    gitCommit: parsed.gitCommit,
    startedAt: parsed.startedAt,
    learnerTurns: [],
  });
}

export function rebuildStoredReportFile(file: string): string {
  return rebuildStoredReport(readFileSync(file, 'utf8'));
}
