import { useCallback, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import {
  EntitlementsResponseSchema,
  isEntitlementActive,
  type EntitlementsResponse,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

const TRIAL_END_SEEN_PREFIX = 'aztalkie.trial_end_seen.';

export function usePaywallState(initial?: EntitlementsResponse | null) {
  const [entitlement, setEntitlement] = useState<EntitlementsResponse | null>(
    initial ?? null,
  );
  const [loading, setLoading] = useState(!initial);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v2/entitlements');
      if (!res.ok) return;
      const parsed = EntitlementsResponseSchema.safeParse(await res.json());
      if (parsed.success) {
        setEntitlement(parsed.data);
      }
    } catch {
      /* best-effort */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initial !== undefined) {
      setEntitlement(initial);
      setLoading(false);
      return;
    }
    void reload();
  }, [initial, reload]);

  const paywallVisible = Boolean(entitlement?.paywall_visible);
  const active = isEntitlementActive(entitlement);
  const showUpgradeButton = paywallVisible && !active;
  const billingIssue = Boolean(entitlement?.billing_issue);

  return {
    entitlement,
    loading,
    reload,
    paywallVisible,
    active,
    showUpgradeButton,
    billingIssue,
  };
}

/**
 * True only once on the first open after a trial ends (and paywall is visible).
 */
export async function shouldPromptTrialEnded(
  userId: string | undefined,
  ent: EntitlementsResponse | null | undefined,
): Promise<boolean> {
  if (!userId || !ent) return false;
  if (!ent.paywall_visible) return false;
  if (ent.status !== 'expired') return false;
  if (ent.period_type !== 'trial') return false;
  if (!ent.expires_at) return false;
  try {
    const seen = await SecureStore.getItemAsync(
      `${TRIAL_END_SEEN_PREFIX}${userId}`,
    );
    return seen !== ent.expires_at;
  } catch {
    return false;
  }
}

export async function markTrialEndedPromptSeen(
  userId: string,
  expiresAt: string,
): Promise<void> {
  try {
    await SecureStore.setItemAsync(
      `${TRIAL_END_SEEN_PREFIX}${userId}`,
      expiresAt,
    );
  } catch {
    /* best-effort */
  }
}
