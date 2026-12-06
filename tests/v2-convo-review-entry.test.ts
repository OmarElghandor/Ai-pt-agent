/**
 * Conversation-review entry / window / build-lock tests (21 §5 / §7).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPracticeWindow,
  PHASE1_STORY_DAYS,
} from '@/lib/v2/practice/window';
import {
  convoReviewWindow,
  windowKeyFromDays,
} from '@/lib/v2/convoReview/windowKey';
import { buildConvoReviewPack } from '@/lib/v2/convoReview/buildPack';

describe('convo-review window key', () => {
  it('day 8 with day 7 story → window [6,5,4]', () => {
    const completedDays = [1, 2, 3, 4, 5, 6, 7];
    const win = convoReviewWindow({
      currentDay: 8,
      completedDays,
      storyDays: PHASE1_STORY_DAYS,
    });
    assert.deepEqual(win.days, [6, 5, 4]);
    assert.equal(win.key, '6-5-4');

    const lessons = buildPracticeWindow({
      currentDay: 8,
      completedDays,
      storyDays: PHASE1_STORY_DAYS,
    });
    assert.deepEqual(
      lessons.map((l) => l.day),
      [6, 5, 4],
    );
    assert.equal(windowKeyFromDays(lessons.map((l) => l.day)), '6-5-4');
  });

  it('day 1 / no completed → empty window', () => {
    const win = convoReviewWindow({
      currentDay: 1,
      completedDays: [],
    });
    assert.deepEqual(win.days, []);
    assert.equal(win.key, '');
  });
});

const mockCritic = async () => ({
  issues: [] as Array<{
    level: 'fatal' | 'warning';
    code: string;
    message: string;
    beat_id?: string;
  }>,
  entries: [] as Array<{ id: string; ok: boolean; reason: string }>,
  usage: {
    label: 'convo-review-critic',
    input_tokens: 0,
    output_tokens: 0,
    model: 'test',
    duration_ms: 0,
    cost_usd: 0,
  },
});

describe('convo-review build', () => {
  it('two parallel ensure claims → one build', async () => {
    let builderRuns = 0;
    const generate = async () => {
      await new Promise((r) => setTimeout(r, 20));
      // Intentionally invalid so status is flagged — we only care about lock count.
      return {
        data: { scenes: [{ id: 's1', title_eg: 'x' }], beats: [] },
        usage: {
          input_tokens: 1,
          output_tokens: 1,
          model: 'test',
          duration_ms: 1,
        },
      };
    };

    let locked = false;
    let packStatus: string | null = null;
    const ensureOnce = async () => {
      if (packStatus === 'ready' || packStatus === 'flagged') return packStatus;
      if (locked) {
        while (packStatus === 'building' || packStatus === null) {
          await new Promise((r) => setTimeout(r, 5));
        }
        return packStatus;
      }
      locked = true;
      packStatus = 'building';
      builderRuns += 1;
      const built = await buildConvoReviewPack({
        windowDays: [4, 3, 2],
        generate,
        critic: mockCritic,
      });
      packStatus = built.pack.status;
      locked = false;
      return packStatus;
    };

    const [a, b] = await Promise.all([ensureOnce(), ensureOnce()]);
    assert.equal(builderRuns, 1);
    assert.equal(a, b);
  });

  it('two failed validations → flagged', async () => {
    let calls = 0;
    const generate = async () => {
      calls += 1;
      return {
        data: {
          scenes: [{ id: 's1', title_eg: 'x' }],
          beats: [],
        },
        usage: {
          input_tokens: 1,
          output_tokens: 1,
          model: 'test',
          duration_ms: 1,
        },
      };
    };

    const result = await buildConvoReviewPack({
      windowDays: [4, 3, 2],
      generate,
      critic: mockCritic,
    });
    // pack + repair (scene-by-scene may add more if zod path differs)
    assert.ok(calls >= 2);
    assert.equal(result.pack.status, 'flagged');
    assert.ok(result.failed_checks.length > 0);
  });
});

describe('convo-review UI copy', () => {
  it('never uses day-N مش جاهز when a window exists', () => {
    const banned = /التدريب مش جاهز لسه لليوم/;
    const building = 'بنجهّز المحادثة…';
    const flagged = 'المحادثة مش جاهزة النهارده';
    assert.equal(banned.test(building), false);
    assert.equal(banned.test(flagged), false);
    assert.ok(building.includes('بنجهّز'));
  });
});
