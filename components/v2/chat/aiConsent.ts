/** Web learner AI consent — existing PATCH /api/v2/me, no new server route. */

export const AI_CONSENT_REQUIRED = 'ai_consent_required';

export function isAiConsentRequired(
  error?: string | null,
  status?: number,
): boolean {
  return (
    error === AI_CONSENT_REQUIRED ||
    (status === 403 && error === AI_CONSENT_REQUIRED)
  );
}

export async function patchAiConsent(): Promise<boolean> {
  const res = await fetch('/api/v2/me', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ai_consent: true }),
  });
  return res.ok;
}

/** `false` when the signed-in user has not consented; `null` if the check failed. */
export async function fetchHasAiConsent(): Promise<boolean | null> {
  try {
    const res = await fetch('/api/v2/me');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      user?: { ai_consent_at?: string | Date | null };
    };
    return Boolean(data.user?.ai_consent_at);
  } catch {
    return null;
  }
}
