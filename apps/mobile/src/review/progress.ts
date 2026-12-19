import * as Crypto from 'expo-crypto';
import { apiFetch } from '../lib/api';

export function eventId(): string {
  return Crypto.randomUUID();
}

export async function postReviewProgressEvent(
  body: Record<string, unknown>,
): Promise<void> {
  try {
    await apiFetch('/api/v2/progress/events', {
      method: 'POST',
      body: JSON.stringify({
        event_id: typeof body.event_id === 'string' ? body.event_id : eventId(),
        target_lang: 'pt-PT',
        ...body,
      }),
    });
  } catch {
    // best-effort
  }
}
