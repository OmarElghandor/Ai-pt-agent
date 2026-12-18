import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DailyReviewHomeSchema,
  MeSummarySchema,
  WeeksSummaryBlockSchema,
  type DailyReviewHome,
  type MeSummary,
  type WeeksSummaryBlock,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { scheduleEveningReviewNotification } from '../cards/notifications';

export type HomeData = {
  summary: MeSummary;
  weeks: WeeksSummaryBlock | null;
  daily: DailyReviewHome | null;
};

export function useHomeData() {
  const { t } = useTranslation();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const [summaryRes, dailyRes] = await Promise.all([
        apiFetch('/api/v2/me/summary'),
        apiFetch(`/api/v2/daily-review?tz=${encodeURIComponent(tz)}`, {
          headers: { 'x-timezone': tz },
        }),
      ]);

      if (!summaryRes.ok) {
        throw new Error(`summary_${summaryRes.status}`);
      }
      const raw = await summaryRes.json();
      const parsed = MeSummarySchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error('summary_shape');
      }
      const weeksParsed = WeeksSummaryBlockSchema.safeParse(parsed.data.weeks);
      let daily: DailyReviewHome | null = null;
      if (dailyRes.ok) {
        const dailyRaw = (await dailyRes.json()) as { home?: unknown };
        const d = DailyReviewHomeSchema.safeParse(dailyRaw.home);
        if (d.success) daily = d.data;
      }
      setData({
        summary: parsed.data,
        weeks: weeksParsed.success ? weeksParsed.data : null,
        daily,
      });

      // §2.7 — reschedule evening local notification whenever home loads.
      if (daily?.evening && daily.evening.status !== 'done') {
        const hour = daily.evening.unlock_hour ?? 18;
        void scheduleEveningReviewNotification({
          unlockHour: hour,
          cardCount: daily.evening.count,
          title: t('cards.eveningNotifTitle'),
          body: t('cards.eveningNotifBody', {
            count: formatCount(daily.evening.count),
          }),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'load_failed');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}