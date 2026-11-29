import {
  findBrazilianLeak,
  findEnglishLeak,
  wordCount,
  type ConvoOutputIssue,
} from '@/lib/v2/convo/output/checks';
import {
  checkArScript,
  checkPtScript,
  type ScriptIssue,
} from '@/lib/v2/convo/output/scriptGuard';
import {
  collapseRepeatedPt,
  parseReportedGoalIds,
} from '@/lib/v2/convo/output/parseGoal';
import type { TutorSegment } from './types';

export const TUTOR_CONVO_MAX_PT_WORDS = 24;

export type TutorParseExtraIssue =
  | 'missing_ar'
  | 'missing_segments'
  | 'missing_question'
  | 'formal'
  | 'not_arabic'
  | 'learner_echo'
  | ScriptIssue;

export type ParseTutorSegmentsResult = {
  segments: TutorSegment[];
  /** Concatenated PT segments (for last_exchanges / level guard). */
  pt: string;
  /** Concatenated EG segments. */
  eg: string;
  ar: string;
  reported_goal_ids: string[];
  goals_missing: boolean;
  issues: ConvoOutputIssue[];
  extraIssues: TutorParseExtraIssue[];
  decision: 'ok' | 'regenerate' | 'drop';
  regenerateReason?: string;
};

const FORMAL_RE = /\b(você|a sua|o seu|os seus|as suas)\b/i;
const SEGMENT_LINE_RE = /^(EG|PT)\s*:\s*(.*)$/i;

/**
 * Split EG:/PT: body, AR:, GOALS: from tutor model output.
 */
export function splitTutorMarkers(text: string): {
  body: string;
  ar: string | null;
  goalsRaw: string | null;
} {
  let s = text.replace(/\r\n/g, '\n').trim();

  const goalsMatch = s.match(/\n?\s*GOALS\s*:\s*([^\n]*)/i);
  let goalsRaw: string | null = null;
  if (goalsMatch && goalsMatch.index != null) {
    goalsRaw = goalsMatch[1]?.trim() ?? '';
    s = s.slice(0, goalsMatch.index).trimEnd();
  }

  const arMatch = s.match(/\n?\s*AR\s*:\s*([\s\S]*)$/i);
  let ar: string | null = null;
  let body = s;
  if (arMatch && arMatch.index != null) {
    ar = (arMatch[1] ?? '').trim();
    const nested = ar.match(/\n?\s*GOALS\s*:\s*([^\n]*)/i);
    if (nested && nested.index != null) {
      if (goalsRaw == null) goalsRaw = nested[1]?.trim() ?? '';
      ar = ar.slice(0, nested.index).trim();
    }
    body = s.slice(0, arMatch.index).trim();
  }

  return { body, ar, goalsRaw };
}

/** Parse EG:/PT: labelled lines into segments. */
export function parseTutorSegmentBody(body: string): TutorSegment[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const segments: TutorSegment[] = [];
  let current: TutorSegment | null = null;

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const m = line.trim().match(SEGMENT_LINE_RE);
    if (m) {
      const lang = m[1]!.toUpperCase() === 'EG' ? 'eg' : 'tl';
      const text = (m[2] ?? '').trim();
      current = { type: lang, text };
      if (text) segments.push(current);
      else current = { type: lang, text: '' };
      continue;
    }
    // Continuation of previous segment (multiline).
    if (current) {
      current.text = `${current.text}${current.text ? ' ' : ''}${line.trim()}`.trim();
      if (segments[segments.length - 1] !== current && current.text) {
        segments.push(current);
      } else if (segments[segments.length - 1] === current) {
        // already in list
      } else if (current.text) {
        segments.push(current);
      }
    }
  }

  return segments.filter((s) => s.text.trim());
}

/**
 * Fallback when the model forgot EG:/PT: labels — treat whole body as PT
 * (legacy shape) so we still get a bubble.
 */
export function segmentsFromPlainPt(pt: string): TutorSegment[] {
  const t = pt.trim();
  if (!t) return [];
  return [{ type: 'tl', text: t }];
}

/** Hide AR:/GOALS: and strip EG:/PT: labels from the live preview. */
export function visibleTutorStreamText(raw: string): string {
  let s = raw.replace(/\r\n/g, '\n');
  const cut = s.search(/\n?\s*(AR|GOALS)\s*:/i);
  if (cut >= 0) s = s.slice(0, cut);
  // Never show a bare label token (e.g. mid-stream "EG").
  s = s.replace(/^(EG|PT)\s*:\s*/gim, '');
  const segs = parseTutorSegmentBody(
    // Re-attach nothing — parse may fail once labels are stripped; fall back.
    raw.replace(/\r\n/g, '\n').replace(/\n?\s*(AR|GOALS)\s*:[\s\S]*$/i, ''),
  );
  if (segs.length) {
    return segs
      .map((seg) => seg.text.trim())
      .filter(Boolean)
      .join(' ');
  }
  return s.replace(/\b(EG|PT)\s*:?\s*/gi, '').trim();
}

/** Normalize PT for echo compare. */
export function normalizePtEcho(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Exact echo of the learner's last message — only when 3+ words and
 * nothing was corrected (segment equals learner after normalize).
 * Recasts like «Isso, à direita!» never match and always pass.
 */
export function isExactLearnerEcho(
  ptSegment: string,
  learnerText: string,
): boolean {
  const learner = normalizePtEcho(learnerText);
  const words = learner.split(/\s+/).filter(Boolean);
  if (words.length < 3) return false;
  return normalizePtEcho(ptSegment) === learner;
}

export function parseTutorSegments(
  text: string,
  opts?: {
    allowFormal?: boolean;
    learnerAnswer?: string;
    /** reaction: max 2 segs, no question required. talk: free chat, need ?. */
    mode?: 'reaction' | 'talk';
  },
): ParseTutorSegmentsResult {
  const mode = opts?.mode ?? 'reaction';
  const { body, ar, goalsRaw } = splitTutorMarkers(text);
  let segments = parseTutorSegmentBody(body);
  if (segments.length === 0 && body.trim()) {
    // Plain PT body without labels.
    segments = segmentsFromPlainPt(body);
  }
  // Drop empty segments (no empty audio rows).
  segments = segments.filter((s) => s.text.trim());
  if (mode === 'reaction' && segments.length > 2) {
    const eg = segments.find((s) => s.type === 'eg');
    const tl = segments.find((s) => s.type === 'tl');
    segments = [eg, tl].filter(Boolean) as typeof segments;
  }

  const ptParts = segments
    .filter((s) => s.type === 'tl')
    .map((s) => s.text.trim())
    .filter(Boolean);
  const egParts = segments
    .filter((s) => s.type === 'eg')
    .map((s) => s.text.trim())
    .filter(Boolean);

  let pt = collapseRepeatedPt(ptParts.join(' ').trim());
  const eg = egParts.join(' ').trim();
  const arText = (ar ?? '').trim();
  const { ids, missing } = parseReportedGoalIds(goalsRaw);

  const issues: ConvoOutputIssue[] = [];
  const extraIssues: TutorParseExtraIssue[] = [];

  if (segments.length === 0) {
    extraIssues.push('missing_segments');
  }
  if (!arText) {
    extraIssues.push('missing_ar');
  }

  // Per-PT-segment Brazilian + script + echo checks.
  const learner = opts?.learnerAnswer?.trim() ?? '';
  for (const part of ptParts) {
    const ptScript = checkPtScript(part);
    if (ptScript) extraIssues.push(ptScript);
    if (findBrazilianLeak(part)) issues.push('brazilian');
    if (findEnglishLeak(part)) issues.push('english');
    if (!opts?.allowFormal && FORMAL_RE.test(part)) extraIssues.push('formal');
    if (learner && isExactLearnerEcho(part, learner)) {
      extraIssues.push('learner_echo');
    }
  }

  if (pt) {
    if (wordCount(pt) > TUTOR_CONVO_MAX_PT_WORDS) issues.push('length');
    // Talk mode needs a question; reaction mode does not (code appends try).
    if (
      mode === 'talk' &&
      !/[?؟]/.test(pt) &&
      !/[?؟]/.test(eg)
    ) {
      extraIssues.push('missing_question');
    }
  }

  if (arText) {
    const arScript = checkArScript(arText);
    if (arScript) extraIssues.push(arScript);
  }

  let decision: ParseTutorSegmentsResult['decision'] = 'ok';
  let regenerateReason: string | undefined;

  if (extraIssues.includes('missing_segments') && !pt) {
    decision = 'regenerate';
    regenerateReason = 'missing EG:/PT: segments';
  } else if (issues.includes('brazilian') || issues.includes('english')) {
    decision = 'regenerate';
    regenerateReason = issues.includes('brazilian')
      ? 'Brazilian Portuguese leak'
      : 'English leak';
  } else if (extraIssues.includes('learner_echo')) {
    decision = 'regenerate';
    regenerateReason = 'do not echo the learner';
  } else if (extraIssues.includes('missing_ar')) {
    decision = 'regenerate';
    regenerateReason = 'missing AR: line';
  } else if (extraIssues.includes('missing_question')) {
    decision = 'regenerate';
    regenerateReason = 'reply must end with a question or invitation';
  } else if (issues.includes('length')) {
    decision = 'regenerate';
    regenerateReason = `PT over ${TUTOR_CONVO_MAX_PT_WORDS} words`;
  }

  // Keep PT text in sync if collapse changed it.
  if (pt && ptParts.join(' ').trim() !== pt) {
    segments = segments.map((s) =>
      s.type === 'tl' ? { ...s, text: pt } : s,
    );
    // Only one collapsed PT segment when collapsed.
    const egSegs = segments.filter((s) => s.type === 'eg');
    segments = [...egSegs, { type: 'tl', text: pt }];
  }

  return {
    segments,
    pt,
    eg,
    ar: arText,
    reported_goal_ids: ids,
    goals_missing: missing,
    issues,
    extraIssues,
    decision,
    regenerateReason,
  };
}
