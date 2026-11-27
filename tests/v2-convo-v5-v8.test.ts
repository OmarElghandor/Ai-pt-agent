import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkReplyLevel,
  isGlossedInEg,
  resetLevelGuardCaches,
} from '@/lib/v2/convo/guard/levelGuard';

describe('conversations v5 V8 · soft level guard', () => {
  it('one glossed outside word passes in free mode', () => {
    resetLevelGuardCaches();
    // Use a made-up rare word unlikely to be in day-1 core items.
    const rare = 'helicóptero';
    assert.equal(
      isGlossedInEg(rare, `الكلمة دي helicóptero معناها طيارة`),
      true,
    );
    const r = checkReplyLevel({
      text: `Viste o helicóptero?`,
      level: 1,
      mode: 'free',
      egText: `شفت الـ helicóptero؟ معناها طيارة كبيرة`,
      extraAllowed: [],
    });
    assert.equal(r.ok, true);
  });

  it('4 unglossed outside words → not ok (one regen trigger)', () => {
    resetLevelGuardCaches();
    const r = checkReplyLevel({
      text: 'O submarino nuclear atravessou o arquipélago vulcânico ontem.',
      level: 1,
      mode: 'free',
      egText: 'تمام، فهمت.',
      extraAllowed: [],
    });
    assert.ok(r.offLevel.length > 3, `off=${r.offLevel.join(',')}`);
    assert.equal(r.ok, false);
  });

  it('scene mode still fails at >2 off-level words', () => {
    resetLevelGuardCaches();
    const r = checkReplyLevel({
      text: 'O submarino nuclear atravessou o arquipélago.',
      level: 1,
      mode: 'scene',
      extraAllowed: [],
    });
    assert.ok(r.offLevel.length > 2);
    assert.equal(r.ok, false);
  });
});
