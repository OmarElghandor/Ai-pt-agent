import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { findBrazilianLeak } from '@/lib/v2/text/portugueseGuards';

const ARABIC_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Session Brazilian list (§5.6). `entendi` is not in findBrazilianLeak. */
const SESSION_BRAZILIAN = [
  'você',
  'voce',
  'vocês',
  'voces',
  'legal',
  'ônibus',
  'onibus',
  'trem',
  'entendi',
] as const;

const WordSchema = z.object({
  tl: z.string().min(1),
  meaning_ar: z.string().min(1),
  concept_en: z.string().min(1),
  kind: z.enum(['word', 'chunk']),
});

const OpeningSchema = z.object({
  tl: z.array(z.string().min(1)).min(2).max(3),
  eg: z.string().min(1),
});

const LayerSchema = z.object({
  id: z.string().min(1),
  title_eg: z.string().min(1),
  words: z.array(WordSchema).min(3).max(7),
  questions: z.array(z.string().min(1)).min(2).max(4),
  default_plan: z.string().min(1),
  // §4.1 says 1–2; the seasons map L5 lists 3, so the file wins.
  recall: z.array(z.string().min(1)).max(3),
});

export const TopicMapSchema = z.object({
  slug: z.string().min(1),
  title_eg: z.string().min(1),
  title_tl: z.string().min(1),
  openings: z.object({
    male: OpeningSchema,
    female: OpeningSchema,
  }),
  layers: z.array(LayerSchema).min(1),
  close: z.object({
    male: z.string().min(1),
    female: z.string().min(1),
    next_topic: z.string().min(1),
  }),
});

export type TopicMap = z.infer<typeof TopicMapSchema>;
export type TopicWord = z.infer<typeof WordSchema>;
export type TopicLayer = z.infer<typeof LayerSchema>;

export type TopicMapIssue = { path: string; message: string };

const TOPICS_DIR = path.join(
  process.cwd(),
  'content',
  'v2',
  'session',
  'topics',
);

const cache = new Map<string, TopicMap>();

function hasArabic(text: string): boolean {
  return ARABIC_RE.test(text);
}

function hasLemma(hay: string, lemma: string): boolean {
  const lower = hay.toLowerCase();
  if (lemma.includes(' ')) return lower.includes(lemma);
  return new RegExp(
    `(^|[^\\p{L}\\p{N}_])${lemma.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^\\p{L}\\p{N}_]|$)`,
    'iu',
  ).test(lower);
}

/** Brazilian form in topic-map Portuguese, including mid-sentence você. */
export function findTopicBrazilian(text: string): string | null {
  const leak = findBrazilianLeak(text);
  if (leak) return leak;
  for (const form of SESSION_BRAZILIAN) {
    if (hasLemma(text, form)) return form;
  }
  return null;
}

export function normalizeTopicTl(tl: string): string {
  return tl
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s/-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pushPortugueseIssue(
  issues: TopicMapIssue[],
  pathName: string,
  text: string,
  field: string,
): void {
  if (hasArabic(text)) {
    issues.push({ path: pathName, message: `Arabic letters in ${field}` });
  }
  const br = findTopicBrazilian(text);
  if (br) {
    issues.push({
      path: pathName,
      message: `Brazilian form «${br}» in ${field}`,
    });
  }
}

/** Structural + language checks beyond the zod shape. */
export function validateTopicMap(raw: unknown): {
  ok: boolean;
  map?: TopicMap;
  issues: TopicMapIssue[];
} {
  const parsed = TopicMapSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.') || '(root)',
        message: issue.message,
      })),
    };
  }

  const map = parsed.data;
  const issues: TopicMapIssue[] = [];

  for (const address of ['male', 'female'] as const) {
    const opening = map.openings[address];
    opening.tl.forEach((line, i) => {
      pushPortugueseIssue(
        issues,
        `openings.${address}.tl.${i}`,
        line,
        'opening',
      );
    });
    pushPortugueseIssue(
      issues,
      `close.${address}`,
      map.close[address],
      'close',
    );
  }
  pushPortugueseIssue(issues, 'title_tl', map.title_tl, 'title_tl');

  const earlier = new Set<string>();
  map.layers.forEach((layer, layerIndex) => {
    layer.words.forEach((word, wordIndex) => {
      const base = `layers.${layerIndex}.words.${wordIndex}`;
      if (!word.concept_en.trim()) {
        issues.push({
          path: `${base}.concept_en`,
          message: 'missing concept_en',
        });
      }
      pushPortugueseIssue(issues, `${base}.tl`, word.tl, 'tl');
    });
    layer.questions.forEach((question, qIndex) => {
      pushPortugueseIssue(
        issues,
        `layers.${layerIndex}.questions.${qIndex}`,
        question,
        'question',
      );
    });
    layer.recall.forEach((word, rIndex) => {
      const key = normalizeTopicTl(word);
      if (!earlier.has(key)) {
        issues.push({
          path: `layers.${layerIndex}.recall.${rIndex}`,
          message: `recall word «${word}» is not in an earlier layer`,
        });
      }
    });
    for (const word of layer.words) {
      earlier.add(normalizeTopicTl(word.tl));
      for (const part of word.tl.split('/')) {
        earlier.add(normalizeTopicTl(part));
      }
    }
  });

  if (issues.length) return { ok: false, issues };
  return { ok: true, map, issues: [] };
}

export function topicMapPath(slug: string): string {
  return path.join(TOPICS_DIR, `${slug}.json`);
}

export function loadTopicMap(slug: string, opts?: { fresh?: boolean }): TopicMap {
  if (!opts?.fresh) {
    const hit = cache.get(slug);
    if (hit) return hit;
  }
  const raw = JSON.parse(readFileSync(topicMapPath(slug), 'utf8')) as unknown;
  const result = validateTopicMap(raw);
  if (!result.ok || !result.map) {
    const detail = result.issues
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid topic map ${slug}: ${detail}`);
  }
  cache.set(slug, result.map);
  return result.map;
}

export function clearTopicMapCache(): void {
  cache.clear();
}

export function allTopicWords(map: TopicMap): TopicWord[] {
  return map.layers.flatMap((layer) => layer.words);
}
