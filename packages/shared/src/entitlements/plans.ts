/**
 * Pure store-plan and trial helpers shared across mobile and unit tests.
 * Zero React Native / DOM imports; zero hardcoded prices or trial lengths.
 */

export type IsoPeriodUnit = 'day' | 'week' | 'month' | 'year';

export type ParsedIsoDuration = {
  value: number;
  unit: IsoPeriodUnit;
};

export type PlanPeriodKind =
  | 'year'
  | 'six_months'
  | 'three_months'
  | 'month'
  | 'week'
  | 'other';

export type PlanTrialDisplay = {
  duration: ParsedIsoDuration;
  firstChargeDate: Date;
};

const ISO_DURATION_RE = /^P(\d+)([DWMY])$/i;

export function parseIsoDuration(
  iso: string | null | undefined,
): ParsedIsoDuration | null {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.trim().match(ISO_DURATION_RE);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const code = match[2]!.toUpperCase();
  const unit: IsoPeriodUnit =
    code === 'D'
      ? 'day'
      : code === 'W'
        ? 'week'
        : code === 'M'
          ? 'month'
          : 'year';
  return { value, unit };
}

/**
 * Compute exact first-charge date by adding an ISO-8601 duration to `from`.
 * Uses calendar-aware UTC math so DST shifts never lose or gain a day.
 */
export function addIsoDuration(
  from: Date,
  iso: string | null | undefined,
): Date | null {
  const parsed = parseIsoDuration(iso);
  if (!parsed || Number.isNaN(from.getTime())) return null;
  const next = new Date(from.getTime());
  if (parsed.unit === 'day') {
    next.setUTCDate(next.getUTCDate() + parsed.value);
  } else if (parsed.unit === 'week') {
    next.setUTCDate(next.getUTCDate() + parsed.value * 7);
  } else if (parsed.unit === 'month') {
    next.setUTCMonth(next.getUTCMonth() + parsed.value);
  } else {
    next.setUTCFullYear(next.getUTCFullYear() + parsed.value);
  }
  return next;
}

export function planPeriodFromPackage(
  packageType: string | undefined,
  billingPeriodIso?: string | null,
): PlanPeriodKind {
  const pkg = (packageType ?? '').toUpperCase();
  if (pkg === 'ANNUAL') return 'year';
  if (pkg === 'SIX_MONTH') return 'six_months';
  if (pkg === 'THREE_MONTH') return 'three_months';
  if (pkg === 'MONTHLY') return 'month';
  if (pkg === 'WEEKLY') return 'week';

  const parsed = parseIsoDuration(billingPeriodIso);
  if (!parsed) return 'other';
  if (parsed.unit === 'year' && parsed.value === 1) return 'year';
  if (parsed.unit === 'month' && parsed.value === 6) return 'six_months';
  if (parsed.unit === 'month' && parsed.value === 3) return 'three_months';
  if (parsed.unit === 'month' && parsed.value === 1) return 'month';
  if (parsed.unit === 'week' && parsed.value === 1) return 'week';
  return 'other';
}

export function packageSortRank(kind: PlanPeriodKind): number {
  if (kind === 'year') return 0;
  if (kind === 'six_months') return 1;
  if (kind === 'three_months') return 2;
  if (kind === 'month') return 3;
  if (kind === 'week') return 4;
  return 5;
}

export function sortPlans<T extends { periodKind: PlanPeriodKind }>(
  plans: readonly T[],
): T[] {
  return [...plans].sort(
    (a, b) => packageSortRank(a.periodKind) - packageSortRank(b.periodKind),
  );
}

export function defaultSelectedPlanId<
  T extends { id: string; periodKind: PlanPeriodKind },
>(plans: readonly T[]): string | null {
  if (plans.length === 0) return null;
  const annual = plans.find((p) => p.periodKind === 'year');
  return (annual ?? plans[0])!.id;
}

/**
 * Returns trial display metadata ONLY when the account is store-verified
 * eligible AND the package carries a valid free-trial duration.
 */
export function resolvePlanTrialDisplay(opts: {
  trialEligible: boolean;
  trialPeriodIso: string | null | undefined;
  now?: Date;
}): PlanTrialDisplay | null {
  if (!opts.trialEligible) return null;
  const duration = parseIsoDuration(opts.trialPeriodIso);
  if (!duration) return null;
  const firstChargeDate = addIsoDuration(opts.now ?? new Date(), opts.trialPeriodIso);
  if (!firstChargeDate) return null;
  return { duration, firstChargeDate };
}

export type EntitlementPlanLabelKind =
  | 'month'
  | 'three_months'
  | 'six_months'
  | 'year'
  | 'week'
  | 'promo_trial'
  | 'web'
  | 'other';

/** Map an entitlement record to a learner-facing translated plan kind (no raw IDs). */
export function entitlementPlanKind(ent: {
  product_id?: string | null;
  source?: string | null;
  platform?: string | null;
  period_type?: string | null;
}): EntitlementPlanLabelKind {
  const pid = (ent.product_id ?? '').trim().toLowerCase();
  if (
    ent.source === 'promo' ||
    ent.platform === 'promo' ||
    ent.period_type === 'promo' ||
    /promo|streak/.test(pid)
  ) {
    return 'promo_trial';
  }
  if (
    ent.source === 'web' ||
    ent.platform === 'web' ||
    /web/.test(pid)
  ) {
    return 'web';
  }
  if (/year|annual|12m/.test(pid)) return 'year';
  if (/6m|six_?month|6_?month/.test(pid)) return 'six_months';
  if (/3m|three_?month|3_?month|quarter/.test(pid)) return 'three_months';
  if (/month|1m/.test(pid)) return 'month';
  if (/week|1w/.test(pid)) return 'week';
  return 'other';
}
