import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_OFFERING_ID,
  EntitlementsResponseSchema,
  PREMIUM_ENTITLEMENT_ID,
  addIsoDuration,
  defaultSelectedPlanId,
  entitlementPlanKind,
  i18nResourcesFor,
  isEntitlementActive,
  parseIsoDuration,
  planPeriodFromPackage,
  resolvePlanTrialDisplay,
  sortPlans,
} from '../../packages/shared/src/index.ts';
import { entitlementPatchFromRevenueCat } from '../../lib/v2/entitlements/applyEvent.ts';

describe('isEntitlementActive', () => {
  it('requires active status and future expiry', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    assert.equal(
      isEntitlementActive(
        { status: 'active', expires_at: '2026-12-01T00:00:00Z' },
        now,
      ),
      true,
    );
    assert.equal(
      isEntitlementActive(
        { status: 'active', expires_at: '2026-01-01T00:00:00Z' },
        now,
      ),
      false,
    );
    assert.equal(
      isEntitlementActive({ status: 'active', expires_at: null }, now),
      true,
    );
    assert.equal(isEntitlementActive({ status: 'none' }, now), false);
  });
});

describe('entitlementPatchFromRevenueCat', () => {
  it('maps INITIAL_PURCHASE trial to active with period_type trial', () => {
    const patch = entitlementPatchFromRevenueCat(
      {
        id: 'evt_1',
        type: 'INITIAL_PURCHASE',
        app_user_id: 'user_abc',
        product_id: 'talkie_yearly',
        store: 'APP_STORE',
        period_type: 'TRIAL',
        expiration_at_ms: Date.parse('2027-01-01T00:00:00Z'),
      },
      new Date('2026-12-18T00:00:00Z'),
    );
    assert.ok(patch);
    assert.equal(patch!.user_id, 'user_abc');
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.source, 'app_store');
    assert.equal(patch!.platform, 'ios');
    assert.equal(patch!.period_type, 'trial');
    assert.equal(patch!.will_renew, true);
    assert.equal(patch!.billing_issue, false);
  });

  it('maps EXPIRATION to expired', () => {
    const patch = entitlementPatchFromRevenueCat({
      type: 'EXPIRATION',
      app_user_id: 'user_abc',
      store: 'PLAY_STORE',
      expiration_at_ms: Date.parse('2025-01-01T00:00:00Z'),
    });
    assert.equal(patch!.status, 'expired');
    assert.equal(patch!.source, 'play_store');
    assert.equal(patch!.platform, 'android');
    assert.equal(patch!.will_renew, false);
  });

  it('skips missing app_user_id', () => {
    assert.equal(entitlementPatchFromRevenueCat({ type: 'RENEWAL' }), null);
  });
});

describe('plan helpers', () => {
  it('exports config-driven entitlement and offering ids', () => {
    assert.equal(PREMIUM_ENTITLEMENT_ID, 'premium');
    assert.equal(DEFAULT_OFFERING_ID, 'default');
  });

  it('parses and adds ISO-8601 durations', () => {
    assert.deepEqual(parseIsoDuration('P14D'), { value: 14, unit: 'day' });
    assert.deepEqual(parseIsoDuration('P2W'), { value: 2, unit: 'week' });
    assert.deepEqual(parseIsoDuration('P1M'), { value: 1, unit: 'month' });
    assert.equal(parseIsoDuration('bad'), null);

    const start = new Date('2026-12-01T10:00:00.000Z');
    const after14d = addIsoDuration(start, 'P14D');
    assert.equal(after14d?.toISOString(), '2026-12-15T10:00:00.000Z');
    const after2w = addIsoDuration(start, 'P2W');
    assert.equal(after2w?.toISOString(), '2026-12-15T10:00:00.000Z');
  });

  it('sorts plans with annual first and selects annual by default', () => {
    const sorted = sortPlans([
      { id: 'm', periodKind: planPeriodFromPackage('MONTHLY', 'P1M') },
      { id: 'q', periodKind: planPeriodFromPackage('THREE_MONTH', 'P3M') },
      { id: 's', periodKind: planPeriodFromPackage('SIX_MONTH', 'P6M') },
      { id: 'y', periodKind: planPeriodFromPackage('ANNUAL', 'P1Y') },
    ]);
    assert.deepEqual(
      sorted.map((p) => p.id),
      ['y', 's', 'q', 'm'],
    );
    assert.equal(defaultSelectedPlanId(sorted), 'y');
  });

  it('hides trial display when ineligible', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    assert.equal(
      resolvePlanTrialDisplay({
        trialEligible: false,
        trialPeriodIso: 'P14D',
        now,
      }),
      null,
    );
    const eligible = resolvePlanTrialDisplay({
      trialEligible: true,
      trialPeriodIso: 'P14D',
      now,
    });
    assert.ok(eligible);
    assert.equal(eligible!.duration.value, 14);
    assert.equal(eligible!.duration.unit, 'day');
    assert.equal(eligible!.firstChargeDate.toISOString(), '2026-12-15T00:00:00.000Z');
  });
});

describe('EntitlementsResponseSchema', () => {
  it('parses enriched API shape', () => {
    const parsed = EntitlementsResponseSchema.safeParse({
      tier: 'subscriber',
      active: true,
      status: 'active',
      period_type: 'trial',
      source: 'app_store',
      platform: 'ios',
      product_id: 'talkie_yearly',
      expires_at: '2026-12-18T00:00:00.000Z',
      will_renew: true,
      billing_issue: false,
      paywall_visible: true,
    });
    assert.ok(parsed.success);
    assert.equal(parsed.data.active, true);
    assert.equal(parsed.data.tier, 'subscriber');
    assert.equal(parsed.data.period_type, 'trial');
    assert.equal(parsed.data.paywall_visible, true);
  });
});

describe('RF2 · entitlementPlanKind labels', () => {
  it('maps product ids, sources, and promo trials to translated plan names without raw ids', () => {
    const cases: Array<[Parameters<typeof entitlementPlanKind>[0], string]> = [
      [{ product_id: 'talkie_monthly', source: 'app_store' }, 'month'],
      [{ product_id: 'talkie_3m', source: 'play_store' }, 'three_months'],
      [{ product_id: 'talkie_six_month', source: 'app_store' }, 'six_months'],
      [{ product_id: 'talkie_yearly', source: 'app_store' }, 'year'],
      [{ product_id: 'talkie_weekly', source: 'app_store' }, 'week'],
      [{ product_id: 'streak_10_promo', source: 'promo', period_type: 'trial' }, 'promo_trial'],
      [{ product_id: 'talkie_web_premium', source: 'web' }, 'web'],
      [{ product_id: 'custom_sku_xyz', source: 'app_store' }, 'other'],
    ];
    const ar = i18nResourcesFor('ar-EG');
    const en = i18nResourcesFor('en');

    for (const [ent, expectedKind] of cases) {
      const kind = entitlementPlanKind(ent);
      assert.equal(kind, expectedKind);
      const key = `paywall.planName.${kind}`;
      const arLabel = String(ar[key] ?? '');
      const enLabel = String(en[key] ?? '');
      assert.ok(arLabel.length > 0, `missing ar-EG ${key}`);
      assert.ok(enLabel.length > 0, `missing en ${key}`);
      if (ent.product_id) {
        assert.equal(arLabel.includes(ent.product_id), false);
        assert.equal(enLabel.includes(ent.product_id), false);
      }
    }
  });
});
