import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MinAppVersionSchema,
  cmpSemver,
  needsForceUpdate,
} from '../../packages/shared/src/api/minAppVersion.ts';

describe('MB8 · min-app-version helpers', () => {
  it('parses the public response shape', () => {
    const parsed = MinAppVersionSchema.safeParse({
      ios: '0.1.0',
      android: '0.1.0',
      store: {
        ios: 'https://apps.apple.com/app/id000',
        android:
          'https://play.google.com/store/apps/details?id=com.aztalkie.app',
      },
    });
    assert.equal(parsed.success, true);
  });

  it('cmpSemver / needsForceUpdate', () => {
    assert.ok(cmpSemver('0.1.0', '0.2.0') < 0);
    assert.ok(cmpSemver('1.0.0', '0.9.9') > 0);
    assert.equal(cmpSemver('0.1.0', '0.1.0'), 0);
    assert.equal(needsForceUpdate('0.1.0', '0.2.0'), true);
    assert.equal(needsForceUpdate('0.2.0', '0.2.0'), false);
    assert.equal(needsForceUpdate('0.3.0', '0.2.0'), false);
  });
});
