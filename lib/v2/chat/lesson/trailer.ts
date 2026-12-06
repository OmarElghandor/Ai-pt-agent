import type { LearnerGenderLabel } from '../genderAddress';
import { preferredAcceptedTl } from './accepted';
import type { AdvanceResult } from './advance';
import { currentTask } from './plan';
import type {
  ChatLessonItem,
  ChatLessonPlan,
  ChatLessonState,
  ChatOffTaskReason,
} from './types';

export function itemsBlock(items: ChatLessonItem[]): string {
  return items
    .map((it, i) => `${i + 1}. <pt>${it.tl}</pt> — ${it.eg}`)
    .join('\n');
}

/**
 * Code-owned teach lines shown to the learner (app prepends these).
 * One line per item: `{eg} = <pt>{tl}</pt>`.
 */
export function formatTeachItemLines(items: ChatLessonItem[]): string {
  return items
    .map((it) => `${it.eg.trim()} = <pt>${it.tl.trim()}</pt>`)
    .join('\n');
}

function genderReminderLine(
  gender?: LearnerGenderLabel | null,
): string {
  if (gender === 'female') {
    return 'Address the learner as a woman: إنتي / قولي / عايزة. Never إنت / قول / عايز.';
  }
  return 'Address the learner as a man: إنت / قول / عايز. Never إنتي / قولي / عايزة.';
}

function withGender(
  lines: string[],
  gender?: LearnerGenderLabel | null,
): string {
  return [...lines, genderReminderLine(gender)].join('\n');
}

/** Instruction trailer for a code-owned lesson turn (ephemeral user message). */
export function buildLessonTrailerMessage(opts: {
  teachMd?: string;
  lesson: ChatLessonState;
  advance: AdvanceResult | null;
  isTeachStart?: boolean;
  isBlockRoll?: boolean;
  completedPlan?: ChatLessonPlan | null;
  learnerText?: string;
  bankNearNote?: string | null;
  learnerGender?: LearnerGenderLabel | null;
  offTaskReason?: ChatOffTaskReason | null;
}): string {
  const { lesson, advance } = opts;
  const sampleAnswer = (task: NonNullable<ReturnType<typeof currentTask>>) =>
    preferredAcceptedTl(task.accepted_tl, opts.learnerGender) ?? '';
  const lines: string[] = [
    `LESSON topic: ${lesson.plan.topic_eg}`,
    `LESSON step: ${lesson.step}`,
    'Plan items (meanings — do not swap them):',
    itemsBlock(lesson.plan.items),
    '',
  ];

  if (opts.isTeachStart) {
    lines.push(
      'The app writes the guided intro, item glosses, practice cue («خلينا نستخدمهم سوا»), and the task card. Do NOT write any of those.',
      'Plan items (for your optional why only — do NOT restate glosses):',
      formatTeachItemLines(lesson.plan.items),
      'Optional: at most ONE short Egyptian "why" line about the group (not per item). Nothing else.',
      'Do NOT write a <task> tag. No ready-nudge. No meta lines about cards. No pronunciation in Arabic letters.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (opts.isBlockRoll || advance?.needsNextBlock) {
    const finished = opts.completedPlan ?? advance?.completedPlan;
    if (advance?.giveAnswer && advance.giveAnswerTl) {
      lines.push(
        `They failed the last task twice — the app will show the right answer as <pt>${advance.giveAnswerTl}</pt>. Do NOT repeat it.`,
      );
    }
    lines.push(
      'The previous 3-task block is done.',
      'The app writes: recap («إنت كده بقيت عارف تقول…»), transition to the next block title, new intro, new item glosses, practice cue, and the task card. Do NOT write any of those.',
      'New plan items (for your optional why only):',
      formatTeachItemLines(lesson.plan.items),
      finished
        ? `Finished block items (context only): ${itemsBlock(finished.items)}`
        : '',
      'Optional: at most ONE short Egyptian "why" line about the NEW items. Nothing else.',
      'Do NOT ask if they want another topic. Do NOT write a <task> tag. No ready-nudge. No meta about cards. No pronunciation in Arabic letters.',
    );
    return withGender(
      lines.filter((l) => l.length > 0),
      opts.learnerGender,
    );
  }

  if (advance?.continueAfterChat || advance?.resumed) {
    const task = currentTask(lesson);
    lines.push(
      advance?.resumed
        ? 'They want to continue the paused lesson. One short Egyptian line welcoming them back.'
        : 'They tapped «نكمل الدرس». One short Egyptian line back to the lesson.',
      task
        ? `Do NOT rewrite the task. The app shows: ${task.eg}`
        : 'Do not write a <task>.',
      'Do not write a <task> tag.',
    );
    return withGender(lines, opts.learnerGender);
  }

  const task = currentTask(lesson);
  const verdict = lesson.last_verdict;
  if (verdict) lines.push(`Verdict: ${verdict} (${lesson.last_verdict_source ?? '?'})`);

  if (advance?.giveAnswer && advance.giveAnswerTl) {
    lines.push(
      `Give the right answer once as <pt>${advance.giveAnswerTl}</pt>, one kind Egyptian line, then continue — the app moves on. Do not write a <task>.`,
      'No meta lines. No pronunciation in Arabic letters.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (advance?.repeatMeaningMiss) {
    const target = lesson.repeat?.target_tl ?? '';
    lines.push(
      `They tried to repeat but said the wrong meaning/direction (not a form slip). Target is «${target}».`,
      'In one Egyptian line say the direction/meaning is wrong (e.g. يمين not شمال). Do NOT write the full Portuguese sentence — the app keeps the «قولها تاني» card. Do not write a <task>.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (verdict === 'correct_fixed' || advance?.showFixCard) {
    const target =
      (task ? sampleAnswer(task) : '') ||
      lesson.repeat?.target_tl?.trim() ||
      '';
    lines.push(
      `They passed with a light fix (≥80). Closest form: «${target}».`,
      'One short Egyptian cheer only (e.g. «كويس!»). The app shows the fix card; «قولها تاني» is optional — the lesson already moved on.',
      'Do NOT write the Portuguese correction. Do not write a <task>.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (
    (verdict === 'correct_form' || advance?.showRepeatCard) &&
    advance?.repeatWordDiffs?.length
  ) {
    const diffs = advance.repeatWordDiffs
      .map((c) => `«${c.from}» → «${c.to}»`)
      .join(', ');
    lines.push(
      `They repeated with mistakes. Differing words: ${diffs}.`,
      'In one Egyptian line name exactly those differences. Do not invent other differences.',
      'Do NOT write the Portuguese correction — the app shows the «قولها تاني» card. Do not write a <task>.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (verdict === 'correct_form' || advance?.showRepeatCard) {
    const target =
      lesson.repeat?.target_tl?.trim() ||
      (task ? sampleAnswer(task) : '') ||
      '';
    lines.push(
      `Meaning is right but the form has mistakes. The target is «${target}».`,
      'One short Egyptian line only, e.g. «قريبة! قولها تاني كده».',
      'Do not invent words that are not in the target (e.g. do not say to add vira if it is not there).',
      'Do NOT write the Portuguese correction — the app shows the «قولها تاني» card. Do not write a <task>.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (verdict === 'wrong_meaning' && task) {
    lines.push(
      `The learner said «${(opts.learnerText ?? '').slice(0, 120)}» but the task wants something like «${sampleAnswer(task)}». In one Egyptian line say what is wrong (meaning, not grammar). Do not write a Portuguese full answer. Do not write a <task>; the app shows the same task again.`,
    );
    return withGender(lines, opts.learnerGender);
  }

  if (verdict === 'chat' && !advance?.justPaused) {
    lines.push(
      'They went off the lesson to chat about something else. Answer briefly like a friend in Egyptian/Portuguese.',
      'Do NOT bring them back to the lesson yourself. Do NOT restate the task. The app shows chips under your reply.',
      'Do not write a <task>.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (verdict === 'off_task') {
    const r: ChatOffTaskReason =
      opts.offTaskReason ?? advance?.offTaskReason ?? 'question';

    if (r === 'arabic_answer') {
      lines.push(
        'They answered the task in Arabic. In one short Egyptian line ask them to say it in Portuguese (not Arabic).',
        'Do NOT write the Portuguese answer for them. Do NOT write a <task>; the app shows the same task card.',
      );
      return withGender(lines, opts.learnerGender);
    }
    if (r === 'continue') {
      lines.push(
        'They said a continue word («نكمل» / «يلا»). One short Egyptian line only, then the app shows the same task card.',
        'Do not write a <task>.',
      );
      return withGender(lines, opts.learnerGender);
    }
    if (r === 'gibberish') {
      lines.push(
        'Their message was gibberish / not an answer. One short Egyptian nudge to try the task. The app shows the same task card.',
        'Do not write a <task>.',
      );
      return withGender(lines, opts.learnerGender);
    }
    lines.push(
      'They asked a question about the lesson. Answer it briefly in Egyptian (with <pt> only for the Portuguese words you explain).',
      'Do NOT ask them to say it in Portuguese unless they were answering the task in Arabic.',
      'Do NOT restate the task — the app shows the same task card. Do not write a <task>.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (verdict === 'correct') {
    lines.push(
      'They got the meaning right. One short Egyptian reaction only.',
      'Optional: one praise from this list only, each as its own <pt> line: Isso! · Boa! · Muito bem! · Perfeito!',
      'Do NOT write any other Portuguese sentence. Do NOT preview or invent the next task answer. Do not write a <task>; the app shows the next task card.',
    );
    return withGender(lines, opts.learnerGender);
  }

  if (task) {
    lines.push(
      `Current task (shown by the app, do not rewrite it): ${task.eg}`,
      'Do not write a <task> tag.',
    );
  }
  return withGender(lines, opts.learnerGender);
}
