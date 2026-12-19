import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

export type UsageKindName =
  | 'chat_turns'
  | 'roleplay_calls'
  | 'review_turns'
  | 'mic_answers'
  | 'explain_answers';

export type UsageKindSummary = {
  used: number;
  limit: number;
  remaining: number;
  resets_at: string;
};

export type UsageSummary = {
  tier: 'free' | 'subscriber';
  day: string;
  timezone: string;
  kinds: Record<UsageKindName, UsageKindSummary>;
  limits: {
    free: Record<UsageKindName, number>;
    subscriber: Record<UsageKindName, number>;
  };
};

export function useUsage(kind?: UsageKindName) {
  const [usage, setUsage] = useState<UsageSummary | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v2/me/usage');
      if (!res.ok) return;
      const json = (await res.json()) as UsageSummary;
      if (json?.kinds) setUsage(json);
    } catch {
      /* header remaining count is best-effort */
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const remaining =
    kind && usage?.kinds[kind] ? usage.kinds[kind].remaining : null;

  return { usage, remaining, reload };
}
