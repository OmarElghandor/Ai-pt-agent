import { generateText } from 'ai';
import { z } from 'zod';
import { extractJson } from '@/lib/generation/claudeClient';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatCorrectModel,
  getV2ChatHintModel,
  parseV2ChatCorrectModelSpec,
  parseV2ChatHintModelSpec,
} from '@/lib/model';
import { stripPtTags, stripTaskTags } from './parsePtSpans';

const HintSchema = z.object({
  tl: z.string().min(1),
  ar: z.string().default(''),
});

const FitSchema = z.object({
  fits: z.boolean(),
});

export type ChatHint = { tl: string; ar: string };

const AR_MEANING =
  'ar = simple, correct everyday Arabic meaning of tl (short). Use common words (vira → لف / اتجه not ادرس; contigo → وانتَ / وإنتِ not وإياك). No literary MSA.';

const HINT_SYSTEM = `You help an Egyptian adult learning European Portuguese (pt-PT, Lisbon, tu forms only).
They tapped «ساعدني أرد» — suggest ONE natural next reply they could send to continue the chat with Nour.

Return ONLY JSON: {"tl":"...","ar":"..."}.

tl = one short spoken reply to what Nour just said (continue the conversation naturally). Match A1 length.
${AR_MEANING}

Rules:
- Reply TO Nour's last message (answer her question, react, continue the topic).
- If an open task is provided, tl MUST be the Portuguese sentence that completes that task (what they should say) — not a meta question, not a different topic.
- Never meta / practice talk: ban «Vou tentar outra vez», «Não percebi», «Podes repetir?», «Como se diz…?» unless Nour literally asked something that needs that.
- No Brazilian «você» / «o senhor». No pronunciation in Arabic letters.
- No <pt> tags in the JSON.`;

async function generateOneHint(opts: {
  level: string;
  task: string | null;
  last: string;
  retryNote?: string;
}): Promise<ChatHint | null> {
  const taskBlock = opts.task
    ? `\nOpen task (answer this in Portuguese — tl must complete it):\n${stripPtTags(opts.task)}\n`
    : '';
  const retry = opts.retryNote ? `\n${opts.retryNote}\n` : '';
  const spec = parseV2ChatHintModelSpec();
  const result = await generateText({
    model: getV2ChatHintModel(),
    system: HINT_SYSTEM,
    prompt: `Level: ${opts.level}${taskBlock}${retry}\nNour just said:\n${opts.last || '(task only)'}\n\nSuggest one natural reply the learner can send next.`,
    maxOutputTokens: 120,
    ...(spec.provider === 'anthropic'
      ? { providerOptions: ANTHROPIC_NO_THINKING }
      : {}),
  });
  const parsed = extractJson(result.text ?? '');
  const data = HintSchema.safeParse(parsed);
  if (!data.success) return null;
  return {
    tl: stripPtTags(data.data.tl).trim(),
    ar: data.data.ar.trim(),
  };
}

/**
 * Does this Portuguese sentence complete the Egyptian open task?
 * Uses V2_CHAT_CORRECT_MODEL (same SKU family as the grader).
 */
export async function hintFitsOpenTask(
  tl: string,
  taskEg: string,
): Promise<boolean> {
  const task = stripPtTags(taskEg).trim();
  const proposed = tl.trim();
  if (!task || !proposed) return false;
  try {
    const spec = parseV2ChatCorrectModelSpec();
    const result = await generateText({
      model: getV2ChatCorrectModel(),
      system:
        'You check whether a Portuguese sentence completes a language-learning task written in Egyptian Arabic. Return ONLY JSON: {"fits":true} or {"fits":false}. fits=true only if the sentence is what the learner should say for that task (same meaning / situation). Meta talk or a different sentence = false.',
      prompt: `Task (Egyptian):\n${task}\n\nProposed Portuguese:\n${proposed}\n\nDoes it complete the task?`,
      maxOutputTokens: 40,
      ...(spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {}),
    });
    const parsed = extractJson(result.text ?? '');
    const data = FitSchema.safeParse(parsed);
    if (!data.success) return true; // don't block on parse failure
    return data.data.fits;
  } catch {
    return true;
  }
}

/**
 * One short pt-PT reply the learner could say, with Arabic meaning.
 * With an open task: must complete it; grader fit-check + one regen if not.
 */
export async function generateChatHint(opts: {
  lastNourMessage: string;
  level?: string;
  /** Code-owned lesson task (preferred over embedded `<task>`). */
  taskEg?: string | null;
  /** Preferred answer from the plan (accepted_tl[0]). */
  preferredTl?: string | null;
}): Promise<ChatHint | null> {
  const lastRaw = opts.lastNourMessage.trim();
  if (!lastRaw && !opts.taskEg) return null;
  // Task context only from code-owned lesson (no sticky <task> extract).
  const task = opts.taskEg?.trim() || null;
  const last = lastRaw
    ? stripPtTags(stripTaskTags(lastRaw)).trim()
    : '';
  if (!last && !task) return null;

  const preferred = opts.preferredTl?.trim();
  if (preferred && task) {
    return { tl: preferred, ar: '' };
  }

  const level = opts.level?.trim() || 'A1';
  try {
    const first = await generateOneHint({ level, task, last });
    if (!first) return null;
    if (!task) return first;

    const fits = await hintFitsOpenTask(first.tl, task);
    if (fits) return first;

    const second = await generateOneHint({
      level,
      task,
      last,
      retryNote:
        `Previous suggestion was wrong for the task: «${first.tl}». Suggest the Portuguese sentence that completes the task exactly.`,
    });
    return second ?? first;
  } catch {
    return null;
  }
}
