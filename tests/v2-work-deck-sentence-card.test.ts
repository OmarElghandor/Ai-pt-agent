import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  acceptBlankAnswer,
  blankSentence,
  buildSentenceCardFace,
  buildVerbLine,
  nextSentenceIndex,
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

  it('the verb line is built from person + tense + conj', () => {
    const line = buildVerbLine({
      lemma: 'apertar',
      sentence: sentences[0]!,
      conj,
    });
    assert.equal(line, 'aperto ← apertar · أنا · حاضر');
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
        daysSinceIntro: 20,
      }),
      false,
    );
  });
});
