import {
  ensureGeneratedGoalBankMemory,
  loadAuthoredTopicBank,
  loadGoalsForDay,
  loadGoalsForTopic,
  stubGenerateGoals,
  type GoalGenerator,
} from '@/lib/v2/convo/goals';
import type { ConvoGoal, ConvoGoalBank } from '@/lib/v2/convo/goals/types';
import { ensureTeachBeat } from '@/lib/v2/convo/tutor/plannerChecks';
import { FREE_TALK_PERSONA_ID } from '@/lib/v2/convo/tutor/types';
import { isSceneBank } from '@/lib/v2/convo/scenes';

function normalizePt(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Goal item surfaces the teach line must contain. */
export function goalItemSurfaces(goal: ConvoGoal): string[] {
  const out: string[] = [];
  for (const k of goal.keywords ?? []) if (k.trim()) out.push(k.trim());
  for (const e of goal.examples_tl ?? []) {
    for (const tok of e.split(/\s+/)) {
      const t = tok.replace(/[^\p{L}\p{N}à-üãõ'-]/gu, '');
      if (t.length >= 3) out.push(t);
    }
  }
  if (goal.help?.frame_tl) {
    const bare = goal.help.frame_tl.replace(/_+/g, ' ').trim();
    if (bare) out.push(...bare.split(/\s+/).filter((w) => w.length >= 3));
  }
  return [...new Set(out.map((s) => s.toLowerCase()))];
}

/**
 * Authored teach is usable only when tl contains the goal's own item
 * and meaning_eg explains that item.
 */
export function isTutorUsableTeach(goal: ConvoGoal): boolean {
  const teach = goal.teach;
  if (!teach?.tl?.trim() || !teach.meaning_eg?.trim()) return false;
  const tl = normalizePt(teach.tl);
  const meaning = normalizePt(teach.meaning_eg);
  const surfaces = goalItemSurfaces(goal);
  if (!surfaces.length) return false;
  const tlHit = surfaces.some((s) => tl.includes(normalizePt(s)));
  const meaningHit = surfaces.some((s) => meaning.includes(normalizePt(s)));
  return tlHit && meaningHit;
}

/**
 * Topic banks that carry scene casting / scene_eg (e.g. Inês house route)
 * must not drive the tutor — even when kind !== 'scene'.
 */
export function isSceneScriptBank(
  bank: ConvoGoalBank | null | undefined,
): boolean {
  if (!bank) return false;
  if (isSceneBank(bank)) return true;
  if (bank.scene_eg?.trim()) return true;
  const char = bank.scene?.character_id?.trim().toLowerCase();
  if (char && char !== FREE_TALK_PERSONA_ID) return true;
  return false;
}

/** Strip scene framing; force Nour. */
export function sanitizeBankForTutor(bank: ConvoGoalBank): ConvoGoalBank {
  const goals = bank.goals.map((g) => {
    if (isTutorUsableTeach(g)) return g;
    const { teach: _drop, ...rest } = g;
    void _drop;
    return ensureTeachBeat(rest as ConvoGoal);
  });
  return {
    ...bank,
    goals,
    scene_eg: undefined,
    intro_eg: undefined,
    opening_coach_eg: undefined,
    scene: {
      character_id: FREE_TALK_PERSONA_ID,
      time_of_day: bank.scene?.time_of_day ?? 'morning',
      address: 'tu',
    },
  };
}

export type ResolveTutorGoalBankOpts = {
  topicId: string;
  topicLabel?: string;
  lessonDay?: number | null;
  /** Injected for tests (e.g. direita/esquerda-first stub). */
  generator?: GoalGenerator;
};

/**
 * Single bank entry for the tutor path. Scene-script authored banks
 * are replaced by the planner cache/generate path. No topic-id special case.
 */
export async function resolveTutorGoalBank(
  opts: ResolveTutorGoalBankOpts,
): Promise<ConvoGoalBank | null> {
  if (opts.topicId === 'day-1' || opts.lessonDay === 1) {
    return sanitizeBankForTutor(loadGoalsForDay(1));
  }
  if (typeof opts.lessonDay === 'number' && opts.lessonDay > 0) {
    return sanitizeBankForTutor(
      loadGoalsForDay(opts.lessonDay),
    );
  }

  const authored = loadAuthoredTopicBank(opts.topicId);
  if (authored && !isSceneScriptBank(authored)) {
    return sanitizeBankForTutor(authored);
  }

  // Scene-script or missing authored → planner / stub.
  const label =
    opts.topicLabel?.trim() ||
    authored?.title_tl?.trim() ||
    opts.topicId;
  const { bank } = await ensureGeneratedGoalBankMemory({
    topicLabel: label,
    generator: opts.generator,
  });
  const sanitized = sanitizeBankForTutor(bank);
  // Never lock the tutor on an empty plan (chat-fallback). Use stub goals.
  if (sanitized.goals.length === 0) {
    const slug =
      bank.topic_id?.trim() ||
      opts.topicId ||
      label;
    return sanitizeBankForTutor({
      ...sanitized,
      source: 'generated',
      topic_id: slug,
      goals: stubGenerateGoals({ topicSlug: slug, topicLabel: label }),
      title_tl: sanitized.title_tl ?? label,
    });
  }
  return sanitized;
}

/**
 * Sync fallback used when async planner is unavailable (tests that
 * only need authored non-scene banks). Prefer `resolveTutorGoalBank`.
 */
export function resolveTutorGoalBankSync(opts: {
  topicId: string;
}): ConvoGoalBank | null {
  if (opts.topicId === 'day-1') {
    return sanitizeBankForTutor(loadGoalsForDay(1));
  }
  const authored = loadAuthoredTopicBank(opts.topicId);
  if (authored && !isSceneScriptBank(authored)) {
    return sanitizeBankForTutor(authored);
  }
  try {
    return sanitizeBankForTutor(loadGoalsForTopic(opts.topicId));
  } catch {
    return null;
  }
}

/** Test-only: directions stub with à direita / à esquerda first. */
export function stubDirectionsFirstGoals(input: {
  topicSlug: string;
  topicLabel: string;
}): ConvoGoal[] {
  const slug = input.topicSlug || 'direcoes';
  const dirs: ConvoGoal[] = [
    {
      id: `${slug}.direita`,
      intent_eg: 'يقول إن الحاجة على اليمين',
      intent_en: 'say it is on the right',
      examples_tl: ['à direita', 'É à direita.'],
      keywords: ['direita'],
      ask_tl: 'O café é à direita ou à esquerda?',
      ask_ar: 'المقهى يمين ولا شمال؟',
      help: {
        frame_tl: 'É à ___.',
        eg: 'على اليمين',
        chips: ['à direita', 'É à direita.'],
      },
      teach: {
        tl: 'à direita 👉',
        ar: 'على اليمين',
        meaning_eg: 'à direita = على اليمين',
      },
    },
    {
      id: `${slug}.esquerda`,
      intent_eg: 'يقول إن الحاجة على الشمال',
      intent_en: 'say it is on the left',
      examples_tl: ['à esquerda', 'É à esquerda.'],
      keywords: ['esquerda'],
      ask_tl: 'A farmácia é à esquerda?',
      ask_ar: 'الصيدلية على الشمال؟',
      help: {
        frame_tl: 'É à ___.',
        eg: 'على الشمال',
        chips: ['à esquerda', 'É à esquerda.'],
      },
      teach: {
        tl: 'à esquerda 👉',
        ar: 'على الشمال',
        meaning_eg: 'à esquerda = على الشمال',
      },
    },
  ];
  const rest = stubGenerateGoals(input).slice(0, 3).map((g, i) => ({
    ...g,
    id: `${slug}.extra${i + 1}`,
  }));
  return [...dirs, ...rest];
}
