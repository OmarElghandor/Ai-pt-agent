import { createHash } from 'node:crypto';
import { generateText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatTranslateModel,
  parseV2ChatTranslateModelSpec,
} from '@/lib/model';

type CacheEntry = { ar: string; at: number };

const memory = new Map<string, CacheEntry>();
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX = 500;

/** Shared meaning rules for translate + correction card `ar`. */
export const PT_AR_MEANING_RULES = `Translate European Portuguese into simple, correct Modern Standard Arabic for Egyptian learners.
- Everyday words only (vira / virar → لف or اتجه — never ادرس; contigo → وانتَ or وإنتِ — never وإياك).
- Use the full line as context when given (names stay names; Ali is a person, not علي as a preposition).
- Reply with ONLY the Arabic meaning, one short line, no quotes.`;

function cacheKey(text: string, context?: string): string {
  const raw = context?.trim()
    ? `${text.trim().toLowerCase()}||${context.trim().toLowerCase()}`
    : text.trim().toLowerCase();
  return createHash('sha256').update(raw).digest('hex');
}

function prune() {
  if (memory.size <= MAX) return;
  const cutoff = Date.now() - TTL_MS;
  for (const [k, v] of memory) {
    if (v.at < cutoff) memory.delete(k);
  }
  while (memory.size > MAX) {
    const first = memory.keys().next().value;
    if (first == null) break;
    memory.delete(first);
  }
}

/**
 * Translate one Portuguese sentence/span to simple Arabic for tap-to-reveal.
 * Optional `context` is the full line (keeps names like Ali from becoming علي).
 */
export async function translatePtToAr(
  text: string,
  opts?: { context?: string },
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const context = opts?.context?.trim() || '';
  const key = cacheKey(trimmed, context || undefined);
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.ar;

  const spec = parseV2ChatTranslateModelSpec();
  const prompt =
    context && context !== trimmed
      ? `Full line (context): ${context}\n\nTranslate this Portuguese span only: ${trimmed}`
      : context
        ? `Full line (context): ${context}\n\nTranslate: ${trimmed}`
        : trimmed;
  const result = await generateText({
    model: getV2ChatTranslateModel(),
    system: PT_AR_MEANING_RULES,
    prompt,
    maxOutputTokens: 80,
    ...(spec.provider === 'anthropic'
      ? { providerOptions: ANTHROPIC_NO_THINKING }
      : {}),
  });

  const ar = (result.text ?? '').trim();
  if (ar) {
    memory.set(key, { ar, at: Date.now() });
    prune();
  }
  return ar;
}
