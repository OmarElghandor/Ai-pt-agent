import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { ConvoGoal } from '@/lib/v2/convo/goals/types';
import { keywordsFromExamples } from '@/lib/v2/convo/goals/keywords';
import { buildTutorPrompt } from '@/lib/v2/convo/tutor/buildTutorPrompt';
import {
  CORRECT_USES_TO_DONE,
  NUDGE_PLAIN_AT,
  NUDGE_SOFT_AT,
  afterTeachShown,
  currentRhythmGoal,
  formatNowLine,
  isPlanDone,
  markAssistedAndAdvance,
  nudgeKind,
  recordCorrectUse,
  recordOffPlan,
} from '@/lib/v2/convo/tutor/rhythm';
import {
  createTutorThread,
  goalsFromIds,
} from '@/lib/v2/convo/tutor/threadStack';

function goal(id: string, examples: string[]): ConvoGoal {
  return {
    id,
    intent_eg: id,
    examples_tl: examples,
    keywords: keywordsFromExamples(examples),
    help: { frame_tl: examples[0]!, eg: 'help', chips: examples },
    teach: {
      tl: examples[0]!,
      ar: 'عربي',
      meaning_eg: `${examples[0]} = معنى`,
    },
  };
}

const DIRECTIONS: ConvoGoal[] = [
  goal('dir.esquerda', ['à esquerda']),
  goal('dir.direita', ['à direita']),
  goal('dir.frente', ['em frente']),
  goal('dir.lado', ['ao lado de']),
];

describe('conversations v5 V4 · rhythm', () => {
  it('scripted directions bank: teach→try→talk→done after 2 uses; pointer forward', () => {
    const thread = createTutorThread({
      type: 'topic',
      topic_slug: 'direcoes',
      title: 'Direções',
      goals: goalsFromIds(DIRECTIONS.map((g) => g.id), 'teach'),
    });

    assert.equal(currentRhythmGoal(thread)?.move, 'teach');
    assert.match(
      formatNowLine({ thread, defs: DIRECTIONS }),
      /move: teach/,
    );

    afterTeachShown(thread, 'dir.esquerda');
    assert.equal(currentRhythmGoal(thread)?.move, 'try');
    assert.match(
      formatNowLine({ thread, defs: DIRECTIONS }),
      /move: try/,
    );

    const first = recordCorrectUse(thread, 'dir.esquerda');
    assert.ok(first);
    assert.equal(first.nowDone, false);
    assert.equal(first.uses, 1);
    assert.equal(currentRhythmGoal(thread)?.id, 'dir.esquerda');
    assert.equal(currentRhythmGoal(thread)?.move, 'talk');

    const second = recordCorrectUse(thread, 'dir.esquerda');
    assert.ok(second?.nowDone);
    assert.equal(second!.uses, CORRECT_USES_TO_DONE);
    assert.equal(currentRhythmGoal(thread)?.id, 'dir.direita');
    assert.equal(currentRhythmGoal(thread)?.move, 'teach');
    assert.ok(thread.plan_pointer >= 1);
  });

  it('4 off-plan messages soft-nudges once (at 3); plain at 5', () => {
    const thread = createTutorThread({
      type: 'topic',
      topic_slug: 'direcoes',
      title: 'Direções',
      goals: goalsFromIds(['dir.esquerda'], 'talk'),
    });
    const softAts: number[] = [];
    for (let i = 1; i <= 4; i++) {
      const n = recordOffPlan(thread);
      const k = nudgeKind(n);
      if (k === 'soft') softAts.push(i);
    }
    assert.equal(softAts[0], NUDGE_SOFT_AT);
    assert.equal(softAts.length, 2); // turns 3 and 4
    assert.equal(nudgeKind(NUDGE_SOFT_AT), 'soft');
    assert.equal(nudgeKind(NUDGE_PLAIN_AT), 'plain');
    assert.match(
      formatNowLine({
        thread,
        defs: DIRECTIONS,
        softNudge: true,
      }),
      /soft nudge/,
    );
    assert.match(
      formatNowLine({
        thread,
        defs: DIRECTIONS,
        plainNudge: true,
      }),
      /تعالى نكمّل/,
    );
  });

  it('second مش عارف marks assisted and advances', () => {
    const thread = createTutorThread({
      type: 'topic',
      topic_slug: 'direcoes',
      title: 'Direções',
      goals: goalsFromIds(
        ['dir.esquerda', 'dir.direita'],
        'try',
      ),
    });
    markAssistedAndAdvance(thread, 'dir.esquerda');
    assert.equal(
      thread.goals.find((g) => g.id === 'dir.esquerda')?.move,
      'assisted',
    );
    assert.equal(currentRhythmGoal(thread)?.id, 'dir.direita');
  });

  it('plan done when all goals done/assisted', () => {
    const thread = createTutorThread({
      type: 'topic',
      topic_slug: 'direcoes',
      title: 'Direções',
      goals: goalsFromIds(['a', 'b'], 'teach'),
    });
    markAssistedAndAdvance(thread, 'a');
    markAssistedAndAdvance(thread, 'b');
    assert.equal(isPlanDone(thread), true);
    assert.match(
      formatNowLine({ thread, defs: [] }),
      /plan done/,
    );
  });

  it('tutor prompt labels are PERSONA / THREAD / EVENT / NOW / LAST 3 / ANSWER', () => {
    const built = buildTutorPrompt({
      personaJson: '{"id":"nour"}',
      topicTitle: 'Direções',
      eventLine: 'learner replied',
      nowLine: 'move: teach · item: à esquerda',
      lastExchanges: [],
      learnerAnswer: 'oi',
    });
    const labels = built.parts.map((p) => p.label);
    assert.deepEqual(labels, [
      'PERSONA',
      'THREAD',
      'EVENT',
      'NOW',
      'LAST 3 EXCHANGES',
      'ANSWER',
    ]);
  });

  it('free-talk path no longer imports steerActionForTurns', () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        'lib/v2/convo/tutor/runTutorTurn.ts',
      ),
      'utf8',
    );
    assert.equal(src.includes('steerActionForTurns'), false);
  });
});
