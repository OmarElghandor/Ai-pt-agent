import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { generateText } from 'ai';
import { extractJson } from '@/lib/generation/claudeClient';
import { getV2ChatModel } from '@/lib/model';
import {
  functionWordSets,
  normToken,
} from '@/lib/v2/generation/lesson/functionWords';
import { freeTextTokens } from '@/lib/v2/grader/freeText';
import {
  formatAcceptedForReview,
  isExtraAccepted,
  normalizeAcceptedEntry,
} from './accepted';
import { EXTRA_A1_LESSON, validateChatLessonPlan } from './plan';
import type {
  AcceptedTl,
  ChatLessonItem,
  ChatLessonPlan,
  ChatLessonTask,
} from './types';

export type LessonBankTopic = {
  id: string;
  topic_eg: string;
  keywords: string[];
  blocks: ChatLessonPlan[];
};

const BANK_DIR = path.join(
  process.cwd(),
  'content',
  'v2',
  'chat',
  'lessons',
);

let cached: LessonBankTopic[] | null = null;

function normalizeKeyword(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function keywordHit(text: string, keywords: string[]): boolean {
  const hay = normalizeKeyword(text);
  return keywords.some((kw) => {
    const needle = normalizeKeyword(kw);
    return needle.length > 0 && hay.includes(needle);
  });
}

function keywordOverlapScore(text: string, keywords: string[]): number {
  const hay = normalizeKeyword(text);
  let score = 0;
  for (const kw of keywords) {
    const needle = normalizeKeyword(kw);
    if (needle && hay.includes(needle)) score += needle.length;
  }
  return score;
}

function itemTokens(items: ChatLessonItem[]): Set<string> {
  const out = new Set<string>();
  for (const item of items) {
    for (const t of freeTextTokens(item.tl)) {
      const n = normToken(t);
      if (n) out.add(n);
    }
  }
  return out;
}

export function loadLessonBank(force = false): LessonBankTopic[] {
  if (cached && !force) return cached;
  const out: LessonBankTopic[] = [];
  let files: string[] = [];
  try {
    files = readdirSync(BANK_DIR).filter((f) => f.endsWith('.json'));
  } catch {
    cached = [];
    return cached;
  }
  for (const file of files) {
    try {
      const raw = JSON.parse(
        readFileSync(path.join(BANK_DIR, file), 'utf8'),
      ) as LessonBankTopic;
      if (!raw?.id || !Array.isArray(raw.blocks) || raw.blocks.length === 0) {
        continue;
      }
      const blocks: ChatLessonPlan[] = [];
      for (const block of raw.blocks) {
        const check = validateChatLessonPlan(
          {
            ...block,
            topic_eg: block.topic_eg || raw.topic_eg,
          },
          { mode: 'bank' },
        );
        if (check.ok) blocks.push(check.plan);
        else {
          console.warn('[chat/lesson/bank] invalid block', file, check.reason);
        }
      }
      if (!blocks.length) continue;
      out.push({
        id: raw.id,
        topic_eg: raw.topic_eg || blocks[0]!.topic_eg,
        keywords: Array.isArray(raw.keywords) ? raw.keywords : [],
        blocks,
      });
    } catch (err) {
      console.warn('[chat/lesson/bank] skip', file, err);
    }
  }
  cached = out;
  return out;
}

export function planFromBank(
  topicId: string,
  blockIndex: number,
): ChatLessonPlan | null {
  const topic = loadLessonBank().find((t) => t.id === topicId);
  if (!topic) return null;
  return topic.blocks[blockIndex] ?? null;
}

export function bankTopicBlockCount(topicId: string): number {
  return loadLessonBank().find((t) => t.id === topicId)?.blocks.length ?? 0;
}

/** Keyword-only match (no LLM). */
export function matchBankTopicKeywords(
  learnerText: string,
): LessonBankTopic | null {
  const bank = loadLessonBank();
  let best: LessonBankTopic | null = null;
  let bestScore = 0;
  for (const topic of bank) {
    if (!keywordHit(learnerText, topic.keywords)) continue;
    const score = keywordOverlapScore(learnerText, topic.keywords);
    if (score > bestScore) {
      bestScore = score;
      best = topic;
    }
  }
  return best;
}

async function classifyBankTopic(
  learnerText: string,
): Promise<string | null> {
  const bank = loadLessonBank();
  if (!bank.length) return null;
  const ids = bank.map((t) => t.id);
  try {
    const model = getV2ChatModel(
      process.env.V2_LESSON_BANK_CLASSIFY_MODEL?.trim() ||
        'Qwen/Qwen3-235B-A22B-Instruct-2507',
    );
    const { text } = await Promise.race([
      generateText({
        model,
        system:
          'Classify the learner ask into one lesson topic id. Return ONLY JSON {"topic_id":"<id>"|null}.',
        prompt: `Topics:\n${bank
          .map((t) => `- ${t.id}: ${t.topic_eg} (keywords: ${t.keywords.join(', ')})`)
          .join('\n')}\n\nLearner: ${learnerText.slice(0, 200)}\n\nPick one id from [${ids.join(', ')}] or null.`,
        maxOutputTokens: 60,
        temperature: 0,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('classify_timeout')), 6000),
      ),
    ]);
    const json = extractJson(text) as { topic_id?: string | null };
    const id = json?.topic_id;
    if (typeof id === 'string' && ids.includes(id)) return id;
    return null;
  } catch {
    return null;
  }
}

export async function matchBankTopic(
  learnerText: string,
): Promise<{ topicId: string; via: 'keyword' | 'classify' } | null> {
  const kw = matchBankTopicKeywords(learnerText);
  if (kw) return { topicId: kw.id, via: 'keyword' };
  const id = await classifyBankTopic(learnerText);
  if (id) return { topicId: id, via: 'classify' };
  return null;
}

export async function nearestBankTopic(
  learnerText: string,
): Promise<string | null> {
  const bank = loadLessonBank();
  if (!bank.length) return null;
  let bestId: string | null = null;
  let bestScore = 0;
  for (const topic of bank) {
    const score = keywordOverlapScore(learnerText, topic.keywords);
    if (score > bestScore) {
      bestScore = score;
      bestId = topic.id;
    }
  }
  if (bestId && bestScore > 0) return bestId;
  return classifyBankTopic(learnerText);
}

/** Default bank topic id when planner + nearest/classify all miss (e.g. greetings). */
export function defaultBankTopicId(): string | null {
  const bank = loadLessonBank();
  if (!bank.length) return null;
  const greetings = bank.find((t) => t.id === 'greetings');
  return greetings?.id ?? bank[0]!.id;
}

export type BankWordIssue = {
  block: number;
  task: number;
  answer: string;
  word: string;
};

export type BankTopicValidation = {
  ok: boolean;
  topicId: string;
  issues: BankWordIssue[];
};

/**
 * Every content word in a non-extra accepted answer must appear in this
 * block's items or an earlier block of the same topic.
 */
export function validateBankTopic(topic: LessonBankTopic): BankTopicValidation {
  const fw = functionWordSets('pt-PT');
  const issues: BankWordIssue[] = [];
  const cumulative = new Set<string>([...EXTRA_A1_LESSON]);

  topic.blocks.forEach((block, bi) => {
    const blockTokens = itemTokens(block.items);
    for (const t of blockTokens) cumulative.add(t);

    const allowed = new Set<string>([...fw.tokens, ...cumulative]);
    // Also allow tokens from earlier blocks only — cumulative already has them
    // plus current block tokens.

    block.tasks.forEach((task, ti) => {
      for (const raw of task.accepted_tl) {
        if (isExtraAccepted(raw)) continue;
        const entry = normalizeAcceptedEntry(raw);
        for (const tok of freeTextTokens(entry.tl)) {
          const n = normToken(tok);
          if (!n) continue;
          if (fw.tokens.has(n)) continue;
          if (allowed.has(n)) continue;
          issues.push({
            block: bi,
            task: ti,
            answer: entry.tl,
            word: n,
          });
        }
      }
    });
  });

  return { ok: issues.length === 0, topicId: topic.id, issues };
}

export function validateWholeBank(topics?: LessonBankTopic[]): {
  ok: boolean;
  results: BankTopicValidation[];
} {
  const list = topics ?? loadLessonBank(true);
  const results = list.map(validateBankTopic);
  return { ok: results.every((r) => r.ok), results };
}

/**
 * After last bank block + planner fail: 3 earlier tasks shuffled into a review block.
 */
export function buildReviewBlock(
  topicId: string,
  _taughtItems?: ChatLessonItem[],
): ChatLessonPlan | null {
  const topic = loadLessonBank().find((t) => t.id === topicId);
  if (!topic?.blocks.length) return null;

  type Picked = {
    task: ChatLessonTask;
    items: ChatLessonItem[];
  };
  const pool: Picked[] = [];
  for (const block of topic.blocks) {
    for (const task of block.tasks) {
      const items = task.item_indexes
        .map((i) => block.items[i])
        .filter(Boolean) as ChatLessonItem[];
      pool.push({ task, items });
    }
  }
  if (!pool.length) return null;

  // Shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const picked = pool.slice(0, Math.min(3, pool.length));
  while (picked.length < 3 && pool.length) {
    picked.push(pool[picked.length % pool.length]!);
  }

  // Rebuild items (cap 3) from picked tasks
  const items: ChatLessonItem[] = [];
  const seen = new Set<string>();
  for (const p of picked) {
    for (const it of p.items) {
      const key = it.tl.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(it);
      if (items.length >= 3) break;
    }
    if (items.length >= 3) break;
  }
  if (!items.length) {
    items.push(...topic.blocks[0]!.items.slice(0, 3));
  }

  const tasks = picked.slice(0, 3).map((p) => {
    const indexes: number[] = [];
    for (const it of p.items) {
      const idx = items.findIndex(
        (x) => x.tl.toLowerCase() === it.tl.toLowerCase(),
      );
      if (idx >= 0 && !indexes.includes(idx)) indexes.push(idx);
    }
    if (!indexes.length) indexes.push(0);
    return {
      eg: p.task.eg,
      accepted_tl: [...p.task.accepted_tl] as AcceptedTl[],
      item_indexes: indexes,
    };
  }) as [ChatLessonTask, ChatLessonTask, ChatLessonTask];

  return {
    topic_eg: topic.topic_eg,
    title_eg: 'خلينا نراجع اللي اتعلمناه',
    items,
    tasks,
  };
}

export function formatBankReviewTables(topics?: LessonBankTopic[]): string {
  const list = topics ?? loadLessonBank();
  const lines: string[] = ['# Lesson bank review', ''];
  for (const topic of list) {
    lines.push(`## ${topic.id} — ${topic.topic_eg}`, '');
    lines.push(`Keywords: ${topic.keywords.join(', ')}`, '');
    topic.blocks.forEach((block, bi) => {
      lines.push(
        `### Block ${bi + 1}${block.title_eg ? ` — ${block.title_eg}` : ''}`,
        '',
      );
      lines.push('| # | Item (pt) | Meaning (eg) |', '|---|---|---|');
      block.items.forEach((it, i) => {
        lines.push(`| ${i} | ${it.tl} | ${it.eg} |`);
      });
      lines.push('');
      lines.push(
        '| Task | Situation (eg) | Accepted answers |',
        '|---|---|---|',
      );
      block.tasks.forEach((task, ti) => {
        lines.push(
          `| T${ti + 1} | ${task.eg.replace(/\|/g, '/')} | ${formatAcceptedForReview(task.accepted_tl)} |`,
        );
      });
      lines.push('');
    });
  }
  return lines.join('\n');
}
