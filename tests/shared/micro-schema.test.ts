import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MicroEnsureStatusSchema,
  MicroProgressBodySchema,
  MicroSeriesDetailSchema,
  MicroSeriesListSchema,
  boxToPixels,
  compareClipsByLevelThenOrder,
  groupByLevel,
  minLevel,
  sceneBoxLeftAtWidth,
  visibleArabic,
} from '../../packages/shared/src/index.ts';

describe('micro contracts', () => {
  it('parses the series listing with posters and finished clips', () => {
    const parsed = MicroSeriesListSchema.safeParse({
      all: [
        {
          slug: 'greetings',
          order: 1,
          title_ar: 'سلامات',
          title_tl: 'olá',
          clip_count: 2,
          status: 'ready',
          finished_count: 0,
          levels: [1],
          thumb_url: null,
          sample_tls: ['olá · adeus'],
        },
      ],
      finished_clips: [
        {
          id: 'c1',
          slug: 'ola-adeus',
          series_slug: 'greetings',
          title_ar: 'أهلاً',
          title_tl: 'olá',
          level: 1,
        },
      ],
    });
    assert.equal(parsed.success, true);
  });

  it('parses a playable series payload', () => {
    const parsed = MicroSeriesDetailSchema.safeParse({
      series: { slug: 'greetings', title_ar: 'سلامات', official_deck_id: null },
      clips: [
        {
          id: 'c1',
          slug: 'ola-adeus',
          layout: 'pairs',
          level: 1,
          title_tl: 'olá · adeus',
          title_ar: 'أهلاً',
          lines: [{ item_id: 'p.ola', tl: 'olá', ar: 'أهلاً' }],
          revealed_count: 0,
          finished: false,
        },
      ],
    });
    assert.equal(parsed.success, true);
  });

  it('requires a progress action', () => {
    assert.equal(
      MicroProgressBodySchema.safeParse({
        revealed_count: 1,
        finished: true,
      }).success,
      false,
    );
    assert.equal(
      MicroProgressBodySchema.safeParse({
        action: 'reveal',
        revealed_count: 2,
      }).success,
      true,
    );
  });

  it('parses ensure status', () => {
    assert.equal(
      MicroEnsureStatusSchema.safeParse({ status: 'generating' }).success,
      true,
    );
  });
});

describe('micro helpers', () => {
  it('hides unrevealed Arabic', () => {
    assert.deepEqual(
      visibleArabic(
        [
          { ar: 'واحد' },
          { ar: 'اتنين' },
        ],
        1,
      ),
      ['واحد', null],
    );
  });

  it('maps scene boxes to the same fraction of any width', () => {
    const box = { x: 0.25, y: 0.1, w: 0.2, h: 0.2 };
    const a = sceneBoxLeftAtWidth(box, 360);
    const b = sceneBoxLeftAtWidth(box, 430);
    assert.equal(a / 360, b / 430);
    assert.equal(boxToPixels(box, 360, 270).left, 90);
  });

  it('orders clips by level then series then outline', () => {
    const rows = [
      { level: 2, series_order: 1, order: 1 },
      { level: 1, series_order: 2, order: 1 },
      { level: 1, series_order: 1, order: 2 },
    ].sort(compareClipsByLevelThenOrder);
    assert.deepEqual(
      rows.map((r) => `${r.level}:${r.series_order}:${r.order}`),
      ['1:1:2', '1:2:1', '2:1:1'],
    );
    assert.equal(minLevel([3, 1, 2]), 1);
    assert.equal(groupByLevel([{ level: 2 }, { level: 1 }])[0]?.level, 1);
  });
});
