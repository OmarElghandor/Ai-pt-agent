import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SPEECH_PASS_SCORE,
  ReviewTodayResponseSchema,
  composerForType,
  isSpeakingType,
  isSpeechPassVerdict,
} from '../../packages/shared/src/index.ts';

describe('practice composer', () => {
  it('maps speaking types to mic', () => {
    assert.equal(composerForType('say_it'), 'mic');
    assert.equal(composerForType('reply_speak'), 'mic');
    assert.equal(composerForType('read_aloud'), 'mic');
    assert.ok(isSpeakingType('say_it'));
    assert.ok(!isSpeakingType('translate_write'));
  });

  it('treats ≥80 bands as pass without exposing the number', () => {
    assert.equal(SPEECH_PASS_SCORE, 80);
    assert.ok(isSpeechPassVerdict('correct'));
    assert.ok(isSpeechPassVerdict('correct_fixed'));
    assert.ok(isSpeechPassVerdict('fits_context'));
    assert.ok(!isSpeechPassVerdict('wrong'));
    assert.ok(!isSpeechPassVerdict('unclear'));
  });
});

describe('ReviewTodayResponseSchema', () => {
  it('parses a session with a speaking step', () => {
    const parsed = ReviewTodayResponseSchema.safeParse({
      local_date: '2026-12-18',
      budget_minutes: 14,
      window: [{ day: 2, position: 1 }],
      steps: [
        {
          lesson_day: 2,
          pairs: [{ item_id: 'p.ola', skill: 'speaking' }],
          round: 1,
          question: {
            id: 'q1',
            type: 'say_it',
            skill: 'speaking',
            prompt_eg: 'قول: Olá',
            accepted: ['Olá'],
          },
        },
      ],
      rounds_total: 1,
      rounds_done: 0,
      status: 'open',
      resume: { round: 1, step: 0 },
      current_day: 3,
    });
    assert.ok(parsed.success);
    assert.equal(parsed.data.steps[0]?.question?.type, 'say_it');
  });

  it('parses empty shell', () => {
    const parsed = ReviewTodayResponseSchema.safeParse({
      local_date: '2026-12-18',
      empty: true,
      empty_reason: 'current_day_is_1',
      steps: [],
      window: [],
      status: 'open',
      current_day: 1,
    });
    assert.ok(parsed.success);
    assert.equal(parsed.data.empty_reason, 'current_day_is_1');
  });
});
