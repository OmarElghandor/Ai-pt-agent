import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resetDaySpecCache } from '../lib/v2/generation/lesson/daySpec';
import {
  isRestDay,
  loadStudyOrder,
} from '../lib/v2/progress/studyOrder';

describe('rest day · streak rule (23 §2)', () => {
  resetDaySpecCache();
  const order = loadStudyOrder();

  it('story days and light day 221 are rest days', () => {
    assert.equal(isRestDay(order, 7), true);
    assert.equal(isRestDay(order, 29), true);
    assert.equal(isRestDay(order, 221), true);
    assert.equal(isRestDay(order, 6), false);
    assert.equal(isRestDay(order, 28), false);
  });
});
