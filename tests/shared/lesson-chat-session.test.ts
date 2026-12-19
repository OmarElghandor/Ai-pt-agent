import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertTurnGating,
  completeTurn,
  resumeToTurnIndex,
  startCursor,
  visibleWindow,
  type LessonChatTurn,
} from '../../packages/shared/src/lessonChat/index.ts';
import { LessonPlayResponseSchema } from '../../packages/shared/src/api/lessonPlay.ts';

function turn(index: number, stepId = 's'): LessonChatTurn {
  return {
    index,
    stepId,
    stepTitle: 't',
    transitionKey: `k${index}`,
    teacher: [{ kind: 'teacher', text: 'أهلاً' }],
    content: { kind: 'item', itemId: `i${index}` },
    chips: [],
  };
}

describe('MB6 · lesson chat session cursor', () => {
  it('gates the next turn until completeTurn', () => {
    const turns = [turn(0), turn(1), turn(2)];
    let cursor = startCursor(0);
    assert.deepEqual(
      visibleWindow(turns, 0, cursor.activeIndex).map((t) => t.index),
      [0],
    );
    assert.equal(assertTurnGating(turns, cursor).ok, true);
    cursor = completeTurn(turns, cursor);
    assert.equal(cursor.activeIndex, 1);
    assert.deepEqual(
      visibleWindow(turns, 0, cursor.activeIndex).map((t) => t.index),
      [0, 1],
    );
  });

  it('resumeToTurnIndex prefers turn_index', () => {
    const turns = [turn(0), turn(1, 'vocab'), turn(2, 'vocab')];
    assert.equal(
      resumeToTurnIndex(turns, { step_id: 'vocab', turn_index: 2 }),
      2,
    );
    assert.equal(
      resumeToTurnIndex(turns, { step_id: 'vocab', item_index: 0 }),
      1,
    );
  });
});

describe('MB6 · lesson play schema with turns', () => {
  it('accepts turns + chat_steps', () => {
    const parsed = LessonPlayResponseSchema.safeParse({
      day: 1,
      target_lang: 'pt-PT',
      version: 1,
      status: 'published',
      pack: {},
      story: null,
      chat_script: null,
      resume: null,
      steps: null,
      learner_name: 'Omar',
      turns: [
        {
          index: 0,
          stepId: 'story',
          stepTitle: 'القصة',
          transitionKey: 'before:story',
          teacher: [
            {
              kind: 'teacher',
              text: 'يلا نسمع',
              audio_url: 'https://cdn.example/a.m4a',
            },
          ],
          content: { kind: 'story', pageId: 'story' },
          chips: [],
        },
      ],
      chat_steps: [{ id: 'story', title: 'القصة' }],
      forms: {
        'verb.falar:pres:eu': {
          id: 'verb.falar:pres:eu',
          tl: 'falo',
          stem: 'fal',
          ending: 'o',
          irregular: false,
        },
      },
    });
    assert.equal(parsed.success, true);
  });
});
