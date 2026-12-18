/**
 * Hosts / origins allowed for OAuth callbacks and CSRF.
 * Keep in sync with Google OAuth redirect URIs.
 */

/** Production + loopback hosts (always). */
const STATIC_ALLOWED_HOSTS = [
  'localhost:3000',
  '127.0.0.1:3000',
  /** Android emulator → host loopback. */
  '10.0.2.2:3000',
  'www.aztalkie.com',
  'aztalkie.com',
] as const;

/**
 * Private LAN hosts used when Expo Go talks to a Mac on the same Wi‑Fi.
 * Wildcards match Better Auth’s allowedHosts / trustedOrigins patterns.
 * Only attached outside production — Google Console still needs the exact
 * redirect URI if you OAuth against a LAN IP (often blocked; prefer
 * localhost + adb reverse, or https://aztalkie.com).
 */
function devLanAllowedHosts(): string[] {
  if (process.env.NODE_ENV === 'production') return [];
  const fromEnv =
    process.env.DEV_AUTH_HOSTS?.split(',')
      .map((s) => s.trim())
      .filter(Boolean) ?? [];
  return [
    ...fromEnv,
    '192.168.*.*:3000',
    '10.*.*.*:3000',
    '172.16.*.*:3000',
    '172.17.*.*:3000',
    '172.18.*.*:3000',
    '172.19.*.*:3000',
    '172.2*.*.*:3000',
  ];
}

export const AUTH_ALLOWED_HOSTS: string[] = [
  ...STATIC_ALLOWED_HOSTS,
  ...devLanAllowedHosts(),
];

/** Native app deep-link scheme (20-mobile-rn-plan §2.3). */
export const MOBILE_APP_SCHEME = 'aztalkie';

/**
 * Expo Go deep links. Keep base `exp://` patterns always so Expo Go can OAuth
 * against production; IP-range wildcards stay dev-only.
 */
function expoGoTrustedOrigins(): string[] {
  const base = ['exp://', 'exp://**'];
  if (process.env.NODE_ENV === 'production') return base;
  return [
    ...base,
    'exp://192.168.*.*:*/**',
    'exp://10.*.*.*:*/**',
    'exp://127.0.0.1:*/**',
    'exp://localhost:*/**',
  ];
}

function devLanTrustedOrigins(): string[] {
  if (process.env.NODE_ENV === 'production') return [];
  return [
    'http://10.0.2.2:3000',
    'http://192.168.*.*:3000',
    'http://10.*.*.*:3000',
    'http://172.16.*.*:3000',
    'http://172.17.*.*:3000',
    'http://172.18.*.*:3000',
    'http://172.19.*.*:3000',
    'http://172.2*.*.*:3000',
  ];
}

export function authTrustedOrigins(betterAuthUrl: string): string[] {
  const origins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://www.aztalkie.com',
    'https://aztalkie.com',
    /** Native builds (B1). */
    `${MOBILE_APP_SCHEME}://`,
    `${MOBILE_APP_SCHEME}://*`,
    ...expoGoTrustedOrigins(),
    ...devLanTrustedOrigins(),
  ]);
  try {
    origins.add(new URL(betterAuthUrl).origin);
  } catch {
    // ignore invalid fallback
  }
  return [...origins];
}

export function isHttpsAuthUrl(betterAuthUrl: string): boolean {
  return betterAuthUrl.startsWith('https://');
}
