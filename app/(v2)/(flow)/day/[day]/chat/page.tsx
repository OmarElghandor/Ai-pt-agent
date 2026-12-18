import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LessonChatSession } from '@/components/v2/lesson-chat/LessonChatSession';
import { LessonProgressBootstrap } from '@/components/v2/player/LessonProgressBootstrap';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { loadLessonPlay } from '@/lib/v2/apiLoaders/lessonPlay';
import { mongoConfigured } from '@/lib/mongo';

export default async function LessonChatPage({
  params,
}: {
  params: Promise<{ day: string }>;
}) {
  const { day: raw } = await params;
  const day = Number(raw);
  if (!Number.isInteger(day) || day < 1) notFound();
  if (!mongoConfigured()) {
    return (
      <main className="px-4 py-8">
        <p className="font-[family-name:var(--font-v2-arabic)]">
          الدرس مش متاح دلوقتي.
        </p>
      </main>
    );
  }

  const user = await getCurrentV2User();
  const payload = await loadLessonPlay({ day, user });
  if (!payload) {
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

  const built = payload.steps;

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
        pack={payload.pack as never}
        story={payload.story as never}
        chatScript={payload.chat_script as never}
        initialResume={payload.resume}
        learnerName={payload.learner_name}
      />
    </div>
  );
}
