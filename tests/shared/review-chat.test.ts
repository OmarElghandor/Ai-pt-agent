import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyReviewEmpty,
  composerForType,
  deriveThread,
  gradeClosed,
  gradeOpenLocal,
  optionsFromQuestion,
  reviewEmptyCopyEg,
  reviewEmptyCopyKeys,
  type ReviewSession,
  type ReviewStep,
} from '../../packages/shared/src/index.ts';
import { TRANSLATIONS } from '../../packages/shared/src/i18n/catalog.ts';

function step(round: number, id: string): ReviewStep {
  return {
    lesson_day: 1,
    pairs: [{ item_id: id, skill: 'listening' }],
    round,
    question: {
      type: 'listen_meaning',
      id,
      options: ['a', 'b', 'c'],
      answer: 0,
      accepted: ['a'],
    },
  };
}

const session: ReviewSession = {
  local_date: '2026-11-25',
  budget_minutes: 14,
  window: [{ day: 1, position: 1 }],
  steps: [
    step(1, 'r1.a'),
    step(1, 'r1.b'),
    step(2, 'r2.a'),
    step(2, 'r2.b'),
  ],
  rounds_total: 2,
  rounds_done: 0,
  status: 'open',
  resume: { round: 1, step: 0 },
};

describe('shared review-chat · deriveThread', () => {
  it('emits round_end when showRoundEnd on the last step of the round', () => {
    const { messages } = deriveThread({
      session,
      currentStep: 1,
      expandedRounds: new Set(),
      localByStep: new Map(),
      learnerName: 'Omar',
      showRoundEnd: true,
    });
    assert.ok(messages.some((m) => m.kind === 'round_end'));
    assert.ok(messages.some((m) => m.kind === 'opening'));
  });

  it('collapses a finished past round until expanded', () => {
    const { messages } = deriveThread({
      session,
      currentStep: 2,
      expandedRounds: new Set(),
      localByStep: new Map(),
      learnerName: 'Omar',
    });
    assert.ok(messages.some((m) => m.kind === 'round_collapsed'));
  });
});

describe('shared review-chat · empty copy', () => {
  it('first-lesson empty copy matches live web', () => {
    const reason = classifyReviewEmpty({
      currentDay: 1,
      completedDaysAll: [],
      windowLength: 0,
    });
    const copy = reviewEmptyCopyEg(reason, { completedDays: [], currentDay: 1 });
    assert.equal(copy.title, 'خلّص أول درس ونبدأ نراجع سوا');
    assert.equal(copy.ctaDay, 1);
    const keys = reviewEmptyCopyKeys(reason, {
      completedDays: [],
      currentDay: 1,
    });
    assert.equal(keys.titleKey, 'practice.emptyTitle');
  });

  it('gap empty copy names the missing day', () => {
    const copy = reviewEmptyCopyEg('no_completed_before_current', {
      completedDays: [2, 3],
      currentDay: 1,
    });
    assert.equal(copy.title, 'خلّص يوم 1 كمان');
  });
});

describe('shared review-chat · grade and i18n', () => {
  it('grades closed options by index', () => {
    const q = {
      type: 'listen_meaning',
      options: ['olá', 'tchau'],
      answer: 0,
      accepted: ['olá'],
    };
    assert.equal(gradeClosed(q, 0).correct, true);
    assert.equal(gradeClosed(q, 1).correct, false);
    assert.equal(optionsFromQuestion(q)[0]?.id, '0');
    assert.equal(composerForType('listen_meaning'), 'choice');
  });

  it('treats accent-only open answers as accent_ok', () => {
    const graded = gradeOpenLocal(
      { type: 'dictation', accepted: ['olá'] },
      'ola',
    );
    assert.equal(graded.verdict, 'accent_ok');
  });

  it('has the live review chrome keys in ar-EG and en', () => {
    const keys = [
      'reviewTitle',
      'loadingWeek',
      'loadErrorNow',
      'back',
      'weekLocked',
      'emptyTitle',
      'goLesson',
      'confirm',
      'hintLink',
      'cantSpeak',
      'roundStop',
      'sessionEndTitle',
      'backPath',
    ] as const;
    for (const key of keys) {
      assert.equal(typeof TRANSLATIONS['ar-EG'].practice[key], 'string');
      assert.equal(typeof TRANSLATIONS.en.practice[key], 'string');
    }
    assert.equal(
      TRANSLATIONS['ar-EG'].practice.emptyTitle,
      'خلّص أول درس ونبدأ نراجع سوا',
    );
    assert.equal(TRANSLATIONS['ar-EG'].practice.goLesson, 'روح للدرس');
  });
});
