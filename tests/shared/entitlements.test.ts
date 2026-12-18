import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EntitlementsResponseSchema,
  isEntitlementActive,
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
  it('maps INITIAL_PURCHASE to active', () => {
    const patch = entitlementPatchFromRevenueCat({
      id: 'evt_1',
      type: 'INITIAL_PURCHASE',
      app_user_id: 'user_abc',
      product_id: 'talkie_premium_6m',
      store: 'APP_STORE',
      expiration_at_ms: Date.parse('2027-01-01T00:00:00Z'),
    });
    assert.ok(patch);
    assert.equal(patch!.user_id, 'user_abc');
    assert.equal(patch!.status, 'active');
    assert.equal(patch!.source, 'app_store');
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
  });

  it('skips missing app_user_id', () => {
    assert.equal(entitlementPatchFromRevenueCat({ type: 'RENEWAL' }), null);
  });
});

describe('EntitlementsResponseSchema', () => {
  it('parses API shape', () => {
    const parsed = EntitlementsResponseSchema.safeParse({
      active: true,
      status: 'active',
      source: 'web',
      product_id: 'talkie_premium_6m',
      expires_at: '2026-12-18T00:00:00.000Z',
      offer: {
        product_id: 'talkie_premium_6m',
        title_key: 'paywall.offerSixMonths',
        period: 'six_months',
      },
    });
    assert.ok(parsed.success);
    assert.equal(parsed.data.active, true);
  });
});
