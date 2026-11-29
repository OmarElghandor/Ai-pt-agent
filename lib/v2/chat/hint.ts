import { generateText } from 'ai';
import { z } from 'zod';
import { extractJson } from '@/lib/generation/claudeClient';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatHintModel,
  parseV2ChatHintModelSpec,
} from '@/lib/model';
import { stripPtTags } from './parsePtSpans';

const HintSchema = z.object({
  tl: z.string().min(1),
  ar: z.string().default(''),
});

export type ChatHint = { tl: string; ar: string };

const HINT_SYSTEM = `You help an Egyptian adult learning European Portuguese (pt-PT, Lisbon, tu forms only).
They tapped «ساعدني أرد» — suggest ONE natural next reply they could send to continue the chat with Nour.

Return ONLY JSON: {"tl":"...","ar":"..."}.

tl = one short spoken reply to what Nour just said (continue the conversation naturally). Match A1 length.
ar = the simple correct meaning of tl in Modern Standard Arabic (short).

Rules:
- Reply TO Nour's last message (answer her question, react, continue the topic).
- Never meta / practice talk: ban «Vou tentar outra vez», «Não percebi», «Podes repetir?», «Como se diz…?» unless Nour literally asked something that needs that.
- No Brazilian «você» / «o senhor». No pronunciation in Arabic letters.
- No <pt> tags in the JSON.`;

/**
 * One short pt-PT reply the learner could say, with Arabic meaning.
 * Called only when the learner taps «ساعدني أرد».
 */
export async function generateChatHint(opts: {
  lastNourMessage: string;
  level?: string;
}): Promise<ChatHint | null> {
  const last = stripPtTags(opts.lastNourMessage).trim();
  if (!last) return null;

  const level = opts.level?.trim() || 'A1';
  try {
    const spec = parseV2ChatHintModelSpec();
    const result = await generateText({
      model: getV2ChatHintModel(),
      system: HINT_SYSTEM,
      prompt: `Level: ${level}\nNour just said:\n${last}\n\nSuggest one natural reply the learner can send next.`,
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
  } catch {
    return null;
  }
}
