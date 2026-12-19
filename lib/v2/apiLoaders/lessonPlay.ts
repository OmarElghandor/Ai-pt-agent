import {
  getLatestLessonPack,
  getPublishedLesson,
} from '@/lib/v2/content/getPublishedLesson';
import { getStoryById } from '@/lib/v2/generation/lesson/storySave';
import {
  rehydrateLessonImages,
  rehydrateStoryImages,
} from '@/lib/v2/images/rehydrate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { buildDaySteps } from '@/lib/v2/progress/daySteps';
import { createMongoProgressStore } from '@/lib/v2/progress/events';
import type { V2User } from '@/lib/v2/auth/types';
import { buildLessonChatTurns } from '@/lib/v2/lessonChat/buildTurns';
import type { LessonChatTurn } from '@/lib/v2/lessonChat/types';
import type { LessonPack } from '@/lib/v2/content/lesson';
import type { StoryDoc } from '@/lib/v2/content/story';
import {
  buildFormMap,
  normalizePageForPlayer,
  verbIdsForPages,
  type FormView,
} from '@/lib/v2/render/forms';

export type LessonPlayResume = {
  step_id: string;
  item_index?: number;
  turn_index?: number;
};

export type LessonPlayPayload = {
  day: number;
  target_lang: string;
  version: number;
  status: string;
  pack: unknown;
  story: unknown | null;
  chat_script: Record<string, unknown> | null;
  resume: LessonPlayResume | null;
  steps: Awaited<ReturnType<typeof buildDaySteps>>;
  learner_name: string | null;
  /** Pre-built chat turns so mobile does not re-run vocab-flow builders. */
  turns: LessonChatTurn[];
  chat_steps: Array<{ id: string; title: string }>;
  /** Resolved conjugation forms for verb refs on the lesson pages. */
  forms: Record<string, FormView>;
};

/**
 * Single loader for lesson chat/pages player (web + mobile).
 * Used by GET /api/v2/lessons/[day]/play and the day chat/pages.
 */
export async function loadLessonPlay(opts: {
  day: number;
  user: V2User | null;
}): Promise<LessonPlayPayload | null> {
  const { day, user } = opts;
  if (!Number.isInteger(day) || day < 1) return null;

  const published =
    (await getPublishedLesson(day)) ?? (await getLatestLessonPack(day));
  if (!published) return null;

  const pack = await rehydrateLessonImages({
    day: published.day,
    targetLang: published.target_lang,
    version: published.version,
    pack: published.pack,
  });

  const storyId = pack.lesson.story_id ?? null;
  const rawStory = storyId ? await getStoryById(storyId) : null;
  const story = rawStory ? await rehydrateStoryImages(rawStory) : null;

  const steps = await buildDaySteps({ day });

  let resume: LessonPlayResume | null = null;
  const learnerName = user
    ? user.name?.trim() || user.username || null
    : null;

  if (user?.id && mongoConfigured()) {
    await connectMongo();
    const store = createMongoProgressStore();
    const progress = await store.getLesson(
      user.id,
      published.target_lang || 'pt-PT',
      day,
    );
    if (progress?.resume?.step_id) {
      resume = {
        step_id: progress.resume.step_id,
        item_index: progress.resume.item_index,
        turn_index: progress.resume.turn_index,
      };
    }
  }

  const chatScript =
    ((pack as { chat_script?: Record<string, unknown> }).chat_script as
      | Record<string, unknown>
      | undefined) ?? null;

  const storyDoc = story as StoryDoc | null;
  const storyLines = (storyDoc?.lines ?? []).map((l, index) => ({
    index,
    speaker: l.speaker,
    tl: l.tl,
    ids: l.ids ?? undefined,
    ar: l.ar ?? undefined,
  }));

  let turns: LessonChatTurn[] = [];
  let chatSteps: Array<{ id: string; title: string }> = [];
  try {
    const built = buildLessonChatTurns({
      pack: pack as LessonPack,
      chatScript: chatScript as never,
      storyLines,
      cast: storyDoc?.cast?.map((c) => ({ id: c.id, name: c.name })) ?? [],
      day,
      seed: day,
    });
    turns = built.turns;
    chatSteps = built.steps;
  } catch (err) {
    console.error('[loadLessonPlay] buildLessonChatTurns failed', err);
  }

  const pages = ((pack as LessonPack).pages ?? []).map(normalizePageForPlayer);
  const forms = buildFormMap(verbIdsForPages(pages));

  return {
    day: published.day,
    target_lang: published.target_lang,
    version: published.version,
    status: published.status,
    pack,
    story,
    chat_script: chatScript,
    resume,
    steps,
    learner_name: learnerName,
    turns,
    chat_steps: chatSteps,
    forms,
  };
}
