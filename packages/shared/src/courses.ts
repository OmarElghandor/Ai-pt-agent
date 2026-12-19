/** Default course when v2_users.active_course is missing (00 §0d). */
export const DEFAULT_COURSE_ID = 'arz-pt-PT-portugal' as const;

export const PAIR_IDS = ['arz-pt-PT', 'arz-en', 'arz-de', 'en-de'] as const;
export type PairId = (typeof PAIR_IDS)[number];

export const COURSE_IDS = [
  'arz-pt-PT-portugal',
  'arz-en',
  'arz-de',
  'en-de',
] as const;
export type CourseId = (typeof COURSE_IDS)[number];

export type CourseStatus = 'dev' | 'beta' | 'live' | 'private';

export type CourseRegistryEntry = {
  id: CourseId;
  pairId: PairId;
  status: CourseStatus;
  helperLang: string;
  targetLang: string;
};

/** Minimal registry — full agent folders land in Track C. */
export const COURSE_REGISTRY: readonly CourseRegistryEntry[] = [
  {
    id: 'arz-pt-PT-portugal',
    pairId: 'arz-pt-PT',
    status: 'live',
    helperLang: 'arz',
    targetLang: 'pt-PT',
  },
  {
    id: 'arz-en',
    pairId: 'arz-en',
    status: 'dev',
    helperLang: 'arz',
    targetLang: 'en',
  },
  {
    id: 'arz-de',
    pairId: 'arz-de',
    status: 'dev',
    helperLang: 'arz',
    targetLang: 'de',
  },
  {
    id: 'en-de',
    pairId: 'en-de',
    status: 'dev',
    helperLang: 'en',
    targetLang: 'de',
  },
] as const;

export function resolveActiveCourse(
  activeCourse: string | null | undefined,
): CourseId {
  if (
    activeCourse &&
    (COURSE_IDS as readonly string[]).includes(activeCourse)
  ) {
    return activeCourse as CourseId;
  }
  return DEFAULT_COURSE_ID;
}

export function courseById(
  courseId: string | null | undefined,
): CourseRegistryEntry | undefined {
  if (!courseId) return undefined;
  return COURSE_REGISTRY.find((c) => c.id === courseId);
}

/** Live for everyone; beta only for admins / testers. */
export function courseSelectableForLearner(
  courseId: string | null | undefined,
  opts?: { admin?: boolean },
): boolean {
  const row = courseById(courseId);
  if (!row) return false;
  if (row.status === 'live') return true;
  if (row.status === 'beta' && opts?.admin) return true;
  return false;
}

export function liveCourses(): CourseRegistryEntry[] {
  return COURSE_REGISTRY.filter((c) => c.status === 'live');
}
