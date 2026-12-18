import { z } from 'zod';

/** GET /api/v2/min-app-version (B2 / §2.8). */
export const MinAppVersionSchema = z.object({
  ios: z.string().min(1),
  android: z.string().min(1),
  store: z.object({
    ios: z.string().url().or(z.string().min(1)),
    android: z.string().url().or(z.string().min(1)),
  }),
});

export type MinAppVersion = z.infer<typeof MinAppVersionSchema>;

/** Compare dotted semver-ish versions. Negative if a < b. */
export function cmpSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number(n) || 0);
  const pb = b.split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function needsForceUpdate(
  appVersion: string,
  minVersion: string,
): boolean {
  return cmpSemver(appVersion, minVersion) < 0;
}
