/**
 * 24-srs-counts-audit §3 — stage / scheduling rules after R1.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyCardRating,
  applyKnow,
  applyStageEvidence,
  createItemState,
  tryGraduate,
  type ItemState,
} from '../lib/v2/progress';

const CORE = new Set(['lesson.word.hello']);
const LEVEL_ID = 'vocab.levels.food.apple';
const LESSON_ID = 'lesson.word.hello';

function fresh(itemId: string): ItemState {
  return createItemState({
    user_id: 'u1',
    item_id: itemId,
    introducedDay: 1,
  });
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function rateEasy(
  state: ItemState,
  localDate: string,
  opts: { deckOnly: boolean },
): ItemState {
  const now = new Date(`${localDate}T12:00:00Z`);
  let next = { ...state, card: applyCardRating(state.card, 'easy', now) };
  next = tryGraduate(next, { deckOnly: opts.deckOnly, coreLessonIds: CORE });
  next = applyStageEvidence(next, {
    kind: 'recognition',
    localDate,
    correct: true,
    firstTry: true,
    fromCard: true,
    hint: false,
    deckOnly: opts.deckOnly,
  });
  return next;
}

function studied(stage: number): boolean {
  return stage >= 2;
}

function learnedProduce(stage: number): boolean {
  return stage >= 4;
}

function learnedUnderstand(
  stage: number,
  stageAt: string | null,
  today: string,
): boolean {
  if (stage < 2 || !stageAt) return false;
  const a = Date.parse(`${stageAt}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Math.floor((b - a) / 86_400_000) >= 21;
}

describe('v2 srs counts R1 · 24 §3', () => {
  it('new level card «سهل» today → not studied, not learned', () => {
    let s = fresh(LEVEL_ID);
    s = rateEasy(s, '2026-12-01', { deckOnly: true });
    assert.equal(s.stage, 1);
    assert.equal(s.stage_at, '2026-12-01');
    assert.equal(studied(s.stage!), false);
    assert.equal(learnedProduce(s.stage!), false);
  });

  it('same level card «سهل» again tomorrow → studied, not learned', () => {
    let s = fresh(LEVEL_ID);
    s = rateEasy(s, '2026-12-01', { deckOnly: true });
    s = rateEasy(s, '2026-12-02', { deckOnly: true });
    assert.equal(s.stage, 2);
    assert.equal(studied(s.stage!), true);
    assert.equal(learnedProduce(s.stage!), false);
  });

  it('level card easy across days until interval ≥ 21 → studied + learned', () => {
    let s = fresh(LEVEL_ID);
    let day = '2026-12-01';
    for (let i = 0; i < 5; i++) {
      s = rateEasy(s, day, { deckOnly: true });
      day = addDays(day, 1);
    }
    assert.ok(s.card.interval >= 21, `interval ${s.card.interval}`);
    assert.equal(s.stage, 4);
    assert.equal(studied(s.stage!), true);
    assert.equal(learnedProduce(s.stage!), true);
    assert.equal(s.card.masteryLevel, 'mastered');
  });

  it('lesson word seen + card «سهل» same day → not studied', () => {
    let s = fresh(LESSON_ID);
    s = applyStageEvidence(s, {
      kind: 'seen',
      localDate: '2026-12-01',
    });
    assert.equal(s.stage, 1);
    assert.equal(s.stage_at, '2026-12-01');
    s = rateEasy(s, '2026-12-01', { deckOnly: false });
    assert.equal(s.stage, 1);
    assert.equal(studied(s.stage!), false);
    assert.equal(learnedProduce(s.stage!), false);
  });

  it('lesson word: card next day + writing two days later → studied stage 3, not learned', () => {
    let s = fresh(LESSON_ID);
    s = applyStageEvidence(s, { kind: 'seen', localDate: '2026-12-01' });
    s = rateEasy(s, '2026-12-02', { deckOnly: false });
    assert.equal(s.stage, 2);
    s = applyStageEvidence(s, {
      kind: 'production',
      localDate: '2026-12-04',
      correct: true,
      firstTry: true,
      situationId: 'day:3',
      deckOnly: false,
    });
    assert.equal(s.stage, 3);
    assert.equal(studied(s.stage!), true);
    assert.equal(learnedProduce(s.stage!), false);
  });

  it('lesson word: interval ≥ 21 + 2 situations → studied + learned', () => {
    let s = fresh(LESSON_ID);
    s = applyStageEvidence(s, { kind: 'seen', localDate: '2026-11-01' });
    s = rateEasy(s, '2026-11-02', { deckOnly: false });
    s = applyStageEvidence(s, {
      kind: 'production',
      localDate: '2026-11-03',
      correct: true,
      firstTry: true,
      situationId: 'day:2',
      deckOnly: false,
    });
    s = {
      ...s,
      card: { ...s.card, interval: 21 },
    };
    s = applyStageEvidence(s, {
      kind: 'production',
      localDate: '2026-11-10',
      correct: true,
      firstTry: true,
      situationId: 'day:5',
      deckOnly: false,
    });
    s = tryGraduate(s, { deckOnly: false });
    assert.equal(s.stage, 4);
    assert.equal(s.card.masteryLevel, 'mastered');
    assert.equal(studied(s.stage!), true);
    assert.equal(learnedProduce(s.stage!), true);
  });

  it('«عارفها» on a new card → studied (stage 3), not learned', () => {
    let s = fresh(LEVEL_ID);
    const now = new Date('2026-12-01T12:00:00Z');
    s = applyKnow(s, now, '2026-12-01');
    assert.equal(s.stage, 3);
    assert.equal(s.card.masteryLevel, 'mastered');
    assert.equal(studied(s.stage!), true);
    assert.equal(learnedProduce(s.stage!), false);
  });

  it('understand item at stage 2 for 21 days → studied + learned', () => {
    let s = fresh(LESSON_ID);
    s = applyStageEvidence(s, { kind: 'seen', localDate: '2026-11-01' });
    s = rateEasy(s, '2026-11-02', { deckOnly: false });
    assert.equal(s.stage, 2);
    assert.equal(s.stage_at, '2026-11-02');
    assert.equal(studied(s.stage!), true);
    assert.equal(
      learnedUnderstand(s.stage!, s.stage_at, '2026-11-23'),
      true,
    );
  });

  it('«صعب» on a stage 3 item → stays studied (stage 2), not learned', () => {
    let s = stateStage3();
    s = applyStageEvidence(s, {
      kind: 'miss',
      localDate: '2026-12-05',
      fromCard: true,
      deckOnly: true,
    });
    assert.equal(s.stage, 2);
    assert.equal(studied(s.stage!), true);
    assert.equal(learnedProduce(s.stage!), false);
  });

  it('new card: «متوسط» vs «سهل» both due tomorrow (interval 1)', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const hard = applyCardRating(fresh(LEVEL_ID).card, 'hard', now);
    const easy = applyCardRating(fresh(LEVEL_ID).card, 'easy', now);
    assert.equal(hard.interval, 1);
    assert.equal(easy.interval, 1);
    const hardDay = hard.dueAt!.slice(0, 10);
    const easyDay = easy.dueAt!.slice(0, 10);
    assert.equal(hardDay, easyDay);
  });
});

function stateStage3(): ItemState {
  const base = fresh(LEVEL_ID);
  return {
    ...base,
    stage: 3,
    stage_at: '2026-12-04',
    first_recognition_at: '2026-12-02',
    first_recall_at: '2026-12-04',
    card: { ...base.card, interval: 7 },
  };
}
