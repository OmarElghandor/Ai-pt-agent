import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const root = join(__dirname, '..');

describe('AP4 review + voices', () => {
  it('review has score bars and moment rewrite shortcut', () => {
    const src = readFileSync(
      join(root, 'components/v2/admin/LibraryReviewSection.tsx'),
      'utf8',
    );
    assert.match(src, /ScoreBar/);
    assert.match(src, /اقبل المستوى المقاس/);
    assert.match(src, /اكتبها تاني/);
    assert.match(src, /اعتمد المراجعة/);
  });

  it('voices page groups and env banner', () => {
    const src = readFileSync(
      join(root, 'app/(v2)/v2-admin/library/voices/page.tsx'),
      'utf8',
    );
    assert.match(src, /LibrarySubNav/);
    assert.match(src, /الـ IDs بتتقرا/);
    assert.match(src, /الطالب/);
    assert.match(src, /الـ pool/);
    assert.match(src, /الناقص بس/);
  });
});

describe('AP5 audio images publish', () => {
  it('remaining stages cover blocked audio, image cards, publish checklist', () => {
    const src = readFileSync(
      join(root, 'components/v2/admin/LibraryRemainingStages.tsx'),
      'utf8',
    );
    assert.match(src, /ابني الصوت/);
    assert.match(src, /احسب التكلفة/);
    assert.match(src, /audioBlocked/);
    assert.match(src, /انشر النسخة الجديدة/);
    assert.match(src, /بتعدّل نسخة جديدة/);
    assert.match(src, /الصور اختيارية/);
    assert.match(src, /ابني السطر ده تاني/);
  });
});
