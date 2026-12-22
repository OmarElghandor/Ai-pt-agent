/**
 * Server-side paywall visibility gate (26-paywall §1 O3=c / Q3 / §4).
 *
 * While hidden, every learner receives subscriber daily limits.
 * Optional `V2_PAYWALL_PREVIEW_EMAILS` lets QA and store-review demo accounts
 * inspect and test the paywall before general launch.
 */

const USER_COUNT_CACHE_MS = 5 * 60 * 1000;
let cachedUserCount: { at: number; count: number } | null = null;

function envBoolTrue(name: string): boolean {
  const raw = process.env[name]?.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function parsePreviewEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function parseMinUsers(raw: string | undefined): number | null {
  if (!raw?.trim()) return null;
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

export function evaluatePaywallVisible(opts: {
  enabledFlag: boolean;
  launchDateIso?: string | null;
  minUsers?: number | null;
  userCount?: number | null;
  userEmail?: string | null;
  previewEmails?: readonly string[];
  now?: Date;
}): boolean {
  const now = opts.now ?? new Date();
  const normalizedEmail = opts.userEmail?.trim().toLowerCase() ?? '';
  if (
    normalizedEmail &&
    opts.previewEmails?.some((e) => e.trim().toLowerCase() === normalizedEmail)
  ) {
    return true;
  }

  if (opts.enabledFlag) return true;

  if (opts.launchDateIso && opts.launchDateIso.trim()) {
    const launchMs = Date.parse(opts.launchDateIso.trim());
    if (!Number.isNaN(launchMs) && now.getTime() >= launchMs) {
      return true;
    }
  }

  if (
    typeof opts.minUsers === 'number' &&
    opts.minUsers > 0 &&
    typeof opts.userCount === 'number' &&
    opts.userCount >= opts.minUsers
  ) {
    return true;
  }

  return false;
}

async function readCachedUserCount(): Promise<number | null> {
  const now = Date.now();
  if (cachedUserCount && now - cachedUserCount.at < USER_COUNT_CACHE_MS) {
    return cachedUserCount.count;
  }
  try {
    const { mongoConfigured } = await import('@/lib/mongo');
    if (!mongoConfigured()) return null;
    const { getAuthDb } = await import('@/lib/v2/auth/getAuthDb');
    const db = await getAuthDb();
    const count = await db.collection('v2_users').countDocuments();
    cachedUserCount = { at: now, count };
    return count;
  } catch {
    return cachedUserCount?.count ?? null;
  }
}

export async function isPaywallVisible(opts?: {
  userEmail?: string | null;
  now?: Date;
}): Promise<boolean> {
  const enabledFlag = envBoolTrue('V2_PAYWALL_ENABLED');
  const launchDateIso = process.env.V2_PAYWALL_LAUNCH_DATE?.trim() || null;
  const minUsers = parseMinUsers(process.env.V2_PAYWALL_MIN_USERS);
  const previewEmails = parsePreviewEmails(process.env.V2_PAYWALL_PREVIEW_EMAILS);

  // Fast path without DB query.
  if (
    evaluatePaywallVisible({
      enabledFlag,
      launchDateIso,
      minUsers: null,
      userCount: null,
      userEmail: opts?.userEmail,
      previewEmails,
      now: opts?.now,
    })
  ) {
    return true;
  }

  if (!minUsers) return false;
  const userCount = await readCachedUserCount();
  return evaluatePaywallVisible({
    enabledFlag,
    launchDateIso,
    minUsers,
    userCount,
    userEmail: opts?.userEmail,
    previewEmails,
    now: opts?.now,
  });
}

export function resetPaywallUserCountCache(): void {
  cachedUserCount = null;
}
