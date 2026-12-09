import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Item } from '../lib/v2/content/items';
import type { SeedFile } from '../lib/v2/content/conjugations/resolve';
import {
  LEVELS_TAB,
  checkConjugation,
  findExactByTlWithoutBracket,
  importVocabLevel,
  mapVocabPos,
  mapVocabGender,
  stripSenseBracket,
  validateTopicDeckMembership,
  validateVocabItem,
  type VocabGroupsJson,
  type VocabJsonItem,
} from '../lib/v2/decks/importVocabLevels';
import { customItemId } from '../lib/v2/decks/keys';
import type { CustomItemFields } from '../lib/v2/decks/types';

function sampleItem(overrides?: Partial<VocabJsonItem>): VocabJsonItem {
  return {
    id: 'pt.ola',
    deck: 'a1.g01.d1',
    tl: 'olá',
    pos: 'interj',
    gender: null,
    priority: 'essential',
    target: 'produce',
    meaning: { ar: 'مرحبًا', en: 'hello' },
    example: {
      tl: 'Olá, tudo bem?',
      highlight: 'Olá',
      grammar: null,
      meaning: { ar: 'مرحبًا، كيف الحال؟', en: 'Hi, how are you?' },
      image: { scene: 'neighbours greeting' },
    },
    ...overrides,
  };
}

function sampleJson(overrides?: Partial<VocabGroupsJson>): VocabGroupsJson {
  const fazer = sampleItem({
    id: 'pt.fazer',
    deck: 'a1.g01.d1',
    tl: 'fazer',
    pos: 'verb',
    meaning: { ar: 'يعمل', en: 'to do' },
    example: {
      tl: 'Eu faço o trabalho.',
      highlight: 'faço',
      grammar: { tense: 'pres', person: 'eu' },
      meaning: { ar: 'أعمل العمل.', en: 'I do the work.' },
      image: { scene: 'someone working' },
    },
  });
  const peso = sampleItem({
    id: 'pt.peso',
    deck: 'a1.g01.d2',
    tl: 'peso (corpo)',
    pos: 'noun',
    gender: 'm',
    meaning: { ar: 'الوزن', en: 'weight (body)' },
    example: {
      tl: 'O meu peso está bem.',
      highlight: 'peso',
      grammar: null,
      meaning: { ar: 'وزني جيد.', en: 'My weight is fine.' },
      image: { scene: 'scale' },
    },
  });
  const ola = sampleItem();
  return {
    schema: 'az-talkie.vocab-groups/1',
    target_lang: 'pt-PT',
    level: 'A1',
    meaning_langs: ['ar', 'en'],
    codes: {
      tense: { pres: { ar: 'حاضر', en: 'present' } },
      person: { eu: { ar: 'أنا', en: 'I' } },
    },
    image: { style: 'warm storybook', palettes: ['mint'] },
    groups: [
      {
        id: 'a1.g01',
        order: 1,
        slug: 'first-words',
        title: { ar: 'أول كلام', en: 'First words' },
        decks: [
          {
            id: 'a1.g01.d1',
            order: 1,
            title: { ar: 'تحيات', en: 'Greetings' },
            item_count: 2,
            item_ids: ['pt.ola', 'pt.fazer'],
          },
          {
            id: 'a1.g01.d2',
            order: 2,
            title: { ar: 'وزن', en: 'Weight' },
            item_count: 1,
            item_ids: ['pt.peso'],
          },
        ],
        items: [ola, fazer, peso],
      },
    ],
    ...overrides,
  };
}

const emptySeed: SeedFile = { target_lang: 'pt-PT', verbs: [] };

describe('L1 · vocab helpers', () => {
  it('stripSenseBracket keeps bare lemma', () => {
    assert.equal(stripSenseBracket('peso (corpo)'), 'peso');
    assert.equal(stripSenseBracket('olá'), 'olá');
  });

  it('mapVocabPos maps adj/chunk to pool pos', () => {
    assert.equal(mapVocabPos('adj'), 'adjective');
    assert.equal(mapVocabPos('chunk'), 'phrase');
    assert.equal(mapVocabPos('verb'), 'verb');
  });

  it('mapVocabGender coerces m/f to n', () => {
    assert.equal(mapVocabGender('m'), 'm');
    assert.equal(mapVocabGender('f'), 'f');
    assert.equal(mapVocabGender('m/f'), 'n');
    assert.equal(mapVocabGender(null), undefined);
  });

  it('highlight not in sentence fails naming the item', () => {
    assert.throws(
      () =>
        validateVocabItem(
          sampleItem({
            id: 'pt.bad',
            example: {
              tl: 'Olá, tudo bem?',
              highlight: 'Bom dia',
              grammar: null,
              meaning: { ar: 'x', en: 'x' },
            },
          }),
        ),
      /pt\.bad/,
    );
  });

  it('every item belongs to exactly one deck', () => {
    assert.doesNotThrow(() => validateTopicDeckMembership(sampleJson()));
    assert.throws(
      () =>
        validateTopicDeckMembership(
          sampleJson({
            groups: [
              {
                id: 'a1.g01',
                order: 1,
                slug: 'x',
                title: { ar: 'x', en: 'x' },
                decks: [
                  {
                    id: 'a1.g01.d1',
                    order: 1,
                    title: { ar: 'x', en: 'x' },
                    item_ids: ['pt.ola'],
                  },
                ],
                items: [
                  sampleItem(),
                  sampleItem({ id: 'pt.orphan', deck: 'a1.g01.d9' }),
                ],
              },
            ],
          }),
        ),
      /orphan|pt\.orphan|a1\.g01\.d9/,
    );
  });
});

describe('L1 · importVocabLevel', () => {
  it('matched item keeps core authored values; sentence lives on deck list', async () => {
    const known = new Map<string, Item>([
      [
        'verb.fazer',
        {
          type: 'word',
          id: 'verb.fazer',
          tl: 'fazer',
          ar: 'يعمل-من-الكور',
          lemma: 'fazer',
        } as Item,
      ],
    ]);
    const memoryPool = new Map<string, CustomItemFields>();
    const memoryDecks = new Map();

    const result = await importVocabLevel(sampleJson(), {
      known,
      memoryPool,
      memoryDecks,
      conjugationSeed: emptySeed,
    });

    const fazer = result.items.find((i) => i.file_id === 'pt.fazer');
    assert.ok(fazer);
    assert.equal(fazer.item_id, 'verb.fazer');
    assert.equal(fazer.sentences?.[0]?.tl, 'Eu faço o trabalho.');
    assert.equal(fazer.group, 'a1.g01');
    assert.equal(fazer.group_order, 2);

    assert.equal(
      [...memoryPool.keys()].some((k) => k.includes('fazer')),
      false,
    );
    assert.ok(result.report.exact_matches.some((m) => m.item_id === 'verb.fazer'));
    assert.equal(result.deck_count, 2);
    assert.ok(result.decks.some((d) => d.key === 'a1.g01.d1'));
  });

  it('re-run creates no duplicates', async () => {
    const known = new Map<string, Item>();
    const memoryPool = new Map<string, CustomItemFields>();
    const memoryDecks = new Map();
    const json = sampleJson();

    const a = await importVocabLevel(json, {
      known,
      memoryPool,
      memoryDecks,
      conjugationSeed: emptySeed,
    });
    const poolSize = memoryPool.size;
    const deckCount = memoryDecks.size;
    const b = await importVocabLevel(json, {
      known,
      memoryPool,
      memoryDecks,
      conjugationSeed: emptySeed,
    });

    assert.equal(a.item_count, b.item_count);
    assert.equal(a.deck_count, b.deck_count);
    assert.equal(memoryPool.size, poolSize);
    assert.equal(memoryDecks.size, deckCount);
    assert.equal(b.tab, LEVELS_TAB);
  });

  it('bracketed tl is kept for admin; match uses bare form', async () => {
    const known = new Map<string, Item>([
      [
        'food.weight',
        {
          type: 'word',
          id: 'food.weight',
          tl: 'o peso',
          ar: 'الوزن',
          gender: 'm',
        } as Item,
      ],
    ]);
    assert.equal(
      findExactByTlWithoutBracket(known, 'peso (corpo)', 'noun'),
      'food.weight',
    );

    const memoryPool = new Map<string, CustomItemFields>();
    const memoryDecks = new Map();
    const result = await importVocabLevel(sampleJson(), {
      known,
      memoryPool,
      memoryDecks,
      conjugationSeed: emptySeed,
    });
    const peso = result.items.find((i) => i.file_id === 'pt.peso');
    assert.ok(peso);
    assert.equal(peso.tl, 'peso (corpo)');
    assert.equal(peso.item_id, 'food.weight');
  });

  it('en meanings are stored on deck list and new pool items', async () => {
    const known = new Map<string, Item>();
    const memoryPool = new Map<string, CustomItemFields>();
    const memoryDecks = new Map();
    const result = await importVocabLevel(sampleJson(), {
      known,
      memoryPool,
      memoryDecks,
      conjugationSeed: emptySeed,
    });

    const ola = result.items.find((i) => i.file_id === 'pt.ola');
    assert.ok(ola);
    assert.equal(ola.meaning?.en, 'hello');
    assert.equal(ola.sentences?.[0]?.meaning?.en, 'Hi, how are you?');

    const poolId = customItemId('pt-PT', 'olá', 'phrase');
    const pooled = memoryPool.get(poolId);
    assert.ok(pooled);
    assert.equal(pooled.meaning?.en, 'hello');
    assert.equal(pooled.ar, 'مرحبًا');
  });

  it('stores codes and image; creates one official deck per small deck', async () => {
    const memoryDecks = new Map();
    const result = await importVocabLevel(sampleJson(), {
      known: new Map(),
      memoryPool: new Map(),
      memoryDecks,
      conjugationSeed: emptySeed,
    });
    const d1 = memoryDecks.get('pt-PT::a1.g01.d1');
    assert.ok(d1);
    assert.ok(d1.codes);
    assert.ok(d1.image);
    assert.equal(d1.tab, 'levels');
    assert.equal(d1.level, 'A1');
    assert.equal(d1.topic_id, 'a1.g01');
    assert.equal(d1.deck_order, 1);
    assert.equal(d1.title_tl, 'Greetings');
    assert.equal(result.deck_count, 2);
    assert.equal(result.topic_count, 1);
    assert.equal(memoryDecks.size, 2);
  });

  it('conjugation mismatch is flagged, not fatal', async () => {
    const seed: SeedFile = {
      target_lang: 'pt-PT',
      verbs: [
        {
          lemma: 'fazer',
          class: 'er',
          meaning_ar: 'يعمل',
          verified: true,
          overrides: {
            pres: { eu: { tl: 'faço' } },
          },
        },
      ],
    };
    const bad = sampleItem({
      id: 'pt.fazer',
      deck: 'a1.g01.d1',
      tl: 'fazer',
      pos: 'verb',
      example: {
        tl: 'Eu fazer o trabalho.',
        highlight: 'fazer',
        grammar: { tense: 'pres', person: 'eu' },
        meaning: { ar: 'x', en: 'x' },
      },
    });
    const flag = checkConjugation(bad, seed);
    assert.ok(flag);
    assert.equal(flag.reason, 'mismatch');
    assert.equal(flag.expected, 'faço');

    const result = await importVocabLevel(
      sampleJson({
        groups: [
          {
            id: 'a1.g01',
            order: 1,
            slug: 'x',
            title: { ar: 'x', en: 'x' },
            decks: [
              {
                id: 'a1.g01.d1',
                order: 1,
                title: { ar: 'x', en: 'x' },
                item_ids: ['pt.fazer'],
              },
            ],
            items: [bad],
          },
        ],
      }),
      {
        known: new Map(),
        memoryPool: new Map(),
        memoryDecks: new Map(),
        conjugationSeed: seed,
      },
    );
    assert.equal(result.report.conjugation_flags.length, 1);
  });
});
