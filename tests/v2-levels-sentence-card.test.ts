import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSentenceCardFace,
  buildVerbLineFromCodes,
  levelsSentenceImageKey,
  shouldBlankRecall,
  type VocabCodes,
} from '../lib/v2/decks/sentenceCard';
import type { WorkDeckSentence } from '../lib/v2/decks/importWorkDeck';

const codes: VocabCodes = {
  tense: {
    pret: { ar: 'ماضٍ', en: 'past' },
    pres: { ar: 'مضارع', en: 'present' },
  },
  person: {
    ela: { ar: 'هي', en: 'she' },
    eu: { ar: 'أنا', en: 'I' },
  },
};

describe('L4 · levels sentence card', () => {
  it('shows apanhou = هي · ماضٍ from codes', () => {
    const line = buildVerbLineFromCodes({
      highlight: 'apanhou',
      person: 'ela',
      tense: 'pret',
      codes,
      uiLang: 'ar',
    });
    assert.equal(line, 'apanhou = هي · ماضٍ');
  });

  it('en UI lang shows English code labels', () => {
    const line = buildVerbLineFromCodes({
      highlight: 'apanhou',
      person: 'ela',
      tense: 'pret',
      codes,
      uiLang: 'en',
    });
    assert.equal(line, 'apanhou = she · past');
  });

  it('builds face with sentence meaning from ui lang and item image key', () => {
    const sentences: WorkDeckSentence[] = [
      {
        tl: 'Ela apanhou o autocarro às oito.',
        ar: 'هي ركبت الحافلة في الثامنة.',
        highlight: 'apanhou',
        person: 'ela',
        tense: 'pret',
      },
    ];
    const face = buildSentenceCardFace({
      lemma: 'apanhar',
      concept_en: 'apanhar',
      sentences,
      codes,
      uiLang: 'en',
      sentence_meaning: {
        ar: 'هي ركبت الحافلة في الثامنة.',
        en: 'She caught the bus at eight.',
      },
      item_id: 'pt.apanhar',
      image_key_mode: 'item',
      target: 'produce',
      stage: 1,
    })!;
    assert.equal(face.sentence_ar, 'She caught the bus at eight.');
    assert.equal(face.verb_line, 'apanhou = she · past');
    assert.equal(face.image_key, levelsSentenceImageKey('pt.apanhar', 1));
    assert.equal(face.blank, false);
  });

  it('understand item never blanks', () => {
    assert.equal(
      shouldBlankRecall({
        target: 'understand',
        stage: 3,
        reviewCount: 5,
      }),
      false,
    );
  });

  it('unknown verb still gets the grammar line only', () => {
    const sentences: WorkDeckSentence[] = [
      {
        tl: 'Eu xyzzy agora.',
        ar: '…',
        highlight: 'xyzzy',
        person: 'eu',
        tense: 'pres',
      },
    ];
    const face = buildSentenceCardFace({
      lemma: 'xyzzy-unknown',
      concept_en: 'xyzzy',
      sentences,
      codes,
      uiLang: 'ar',
      image_key_mode: 'item',
      item_id: 'pt.xyzzy',
    })!;
    assert.equal(face.verb_line, 'xyzzy = أنا · مضارع');
    assert.equal(face.tense_table, null);
  });
});
