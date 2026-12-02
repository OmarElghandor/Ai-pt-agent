import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  buildImageManifest,
  imageSpecForLibraryKind,
  isUsableImageUrl,
} from '../lib/v2/library/images';

const root = join(__dirname, '..');

describe('library image enqueue helpers', () => {
  it('builds library keys for stage vs transcript formats', () => {
    const portraits = buildImageManifest({
      slug: 'senhorio-chamada',
      type: 'podcast',
      format: 'phone_call',
      lines: [],
      cast: [
        { voice_key: 'yassin', learner: true },
        { voice_key: 'carlos' },
      ],
      intro_eg: 'مكالمة إيجار',
    });
    assert.equal(portraits.length, 2);
    assert.ok(portraits.every((r) => r.kind === 'portrait'));
    assert.ok(
      portraits[0].key.startsWith('library.pt-PT.senhorio-chamada.portrait-'),
    );

    const scenes = buildImageManifest({
      slug: 'cafe-manha',
      type: 'story',
      format: 'situation',
      lines: [{ scene: 1 }, { scene: 2 }, { scene: 1 }],
      intro_eg: 'في القهوة',
    });
    assert.equal(scenes.length, 2);
    assert.deepEqual(
      scenes.map((s) => s.key),
      [
        'library.pt-PT.cafe-manha.scene-1',
        'library.pt-PT.cafe-manha.scene-2',
      ],
    );
  });

  it('imageSpecForLibraryKind maps portrait vs scene', () => {
    const p = imageSpecForLibraryKind('portrait', 'a phone call mood');
    assert.equal(p.type, 'object');
    assert.ok(p.subject.includes('phone'));
    const s = imageSpecForLibraryKind('scene', 'cafe morning');
    assert.equal(s.type, 'scene');
  });

  it('rejects stub urls so topic regenerate is not skipped', () => {
    assert.equal(isUsableImageUrl('stub://generated/library.pt-PT.x'), false);
    assert.equal(isUsableImageUrl('https://res.cloudinary.com/x.png'), true);
    assert.equal(isUsableImageUrl('/api/v2/dev/local-images/x.png'), true);
    assert.equal(isUsableImageUrl(''), false);
  });

  it('enqueue clears url and always forces library jobs', () => {
    const src = readFileSync(join(root, 'lib/v2/library/images.ts'), 'utf8');
    assert.match(src, /url: null/);
    assert.match(src, /prompt_override: prompt/);
    assert.match(src, /force: true/);
    assert.match(src, /isUsableImageUrl/);
  });

  it('images route enqueues generate without stub urls', () => {
    const src = readFileSync(
      join(root, 'app/api/v2/admin/library/episodes/[slug]/images/route.ts'),
      'utf8',
    );
    assert.match(src, /enqueueLibraryEpisodeImages/);
    assert.match(src, /drainDeckImageJobs/);
    assert.match(src, /action: 'generate'/);
    assert.doesNotMatch(src, /stub:\/\/generated/);
  });

  it('images.ts enqueue sets prompt_override and day 0 jobs', () => {
    const src = readFileSync(join(root, 'lib/v2/library/images.ts'), 'utf8');
    assert.match(src, /enqueueLibraryEpisodeImages/);
    assert.match(src, /prompt_override: prompt/);
    assert.match(src, /day: 0/);
    assert.match(src, /source: 'library'/);
    assert.match(src, /V2JobModel/);
    assert.match(src, /V2ImageModel/);
  });

  it('runImageJobs handles source library with scenePrompt', () => {
    const src = readFileSync(
      join(root, 'lib/v2/generation/runImageJobs.ts'),
      'utf8',
    );
    assert.match(src, /input\.source === 'library'/);
    assert.match(src, /syncEpisodeImageUrls/);
    assert.match(src, /scenePrompt/);
  });

  it('admin UI is prompt + start job', () => {
    const src = readFileSync(
      join(root, 'components/v2/admin/LibraryRemainingStages.tsx'),
      'utf8',
    );
    assert.match(src, /ابدأ توليد الصور/);
    assert.match(src, /وصف الصورة \(brief\)/);
    assert.match(src, /action: 'generate'/);
    assert.doesNotMatch(src, /المواصفات/);
    assert.doesNotMatch(src, /stub:\/\/generated/);
  });
});
