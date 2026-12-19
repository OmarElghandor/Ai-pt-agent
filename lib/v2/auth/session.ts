import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { getAuth } from './index';
import { isAdminEmail } from './env';
import {
  normalizeCoachDialect,
  normalizeGender,
  normalizeMotivations,
  normalizeNativeLang,
  normalizePractice,
  normalizeProficiency,
  normalizeReminders,
  normalizeRole,
  normalizeStreak,
  normalizeTargetLang,
  normalizeUsername,
  type V2User,
  type V2UserGender,
  type V2UserRole,
} from './types';
import { DEFAULT_LEARNER_TIMEZONE } from '@/lib/v2/progress/lessonProgressTypes';

function toV2User(raw: Record<string, unknown>): V2User {
  return {
    id: String(raw.id),
    name: String(raw.name ?? ''),
    email: String(raw.email ?? ''),
    emailVerified: Boolean(raw.emailVerified ?? raw.email_verified),
    image: (raw.image ?? raw.picture ?? null) as string | null,
    role: normalizeRole(raw.role),
    gender: normalizeGender(raw.gender),
    username: normalizeUsername(raw.username),
    native_lang: normalizeNativeLang(raw.native_lang),
    target_lang: normalizeTargetLang(raw.target_lang),
    coach_dialect: normalizeCoachDialect(raw.coach_dialect),
    motivations: normalizeMotivations(raw.motivations),
    proficiency: normalizeProficiency(raw.proficiency),
    reminders: normalizeReminders(raw.reminders),
    practice: normalizePractice(raw.practice),
    onboarded_at: (raw.onboarded_at as Date | string | null) ?? null,
    langify_user_id: (raw.langify_user_id as string | null) ?? null,
    ui_locale: normalizeUiLocale(raw.ui_locale),
    active_course:
      typeof raw.active_course === 'string' && raw.active_course.trim()
        ? raw.active_course.trim()
        : null,
    ai_consent_at: (raw.ai_consent_at as Date | string | null) ?? null,
    timezone:
      typeof raw.timezone === 'string' && raw.timezone.trim()
        ? raw.timezone
        : DEFAULT_LEARNER_TIMEZONE,
    streak: normalizeStreak(raw.streak),
    createdAt: (raw.createdAt as Date | string) ?? new Date(0),
    updatedAt: (raw.updatedAt as Date | string) ?? new Date(0),
  };
}

function normalizeUiLocale(
  raw: unknown,
): V2User['ui_locale'] {
  if (raw === 'en' || raw === 'ar-EG') return raw;
  return null;
}

/**
 * Current v2 user from the session cookie. Never reads user id from the request body/query/headers.
 * Returns null when unsigned.
 */
export async function getCurrentV2User(): Promise<V2User | null> {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });
  if (!session?.user) return null;
  const user = toV2User(session.user as unknown as Record<string, unknown>);
  // Prefer DB for profile fields so settings (gender, onboarded) apply immediately.
  try {
    const { getAuthDb } = await import('./getAuthDb');
    const { findV2UserDoc } = await import('./v2UserDoc');
    const db = await getAuthDb();
    const doc = await findV2UserDoc(db, user.id);
    if (doc) {
      user.name = String(doc.name ?? user.name);
      user.gender = normalizeGender(doc.gender);
      user.onboarded_at = (doc.onboarded_at as Date | string | null) ?? null;
      // ADMIN_EMAILS wins over a stale DB role (no re-sign-in required).
      const email = String(doc.email ?? user.email);
      const roleFromEnv: V2UserRole = isAdminEmail(email) ? 'admin' : 'learner';
      user.role = roleFromEnv;
      if (normalizeRole(doc.role) !== roleFromEnv) {
        const { updateV2UserDoc } = await import('./v2UserDoc');
        await updateV2UserDoc(db, user.id, { role: roleFromEnv }).catch(
          () => undefined,
        );
      }
      user.langify_user_id = doc.langify_user_id
        ? String(doc.langify_user_id)
        : null;
      user.image = (doc.picture as string | null) ?? user.image;
      user.emailVerified = Boolean(doc.email_verified ?? user.emailVerified);
      user.native_lang = normalizeNativeLang(doc.native_lang);
      user.target_lang = normalizeTargetLang(doc.target_lang);
      user.username = normalizeUsername(doc.username);
      user.coach_dialect = normalizeCoachDialect(doc.coach_dialect);
      user.motivations = normalizeMotivations(doc.motivations);
      user.proficiency = normalizeProficiency(doc.proficiency);
      user.reminders = normalizeReminders(doc.reminders);
      user.practice = normalizePractice(doc.practice);
      user.ui_locale = normalizeUiLocale(doc.ui_locale);
      user.active_course =
        typeof doc.active_course === 'string' && doc.active_course.trim()
          ? String(doc.active_course).trim()
          : null;
      user.ai_consent_at =
        (doc.ai_consent_at as Date | string | null) ?? null;
      user.timezone =
        typeof doc.timezone === 'string' && doc.timezone.trim()
          ? String(doc.timezone)
          : DEFAULT_LEARNER_TIMEZONE;
      user.streak = normalizeStreak(doc.streak);
    }
  } catch {
    // Session user is enough if Mongo is briefly unavailable.
  }
  return user;
}

/** Session user id, or null. Prefer getCurrentV2User when you need profile fields. */
export async function getCurrentV2UserId(): Promise<string | null> {
  const user = await getCurrentV2User();
  return user?.id ?? null;
}

export async function requireV2User(): Promise<
  { user: V2User; error?: undefined } | { user?: undefined; error: NextResponse }
> {
  const user = await getCurrentV2User();
  if (!user) {
    return {
      error: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    };
  }
  return { user };
}

export async function requireV2Admin(): Promise<
  { user: V2User; error?: undefined } | { user?: undefined; error: NextResponse }
> {
  const result = await requireV2User();
  if (result.error) return result;
  if (result.user.role !== 'admin') {
    return {
      error: NextResponse.json({ error: 'forbidden' }, { status: 403 }),
    };
  }
  return result;
}

/** Learner gender for tl / tl_f and voice; defaults to m per 00 §4. */
export async function getLearnerGender(): Promise<V2UserGender> {
  const user = await getCurrentV2User();
  return user?.gender === 'f' ? 'f' : 'm';
}

export function learnerGenderFromUser(user: V2User | null | undefined): V2UserGender {
  return user?.gender === 'f' ? 'f' : 'm';
}

export type { V2User, V2UserGender, V2UserRole };
