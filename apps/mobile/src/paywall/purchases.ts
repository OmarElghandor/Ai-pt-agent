import { Linking, Platform } from 'react-native';
import {
  DEFAULT_OFFERING_ID,
  planPeriodFromPackage,
  sortPlans,
  type PlanPeriodKind,
} from '@a-z-talkie/shared';

/**
 * RevenueCat client wrapper (20 §6 / 26-paywall §3.3 & §4).
 * All prices, billing periods, and free-trial lengths come exclusively
 * from the store offering at runtime — never hardcoded.
 */

const INTRO_ELIGIBILITY_ELIGIBLE = 2;

type RawPackage = {
  identifier: string;
  packageType?: string;
  product: {
    identifier: string;
    title?: string;
    priceString?: string;
    pricePerMonthString?: string | null;
    subscriptionPeriod?: string | null;
    introPrice?: {
      price: number;
      period: string;
    } | null;
    defaultOption?: {
      billingPeriod?: { iso8601?: string | null } | null;
      freePhase?: {
        price?: { amountMicros?: number } | null;
        billingPeriod?: { iso8601?: string | null } | null;
      } | null;
    } | null;
  };
};

type RawOffering = {
  availablePackages?: RawPackage[];
};

type PurchasesLike = {
  configure: (opts: { apiKey: string; appUserID?: string }) => Promise<void> | void;
  getOfferings: () => Promise<{
    current?: RawOffering | null;
    all?: Record<string, RawOffering>;
  }>;
  checkTrialOrIntroductoryPriceEligibility?: (
    productIdentifiers: string[],
  ) => Promise<Record<string, { status: number }>>;
  purchasePackage: (pkg: unknown) => Promise<unknown>;
  restorePurchases: () => Promise<unknown>;
  getCustomerInfo?: () => Promise<unknown>;
  logIn: (appUserID: string) => Promise<unknown>;
};

let configured = false;
let purchasesMod: PurchasesLike | null = null;

function apiKey(): string | null {
  const ios = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim();
  const android = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY?.trim();
  const legacy = process.env.EXPO_PUBLIC_REVENUECAT_API_KEY?.trim();
  if (Platform.OS === 'ios') return ios || legacy || null;
  if (Platform.OS === 'android') return android || legacy || null;
  return ios || android || legacy || null;
}

async function loadPurchases(): Promise<PurchasesLike | null> {
  if (purchasesMod) return purchasesMod;
  try {
    const mod = await import('react-native-purchases');
    purchasesMod = (mod.default ?? mod) as PurchasesLike;
    return purchasesMod;
  } catch {
    return null;
  }
}

export function purchasesConfigured(): boolean {
  return Boolean(apiKey());
}

export async function initPurchases(appUserId: string): Promise<boolean> {
  const key = apiKey();
  if (!key) return false;
  const Purchases = await loadPurchases();
  if (!Purchases) return false;
  if (!configured) {
    await Purchases.configure({ apiKey: key, appUserID: appUserId });
    configured = true;
  } else {
    await Purchases.logIn(appUserId);
  }
  return true;
}

export type StorePlanOption = {
  id: string;
  productId: string;
  packageType: string;
  periodKind: PlanPeriodKind;
  title: string;
  priceString: string;
  pricePerMonthString: string | null;
  billingPeriodIso: string | null;
  trialPeriodIso: string | null;
  trialEligible: boolean;
  raw: RawPackage;
};

function extractTrialPeriodIso(product: RawPackage['product']): string | null {
  if (Platform.OS === 'android') {
    const freePhase = product.defaultOption?.freePhase;
    if (freePhase && (freePhase.price?.amountMicros ?? 0) === 0) {
      return freePhase.billingPeriod?.iso8601 ?? null;
    }
    return null;
  }
  // iOS (and default)
  if (product.introPrice && product.introPrice.price === 0) {
    return product.introPrice.period || null;
  }
  return null;
}

/**
 * Load all packages from RevenueCat's active offering with per-product
 * store trial eligibility. Unknown/failed eligibility checks fail closed (false).
 */
export async function loadStorePlans(): Promise<StorePlanOption[]> {
  const Purchases = await loadPurchases();
  if (!Purchases || !configured) return [];
  const offerings = await Purchases.getOfferings();
  const offering =
    offerings.current ?? offerings.all?.[DEFAULT_OFFERING_ID] ?? null;
  const pkgs = offering?.availablePackages ?? [];
  if (pkgs.length === 0) return [];

  let iosEligibility: Record<string, { status: number }> = {};
  if (
    Platform.OS === 'ios' &&
    typeof Purchases.checkTrialOrIntroductoryPriceEligibility === 'function'
  ) {
    try {
      const ids = pkgs.map((p) => p.product.identifier);
      iosEligibility =
        (await Purchases.checkTrialOrIntroductoryPriceEligibility(ids)) ?? {};
    } catch {
      iosEligibility = {};
    }
  }

  const mapped: StorePlanOption[] = pkgs.map((pkg) => {
    const product = pkg.product;
    const billingPeriodIso =
      product.subscriptionPeriod ??
      product.defaultOption?.billingPeriod?.iso8601 ??
      null;
    const periodKind = planPeriodFromPackage(pkg.packageType, billingPeriodIso);
    const trialPeriodIso = extractTrialPeriodIso(product);

    let trialEligible = false;
    if (trialPeriodIso) {
      if (Platform.OS === 'ios') {
        trialEligible =
          iosEligibility[product.identifier]?.status === INTRO_ELIGIBILITY_ELIGIBLE;
      } else {
        // Google Play omits freePhase on defaultOption when ineligible.
        trialEligible = true;
      }
    }

    return {
      id: pkg.identifier || product.identifier,
      productId: product.identifier,
      packageType: pkg.packageType ?? 'CUSTOM',
      periodKind,
      title: product.title ?? '',
      priceString: product.priceString ?? '',
      pricePerMonthString: product.pricePerMonthString ?? null,
      billingPeriodIso,
      trialPeriodIso,
      trialEligible,
      raw: pkg,
    };
  });

  return sortPlans(mapped);
}

export async function purchasePremium(
  plan: StorePlanOption,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const Purchases = await loadPurchases();
  if (!Purchases) return { ok: false, reason: 'not_configured' };
  try {
    await Purchases.purchasePackage(plan.raw);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'purchase_failed';
    if (/cancel/i.test(msg)) return { ok: false, reason: 'cancelled' };
    return { ok: false, reason: msg };
  }
}

export async function restorePurchases(): Promise<boolean> {
  const Purchases = await loadPurchases();
  if (!Purchases) return false;
  await Purchases.restorePurchases();
  return true;
}

export function storeLabel(): 'ios' | 'android' {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

export function storeDisplayName(): 'App Store' | 'Google Play' {
  return Platform.OS === 'ios' ? 'App Store' : 'Google Play';
}

export async function manageSubscriptions(): Promise<void> {
  const url =
    Platform.OS === 'ios'
      ? 'https://apps.apple.com/account/subscriptions'
      : 'https://play.google.com/store/account/subscriptions';
  await Linking.openURL(url);
}
