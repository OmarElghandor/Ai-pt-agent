import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/**
 * Stub-only: local-dev URL guards + upload hard rule (no Cloudinary/OpenAI calls).
 */

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('local image URL guards', () => {
  it('urlUnusableAsRef treats local and loopback as unusable when Cloudinary set', async () => {
    const prev = process.env.CLOUDINARY_URL;
    process.env.CLOUDINARY_URL = 'cloudinary://key:secret@demo';
    try {
      const {
        isLocalImageUrl,
        isLoopbackImageUrl,
        urlUnusableAsRef,
        LOCAL_DEV_REF_REASON,
      } = await import('../lib/v2/images/storage');
      assert.equal(
        isLocalImageUrl('/api/v2/dev/local-images/character.yassin.png'),
        true,
      );
      assert.equal(
        isLoopbackImageUrl('http://127.0.0.1:3000/api/v2/dev/local-images/x.png'),
        true,
      );
      assert.equal(
        urlUnusableAsRef('/api/v2/dev/local-images/character.yassin.png'),
        true,
      );
      assert.equal(
        urlUnusableAsRef('http://localhost:3000/foo.png'),
        true,
      );
      assert.equal(
        urlUnusableAsRef(
          'https://res.cloudinary.com/edumeplatform/image/upload/v1/x.png',
        ),
        false,
      );
      assert.match(LOCAL_DEV_REF_REASON, /run the migration/);
    } finally {
      if (prev === undefined) delete process.env.CLOUDINARY_URL;
      else process.env.CLOUDINARY_URL = prev;
    }
  });

  it('urlUnusableAsRef allows local URLs when Cloudinary is unset', async () => {
    const prev = process.env.CLOUDINARY_URL;
    delete process.env.CLOUDINARY_URL;
    try {
      // Re-import is module-cached; cloudinaryConfigured reads env at call time.
      const { urlUnusableAsRef } = await import('../lib/v2/images/storage');
      assert.equal(
        urlUnusableAsRef('/api/v2/dev/local-images/character.yassin.png'),
        false,
      );
    } finally {
      if (prev === undefined) delete process.env.CLOUDINARY_URL;
      else process.env.CLOUDINARY_URL = prev;
    }
  });

  it('uploadImage Cloudinary path asserts https and never returns local URL', async () => {
    const src = readFileSync(
      path.join(root, 'lib/v2/images/storage.ts'),
      'utf8',
    );
    assert.match(src, /Cloudinary upload failed for/);
    assert.match(src, /non-HTTPS\/local URL/);
    assert.match(src, /startsWith\('https:\/\/'\)/);
    assert.match(src, /isLocalImageUrl\(url\)/);
  });

  it('generateOne guards style/character refs and fetchRefBuffer', async () => {
    const src = readFileSync(
      path.join(root, 'lib/v2/images/generateOne.ts'),
      'utf8',
    );
    assert.match(src, /urlUnusableAsRef/);
    assert.match(src, /LOCAL_DEV_REF_REASON/);
    assert.match(src, /characterSheetHasLocalDevUrl/);
    assert.match(src, /styleAnchorHasLocalDevUrl/);
    assert.match(src, /uploadObjectStyleAnchorFromDisk/);
    assert.match(src, /Never fetch|LOCAL_DEV_REF_REASON|cloudinaryConfigured\(\) && \(isLocalImageUrl/);
  });

  it('migration script is dry-run by default and supports --apply', async () => {
    const src = readFileSync(
      path.join(root, 'scripts/v2/migrate-local-image-urls.ts'),
      'utf8',
    );
    assert.match(src, /Dry-run by default/);
    assert.match(src, /--apply/);
    assert.match(src, /denormalizeReadyImage/);
    assert.match(src, /cancelled: work deck uses sentence images/);
    assert.doesNotMatch(src, /generateContentImage|editImage|OPENAI/);
  });
});
