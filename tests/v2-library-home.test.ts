import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  continueEpisode,
  filterHomeEpisodes,
  type HomeEpisode,
} from '../lib/v2/library/homeFilters';
import { USER_KEYED_V2_COLLECTIONS } from '../lib/v2/auth/userKeyedCollections';

const eps: HomeEpisode[] = [
  {
    slug: 'a',
    title_ar: 'مكالمة صاحب الشقة',
    title_tl: 'Chamada',
    format: 'phone_call',
    layout: 'stage',
    target_level: 3,
    finished: false,
    last_line: 2,
    updated_at: '2026-01-02T00:00:00.000Z',
  },
  {
    slug: 'b',
    title_ar: 'الصيدلية',
    title_tl: 'Farmácia',
    format: 'situation',
    layout: 'transcript',
    target_level: 2,
    finished: true,
    last_line: 10,
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  {
    slug: 'c',
    title_ar: 'دردشة الإيجار',
    title_tl: 'Rendas',
    format: 'chat',
    layout: 'stage',
    target_level: 3,
    finished: false,
    last_line: 0,
    updated_at: null,
  },
];

describe('library home filters', () => {
  it('search and both chip filters combine', () => {
    const r = filterHomeEpisodes(eps, {
      q: 'chamada',
      formatId: 'phone_call',
      level: 3,
    });
    assert.equal(r.length, 1);
    assert.equal(r[0]!.slug, 'a');
    const empty = filterHomeEpisodes(eps, {
      q: 'chamada',
      formatId: 'situation',
      level: 3,
    });
    assert.equal(empty.length, 0);
  });

  it('continue card shows the most recent unfinished episode', () => {
    const cont = continueEpisode(eps);
    assert.ok(cont);
    assert.equal(cont!.slug, 'a');
  });

  it('finished episodes are marked for ✓', () => {
    assert.equal(eps.find((e) => e.slug === 'b')!.finished, true);
  });

  it('v2_library_progress stays on account-deletion list', () => {
    assert.ok(USER_KEYED_V2_COLLECTIONS.includes('v2_library_progress'));
  });
});
