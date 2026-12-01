import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { momentMinimum } from '../lib/v2/library/briefRules';
import { layoutFromFormat } from '../lib/v2/library/types';

const root = join(__dirname, '..');

describe('AP2 brief / frame helpers', () => {
  it('moment minimum matches 14g counters', () => {
    assert.equal(momentMinimum(1), 2);
    assert.equal(momentMinimum(3), 3);
    assert.equal(momentMinimum(5), 3);
  });

  it('layout derives from format for header chip', () => {
    assert.equal(layoutFromFormat('phone_call'), 'stage');
    assert.equal(layoutFromFormat('chat'), 'stage');
    assert.equal(layoutFromFormat('situation'), 'transcript');
  });

  it('episode page uses 14h simple JSON brief + lesson/images admin', () => {
    const page = readFileSync(
      join(root, 'app/(v2)/v2-admin/library/[slug]/page.tsx'),
      'utf8',
    );
    assert.match(page, /LibraryEpisodeSimpleAdmin/);
    assert.doesNotMatch(page, /LibraryBriefEditor/);

    const simple = readFileSync(
      join(root, 'components/v2/admin/LibraryEpisodeSimpleAdmin.tsx'),
      'utf8',
    );
    assert.match(simple, /ولّد الدرس/);
    assert.match(simple, /ولّد الصور/);
    assert.match(simple, /library-brief-json/);
    assert.match(simple, /library-episode-simple-admin/);
    assert.match(simple, /action: 'generate'/);
    assert.doesNotMatch(simple, /اعتمد البريف/);
    assert.doesNotMatch(simple, /LibraryEpisodeRail/);
    assert.doesNotMatch(simple, /مراحل الحلقة/);
  });

  it('full BriefEditor remains in repo for later restore', () => {
    const editor = readFileSync(
      join(root, 'components/v2/admin/LibraryBriefEditor.tsx'),
      'utf8',
    );
    assert.match(editor, /LibraryEpisodeRail/);
    assert.match(editor, /اعتمد البريف/);
  });
});
