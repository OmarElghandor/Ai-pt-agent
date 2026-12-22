import { timingSafeEqual } from 'node:crypto';

export function constantTimeEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** Match an Authorization header against a configured secret (Bearer or raw). */
export function matchesAuthSecret(
  authHeader: string | null | undefined,
  secret: string | undefined,
): boolean {
  const expected = secret?.trim();
  if (!expected) return false;
  const auth = (authHeader ?? '').trim();
  if (!auth) return false;
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  return (
    constantTimeEquals(bearer, expected) ||
    constantTimeEquals(auth, expected)
  );
}
