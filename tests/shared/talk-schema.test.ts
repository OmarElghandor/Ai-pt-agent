import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ChatCorrectResponseSchema,
  ChatHintResponseSchema,
  ChatLessonMetricsSchema,
  ConvoReviewStartResponseSchema,
  ConvoReviewTurnResponseSchema,
  ConvoStartResponseSchema,
  chatLinesToRt,
  chatLessonFromMetrics,
  isConvoReviewPass,
  parsePtReply,
} from '../../packages/shared/src/index.ts';

describe('talk schemas', () => {
  it('parses convo-review start ready and empty', () => {
    const ready = ConvoReviewStartResponseSchema.safeParse({
      status: 'ready',
      session_id: 's1',
      window_key: '1-2-3',
      current: { beat_id: 'b1', narration_eg: 'ادخل الكافيه' },
    });
    assert.ok(ready.success);
    const empty = ConvoReviewStartResponseSchema.safeParse({ status: 'empty' });
    assert.ok(empty.success);
  });

  it('parses convo-review turn shown chips', () => {
    const parsed = ConvoReviewTurnResponseSchema.safeParse({
      verdict: 'correct',
      shown: { chips: ['continue'], narration_eg: 'تمام' },
      done: false,
    });
    assert.ok(parsed.success);
    assert.equal(isConvoReviewPass('fits_context'), true);
    assert.equal(isConvoReviewPass('wrong_meaning'), false);
  });

  it('parses role-play start with scene mission', () => {
    const parsed = ConvoStartResponseSchema.safeParse({
      session_id: 'c1',
      title_tl: 'Um café, por favor',
      character_id: 'manuel',
      scene_mission: {
        intro_eg: 'اطلب مشروب',
        goals: [{ id: 'g1', label_eg: 'اطلب قهوة' }],
        done_ids: [],
      },
    });
    assert.ok(parsed.success);
    assert.equal(parsed.data.scene_mission?.goals[0]?.id, 'g1');
  });

  it('reads custom lesson metrics from a done event', () => {
    const lesson = chatLessonFromMetrics({
      lesson: {
        status: 'active',
        task_index: 1,
        block_index: 0,
        task_eg: 'اسأل عن الحساب',
        chips: [{ id: 'continue_lesson', label: 'نكمل الدرس' }],
      },
    });
    assert.ok(lesson);
    assert.equal(lesson?.task_index, 1);
    const metrics = ChatLessonMetricsSchema.safeParse(lesson);
    assert.ok(metrics.success);
  });

  it('parses hint and correction payloads', () => {
    assert.ok(
      ChatHintResponseSchema.safeParse({ tl: 'Um café', ar: 'قهوة' }).success,
    );
    assert.ok(
      ChatCorrectResponseSchema.safeParse({
        correction: {
          severity: 'error',
          corrected_tl: 'Bom dia',
          changes: [{ from: 'Bom', to: 'Bom' }],
        },
      }).success,
    );
  });
});

describe('mixed chat lines', () => {
  it('splits tagged Portuguese from Egyptian and maps to rt', () => {
    const lines = parsePtReply('قول <pt>Bom dia</pt> بأدب');
    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.kind, 'mix');
    const rt = chatLinesToRt(lines);
    assert.ok(rt.some((s) => s.lang === 'tl' && s.text.includes('Bom')));
    assert.ok(rt.some((s) => s.lang === 'eg'));
  });
});
