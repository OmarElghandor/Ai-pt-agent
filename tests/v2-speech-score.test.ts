import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  scoreAnswer,
  scoreFromErrors,
  spokenExactMatch,
  type ScoreError,
  type ScoreErrorType,
  type ScoreRequest,
} from '../lib/v2/answers/score';

type GoldenRow = {
  n: number;
  target: string;
  transcript: string;
  errors: ScoreErrorType[];
  /** Exact expected score, or max for capped wrongs. */
  score: number | { max: number };
  band: 'correct' | 'correct_fixed' | 'wrong' | 'unclear' | 'fits_context';
  mode?: 'spoken' | 'typed';
  gender?: 'm' | 'f';
  /** Skip LLM; use speech unclear path. */
  unclear?: boolean;
  unclear_kind?: 'unclear' | 'arabic';
  /** Expect exact shortcut (no model). */
  exact?: boolean;
  /** Expect local near-miss path (no model). */
  local?: boolean;
  /** Scene context for fits_context rows. */
  narration_eg?: string;
  character_line_tl?: string;
  next_line_tl?: string;
  next_line_fits?: boolean;
  note?: string;
};

/** Golden set from docs/az-talkie-v2/22-speech-answers.md §9 */
const GOLDEN: GoldenRow[] = [
  {
    n: 1,
    target: 'Bom dia!',
    transcript: 'bom dia',
    errors: [],
    score: 100,
    band: 'correct',
    exact: true,
  },
  {
    n: 2,
    target: 'Bom dia!',
    transcript: 'boa dia',
    errors: ['agreement'],
    score: 90,
    band: 'correct_fixed',
  },
  {
    n: 3,
    target: 'Bom dia!',
    transcript: 'boa noite',
    errors: ['meaning_wrong'],
    score: { max: 60 },
    band: 'wrong',
    note: 'morning',
  },
  {
    n: 4,
    target: 'Chamo-me Omar.',
    transcript: 'chamo me omar',
    errors: [],
    score: 100,
    band: 'correct',
    exact: true,
  },
  {
    n: 5,
    target: 'Chamo-me Omar.',
    transcript: 'me chamo Omar',
    errors: ['brazilian'],
    score: 90,
    band: 'correct_fixed',
  },
  {
    n: 6,
    target: 'Chamo-me Omar.',
    transcript: 'Omar',
    errors: ['missing_target'],
    score: { max: 60 },
    band: 'wrong',
  },
  {
    n: 7,
    target: 'Igualmente.',
    transcript: 'igual mente',
    errors: [],
    score: 100,
    band: 'correct',
    exact: true,
  },
  {
    n: 8,
    target: 'Tudo bem, obrigado.',
    transcript: 'tudo bem obrigada',
    errors: ['agreement'],
    score: 90,
    band: 'correct_fixed',
  },
  {
    n: 9,
    target: 'Tudo bem, obrigado.',
    transcript: 'tudo bem',
    errors: ['missing_part'],
    score: 85,
    band: 'correct_fixed',
  },
  {
    n: 10,
    target: 'Como está?',
    transcript: 'como estás',
    errors: ['register'],
    score: 90,
    band: 'correct_fixed',
    note: 'to an elder',
  },
  {
    n: 11,
    target: 'Já volto!',
    transcript: 'já volta',
    errors: ['verb_form'],
    score: 85,
    band: 'correct_fixed',
  },
  {
    n: 12,
    target: 'Já volto!',
    transcript: 'volto',
    errors: ['small_word'],
    score: 95,
    band: 'correct',
  },
  {
    n: 13,
    target: 'Queria um café, por favor.',
    transcript: 'queria uma café por favor',
    errors: ['agreement'],
    score: 90,
    band: 'correct_fixed',
  },
  {
    n: 14,
    target: 'Queria um café, por favor.',
    transcript: 'quero um café',
    errors: ['register', 'courtesy_missing'],
    score: 90,
    band: 'correct_fixed',
    note: 'register; courtesy tip',
  },
  {
    n: 15,
    target: 'Queria um café, por favor.',
    transcript: 'um chá por favor',
    errors: ['wrong_item'],
    score: { max: 70 },
    band: 'wrong',
  },
  {
    n: 16,
    target: 'Queria um galão, por favor.',
    transcript: 'queria um galao',
    errors: ['courtesy_missing'],
    score: 100,
    band: 'correct',
    local: true,
    note: 'courtesy tip; accent 0',
  },
  {
    n: 17,
    target: 'Só isto, obrigado.',
    transcript: 'só isso obrigado',
    errors: ['small_word'],
    score: 95,
    band: 'correct',
  },
  {
    n: 18,
    target: 'Só isto, obrigado.',
    transcript: 'obrigado',
    errors: ['missing_target'],
    score: { max: 60 },
    band: 'wrong',
  },
  {
    n: 19,
    target: 'Até amanhã!',
    transcript: 'até logo',
    errors: ['wrong_item'],
    score: { max: 70 },
    band: 'wrong',
  },
  {
    n: 20,
    target: 'Igualmente.',
    transcript: 'muito obrigado',
    errors: ['meaning_wrong'],
    score: { max: 60 },
    band: 'wrong',
    note: 'reply to Muito prazer',
  },
  {
    n: 21,
    target: 'Estou bem, obrigado.',
    transcript: 'eu estou bem obrigado',
    errors: [],
    score: 100,
    band: 'correct',
    exact: true,
    note: 'harmless eu',
  },
  {
    n: 22,
    target: 'Uma água, por favor.',
    transcript: 'um água por favor',
    errors: ['agreement'],
    score: 90,
    band: 'correct_fixed',
  },
  {
    n: 23,
    target: 'Boa tarde!',
    transcript: 'Obrigado.',
    errors: [],
    score: 0,
    band: 'unclear',
    unclear: true,
    note: '0.4s silence artefact',
  },
  {
    n: 24,
    target: 'Boa tarde!',
    transcript: 'صباح الخير',
    errors: [],
    score: 0,
    band: 'unclear',
    note: 'ask in Portuguese',
  },
  {
    n: 25,
    target: 'Tudo bem, obrigada.',
    transcript: 'tudo bem obrigado',
    errors: ['agreement'],
    score: 90,
    band: 'correct_fixed',
    gender: 'f',
  },
  {
    n: 26,
    target: 'Queria um galão, por favor.',
    transcript: 'Queria um galao, por favor.',
    errors: ['accent_spelling'],
    score: 97,
    band: 'correct',
    mode: 'typed',
  },
  {
    n: 27,
    target: 'Gosto de café.',
    transcript: 'obrigado',
    errors: [],
    score: 100,
    band: 'fits_context',
    narration_eg: 'مانويل اداك القهوة',
    character_line_tl: 'Pronto, aqui tem o café!',
    next_line_tl: 'Mais alguma coisa?',
    next_line_fits: true,
    note: 'fits_context + وكمان ممكن تقول',
  },
  {
    n: 28,
    target: 'Pronto, obrigado.',
    transcript: 'posso pagar com cartão?',
    errors: [],
    score: 100,
    band: 'fits_context',
    narration_eg: 'عايز تدفع',
    character_line_tl: 'Obrigado!',
    next_line_tl: 'São dois euros.',
    next_line_fits: false,
    note: 'fits_context paying moment',
  },
  {
    n: 29,
    target: 'Queria um bolo, por favor.',
    transcript: 'Bom dia, queruia um bolo',
    errors: ['accent_spelling', 'courtesy_missing'],
    score: 97,
    band: 'correct',
    mode: 'typed',
    note: 'accent_spelling; courtesy tip',
  },
];

function reqFor(row: GoldenRow): ScoreRequest {
  return {
    transcript: row.transcript,
    target: {
      accepted: [row.target],
      narration_eg: row.narration_eg,
      character_line_tl: row.character_line_tl,
      next_line_tl: row.next_line_tl,
    },
    input_mode: row.mode ?? 'spoken',
    gender: row.gender ?? 'm',
    unclear: row.unclear,
    unclear_kind: row.unclear_kind,
  };
}

function scoreMatches(
  got: number | undefined,
  expected: number | { max: number },
): boolean {
  if (got == null) return typeof expected === 'object';
  if (typeof expected === 'number') return got === expected;
  return got <= expected.max;
}

describe('v2 speech score · golden set (§9)', () => {
  const table: string[] = [];
  table.push(
    '| # | transcript | errors | score | band |',
  );
  table.push('|---|---|---|---|---|');

  for (const row of GOLDEN) {
    it(`#${row.n} ${row.transcript} → ${row.band}`, async () => {
      const mode = row.mode ?? 'spoken';
      let score: number | undefined;
      let band = row.band;
      let errors: ScoreError[] = [];
      let called_model = false;

      if (row.band === 'unclear') {
        const result = await scoreAnswer(reqFor(row));
        assert.equal(result.band, 'unclear');
        assert.equal(result.not_attempt, true);
        assert.equal(result.called_model, false);
        band = result.band;
        score = result.score;
        errors = result.errors;
      } else if (row.exact) {
        const hit = spokenExactMatch(row.transcript, [row.target]);
        assert.ok(hit, `exact shortcut should match #${row.n}`);
        let modelCalls = 0;
        const result = await scoreAnswer(reqFor(row), {
          llm: async () => {
            modelCalls += 1;
            return { errors: [] };
          },
        });
        assert.equal(modelCalls, 0, 'exact answer makes no model call');
        assert.equal(result.called_model, false);
        assert.equal(result.band, 'correct');
        assert.equal(result.score, 100);
        band = result.band;
        score = result.score;
        errors = result.errors;
      } else if (row.band === 'fits_context') {
        let modelCalls = 0;
        const result = await scoreAnswer(reqFor(row), {
          skipCache: true,
          llm: async () => {
            modelCalls += 1;
            return {
              errors: [],
              fits_context: true,
              next_line_fits: row.next_line_fits ?? true,
              feedback_eg: 'وكمان ممكن تقول',
            };
          },
        });
        assert.equal(modelCalls, 1);
        assert.equal(result.band, 'fits_context');
        assert.equal(result.score, 100);
        assert.equal(result.next_line_fits, row.next_line_fits ?? true);
        band = result.band;
        score = result.score;
        errors = result.errors;
        called_model = result.called_model;
      } else if (row.local) {
        let modelCalls = 0;
        const result = await scoreAnswer(reqFor(row), {
          skipCache: true,
          llm: async () => {
            modelCalls += 1;
            return { errors: [] };
          },
        });
        assert.equal(modelCalls, 0, `local path for #${row.n}`);
        assert.equal(result.path, 'local');
        assert.equal(result.band, row.band);
        assert.ok(scoreMatches(result.score, row.score));
        assert.deepEqual(
          result.errors.map((e) => e.type).sort(),
          row.errors.slice().sort(),
        );
        band = result.band;
        score = result.score;
        errors = result.errors;
      } else if (
        row.mode === 'typed' &&
        row.errors.length === 1 &&
        row.errors[0] === 'accent_spelling'
      ) {
        const result = await scoreAnswer(reqFor(row), {
          llm: async () => {
            throw new Error('should not call model for accent-only typed');
          },
        });
        assert.equal(result.called_model, false);
        assert.equal(result.band, row.band);
        assert.equal(result.score, 97);
        band = result.band;
        score = result.score;
        errors = result.errors;
      } else {
        // Inject expected errors (LLM mocked). Local near-miss may short-circuit.
        const injected = row.errors.map((type) => ({ type }));
        const pure = scoreFromErrors(injected, mode);
        const expectedBand =
          row.band === 'fits_context' ? 'correct' : row.band;
        // courtesy_missing is 0 — band from scoring errors only
        assert.equal(pure.band, expectedBand, `weights band for #${row.n}`);
        assert.ok(
          scoreMatches(pure.score, row.score),
          `weights score for #${row.n}: got ${pure.score}, expected ${JSON.stringify(row.score)}`,
        );

        let modelCalls = 0;
        const result = await scoreAnswer(reqFor(row), {
          skipCache: true,
          llm: async () => {
            modelCalls += 1;
            return {
              errors: injected,
              corrected_tl: row.target,
              feedback_eg: 'جرّب تاني',
            };
          },
        });
        assert.equal(result.band, row.band);
        assert.ok(scoreMatches(result.score, row.score));
        if (result.path === 'local') {
          assert.equal(modelCalls, 0);
          assert.equal(result.called_model, false);
          assert.deepEqual(
            result.errors.map((e) => e.type).sort(),
            row.errors.slice().sort(),
          );
        } else {
          assert.equal(result.called_model, true);
          assert.equal(modelCalls, 1);
        }
        band = result.band;
        score = result.score;
        errors = result.errors;
        called_model = result.called_model;
      }

      void called_model;
      table.push(
        `| ${row.n} | ${row.transcript} | ${errors.map((e) => e.type).join(', ') || '—'} | ${score ?? '—'} | ${band} |`,
      );
    });
  }

  it('prints golden table for Omar', () => {
    // Ensure all rows ran first by depending on suite order — reprint from GOLDEN+weights
    const lines = [
      '',
      '=== SP2 golden score table (22 §9) ===',
      '| # | transcript | errors | score | band |',
      '|---|---|---|---|---|',
    ];
    for (const row of GOLDEN) {
      if (row.band === 'unclear') {
        lines.push(
          `| ${row.n} | ${row.transcript} | — | — | unclear |`,
        );
        continue;
      }
      if (row.exact) {
        lines.push(
          `| ${row.n} | ${row.transcript} | — | 100 | correct |`,
        );
        continue;
      }
      if (row.band === 'fits_context') {
        lines.push(
          `| ${row.n} | ${row.transcript} | — | 100 | fits_context |`,
        );
        continue;
      }
      const injected = row.errors.map((type) => ({ type }));
      const pure = scoreFromErrors(injected, row.mode ?? 'spoken');
      const scoreLabel =
        typeof row.score === 'number'
          ? String(pure.score)
          : `≤${row.score.max} (${pure.score})`;
      lines.push(
        `| ${row.n} | ${row.transcript} | ${row.errors.join(', ') || '—'} | ${scoreLabel} | ${pure.band} |`,
      );
    }
    lines.push('=== end ===', '');
    console.log(lines.join('\n'));
    assert.equal(GOLDEN.length, 29);
  });
});

describe('v2 speech score · model failure is not an attempt', () => {
  it('timeout / throw → unclear, not_attempt', async () => {
    // Use a meaning-wrong pair local near-miss will not catch
    const result = await scoreAnswer(
      {
        transcript: 'boa noite',
        target: { accepted: ['Bom dia!'] },
        input_mode: 'spoken',
        gender: 'm',
      },
      {
        skipCache: true,
        llm: async () => {
          throw new Error('score_timeout');
        },
      },
    );
    assert.equal(result.band, 'unclear');
    assert.equal(result.not_attempt, true);
    assert.equal(result.called_model, true);
    assert.equal(result.path, 'llm');
    assert.ok(result.feedback_eg?.includes('متأكد'));
  });
});

describe('v2 speech score · exact makes no model call', () => {
  it('Bom dia shortcut', async () => {
    let calls = 0;
    const result = await scoreAnswer(
      {
        transcript: 'Bom dia!',
        target: { accepted: ['Bom dia!'] },
        input_mode: 'spoken',
      },
      {
        llm: async () => {
          calls += 1;
          return { errors: [] };
        },
      },
    );
    assert.equal(calls, 0);
    assert.equal(result.score, 100);
    assert.equal(result.band, 'correct');
  });
});
