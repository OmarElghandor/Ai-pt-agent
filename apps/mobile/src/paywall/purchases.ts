import { Linking, Platform } from 'react-native';
import { DEFAULT_PREMIUM_PRODUCT_ID } from '@a-z-talkie/shared';

/**
 * RevenueCat wrapper (20 §6).
 * Native module `react-native-purchases` is optional until Omar adds it to the
 * EAS development build + configures `EXPO_PUBLIC_REVENUECAT_API_KEY`.
 */

type PurchasesLike = {
  configure: (opts: { apiKey: string; appUserID?: string }) => Promise<void> | void;
  getOfferings: () => Promise<{
    current: {
      availablePackages: Array<{
        product: { identifier: string; title?: string; priceString?: string };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        packageType?: any;
      }>;
    } | null;
  }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  purchasePackage: (pkg: any) => Promise<unknown>;
  restorePurchases: () => Promise<unknown>;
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
    // Dynamic import so Expo Go / builds without the native module still load.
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

export type StorePackage = {
  identifier: string;
  title: string;
  priceString: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  raw: any;
};

export async function loadPremiumPackage(): Promise<StorePackage | null> {
  const Purchases = await loadPurchases();
  if (!Purchases || !configured) return null;
  const offerings = await Purchases.getOfferings();
  const pkgs = offerings.current?.availablePackages ?? [];
  const hit =
    pkgs.find((p) => p.product.identifier === DEFAULT_PREMIUM_PRODUCT_ID) ??
    pkgs[0];
  if (!hit) return null;
  return {
    identifier: hit.product.identifier,
    title: hit.product.title ?? DEFAULT_PREMIUM_PRODUCT_ID,
    priceString: hit.product.priceString ?? '',
    raw: hit,
  };
}

export async function purchasePremium(
  pkg: StorePackage,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const Purchases = await loadPurchases();
  if (!Purchases) return { ok: false, reason: 'not_configured' };
  try {
    await Purchases.purchasePackage(pkg.raw);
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

export async function manageSubscriptions(): Promise<void> {
  const url =
    Platform.OS === 'ios'
      ? 'https://apps.apple.com/account/subscriptions'
      : 'https://play.google.com/store/account/subscriptions';
  await Linking.openURL(url);
}
