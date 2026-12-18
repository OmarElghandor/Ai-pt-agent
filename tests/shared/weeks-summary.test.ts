import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DailyReviewHomeSchema,
  WeeksSummaryBlockSchema,
} from '../../packages/shared/src/api/weeksSummary.ts';

describe('MB5 · weeks + daily-review schemas', () => {
  it('parses a minimal weeks block', () => {
    const parsed = WeeksSummaryBlockSchema.safeParse({
      current_week: {
        number: 1,
        first: 1,
        last: 7,
        first_seq: 1,
        last_seq: 7,
        length: 7,
        lesson_count: 6,
        story_day: 7,
        light_day: 7,
      },
      weeks: [
        {
          number: 1,
          first: 1,
          last: 7,
          first_seq: 1,
          last_seq: 7,
          length: 7,
          lesson_count: 6,
          lesson_days: [1, 2, 3, 4, 5, 6],
          story_day: 7,
          light_day: 7,
          total: 40,
          studied: 10,
          mastered: 2,
          has_verbs: true,
          days: [
            {
              day: 1,
              seq: 1,
              status: 'open',
              deck_id: 'day:1',
              deck_total: 8,
              deck_studied: 2,
              deck_mastered: 0,
              title_tl: 'Olá',
              title_ar: 'أهلاً',
              image_key: 'x',
              is_story: false,
              is_light: false,
            },
          ],
        },
      ],
      next_week: null,
      week_review: {
        status: 'locked',
        week: 1,
        opens_after_day: 6,
        opens_after_seq: 6,
        rounds_done: 0,
        rounds_total: 3,
        done_at: null,
      },
    });
    assert.equal(parsed.success, true);
  });

  it('parses daily review home card', () => {
    const parsed = DailyReviewHomeSchema.safeParse({
      title: 'مراجعة النهارده',
      morning: {
        slot: 'morning',
        status: 'ready',
        count: 8,
        minutes: 4,
        unlock_hour: null,
        label: 'الصبح',
      },
      evening: {
        slot: 'evening',
        status: 'locked',
        count: 7,
        minutes: 4,
        unlock_hour: 18,
        label: 'الليل',
      },
      work_row: null,
      quiet_line: '',
      both_done: false,
      both_done_line: null,
      next_line: null,
      streak_extra_mark: false,
      evening_notification: null,
      level_label: 'عادي',
    });
    assert.equal(parsed.success, true);
  });
});
