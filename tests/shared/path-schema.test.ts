import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PathPayloadSchema } from '../../packages/shared/src/api/path.ts';
import { pathTileStatus } from '../../packages/shared/src/progress/pathTileStatus.ts';

const catalogDay = {
  day: 1,
  seq: 1,
  week: 1,
  title_tl: 'Olá',
  title_ar: 'أهلاً',
  situation_eg: 'تعارف',
  is_story: false,
  status: 'published' as const,
  href: '/day/1/chat',
};

describe('PathPayloadSchema', () => {
  it('still parses a catalog-only payload', () => {
    const parsed = PathPayloadSchema.safeParse({
      days: [catalogDay],
      target_lang: 'pt-PT',
      dev: false,
    });
    assert.equal(parsed.success, true);
  });

  it('accepts null situation_tl from live path rows', () => {
    const parsed = PathPayloadSchema.safeParse({
      days: [{ ...catalogDay, situation_tl: null }],
      target_lang: 'pt-PT',
      dev: false,
    });
    assert.equal(parsed.success, true);
  });

  it('parses additive learner fields and cover_url', () => {
    const parsed = PathPayloadSchema.safeParse({
      days: [
        {
          ...catalogDay,
          learner_status: 'in_progress',
          opens_on: null,
          practised: false,
          bakra: false,
          steps_done: 2,
          steps_total: 6,
        },
      ],
      target_lang: 'pt-PT',
      dev: false,
      current_day: 1,
      cover_url: 'https://example.test/cover.png',
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.current_day, 1);
      assert.equal(parsed.data.days[0]?.steps_done, 2);
    }
  });
});

describe('pathTileStatus', () => {
  it('marks completed days done and current day current', () => {
    assert.equal(
      pathTileStatus({
        learner_status: 'completed',
        href: '/day/1/chat',
        status: 'published',
      }),
      'done',
    );
    assert.equal(
      pathTileStatus(
        {
          learner_status: 'available',
          href: '/day/2/chat',
          status: 'published',
        },
        { isCurrent: true },
      ),
      'current',
    );
  });
});

describe('GET /api/v2/path learner merge', () => {
  it('route merges learner status and cover_url', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'app/api/v2/path/route.ts'),
      'utf8',
    );
    assert.match(src, /mergeLearnerPath/);
    assert.match(src, /cover_url/);
    assert.match(src, /current_day/);
  });
});
