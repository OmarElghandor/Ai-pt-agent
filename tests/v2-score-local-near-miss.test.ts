import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tryLocalNearMiss } from '@/lib/v2/answers/score/localNearMiss';
import { scoreAnswer } from '@/lib/v2/answers/score/score';
import { judgeConvoBeat } from '@/lib/v2/convoReview/engine/judge';
import type { ConvoBeat } from '@/lib/v2/convoReview/types';

describe('local near-miss scorer', () => {
  it('um↔uma → agreement −10', () => {
    const hit = tryLocalNearMiss(
      'Queria um torrada, por favor.',
      ['Queria uma torrada, por favor.'],
      'typed',
    );
    assert.ok(hit);
    assert.equal(hit!.errors[0]?.type, 'agreement');
  });

  it('laranja↔laranjas → agreement', () => {
    const hit = tryLocalNearMiss(
      'Queria laranja, por favor.',
      ['Queria laranjas, por favor.'],
      'typed',
    );
    assert.ok(hit);
    assert.equal(hit!.errors[0]?.type, 'agreement');
  });

  it('missing por favor → courtesy_missing', () => {
    const hit = tryLocalNearMiss(
      'Queria um café.',
      ['Queria um café, por favor.'],
      'typed',
    );
    assert.ok(hit);
    assert.equal(hit!.errors[0]?.type, 'courtesy_missing');
  });

  it('missing obrigado → courtesy_missing when not tested item', () => {
    const hit = tryLocalNearMiss(
      'Pronto',
      ['Pronto, obrigado.'],
      'typed',
      ['phrase.ok_thanks'],
    );
    // tested item is ok_thanks — may return null (obrigado IS the item)
    // without tested → courtesy_missing (0 pts tip)
    const hit2 = tryLocalNearMiss('Pronto', ['Pronto, obrigado.'], 'typed', [
      'word.toast',
    ]);
    assert.ok(hit2);
    assert.equal(hit2!.errors[0]?.type, 'courtesy_missing');
    void hit;
  });

  it('spoken missing por favor + accent → 100 correct local', async () => {
    const r = await scoreAnswer(
      {
        transcript: 'queria um galao',
        target: { accepted: ['Queria um galão, por favor.'] },
        input_mode: 'spoken',
      },
      {
        skipCache: true,
        llm: async () => {
          throw new Error('should not call llm');
        },
      },
    );
    assert.equal(r.path, 'local');
    assert.equal(r.score, 100);
    assert.equal(r.band, 'correct');
    assert.equal(r.errors[0]?.type, 'courtesy_missing');
    assert.ok(r.courtesy_tip_eg);
  });

  it('a que ↔ o que → small_word', () => {
    const hit = tryLocalNearMiss(
      'a que é isto?',
      ['O que é isto?'],
      'typed',
    );
    assert.ok(hit);
    assert.equal(hit!.errors[0]?.type, 'small_word');
  });

  it('está↔estás is not noun plural (leave to LLM)', () => {
    const hit = tryLocalNearMiss('como estás', ['Como está?'], 'spoken');
    assert.equal(hit, null);
  });

  it('scoreAnswer local path for article mistake', async () => {
    const r = await scoreAnswer(
      {
        transcript: 'Queria um torrada, por favor.',
        target: {
          accepted: ['Queria uma torrada, por favor.'],
          open: true,
        },
        input_mode: 'typed',
      },
      { skipCache: true, llm: async () => {
        throw new Error('should not call llm');
      } },
    );
    assert.equal(r.path, 'local');
    assert.equal(r.score, 90);
    assert.equal(r.band, 'correct_fixed');
    assert.equal(r.called_model, false);
  });

  it('score 95 (small_word) → judge verdict correct, no fix', async () => {
    const beat: ConvoBeat = {
      id: 't.b1',
      scene: 's1',
      kind: 'act',
      hint_eg: 'ask',
      accepted: [{ tl: 'O que é isto?' }],
      targets: [{ item_id: 'phrase.what_is_this', skill: 'speaking' }],
    };
    const judged = await judgeConvoBeat({
      beat,
      text: 'a que é isto?',
      input_mode: 'typed',
      attempt: 0,
      gender: 'm',
      scoreOpts: {
        skipCache: true,
        llm: async () => {
          throw new Error('should not call llm');
        },
      },
    });
    assert.equal(judged.score, 95);
    assert.equal(judged.verdict, 'correct');
    assert.equal(judged.highlight, undefined);
  });
});

describe('scorer determinism (local path ×3)', () => {
  const cases: Array<{ transcript: string; accepted: string[] }> = [
    {
      transcript: 'Queria um torrada, por favor.',
      accepted: ['Queria uma torrada, por favor.'],
    },
    {
      transcript: 'Queria laranja, por favor.',
      accepted: ['Queria laranjas, por favor.'],
    },
    {
      transcript: 'a que é isto?',
      accepted: ['O que é isto?'],
    },
    {
      transcript: 'Queria um café.',
      accepted: ['Queria um café, por favor.'],
    },
    {
      transcript: 'Pronto',
      accepted: ['Pronto, obrigado.'],
    },
    {
      transcript: 'Bom dia!',
      accepted: ['Boa dia!'], // won't match local agreement bom/boa on wrong target — use real pair
    },
  ];

  // Fix case 6 to a valid agreement pair
  cases[5] = {
    transcript: 'boa dia',
    accepted: ['Bom dia!'],
  };

  const more = [
    {
      transcript: 'Tudo bem, obrigada.',
      accepted: ['Tudo bem, obrigado.'],
    },
    {
      transcript: 'Queria uma café, por favor.',
      accepted: ['Queria um café, por favor.'],
    },
    {
      transcript: 'De nada',
      accepted: ['De nada.'],
    },
    {
      transcript: 'Com licença',
      accepted: ['Com licença.'],
    },
  ];
  const all = [...cases, ...more].slice(0, 10);

  it('same 10 answers ×3 → identical errors and scores', async () => {
    for (const c of all) {
      const runs = [];
      for (let i = 0; i < 3; i++) {
        const r = await scoreAnswer(
          {
            transcript: c.transcript,
            target: { accepted: c.accepted },
            input_mode: 'typed',
          },
          {
            skipCache: true,
            llm: async () => ({
              errors: [{ type: 'meaning_wrong' as const }],
              corrected_tl: c.accepted[0],
            }),
          },
        );
        runs.push({
          band: r.band,
          score: r.score,
          errors: r.errors.map((e) => e.type).join(','),
          path: r.path,
        });
      }
      assert.deepEqual(runs[1], runs[0], c.transcript);
      assert.deepEqual(runs[2], runs[0], c.transcript);
    }
  });
});
