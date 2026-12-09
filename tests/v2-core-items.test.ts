import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateLessonPack, type LessonPack } from '../lib/v2/content';
import { buildLessonBrief } from '../lib/v2/generation/lesson/brief';
import {
  getCoreItemsDay,
  loadCoreItemsFile,
  MAX_CORE_ITEMS_PER_DAY,
  nonVerbCoreIds,
  resetCoreItemsCache,
  validateCoreItemsFile,
} from '../lib/v2/generation/lesson/coreItems';
import { getDaySpec } from '../lib/v2/generation/lesson/daySpec';

describe('core-items file', () => {
  it('loads day 1 and day 3 with stable ids', () => {
    const d1 = getCoreItemsDay(1);
    assert.ok(d1.core_items.some((c) => c.id === 'phrase.hello'));
    assert.deepEqual(d1.recycle_ids, []);
    const d2 = getCoreItemsDay(2);
    assert.ok(d2.core_items.some((c) => c.id === 'phrase.how_are_you'));
    assert.ok(d2.recycle_ids.includes('phrase.hello'));
    const d3 = getCoreItemsDay(3);
    assert.ok(d3.core_items.some((c) => c.id === 'word.coffee'));
  });

  it('story day 7 and A1 test day 56 have no new items', () => {
    assert.equal(getCoreItemsDay(7).core_items.length, 0);
    assert.equal(getCoreItemsDay(56).core_items.length, 0);
    assert.equal(getCoreItemsDay(56).is_test, true);
    assert.equal(buildLessonBrief(getDaySpec('pt-PT', 7)).no_new_items, true);
    assert.equal(buildLessonBrief(getDaySpec('pt-PT', 56)).no_new_items, true);
  });

  it('passes validateCoreItemsFile (unique ids, ≤14/day, plural_tl on article nouns)', () => {
    resetCoreItemsCache();
    const file = loadCoreItemsFile();
    const issues = validateCoreItemsFile(file);
    assert.deepEqual(
      issues,
      [],
      issues.map((i) => `${i.rule}: ${i.message}`).join('\n'),
    );
    for (const d of file.days) {
      assert.ok(
        (d.core_items?.length ?? 0) <= MAX_CORE_ITEMS_PER_DAY,
        `day ${d.day} exceeds cap`,
      );
    }
  });
});

describe('validateLessonPack core + allowed', () => {
  const phrase = {
    type: 'phrase' as const,
    id: 'phrase.hello',
    tl: 'Olá!',
    ar: 'مرحبا',
    context_eg: 'لما تقابل حد',
    cloze: 'Olá',
  };

  it('errors when a core id is missing from the draft', () => {
    const pack = {
      lesson: {
        id: 'd01',
        target_lang: 'pt-PT',
        day: 1,
        kind: 'lesson',
        pages: [],
      },
      items: [],
      pages: [],
      questions: [],
    } as LessonPack;
    const result = validateLessonPack(pack, {
      mode: 'strict',
      coreIds: ['phrase.hello'],
    });
    assert.ok(
      result.issues.some(
        (i) => i.rule === 'core_id_missing' && i.message.includes('phrase.hello'),
      ),
    );
  });

  it('errors when a page refs an id outside core ∪ recycle ∪ KNOWN', () => {
    const pack = {
      lesson: {
        id: 'd01',
        target_lang: 'pt-PT',
        day: 1,
        kind: 'lesson',
        pages: ['p1'],
      },
      items: [
        phrase,
        {
          type: 'phrase',
          id: 'phrase.invented',
          tl: 'X',
          ar: 'س',
          context_eg: 'س',
          cloze: 'X',
          extra: true,
        },
      ],
      pages: [
        {
          id: 'p1',
          preset: 'phrases',
          mode: 'static',
          title: [{ text: 't', lang: 'eg' }],
          blocks: [
            {
              id: 'b1',
              type: 'cards',
              items: ['phrase.invented'],
            },
          ],
        },
      ],
      questions: [],
    } as unknown as LessonPack;
    const result = validateLessonPack(pack, {
      mode: 'strict',
      coreIds: nonVerbCoreIds(getCoreItemsDay(1).core_items).slice(0, 1),
      allowedIds: ['phrase.hello'],
    });
    assert.ok(
      result.issues.some((i) => i.rule === 'ref_not_in_core_recycle_known'),
    );
  });
});
