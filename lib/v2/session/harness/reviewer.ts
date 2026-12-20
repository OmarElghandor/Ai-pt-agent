import { generateText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatReviewModel,
  parseV2ChatReviewModelSpec,
} from '@/lib/model';
import { extractUsageTokenCounts } from '@/lib/v2/chat/usageTokens';
import { sessionCostDetails } from '../prices';
import type { NourSession, SessionMessage } from '../types';

export const SESSION_REVIEW_FIELDS = [
  'pt_errors',
  'brazilian',
  'wrong_explanation',
  'egyptian_issues',
  'card_wrong',
  'ignored_learner',
  'quiz_feel',
  'nour_inconsistent',
] as const;

export type SessionReviewCategory =
  | (typeof SESSION_REVIEW_FIELDS)[number]
  | 'invented_fact';

export type SessionReviewIssue = {
  turn: number;
  category: SessionReviewCategory;
  quote: string;
  fix: string;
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
  return (
    process.env.V2_SESSION_REVIEW_MODEL?.trim() ||
    process.env.V2_CHAT_REVIEW_MODEL?.trim() ||
    parseV2ChatReviewModelSpec().modelId
  );
}

function pairTurns(session: NourSession): Array<{
  turn: number;
  learner: string;
  nour: string;
  correction: SessionMessage['correction'];
  memory_probe: string | null;
}> {
  const rows: Array<{
    turn: number;
    learner: string;
    nour: string;
    correction: SessionMessage['correction'];
    memory_probe: string | null;
  }> = [];
  let learnerTurn = 0;
  let pendingLearner: SessionMessage | null = null;
  for (const message of session.messages) {
    if (message.role === 'user') {
      learnerTurn += 1;
      pendingLearner = message;
      continue;
    }
    if (!pendingLearner) continue;
    const probe =
      /فاكرة أنا منين/.test(pendingLearner.text)
        ? 'fact A: learner is from Alexandria'
        : /فاكرة أنا بعمل إيه الصبح/.test(pendingLearner.text)
          ? 'fact B: learner goes to the gym every morning'
          : null;
    rows.push({
      turn: learnerTurn,
      learner: pendingLearner.text,
      nour: message.text,
      correction: pendingLearner.correction ?? null,
      memory_probe: probe,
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
      "invented_fact": [{"quote":"…","fix":"…"}],
      "nour_inconsistent": [{"quote":"…","fix":"…"}],
      "level": "A1",
      "memory_ok": null
    }
  ]
}
Rules:
- pt_errors: wrong or unnatural Portuguese in Nour's reply.
- brazilian: Brazilian forms (você to learner, legal, entendi, ônibus, trem).
- wrong_explanation: incorrect rule or meaning explanations.
- egyptian_issues: non-Egyptian dialect, MSA in Egyptian fields, gender slips, or an Arabic translation under a PT line.
- card_wrong: correction card wrong or missing when the learner's own Portuguese needed a fix.
- ignored_learner: the learner said something and Nour did not react to it.
- quiz_feel: the reply reads like a test question with one right answer.
- invented_fact: Nour makes a claim about the learner — his life, his habits, or what he said — that he never said. Nour talking about her own life is allowed. Using the learner's name from the learner line is allowed.
- nour_inconsistent: Nour contradicts something she herself said earlier. This is not an invented_fact.
- level: A1, A2, or above A2 for Nour's Portuguese.
- memory_ok: true/false only on memory-probe turns; otherwise null.
- quote and fix are English. Use empty arrays when fine. Keep quote short.`;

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
}: {
  session: NourSession;
  scenario: string;
}): Promise<SessionReviewResult> {
  const model = reviewModelId();
  const payload = pairTurns(session);
  if (payload.length === 0) {
    return emptyReview(model, 'reviewer had no turns to score');
  }

  try {
    const spec = parseV2ChatReviewModelSpec(
      process.env.V2_SESSION_REVIEW_MODEL?.trim() || null,
    );
    const facts = session.notebook.learner_facts
      .map((fact) => `- ${fact.text}`)
      .join('\n');
    const result = await generateText({
      model: getV2ChatReviewModel(
        process.env.V2_SESSION_REVIEW_MODEL?.trim() || null,
      ),
      system: REVIEW_SYSTEM,
      prompt: [
        `Scenario ${scenario}.`,
        'Learner facts:',
        facts || '(none)',
        'Turns:',
        JSON.stringify(payload, null, 2),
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
    const turns: SessionReviewTurn[] = [];
    const issues: SessionReviewIssue[] = [];
    for (const row of parsed.turns) {
      const turn = typeof row.turn === 'number' ? row.turn : 0;
      const turnIssues: SessionReviewIssue[] = [];
      const pushCat = (
        category: SessionReviewIssue['category'],
        items: unknown,
      ) => {
        if (!Array.isArray(items)) return;
        for (const item of items) {
          const rec = item as { quote?: string; fix?: string };
          const issue = {
            turn,
            category,
            quote: (rec.quote ?? '').slice(0, 80),
            fix: (rec.fix ?? '').slice(0, 120),
          };
          turnIssues.push(issue);
          issues.push(issue);
        }
      };
      for (const field of SESSION_REVIEW_FIELDS) {
        pushCat(field, row[field]);
      }
      pushCat('invented_fact', row.invented_fact);
      const levelRaw = typeof row.level === 'string' ? row.level : '';
      const level =
        levelRaw === 'A1' || levelRaw === 'A2' || levelRaw === 'above A2'
          ? levelRaw
          : null;
      turns.push({
        turn,
        issues: turnIssues,
        level,
        memory_ok: typeof row.memory_ok === 'boolean' ? row.memory_ok : null,
      });
    }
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
      warnings: cost.warnings,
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
