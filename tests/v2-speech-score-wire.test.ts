import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateAnswer,
  setEvaluateScoreFn,
} from '../lib/v2/answers/evaluate';
import type { ScoreResult } from '../lib/v2/answers/score';

describe('v2 speech score wire · evaluateOpenAnswer (SP3)', () => {
  it('90 agreement → correct_fixed, correct=true (pass with fix)', async () => {
    setEvaluateScoreFn(async () => {
      const result: ScoreResult = {
        band: 'correct_fixed',
        score: 90,
        errors: [{ type: 'agreement', words: ['boa'] }],
        corrected_tl: 'Bom dia!',
        feedback_eg: 'bom مش boa',
        called_model: true,
        not_attempt: false,
      };
      return result;
    });
    try {
      const verdict = await evaluateAnswer(
        {
          kind: 'open',
          answer_id: '00000000-0000-4000-8000-000000000091',
          day: 3,
          skill: 'speaking',
          text: 'boa dia',
          question_type: 'say_it',
          accepted: ['Bom dia!'],
          input_mode: 'spoken',
          use_score: true,
        },
        { user_id: 'u1', localDate: '2026-12-05' },
      );
      assert.equal(verdict.ok, true);
      assert.equal(verdict.verdict, 'correct_fixed');
      assert.equal(verdict.correct, true);
      assert.equal(verdict.score, 90);
      assert.equal(verdict.corrected_tl, 'Bom dia!');
      assert.equal(verdict.not_attempt, false);
    } finally {
      setEvaluateScoreFn(null);
    }
  });

  it('60 meaning_wrong → wrong panel path', async () => {
    setEvaluateScoreFn(async () => ({
      band: 'wrong',
      score: 60,
      errors: [{ type: 'meaning_wrong' }],
      corrected_tl: 'Bom dia!',
      feedback_eg: 'لسه الصبح',
      called_model: true,
      not_attempt: false,
    }));
    try {
      const verdict = await evaluateAnswer(
        {
          kind: 'open',
          answer_id: '00000000-0000-4000-8000-000000000060',
          day: 3,
          skill: 'speaking',
          text: 'boa noite',
          question_type: 'say_it',
          accepted: ['Bom dia!'],
          input_mode: 'spoken',
          use_score: true,
          hint_eg: 'لسه الصبح',
        },
        { user_id: 'u1', localDate: '2026-12-05' },
      );
      assert.equal(verdict.verdict, 'wrong');
      assert.equal(verdict.correct, false);
      assert.equal(verdict.score, 60);
      assert.ok((verdict.feedback_eg ?? '').length > 0);
    } finally {
      setEvaluateScoreFn(null);
    }
  });

  it('model fail → unclear not_attempt', async () => {
    setEvaluateScoreFn(async () => ({
      band: 'unclear',
      errors: [],
      feedback_eg: 'مش متأكد، جرّب تاني',
      called_model: true,
      not_attempt: true,
    }));
    try {
      const verdict = await evaluateAnswer(
        {
          kind: 'open',
          answer_id: '00000000-0000-4000-8000-000000000099',
          day: 3,
          skill: 'speaking',
          text: 'xyz',
          question_type: 'say_it',
          accepted: ['Bom dia!'],
          input_mode: 'spoken',
        },
        { user_id: 'u1', localDate: '2026-12-05' },
      );
      assert.equal(verdict.verdict, 'unclear');
      assert.equal(verdict.not_attempt, true);
      assert.equal(verdict.correct, false);
    } finally {
      setEvaluateScoreFn(null);
    }
  });

  it('exact spoken → correct without mock model path', async () => {
    setEvaluateScoreFn(null);
    const verdict = await evaluateAnswer(
      {
        kind: 'open',
        answer_id: '00000000-0000-4000-8000-000000000100',
        day: 3,
        skill: 'speaking',
        text: 'bom dia',
        question_type: 'say_it',
        accepted: ['Bom dia!'],
        input_mode: 'spoken',
      },
      { user_id: 'u1', localDate: '2026-12-05' },
    );
    assert.equal(verdict.verdict, 'correct');
    assert.equal(verdict.correct, true);
    assert.equal(verdict.score, 100);
    assert.equal(verdict.called_grader, false);
  });
});

describe('v2 speech score wire · no self-rating leftovers in review tray', () => {
  it('ComposerTray source does not render SelfRating', async () => {
    const fs = await import('node:fs/promises');
    const tray = await fs.readFile(
      new URL(
        '../components/v2/review-chat/ComposerTray.tsx',
        import.meta.url,
      ),
      'utf8',
    );
    assert.equal(tray.includes('SelfRating'), false);
    assert.equal(tray.includes('self_rate'), false);
    assert.equal(tray.includes('onSelfRate'), false);

    const speak = await fs.readFile(
      new URL(
        '../components/v2/questions/SpeakQuestion.tsx',
        import.meta.url,
      ),
      'utf8',
    );
    assert.equal(speak.includes('self_rated'), false);
    assert.equal(speak.includes('زيه بالظبط'), false);
    assert.equal(speak.includes('MicAnswerComposer'), true);

    const vocab = await fs.readFile(
      new URL('../components/v2/player/VocabFlowPlayer.tsx', import.meta.url),
      'utf8',
    );
    assert.equal(vocab.includes('قلتها تمام'), false);
    assert.equal(vocab.includes('MicAnswerComposer'), true);
  });
});
