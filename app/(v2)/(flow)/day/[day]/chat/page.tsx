import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LessonChatSession } from '@/components/v2/lesson-chat/LessonChatSession';
import { LessonProgressBootstrap } from '@/components/v2/player/LessonProgressBootstrap';
import { getCurrentV2User, getCurrentV2UserId } from '@/lib/v2/auth/session';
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

export default async function LessonChatPage({
  params,
}: {
  params: Promise<{ day: string }>;
}) {
  const { day: raw } = await params;
  const day = Number(raw);
  if (!Number.isInteger(day) || day < 1) notFound();

  const published =
    (await getPublishedLesson(day)) ?? (await getLatestLessonPack(day));
  if (!published) {
    return (
      <main className="px-4 py-8">
        <Link href={`/day/${day}`} className="text-sm">
          رجوع
        </Link>
        <p className="mt-4 font-[family-name:var(--font-v2-arabic)]">
          الدرس مش متاح دلوقتي.
        </p>
      </main>
    );
  }

  const pack = await rehydrateLessonImages({
    day: published.day,
    targetLang: published.target_lang,
    version: published.version,
    pack: published.pack,
  });

  const storyId = pack.lesson.story_id ?? null;
  const rawStory = storyId ? await getStoryById(storyId) : null;
  const story = rawStory ? await rehydrateStoryImages(rawStory) : null;

  const built = await buildDaySteps({ day });

  let initialResume: {
    step_id: string;
    item_index?: number;
    turn_index?: number;
  } | null = null;

  let learnerName: string | null = null;
  const user = await getCurrentV2User();
  if (user) {
    learnerName = user.name?.trim() || user.username || null;
  }
  const userId = user?.id ?? (await getCurrentV2UserId());
  if (userId && mongoConfigured()) {
    await connectMongo();
    const store = createMongoProgressStore();
    const progress = await store.getLesson(userId, 'pt-PT', day);
    if (progress?.resume?.step_id) {
      initialResume = {
        step_id: progress.resume.step_id,
        item_index: progress.resume.item_index,
        turn_index: progress.resume.turn_index,
      };
    }
  }

  const chatScript = (pack as { chat_script?: Record<string, unknown> })
    .chat_script;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {built ? (
        <LessonProgressBootstrap
          day={built.day}
          steps={built.openSteps}
          dayQuestionsTotal={built.dayQuestionsTotal}
          lessonVersion={built.lessonVersion ?? undefined}
        />
      ) : null}
      <LessonChatSession
        day={day}
        pack={pack}
        story={story}
        chatScript={chatScript as never}
        initialResume={initialResume}
        learnerName={learnerName}
      />
    </div>
  );
}
