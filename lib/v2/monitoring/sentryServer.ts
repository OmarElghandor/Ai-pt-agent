const THROTTLE_MS = 5 * 60 * 1000;
const lastSentByTag = new Map<string, number>();

type ParsedDsn = {
  envelopeUrl: string;
  dsn: string;
};

function parseSentryDsn(raw: string | undefined): ParsedDsn | null {
  const dsn = raw?.trim();
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const key = url.username;
    const projectId = url.pathname.replace(/^\/+/, '').split('/')[0];
    if (!key || !projectId || !url.host) return null;
    const pathParts = url.pathname.replace(/^\/+/, '').split('/');
    const prefix =
      pathParts.length > 1 ? `/${pathParts.slice(0, -1).join('/')}` : '';
    const envelopeUrl = `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/`;
    return { envelopeUrl, dsn };
  } catch {
    return null;
  }
}

/**
 * Lightweight server-side warning reporter (no @sentry/nextjs dependency in root Next.js).
 * No-op outside production so local dev and tests never emit warnings or network requests.
 * Posts directly to Sentry's Envelope API when `SENTRY_DSN` (or `NEXT_PUBLIC_SENTRY_DSN`) is set.
 */
export function reportServerWarning(
  tag: string,
  message: string,
  extra?: Record<string, unknown>,
): void {
  if (process.env.NODE_ENV !== 'production') return;

  const now = Date.now();
  const prev = lastSentByTag.get(tag) ?? 0;
  if (now - prev < THROTTLE_MS) return;
  lastSentByTag.set(tag, now);

  console.warn(JSON.stringify({ level: 'warning', tag, message, ...extra }));

  const parsed = parseSentryDsn(
    process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN,
  );
  if (!parsed || typeof fetch !== 'function') return;

  const sentAt = new Date(now).toISOString();
  const eventId = `${now.toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
  const envHeader = JSON.stringify({
    event_id: eventId,
    sent_at: sentAt,
    dsn: parsed.dsn,
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(now / 1000),
    platform: 'node',
    level: 'warning',
    environment:
      process.env.SENTRY_ENV || process.env.VERCEL_ENV || 'production',
    message,
    tags: { tag },
    extra,
  });

  const signal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(3000)
      : undefined;

  void fetch(parsed.envelopeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-sentry-envelope' },
    body: `${envHeader}\n${itemHeader}\n${payload}\n`,
    ...(signal ? { signal } : {}),
  }).catch(() => undefined);
}
