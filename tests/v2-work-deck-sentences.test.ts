import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { Item } from '../lib/v2/content/items';
import {
  WORK_DECK_KEY,
  deckMissingAuthoredScenes,
  importWorkDeck,
  loadWorkDeckFile,
  parseWorkDeckJson,
  sentenceHasAuthoredScene,
  validateWorkDeckItemSentences,
  validateWorkDeckSentences,
  type WorkDeckJson,
  type WorkDeckJsonItem,
} from '../lib/v2/decks/importWorkDeck';
import { customItemId } from '../lib/v2/decks/keys';
import type { CustomItemFields } from '../lib/v2/decks/types';

function verbRow(overrides?: Partial<WorkDeckJsonItem>): WorkDeckJsonItem {
  return {
    group: 'verbs',
    tl: 'apertar',
    pos: 'verb',
    ar: 'يشدّ',
    concept_en: 'to_tighten',
    priority: 'useful',
    target: 'produce',
    survival: false,
    sentences: [
      {
        tl: 'Eu aperto bem o parafuso.',
        ar: 'أشدّ البرغي جيداً.',
        highlight: 'aperto',
        person: 'eu',
        tense: 'pres',
        image: true,
      },
      {
        tl: 'Nós apertámos tudo.',
        ar: 'شددنا كل شيء.',
        highlight: 'apertámos',
        person: 'nós',
        tense: 'pret',
        image: 'after_stage_2',
      },
    ],
    conj: {
      presente: { eu: 'aperto', nós: 'apertamos' },
      perfeito: { eu: 'apertei', nós: 'apertámos' },
    },
    ...overrides,
  };
}

function sampleV2(items?: WorkDeckJsonItem[]): WorkDeckJson {
  return {
    deck: {
      kind: 'official',
      language: 'pt-PT',
      title_tl: 'Mãos à obra',
      title_ar: 'كلام الشغل والتعليمات',
      version: 2,
    },
    groups: [{ id: 'verbs', title_ar: 'أفعال' }],
    items: items ?? [verbRow()],
  };
}

describe('T1b · sentence validation', () => {
  it('fails when highlight is not in the sentence, naming the item', () => {
    const row = verbRow({
      sentences: [
        {
          tl: 'Eu aperto bem o parafuso.',
          ar: 'أشدّ.',
          highlight: 'MISSING',
          person: 'eu',
          tense: 'pres',
          image: true,
        },
        verbRow().sentences![1]!,
      ],
    });
    assert.throws(
      () => validateWorkDeckItemSentences(row),
      /apertar.*highlight.*MISSING/i,
    );
  });

  it('fails when a verb has no conj', () => {
    const row = verbRow({ conj: undefined });
    assert.throws(() => validateWorkDeckItemSentences(row), /apertar.*conj/i);
  });

  it('fails when not exactly 2 sentences', () => {
    const row = verbRow({
      sentences: [verbRow().sentences![0]!],
    });
    assert.throws(
      () => validateWorkDeckItemSentences(row),
      /exactly 2 sentences/i,
    );
  });

  it('accepts impersonal verbs with ele forms', () => {
    const row = verbRow({
      tl: 'funcionar',
      sentences: [
        {
          tl: 'Isto não funciona.',
          ar: 'هذا لا يعمل.',
          highlight: 'funciona',
          person: 'ele',
          tense: 'pres',
          image: true,
        },
        {
          tl: 'Ontem funcionava bem.',
          ar: 'أمس كان يعمل جيداً.',
          highlight: 'funcionava',
          person: 'ele',
          tense: 'pret',
          image: 'after_stage_2',
        },
      ],
      conj: {
        presente: { ele: 'funciona' },
        perfeito: { ele: 'funcionou' },
        note_eg: 'غالباً مع isto',
      },
    });
    assert.doesNotThrow(() => validateWorkDeckItemSentences(row));
  });
});

describe('T1b · import stores sentences on deck list only', () => {
  it('core-matched item keeps sentences on the deck list, not the core map', async () => {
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
    const json = sampleV2([
      verbRow({
        tl: 'fazer',
        concept_en: 'to_do',
        sentences: [
          {
            tl: 'Eu faço isto todos os dias.',
            ar: 'أفعل هذا كل يوم.',
            highlight: 'faço',
            person: 'eu',
            tense: 'pres',
            image: true,
          },
          {
            tl: 'Nós já fizemos a primeira parte.',
            ar: 'لقد أنجزنا الجزء الأول.',
            highlight: 'fizemos',
            person: 'nós',
            tense: 'pret',
            image: 'after_stage_2',
          },
        ],
        conj: {
          presente: { eu: 'faço', nós: 'fazemos' },
          perfeito: { eu: 'fiz', nós: 'fizemos' },
        },
      }),
    ]);
    const result = await importWorkDeck(json, {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    const entry = result.items.find((i) => i.item_id === 'verb.fazer')!;
    assert.equal(entry.sentences?.length, 2);
    assert.equal(entry.sentences?.[0]?.highlight, 'faço');
    assert.ok(entry.conj?.presente?.eu);
    assert.equal(entry.concept_en, 'to_do');
    assert.equal(entry.tl, 'fazer');
    assert.equal(entry.pos, 'verb');
    // Core map untouched — no pool row, known item has no sentences field.
    assert.equal(pool.has(customItemId('pt-PT', 'fazer', 'verb')), false);
    const core = known.get('verb.fazer') as Item & { sentences?: unknown };
    assert.equal(core.sentences, undefined);
  });

  it('re-run replaces sentences without duplicating items', async () => {
    const known = new Map<string, Item>();
    const pool = new Map<string, CustomItemFields>();
    const decks = new Map();
    const first = sampleV2([verbRow()]);
    await importWorkDeck(first, {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    const updated = sampleV2([
      verbRow({
        sentences: [
          {
            tl: 'Eu aperto outra vez.',
            ar: 'أشدّ مرة أخرى.',
            highlight: 'aperto',
            person: 'eu',
            tense: 'pres',
            image: true,
          },
          verbRow().sentences![1]!,
        ],
      }),
    ]);
    const result = await importWorkDeck(updated, {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    assert.equal(result.item_count, 1);
    assert.equal(decks.size, 1);
    assert.equal(pool.size, 1);
    const entry = result.items[0]!;
    assert.equal(entry.sentences?.[0]?.tl, 'Eu aperto outra vez.');
    assert.equal(result.diff.changed.length, 1);
  });

  it('real content file validates and loads 153×2 sentences with scenes', async () => {
    const file = path.join(
      process.cwd(),
      'content/v2/plan/pt-PT.deck.everyday-actions.json',
    );
    const json = loadWorkDeckFile(file);
    assert.equal(json.deck.version, 3);
    assert.ok(json.deck.image?.style);
    assert.ok((json.deck.image?.palettes?.length ?? 0) > 0);
    assert.doesNotThrow(() => validateWorkDeckSentences(json));
    assert.equal(json.items.length, 153);
    for (const row of json.items) {
      assert.ok(String(row.meaning?.en ?? '').trim(), row.tl);
      const img = row.sentences?.[0]?.image;
      assert.ok(img && typeof img === 'object' && String(img.scene).trim(), row.tl);
    }

    const known = new Map<string, Item>();
    const pool = new Map<string, CustomItemFields>();
    const decks = new Map();
    const result = await importWorkDeck(json, {
      known,
      memoryPool: pool,
      memoryDecks: decks,
    });
    assert.equal(result.item_count, 153);
    const sentenceCount = result.items.reduce(
      (n, e) => n + (e.sentences?.length ?? 0),
      0,
    );
    assert.equal(sentenceCount, 306);
    const deck = decks.get(`pt-PT::${WORK_DECK_KEY}`);
    assert.equal(deck.ladder, 'intensive');
    assert.ok(deck.intensive_until instanceof Date);
    assert.ok(deck.image?.style);
    const first = result.items[0]!;
    assert.ok(first.meaning?.en);
    assert.ok(
      first.sentences?.[0]?.image &&
        typeof first.sentences[0].image === 'object' &&
        String(first.sentences[0].image.scene).trim(),
    );
  });

  it('parse smoke keeps v3 scene shape', () => {
    const raw = readFileSync(
      path.join(
        process.cwd(),
        'content/v2/plan/pt-PT.deck.everyday-actions.json',
      ),
      'utf8',
    );
    const json = parseWorkDeckJson(raw);
    assert.equal(json.items.filter((i) => i.pos === 'verb' && i.conj).length > 0, true);
    assert.equal(json.deck.version, 3);
  });

  it('detects legacy decks missing authored scenes (auto-import gate)', () => {
    assert.equal(sentenceHasAuthoredScene(true), false);
    assert.equal(sentenceHasAuthoredScene({ scene: 'a man at a bench' }), true);
    assert.equal(
      deckMissingAuthoredScenes({
        items: [
          {
            sentences: [{ image: true }, { image: 'after_stage_2' }],
          },
        ],
      }),
      true,
    );
    const file = path.join(
      process.cwd(),
      'content/v2/plan/pt-PT.deck.everyday-actions.json',
    );
    const json = loadWorkDeckFile(file);
    assert.equal(deckMissingAuthoredScenes({ items: json.items }), false);
  });
});
