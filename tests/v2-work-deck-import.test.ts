import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { Item } from '../lib/v2/content/items';
import {
  WORK_DECK_KEY,
  WORK_DECK_TAB,
  computeDeckDiff,
  findExactOfficialItemId,
  findNearMatches,
  importWorkDeck,
  officialDeckAppearsInTopics,
  parseWorkDeckJson,
  type WorkDeckJson,
} from '../lib/v2/decks/importWorkDeck';
import { customItemId } from '../lib/v2/decks/keys';
import type { CustomItemFields } from '../lib/v2/decks/types';

function sampleJson(overrides?: Partial<WorkDeckJson>): WorkDeckJson {
  const base: WorkDeckJson = {
    deck: {
      kind: 'official',
      status: 'draft',
      language: 'pt-PT',
      title_tl: 'Mãos à obra',
      title_ar: 'كلام الشغل والتعليمات',
      tags: ['actions', 'work'],
    },
    groups: [
      { id: 'verbs', title_ar: 'أفعال' },
      { id: 'class', title_ar: 'الفصل' },
    ],
    items: [
      {
        group: 'verbs',
        tl: 'fazer',
        pos: 'verb',
        ar: 'يعمل',
        example_tl: 'Como se faz isto?',
        example_ar: 'كيف يُعمل هذا؟',
        concept_en: 'to_do',
        priority: 'essential',
        target: 'produce',
        survival: false,
      },
      {
        group: 'verbs',
        tl: 'precisar de',
        pos: 'verb',
        ar: 'يحتاج إلى',
        example_tl: 'Preciso de uma chave.',
        example_ar: 'أحتاج إلى مفتاح.',
        concept_en: 'to_need',
        priority: 'essential',
        target: 'produce',
        survival: false,
      },
      {
        group: 'class',
        tl: 'Não percebi.',
        pos: 'phrase',
        ar: 'لم أفهم.',
        example_tl: 'Desculpe, não percebi.',
        example_ar: 'عذرًا، لم أفهم.',
        concept_en: 'didnt_understand',
        priority: 'essential',
        target: 'produce',
        survival: true,
      },
      {
        group: 'verbs',
        tl: 'o colega',
        pos: 'noun',
        gender: 'm',
        tl_f: 'a colega',
        ar: 'الزميل',
        example_tl: 'O colega ajuda.',
        example_ar: 'الزميل يساعد.',
        concept_en: 'colleague',
        priority: 'useful',
        target: 'produce',
        survival: false,
      },
    ],
  };
  return { ...base, ...overrides, items: overrides?.items ?? base.items };
}

describe('T1 · exact vs near core match', () => {
  it('exact match: same lemma + same pos → official id', () => {
    const known = new Map<string, Item>([
      [
        'verb.fazer',
        {
          type: 'word',
          id: 'verb.fazer',
          tl: 'fazer',
          ar: 'يعمل',
          lemma: 'fazer',
        } as Item,
      ],
    ]);
    assert.equal(findExactOfficialItemId(known, 'fazer', 'verb'), 'verb.fazer');
  });

  it('different pos is near match, not exact', () => {
    const known = new Map<string, Item>([
      [
        'word.ligado',
        {
          type: 'word',
          id: 'word.ligado',
          tl: 'ligado',
          ar: 'متصل',
          gender: 'm',
        } as Item,
      ],
    ]);
    assert.equal(findExactOfficialItemId(known, 'ligado', 'verb'), null);
    const near = findNearMatches(known, 'ligado', 'verb');
    assert.ok(near.some((m) => m.reason === 'different_pos'));
  });

  it('trailing preposition is near match, not exact', () => {
    const known = new Map<string, Item>([
      [
        'verb.precisar',
        {
          type: 'word',
          id: 'verb.precisar',
          tl: 'precisar',
          ar: 'يحتاج',
          lemma: 'precisar',
        } as Item,
      ],
    ]);
    assert.equal(
      findExactOfficialItemId(known, 'precisar de', 'verb'),
      null,
    );
    const near = findNearMatches(known, 'precisar de', 'verb');
    assert.ok(near.some((m) => m.reason === 'trailing_preposition'));
    assert.equal(
      near.find((m) => m.reason === 'trailing_preposition')?.candidate_id,
      'verb.precisar',
    );
  });

  it('phrase head is near match, not exact', () => {
    const known = new Map<string, Item>([
      [
        'verb.perceber',
        {
          type: 'word',
          id: 'verb.perceber',
          tl: 'perceber',
          ar: 'يفهم',
          lemma: 'perceber',
        } as Item,
      ],
    ]);
    assert.equal(
      findExactOfficialItemId(known, 'Não percebi.', 'phrase'),
      null,
    );
    const near = findNearMatches(known, 'Não percebi.', 'phrase');
    assert.ok(near.some((m) => m.reason === 'phrase_head'));
  });
});

describe('T1 · مواضيع filter', () => {
  it('a deck with tab never appears in مواضيع', () => {
    assert.equal(
      officialDeckAppearsInTopics({ status: 'published', tab: 'work' }),
      false,
    );
    assert.equal(
      officialDeckAppearsInTopics({ status: 'draft', tab: 'work' }),
      false,
    );
    assert.equal(
      officialDeckAppearsInTopics({ status: 'published', tab: null }),
      true,
    );
    assert.equal(
      officialDeckAppearsInTopics({ status: 'published', tab: '' }),
      true,
    );
  });
});

describe('T1 · importWorkDeck', () => {
  it('exact core hit points at official id; pool not created for it', async () => {
    const known = new Map<string, Item>([
      [
        'verb.fazer',
        {
          type: 'word',
          id: 'verb.fazer',
          tl: 'fazer',
          ar: 'يعمل',
          lemma: 'fazer',
        } as Item,
      ],
    ]);
    const pool = new Map<string, CustomItemFields>();
    const decks = new Map();
    const result = await importWorkDeck(sampleJson(), {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    assert.ok(result.items.some((i) => i.item_id === 'verb.fazer'));
    assert.ok(
      result.exact_matches.some((m) => m.item_id === 'verb.fazer'),
    );
    assert.equal(pool.has(customItemId('pt-PT', 'fazer', 'verb')), false);
    const fazer = result.items.find((i) => i.item_id === 'verb.fazer');
    assert.equal(fazer?.example_tl, 'Como se faz isto?');
    assert.equal(fazer?.example_ar, 'كيف يُعمل هذا؟');
  });

  it('re-run creates no duplicate deck or pool ids', async () => {
    const known = new Map<string, Item>();
    const pool = new Map<string, CustomItemFields>();
    const decks = new Map();
    const json = sampleJson();
    const a = await importWorkDeck(json, {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    const poolSize = pool.size;
    const b = await importWorkDeck(json, {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    assert.equal(a.deck_id, b.deck_id);
    assert.equal(decks.size, 1);
    assert.equal(pool.size, poolSize);
    assert.equal(b.diff.added.length, 0);
    assert.equal(b.diff.removed.length, 0);
  });

  it('existing pool key is reused; status official + authored fields', async () => {
    const known = new Map<string, Item>();
    const id = customItemId('pt-PT', 'colega', 'noun');
    const pool = new Map<string, CustomItemFields>([
      [
        id,
        {
          id,
          target_lang: 'pt-PT',
          lemma: 'colega',
          pos: 'noun',
          tl: 'o colega',
          ar: 'زميل قديم',
          example_tl: 'old',
          example_ar: 'قديم',
          status: 'custom',
          deck_ids: ['learner-deck'],
        },
      ],
    ]);
    const decks = new Map();
    const result = await importWorkDeck(sampleJson(), {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    assert.equal(pool.size, 4); // 3 created + 1 reused
    const doc = pool.get(id)!;
    assert.equal(doc.status, 'official');
    assert.equal(doc.source, 'work_deck');
    assert.equal(doc.priority, 'useful');
    assert.equal(doc.target, 'produce');
    assert.equal(doc.survival, false);
    assert.equal(doc.tl_f, 'a colega');
    assert.ok(result.items.some((i) => i.item_id === id));
    assert.equal(result.pool_updated >= 1, true);
  });

  it('item with tl_f keeps both forms; every entry has a group', async () => {
    const known = new Map<string, Item>();
    const pool = new Map<string, CustomItemFields>();
    const decks = new Map();
    const result = await importWorkDeck(sampleJson(), {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    const id = customItemId('pt-PT', 'colega', 'noun');
    const doc = pool.get(id)!;
    assert.equal(doc.tl, 'o colega');
    assert.equal(doc.tl_f, 'a colega');
    assert.ok(result.items.every((i) => typeof i.group === 'string' && i.group));
    const deck = decks.get(`pt-PT::${WORK_DECK_KEY}`);
    assert.equal(deck.tab, WORK_DECK_TAB);
    assert.equal(deck.status, 'published');
    assert.equal(deck.source, 'work_deck');
  });

  it('near matches are reported and not auto-linked', async () => {
    const known = new Map<string, Item>([
      [
        'verb.precisar',
        {
          type: 'word',
          id: 'verb.precisar',
          tl: 'precisar',
          ar: 'يحتاج',
          lemma: 'precisar',
        } as Item,
      ],
    ]);
    const pool = new Map<string, CustomItemFields>();
    const decks = new Map();
    const result = await importWorkDeck(sampleJson(), {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    assert.ok(
      result.near_matches.some(
        (m) =>
          m.tl === 'precisar de' && m.reason === 'trailing_preposition',
      ),
    );
    assert.ok(
      !result.items.some((i) => i.item_id === 'verb.precisar'),
    );
    assert.ok(
      result.items.some(
        (i) => i.item_id === customItemId('pt-PT', 'precisar de', 'verb'),
      ),
    );
  });

  it('diff reports added items on first run', async () => {
    const known = new Map<string, Item>();
    const pool = new Map<string, CustomItemFields>();
    const decks = new Map();
    const result = await importWorkDeck(sampleJson(), {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    assert.equal(result.diff.added.length, result.item_count);
    assert.equal(result.diff.removed.length, 0);
  });
});

describe('T1 · computeDeckDiff', () => {
  it('detects added removed changed', () => {
    const diff = computeDeckDiff(
      [
        { item_id: 'a', group: 'verbs' },
        { item_id: 'b', group: 'verbs' },
      ],
      [
        { item_id: 'b', group: 'class' },
        { item_id: 'c', group: 'class' },
      ],
    );
    assert.deepEqual(diff.added, [{ item_id: 'c', group: 'class' }]);
    assert.deepEqual(diff.removed, [{ item_id: 'a', group: 'verbs' }]);
    assert.equal(diff.changed.length, 1);
    assert.equal(diff.changed[0]!.after.group, 'class');
  });
});

describe('T1 · JSON parse smoke', () => {
  it('parses the real content file shape', () => {
    const raw = readFileSync(
      path.join(
        process.cwd(),
        'content/v2/plan/pt-PT.deck.everyday-actions.json',
      ),
      'utf8',
    );
    const json = parseWorkDeckJson(raw);
    assert.equal(json.items.length, 153);
    assert.ok(json.items.every((i) => i.group));
  });
});
