/**
 * Short live character bridge when fits_context makes the next scripted line awkward (22 §4.2).
 */
import { generateText } from 'ai';
import { getV2ChatModel } from '@/lib/model';

export type BridgeOpts = {
  characterName?: string;
  learnerAnswer: string;
  nextLineTl?: string;
  narrationEg?: string;
  /** Known pt-PT words (core + function) for this window — only use these. */
  knownWords?: string[];
  /** Inject for tests. */
  generate?: (prompt: string) => Promise<string>;
};

const BRIDGE_SYSTEM = `You write ONE short European Portuguese (pt-PT) line for a café/work character.
Rules:
- Reply only with the Portuguese line, no quotes, no Arabic, no explanation.
- Use ONLY words from the known_words list when provided.
- Keep it under 12 words. Natural reaction to what the learner just said, bridging to the next scripted line.`;

export async function generateFitsContextBridge(
  opts: BridgeOpts,
): Promise<string | undefined> {
  const known = (opts.knownWords ?? []).filter(Boolean).slice(0, 200);
  const prompt = [
    opts.characterName ? `character: ${opts.characterName}` : null,
    opts.narrationEg ? `moment: ${opts.narrationEg}` : null,
    `learner_said: ${opts.learnerAnswer}`,
    opts.nextLineTl ? `next_scripted_line: ${opts.nextLineTl}` : null,
    known.length ? `known_words: ${known.join(', ')}` : null,
    'Write the bridge line now.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    if (opts.generate) {
      const raw = await opts.generate(prompt);
      return cleanBridge(raw);
    }
    const result = await generateText({
      model: getV2ChatModel(process.env.V2_SCORE_MODEL?.trim() || null),
      system: BRIDGE_SYSTEM,
      prompt,
      temperature: 0.2,
      maxOutputTokens: 60,
    });
    return cleanBridge(result.text);
  } catch {
    return undefined;
  }
}

function cleanBridge(raw: string): string | undefined {
  const line = raw
    .trim()
    .split('\n')[0]
    ?.replace(/^["«»]|["«»]$/g, '')
    .trim();
  if (!line || line.length > 120) return undefined;
  // Reject Arabic-heavy
  if (/[\u0600-\u06FF]/.test(line)) return undefined;
  return line;
}
