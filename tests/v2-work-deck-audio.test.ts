import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildSentenceCardFace } from '../lib/v2/decks/sentenceCard';
import type { WorkDeckSentence } from '../lib/v2/decks/importWorkDeck';

/**
 * T4 · Audio is lazy via /api/tts + AudioButton (no pre-gen).
 * Faces must expose playable Portuguese text for cards and sentences.
 */
describe('T4 · work deck audio text', () => {
  it('sentence face exposes playable tl for Azure TTS', () => {
    const sentences: WorkDeckSentence[] = [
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
    ];
    const face = buildSentenceCardFace({
      lemma: 'fazer',
      concept_en: 'to_do',
      sentences,
      conj: {
        presente: { eu: 'faço', nós: 'fazemos' },
        perfeito: { eu: 'fiz', nós: 'fizemos' },
      },
    });
    assert.ok(face);
    assert.ok(face!.sentence_tl.length > 0);
    assert.match(face!.sentence_tl, /[A-Za-zÀ-ü]/);
  });

  it('blank recall still has a full sentence for TTS (unblanked)', () => {
    const sentences: WorkDeckSentence[] = [
      {
        tl: 'Pode repetir?',
        ar: 'هل يمكنك التكرار؟',
        highlight: 'repetir',
        image: true,
      },
      {
        tl: 'Não percebi.',
        ar: 'لم أفهم.',
        highlight: 'percebi',
        image: 'after_stage_2',
      },
    ];
    const face = buildSentenceCardFace({
      lemma: 'Não percebi.',
      concept_en: 'didnt_understand',
      sentences,
      target: 'produce',
      stage: 2,
      review_count: 1,
    })!;
    assert.equal(face.blank, true);
    // UI unblanks for AudioButton — highlight is still on the face.
    assert.ok(face.highlight.length > 0);
    const playable = face.sentence_tl.replace('______', face.highlight);
    assert.ok(!playable.includes('______'));
  });
});
