import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { missingTranslationKeys } from '../../packages/shared/src/i18n/catalog.ts';

describe('i18n key parity', () => {
  it('ar-EG and en have the same keys', () => {
    const missing = missingTranslationKeys();
    assert.deepEqual(missing, []);
  });
});
