import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  acceptBlankAnswer,
  blankSentence,
  buildSentenceCardFace,
  buildVerbLine,
  nextSentenceIndex,
  sceneImageKey,
  sentenceImageKey,
  shouldBlankRecall,
} from '../lib/v2/decks/sentenceCard';
import type { WorkDeckSentence } from '../lib/v2/decks/importWorkDeck';

const sentences: WorkDeckSentence[] = [
  {
    tl: 'Eu aperto bem o parafuso.',
    ar: 'أشدّ البرغي جيداً.',
    highlight: 'aperto',
    person: 'eu',
    tense: 'pres',
    image: {
      scene: 'a man tightening a screw with a screwdriver on a wooden frame',
    },
  },
  {
    tl: 'Nós apertámos tudo.',
    ar: 'شددنا كل شيء.',
    highlight: 'apertámos',
    person: 'nós',
    tense: 'pret',
    image: 'after_stage_2',
  },
];

const conj = {
  presente: { eu: 'aperto', nós: 'apertamos' },
  perfeito: { eu: 'apertei', nós: 'apertámos' },
};

describe('T3c · sentence card', () => {
  it('two reviews in a row of the same item show different sentences', () => {
    assert.equal(nextSentenceIndex(null), 0);
    assert.equal(nextSentenceIndex(0), 1);
    assert.equal(nextSentenceIndex(1), 0);

    const first = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: null,
    })!;
    const second = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: first.sentence_index as 0 | 1,
    })!;
    assert.notEqual(first.sentence_index, second.sentence_index);
    assert.ok(first.sentence_tl.includes('aperto') || first.blank);
    assert.ok(
      second.highlight === 'apertámos' || second.highlight === 'aperto',
    );
  });

  it('the sentence text appears once on the front (single sentence_tl)', () => {
    const face = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: null,
    })!;
    assert.equal(typeof face.sentence_tl, 'string');
    assert.ok(face.sentence_tl.length > 0);
    // One main sentence string — other is separate for «مثال تاني».
    assert.ok(face.other_sentence);
    assert.notEqual(face.other_sentence!.tl, face.sentence_tl);
  });

  it('one authored sentence builds a face (vocab levels)', () => {
    const one: WorkDeckSentence[] = [
      {
        tl: 'Olá, tudo bem?',
        ar: 'أهلاً، إزيك؟',
        highlight: 'Olá',
      },
    ];
    const face = buildSentenceCardFace({
      lemma: 'olá',
      concept_en: 'hello',
      sentences: one,
      last_sentence_index: null,
    });
    assert.ok(face);
    assert.equal(face!.sentence_tl, 'Olá, tudo bem?');
    assert.equal(face!.highlight, 'Olá');
    assert.equal(face!.other_sentence, null);
    assert.equal(face!.sentence_index, 0);
    assert.equal(face!.image_key, sentenceImageKey('hello', 1));
  });

  it('the back shows the infinitive for verbs (lemma separate from verb_line)', () => {
    const face = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: null,
    })!;
    assert.equal(face.lemma, 'apertar');
    assert.ok(!face.verb_line?.includes('←'));
    assert.ok(!face.verb_line?.includes('apertar'));
  });

  it('مثال تاني is the other sentence', () => {
    const face = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: null,
    })!;
    assert.equal(face.sentence_index, 0);
    assert.ok(face.other_sentence);
    assert.equal(face.other_sentence!.tl, sentences[1]!.tl);
    assert.equal(face.other_sentence!.highlight, 'apertámos');
    assert.equal(face.other_sentence!.ar, sentences[1]!.ar);

    const flipped = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: 0,
    })!;
    assert.equal(flipped.sentence_index, 1);
    assert.ok(flipped.other_sentence);
    assert.equal(flipped.other_sentence!.tl, sentences[0]!.tl);
  });

  it('an understand item never gets the blank', () => {
    assert.equal(
      shouldBlankRecall({
        target: 'understand',
        stage: 3,
        reviewCount: 3,
      }),
      false,
    );
    const face = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      target: 'understand',
      stage: 3,
      review_count: 3,
    })!;
    assert.equal(face.blank, false);
    assert.ok(!face.sentence_tl.includes('______'));
  });

  it('the verb line is form = person · tense', () => {
    const line = buildVerbLine({
      lemma: 'apertar',
      sentence: sentences[0]!,
      conj,
    });
    assert.equal(line, 'aperto = أنا · حاضر');
  });

  it('a missing second image falls back to the first', () => {
    const face = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: 0, // next → 1 (second sentence)
      readyImageKeys: new Set([sentenceImageKey('to_tighten', 1)]),
    })!;
    assert.equal(face.sentence_index, 1);
    assert.equal(face.image_key, sentenceImageKey('to_tighten', 1));
  });

  it('work deck scene mode uses one scene.<concept> and pins main to sentences[0]', () => {
    const first = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: null,
      image_key_mode: 'scene',
    })!;
    const second = buildSentenceCardFace({
      lemma: 'apertar',
      concept_en: 'to_tighten',
      sentences,
      conj,
      last_sentence_index: 0,
      image_key_mode: 'scene',
    })!;
    assert.equal(first.image_key, sceneImageKey('to_tighten'));
    assert.equal(second.image_key, sceneImageKey('to_tighten'));
    // Shared scene image depicts sentences[0] — never rotate the pictured main.
    assert.equal(first.sentence_index, 0);
    assert.equal(second.sentence_index, 0);
    assert.equal(first.sentence_tl, sentences[0]!.tl);
    assert.equal(second.sentence_tl, sentences[0]!.tl);
    assert.equal(first.other_sentence?.tl, sentences[1]!.tl);
    assert.equal(second.other_sentence?.tl, sentences[1]!.tl);
  });

  it('blank recall blanks the highlight', () => {
    assert.equal(
      blankSentence('Eu aperto bem o parafuso.', 'aperto'),
      'Eu ______ bem o parafuso.',
    );
  });

  it('acceptBlankAnswer ignores accents for the first two weeks', () => {
    assert.equal(
      acceptBlankAnswer({
        expected: 'apertámos',
        given: 'apertamos',
        daysSinceIntro: 7,
      }),
      true,
    );
    assert.equal(
      acceptBlankAnswer({
        expected: 'apertámos',
        given: 'apertamos',
        daysSinceIntro: 14,
      }),
      false,
    );
  });
});
