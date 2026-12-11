import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LEVEL_BLANK_TEXT_LINE,
  buildLevelsImageSpec,
  sceneNeedsBlankTextLine,
} from '../lib/v2/decks/levelsImages';
import {
  applyLevelCardQaGates,
  levelCardMeaningQuestion,
  levelCardQaOk,
} from '../lib/v2/generation/images/visionQa';
import {
  buildLevelCardQaNote,
  shouldRetryImageAfterQa,
} from '../lib/v2/images/generateOne';
import type { VisionQaResult } from '../lib/v2/generation/images/visionQa';

function qa(partial: Partial<VisionQaResult['answers']> & { ok?: boolean }): VisionQaResult {
  const answers = {
    no_text: true,
    person_count_ok: true,
    subject_clear: true,
    style_ok: true,
    meaning_ok: true,
    interacting_ok: true,
    object_frame_ok: true,
    theme_ok: true,
    ...partial,
  };
  return {
    ok: partial.ok ?? false,
    answers,
    raw: '',
    cost_usd: 0,
  };
}

describe('Q1 · level-card QA (22 §5.0)', () => {
  it('level card never retries an image call after QA fail', () => {
    const failed = qa({
      ok: false,
      no_text: true,
      person_count_ok: false,
      style_ok: true,
      meaning_ok: true,
    });
    assert.equal(
      shouldRetryImageAfterQa({
        levelCard: true,
        wordKind: true,
        qa: failed,
      }),
      false,
    );
    assert.equal(
      shouldRetryImageAfterQa({
        levelCard: true,
        wordKind: false,
        qa: failed,
      }),
      false,
    );
    // Lesson word soft-fail still retries (unchanged).
    assert.equal(
      shouldRetryImageAfterQa({
        levelCard: false,
        wordKind: true,
        qa: failed,
      }),
      true,
    );
  });

  it('family scene with three people passes person-count-free QA', () => {
    const gated = applyLevelCardQaGates({
      no_text: true,
      person_count_ok: false, // would fail lesson QA
      subject_clear: false,
      style_ok: true,
      meaning_ok: true,
      interacting_ok: false,
      object_frame_ok: false,
      theme_ok: false,
    });
    assert.equal(gated.person_count_ok, true);
    assert.equal(levelCardQaOk(gated), true);
  });

  it('meaning question asks about the scene; sentence is context only', () => {
    const sentence = 'My father works in a bank.';
    const scene = 'a middle-aged man at a bank desk with papers';
    const spec = buildLevelsImageSpec({
      style: 'loose watercolour',
      palette: 'teal',
      scene,
      person: 'ele',
      meaning_en: sentence,
    });
    assert.equal(spec.type, 'scene');
    assert.equal(spec.intent, scene);
    assert.equal(spec.qa_context, sentence);
    const q = levelCardMeaningQuestion(spec.intent ?? '', spec.qa_context);
    assert.match(q, /for the sentence 'My father works in a bank\.'/);
    assert.match(q, /Does it show: a middle-aged man at a bank desk with papers/);
    assert.doesNotMatch(q, /^meaning_ok: Does this picture show: "My father/);
  });

  it('blank-text line triggers on clock/calendar/etc scenes only', () => {
    assert.equal(sceneNeedsBlankTextLine('a woman reading a book'), true);
    assert.equal(sceneNeedsBlankTextLine('looking at a phone screen'), true);
    assert.equal(sceneNeedsBlankTextLine('a family at dinner'), false);
    assert.match(LEVEL_BLANK_TEXT_LINE, /blank or has marks only/);
  });

  it('qa_note lists failing checks for a soft QA fail', () => {
    const note = buildLevelCardQaNote(
      qa({
        ok: false,
        no_text: true,
        style_ok: true,
        meaning_ok: false,
      }),
    );
    assert.deepEqual(note.failing, ['meaning_ok']);
  });
});
