import { generateText } from 'ai';
import { z } from 'zod';
import { extractJson } from '@/lib/generation/claudeClient';
import { getV2ChatModel } from '@/lib/model';
import {
  SCORE_ERROR_TYPES,
  type ScoreError,
  type ScoreErrorType,
  type ScoreRequest,
} from './types';

/** Scorer LLM budget — 3s was too tight (DeepInfra often ~3–5s → false unclear). */
export const SCORE_TIMEOUT_MS = Number(
  process.env.V2_SCORE_TIMEOUT_MS?.trim() || 8_000,
);

const LlmSchema = z.object({
  errors: z
    .array(
      z.object({
        type: z.string(),
        words: z.array(z.string()).optional(),
      }),
    )
    .default([]),
  corrected_tl: z.string().optional(),
  feedback_eg: z.string().optional(),
  /** Natural reply in the moment that skips the target (22 §4.2). */
  fits_context: z.boolean().optional(),
  /** Whether the pack's next_line still fits after this answer. */
  next_line_fits: z.boolean().optional(),
});

export type ScoreLlmOutput = {
  errors: ScoreError[];
  corrected_tl?: string;
  feedback_eg?: string;
  fits_context?: boolean;
  next_line_fits?: boolean;
};

const SCORE_SYSTEM = `You list Portuguese answer errors for an Egyptian learner of European Portuguese (pt-PT).
Return ONLY JSON:
{
  "errors": [{ "type": "<error_type>", "words": ["…"] }],
  "corrected_tl": "<closest accepted or smallest fix of what they said>",
  "feedback_eg": "<one short Egyptian line explaining the main fix>",
  "fits_context": false,
  "next_line_fits": true
}

error type must be one of:
meaning_wrong, missing_target, wrong_item, verb_form, missing_part, agreement,
register, brazilian, word_order, small_word, courtesy_missing, extra_wrong_word,
accent_spelling, harmless_extra

Rules:
- Do NOT invent a numeric score.
- Prefer the closest accepted answer as corrected_tl when the target is fixed.
- agreement: article/gender (uma café, boa dia, obrigada said by a man).
- brazilian: Brazilian word order/forms (Me chamo…).
- register: politeness (Quero vs Queria; tu vs o senhor).
- meaning_wrong: different meaning (Boa noite in the morning).
- missing_target: tested phrase mostly missing — BUT if the reply is a natural,
  understandable answer in this moment (see narration / character line), set
  fits_context=true instead and do NOT use missing_target / meaning_wrong.
- wrong_item: same kind of item but wrong choice (chá vs café; até logo vs até amanhã).
- courtesy_missing: missing «por favor», «se faz favor», «obrigado/obrigada» when
  that is NOT the tested item, or a missing greeting before the answer. Costs 0.
- harmless_extra: extra eu / olá / name / muito that does not change meaning — usually omit.
- For spoken input, do not list accent_spelling (accents are not heard).
- fits_context: true when the learner said something natural for the moment that
  does not use the target (e.g. «Obrigado» when handed coffee; «Posso pagar com
  cartão?» when paying). Still list small errors on what they said.
- next_line_fits: false only when fits_context is true AND the pack's next_line
  would sound wrong after this answer (needs a short live bridge). Default true.
- feedback_eg is Egyptian Arabic, one short line, may mix a Portuguese word.`;

function allowedType(t: string): t is ScoreErrorType {
  return (SCORE_ERROR_TYPES as string[]).includes(t);
}

export function parseScoreLlmOutput(
  raw: string,
  req: ScoreRequest,
): ScoreLlmOutput {
  const json = extractJson(raw);
  const parsed = LlmSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error('score_llm_parse');
  }
  const errors: ScoreError[] = [];
  for (const e of parsed.data.errors) {
    if (!allowedType(e.type)) continue;
    if (req.input_mode === 'spoken' && e.type === 'accent_spelling') continue;
    errors.push({ type: e.type, words: e.words });
  }

  let corrected = parsed.data.corrected_tl?.trim();
  const fits = Boolean(parsed.data.fits_context);
  if (corrected && !req.target.open && req.target.accepted.length > 0 && !fits) {
    const hit = req.target.accepted.find(
      (a) => a.trim().toLowerCase() === corrected!.toLowerCase(),
    );
    if (!hit) {
      corrected = closestAccepted(req.transcript, req.target.accepted);
    } else {
      corrected = hit;
    }
  }

  return {
    errors,
    corrected_tl: fits
      ? corrected || undefined
      : corrected || req.target.accepted[0],
    feedback_eg: parsed.data.feedback_eg?.trim(),
    fits_context: fits || undefined,
    next_line_fits:
      parsed.data.next_line_fits === undefined
        ? undefined
        : Boolean(parsed.data.next_line_fits),
  };
}

function closestAccepted(learner: string, accepted: string[]): string {
  const ln = learner.toLowerCase();
  let best = accepted[0]!;
  let bestScore = Infinity;
  for (const a of accepted) {
    const d = Math.abs(a.length - learner.length);
    if (a.toLowerCase() === ln) return a;
    if (d < bestScore) {
      bestScore = d;
      best = a;
    }
  }
  return best;
}

function buildUserMessage(req: ScoreRequest): string {
  const gender =
    req.gender === 'f' ? 'female' : req.gender === 'm' ? 'male' : 'unknown';
  return [
    `input_mode: ${req.input_mode}`,
    `learner_gender: ${gender}`,
    req.target.task_eg ? `task_eg: ${req.target.task_eg}` : null,
    req.target.narration_eg
      ? `narration_eg: ${req.target.narration_eg}`
      : null,
    req.target.character_line_tl
      ? `character_line_tl: ${req.target.character_line_tl}`
      : null,
    req.target.next_line_tl
      ? `next_line_tl: ${req.target.next_line_tl}`
      : null,
    req.target.tested_item_ids?.length
      ? `tested_item_ids: ${req.target.tested_item_ids.join(', ')}`
      : null,
    `accepted: ${JSON.stringify(req.target.accepted)}`,
    req.target.open ? 'open_slot: true' : 'open_slot: false',
    `transcript: ${req.transcript}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function getScoreModel() {
  const raw = process.env.V2_SCORE_MODEL?.trim();
  return getV2ChatModel(raw || null);
}

export type ScoreLlmFn = (req: ScoreRequest) => Promise<ScoreLlmOutput>;

export async function callScoreLlm(
  req: ScoreRequest,
  opts?: { timeoutMs?: number },
): Promise<ScoreLlmOutput> {
  const timeoutMs = opts?.timeoutMs ?? SCORE_TIMEOUT_MS;
  const result = await Promise.race([
    generateText({
      model: getScoreModel(),
      system: SCORE_SYSTEM,
      prompt: buildUserMessage(req),
      temperature: 0,
      maxOutputTokens: 400,
    }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('score_timeout')), timeoutMs),
    ),
  ]);
  return parseScoreLlmOutput(result.text, req);
}
