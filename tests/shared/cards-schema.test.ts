import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CardFaceLookupSchema,
  CardFaceSchema,
  CardsTodaySchema,
  DeckDetailSchema,
  DecksListingSchema,
  DeckSessionSchema,
  LevelsTabHomeSchema,
  LevelsTabMetaSchema,
  WorkDeckHomeSchema,
  chunkLevelsDecks,
  lemmaDuplicatesSentence,
  shouldShowCardExample,
} from '../../packages/shared/src/index.ts';

describe('cards contracts', () => {
  it('parses a sentence card face with hint and image', () => {
    const parsed = CardFaceSchema.safeParse({
      item_id: 'w.casa',
      kind: 'word',
      tl: 'a casa',
      ar: 'البيت',
      gender: 'f',
      hint_tl: 'A casa é grande.',
      image_url: 'https://example.test/casa.jpg',
      sentence: {
        tl: 'A casa é grande.',
        ar: 'البيت كبير',
        highlight: 'casa',
        blank: false,
      },
    });
    assert.equal(parsed.success, true);
    assert.equal(
      CardFaceLookupSchema.safeParse({
        item_id: 'w.casa',
        face: parsed.data,
      }).success,
      true,
    );
  });

  it('parses listing, work groups, levels, and deck detail', () => {
    assert.equal(
      DecksListingSchema.safeParse({
        currentDay: 3,
        situations: [
          {
            id: 'day:1',
            day: 1,
            title_tl: 'Olá',
            title_ar: 'أهلاً',
            total: 12,
            item_ids: ['a'],
          },
        ],
        verbs: [
          {
            id: 'verb:ser',
            lemma: 'ser',
            meaning_ar: 'يكون',
            graduated: 1,
            total: 4,
            irregular: true,
          },
        ],
        weakCount: 2,
        graduatedTotal: 10,
      }).success,
      true,
    );
    assert.equal(
      WorkDeckHomeSchema.safeParse({
        empty: false,
        deck_id: 'abc',
        deck_ref: 'official:abc',
        said: 3,
        understood: 5,
        due_today: 2,
        new_today: 1,
        groups: [
          {
            id: 'verbs',
            title_ar: 'أفعال',
            chip_ar: 'أفعال',
            total: 10,
            learned: 2,
            due_today: 1,
            new_today: 1,
          },
        ],
      }).success,
      true,
    );
    assert.equal(
      LevelsTabMetaSchema.safeParse({
        needs_starting_level: false,
        starting_level: 'A1',
        path_deck_key: 'a1.t1.d1',
        path_topic_title: 'تحية',
        path_deck_title: 'Olá',
        say_count: 4,
        understand_count: 8,
        empty: false,
      }).success,
      true,
    );
    assert.equal(
      LevelsTabHomeSchema.safeParse({
        empty: false,
        needs_starting_level: false,
        starting_level: 'A1',
        path_deck_key: 'a1.t1.d1',
        path_topic_title: null,
        path_deck_title: null,
        say_count: 0,
        understand_count: 0,
        decks: [
          {
            key: 'a1.t1.d1',
            deck_id: 'id',
            deck_ref: 'official:id',
            level: 'A1',
            title_tl: 'Olá',
            title_ar: 'أهلاً',
            total: 8,
            learned: 2,
          },
        ],
      }).success,
      true,
    );
    assert.equal(
      DeckDetailSchema.safeParse({
        id: 'day:1',
        kind: 'situation',
        day: 1,
        title_tl: 'Olá',
        title_ar: 'أهلاً',
        total: 1,
        today: 1,
        graduated: 0,
        items: [{ item_id: 'a', tl: 'olá', status: 'new' }],
      }).success,
      true,
    );
    assert.equal(
      DeckSessionSchema.safeParse({
        deck_id: 'official:id',
        cards: [{ item_id: 'a', kind: 'due', face: { item_id: 'a', tl: 'olá' } }],
        empty_reason: 'no_cards_today',
      }).success,
      true,
    );
    assert.equal(
      CardsTodaySchema.safeParse({
        status: 'open',
        progress: { rated: 0, total: 4 },
        tomorrow: 6,
        cards: [{ item_id: 'a', face: { item_id: 'a', tl: 'olá' } }],
      }).success,
      true,
    );
  });

  it('chunks level decks into weeks of six', () => {
    const decks = Array.from({ length: 7 }, (_, i) => ({
      total: 2,
      learned: 1,
      key: String(i),
    }));
    const chunks = chunkLevelsDecks(decks, 6);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0]?.decks.length, 6);
    assert.equal(chunks[1]?.decks.length, 1);
  });

  it('keeps face helper rules', () => {
    assert.equal(shouldShowCardExample({ example: 'Olá!' }), true);
    assert.equal(lemmaDuplicatesSentence('casa', 'a casa é grande'), false);
  });
});
