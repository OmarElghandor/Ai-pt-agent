/**
 * §5 personalisation — code only, no model.
 */
import type { ConvoBeat, ConvoPack } from './types';

const SECONDS_PER_TURN = 30;
const TARGET_SECONDS = 10 * 60; // ~10 minutes
const MAX_COMEBACKS = 3;

export type PersonaliseInput = {
  pack: ConvoPack;
  learnerName: string;
  learnerGender: 'm' | 'f';
  /** Weak item ids (recent first). */
  weakItemIds?: string[];
  /** Last-chance item ids from position-3 lesson. */
  lastChanceIds?: string[];
  /** Uncovered plan pair item ids. */
  uncoveredIds?: string[];
};

export type PersonalisedSession = {
  beatOrder: string[];
  beatsById: Record<string, ConvoBeat>;
  scenes: ConvoPack['scenes'];
};

function fillName(tl: string, name: string): string {
  return tl.replace(/\{name\}/gi, name);
}

function personaliseBeat(
  beat: ConvoBeat,
  name: string,
  gender: 'm' | 'f',
): ConvoBeat {
  const acceptedSrc =
    gender === 'f' && beat.accepted_f?.length
      ? beat.accepted_f
      : beat.accepted;
  return {
    ...beat,
    narration_eg: beat.narration_eg
      ? fillName(beat.narration_eg, name)
      : beat.narration_eg,
    line_tl: beat.line_tl ? fillName(beat.line_tl, name) : beat.line_tl,
    accepted: acceptedSrc.map((a) => ({ ...a, tl: fillName(a.tl, name) })),
    accepted_f: beat.accepted_f?.map((a) => ({
      ...a,
      tl: fillName(a.tl, name),
    })),
    next_line: beat.next_line ? fillName(beat.next_line, name) : beat.next_line,
    after_correct_eg: beat.after_correct_eg
      ? fillName(beat.after_correct_eg, name)
      : beat.after_correct_eg,
  };
}

function focusScore(
  itemId: string,
  weak: string[],
  lastChance: string[],
  uncovered: string[],
): number {
  const wi = weak.indexOf(itemId);
  if (wi >= 0) return 1000 - wi;
  const li = lastChance.indexOf(itemId);
  if (li >= 0) return 500 - li;
  const ui = uncovered.indexOf(itemId);
  if (ui >= 0) return 200 - ui;
  return 0;
}

/**
 * Build ordered beat list: story-order scenes, core beats, then ≤3 comebacks.
 */
export function personaliseConvoPack(
  input: PersonaliseInput,
): PersonalisedSession {
  const { pack } = input;
  const name = input.learnerName.trim() || 'Omar';
  const gender = input.learnerGender;
  const weak = input.weakItemIds ?? [];
  const lastChance = input.lastChanceIds ?? [];
  const uncovered = input.uncoveredIds ?? [];

  const beatsById: Record<string, ConvoBeat> = {};
  for (const b of pack.beats) {
    beatsById[b.id] = personaliseBeat(b, name, gender);
  }

  const coreKinds = new Set(['reply', 'act', 'act_open', 'follow_up']);
  let core = pack.beats.filter(
    (b) => coreKinds.has(b.kind) && b.kind !== 'comeback',
  );

  // Length trim: drop optional first
  const maxTurns = Math.floor(TARGET_SECONDS / SECONDS_PER_TURN);
  while (core.length > maxTurns) {
    const optIdx = core.findIndex((b) => b.optional);
    if (optIdx < 0) break;
    core = core.filter((_, i) => i !== optIdx);
  }

  // Comebacks for focus targets (at most 3), appended at end of fitting scene
  const comebackMap = pack.comebacks ?? {};
  const focusIds = [...weak, ...lastChance, ...uncovered].filter(
    (id, i, arr) => arr.indexOf(id) === i,
  );
  focusIds.sort(
    (a, b) =>
      focusScore(b, weak, lastChance, uncovered) -
      focusScore(a, weak, lastChance, uncovered),
  );

  const chosenComebacks: string[] = [];
  for (const itemId of focusIds) {
    if (chosenComebacks.length >= MAX_COMEBACKS) break;
    const beatId = comebackMap[itemId];
    if (!beatId || !beatsById[beatId]) continue;
    if (chosenComebacks.includes(beatId)) continue;
    chosenComebacks.push(beatId);
  }

  // Also include essential comebacks that are in pack but only when miss — those
  // are injected at runtime after a miss. Here we only pre-queue weak ones.

  const beatOrder = [
    ...core.map((b) => b.id),
    ...chosenComebacks.filter((id) => !core.some((b) => b.id === id)),
  ];

  return {
    beatOrder,
    beatsById,
    scenes: pack.scenes,
  };
}
