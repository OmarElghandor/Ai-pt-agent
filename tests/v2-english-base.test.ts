import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allocateUniqueConcept,
  assertEnglishBaseReady,
  backfillEnglishBaseItems,
  englishBaseFromSource,
  slugifyEnglishConcept,
} from '../lib/v2/englishBase';
import {
  importVocabLevel,
  validateVocabItem,
  type VocabGroupsJson,
  type VocabJsonItem,
} from '../lib/v2/decks/importVocabLevels';

function miniItem(overrides?: Partial<VocabJsonItem>): VocabJsonItem {
  return {
    id: 'pt.test',
    deck: 'a1.g01.d1',
    tl: 'teste',
    pos: 'noun',
    gender: 'm',
    priority: 'useful',
    target: 'understand',
    meaning: { ar: 'اختبار', en: 'test' },
    example: {
      tl: 'É um teste.',
      highlight: 'teste',
      grammar: null,
      meaning: { ar: 'إنه اختبار.', en: 'It is a test.' },
      image: { scene: 'a quiz paper' },
    },
    ...overrides,
  };
}

describe('X0 · English base', () => {
  it('slugifies English meanings into concept ids', () => {
    assert.equal(slugifyEnglishConcept('Good morning'), 'good-morning');
    assert.equal(slugifyEnglishConcept('to catch transport'), 'to-catch-transport');
  });

  it('allocates unique concepts for the same English text', () => {
    const used = new Set<string>();
    const a = allocateUniqueConcept('bed', used);
    const b = allocateUniqueConcept('bed', used);
    assert.notEqual(a, b);
    assert.equal(a, 'bed');
    assert.equal(b, 'bed-2');
  });

  it('import vocab rejects missing meaning.en', () => {
    assert.throws(
      () =>
        validateVocabItem(
          miniItem({
            meaning: { ar: 'بدون إنجليزي' },
          }),
        ),
      /missing English base/,
    );
  });

  it('stores approved en_status and pivot on import', async () => {
    const item = miniItem();
    const json: VocabGroupsJson = {
      schema: 'az-talkie.vocab-groups/1',
      target_lang: 'pt-PT',
      level: 'A1',
      groups: [
        {
          id: 'a1.g01',
          order: 1,
          slug: 't',
          title: { ar: 't', en: 't' },
          decks: [
            {
              id: 'a1.g01.d1',
              order: 1,
              title: { ar: 'd', en: 'd' },
              item_ids: ['pt.test'],
            },
          ],
          items: [item],
        },
      ],
    };
    const pool = new Map<string, import('../lib/v2/decks/types').CustomItemFields>();
    const memoryDecks = new Map();
    await importVocabLevel(json, {
      memoryPool: pool,
      memoryDecks,
      known: new Map(),
    });
    const row = [...pool.values()][0] as {
      pivot?: { word: string };
      en_status?: string;
      concept?: string;
    };
    assert.equal(row.en_status, 'approved');
    assert.equal(row.pivot?.word, 'test');
    assert.ok(row.concept);
  });

  it('backfill skips model when meaning.en exists', async () => {
    let calls = 0;
    const res = await backfillEnglishBaseItems({
      items: [
        {
          id: 'ugc.x',
          tl: 'a',
          ar: 'ب',
          meaning: { en: 'already' },
        },
      ],
      used_concepts: new Set(),
      model: async () => {
        calls += 1;
        return { meaning_en: 'x', example_en: 'y' };
      },
    });
    assert.equal(calls, 0);
    assert.deepEqual(res.skipped_has_en, ['ugc.x']);
  });

  it('backfill skips approved on re-run', async () => {
    let calls = 0;
    await backfillEnglishBaseItems({
      items: [
        {
          id: 'ugc.y',
          tl: 'a',
          ar: 'ب',
          en_status: 'approved',
        },
      ],
      used_concepts: new Set(),
      model: async () => {
        calls += 1;
        return { meaning_en: 'x', example_en: 'y' };
      },
    });
    assert.equal(calls, 0);
  });

  it('assertEnglishBaseReady names the item', () => {
    assert.throws(
      () =>
        assertEnglishBaseReady({
          item_id: 'pt.bad',
          meaning: { ar: 'x' },
          example_meaning: { en: 'ok' },
        }),
      /pt\.bad/,
    );
  });

  it('englishBaseFromSource uses file concept when provided', () => {
    const used = new Set<string>();
    const row = englishBaseFromSource({
      item_id: 'pt.x',
      meaning: { en: 'bed', ar: 'سرير' },
      example_meaning: { en: 'The bed is soft.' },
      concept_from_file: 'bed',
      used_concepts: used,
    });
    assert.equal(row.concept, 'bed');
  });
});