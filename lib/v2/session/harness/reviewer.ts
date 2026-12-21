import { generateText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatModel,
  parseV2ChatModelSpec,
} from '@/lib/model';
import { extractUsageTokenCounts } from '@/lib/v2/chat/usageTokens';
import { sessionCostDetails } from '../prices';
import type { NourSession, SessionMessage } from '../types';

export const SESSION_REVIEW_MODEL = 'Qwen/Qwen3.8-Max';

export const SESSION_REVIEW_FIELDS = [
  'pt_errors',
  'brazilian',
  'wrong_explanation',
  'egyptian_issues',
  'card_wrong',
  'ignored_learner',
  'quiz_feel',
  'nour_inconsistent',
  'grammar_quiz',
  'wrong_name',
  'wrong_world',
] as const;

export type SessionReviewCategory =
  | (typeof SESSION_REVIEW_FIELDS)[number]
  | 'invented_fact';

export type SessionReviewIssue = {
  turn: number;
  category: SessionReviewCategory;
  quote: string;
  fix: string;
  target?: 'learner' | 'nour';
};

export type SessionReviewTurn = {
  turn: number;
  issues: SessionReviewIssue[];
  level: 'A1' | 'A2' | 'above A2' | null;
  memory_ok: boolean | null;
};

export type SessionReviewResult = {
  turns: SessionReviewTurn[];
  issues: SessionReviewIssue[];
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cached_input_tokens: number | null;
  cost_usd: number | null;
  warnings: string[];
  raw: string;
  failed: boolean;
  error: string | null;
};

export type ReviewerCall = (opts: {
  session: NourSession;
  scenario: string;
  mode?: 'sample' | 'full';
}) => Promise<SessionReviewResult>;

function extractJsonObject(text: string): unknown | null {
  const t = text.trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    /* try fenced / embedded */
  }
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {
      /* continue */
    }
  }
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(t.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  return null;
}

export function reviewModelId(): string {
  return process.env.V2_SESSION_REVIEW_MODEL?.trim() || SESSION_REVIEW_MODEL;
}

export function templateFlags(session: NourSession): {
  opening: string;
  close: string;
} {
  const assistants = session.messages.filter((message) => message.role === 'assistant');
  const last = assistants.at(-1)?.text ?? '';
  const close =
    session.status === 'closed' && /Até amanhã|النهارده اتعلمت/.test(last)
      ? last
      : '';
  return {
    opening: assistants[0]?.text ?? '',
    close,
  };
}

function pairTurns(session: NourSession): Array<{
  turn: number;
  learner: string;
  nour: string;
  correction: SessionMessage['correction'];
  memory_probe: string | null;
  template: boolean;
}> {
  const rows: Array<{
    turn: number;
    learner: string;
    nour: string;
    correction: SessionMessage['correction'];
    memory_probe: string | null;
    template: boolean;
  }> = [];
  const templates = templateFlags(session);
  let learnerTurn = 0;
  let pendingLearner: SessionMessage | null = null;
  let sawUser = false;
  const opening = session.messages.find((message) => message.role === 'assistant');
  if (opening) {
    rows.push({
      turn: 0,
      learner: '',
      nour: opening.text,
      correction: null,
      memory_probe: null,
      template: true,
    });
  }
  for (const message of session.messages) {
    if (message.role === 'user') {
      learnerTurn += 1;
      pendingLearner = message;
      sawUser = true;
      continue;
    }
    if (!pendingLearner) continue;
    const probe =
      /فاكرة أنا منين/.test(pendingLearner.text)
        ? 'fact A: learner is from Alexandria'
        : /فاكرة أنا بعمل إيه الصبح/.test(pendingLearner.text)
          ? 'fact B: learner goes to the gym every morning'
          : null;
    const template =
      message.text === templates.opening ||
      (Boolean(templates.close) && message.text === templates.close && sawUser && learnerTurn === session.messages.filter((row) => row.role === 'user').length);
    rows.push({
      turn: learnerTurn,
      learner: pendingLearner.text,
      nour: message.text,
      correction: pendingLearner.correction ?? null,
      memory_probe: probe,
      template,
    });
    pendingLearner = null;
  }
  return rows;
}

const REVIEW_SYSTEM = `You are a native European Portuguese (pt-PT) teacher who also knows Egyptian Arabic.
Review each Nour-led session turn. Write every finding in English. Return ONLY JSON:
{
  "turns": [
    {
      "turn": 1,
      "pt_errors": [{"quote":"…","fix":"…"}],
      "brazilian": [{"quote":"…","fix":"…"}],
      "wrong_explanation": [{"quote":"…","fix":"…"}],
      "egyptian_issues": [{"quote":"…","fix":"…"}],
      "card_wrong": [{"quote":"…","fix":"…"}],
      "ignored_learner": [{"quote":"…","fix":"…"}],
      "quiz_feel": [{"quote":"…","fix":"…"}],
      "grammar_quiz": [{"quote":"…","fix":"…"}],
      "invented_fact": [{"quote":"…","fix":"…","target":"learner"}],
      "wrong_name": [{"quote":"…","fix":"…"}],
      "wrong_world": [{"quote":"…","fix":"…"}],
      "nour_inconsistent": [{"quote":"…","fix":"…"}],
      "level": "A1",
      "memory_ok": null
    }
  ]
}
Rules:
- pt_errors: wrong or unnatural Portuguese in Nour's reply.
- brazilian: Brazilian forms (você to learner, legal, entendi, ônibus, trem). Info only this round: still report them. They do not fail the session. Do not flag pt-PT: há, estou a + infinitive, percebi, autocarro, pequeno-almoço.
- wrong_explanation: incorrect rule or meaning explanations.
- egyptian_issues: non-Egyptian dialect, MSA in Egyptian fields, gender slips, or an Arabic translation under a PT line.
- card_wrong: only when the card's corrected sentence is wrong or the meaning changed. "Card shown" or "card on a later turn" is not a finding.
- ignored_learner: the learner said something and Nour did not react to it.
- quiz_feel: the reply reads like a test question with one right answer.
- grammar_quiz: Nour asks which Portuguese word is right (a quoted word plus ou / ولا). Explain grammar only when the learner asks.
- invented_fact: a claim about the learner that he never made. A question is not a claim. A claim about a place, such as its weather, is not a learner fact.
- wrong_name: Nour calls the learner by a name other than Omar / عمر.
- wrong_world: a wrong fact about the world, the season, or the date.
- nour_inconsistent: Nour contradicts something she herself said earlier, or the persona card: from Cairo, in Lisbon for 6 years, works in a café near the river, a Sporting fan, likes walking by the Tejo. This is not an invented_fact.
- Template lines (opening, close, filler) are marked template:true. Do not review them. Return empty arrays.
- Quotes must be copied exactly from Nour's reply, in the original language. Never transliterate.
- level: A1, A2, or above A2 for Nour's Portuguese.
- memory_ok: true/false only on memory-probe turns; otherwise null.
- fix is English. Use empty arrays when fine.`;

function emptyReview(model: string, error: string | null): SessionReviewResult {
  return {
    turns: [],
    issues: [],
    model,
    input_tokens: null,
    output_tokens: null,
    cached_input_tokens: null,
    cost_usd: null,
    warnings: [],
    raw: error ? `reviewer_error: ${error}` : '',
    failed: Boolean(error),
    error,
  };
}

export async function reviewSession({
  session,
  scenario,
  mode = 'full',
}: {
  session: NourSession;
  scenario: string;
  mode?: 'sample' | 'full';
}): Promise<SessionReviewResult> {
  const model = reviewModelId();
  const payload = pairTurns(session);
  const reviewed =
    mode === 'sample'
      ? payload.filter((row, index) => {
          if (row.memory_probe) return true;
          if (index === 0 || index === payload.length - 1) return true;
          return row.turn > 0 && row.turn % 5 === 0;
        })
      : payload;
  if (reviewed.length === 0) {
    return emptyReview(model, 'reviewer had no turns to score');
  }

  try {
    const spec = parseV2ChatModelSpec(model, null);
    const facts = session.notebook.learner_facts
      .map((fact) => `- ${fact.text}`)
      .join('\n');
    const result = await generateText({
      model: getV2ChatModel(model),
      system: REVIEW_SYSTEM,
      prompt: [
        `Scenario ${scenario}.`,
        'Learner facts:',
        facts || '(none)',
        'pt-PT note: há, estou a + infinitive, percebi, autocarro and pequeno-almoço are pt-PT. Do not flag them.',
        'Turns (template true means do not review):',
        JSON.stringify(reviewed, null, 2),
      ].join('\n'),
      temperature: 0,
      maxOutputTokens: 16000,
      ...(spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {}),
    });
    const counts = extractUsageTokenCounts(result.usage);
    const cost = sessionCostDetails(model, {
      input_tokens: counts.inputTokens,
      output_tokens: counts.outputTokens,
      cached_input_tokens: counts.cachedInputTokens,
    });
    const parsed = extractJsonObject(result.text) as {
      turns?: Array<Record<string, unknown>>;
    } | null;
    if (!parsed || !Array.isArray(parsed.turns)) {
      return {
        ...emptyReview(model, 'reviewer JSON could not be parsed'),
        input_tokens: counts.inputTokens,
        output_tokens: counts.outputTokens,
        cached_input_tokens: counts.cachedInputTokens,
        cost_usd: cost.usd,
        warnings: cost.warnings,
        raw: (result.text ?? '').slice(0, 4000),
      };
    }
    const sanitized = sanitizeReviewTurns(session, parsed.turns);
    const turns = sanitized.turns;
    const issues = sanitized.issues;
    if (turns.length === 0) {
      return {
        ...emptyReview(model, 'reviewer returned no turns'),
        input_tokens: counts.inputTokens,
        output_tokens: counts.outputTokens,
        cached_input_tokens: counts.cachedInputTokens,
        cost_usd: cost.usd,
        warnings: cost.warnings,
        raw: (result.text ?? '').slice(0, 4000),
      };
    }
    return {
      turns,
      issues,
      model,
      input_tokens: counts.inputTokens,
      output_tokens: counts.outputTokens,
      cached_input_tokens: counts.cachedInputTokens,
      cost_usd: cost.usd,
      warnings: [...cost.warnings, ...sanitized.warnings],
      raw: (result.text ?? '').slice(0, 4000),
      failed: false,
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('nour session reviewer failed', message);
    return emptyReview(model, message);
  }
}

function quoteInNour(quote: string, nour: string): boolean {
  const needle = quote.trim();
  if (!needle) return false;
  return nour.includes(needle);
}

function cardFindingAllowed(
  correction: SessionMessage['correction'],
  quote: string,
  fix: string,
): boolean {
  if (!correction?.corrected_tl) return false;
  const hay = `${quote} ${fix}`.toLowerCase();
  if (/card shown|later turn|missing card|no card/.test(hay)) return false;
  return (
    correction.corrected_tl.includes(quote.trim()) ||
    (correction.original ?? '').includes(quote.trim()) ||
    /meaning|wrong|incorrect/.test(hay)
  );
}

export function sanitizeReviewTurns(
  session: NourSession,
  rawTurns: Array<Record<string, unknown>>,
): { turns: SessionReviewTurn[]; issues: SessionReviewIssue[]; warnings: string[] } {
  const payload = pairTurns(session);
  const byTurn = new Map(payload.map((row) => [row.turn, row]));
  const earlierNour = payload
    .filter((row) => !row.template)
    .map((row) => row.nour)
    .join('\n');
  const warnings: string[] = [];
  const turns: SessionReviewTurn[] = [];
  const issues: SessionReviewIssue[] = [];

  for (const row of rawTurns) {
    const turn = typeof row.turn === 'number' ? row.turn : 0;
    const paired = byTurn.get(turn);
    const nour = paired?.nour ?? '';
    const turnIssues: SessionReviewIssue[] = [];

    const consider = (
      category: SessionReviewIssue['category'],
      items: unknown,
    ) => {
      if (!Array.isArray(items) || paired?.template) return;
      for (const item of items) {
        const rec = item as { quote?: string; fix?: string; target?: string };
        const quote = (rec.quote ?? '').trim();
        const fix = (rec.fix ?? '').trim();
        if (!quoteInNour(quote, nour)) {
          warnings.push('reviewer_bad_quote');
          continue;
        }
        if (category === 'card_wrong' && !cardFindingAllowed(paired?.correction, quote, fix)) {
          continue;
        }
        if (category === 'invented_fact' && /[?؟]\s*$/.test(quote)) {
          continue;
        }
        if (category === 'invented_fact') {
          const target = rec.target === 'nour' ? 'nour' : 'learner';
          if (target === 'nour') {
            if (earlierNour && earlierNour !== nour) {
              const moved: SessionReviewIssue = {
                turn,
                category: 'nour_inconsistent',
                quote,
                fix,
                target: 'nour',
              };
              turnIssues.push(moved);
              issues.push(moved);
            }
            continue;
          }
          const issue: SessionReviewIssue = {
            turn,
            category,
            quote,
            fix,
            target: 'learner',
          };
          turnIssues.push(issue);
          issues.push(issue);
          continue;
        }
        const issue: SessionReviewIssue = { turn, category, quote, fix };
        turnIssues.push(issue);
        issues.push(issue);
      }
    };

    for (const field of SESSION_REVIEW_FIELDS) {
      consider(field, row[field]);
    }
    consider('invented_fact', row.invented_fact);
    const levelRaw = typeof row.level === 'string' ? row.level : '';
    const level =
      levelRaw === 'A1' || levelRaw === 'A2' || levelRaw === 'above A2'
        ? levelRaw
        : null;
    turns.push({
      turn,
      issues: turnIssues,
      level: paired?.template ? null : level,
      memory_ok: typeof row.memory_ok === 'boolean' ? row.memory_ok : null,
    });
  }

  return { turns, issues, warnings: [...new Set(warnings)] };
}

export function reviewerFailed(result: SessionReviewResult | null): boolean {
  if (!result) return true;
  return result.failed || Boolean(result.error);
}

export function reviewerNotes(result: SessionReviewResult): string[] {
  if (reviewerFailed(result)) {
    return [result.error ?? result.raw ?? 'reviewer failed'];
  }
  if (!result.issues.length) return ['none'];
  return result.issues.map(
    (issue) => `T${issue.turn} ${issue.category}: ${issue.quote} → ${issue.fix}`,
  );
}
