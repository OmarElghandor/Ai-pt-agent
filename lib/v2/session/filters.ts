import {
  dropGarbageLines,
  filterNonTeachReply,
  parsePtLine,
  parsePtReply,
  serializeChatLine,
  serializeChatReply,
  type ChatLine,
} from '@/lib/v2/chat/parsePtSpans';
import { stripArabicInsidePt } from '@/lib/v2/chat/lesson/stripMeta';
import { findTopicBrazilian } from './topicMap';
import { isArabicTranslationLine } from './translationLine';
import type { SessionDrop } from './types';

/** Flatten nested / mangled <pt> tags so the UI never shows raw markup. */
export function sanitizeSessionPtTags(text: string): string {
  if (!text.trim()) return text;
  const cleaned = text
    .replace(/<\/\s*<\s*\/?\s*pt\s*>\s*pt\s*(?:<\/\s*pt\s*>)?\s*>?/gi, '</pt>')
    .replace(/<\/pt>>+/gi, '</pt>');
  let out = '';
  let depth = 0;
  let i = 0;
  while (i < cleaned.length) {
    if (cleaned.slice(i, i + 4).toLowerCase() === '<pt>') {
      if (depth === 0) {
        out += '<pt>';
        depth = 1;
      }
      i += 4;
      continue;
    }
    if (cleaned.slice(i, i + 5).toLowerCase() === '</pt>') {
      if (depth === 1) {
        out += '</pt>';
        depth = 0;
      }
      i += 5;
      continue;
    }
    out += cleaned[i];
    i += 1;
  }
  if (depth === 1) out += '</pt>';
  return serializeChatReply(parsePtReply(out));
}

const QUESTION_END_RE = /[?؟]\s*$/;

export type FilterResult = {
  text: string;
  drops: SessionDrop[];
};

export type FilterSessionOpts = {
  planQuestion?: string | null;
  allowOneEgyptian?: boolean;
  dropPureEg?: boolean;
  preferPortugueseQuestion?: boolean;
  keepMemoryAnswer?: boolean;
  /** Keep the full Arabic translation line intact (including questions) when enforcing 1 PT question. */
  preserveTranslationLine?: boolean;
};

function splitLines(text: string): string[] {
  return text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
}

function normalizeQuestion(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split a parsed line into statement / question clauses. Tags are already gone. */
export function splitClauses(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?؟])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length ? parts : text.trim() ? [text.trim()] : [];
}

function isQuestionClause(text: string): boolean {
  return QUESTION_END_RE.test(text.trim());
}

function lineFromClause(source: ChatLine, clause: string): ChatLine {
  if (source.kind === 'pt' || source.spans.every((span) => span.kind === 'pt')) {
    return parsePtLine(`<pt>${clause}</pt>`);
  }
  if (source.kind === 'eg' && source.spans.every((span) => span.kind === 'eg')) {
    return parsePtLine(clause);
  }
  return parsePtLine(clause);
}

function matchesPlan(clause: string, planQuestion?: string | null): boolean {
  if (!planQuestion?.trim()) return false;
  const plan = normalizeQuestion(planQuestion);
  const got = normalizeQuestion(clause);
  if (!plan || !got) return false;
  return got === plan || got.includes(plan) || plan.includes(got);
}

/**
 * Keep one question. Statements stay. The kept question moves to the end.
 * Works on parsed lines, never on raw `</pt>` text.
 */
function isPortugueseQuestion(piece: { clause: string; source: ChatLine }): boolean {
  if (piece.source.kind === 'eg') return false;
  return /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(piece.clause) && !/[\u0600-\u06FF]/.test(piece.clause);
}

function isEgyptianPiece(piece: { clause: string; source: ChatLine }): boolean {
  return piece.source.kind === 'eg' || /[\u0600-\u06FF]/.test(piece.clause);
}

export function keepMemoryEgyptianLine(lines: ChatLine[]): ChatLine | null {
  const egyptian = lines.filter((line) => line.kind === 'eg');
  if (!egyptian.length) return null;
  return (
    egyptian.find((line) => QUESTION_END_RE.test(line.text.trim())) ??
    egyptian.at(-1) ??
    null
  );
}

export function keepFirstQuestion(
  text: string,
  planQuestion?: string | null,
  preferPortugueseQuestion = false,
  keepMemoryAnswer = false,
): FilterResult {
  if (!text.trim()) return { text, drops: [] };
  const parsed = parsePtReply(text);
  type Piece = { clause: string; source: ChatLine; question: boolean };
  const pieces: Piece[] = [];
  for (const line of parsed) {
    for (const clause of splitClauses(line.text)) {
      pieces.push({
        clause,
        source: line,
        question: isQuestionClause(clause),
      });
    }
  }

  const questions = pieces.filter((piece) => piece.question);
  const portugueseQuestions = questions.filter((piece) => isPortugueseQuestion(piece));
  let keepIndex = questions.length
    ? pieces.findIndex((piece) => piece === questions[0])
    : -1;
  if (preferPortugueseQuestion && portugueseQuestions.length) {
    keepIndex = pieces.findIndex((piece) => piece === portugueseQuestions[0]);
  }
  if (keepMemoryAnswer) {
    const egyptianQuestions = questions.filter((piece) => isEgyptianPiece(piece));
    if (egyptianQuestions.length) {
      keepIndex = pieces.findIndex((piece) => piece === egyptianQuestions[0]);
    }
  }
  if (planQuestion && !keepMemoryAnswer) {
    const planned = pieces.findIndex(
      (piece) => piece.question && matchesPlan(piece.clause, planQuestion),
    );
    if (planned >= 0) keepIndex = planned;
  }

  const questionIsLast =
    keepIndex >= 0 && keepIndex === pieces.length - 1 && questions.length === 1;
  const needsMove = keepIndex >= 0 && keepIndex !== pieces.length - 1;
  if (questions.length <= 1 && !needsMove) {
    const rebuilt = serializeChatReply(parsed);
    if (text === rebuilt || text.trim() === rebuilt) {
      return { text, drops: [] };
    }
    // Close tags that the model left open, without dropping any clause.
    if (questions.length === 1 && questionIsLast) {
      return { text: rebuilt, drops: [] };
    }
    if (questions.length === 0) {
      return { text: text.includes('<pt>') && !text.includes('</pt>') ? rebuilt : text, drops: [] };
    }
  }

  const drops: SessionDrop[] = [];
  const keptStatements: ChatLine[] = [];
  let keptQuestion: ChatLine | null = null;
  pieces.forEach((piece, index) => {
    if (!piece.question) {
      keptStatements.push(lineFromClause(piece.source, piece.clause));
      return;
    }
    if (index === keepIndex) {
      keptQuestion = lineFromClause(piece.source, piece.clause);
      return;
    }
    drops.push({ reason: 'extra_question', line: piece.clause });
  });

  const kept = keptQuestion
    ? [...keptStatements, keptQuestion]
    : keptStatements;
  return { text: serializeChatReply(kept), drops };
}

export function dropBrazilianLines(text: string): FilterResult {
  const lines = parsePtReply(text);
  const drops: SessionDrop[] = [];
  const kept: ChatLine[] = [];
  for (const line of lines) {
    const hit = findTopicBrazilian(line.text) ?? findTopicBrazilian(serializeChatLine(line));
    if (hit) {
      drops.push({ reason: `brazilian:${hit}`, line: serializeChatLine(line) });
      continue;
    }
    kept.push(line);
  }
  if (drops.length === 0) return { text, drops };
  return { text: serializeChatReply(kept), drops };
}

/**
 * v6 span/garbage/non-teach filters, then session Brazilian and one-question rules.
 */
export function filterSessionReply(
  raw: string,
  teach: boolean,
  opts?: FilterSessionOpts,
): FilterResult {
  const drops: SessionDrop[] = [];
  let text = sanitizeSessionPtTags(stripArabicInsidePt(raw));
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
  let filtered = filterNonTeachReply(text, teach, {
    dropPureEg: Boolean(opts?.dropPureEg) && !opts?.allowOneEgyptian,
  });
  if (!teach && opts?.allowOneEgyptian) {
    const lines = parsePtReply(beforeNonTeach);
    const memoryKeep = opts.keepMemoryAnswer
      ? keepMemoryEgyptianLine(lines)
      : null;
    if (opts.preserveTranslationLine && !memoryKeep) {
      // Only treat a trailing/interleaved Arabic line (after PT content) as a translation line.
      // Leading Egyptian chat lines (e.g. `تمام، إنت من إسكندرية.\nبنقولها: <pt>…</pt>`) stay in place.
      const hasAnyPt = lines.some((line) => line.kind === 'pt');
      const isTrailingTranslation = (line: ChatLine, index: number) =>
        line.kind === 'eg' ||
        (hasAnyPt &&
          index > 0 &&
          line.kind === 'mix' &&
          lines.slice(0, index).some((prev) => prev.kind === 'pt') &&
          isArabicTranslationLine(serializeChatLine(line)));
      const interleavedCount = lines.filter((line, index) => {
        if (!isTrailingTranslation(line, index)) return false;
        return index > 0 && lines.slice(0, index).some((prev) => prev.kind === 'pt');
      }).length;
      if (interleavedCount > 1) {
        const ptLines: ChatLine[] = [];
        const mergedEg: string[] = [];
        let prevWasEg = false;
        let sawPtBeforeCurrentEg = false;
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i]!;
          const isTr = isTrailingTranslation(line, i);
          if (!isTr) {
            ptLines.push(line);
            prevWasEg = false;
            sawPtBeforeCurrentEg = true;
            continue;
          }
          if (prevWasEg) {
            drops.push({ reason: 'extra_eg_dropped', line: line.text });
            continue;
          }
          if (mergedEg.length === 0 || sawPtBeforeCurrentEg) {
            mergedEg.push(line.text.trim());
            prevWasEg = true;
            sawPtBeforeCurrentEg = false;
          } else {
            drops.push({ reason: 'extra_eg_dropped', line: line.text });
            prevWasEg = true;
          }
        }
        const combined = mergedEg.length
          ? [...ptLines, parsePtLine(mergedEg.join(' '))]
          : ptLines;
        filtered = combined.length ? serializeChatReply(combined) : '';
      } else {
        let keptEg = false;
        const kept = lines.filter((line, index) => {
          const isEg = line.kind === 'eg';
          const isMixTr =
            hasAnyPt &&
            index > 0 &&
            line.kind === 'mix' &&
            lines.slice(0, index).some((prev) => prev.kind === 'pt') &&
            isArabicTranslationLine(serializeChatLine(line));
          if (!isEg && !isMixTr) return true;
          if (!keptEg) {
            keptEg = true;
            return true;
          }
          drops.push({ reason: 'extra_eg_dropped', line: line.text });
          return false;
        });
        filtered = kept.length ? serializeChatReply(kept) : '';
      }
    } else {
      let keptEg = false;
      const kept = lines.filter((line) => {
        // Recast lines like «بنقولها: <pt>…</pt>» are mix; keep the Portuguese.
        if (line.kind === 'pt' || line.kind === 'mix') return true;
        if (memoryKeep) {
          if (line.text === memoryKeep.text) return true;
          drops.push({ reason: 'extra_eg_dropped', line: line.text });
          return false;
        }
        if (!keptEg) {
          keptEg = true;
          return true;
        }
        drops.push({ reason: 'extra_eg_dropped', line: line.text });
        return false;
      });
      filtered = kept.length ? serializeChatReply(kept) : '';
    }
  }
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

  // Keep the full Egyptian translation line intact (including `?`/`؟` clauses)
  // while enforce-1-question runs only on the Portuguese body lines.
  let savedTranslation: ChatLine | null = null;
  let savedTranslationIndex: 'start' | 'end' = 'end';
  let bodyForQuestions = text;
  if (!teach && opts?.preserveTranslationLine && !opts?.keepMemoryAnswer) {
    const parsed = parsePtReply(text);
    const hasPt = parsed.some((line) => line.kind === 'pt');
    const trIndex = [...parsed]
      .map((line, index) => {
        if (line.kind === 'eg') return index;
        if (
          hasPt &&
          index > 0 &&
          line.kind === 'mix' &&
          parsed.slice(0, index).some((prev) => prev.kind === 'pt') &&
          isArabicTranslationLine(serializeChatLine(line))
        ) {
          return index;
        }
        return -1;
      })
      .filter((index) => index >= 0)
      .at(-1);
    if (trIndex != null) {
      savedTranslation = parsed[trIndex]!;
      savedTranslationIndex = trIndex === 0 ? 'start' : 'end';
      const bodyLines = parsed.filter((_, index) => index !== trIndex);
      bodyForQuestions = serializeChatReply(bodyLines);
    }
  }

  const questions = keepFirstQuestion(
    bodyForQuestions,
    opts?.planQuestion,
    Boolean(opts?.preferPortugueseQuestion),
    Boolean(opts?.keepMemoryAnswer),
  );
  drops.push(...questions.drops);
  text = savedTranslation
    ? (savedTranslationIndex === 'start'
        ? [serializeChatLine(savedTranslation), questions.text]
        : [questions.text, serializeChatLine(savedTranslation)]
      )
        .filter((part) => part.trim())
        .join('\n')
    : questions.text;

  if (!teach && opts?.allowOneEgyptian) {
    const lines = parsePtReply(text);
    const memoryKeep = opts.keepMemoryAnswer
      ? keepMemoryEgyptianLine(lines)
      : null;
    let keptEg = false;
    const kept = lines.filter((line) => {
      if (line.kind === 'pt' || line.kind === 'mix') return true;
      if (memoryKeep) {
        if (line.text === memoryKeep.text) return true;
        drops.push({ reason: 'extra_eg_dropped', line: line.text });
        return false;
      }
      if (!keptEg) {
        keptEg = true;
        return true;
      }
      drops.push({ reason: 'extra_eg_dropped', line: line.text });
      return false;
    });
    text = kept.length ? serializeChatReply(kept) : text;
  }

  return { text: text.trim(), drops };
}
