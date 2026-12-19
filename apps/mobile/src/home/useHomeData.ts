import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DailyReviewHomeSchema,
  MeSummarySchema,
  MicroDailyResponseSchema,
  PathPayloadSchema,
  WeeksSummaryBlockSchema,
  type DailyReviewHome,
  type MeSummary,
  type MicroDailyClip,
  type PathDayRowDto,
  type PathPayloadDto,
  type WeeksSummaryBlock,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import {
  scheduleDailyStudyReminder,
  scheduleEveningReviewNotification,
} from '../cards/notifications';
import { clientErrorMessage } from '../lib/errors';

export type DailySoftLock = {
  message: string;
  continue_label: string;
  wait_label: string;
};

export type HomeMe = {
  name: string;
  image: string | null;
};

export type HomeData = {
  summary: MeSummary;
  weeks: WeeksSummaryBlock | null;
  daily: DailyReviewHome | null;
  softLock: DailySoftLock | null;
  path: PathPayloadDto;
  days: PathDayRowDto[];
  me: HomeMe;
  micro: MicroDailyClip | null;
};

function parseSoftLock(raw: unknown): DailySoftLock | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (
    typeof o.message === 'string' &&
    typeof o.continue_label === 'string' &&
    typeof o.wait_label === 'string'
  ) {
    return {
      message: o.message,
      continue_label: o.continue_label,
      wait_label: o.wait_label,
    };
  }
  return null;
}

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
      const [summaryRes, dailyRes, pathRes, meRes, microRes] = await Promise.all([
        apiFetch('/api/v2/me/summary'),
        apiFetch(`/api/v2/daily-review?tz=${encodeURIComponent(tz)}`, {
          headers: { 'x-timezone': tz },
        }),
        apiFetch('/api/v2/path'),
        apiFetch('/api/v2/me'),
        apiFetch('/api/v2/micro/daily'),
      ]);

      if (!summaryRes.ok) {
        throw new Error(
          clientErrorMessage(`summary_${summaryRes.status}`, {
            status: summaryRes.status,
          }),
        );
      }
      const raw = await summaryRes.json();
      const parsed = MeSummarySchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error('summary_shape');
      }

      if (!pathRes.ok) {
        throw new Error(`path_${pathRes.status}`);
      }
      const pathParsed = PathPayloadSchema.safeParse(await pathRes.json());
      if (!pathParsed.success) {
        throw new Error('path_shape');
      }

      const weeksParsed = WeeksSummaryBlockSchema.safeParse(parsed.data.weeks);

      let daily: DailyReviewHome | null = null;
      let softLock: DailySoftLock | null = null;
      if (dailyRes.ok) {
        const dailyRaw = (await dailyRes.json()) as {
          home?: unknown;
          soft_lock?: unknown;
        };
        const d = DailyReviewHomeSchema.safeParse(dailyRaw.home);
        if (d.success) daily = d.data;
        softLock = parseSoftLock(dailyRaw.soft_lock);
      }

      let me: HomeMe = { name: parsed.data.name, image: null };
      if (meRes.ok) {
        const meRaw = (await meRes.json()) as {
          user?: {
            name?: string;
            image?: string | null;
            reminders?: { daily_enabled?: boolean; hour?: number };
          };
        };
        me = {
          name: meRaw.user?.name || parsed.data.name,
          image: meRaw.user?.image ?? null,
        };
        if (meRaw.user?.reminders?.daily_enabled !== false) {
          void scheduleDailyStudyReminder({
            hour: meRaw.user?.reminders?.hour ?? 19,
            title: t('common.appName'),
            body: t('onboarding.reminderTime'),
          });
        }
      }

      let micro: MicroDailyClip | null = null;
      if (microRes.ok) {
        const m = MicroDailyResponseSchema.safeParse(await microRes.json());
        if (m.success) micro = m.data.clip;
      }

      setData({
        summary: parsed.data,
        weeks: weeksParsed.success ? weeksParsed.data : null,
        daily,
        softLock,
        path: pathParsed.data,
        days: pathParsed.data.days,
        me,
        micro,
      });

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
      setError(clientErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void reload();
    });
    return () => cancelAnimationFrame(id);
  }, [reload]);

  return { data, error, loading, reload };
}
