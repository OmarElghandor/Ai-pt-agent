/**
 * One conversation-review turn (21 §4).
 */
import type { ScoreAnswerOpts } from '@/lib/v2/answers/score';
import type { ConvoBeat, ConvoPack } from '../types';
import { generateFitsContextBridge } from './bridge';
import { judgeConvoBeat, pickAck } from './judge';
import type {
  ConvoReviewSessionState,
  ConvoReviewShown,
  ConvoReviewTurnInput,
  ConvoReviewTurnResult,
} from './types';

/** Spoken ack every 3rd successful advance; ✓ always on learner bubble. */
function applyPassAck(
  state: ConvoReviewSessionState,
  beat: ConvoBeat,
  shown: ConvoReviewShown,
): void {
  state.pass_count = (state.pass_count ?? 0) + 1;
  const raw = pickAck(state.learner_gender, beat.id);
  const ack = raw.replace(/\s*✓\s*$/u, '').trim();
  if (state.pass_count % 3 === 0 && ack) {
    shown.ack_eg = ack;
    shown.fold_ack = true;
    if (shown.narration_eg) {
      shown.narration_eg = `${ack} — ${shown.narration_eg}`;
    } else {
      shown.narration_eg = ack;
    }
  }
}

function applyCourtesyTip(
  state: ConvoReviewSessionState,
  beat: ConvoBeat,
  shown: ConvoReviewShown,
  tip?: string,
): void {
  if (!tip) return;
  if (state.courtesy_tip_scene_id === beat.scene) return;
  state.courtesy_tip_scene_id = beat.scene;
  shown.courtesy_tip_eg = tip;
}

function beatAt(
  state: ConvoReviewSessionState,
  pack: ConvoPack,
  beatsById: Record<string, ConvoBeat>,
): ConvoBeat | null {
  const id = state.beat_order[state.current_beat_index];
  if (!id) return null;
  return beatsById[id] ?? pack.beats.find((b) => b.id === id) ?? null;
}

function shouldSkipBeat(
  beat: ConvoBeat,
  state: ConvoReviewSessionState,
): boolean {
  const req = beat.requires;
  if (!req) return false;
  const prev = state.previous_answer || '';
  if (req.previous_includes && !prev.includes(req.previous_includes)) {
    // follow_up that needs the include — skip if missing? Spec: follow_up runs when previous_missing
    // If previous_includes is set, run only when included.
    return true;
  }
  if (req.previous_missing && prev.includes(req.previous_missing)) {
    // Already said it — skip follow_up
    return true;
  }
  if (req.slot && req.slot_in?.length) {
    const val = state.slots[req.slot];
    if (!val || !req.slot_in.includes(val)) return true;
  }
  return false;
}

function advanceIndex(
  state: ConvoReviewSessionState,
  pack: ConvoPack,
  beatsById: Record<string, ConvoBeat>,
): number {
  let i = state.current_beat_index + 1;
  while (i < state.beat_order.length) {
    const id = state.beat_order[i]!;
    const beat = beatsById[id] ?? pack.beats.find((b) => b.id === id);
    if (!beat) {
      i += 1;
      continue;
    }
    if (shouldSkipBeat(beat, state)) {
      i += 1;
      continue;
    }
    break;
  }
  return i;
}

function queueComeback(
  state: ConvoReviewSessionState,
  pack: ConvoPack,
  beat: ConvoBeat,
): void {
  if (state.comebacks_used.length + state.pending_comebacks.length >= 3) {
    return;
  }
  for (const t of beat.targets) {
    const itemId = t.item_id;
    if (!itemId) continue;
    const cbId = pack.comebacks?.[itemId];
    if (!cbId) continue;
    if (state.comebacks_used.includes(cbId)) continue;
    if (state.pending_comebacks.includes(cbId)) continue;
    if (state.beat_order.includes(cbId)) continue;
    state.pending_comebacks.push(cbId);
    if (!state.missed_targets.includes(itemId)) {
      state.missed_targets.push(itemId);
    }
    break;
  }
}

function injectComebacks(
  state: ConvoReviewSessionState,
  currentScene: string,
  beatsById: Record<string, ConvoBeat>,
): void {
  // Append pending comebacks that belong to a *different* scene/moment, at most 3
  while (state.pending_comebacks.length) {
    if (state.comebacks_used.length >= 3) {
      state.pending_comebacks = [];
      break;
    }
    const id = state.pending_comebacks.shift()!;
    const beat = beatsById[id];
    if (!beat) continue;
    // Prefer different scene than the missed beat's scene
    if (beat.scene === currentScene && state.pending_comebacks.length) {
      state.pending_comebacks.push(id);
      continue;
    }
    if (!state.beat_order.includes(id)) {
      state.beat_order.push(id);
      state.comebacks_used.push(id);
    }
  }
}

/**
 * Process one learner turn against the current beat.
 * Mutates `state` in place.
 */
export async function runConvoReviewTurn(opts: {
  state: ConvoReviewSessionState;
  pack: ConvoPack;
  beatsById: Record<string, ConvoBeat>;
  input: ConvoReviewTurnInput;
  scoreOpts?: ScoreAnswerOpts;
}): Promise<ConvoReviewTurnResult> {
  const started = Date.now();
  const { state, pack, beatsById, input } = opts;

  if (input.quit) {
    state.status = 'done';
    return {
      verdict: 'quit',
      errors: [],
      is_attempt: false,
      first_try: true,
      beat_id: state.beat_order[state.current_beat_index] ?? '',
      beat_kind: 'act',
      scene_id: '',
      learner_answer: '',
      shown: {},
      model_calls: 'none',
      ms: Date.now() - started,
      advanced: false,
      done: true,
    };
  }

  if (input.continue_scene) {
    const beat = beatAt(state, pack, beatsById);
    return {
      verdict: 'correct',
      errors: [],
      is_attempt: false,
      first_try: true,
      beat_id: beat?.id ?? '',
      beat_kind: beat?.kind ?? 'act',
      scene_id: beat?.scene ?? '',
      speaker_line: beat?.line_tl,
      learner_answer: '',
      shown: {
        character_line: beat?.line_tl,
        narration_eg: beat?.narration_eg,
      },
      model_calls: 'none',
      ms: Date.now() - started,
      advanced: false,
      done: false,
      next_beat_id: beat?.id,
      scene: pack.scenes.find((s) => s.id === beat?.scene),
    };
  }

  // Skip any beats that should be skipped at this point
  while (state.current_beat_index < state.beat_order.length) {
    const b = beatAt(state, pack, beatsById);
    if (!b || !shouldSkipBeat(b, state)) break;
    state.current_beat_index += 1;
  }

  const beat = beatAt(state, pack, beatsById);
  if (!beat) {
    state.status = 'done';
    return {
      verdict: 'correct',
      errors: [],
      is_attempt: false,
      first_try: true,
      beat_id: '',
      beat_kind: 'act',
      scene_id: '',
      learner_answer: input.text,
      shown: {},
      model_calls: 'none',
      ms: Date.now() - started,
      advanced: false,
      done: true,
    };
  }

  const attemptBefore = state.attempts[beat.id] ?? 0;
  const judged = await judgeConvoBeat({
    beat,
    text: input.text,
    input_mode: input.input_mode,
    attempt: attemptBefore,
    gender: state.learner_gender,
    packVersion: state.pack_version,
    scoreOpts: opts.scoreOpts,
  });

  const first_try = attemptBefore === 0;
  const scene = pack.scenes.find((s) => s.id === beat.scene);

  const shown: ConvoReviewTurnResult['shown'] = {};

  if (judged.verdict === 'nudge') {
    shown.hint_eg = judged.feedback_eg;
    return {
      verdict: 'nudge',
      errors: [],
      is_attempt: false,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls: 'none',
      ms: Date.now() - started,
      advanced: false,
      done: false,
      next_beat_id: beat.id,
      scene,
    };
  }

  if (judged.verdict === 'unclear') {
    shown.hint_eg = judged.feedback_eg;
    return {
      verdict: 'unclear',
      errors: [],
      is_attempt: false,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls: judged.model_calls,
      score_path: judged.score_path,
      ms: Date.now() - started,
      advanced: false,
      done: false,
      next_beat_id: beat.id,
      scene,
    };
  }

  if (judged.verdict === 'off_task') {
    shown.hint_eg = judged.feedback_eg;
    shown.character_line = beat.line_tl;
    return {
      verdict: 'off_task',
      errors: [],
      is_attempt: false,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls: 'live',
      ms: Date.now() - started,
      advanced: false,
      done: false,
      next_beat_id: beat.id,
      scene,
    };
  }

  if (judged.verdict === 'chat') {
    shown.hint_eg = judged.feedback_eg;
    shown.chips = ['continue', 'done'];
    return {
      verdict: 'chat',
      errors: [],
      is_attempt: false,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls: 'live',
      ms: Date.now() - started,
      advanced: false,
      done: false,
      next_beat_id: beat.id,
      scene,
    };
  }

  // Count attempt
  state.attempts[beat.id] = attemptBefore + 1;
  state.results[beat.id] = judged.verdict;

  if (judged.verdict === 'wrong_meaning') {
    shown.hint_eg = judged.feedback_eg || beat.hint_eg;
    queueComeback(state, pack, beat);
    return {
      verdict: 'wrong_meaning',
      score: judged.score,
      errors: judged.errors,
      miss_type: judged.miss_type,
      is_attempt: true,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls: judged.model_calls,
      score_path: judged.score_path,
      ms: Date.now() - started,
      advanced: false,
      done: false,
      next_beat_id: beat.id,
      scene,
    };
  }

  // 22 §4.2: fits_context — pass, tip target, no miss log, target stays open
  if (judged.verdict === 'fits_context') {
    if (
      judged.corrected_tl &&
      judged.score != null &&
      judged.score < 95 &&
      judged.score >= 80
    ) {
      shown.fix_line = judged.corrected_tl;
      shown.repeat_prompt = true;
      shown.highlight = judged.highlight;
      shown.hint_eg = judged.feedback_eg;
    }
    shown.also_say_tl = beat.accepted[0]?.tl;
    applyCourtesyTip(state, beat, shown, judged.courtesy_tip_eg);
    queueComeback(state, pack, beat);
    state.previous_answer = input.text;
    if (beat.next_line) shown.next_line = beat.next_line;

    if (judged.next_line_fits === false) {
      const bridge = await generateFitsContextBridge({
        characterName: beat.speaker,
        learnerAnswer: input.text,
        nextLineTl: beat.next_line,
        narrationEg: beat.narration_eg,
      });
      if (bridge) shown.bridge_tl = bridge;
    }

    injectComebacks(state, beat.scene, beatsById);
    state.current_beat_index = advanceIndex(state, pack, beatsById);
    const doneFit = state.current_beat_index >= state.beat_order.length;
    if (doneFit) state.status = 'done';
    const nextIdFit = state.beat_order[state.current_beat_index];
    const nextBeatFit = nextIdFit
      ? beatsById[nextIdFit] ?? pack.beats.find((b) => b.id === nextIdFit)
      : undefined;
    if (nextBeatFit?.narration_eg) shown.narration_eg = nextBeatFit.narration_eg;
    if (nextBeatFit?.line_tl) shown.character_line = nextBeatFit.line_tl;
    applyPassAck(state, beat, shown);
    return {
      verdict: 'fits_context',
      score: judged.score,
      errors: judged.errors,
      is_attempt: true,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls:
        judged.next_line_fits === false ? 'live' : judged.model_calls,
      score_path: judged.score_path,
      ms: Date.now() - started,
      advanced: true,
      done: doneFit,
      next_beat_id: nextIdFit,
      scene,
    };
  }

  // 22 §4.2: correct_fixed (80–94) — show fix + optional repeat, advance
  if (judged.verdict === 'correct_fixed') {
    shown.fix_line = judged.corrected_tl;
    shown.repeat_prompt = true;
    shown.highlight = judged.highlight;
    shown.hint_eg = beat.after_correct_eg || judged.feedback_eg;
    applyCourtesyTip(state, beat, shown, judged.courtesy_tip_eg);
    if (judged.slot_value && beat.slot) {
      state.slots[beat.slot] = judged.slot_value;
    }
    const accFix = beat.accepted.find((a) => a.tl === judged.matched_accepted);
    if (accFix?.slot && accFix.slot_value) {
      state.slots[accFix.slot] = accFix.slot_value;
    }
    state.previous_answer = judged.corrected_tl || input.text;
    if (beat.next_line) shown.next_line = beat.next_line;
    injectComebacks(state, beat.scene, beatsById);
    state.current_beat_index = advanceIndex(state, pack, beatsById);
    const doneFix = state.current_beat_index >= state.beat_order.length;
    if (doneFix) state.status = 'done';
    const nextIdFix = state.beat_order[state.current_beat_index];
    const nextBeatFix = nextIdFix
      ? beatsById[nextIdFix] ?? pack.beats.find((b) => b.id === nextIdFix)
      : undefined;
    if (nextBeatFix?.narration_eg) shown.narration_eg = nextBeatFix.narration_eg;
    if (nextBeatFix?.line_tl) shown.character_line = nextBeatFix.line_tl;
    applyPassAck(state, beat, shown);
    return {
      verdict: 'correct_fixed',
      score: judged.score,
      errors: judged.errors,
      miss_type: judged.miss_type,
      is_attempt: true,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls: judged.model_calls,
      score_path: judged.score_path,
      ms: Date.now() - started,
      advanced: true,
      done: doneFix,
      next_beat_id: nextIdFix,
      scene,
    };
  }

  if (judged.verdict === 'gave_answer') {
    // One card: fixed sentence + highlights + play + optional repeat
    shown.given_answer = judged.corrected_tl || beat.accepted[0]?.tl;
    shown.fix_line = shown.given_answer;
    shown.repeat_prompt = true;
    shown.highlight = judged.corrected_tl
      ? judged.highlight
      : undefined;
    shown.next_line = beat.next_line;
    queueComeback(state, pack, beat);
    state.previous_answer = shown.given_answer || '';
    injectComebacks(state, beat.scene, beatsById);
    state.current_beat_index = advanceIndex(state, pack, beatsById);
    const done = state.current_beat_index >= state.beat_order.length;
    if (done) state.status = 'done';
    const nextId = state.beat_order[state.current_beat_index];
    const nextBeat = nextId
      ? beatsById[nextId] ?? pack.beats.find((b) => b.id === nextId)
      : undefined;
    if (nextBeat?.narration_eg) shown.narration_eg = nextBeat.narration_eg;
    if (nextBeat?.line_tl) shown.character_line = nextBeat.line_tl;
    return {
      verdict: 'gave_answer',
      score: judged.score,
      errors: judged.errors,
      miss_type: judged.miss_type,
      is_attempt: true,
      first_try,
      beat_id: beat.id,
      beat_kind: beat.kind,
      scene_id: beat.scene,
      speaker_line: beat.line_tl,
      learner_answer: input.text,
      shown,
      model_calls: judged.model_calls,
      score_path: judged.score_path,
      ms: Date.now() - started,
      advanced: true,
      done,
      next_beat_id: nextId,
      scene,
    };
  }

  // correct (≥95) — ✓ on bubble; spoken ack every few turns inside next narration
  if (beat.after_correct_eg) shown.hint_eg = beat.after_correct_eg;
  applyCourtesyTip(state, beat, shown, judged.courtesy_tip_eg);
  if (beat.next_line) shown.next_line = beat.next_line;
  if (judged.slot_value && (beat.slot || judged.matched_accepted)) {
    const acc = beat.accepted.find((a) => a.tl === judged.matched_accepted);
    if (acc?.slot && acc.slot_value) state.slots[acc.slot] = acc.slot_value;
    else if (beat.slot && judged.slot_value) {
      state.slots[beat.slot] = judged.slot_value;
    }
  }
  // Infer slot from matched accepted text (galão / café)
  for (const a of beat.accepted) {
    if (a.slot && a.slot_value && judged.matched_accepted === a.tl) {
      state.slots[a.slot] = a.slot_value;
    }
  }
  state.previous_answer = judged.matched_accepted || input.text;
  injectComebacks(state, beat.scene, beatsById);
  state.current_beat_index = advanceIndex(state, pack, beatsById);
  const done = state.current_beat_index >= state.beat_order.length;
  if (done) state.status = 'done';
  const nextId = state.beat_order[state.current_beat_index];
  const nextBeat = nextId
    ? beatsById[nextId] ?? pack.beats.find((b) => b.id === nextId)
    : undefined;
  if (nextBeat?.narration_eg) shown.narration_eg = nextBeat.narration_eg;
  if (nextBeat?.line_tl) shown.character_line = nextBeat.line_tl;
  applyPassAck(state, beat, shown);

  return {
    verdict: 'correct',
    score: judged.score ?? 100,
    errors: judged.errors,
    is_attempt: true,
    first_try,
    beat_id: beat.id,
    beat_kind: beat.kind,
    scene_id: beat.scene,
    speaker_line: beat.line_tl,
    learner_answer: input.text,
    shown,
    model_calls: judged.model_calls,
    score_path: judged.score_path,
    ms: Date.now() - started,
    advanced: true,
    done,
    next_beat_id: nextId,
    scene,
  };
}

/** Opening payload for the current beat (no answer yet). */
export function currentBeatView(
  state: ConvoReviewSessionState,
  pack: ConvoPack,
  beatsById: Record<string, ConvoBeat>,
): {
  beat: ConvoBeat | null;
  scene?: ConvoPack['scenes'][0];
  narration_eg?: string;
  character_line?: string;
} {
  while (state.current_beat_index < state.beat_order.length) {
    const b = beatAt(state, pack, beatsById);
    if (!b || !shouldSkipBeat(b, state)) break;
    state.current_beat_index += 1;
  }
  const beat = beatAt(state, pack, beatsById);
  if (!beat) return { beat: null };
  return {
    beat,
    scene: pack.scenes.find((s) => s.id === beat.scene),
    narration_eg: beat.narration_eg,
    character_line: beat.line_tl,
  };
}
