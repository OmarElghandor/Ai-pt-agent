import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

describe('B2 · min-app-version', () => {
  it('exposes a public GET route', () => {
    const file = path.join(
      process.cwd(),
      'app/api/v2/min-app-version/route.ts',
    );
    assert.ok(existsSync(file));
    const src = readFileSync(file, 'utf8');
    assert.match(src, /export async function GET/);
    assert.match(src, /x-app-version/);
    assert.match(src, /x-ui-locale/);
  });

  it('trusted origins include aztalkie scheme', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'lib/v2/auth/origins.ts'),
      'utf8',
    );
    assert.match(src, /MOBILE_APP_SCHEME\s*=\s*'aztalkie'/);
    assert.match(src, /MOBILE_APP_SCHEME\}:\/\//);
  });

  it('Better Auth loads the Expo plugin', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'lib/v2/auth/index.ts'),
      'utf8',
    );
    assert.match(src, /from '@better-auth\/expo'/);
    assert.match(src, /expo\(\)/);
    assert.match(src, /ui_locale/);
  });
});
