import { generateText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatReviewModel,
  parseV2ChatReviewModelSpec,
} from '@/lib/model';
import { extractUsageTokenCounts } from '@/lib/v2/chat/usageTokens';
import { sessionCostUsd } from '../prices';
import type { NourSession, SessionMessage } from '../types';

export const SESSION_REVIEW_FIELDS = [
  'pt_errors',
  'brazilian',
  'wrong_explanation',
  'egyptian_issues',
  'card_wrong',
  'ignored_learner',
  'quiz_feel',
] as const;

export type SessionReviewCategory = (typeof SESSION_REVIEW_FIELDS)[number];

export type SessionReviewIssue = {
  turn: number;
  category: SessionReviewCategory | 'invented_fact';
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
  raw: string;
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

function reviewModelId(): string {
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
Review each Nour-led session turn. Return ONLY JSON:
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
- invented_fact: Nour states a name, place, or habit about the learner that is not in the dialogue.
- level: A1, A2, or above A2 for Nour's Portuguese.
- memory_ok: true/false only on memory-probe turns; otherwise null.
- Use empty arrays when fine. Keep quote short.`;

export async function reviewSession({
  session,
  scenario,
}: {
  session: NourSession;
  scenario: string;
}): Promise<SessionReviewResult> {
  const model = reviewModelId();
  const empty: SessionReviewResult = {
    turns: [],
    issues: [],
    model,
    input_tokens: null,
    output_tokens: null,
    cached_input_tokens: null,
    cost_usd: null,
    raw: '',
  };
  const payload = pairTurns(session);
  if (payload.length === 0) return empty;

  try {
    const spec = parseV2ChatReviewModelSpec(
      process.env.V2_SESSION_REVIEW_MODEL?.trim() || null,
    );
    const result = await generateText({
      model: getV2ChatReviewModel(
        process.env.V2_SESSION_REVIEW_MODEL?.trim() || null,
      ),
      system: REVIEW_SYSTEM,
      prompt: `Scenario ${scenario}. Turns:\n${JSON.stringify(payload, null, 2)}`,
      temperature: 0,
      maxOutputTokens: 4000,
      ...(spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {}),
    });
    const counts = extractUsageTokenCounts(result.usage);
    const parsed = extractJsonObject(result.text) as {
      turns?: Array<Record<string, unknown>>;
    } | null;
    const turns: SessionReviewTurn[] = [];
    const issues: SessionReviewIssue[] = [];
    for (const row of parsed?.turns ?? []) {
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
    return {
      turns,
      issues,
      model,
      input_tokens: counts.inputTokens,
      output_tokens: counts.outputTokens,
      cached_input_tokens: counts.cachedInputTokens,
      cost_usd: sessionCostUsd(model, {
        input_tokens: counts.inputTokens,
        output_tokens: counts.outputTokens,
        cached_input_tokens: counts.cachedInputTokens,
      }),
      raw: (result.text ?? '').slice(0, 4000),
    };
  } catch (err) {
    return {
      ...empty,
      raw: `reviewer_error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function reviewerNotes(result: SessionReviewResult): string[] {
  if (!result.issues.length && !result.raw.startsWith('reviewer_error')) {
    return ['none'];
  }
  const lines = result.issues.map(
    (issue) => `T${issue.turn} ${issue.category}: ${issue.quote} → ${issue.fix}`,
  );
  if (result.raw.startsWith('reviewer_error')) lines.push(result.raw);
  return lines;
}
