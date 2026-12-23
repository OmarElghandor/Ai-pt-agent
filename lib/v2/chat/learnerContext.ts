export { loadSuggestedSurfacesForUser } from '@/lib/v2/convo/session/suggestedWords';

/** Capitalize the first letter of a learner's display name for prompt headers. */
export function capitalizeLearnerName(name: string): string {
  const t = name.trim();
  if (!t) return t;
  return t.charAt(0).toLocaleUpperCase('en-US') + t.slice(1);
}
