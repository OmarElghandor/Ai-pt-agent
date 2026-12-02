import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  buildDailyBars,
  buildEpisodeCostTable,
  inMonth,
  monthKey,
} from '../lib/v2/library/costSummary';

const root = join(__dirname, '..');

describe('AP6 cost summary helpers', () => {
  it('buckets jobs by day and builds episode table', () => {
    const month = '2026-11';
    assert.equal(monthKey(new Date('2026-11-15T12:00:00Z')), '2026-11');
    assert.equal(inMonth('2026-11-02T00:00:00Z', month), true);
    assert.equal(inMonth('2026-10-31T00:00:00Z', month), false);

    const daily = buildDailyBars(
      [
        {
          kind: 'library_script',
          episode_slug: 'a',
          usd: 0.1,
          at: '2026-11-02T10:00:00Z',
        },
        {
          kind: 'library_tokens',
          episode_slug: 'a',
          usd: 0.05,
          at: '2026-11-02T11:00:00Z',
        },
        {
          kind: 'library_audio_line',
          episode_slug: 'a',
          usd: 0,
          chars: 1200,
          at: '2026-11-03T09:00:00Z',
        },
        {
          kind: 'library_image',
          episode_slug: 'b',
          usd: 0.2,
          at: '2026-10-01T09:00:00Z',
        },
      ],
      month,
    );
    assert.equal(daily.length, 2);
    assert.equal(daily[0].script_usd, 0.1);
    assert.equal(daily[0].tokens_usd, 0.05);
    assert.equal(daily[1].elevenlabs_chars, 1200);

    const table = buildEpisodeCostTable(
      [
        {
          slug: 'a',
          costs: { text_usd: 0.15, audio_usd: 0.01, image_usd: 0 },
        },
        { slug: 'b', costs: { total_usd: 0.5 } },
      ],
      { a: 0.15 },
    );
    assert.equal(table[0].slug, 'b');
    assert.equal(table.find((r) => r.slug === 'a')?.text_usd, 0.15);
  });

  it('moments and cost pages use LibrarySubNav', () => {
    for (const f of [
      'app/(v2)/v2-admin/library/moments/page.tsx',
      'app/(v2)/v2-admin/library/cost/page.tsx',
    ]) {
      const src = readFileSync(join(root, f), 'utf8');
      assert.match(src, /LibrarySubNav/, f);
    }
    const cost = readFileSync(
      join(root, 'app/(v2)/v2-admin/library/cost/page.tsx'),
      'utf8',
    );
    assert.match(cost, /ElevenLabs/);
    assert.match(cost, /episode_table/);
    assert.match(cost, /type=\"month\"/);
  });
});
