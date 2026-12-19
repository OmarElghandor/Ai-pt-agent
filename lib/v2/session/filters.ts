import {
  dropGarbageLines,
  filterNonTeachReply,
  parsePtReply,
} from '@/lib/v2/chat/parsePtSpans';
import { stripArabicInsidePt } from '@/lib/v2/chat/lesson/stripMeta';
import { findTopicBrazilian } from './topicMap';
import type { SessionDrop } from './types';

const QUESTION_RE = /[?؟]/;

export type FilterResult = {
  text: string;
  drops: SessionDrop[];
};

function splitLines(text: string): string[] {
  return text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
}

/** Keep only the first question in the reply. */
export function keepFirstQuestion(text: string): FilterResult {
  const lines = splitLines(text);
  const drops: SessionDrop[] = [];
  let seenQuestion = false;
  const kept: string[] = [];

  for (const line of lines) {
    if (!seenQuestion) {
      const match = QUESTION_RE.exec(line);
      if (!match) {
        kept.push(line);
        continue;
      }
      const cut = line.slice(0, match.index + 1).trim();
      const rest = line.slice(match.index + 1).trim();
      kept.push(cut);
      if (rest) drops.push({ reason: 'extra_question', line: rest });
      seenQuestion = true;
      continue;
    }
    if (QUESTION_RE.test(line)) {
      drops.push({ reason: 'extra_question', line });
      continue;
    }
    kept.push(line);
  }

  return { text: kept.join('\n'), drops };
}

export function dropBrazilianLines(text: string): FilterResult {
  const lines = splitLines(text);
  const drops: SessionDrop[] = [];
  const kept: string[] = [];
  for (const line of lines) {
    const hit = findTopicBrazilian(line);
    if (hit) {
      drops.push({ reason: `brazilian:${hit}`, line });
      continue;
    }
    kept.push(line);
  }
  return { text: kept.join('\n'), drops };
}

/**
 * v6 span/garbage/non-teach filters, then session Brazilian and one-question rules.
 */
export function filterSessionReply(
  raw: string,
  teach: boolean,
): FilterResult {
  const drops: SessionDrop[] = [];
  let text = stripArabicInsidePt(raw);
  const beforeGarbage = text;
  text = dropGarbageLines(text);
  if (text !== beforeGarbage) {
    for (const line of splitLines(beforeGarbage)) {
      if (!splitLines(text).includes(line)) {
        drops.push({ reason: 'garbage', line });
      }
    }
  }

  const beforeNonTeach = text;
  const filtered = filterNonTeachReply(text, teach);
  if (!teach && filtered !== beforeNonTeach) {
    const kept = new Set(parsePtReply(filtered || '').map((line) => line.text));
    for (const line of parsePtReply(beforeNonTeach)) {
      if (!kept.has(line.text) && line.text.trim()) {
        drops.push({ reason: 'non_teach', line: line.text });
      }
    }
  }
  text = filtered;

  const brazilian = dropBrazilianLines(text);
  drops.push(...brazilian.drops);
  text = brazilian.text;

  const questions = keepFirstQuestion(text);
  drops.push(...questions.drops);
  text = questions.text;

  return { text: text.trim(), drops };
}
