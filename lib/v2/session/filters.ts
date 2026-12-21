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
import type { SessionDrop } from './types';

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
  let filtered = filterNonTeachReply(text, teach, {
    dropPureEg: Boolean(opts?.dropPureEg) && !opts?.allowOneEgyptian,
  });
  if (!teach && opts?.allowOneEgyptian) {
    const lines = parsePtReply(beforeNonTeach);
    const memoryKeep = opts.keepMemoryAnswer
      ? keepMemoryEgyptianLine(lines)
      : null;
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

  const questions = keepFirstQuestion(
    text,
    opts?.planQuestion,
    Boolean(opts?.preferPortugueseQuestion),
    Boolean(opts?.keepMemoryAnswer),
  );
  drops.push(...questions.drops);
  text = questions.text;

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
