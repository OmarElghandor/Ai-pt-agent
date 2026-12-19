/** Persist a valid IANA timezone onto v2_users. */

export function normalizeIanaTimeZone(
  raw: string | null | undefined,
): string | null {
  const tz = (raw ?? '').trim();
  if (!tz || tz.length > 64) return null;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return null;
  }
}

export function timezoneFromRequest(req: Request): string | null {
  return normalizeIanaTimeZone(req.headers.get('x-timezone'));
}
