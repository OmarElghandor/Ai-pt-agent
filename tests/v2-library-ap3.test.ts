import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const root = join(__dirname, '..');

describe('AP3 script + tokens UI', () => {
  it('script section has empty estimate, hook star, browser speech, warnings filter', () => {
    const src = readFileSync(
      join(root, 'components/v2/admin/LibraryScriptSection.tsx'),
      'utf8',
    );
    assert.match(src, /ولّد السكريبت/);
    assert.match(src, /speechSynthesis/);
    assert.match(src, /السطور اللي فيها تحذيرات/);
    assert.match(src, /الناتج الخام/);
    assert.match(src, /hook_line/);
    assert.match(src, /اكتب السطر ده تاني/);
  });

  it('tokens section has popover fields, star counter, hand-edit dot', () => {
    const src = readFileSync(
      join(root, 'components/v2/admin/LibraryTokensSection.tsx'),
      'utf8',
    );
    assert.match(src, /حلّل الكلمات/);
    assert.match(src, /STAR_MAX/);
    assert.match(src, /hand_edited/);
    assert.match(src, /دمج مع اللي بعده/);
    assert.match(src, /المعنى في السياق/);
  });
});
