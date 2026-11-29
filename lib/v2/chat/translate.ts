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

function cacheKey(text: string): string {
  return createHash('sha256').update(text.trim().toLowerCase()).digest('hex');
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
 * Translate one Portuguese sentence to simple Arabic for tap-to-reveal.
 * Cached in memory by hash. Never asks the chat model.
 */
export async function translatePtToAr(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const key = cacheKey(trimmed);
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.ar;

  const spec = parseV2ChatTranslateModelSpec();
  const result = await generateText({
    model: getV2ChatTranslateModel(),
    system:
      'You translate European Portuguese into simple Modern Standard Arabic for Egyptian learners. Reply with ONLY the Arabic meaning, one short line, no quotes.',
    prompt: trimmed,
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
