import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  MeSummarySchema,
  missingTranslationKeys,
} from '../packages/shared/src/index.ts';
import {
  entitlementPatchFromRevenueCat,
} from '../lib/v2/entitlements/applyEvent.ts';
import { evaluatePaywallVisible } from '../lib/v2/entitlements/paywallGate.ts';
import {
  STREAK_PROMO_GRANT_DAYS,
  STREAK_PROMO_MIN_DAYS,
  shouldGrantStreakPromoTrial,
} from '../lib/v2/entitlements/store.ts';
import {
  constantTimeEquals,
  matchesAuthSecret,
} from '../lib/v2/entitlements/secret.ts';
import * as learnerEntitlementsRoute from '../app/api/v2/entitlements/route.ts';
import { POST as adminGrantEntitlement } from '../app/api/v2/admin/entitlements/[userId]/route.ts';
import { POST as revenueCatWebhook } from '../app/api/v2/webhooks/revenuecat/route.ts';

const root = process.cwd();

describe('RevenueCat webhook lifecycle events', () => {
  const now = new Date('2026-12-22T00:00:00.000Z');
  const futureMs = Date.parse('2027-01-05T00:00:00.000Z');
  const pastMs = Date.parse('2026-12-01T00:00:00.000Z');

  it('INITIAL_PURCHASE with trial sets active + trial + will_renew', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_trial',
        type: 'INITIAL_PURCHASE',
        app_user_id: 'u1',
        product_id: 'talkie_yearly',
        store: 'APP_STORE',
        period_type: 'TRIAL',
        expiration_at_ms: futureMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.period_type, 'trial');
    assert.equal(patch!.platform, 'ios');
    assert.equal(patch!.will_renew, true);
    assert.equal(patch!.billing_issue, false);
  });

  it('RENEWAL converts trial to normal period_type', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_ren',
        type: 'RENEWAL',
        app_user_id: 'u1',
        product_id: 'talkie_yearly',
        store: 'PLAY_STORE',
        expiration_at_ms: futureMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.period_type, 'normal');
    assert.equal(patch!.platform, 'android');
    assert.equal(patch!.will_renew, true);
    assert.equal(patch!.billing_issue, false);
  });

  it('CANCELLATION keeps access until period end and stops auto-renew', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_cancel',
        type: 'CANCELLATION',
        app_user_id: 'u1',
        store: 'APP_STORE',
        cancel_reason: 'UNSUBSCRIBE',
        expiration_at_ms: futureMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.will_renew, false);
    assert.equal(patch!.period_type, undefined);
  });

  it('CANCELLATION with CUSTOMER_SUPPORT (refund) expires immediately', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_refund',
        type: 'CANCELLATION',
        app_user_id: 'u1',
        store: 'APP_STORE',
        cancel_reason: 'CUSTOMER_SUPPORT',
        expiration_at_ms: futureMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'expired');
    assert.equal(patch!.will_renew, false);
    assert.equal(patch!.expires_at?.toISOString(), now.toISOString());
  });

  it('BILLING_ISSUE keeps active during grace period and sets billing_issue flag', () => {
    const graceMs = Date.parse('2026-12-29T00:00:00.000Z');
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_billing',
        type: 'BILLING_ISSUE',
        app_user_id: 'u1',
        store: 'PLAY_STORE',
        expiration_at_ms: pastMs,
        grace_period_expiration_at_ms: graceMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.billing_issue, true);
    assert.equal(patch!.expires_at?.toISOString(), new Date(graceMs).toISOString());
  });

  it('EXPIRATION expires and preserves existing period_type when omitted', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_exp',
        type: 'EXPIRATION',
        app_user_id: 'u1',
        store: 'APP_STORE',
        expiration_at_ms: pastMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'expired');
    assert.equal(patch!.period_type, undefined);
    assert.equal(patch!.will_renew, false);
    assert.equal(patch!.billing_issue, false);
  });

  it('PRODUCT_CHANGE keeps active and updates product_id', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_pc',
        type: 'PRODUCT_CHANGE',
        app_user_id: 'u1',
        product_id: 'talkie_monthly',
        store: 'APP_STORE',
        expiration_at_ms: futureMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.product_id, 'talkie_monthly');
    assert.equal(patch!.will_renew, true);
  });

  it('UNCANCELLATION restores will_renew', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_uncancel',
        type: 'UNCANCELLATION',
        app_user_id: 'u1',
        store: 'APP_STORE',
        expiration_at_ms: futureMs,
      },
      now,
    );
    assert.ok(patch);
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.will_renew, true);
  });

  it('TEST event returns null patch', () => {
    assert.equal(
      entitlementPatchFromRevenueCat({ type: 'TEST', app_user_id: 'u1' }, now),
      null,
    );
  });

  it('webhook rejects missing or wrong secret with 401', async () => {
    const prevEnabled = process.env.V2_ENABLED;
    const prevSecret = process.env.REVENUECAT_WEBHOOK_SECRET;
    process.env.V2_ENABLED = 'true';
    process.env.REVENUECAT_WEBHOOK_SECRET = 'expected-secret';
    try {
      const wrong = await revenueCatWebhook(
        new Request('http://localhost/api/v2/webhooks/revenuecat', {
          method: 'POST',
          headers: { authorization: 'Bearer wrong-secret' },
          body: JSON.stringify({ event: { type: 'TEST' } }),
        }),
      );
      assert.equal(wrong.status, 401);

      const okTest = await revenueCatWebhook(
        new Request('http://localhost/api/v2/webhooks/revenuecat', {
          method: 'POST',
          headers: { authorization: 'Bearer expected-secret' },
          body: JSON.stringify({ event: { type: 'TEST' } }),
        }),
      );
      assert.equal(okTest.status, 200);
      const json = (await okTest.json()) as { ok: boolean; skipped?: string };
      assert.equal(json.ok, true);
      assert.equal(json.skipped, 'test');
    } finally {
      process.env.V2_ENABLED = prevEnabled;
      if (prevSecret == null) delete process.env.REVENUECAT_WEBHOOK_SECRET;
      else process.env.REVENUECAT_WEBHOOK_SECRET = prevSecret;
    }
  });
});

describe('paywall server gate (O3=c)', () => {
  const now = new Date('2026-12-22T12:00:00Z');

  it('stays hidden by default', () => {
    assert.equal(
      evaluatePaywallVisible({ enabledFlag: false, now }),
      false,
    );
  });

  it('shows when enabledFlag is true', () => {
    assert.equal(
      evaluatePaywallVisible({ enabledFlag: true, now }),
      true,
    );
  });

  it('shows once launchDate is reached', () => {
    assert.equal(
      evaluatePaywallVisible({
        enabledFlag: false,
        launchDateIso: '2026-12-25T00:00:00Z',
        now,
      }),
      false,
    );
    assert.equal(
      evaluatePaywallVisible({
        enabledFlag: false,
        launchDateIso: '2026-12-20T00:00:00Z',
        now,
      }),
      true,
    );
  });

  it('shows once userCount reaches minUsers', () => {
    assert.equal(
      evaluatePaywallVisible({
        enabledFlag: false,
        minUsers: 500,
        userCount: 499,
        now,
      }),
      false,
    );
    assert.equal(
      evaluatePaywallVisible({
        enabledFlag: false,
        minUsers: 500,
        userCount: 500,
        now,
      }),
      true,
    );
  });

  it('shows for preview/reviewer emails even when globally hidden', () => {
    assert.equal(
      evaluatePaywallVisible({
        enabledFlag: false,
        userEmail: 'Reviewer@Example.com',
        previewEmails: ['reviewer@example.com'],
        now,
      }),
      true,
    );
  });
});

describe('10-day streak promo trial (O4 / Q2)', () => {
  const now = new Date('2026-12-22T00:00:00Z');

  it('grants +14 days at streak 10 when never granted before', () => {
    assert.equal(STREAK_PROMO_MIN_DAYS, 10);
    assert.equal(STREAK_PROMO_GRANT_DAYS, 14);
    const res = shouldGrantStreakPromoTrial({
      streakCurrent: 10,
      existing: null,
      now,
    });
    assert.equal(res.grant, true);
    if (res.grant) {
      assert.equal(
        res.expiresAt.toISOString(),
        '2027-01-05T00:00:00.000Z',
      );
    }
  });

  it('does not grant below 10 days', () => {
    const res = shouldGrantStreakPromoTrial({
      streakCurrent: 9,
      existing: null,
      now,
    });
    assert.equal(res.grant, false);
  });

  it('never grants a second promo trial', () => {
    const res = shouldGrantStreakPromoTrial({
      streakCurrent: 20,
      existing: {
        status: 'expired',
        source: 'promo',
        promo_trial_granted_at: new Date('2026-11-01T00:00:00Z'),
      },
      now,
    });
    assert.equal(res.grant, false);
  });

  it('never overwrites an active paid store/web subscription', () => {
    const res = shouldGrantStreakPromoTrial({
      streakCurrent: 12,
      existing: {
        status: 'active',
        source: 'app_store',
        expires_at: new Date('2027-06-01T00:00:00Z'),
      },
      now,
    });
    assert.equal(res.grant, false);
  });
});

describe('MeSummarySchema entitlement + usage limits', () => {
  it('parses summary with entitlement and both tier limits', () => {
    const parsed = MeSummarySchema.safeParse({
      name: 'Omar',
      gender: 'm',
      onboarded: true,
      target_lang: 'pt-PT',
      current_day: 1,
      current_day_title_ar: 'درس',
      current_day_title_tl: 'Aula',
      bakra: false,
      completed_days: 0,
      current_day_steps: null,
      streak: {
        current: 1,
        best: 1,
        today_counts: true,
        grace_left: 2,
        grace_line: null,
      },
      levels: { understood: 0, said: 0 },
      deck: { left: 0, total: 0, done: false },
      review: null,
      mastery: {
        mastered_words: 0,
        mastered_phrases: 0,
        recalled: 0,
        reviewing: 0,
        mastered_today: 0,
        line_eg: '',
      },
      weak_spots: [],
      last_conversation: null,
      suggestion: null,
      weeks: {},
      entitlement: {
        tier: 'subscriber',
        active: false,
        status: 'none',
        period_type: null,
        platform: 'unknown',
        product_id: null,
        expires_at: null,
        will_renew: false,
        billing_issue: false,
        paywall_visible: false,
      },
      usage: {
        tier: 'subscriber',
        day: '2026-12-22',
        timezone: 'Africa/Cairo',
        kinds: {},
        limits: {
          free: { chat_turns: 40 },
          subscriber: { chat_turns: 200 },
        },
      },
    });
    assert.equal(parsed.success, true);
  });
});

describe('store compliance static checks (26-paywall §2)', () => {
  const screenSrc = readFileSync(
    path.join(root, 'apps/mobile/src/paywall/PaywallScreen.tsx'),
    'utf8',
  );
  const purchasesSrc = readFileSync(
    path.join(root, 'apps/mobile/src/paywall/purchases.ts'),
    'utf8',
  );
  const arPaywall = readFileSync(
    path.join(root, 'packages/shared/i18n/ar-EG/paywall.json'),
    'utf8',
  );
  const enPaywall = readFileSync(
    path.join(root, 'packages/shared/i18n/en/paywall.json'),
    'utf8',
  );

  it('contains no hardcoded prices or trial lengths', () => {
    const screenLogicAndJsx = screenSrc.split('const styles = StyleSheet.create')[0] ?? screenSrc;
    const forbidden = [
      /\b1799\b/,
      /1,799/,
      /\b1299\b/,
      /1,299/,
      /\b300\b/,
      /\bEGP\b/,
      /ج\.م/,
      /\b14\b/,
      /١٤/,
      /talkie_premium_6m/,
    ];
    for (const [label, content] of [
      ['PaywallScreen.tsx (logic+JSX)', screenLogicAndJsx],
      ['purchases.ts', purchasesSrc],
      ['ar-EG/paywall.json', arPaywall],
      ['en/paywall.json', enPaywall],
    ] as const) {
      for (const re of forbidden) {
        assert.equal(re.test(content), false, `${label} matched forbidden ${re}`);
      }
    }
  });

  it('contains no anti-steering wording', () => {
    const forbidden = [/instapay/i, /vodafone/i, /aztalkie\.com/i];
    for (const [label, content] of [
      ['PaywallScreen.tsx', screenSrc],
      ['ar-EG/paywall.json', arPaywall],
      ['en/paywall.json', enPaywall],
    ] as const) {
      for (const re of forbidden) {
        assert.equal(re.test(content), false, `${label} matched anti-steering ${re}`);
      }
    }
  });

  it('renders billedPrice strictly larger than secondary per-month and trial lines', () => {
    const billed = screenSrc.match(/billedPrice:\s*\{[^}]*fontSize:\s*(\d+)/);
    const monthly = screenSrc.match(/monthlyPrice:\s*\{[^}]*fontSize:\s*(\d+)/);
    const trial = screenSrc.match(/trialLine:\s*\{[^}]*fontSize:\s*(\d+)/);
    assert.ok(billed && monthly && trial, 'expected fontSize styles for price hierarchy');
    assert.ok(Number(billed[1]) > Number(monthly[1]));
    assert.ok(Number(billed[1]) > Number(trial[1]));
  });

  it('renders close button immediately with no delayed timeout', () => {
    assert.match(screenSrc, /closeBtn/);
    assert.equal(/setTimeout.*close/i.test(screenSrc), false);
    assert.match(screenSrc, /paddingTop:\s*insets\.top/);
  });

  it('keeps ar-EG and en translation keys in parity', () => {
    assert.deepEqual(missingTranslationKeys(), []);
  });
});

describe('RF1 · manual entitlement grant moved to admin route', () => {
  it('constantTimeEquals and matchesAuthSecret behave strictly', () => {
    assert.equal(constantTimeEquals('abc', 'abc'), true);
    assert.equal(constantTimeEquals('abc', 'abd'), false);
    assert.equal(constantTimeEquals('abc', 'ab'), false);

    assert.equal(matchesAuthSecret('Bearer my-secret', 'my-secret'), true);
    assert.equal(matchesAuthSecret('my-secret', 'my-secret'), true);
    assert.equal(matchesAuthSecret('Bearer wrong', 'my-secret'), false);
    assert.equal(matchesAuthSecret('Bearer my-secret', ''), false);
    assert.equal(matchesAuthSecret('', 'my-secret'), false);
  });

  it('learner /api/v2/entitlements exposes GET only (no POST)', () => {
    assert.equal(typeof learnerEntitlementsRoute.GET, 'function');
    assert.equal('POST' in learnerEntitlementsRoute, false);
  });

  it('admin grant route rejects bad/missing secret, validates expires_at, and accepts valid secret', async () => {
    const prevEnabled = process.env.V2_ENABLED;
    const prevSecret = process.env.V2_ENTITLEMENTS_GRANT_SECRET;
    process.env.V2_ENABLED = 'true';
    try {
      delete process.env.V2_ENTITLEMENTS_GRANT_SECRET;
      const missingEnv = await adminGrantEntitlement(
        new Request('http://localhost/api/v2/admin/entitlements/u1', {
          method: 'POST',
          headers: { authorization: 'Bearer anything' },
          body: JSON.stringify({ months: 3 }),
        }),
        { params: Promise.resolve({ userId: 'u1' }) },
      );
      assert.equal(missingEnv.status, 403);

      process.env.V2_ENTITLEMENTS_GRANT_SECRET = 'admin-grant-secret';
      const wrongSecret = await adminGrantEntitlement(
        new Request('http://localhost/api/v2/admin/entitlements/u1', {
          method: 'POST',
          headers: { authorization: 'Bearer nope' },
          body: JSON.stringify({ months: 3 }),
        }),
        { params: Promise.resolve({ userId: 'u1' }) },
      );
      assert.equal(wrongSecret.status, 403);

      const blankUser = await adminGrantEntitlement(
        new Request('http://localhost/api/v2/admin/entitlements/%20', {
          method: 'POST',
          headers: { authorization: 'Bearer admin-grant-secret' },
          body: JSON.stringify({ months: 3 }),
        }),
        { params: Promise.resolve({ userId: '   ' }) },
      );
      assert.equal(blankUser.status, 400);

      const badExpiry = await adminGrantEntitlement(
        new Request('http://localhost/api/v2/admin/entitlements/u1', {
          method: 'POST',
          headers: { authorization: 'Bearer admin-grant-secret' },
          body: JSON.stringify({ expires_at: 'not-a-date' }),
        }),
        { params: Promise.resolve({ userId: 'u1' }) },
      );
      assert.equal(badExpiry.status, 400);

      const ok = await adminGrantEntitlement(
        new Request('http://localhost/api/v2/admin/entitlements/u1', {
          method: 'POST',
          headers: { authorization: 'Bearer admin-grant-secret' },
          body: JSON.stringify({ months: 3, source: 'promo', product_id: 'promo_test' }),
        }),
        { params: Promise.resolve({ userId: 'u1' }) },
      );
      assert.equal(ok.status, 200);
      const json = (await ok.json()) as { status?: string };
      assert.equal(typeof json.status, 'string');
    } finally {
      if (prevEnabled == null) delete process.env.V2_ENABLED;
      else process.env.V2_ENABLED = prevEnabled;
      if (prevSecret == null) delete process.env.V2_ENTITLEMENTS_GRANT_SECRET;
      else process.env.V2_ENTITLEMENTS_GRANT_SECRET = prevSecret;
    }
  });
});

describe('RF2 · no technical text on learner screens', () => {
  it('settings never renders raw product_id', () => {
    const src = readFileSync(
      path.join(root, 'apps/mobile/app/settings.tsx'),
      'utf8',
    );
    assert.equal(/plan:\s*entitlement\.product_id/.test(src), false);
    assert.equal(/>\{[^}]*product_id[^}]*\}</.test(src), false);
    assert.match(src, /entitlementPlanKind/);
    assert.match(src, /paywall\.planName\./);
  });

  it('onboarding routes errors through clientErrorMessage with a retry button and no HTTP text', () => {
    const src = readFileSync(
      path.join(root, 'apps/mobile/app/onboarding.tsx'),
      'utf8',
    );
    assert.equal(/`HTTP /.test(src), false);
    assert.equal(/e instanceof Error \? e\.message/.test(src), false);
    assert.match(src, /clientErrorMessage/);
    assert.match(src, /common\.retry/);
  });

  it('sign-in, google-sign-in, day chat, and micro screens never expose raw errors or dev hints', () => {
    const signIn = readFileSync(
      path.join(root, 'apps/mobile/app/sign-in.tsx'),
      'utf8',
    );
    assert.equal(/setError\(result\.error\.message/.test(signIn), false);

    const google = readFileSync(
      path.join(root, 'apps/mobile/src/lib/google-sign-in.ts'),
      'utf8',
    );
    assert.equal(/Run: adb reverse/.test(google), false);
    assert.equal(/Sign-in failed \(/.test(google), false);
    assert.equal(/Bad redirect from auth/.test(google), false);

    const chat = readFileSync(
      path.join(root, 'apps/mobile/app/day/[day]/chat.tsx'),
      'utf8',
    );
    assert.equal(/setError\('invalid_day'\)/.test(chat), false);

    const microHome = readFileSync(
      path.join(root, 'apps/mobile/src/micro/MicroTopicsHome.tsx'),
      'utf8',
    );
    assert.equal(/setError\(err\.error \?\?/.test(microHome), false);
    assert.equal(/slug:\s*firstErr\.slug/.test(microHome), false);

    const microPlayer = readFileSync(
      path.join(root, 'apps/mobile/src/micro/MicroSeriesPlayer.tsx'),
      'utf8',
    );
    assert.equal(/setError\(err\.error \?\?/.test(microPlayer), false);
  });
});
