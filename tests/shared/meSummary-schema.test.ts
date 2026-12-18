import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MeSummarySchema } from '../../packages/shared/src/api/meSummary.ts';

describe('MeSummarySchema', () => {
  it('accepts a seeded summary shape', () => {
    const sample = {
      name: 'Omar',
      gender: 'm',
      onboarded: true,
      target_lang: 'pt-PT',
      current_day: 3,
      current_day_title_ar: 'عنوان',
      current_day_title_tl: 'Título',
      bakra: false,
      completed_days: 2,
      current_day_steps: null,
      streak: {
        current: 1,
        best: 2,
        today_counts: true,
        grace_left: 0,
        grace_line: null,
      },
      levels: { understood: 1, said: 0 },
      deck: { left: 3, total: 10, done: false },
      daily_review: {
        morning_done: false,
        evening_done: false,
        morning_count: 5,
        evening_count: 5,
        both_done: false,
      },
      review: null,
      mastery: {
        mastered_words: 0,
        mastered_phrases: 0,
        recalled: 0,
        reviewing: 0,
        mastered_today: 0,
        line_eg: '',
      },
      weak_spots: [],
      last_conversation: null,
      suggestion: null,
      weeks: { current_week: 1 },
      extra_field_ok: true,
    };
    const parsed = MeSummarySchema.safeParse(sample);
    assert.equal(parsed.success, true);
  });

  it('rejects missing required name', () => {
    const parsed = MeSummarySchema.safeParse({
      gender: null,
      onboarded: false,
    });
    assert.equal(parsed.success, false);
  });
});
