import type { ConvoGoal } from '@/lib/v2/convo/goals/types';
import { isTutorUsableTeach } from './bankForTutor';
import type { TutorSegment } from './types';

/** EG meaning + PT item + PT ask_tl from the plan (code-owned teach+try). */
export function segmentsForTeachTry(goal: ConvoGoal): TutorSegment[] {
  const teachOk = isTutorUsableTeach(goal);
  const itemTl =
    (teachOk ? goal.teach?.tl?.trim() : '') ||
    goal.examples_tl?.[0]?.trim() ||
    '';
  const teachEg =
    (teachOk ? goal.teach?.meaning_eg?.trim() : '') ||
    goal.help?.eg?.trim() ||
    '';
  const askTl = goal.ask_tl?.trim() || '';
  const tryTl = askTl || (itemTl.includes('?') ? itemTl : '');
  const cleanItem = itemTl.replace(/\s*👉\s*$/, '').trim();
  return [
    ...(teachEg ? [{ type: 'eg' as const, text: teachEg }] : []),
    ...(cleanItem && cleanItem !== tryTl
      ? [{ type: 'tl' as const, text: cleanItem }]
      : []),
    ...(tryTl ? [{ type: 'tl' as const, text: tryTl }] : []),
  ].filter((s) => s.text.trim());
}

/** Re-ask the same try only. */
export function segmentsForTryOnly(goal: ConvoGoal): TutorSegment[] {
  const askTl = goal.ask_tl?.trim() || '';
  if (!askTl) return [];
  return [{ type: 'tl', text: askTl }];
}

/** Cap live-model reaction to 1 EG + optional 1 PT. */
export function capReactionSegments(
  segments: TutorSegment[],
): TutorSegment[] {
  const eg = segments.find((s) => s.type === 'eg' && s.text.trim());
  const tl = segments.find((s) => s.type === 'tl' && s.text.trim());
  const out: TutorSegment[] = [];
  if (eg) out.push({ type: 'eg', text: eg.text.trim() });
  if (tl) out.push({ type: 'tl', text: tl.text.trim() });
  return out;
}

/** One bubble: reaction (max 2) then plan beat. */
export function stitchReactionAndPlan(
  reaction: TutorSegment[],
  plan: TutorSegment[],
): TutorSegment[] {
  return [...capReactionSegments(reaction), ...plan].filter((s) =>
    s.text.trim(),
  );
}

export function ptFromSegments(segments: TutorSegment[]): string {
  return segments
    .filter((s) => s.type === 'tl')
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ');
}

export function egFromSegments(segments: TutorSegment[]): string {
  return segments
    .filter((s) => s.type === 'eg')
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ');
}

/** Tiny practice situation after «نجرّبها» — always ends with ?. */
export function segmentsForExplainTry(opts: {
  tryEg?: string;
  tryTl?: string;
  sentenceTl?: string;
}): TutorSegment[] {
  const tryTl = opts.tryTl?.trim();
  const tryEg = opts.tryEg?.trim();
  const sentence = opts.sentenceTl?.trim();
  const situationTl =
    tryTl && tryTl.includes('?')
      ? tryTl
      : sentence
        ? `Imagina esta situação. Como dizes: ${sentence.replace(/\?+$/, '')}?`
        : 'Como dizes isto numa frase curta?';
  const situationEg =
    tryEg || 'تخيّل الموقف ده وقول الجملة.';
  return [
    { type: 'eg', text: situationEg },
    { type: 'tl', text: situationTl },
  ];
}
