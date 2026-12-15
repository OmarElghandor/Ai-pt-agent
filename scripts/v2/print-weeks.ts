/**
 * Print curriculum weeks from the day plan (23-weekly-home W1).
 * Usage: npx tsx scripts/v2/print-weeks.ts
 */
import { loadPlan } from '@/lib/v2/generation/lesson/plan';
import { weeksFromPlan } from '@/lib/v2/progress/weeks';
import { loadStudyOrder } from '@/lib/v2/progress/studyOrder';
import { resetDaySpecCache } from '@/lib/v2/generation/lesson/daySpec';

function main() {
  resetDaySpecCache();
  const plan = loadPlan();
  const order = loadStudyOrder();
  const weeks = weeksFromPlan(
    plan.days.map((d) => ({
      day: d.day,
      seq: d.seq,
      week: d.week,
      is_story: !!d.is_story,
      is_light: !!d.is_light,
      is_test: !!d.is_test,
    })),
  );
  console.log(
    JSON.stringify(
      {
        target_lang: plan.target_lang,
        plan_days: plan.days.length,
        seq_span: {
          first: order.days[0],
          last: order.days[order.days.length - 1],
        },
        weeks: weeks.map((w) => ({
          number: w.number,
          first_seq: w.first_seq,
          last_seq: w.last_seq,
          length: w.length,
          lesson_count: w.lesson_count,
          lesson_days: w.lesson_days,
          story_day: w.story_day,
          light_day: w.light_day,
          days: w.days,
          seqs: w.seqs,
        })),
      },
      null,
      2,
    ),
  );
}

main();
