import { generateText } from 'ai';
import { z } from 'zod';
import { extractJson } from '@/lib/generation/claudeClient';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatHintModel,
  parseV2ChatHintModelSpec,
} from '@/lib/model';

const HintSchema = z.object({
  tl: z.string().min(1),
  ar: z.string().default(''),
});

export type ChatHint = { tl: string; ar: string };

/**
 * One short pt-PT reply the learner could say, with Arabic meaning.
 * Called only when the learner taps «ساعدني أرد».
 */
export async function generateChatHint(opts: {
  lastNourMessage: string;
  level?: string;
}): Promise<ChatHint | null> {
  const last = opts.lastNourMessage.trim();
  if (!last) return null;

  const level = opts.level?.trim() || 'A1';
  try {
    const spec = parseV2ChatHintModelSpec();
    const result = await generateText({
      model: getV2ChatHintModel(),
      system: `You help an Egyptian A1 learner reply in European Portuguese (tu form, pt-PT only).
Return ONLY JSON: {"tl":"...","ar":"..."}.
tl = one short natural reply they could say next (pt-PT).
ar = its meaning in simple Arabic.
No pronunciation in Arabic letters. No Brazilian você.`,
      prompt: `Level: ${level}\nNour just said:\n${last}\n\nSuggest one short reply.`,
      maxOutputTokens: 120,
      ...(spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {}),
    });
    const parsed = extractJson(result.text ?? '');
    const data = HintSchema.safeParse(parsed);
    if (!data.success) return null;
    return { tl: data.data.tl.trim(), ar: data.data.ar.trim() };
  } catch {
    return null;
  }
}
