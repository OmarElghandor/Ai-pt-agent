import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadLibrarySeed } from '../lib/v2/library/importFromContent';
import {
  planImport,
  summarizeImportPlan,
  type ImportExisting,
} from '../lib/v2/library/mergeImport';
import { buildEpisodeRow, castVoicesMissing } from '../lib/v2/library/listEpisodes';

describe('library catalog (26 briefs)', () => {
  it('seed has 26 briefs with format and layout', () => {
    const seed = loadLibrarySeed();
    assert.equal(seed.briefs.length, 26);
    for (const b of seed.briefs) {
      assert.ok(b.format, `format missing on ${b.slug}`);
      assert.ok(b.layout, `layout missing on ${b.slug}`);
    }
    const amigos = seed.briefs.find((b) => b.slug === 'amigos-rendas');
    assert.ok(amigos);
    assert.equal(amigos!.format, 'chat');
    assert.deepEqual(
      amigos!.cast.map((c) => c.voice_key).sort(),
      ['ines', 'nour'],
    );
    assert.ok(seed.briefs.some((b) => b.slug === 'aula-metro'));
    assert.ok(seed.voices.some((v) => v.key === 'duarte'));
  });

  it('import creates 26 drafts then second import changes nothing', () => {
    const seed = loadLibrarySeed();
    const empty: ImportExisting = {
      briefs: [],
      voices: [],
      moments: [],
      episodes: [],
      settingsExists: false,
    };
    const first = planImport(seed, empty);
    assert.equal(first.briefs.create.length, 26);
    assert.equal(first.episodes.create.length, 26);
    assert.ok(first.episodes.create.every((e) => e.format && e.layout));

    const after: ImportExisting = {
      briefs: first.briefs.create.map((b) => ({
        slug: b.slug,
        status: 'draft',
        admin_edited: false,
        source_hash: b.source_hash,
      })),
      voices: seed.voices.map((v) => ({ key: v.key })),
      moments: seed.moments.map((m) => ({ id: m.id })),
      episodes: seed.briefs.map((b) => ({ slug: b.slug })),
      settingsExists: true,
    };
    const second = planImport(seed, after);
    const sum = summarizeImportPlan(second);
    assert.equal(sum.briefs_created, 0);
    assert.equal(sum.briefs_updated, 0);
    assert.equal(sum.episodes_created, 0);
    assert.equal(sum.briefs_unchanged, 26);
  });

  it('an edited brief is skipped', () => {
    const seed = loadLibrarySeed();
    const one = seed.briefs[0]!;
    const existing: ImportExisting = {
      briefs: [
        {
          slug: one.slug,
          status: 'draft',
          admin_edited: true,
          source_hash: 'old',
        },
      ],
      voices: [],
      moments: [],
      episodes: [{ slug: one.slug }],
      settingsExists: true,
    };
    const plan = planImport(seed, existing);
    assert.ok(
      plan.briefs.skipped.some(
        (s) => s.slug === one.slug && s.reason === 'admin_edited',
      ),
    );
  });

  it('voices status counts missing keys from the cast', () => {
    const missing = castVoicesMissing(
      [{ voice_key: 'carlos' }, { voice_key: 'yassin' }],
      { LIBRARY_VOICE_CARLOS: 'x' } as NodeJS.ProcessEnv,
    );
    assert.deepEqual(missing, ['yassin']);
    const row = buildEpisodeRow(
      {
        slug: 'senhorio-chamada',
        version: 1,
        status: 'draft',
        type: 'podcast',
        format: 'phone_call',
        layout: 'stage',
        target_level: 3,
        sort_order: 9,
        cast: [{ voice_key: 'carlos' }, { voice_key: 'yassin' }],
      },
      { number: 9 },
      {} as NodeJS.ProcessEnv,
    );
    assert.equal(row.voices_status, 'missing');
    assert.equal(row.voices_missing.length, 2);
    assert.equal(row.format, 'phone_call');
    assert.equal(row.layout, 'stage');
  });
});
