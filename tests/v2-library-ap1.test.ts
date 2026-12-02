import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeCreateEpisodeInput,
  CreateEpisodeError,
} from '../lib/v2/library/createEpisode';
import {
  bucketCounts,
  buildEpisodeRow,
  filterEpisodeRows,
  parseEpisodeFilters,
} from '../lib/v2/library/listEpisodes';
import { defaultStages } from '../lib/v2/library/stages';

describe('AP1 create episode input', () => {
  it('normalizes slug, format and level', () => {
    const out = normalizeCreateEpisodeInput({
      slug: '  Hello World!! ',
      format: 'phone_call',
      target_level: 3,
      title_ar: 'عنوان',
    });
    assert.equal(out.slug, 'hello-world');
    assert.equal(out.format, 'phone_call');
    assert.equal(out.target_level, 3);
    assert.equal(out.title_ar, 'عنوان');
  });

  it('rejects bad slug and level', () => {
    assert.throws(
      () => normalizeCreateEpisodeInput({ slug: 'x', format: 'situation' }),
      CreateEpisodeError,
    );
    assert.throws(
      () =>
        normalizeCreateEpisodeInput({
          slug: 'ok-slug',
          format: 'nope',
          target_level: 1,
        }),
      CreateEpisodeError,
    );
    assert.throws(
      () =>
        normalizeCreateEpisodeInput({
          slug: 'ok-slug',
          format: 'situation',
          target_level: 9,
        }),
      CreateEpisodeError,
    );
  });
});

describe('AP1 list filters and bucket counts', () => {
  const row = (
    slug: string,
    opts: Partial<Parameters<typeof buildEpisodeRow>[0]> & {
      title_ar?: string;
      format?: string;
      voices_missing?: string[];
    } = {},
  ) => {
    const stages = opts.stages ?? defaultStages();
    const built = buildEpisodeRow(
      {
        slug,
        version: 1,
        status: opts.status ?? 'draft',
        type: opts.type ?? 'story',
        format: opts.format ?? 'situation',
        target_level: opts.target_level ?? 1,
        sort_order: opts.sort_order ?? 1,
        title_ar: opts.title_ar ?? slug,
        title_tl: opts.title_tl ?? slug,
        stages,
        cast: (opts.voices_missing ?? []).map((k) => ({ voice_key: k })),
      },
      { number: 1, format: opts.format ?? 'situation', layout: 'transcript' },
      {},
    );
    return built;
  };

  it('filters by format, voices, and search q', () => {
    const rows = [
      row('cafe', { format: 'situation', title_ar: 'قهوة الصبح' }),
      row('call', {
        format: 'phone_call',
        type: 'podcast',
        title_ar: 'مكالمة',
        voices_missing: ['LIBRARY_VOICE_X'],
      }),
    ];
    // Force voices_status via missing env keys — castVoicesMissing with empty env
    // marks keys missing when env has no LIBRARY_VOICE_* mapping. Use filter on built fields.
    const withVoice = rows.map((r, i) =>
      i === 1 ? { ...r, voices_status: 'missing' as const, voices_missing: ['x'] } : r,
    );
    assert.deepEqual(
      filterEpisodeRows(withVoice, { format: 'phone_call' }).map((r) => r.slug),
      ['call'],
    );
    assert.deepEqual(
      filterEpisodeRows(withVoice, { voices: 'missing' }).map((r) => r.slug),
      ['call'],
    );
    assert.deepEqual(
      filterEpisodeRows(withVoice, { q: 'قهوة' }).map((r) => r.slug),
      ['cafe'],
    );
  });

  it('parses extended query filters and counts buckets', () => {
    const f = parseEpisodeFilters(
      new URLSearchParams(
        'format=chat&voices=missing&q=senhorio&stage=needs_review',
      ),
    );
    assert.equal(f.format, 'chat');
    assert.equal(f.voices, 'missing');
    assert.equal(f.q, 'senhorio');
    assert.equal(f.bucket, 'needs_review');

    const st = defaultStages();
    st.script.status = 'ready';
    const a = buildEpisodeRow({
      slug: 'a',
      version: 1,
      status: 'draft',
      type: 'story',
      target_level: 1,
      sort_order: 1,
      stages: st,
    });
    const pub = buildEpisodeRow({
      slug: 'b',
      version: 1,
      status: 'published',
      type: 'story',
      target_level: 1,
      sort_order: 2,
      stages: { ...defaultStages(), publish: { status: 'published', stale: false } },
    });
    const counts = bucketCounts([a, pub]);
    assert.equal(counts.needs_review, 1);
    assert.equal(counts.published, 1);
  });
});
