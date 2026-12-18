/** Pure entitlement helpers — server and mobile share the same rule. */

export type EntitlementSnapshot = {
  status: 'active' | 'expired' | 'none';
  expires_at?: string | Date | null;
};

/**
 * Access is granted when status is `active` and expiry is null or in the future.
 * The app never invents this — it only mirrors what the API returns.
 */
export function isEntitlementActive(
  snap: EntitlementSnapshot | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!snap || snap.status !== 'active') return false;
  if (snap.expires_at == null || snap.expires_at === '') return true;
  const exp =
    snap.expires_at instanceof Date
      ? snap.expires_at
      : new Date(snap.expires_at);
  if (Number.isNaN(exp.getTime())) return false;
  return exp.getTime() > now.getTime();
}
