import { PathRoadmap } from '@/components/v2/path/PathRoadmap';
import { HomeSummaryHeader } from '@/components/v2/home/HomeSummaryHeader';
import { DailyReviewCard } from '@/components/v2/home/DailyReviewCard';
import { WeekMissions } from '@/components/v2/home/WeekMissions';
import { InstallAppButton } from '@/components/v2/pwa/InstallAppButton';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { buildPathPayload, buildWeekPathPayload, weekDays } from '@/lib/v2/path';
import {
  mergeLearnerPath,
  resolveLearnerCurrentDay,
  type LearnerPathDay,
} from '@/lib/v2/progress/learnerPath';
import { getImageByKey } from '@/lib/v2/images';
import { storySceneKey } from '@/lib/v2/images/keys';
import { buildMeSummary } from '@/lib/v2/progress/summary';
import type { WeeksSummaryBlock } from '@/lib/v2/progress/weekCounts';

export default async function PathPage() {
  const { days } = await buildPathPayload();
  const user = await getCurrentV2User();

  let learnerDays: LearnerPathDay[] = days.map((d) => ({
    ...d,
    learner_status: (d.day === 1 && d.href ? 'available' : 'locked') as
      | 'locked'
      | 'scheduled'
      | 'available'
      | 'in_progress'
      | 'completed',
    opens_on: null as string | null,
    practised: false,
    bakra: false,
    steps_done: null as number | null,
    steps_total: null as number | null,
  }));

  let deckLeft: number | null = null;
  let deckTotal: number | null = null;
  let currentDaySteps = null as Awaited<
    ReturnType<typeof buildMeSummary>
  >['current_day_steps'];
  let suggestion = null as Awaited<
    ReturnType<typeof buildMeSummary>
  >['suggestion'];
  let masteryLine: string | null = null;
  let weeksBlock: WeeksSummaryBlock | null = null;

  if (user && mongoConfigured()) {
    await connectMongo();
    learnerDays = await mergeLearnerPath({
      userId: user.id,
      timezone: user.timezone,
      days,
    });
    try {
      const summary = await buildMeSummary(user);
      deckLeft = summary.deck.left;
      deckTotal = summary.deck.total;
      currentDaySteps = summary.current_day_steps;
      suggestion = summary.suggestion;
      masteryLine = summary.mastery.line_eg;
      weeksBlock = summary.weeks;
    } catch {
      /* path stays usable without deck counts */
    }
  }

  const currentDay = resolveLearnerCurrentDay(learnerDays);
  const weekFromLearner = currentDay
    ? learnerDays.find((d) => d.day === currentDay)?.week
    : undefined;
  const weekNum = weekFromLearner ?? buildWeekPathPayload(days).week;
  const weekRows = weekDays(learnerDays, weekNum);

  let coverUrl: string | null = null;
  if (currentDay && mongoConfigured()) {
    try {
      const img = await getImageByKey(storySceneKey(currentDay));
      if (img?.status === 'ready' && img.url) coverUrl = img.url;
    } catch {
      /* mint gradient placeholder */
    }
  }

  if (!weekRows.length) {
    return (
      <main className="relative -mt-4 flex min-w-0 w-full flex-col gap-3">
        {user ? (
          <HomeSummaryHeader
            name={user.name}
            image={user.image}
            initialStreak={user.streak?.current ?? 0}
          />
        ) : null}
        <InstallAppButton />
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-primary">
          المسار
        </h1>
        <p className="rounded-v2-card bg-v2-card px-4 py-6 font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted shadow-[var(--shadow-v2-soft)]">
          مفيش دروس في قاعدة البيانات لسه. الأيام بتفتح لما يبقى في درس محفوظ.
        </p>
      </main>
    );
  }

  return (
    <main className="relative -mt-4 flex min-w-0 w-full flex-col gap-3">
      {user ? (
        <HomeSummaryHeader
          name={user.name}
          image={user.image}
          initialStreak={user.streak?.current ?? 0}
        />
      ) : null}
      <InstallAppButton />
      {user ? <DailyReviewCard /> : null}
      {user && weeksBlock ? (
        <WeekMissions
          weeks={weeksBlock}
          currentDay={currentDay}
          currentDaySteps={currentDaySteps}
          currentDaySeq={
            currentDay != null
              ? (learnerDays.find((d) => d.day === currentDay)?.seq ??
                currentDay)
              : null
          }
        />
      ) : null}
      <PathRoadmap
        week={weekNum}
        days={weekRows}
        allDays={learnerDays}
        currentDay={currentDay}
        coverUrl={coverUrl}
        deckLeft={deckLeft}
        deckTotal={deckTotal}
        currentDaySteps={currentDaySteps}
        suggestion={suggestion}
        masteryLine={masteryLine}
        hideCoachDailyReview={Boolean(weeksBlock?.replaces_daily)}
        weekReviewHref={
          weeksBlock?.current_week
            ? `/review?week=${weeksBlock.current_week.number}`
            : null
        }
      />
    </main>
  );
}
