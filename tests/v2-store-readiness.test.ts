import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  COURSE_REGISTRY,
  courseSelectableForLearner,
} from '../packages/shared/src/courses.ts';
import { missingTranslationKeys } from '../packages/shared/src/i18n/catalog.ts';
import { authTrustedOrigins } from '../lib/v2/auth/origins';
import { USER_KEYED_V2_COLLECTIONS } from '../lib/v2/auth/userKeyedCollections';
import { revokeAppleTokensForUser } from '../lib/v2/auth/appleRevoke';
import { USAGE_LIMITS, limitFor } from '../lib/v2/usage/config';
import {
  nextLocalMidnightIso,
  usageDayKey,
} from '../lib/v2/usage/counters';
import { POST as revenueCatWebhook } from '../app/api/v2/webhooks/revenuecat/route';
import type { Db } from 'mongodb';

describe('store readiness courses', () => {
  it('keeps portugal live and english in dev', () => {
    assert.equal(
      COURSE_REGISTRY.find((c) => c.id === 'arz-pt-PT-portugal')?.status,
      'live',
    );
    assert.equal(COURSE_REGISTRY.find((c) => c.id === 'arz-en')?.status, 'dev');
  });

  it('rejects dev and private courses for learners', () => {
    assert.equal(courseSelectableForLearner('arz-pt-PT-portugal'), true);
    assert.equal(courseSelectableForLearner('arz-en'), false);
    assert.equal(courseSelectableForLearner('arz-de'), false);
    assert.equal(
      courseSelectableForLearner('arz-en', { admin: true }),
      false,
    );
  });
});

describe('store readiness security', () => {
  it('excludes Expo Go origins in production', () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const origins = authTrustedOrigins('https://aztalkie.com');
      assert.equal(
        origins.some((o) => o.startsWith('exp://')),
        false,
      );
    } finally {
      process.env.NODE_ENV = prev;
    }
  });

  it('fails closed when the RevenueCat webhook secret is missing', async () => {
    const prevEnabled = process.env.V2_ENABLED;
    const prevSecret = process.env.REVENUECAT_WEBHOOK_SECRET;
    process.env.V2_ENABLED = 'true';
    delete process.env.REVENUECAT_WEBHOOK_SECRET;
    try {
      const res = await revenueCatWebhook(
        new Request('http://localhost/api/v2/webhooks/revenuecat', {
          method: 'POST',
          headers: { authorization: 'Bearer anything' },
          body: JSON.stringify({ event: { type: 'TEST' } }),
        }),
      );
      assert.equal(res.status, 401);
    } finally {
      process.env.V2_ENABLED = prevEnabled;
      if (prevSecret == null) delete process.env.REVENUECAT_WEBHOOK_SECRET;
      else process.env.REVENUECAT_WEBHOOK_SECRET = prevSecret;
    }
  });

  it('deletes entitlements and usage counters with the account', () => {
    assert.ok(USER_KEYED_V2_COLLECTIONS.includes('v2_entitlements'));
    assert.ok(USER_KEYED_V2_COLLECTIONS.includes('v2_usage_counters'));
  });

  it('skips Apple revoke when Apple env is unset', async () => {
    const prevId = process.env.APPLE_CLIENT_ID;
    const prevSecret = process.env.APPLE_CLIENT_SECRET;
    delete process.env.APPLE_CLIENT_ID;
    delete process.env.APPLE_CLIENT_SECRET;
    const db = {
      collection() {
        throw new Error('should not read accounts without Apple env');
      },
    } as unknown as Db;
    try {
      const result = await revokeAppleTokensForUser(db, 'user-1');
      assert.equal(result.skipped, true);
      assert.equal(result.revoked, 0);
    } finally {
      if (prevId == null) delete process.env.APPLE_CLIENT_ID;
      else process.env.APPLE_CLIENT_ID = prevId;
      if (prevSecret == null) delete process.env.APPLE_CLIENT_SECRET;
      else process.env.APPLE_CLIENT_SECRET = prevSecret;
    }
  });
});

describe('usage limits config', () => {
  it('keeps every daily number in one config', () => {
    assert.equal(USAGE_LIMITS.free.chat_turns, 40);
    assert.equal(USAGE_LIMITS.subscriber.chat_turns, 200);
    assert.equal(USAGE_LIMITS.free.roleplay_calls, 3);
    assert.equal(USAGE_LIMITS.subscriber.roleplay_calls, 20);
    assert.equal(limitFor('free', 'mic_answers'), 30);
    assert.equal(limitFor('subscriber', 'explain_answers'), 80);
  });

  it('uses the learner local day, not UTC', () => {
    const instant = new Date('2026-12-19T22:30:00.000Z');
    assert.equal(usageDayKey(instant, 'Africa/Cairo'), '2026-12-20');
    assert.equal(usageDayKey(instant, 'UTC'), '2026-12-19');
  });

  it('resets at the next local midnight', () => {
    const instant = new Date('2026-06-01T20:30:00.000Z');
    const reset = new Date(nextLocalMidnightIso(instant, 'Africa/Cairo'));
    assert.equal(usageDayKey(reset, 'Africa/Cairo'), '2026-06-02');
    assert.ok(reset.getTime() > instant.getTime());
    const justBefore = new Date(reset.getTime() - 1000);
    assert.equal(usageDayKey(justBefore, 'Africa/Cairo'), '2026-06-01');
  });

  it('lets a subscriber pass the same used count that stops a free user', () => {
    const used = USAGE_LIMITS.free.chat_turns;
    assert.ok(used >= limitFor('free', 'chat_turns'));
    assert.ok(used < limitFor('subscriber', 'chat_turns'));
  });
});

describe('shared translations', () => {
  it('keeps ar-EG and en keys in sync', () => {
    assert.deepEqual(missingTranslationKeys(), []);
  });

  it('RF3 · mobile root layout has no literal string screen titles', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'apps/mobile/app/_layout.tsx'),
      'utf8',
    );
    assert.equal(/title:\s*['"`]/.test(src), false);
    assert.match(src, /useTranslation/);
  });
});
