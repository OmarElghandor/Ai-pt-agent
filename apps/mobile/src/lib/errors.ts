import { i18n } from './i18n';
import { captureException } from './sentry';

export type ClientErrorKind =
  | 'network'
  | 'server'
  | 'session'
  | 'not_found'
  | 'limit'
  | 'generic';

export type LimitReachedPayload = {
  code: 'LIMIT_REACHED';
  kind: string;
  resets_at: string;
  used: number;
  limit: number;
  subscriber_limit: number;
};

export function isLimitReachedBody(raw: unknown): raw is LimitReachedPayload {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Record<string, unknown>;
  return o.code === 'LIMIT_REACHED' && typeof o.kind === 'string';
}

export function classifyClientError(raw: unknown, status?: number): ClientErrorKind {
  const text = raw instanceof Error ? raw.message : String(raw ?? '');
  if (
    /Network request failed|Failed to connect|ECONNREFUSED|ConnectException|network/i.test(
      text,
    )
  ) {
    return 'network';
  }
  if (status === 401 || status === 403 || /unauthorized|session/i.test(text)) {
    return 'session';
  }
  if (status === 404 || /_404|not found/i.test(text)) return 'not_found';
  if (status === 429 || /LIMIT_REACHED|daily_cap/i.test(text)) return 'limit';
  if ((status != null && status >= 500) || /_5\d\d/.test(text)) return 'server';
  return 'generic';
}

export function clientErrorMessage(
  raw: unknown,
  opts?: { status?: number; context?: Record<string, unknown> },
): string {
  const kind = classifyClientError(raw, opts?.status);
  captureException(raw instanceof Error ? raw : new Error(String(raw)), {
    kind,
    status: opts?.status,
    ...opts?.context,
  });
  if (kind === 'network' && typeof __DEV__ !== 'undefined' && __DEV__) {
    return i18n.t('errors.networkDev');
  }
  if (kind === 'network') return i18n.t('errors.network');
  if (kind === 'session') return i18n.t('errors.UNAUTHORIZED');
  if (kind === 'not_found') return i18n.t('errors.NOT_FOUND');
  if (kind === 'limit') return i18n.t('errors.LIMIT_REACHED');
  if (kind === 'server') return i18n.t('errors.server');
  return i18n.t('errors.generic');
}

export async function parseLimitReached(
  res: Response,
): Promise<LimitReachedPayload | null> {
  if (res.status !== 429) return null;
  const raw = await res.clone().json().catch(() => null);
  return isLimitReachedBody(raw) ? raw : null;
}
