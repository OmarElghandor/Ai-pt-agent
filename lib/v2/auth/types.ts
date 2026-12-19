import type { ProfileLangCode } from './languages';
import type { DailyNewLedger, PracticePace } from '@/lib/v2/practice/newCardBudget';
import {
  emptyDailyNewLedger,
  normalizePracticePace,
} from '@/lib/v2/practice/newCardBudget';
import { normalizeNativeLang, normalizeTargetLang } from './languages';
import type {
  CoachDialect,
  MotivationId,
  ProficiencyLevel,
} from './onboardingProfile';
import {
  normalizeCoachDialect,
  normalizeMotivations,
  normalizeProficiency,
} from './onboardingProfile';

export type V2UserRole = 'learner' | 'admin';
export type V2UserGender = 'm' | 'f';
export type { ProfileLangCode };
export type {
  CoachDialect,
  MotivationId,
  ProficiencyLevel,
} from './onboardingProfile';

export type V2UserStreak = {
  current: number;
  best: number;
  last_active_day: string | null;
  missed_days: string[];
};

export type V2UserReminders = {
  daily_enabled: boolean;
};

export type V2User = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: V2UserRole;
  gender: V2UserGender | null;
  username: string | null;
  native_lang: ProfileLangCode;
  target_lang: ProfileLangCode;
  coach_dialect: CoachDialect | null;
  motivations: MotivationId[];
  proficiency: ProficiencyLevel | null;
  reminders: V2UserReminders;
  onboarded_at: Date | string | null;
  langify_user_id: string | null;
  timezone: string | null;
  /** Learner UI chrome locale (20 §2.9 / B7). */
  ui_locale: 'ar-EG' | 'en' | null;
  /** Active course id; missing → arz-pt-PT-portugal (00 §0d / B10). */
  active_course: string | null;
  ai_consent_at: Date | string | null;
  streak: V2UserStreak | null;
  /** Practice engine budget (16 §2.2 / §7) + shared new-card budget (21 §4 / 21-daily-review §3). */
  practice?: {
    daily_minutes: number;
    /** light | normal (default) | intense — study level */
    pace: PracticePace;
    /** Scheduled level; applies from pending_pace_from (next day). */
    pending_pace?: PracticePace | null;
    pending_pace_from?: string | null;
    /** One-time study-level nudges (21-daily-review §3). */
    nudge_down_shown?: boolean;
    nudge_up_shown?: boolean;
    overflow_days_streak?: number;
    clean_days_streak?: number;
    /** Today's new-card ledger (all sources). */
    new_cards_today: DailyNewLedger | null;
    /** Levels path starting band (21 §5). */
    levels_starting_level?: 'A1' | 'A2' | 'B1' | null;
    /** Rolling due-card counts for normal_due (21 §4.3). */
    due_counts_last_7?: number[];
    /** «كمّل من حيث وقفت» chips (21 §6.5). */
    last_decks?: Array<{
      deck_id: string;
      opened_at: string;
      mode: 'study' | 'browse';
    }>;
    split?: {
      lesson_minutes?: number;
      review_minutes?: number;
      cards_minutes?: number;
    } | null;
  } | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export function emptyStreak(): V2UserStreak {
  return {
    current: 0,
    best: 0,
    last_active_day: null,
    missed_days: [],
  };
}

export function normalizeStreak(value: unknown): V2UserStreak {
  if (!value || typeof value !== 'object') return emptyStreak();
  const v = value as Record<string, unknown>;
  const missed = Array.isArray(v.missed_days)
    ? v.missed_days.filter((d): d is string => typeof d === 'string').slice(0, 2)
    : [];
  return {
    current: typeof v.current === 'number' ? v.current : 0,
    best: typeof v.best === 'number' ? v.best : 0,
    last_active_day:
      typeof v.last_active_day === 'string' ? v.last_active_day : null,
    missed_days: missed,
  };
}

export function normalizeGender(value: unknown): V2UserGender | null {
  if (value === 'm' || value === 'f') return value;
  return null;
}

export function normalizeRole(value: unknown): V2UserRole {
  return value === 'admin' ? 'admin' : 'learner';
}

export function normalizeReminders(value: unknown): V2UserReminders {
  if (!value || typeof value !== 'object') {
    return { daily_enabled: false };
  }
  const v = value as Record<string, unknown>;
  return { daily_enabled: Boolean(v.daily_enabled) };
}

export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 30) : null;
}

const AUTOMATIC_NEW_SOURCES = new Set([
  'lesson',
  'intensive',
  'levels_path',
  'learner_picked',
]);

export function normalizeDailyNewLedger(
  value: unknown,
  fallbackLocalDate: string,
): DailyNewLedger {
  if (!value || typeof value !== 'object') {
    return emptyDailyNewLedger(fallbackLocalDate);
  }
  const v = value as Record<string, unknown>;
  const local_date =
    typeof v.local_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.local_date)
      ? v.local_date
      : fallbackLocalDate;
  const used_automatic =
    typeof v.used_automatic === 'number' && Number.isFinite(v.used_automatic)
      ? Math.max(0, Math.floor(v.used_automatic))
      : 0;
  const used_learner_picked =
    typeof v.used_learner_picked === 'number' &&
    Number.isFinite(v.used_learner_picked)
      ? Math.max(0, Math.floor(v.used_learner_picked))
      : 0;
  const by_source: DailyNewLedger['by_source'] = {};
  if (v.by_source && typeof v.by_source === 'object') {
    const raw = v.by_source as Record<string, unknown>;
    for (const [key, n] of Object.entries(raw)) {
      if (!AUTOMATIC_NEW_SOURCES.has(key)) continue;
      if (typeof n === 'number' && Number.isFinite(n)) {
        by_source[key as keyof DailyNewLedger['by_source']] = Math.max(
          0,
          Math.floor(n),
        );
      }
    }
  }
  return {
    local_date,
    used_automatic,
    used_learner_picked,
    by_source,
  };
}

export function normalizePractice(
  value: unknown,
  opts?: { local_date?: string },
): V2User['practice'] | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const daily =
    typeof v.daily_minutes === 'number' && Number.isFinite(v.daily_minutes)
      ? Math.round(v.daily_minutes)
      : null;
  if (daily == null || daily < 5) return null;
  const fallbackDate = opts?.local_date ?? '1970-01-01';
  const splitRaw =
    v.split && typeof v.split === 'object'
      ? (v.split as Record<string, unknown>)
      : null;
  const ledgerRaw = v.new_cards_today;
  const ledger =
    ledgerRaw === null || ledgerRaw === undefined
      ? null
      : normalizeDailyNewLedger(ledgerRaw, fallbackDate);
  const startLv = v.levels_starting_level;
  const levels_starting_level =
    startLv === 'A1' || startLv === 'A2' || startLv === 'B1' ? startLv : null;
  const dueRaw = Array.isArray(v.due_counts_last_7)
    ? (v.due_counts_last_7 as unknown[])
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 0)
        .slice(-7)
    : undefined;
  const lastDecksRaw = Array.isArray(v.last_decks) ? v.last_decks : null;
  const last_decks = lastDecksRaw
    ? lastDecksRaw
        .map((row) => {
          if (!row || typeof row !== 'object') return null;
          const r = row as Record<string, unknown>;
          const deck_id = typeof r.deck_id === 'string' ? r.deck_id : '';
          const opened_at =
            typeof r.opened_at === 'string' ? r.opened_at : '';
          const mode = r.mode === 'browse' ? 'browse' : 'study';
          if (!deck_id || !opened_at) return null;
          return { deck_id, opened_at, mode: mode as 'study' | 'browse' };
        })
        .filter((x): x is NonNullable<typeof x> => x != null)
        .slice(0, 3)
    : undefined;
  const pendingRaw = v.pending_pace;
  const pending_pace =
    pendingRaw === 'light' ||
    pendingRaw === 'normal' ||
    pendingRaw === 'intense'
      ? pendingRaw
      : null;
  const pending_pace_from =
    typeof v.pending_pace_from === 'string' ? v.pending_pace_from : null;
  return {
    daily_minutes: daily,
    pace: normalizePracticePace(v.pace),
    pending_pace,
    pending_pace_from,
    nudge_down_shown: Boolean(v.nudge_down_shown),
    nudge_up_shown: Boolean(v.nudge_up_shown),
    overflow_days_streak:
      typeof v.overflow_days_streak === 'number'
        ? Math.max(0, Math.floor(v.overflow_days_streak))
        : 0,
    clean_days_streak:
      typeof v.clean_days_streak === 'number'
        ? Math.max(0, Math.floor(v.clean_days_streak))
        : 0,
    new_cards_today: ledger,
    levels_starting_level,
    ...(dueRaw ? { due_counts_last_7: dueRaw } : {}),
    ...(last_decks && last_decks.length ? { last_decks } : {}),
    split: splitRaw
      ? {
          lesson_minutes:
            typeof splitRaw.lesson_minutes === 'number'
              ? splitRaw.lesson_minutes
              : undefined,
          review_minutes:
            typeof splitRaw.review_minutes === 'number'
              ? splitRaw.review_minutes
              : undefined,
          cards_minutes:
            typeof splitRaw.cards_minutes === 'number'
              ? splitRaw.cards_minutes
              : undefined,
        }
      : null,
  };
}

export {
  normalizeCoachDialect,
  normalizeMotivations,
  normalizeProficiency,
  normalizeNativeLang,
  normalizeTargetLang,
};
