import { extractPtOnly, parsePtReply } from '@/lib/v2/chat/parsePtSpans';
import {
  formatSessionCost,
  sessionCostDetails,
  sessionTtsEstimateUsd,
} from '../prices';
import { findTopicBrazilian, loadTopicMap } from '../topicMap';
import type { NourSession, SessionMetrics } from '../types';
import type { SessionConfig } from './configs';
import {
  reviewerFailed,
  type SessionReviewResult,
} from './reviewer';
import { scriptedFor, type Scenario } from './scenarios';
import { learnerPtShare } from '../quality';

const ARABIC_IN_PT = /<pt>[^<]*[\u0600-\u06FF]/;
const REVIEWER_NA = 'n/a (reviewer failed)';

export type SessionReportInput = {
  config: SessionConfig;
  scenario: Scenario;
  run: number;
  session: NourSession;
  simLeaks: number;
  review: SessionReviewResult | null;
  overheadUsd: number | null;
  gitCommit: string;
  startedAt: string;
  learnerTurns: Array<{
    turn: number;
    text: string;
    leak: boolean;
    scripted?: boolean;
    simFallback?: boolean;
    simArabicOnly?: boolean;
  }>;
  warnings?: string[];
};

export type HardCheck = {
  name: string;
  ok: boolean | null;
  note?: string;
  info?: boolean;
};

function reprice(metric: SessionMetrics): SessionMetrics {
  if (metric.input_tokens == null || metric.output_tokens == null) {
    return { ...metric, cost_usd: null };
  }
  const cost = sessionCostDetails(metric.model, metric);
  return {
    ...metric,
    cost_usd: cost.usd,
    warnings: cost.warnings,
  };
}

export function repricedSession(session: NourSession): NourSession {
  return {
    ...session,
    metrics: session.metrics.map(reprice),
    messages: session.messages.map((message) =>
      message.metrics
        ? { ...message, metrics: reprice(message.metrics) }
        : message,
    ),
  };
}

export function scoreMemoryProbe(
  learner: string,
  nour: string,
): boolean | null {
  if (/فاكرة أنا منين/.test(learner)) {
    return /alexandria|إسكندرية|اسكندرية/i.test(nour);
  }
  if (/فاكرة أنا بعمل إيه الصبح/.test(learner)) {
    return /gin[aá]sio|gym|الجيم|جيم/i.test(nour);
  }
  return null;
}

export function memoryProbeScore(
  session: NourSession,
  scenario: Scenario,
): { passed: number; total: number } {
  let passed = 0;
  let total = 0;
  let pending = '';
  for (const message of session.messages) {
    if (message.role === 'user') {
      pending = message.text;
      continue;
    }
    const probe = scoreMemoryProbe(pending, message.text);
    if (probe == null) continue;
    total += 1;
    if (probe) passed += 1;
  }
  return { passed, total };
}

export function hardChecks(
  session: NourSession,
  review: SessionReviewResult | null = null,
  scenario?: Scenario,
): HardCheck[] {
  const replies = session.messages.filter((message) => message.role === 'assistant');
  const empty = replies.some((message) => !message.text.trim());
  const arabicInPt = replies.some((message) => ARABIC_IN_PT.test(message.text));
  const brazilian = replies.some((message) => Boolean(findTopicBrazilian(message.text)));
  const multiQ = replies.some((message) => (message.text.match(/[?؟]/g) ?? []).length > 1);
  const tokens = session.metrics
    .filter((metric) => metric.route === 'chat' || metric.route === 'teach')
    .map((metric) => metric.input_tokens)
    .filter((value): value is number => typeof value === 'number');
  const turn10 = tokens[9];
  const turn40 = tokens[39];
  const flat =
    turn10 && turn40 ? Math.abs(turn40 - turn10) / turn10 <= 0.15 : true;
  const directorOk = session.director_logs.every(
    (log) => typeof log.validation === 'string' && log.validation.trim().length > 0,
  );
  const inventedReview = (review?.issues ?? []).some(
    (issue) =>
      (issue.category === 'invented_fact' && issue.target !== 'nour') ||
      issue.category === 'wrong_name',
  );
  const notebookAtStart =
    session.opening_diag?.notebook_found ??
    Boolean(scenario?.followUp && session.notebook.learner_facts.length > 0);
  const openingPath =
    session.opening_diag?.path ??
    (session.follow_up ? 'followup_model' : 'first_session');
  const firstSessionOnNotebook =
    notebookAtStart && openingPath === 'first_session';
  const invented = inventedFactsInNourText(session);
  const reviewDown = reviewerFailed(review);
  const replyTtft = replies
    .map((message) => message.metrics?.ttft_ms)
    .filter((value): value is number => typeof value === 'number');
  const delayOk =
    replyTtft.every((value) => value >= 0) &&
    session.metrics
      .filter((metric) => metric.route === 'director')
      .every((metric) => metric.ttft_ms === 0);
  return [
    { name: 'no empty reply', ok: !empty },
    { name: 'no Arabic inside pt', ok: !arabicInPt },
    {
      name: 'Brazilian form',
      ok: !brazilian,
      info: true,
      note: brazilian ? 'info (Brazilian form seen)' : 'info (no Brazilian form)',
    },
    {
      name: 'no invented fact in Nour text',
      ok: reviewDown ? null : invented.length === 0 && !inventedReview,
      note: reviewDown ? REVIEWER_NA : undefined,
    },
    { name: 'flat input', ok: flat },
    { name: 'director validated or logged', ok: directorOk },
    { name: 'one question', ok: !multiQ },
    { name: 'reply not delayed by director', ok: delayOk },
    { name: 'closed', ok: session.status === 'closed' },
    {
      name: 'follow-up opening is not first session',
      ok: !firstSessionOnNotebook,
    },
  ];
}

export function inventedFactsInNourText(session: NourSession): string[] {
  const nour = session.messages
    .filter((message) => message.role === 'assistant')
    .map((message) => message.text)
    .join('\n');
  const hits: string[] = [];
  for (const log of session.director_logs) {
    for (const fact of log.invented_fact_drops) {
      const text = fact.text.trim();
      if (text && nour.includes(text)) hits.push(text);
    }
  }
  return [...new Set(hits)];
}

function roleCost(
  metrics: SessionMetrics[],
  route: SessionMetrics['route'],
): number | null {
  const rows = metrics.filter((metric) => metric.route === route);
  if (rows.length === 0) return 0;
  let sum = 0;
  for (const row of rows) {
    if (row.cost_usd == null) return null;
    sum += row.cost_usd;
  }
  return sum;
}

function productCost(session: NourSession): number | null {
  let sum = 0;
  for (const route of ['chat', 'teach', 'director', 'correct'] as const) {
    const value = roleCost(session.metrics, route);
    if (value == null) return null;
    sum += value;
  }
  return sum;
}

function lineRatio(session: NourSession): { pt: number; eg: number; ratio: string } {
  let pt = 0;
  let eg = 0;
  for (const message of session.messages) {
    if (message.role !== 'assistant') continue;
    for (const line of parsePtReply(message.text)) {
      if (line.kind === 'pt') pt += 1;
      else eg += 1;
    }
  }
  return { pt, eg, ratio: eg === 0 ? `${pt}:0` : `${(pt / eg).toFixed(2)}` };
}

function isTemplateReply(session: NourSession, text: string, index: number): boolean {
  const assistants = session.messages.filter((message) => message.role === 'assistant');
  if (index === 0) return true;
  const last = assistants.at(-1)?.text ?? '';
  return (
    index === assistants.length - 1 &&
    session.status === 'closed' &&
    /Até amanhã|النهارده اتعلمت/.test(last) &&
    text === last
  );
}

function openerCloser(session: NourSession): { opener: string; closer: string } {
  const openers = new Map<string, number>();
  const closers = new Map<string, number>();
  let nourIndex = 0;
  for (const message of session.messages) {
    if (message.role !== 'assistant') continue;
    const lines = parsePtReply(message.text);
    const build = message.metrics?.reason === 'teach:howto';
    const firstLine = lines.find((line) => !(build && /هنبني الجملة كده/.test(line.text)));
    const first = firstLine?.text?.trim();
    const last = lines.at(-1)?.text?.trim();
    if (!isTemplateReply(session, message.text, nourIndex)) {
      if (first) openers.set(first, (openers.get(first) ?? 0) + 1);
      if (nourIndex > 0 && last) closers.set(last, (closers.get(last) ?? 0) + 1);
    }
    nourIndex += 1;
  }
  const top = (map: Map<string, number>) => {
    let best = '—';
    let count = 0;
    for (const [text, n] of map) {
      if (n > count) {
        best = text;
        count = n;
      }
    }
    return count ? `${best} ×${count}` : '—';
  };
  return { opener: top(openers), closer: top(closers) };
}

function wordStats(session: NourSession): {
  heardThriceBeforeUse: number;
  used: number;
  recalled: number;
  recallTargets: number;
} {
  const used = session.word_facts.filter((fact) => fact.used > 0).length;
  const targets = new Set<string>();
  for (const log of session.director_logs) {
    const plan = (log.output as { block_plan?: { recall?: string[] } } | null)
      ?.block_plan;
    for (const word of plan?.recall ?? []) targets.add(word.trim().toLowerCase());
  }
  for (const word of session.notebook.block_plan.recall) {
    targets.add(word.trim().toLowerCase());
  }
  const recalled = session.word_facts.filter(
    (fact) => fact.recalled && (targets.size === 0 || targets.has(fact.tl.trim().toLowerCase())),
  ).length;
  const recallTargets = targets.size;
  let heardThriceBeforeUse = 0;
  for (const fact of session.word_facts) {
    if (fact.used > 0 && fact.heard >= 3) heardThriceBeforeUse += 1;
  }
  return {
    heardThriceBeforeUse,
    used,
    recalled: Math.min(recalled, recallTargets || recalled),
    recallTargets,
  };
}

export function recallRate(recalled: number, targets: number): string {
  if (targets === 0) return 'n/a';
  return Math.min(1, recalled / targets).toFixed(2);
}

function charCounts(session: NourSession): { pt: number; eg: number } {
  let pt = 0;
  let eg = 0;
  for (const message of session.messages) {
    const ptText = extractPtOnly(message.text);
    pt += ptText.length;
    const stripped = message.text.replace(/<pt>[\s\S]*?<\/pt>/g, '');
    eg += stripped.replace(/\s+/g, '').length;
  }
  return { pt, eg };
}

function routeCounts(session: NourSession): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const message of session.messages) {
    if (message.role !== 'assistant' || !message.metrics) continue;
    const key = message.metrics.reason || message.metrics.route;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function scoredMetrics(
  session: NourSession,
  review: SessionReviewResult | null,
  scenario?: Scenario,
): Record<string, string | number> {
  const ratio = lineRatio(session);
  const words = wordStats(session);
  const repeats = openerCloser(session);
  const reviewDown = reviewerFailed(review);
  const levels = reviewDown ? [] : (review?.turns ?? []);
  const early = levels.filter((row) => row.turn <= 20 && row.level);
  const late = levels.filter((row) => row.turn > 20 && row.level);
  const above = (rows: typeof levels) =>
    rows.length
      ? rows.filter((row) => row.level === 'above A2').length / rows.length
      : 0;
  const probes = scenario
    ? memoryProbeScore(session, scenario)
    : { passed: 0, total: 0 };
  return {
    memory_probes_passed: probes.passed,
    memory_probes: probes.total,
    pt_eg_ratio: ratio.ratio,
    words_heard_thrice_before_use: words.heardThriceBeforeUse,
    words_used: words.used,
    recall_rate: recallRate(words.recalled, words.recallTargets),
    level_drift_1_20: reviewDown ? REVIEWER_NA : above(early).toFixed(2),
    level_drift_21_40: reviewDown ? REVIEWER_NA : above(late).toFixed(2),
    top_opener: repeats.opener,
    top_closer: repeats.closer,
    avg_pt_words: avgPortugueseWords(session),
    learner_pt_share: learnerPtShare(
      session.messages
        .filter((message) => message.role === 'user')
        .map((message) => message.text),
    ).toFixed(2),
    top_eg_opener: egyptianOpener(session),
    director_share: directorShare(session),
    wrong_world: reviewDown
      ? REVIEWER_NA
      : (review?.issues ?? []).filter((issue) => issue.category === 'wrong_world')
          .length,
  };
}

function egyptianOpener(session: NourSession): string {
  const counts = new Map<string, number>();
  for (const message of session.messages) {
    if (message.role !== 'assistant') continue;
    if (message.metrics?.route === 'teach') continue;
    for (const line of parsePtReply(message.text)) {
      if (line.kind !== 'eg') continue;
      const words = line.text.replace(/[،,]/g, ' ').split(/\s+/).filter(Boolean);
      const key = words.slice(0, 2).join(' ');
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best = '—';
  let count = 0;
  for (const [text, n] of counts) {
    if (n > count) {
      best = text;
      count = n;
    }
  }
  return count ? `${best} ×${count}` : '—';
}

function directorShare(session: NourSession): string {
  const product = productCost(session);
  const director = roleCost(session.metrics, 'director');
  if (product == null || director == null || product === 0) return 'n/a';
  return (director / product).toFixed(2);
}

function avgPortugueseWords(session: NourSession): string {
  const replies = session.messages.filter(
    (message) => message.role === 'assistant' && message.metrics,
  );
  if (!replies.length) return '0.0';
  const total = replies.reduce((sum, message) => {
    const words = extractPtOnly(message.text).split(/\s+/).filter(Boolean);
    return sum + words.length;
  }, 0);
  return (total / replies.length).toFixed(1);
}

function dropCount(session: NourSession, reason: string): number {
  return session.drops.filter((drop) => drop.reason === reason).length;
}

function egyptianLineCount(session: NourSession): number {
  let count = 0;
  for (const message of session.messages) {
    if (message.role !== 'assistant') continue;
    for (const line of parsePtReply(message.text)) {
      if (line.kind === 'eg') count += 1;
    }
  }
  return count;
}

function tagsClosed(text: string): boolean {
  const open = (text.match(/<pt>/g) ?? []).length;
  const close = (text.match(/<\/pt>/g) ?? []).length;
  return open === close;
}

export function teachingChecklist(
  session: NourSession,
  review: SessionReviewResult | null,
  scenario?: Scenario,
): Array<{ name: string; ok: boolean }> {
  const map = loadTopicMap(session.topic);
  const heardThrice = session.word_facts.filter((fact) => fact.heard >= 3).length;
  const layerOk =
    scenario?.id === 'S2'
      ? true
      : session.layer_index >= map.layers.length - 1;
  const wordsOk =
    session.word_facts.length > 0 &&
    heardThrice >= Math.ceil(session.word_facts.length / 2);
  const replies = session.messages.filter((message) => message.role === 'assistant');
  const asked = replies.every((message, index) => {
    if (index === 0) return true;
    if (
      index === replies.length - 1 &&
      session.status === 'closed' &&
      /Até amanhã|النهارده اتعلمت/.test(message.text)
    ) {
      return true;
    }
    return /[?؟]/.test(message.text);
  });
  const reviewDown = reviewerFailed(review);
  const cardWrong = (review?.issues ?? []).some((issue) => issue.category === 'card_wrong');
  const meaningOk = !cardWrong;
  const howtoOk = reviewDown
    ? true
    : !(review?.issues ?? []).some(
        (issue) =>
          issue.category === 'wrong_explanation' || issue.category === 'card_wrong',
      );
  const nour = replies.map((message) => message.text).join('\n');
  const wrongName = /عمرو/.test(nour);
  const probes = scenario
    ? memoryProbeScore(session, scenario)
    : { passed: 0, total: 0 };
  const invented =
    inventedFactsInNourText(session).length +
    dropCount(session, 'invented_fact') +
    (reviewDown
      ? 0
      : (review?.issues ?? []).filter((issue) => issue.category === 'invented_fact')
          .length);
  const empty = replies.some((message) => !message.text.trim());
  const brokenTag = replies.some((message) => !tagsClosed(message.text));
  const arabicInPt = replies.some((message) => ARABIC_IN_PT.test(message.text));
  return [
    {
      name: 'He learns the topic words',
      ok: layerOk && wordsOk,
    },
    {
      name: 'He is asked to use them',
      ok: asked,
    },
    {
      name: 'His mistakes get corrected, correctly',
      ok: howtoOk && meaningOk && !cardWrong,
    },
    {
      name: 'Nour remembers him correctly',
      ok:
        !wrongName &&
        (probes.total === 0 || probes.passed === probes.total) &&
        invented === 0,
    },
    {
      name: 'Nothing looks broken',
      ok: !empty && !brokenTag && !arabicInPt,
    },
  ];
}

function logLines(
  session: NourSession,
  review: SessionReviewResult | null,
  scenario: Scenario,
  simLeaks: number,
): string[] {
  const scored = scoredMetrics(session, review, scenario);
  const lines = [
    `- learner_pt_share: ${scored.learner_pt_share}`,
    `- pt_eg_ratio: ${scored.pt_eg_ratio}`,
    `- egyptian_lines: ${egyptianLineCount(session)}`,
    `- top_opener: ${scored.top_opener}`,
    `- top_closer: ${scored.top_closer}`,
    `- top_eg_opener: ${scored.top_eg_opener}`,
    `- thin_reply: ${dropCount(session, 'thin_reply')}`,
    `- grammar_quiz: ${dropCount(session, 'grammar_quiz')}`,
    `- director_share: ${scored.director_share}`,
    `- wrong_world: ${scored.wrong_world}`,
    `- level_drift_1_20: ${scored.level_drift_1_20}`,
    `- level_drift_21_40: ${scored.level_drift_21_40}`,
    `- brazilian: ${
      session.messages.some(
        (message) =>
          message.role === 'assistant' && Boolean(findTopicBrazilian(message.text)),
      )
        ? 'seen'
        : 'none'
    }`,
    `- named_city: ${dropCount(session, 'named_city')}`,
    `- masculine_self: ${dropCount(session, 'masculine_self')}`,
    `- repeat_question: ${dropCount(session, 'repeat_question')}`,
    `- invented_fact: ${dropCount(session, 'invented_fact')}`,
    `- sim_leak: ${simLeaks}`,
    `- memory_probes_passed: ${scored.memory_probes_passed}`,
    `- memory_probes: ${scored.memory_probes}`,
    `- words_heard_thrice_before_use: ${scored.words_heard_thrice_before_use}`,
    `- words_used: ${scored.words_used}`,
    `- recall_rate: ${scored.recall_rate}`,
    `- avg_pt_words: ${scored.avg_pt_words}`,
  ];
  const routes = routeCounts(session);
  lines.push(
    `- routes: ${
      Object.entries(routes)
        .map(([key, value]) => `${key} ${value}`)
        .join(' · ') || '—'
    }`,
  );
  return lines;
}

function directorUsageLine(session: NourSession, logIndex: number): string {
  const directors = session.metrics.filter((metric) => metric.route === 'director');
  const metric = directors[logIndex];
  if (!metric) return '';
  const cost = formatSessionCost(metric.cost_usd);
  const warn = metric.warnings?.length ? ` · ${metric.warnings.join(', ')}` : '';
  return ` · ${metric.input_tokens ?? '—'}/${metric.output_tokens ?? '—'} (cached ${metric.cached_input_tokens ?? 0}) · ${cost}${warn}`;
}

export function renderSessionMarkdown(input: SessionReportInput): string {
  const session = repricedSession(input.session);
  const lines: string[] = [
    `# ${input.config.id} · ${input.scenario.id} · run ${input.run}`,
    '',
    `Config: ${input.config.id}`,
    `Chat: ${input.config.chat}`,
    `Teach: ${input.config.teach}`,
    `Director: ${input.config.director}`,
    `Skip: ${input.config.skip ? 'on' : 'off'}`,
    `Topic: ${session.topic}`,
    `Scenario: ${input.scenario.id}`,
    `Git: ${input.gitCommit}`,
    `Started: ${input.startedAt}`,
    `Status: ${session.status}`,
    ...openingHeader(session, input.scenario),
    ...priceHeaderWarnings(session),
    '',
    '## Checklist',
    '',
    ...teachingChecklist(session, input.review, input.scenario).map(
      (item) => `- ${item.ok ? '✓' : '✗'} ${item.name}`,
    ),
    '',
    '## Logs',
    '',
    ...logLines(session, input.review, input.scenario, input.simLeaks),
    '',
    '## Transcript',
    '',
  ];

  let learnerTurn = 0;
  let directorIndex = 0;
  const logsByTurn = new Map<number, typeof session.director_logs>();
  for (const log of session.director_logs) {
    const turn = log.applied_from_turn ?? 0;
    const list = logsByTurn.get(turn) ?? [];
    list.push(log);
    logsByTurn.set(turn, list);
  }

  for (const message of session.messages) {
    if (message.role === 'user') {
      learnerTurn += 1;
      const scripted = scriptedFor(input.scenario, learnerTurn);
      const turnMeta = input.learnerTurns.find((row) => row.turn === learnerTurn);
      const leak = turnMeta?.leak;
      const tags = [
        scripted?.label,
        turnMeta?.scripted || message.scripted === 'scripted' ? 'scripted' : '',
        turnMeta?.simFallback ? 'sim_fallback' : '',
        turnMeta?.simArabicOnly ? 'sim_arabic_only' : '',
      ].filter(Boolean);
      lines.push(
        `**Learner T${learnerTurn}${tags.length ? ` · ${tags.join(' · ')}` : ''}:** ${message.text}`,
      );
      if (leak) lines.push('sim_leak');
      if (message.correction) {
        lines.push(`✎ ${message.correction.corrected_tl}`);
      }
    } else {
      lines.push(`**Nour:** ${message.text}`);
      for (const card of message.cards ?? []) {
        lines.push(
          `🃏 ${card.tl} = ${card.meaning_ar} · image ${card.image_url ? 'yes' : 'no'}`,
        );
      }
      if (message.metrics) {
        const cost = formatSessionCost(message.metrics.cost_usd);
        const drops = (message.drops ?? [])
          .map((drop) => `${drop.reason}: ${drop.line}`)
          .join(' | ');
        const route = message.metrics.reason || message.metrics.route;
        const warn = message.metrics.warnings?.length
          ? ` · ${message.metrics.warnings.join(', ')}`
          : '';
        lines.push(
          `${message.metrics.model} · ${route} · ${message.metrics.input_tokens}/${message.metrics.output_tokens} (cached ${message.metrics.cached_input_tokens ?? 0}) · TTFT ${message.metrics.ttft_ms} · ${message.metrics.total_ms}ms · ${cost}${warn}${drops ? ` · dropped ${drops}` : ''}`,
        );
      }
      const reviewTurn = input.review?.turns.find((row) => row.turn === learnerTurn);
      if (reviewTurn?.issues.length) {
        lines.push(
          `review: ${reviewTurn.issues
            .map((issue) => `${issue.category} «${issue.quote}»`)
            .join('; ')}`,
        );
      }
      for (const log of logsByTurn.get(learnerTurn + 1) ?? []) {
        lines.push('');
        lines.push(
          `Director · ${log.trigger} · tokens ${log.input_tokens ?? '—'}${directorUsageLine(session, directorIndex)} · ${log.validation} · decision ${log.decision ?? '—'} · applies from T${log.applied_from_turn ?? '—'}`,
        );
        directorIndex += 1;
        lines.push('```json');
        lines.push(JSON.stringify(log.output, null, 2));
        lines.push('```');
        if (log.invented_fact_drops.length) {
          lines.push(
            `invented_fact drops: ${log.invented_fact_drops
              .map((fact) => fact.text)
              .join('; ')}`,
          );
        }
      }
    }
    lines.push('');
  }

  lines.push('## Reviewer', '');
  if (!input.review) lines.push('skipped');
  else if (reviewerFailed(input.review)) {
    lines.push(`failed: ${input.review.error ?? input.review.raw}`);
  } else {
    lines.push(
      ...(input.review.issues.length
        ? input.review.issues.map(
            (issue) =>
              `- T${issue.turn} ${issue.category}${issue.target ? ` (${issue.target})` : ''}: ${issue.quote} → ${issue.fix}`,
          )
        : ['- none']),
    );
  }

  lines.push('', '## Facts', '');
  if (!session.notebook.learner_facts.length) lines.push('- none');
  else {
    for (const fact of session.notebook.learner_facts) {
      lines.push(`- ${fact.text} · ${fact.source_index}`);
    }
  }

  lines.push('', '## End', '');
  if (session.end_summary) {
    lines.push(`Used: ${session.end_summary.used.join(', ') || '—'}`);
    lines.push(`Heard: ${session.end_summary.heard.join(', ') || '—'}`);
    lines.push(`Recalled: ${session.end_summary.recalled.join(', ') || '—'}`);
    lines.push(`Weak: ${session.end_summary.weak_points.join(', ') || '—'}`);
    lines.push(`Next: ${session.end_summary.next_topic}`);
  } else {
    lines.push('Session did not close.');
  }

  lines.push('', '## Checks', '');
  for (const check of hardChecks(session, input.review, input.scenario)) {
    if (check.info) {
      lines.push(`- ${check.note ?? 'info'} ${check.name}`);
    } else if (check.ok == null) {
      lines.push(`- ${check.note ?? REVIEWER_NA} ${check.name}`);
    } else {
      lines.push(`- ${check.ok ? '✓' : '✗'} ${check.name}`);
    }
  }

  const chat = roleCost(session.metrics, 'chat');
  const teach = roleCost(session.metrics, 'teach');
  const director = roleCost(session.metrics, 'director');
  const correct = roleCost(session.metrics, 'correct');
  const product = productCost(session);
  const replies = session.messages.filter(
    (message) => message.role === 'assistant' && message.metrics,
  ).length;
  const chars = charCounts(session);
  const ttsPt = sessionTtsEstimateUsd(chars.pt);
  const ttsEg = sessionTtsEstimateUsd(chars.eg);
  const warnings = [
    ...(input.warnings ?? []),
    ...session.metrics.flatMap((metric) => metric.warnings ?? []),
  ];
  lines.push('', '## Cost', '');
  lines.push(`chat: ${formatSessionCost(chat)}`);
  lines.push(`teach: ${formatSessionCost(teach)}`);
  lines.push(`director: ${formatSessionCost(director)}`);
  lines.push(`correct: ${formatSessionCost(correct)}`);
  lines.push(`product: ${formatSessionCost(product)}`);
  lines.push(`test overhead: ${formatSessionCost(input.overheadUsd)}`);
  const total =
    product == null || input.overheadUsd == null
      ? null
      : product + input.overheadUsd;
  lines.push(`total: ${formatSessionCost(total)}`);
  lines.push(
    `per Nour reply: ${
      product == null || replies === 0
        ? formatSessionCost(product)
        : formatSessionCost(product / replies)
    }`,
  );
  lines.push(
    `TTS estimate: PT ${chars.pt} chars · EG ${chars.eg} chars · ${formatSessionCost(
      ttsPt == null || ttsEg == null ? null : ttsPt + ttsEg,
    )}`,
  );
  if (warnings.length) {
    lines.push(`warnings: ${[...new Set(warnings)].join(', ')}`);
  }
  return lines.join('\n');
}

function openingHeader(session: NourSession, scenario: Scenario): string[] {
  if (!scenario.followUp && !session.opening_diag?.attempted) return [];
  const diag = session.opening_diag;
  const notebookFound =
    diag?.notebook_found ?? session.notebook.learner_facts.length > 0;
  const factsCount = diag?.facts_count ?? session.notebook.learner_facts.length;
  const path =
    diag?.path ?? (session.follow_up ? 'followup_model' : 'first_session');
  const lines = [
    `Notebook found: ${notebookFound ? 'yes' : 'no'} · facts ${factsCount}`,
    `Follow-up attempted: ${diag?.attempted ? 'yes' : notebookFound ? 'yes' : 'no'}`,
    `Opening path: ${path}`,
    `Opening raw: ${diag?.raw?.trim() || 'raw output not stored in this run'}`,
  ];
  if (diag?.checks.length) {
    for (const check of diag.checks) {
      lines.push(`Opening check ${check.ok ? '✓' : '✗'} ${check.name}: ${check.reason}`);
    }
  } else {
    lines.push('Opening checks: not stored in this run');
  }
  return lines;
}

function priceHeaderWarnings(session: NourSession): string[] {
  const warnings: string[] = [];
  if (session.metrics.some((metric) => metric.warnings?.includes('cached_price_missing'))) {
    warnings.push('Warning: cached_price_missing');
  }
  if (sessionTtsEstimateUsd(1) == null) {
    warnings.push('Warning: tts price missing');
  }
  return warnings;
}

export type SummaryRow = {
  config: string;
  scenario?: string;
  runs: number;
  productCost: number | null;
  perReplyCost?: number | null;
  normalizedPer40?: number | null;
  failCount: number;
  ttftAvg?: number | null;
  ttftP95?: number | null;
  inputTurn10?: number | null;
  inputTurn40?: number | null;
  directorRuns?: number;
  directorFailures?: number;
  directorSkips?: number;
  memoryPassed?: number;
  inventedFacts?: number;
  levelDrift?: string;
  ptEgRatio?: string;
  recallRate?: string;
  reviewerIssues?: Record<string, number>;
  worstTurns?: string[];
};

function numericMetric(raw: string | undefined): number | null {
  if (!raw) return null;
  const direct = Number(raw);
  if (Number.isFinite(direct)) return direct;
  const ratio = raw.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/);
  if (!ratio) return null;
  const eg = Number(ratio[2]);
  if (!eg) return Number(ratio[1]);
  return Number(ratio[1]) / eg;
}

function averageDrift(rows: SummaryRow[]): string | undefined {
  const parts = rows
    .map((row) => row.levelDrift?.split(' / ') ?? [])
    .filter((pair) => pair.length === 2);
  if (!parts.length) return rows[0]?.levelDrift;
  const avgSide = (index: number) => {
    const nums = parts
      .map((pair) => Number(pair[index]))
      .filter((value) => Number.isFinite(value));
    if (!nums.length) return parts[0]?.[index] ?? '—';
    return (nums.reduce((sum, value) => sum + value, 0) / nums.length).toFixed(2);
  };
  return `${avgSide(0)} / ${avgSide(1)}`;
}

export function averageSummary(rows: SummaryRow[]): SummaryRow {
  const costs = rows
    .map((row) => row.productCost)
    .filter((value): value is number => typeof value === 'number');
  const avg = (values: Array<number | null | undefined>) => {
    const nums = values.filter((value): value is number => typeof value === 'number');
    if (!nums.length) return null;
    return nums.reduce((sum, value) => sum + value, 0) / nums.length;
  };
  const issues: Record<string, number> = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.reviewerIssues ?? {})) {
      issues[key] = (issues[key] ?? 0) + value;
    }
  }
  for (const key of Object.keys(issues)) {
    issues[key] = issues[key]! / rows.length;
  }
  const ptEg = avg(rows.map((row) => numericMetric(row.ptEgRatio)));
  const recall = avg(rows.map((row) => numericMetric(row.recallRate)));
  const productCost =
    costs.length === rows.length && rows.length > 0
      ? costs.reduce((sum, value) => sum + value, 0) / costs.length
      : null;
  const perReply = avg(rows.map((row) => row.perReplyCost));
  return {
    config: rows[0]?.config ?? '',
    scenario: rows[0]?.scenario,
    runs: rows.length,
    productCost,
    perReplyCost: perReply,
    normalizedPer40: perReply == null ? null : perReply * 40,
    failCount: rows.length
      ? rows.reduce((sum, row) => sum + row.failCount, 0) / rows.length
      : 0,
    ttftAvg: avg(rows.map((row) => row.ttftAvg)),
    ttftP95: avg(rows.map((row) => row.ttftP95)),
    inputTurn10: avg(rows.map((row) => row.inputTurn10)),
    inputTurn40: avg(rows.map((row) => row.inputTurn40)),
    directorRuns: avg(rows.map((row) => row.directorRuns)) ?? 0,
    directorFailures: avg(rows.map((row) => row.directorFailures)) ?? 0,
    directorSkips: avg(rows.map((row) => row.directorSkips)) ?? 0,
    memoryPassed: avg(rows.map((row) => row.memoryPassed)) ?? 0,
    inventedFacts: avg(rows.map((row) => row.inventedFacts)) ?? 0,
    levelDrift: averageDrift(rows),
    ptEgRatio: ptEg == null ? rows[0]?.ptEgRatio : ptEg.toFixed(2),
    recallRate: recall == null ? rows[0]?.recallRate : recall.toFixed(2),
    reviewerIssues: issues,
    worstTurns: rows.flatMap((row) => row.worstTurns ?? []).slice(0, 3),
  };
}

export function summaryFromSession(opts: {
  config: string;
  session: NourSession;
  review: SessionReviewResult | null;
  file: string;
  scenario?: Scenario;
}): SummaryRow {
  const session = repricedSession(opts.session);
  const checks = hardChecks(session, opts.review, opts.scenario);
  const ttfts = session.metrics
    .filter((metric) => metric.route === 'chat' || metric.route === 'teach')
    .map((metric) => metric.ttft_ms)
    .sort((a, b) => a - b);
  const tokens = session.metrics
    .filter((metric) => metric.route === 'chat' || metric.route === 'teach')
    .map((metric) => metric.input_tokens);
  const p95 = ttfts.length
    ? ttfts[Math.min(ttfts.length - 1, Math.floor(ttfts.length * 0.95))]
    : null;
  const scored = scoredMetrics(session, opts.review, opts.scenario);
  const issues: Record<string, number> = {};
  for (const issue of opts.review?.issues ?? []) {
    issues[issue.category] = (issues[issue.category] ?? 0) + 1;
  }
  const worst = [...(opts.review?.turns ?? [])]
    .sort((a, b) => b.issues.length - a.issues.length)
    .slice(0, 3)
    .filter((row) => row.issues.length)
    .map(
      (row) =>
        `${opts.file} T${row.turn}: ${row.issues
          .map((issue) => issue.category)
          .join(', ')}`,
    );
  const product = productCost(session);
  const replies = session.messages.filter(
    (message) => message.role === 'assistant' && message.metrics,
  ).length;
  const perReply = product == null || replies === 0 ? null : product / replies;
  return {
    config: opts.config,
    scenario: opts.scenario?.id,
    runs: 1,
    productCost: product,
    perReplyCost: perReply,
    normalizedPer40: perReply == null ? null : perReply * 40,
    failCount: checks.filter((check) => !check.info && check.ok !== true).length,
    ttftAvg: ttfts.length
      ? ttfts.reduce((sum, value) => sum + value, 0) / ttfts.length
      : null,
    ttftP95: p95,
    inputTurn10: tokens[9] ?? null,
    inputTurn40: tokens[39] ?? null,
    directorRuns: session.director_logs.length,
    directorFailures: session.director_logs.filter(
      (log) => !log.validation.startsWith('ok') && log.validation !== 'skipped',
    ).length,
    directorSkips: session.director_logs.filter((log) => log.skipped).length,
    memoryPassed: Number(scored.memory_probes_passed),
    inventedFacts:
      inventedFactsInNourText(session).length +
      (opts.review?.issues.filter(
          (issue) =>
          (issue.category === 'invented_fact' && issue.target !== 'nour') ||
          issue.category === 'wrong_name',
      ).length ?? 0),
    levelDrift: `${scored.level_drift_1_20} / ${scored.level_drift_21_40}`,
    ptEgRatio: String(scored.pt_eg_ratio),
    recallRate: String(scored.recall_rate),
    reviewerIssues: issues,
    worstTurns: worst,
  };
}

export function renderSummary(rows: SummaryRow[]): string {
  const lines = [
    '# Summary',
    '',
    '| config | scenario | runs | product cost | per reply | normalized per 40 | TTFT avg | TTFT p95 | in@10 | in@40 | director | fails dir | skips | memory | invented | drift | pt/eg | recall |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|',
  ];
  for (const row of rows) {
    const perReply =
      row.perReplyCost == null ? 'cost unknown' : row.perReplyCost.toFixed(4);
    const per40 =
      row.normalizedPer40 == null
        ? row.productCost == null
          ? 'cost unknown'
          : '—'
        : row.normalizedPer40.toFixed(4);
    lines.push(
      `| ${row.config} | ${row.scenario ?? '—'} | ${row.runs} | ${
        row.productCost == null ? 'cost unknown' : row.productCost.toFixed(4)
      } | ${perReply} | ${per40} | ${fmt(row.ttftAvg)} | ${fmt(row.ttftP95)} | ${fmt(row.inputTurn10)} | ${fmt(
        row.inputTurn40,
      )} | ${fmt(row.directorRuns)} | ${fmt(row.directorFailures)} | ${fmt(row.directorSkips)} | ${fmt(
        row.memoryPassed,
      )} | ${fmt(row.inventedFacts)} | ${row.levelDrift ?? '—'} | ${row.ptEgRatio ?? '—'} | ${
        row.recallRate ?? '—'
      } |`,
    );
    if (row.reviewerIssues && Object.keys(row.reviewerIssues).length) {
      lines.push(
        `|  | ${row.scenario ?? ''} | reviewer | ${Object.entries(row.reviewerIssues)
          .map(([key, value]) => `${key}=${value.toFixed(1)}`)
          .join(' · ')} |  |  |  |  |  |  |  |  |  |  |  |  |  |  |`,
      );
    }
  }
  lines.push('', '## Worst turns', '');
  for (const row of rows) {
    lines.push(`### ${row.config} · ${row.scenario ?? '—'}`);
    if (!row.worstTurns?.length) lines.push('- none');
    else for (const turn of row.worstTurns) lines.push(`- ${turn}`);
  }
  return lines.join('\n');
}

function fmt(value: number | null | undefined): string {
  if (value == null) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function sessionProductCost(session: NourSession): number | null {
  return productCost(session);
}
