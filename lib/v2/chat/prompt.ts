import type { V2User } from '@/lib/v2/auth/types';
import { learnerGenderFromUser } from '@/lib/v2/auth/session';
import { capitalizeLearnerName } from '@/lib/v2/convo/free/opening';
import { learnerCurrentDay } from '@/lib/v2/progress/learnerDay';
import { loadSuggestedSurfacesForUser } from '@/lib/v2/convo/session/suggestedWords';

export {
  buildChatTrailerMessage,
  buildNourSystemPrompt,
  loadNourChatPrompt,
  loadNourSystemPrompt,
  loadNourTeachPrompt,
} from './promptFiles';

function proficiencyLabel(
  proficiency: V2User['proficiency'],
  day: number,
): string {
  const cefr =
    proficiency === 'zero' || proficiency === 'words'
      ? 'A0–A1'
      : proficiency === 'basics' || proficiency === 'quiz'
        ? 'A1'
        : 'A1';
  return `${cefr}, studied up to day ${day}`;
}

export type LearnerLineInput = {
  user: V2User;
  day?: number;
  recentWords?: string[];
};

/** Latin first name → Egyptian Arabic address form (stops «يا عمرو»). */
const LATIN_TO_AR_NAME: Record<string, string> = {
  omar: 'عمر',
  ahmed: 'أحمد',
  mohamed: 'محمد',
  muhammad: 'محمد',
  ali: 'علي',
  youssef: 'يوسف',
  yusuf: 'يوسف',
  sara: 'سارة',
  sarah: 'سارة',
  nour: 'نور',
  fatma: 'فاطمة',
  layla: 'ليلى',
};

function learnerDisplayName(rawName: string): string {
  const name = capitalizeLearnerName(rawName) || rawName;
  if (/[\u0600-\u06FF]/.test(name)) return name;
  const ar = LATIN_TO_AR_NAME[name.toLowerCase()];
  return ar ? `${name} / ${ar}` : name;
}

/** Short learner context line inserted below the system prompt. */
export function formatLearnerLine(input: LearnerLineInput): string {
  const rawName =
    input.user.name?.trim().split(/\s+/)[0] ||
    input.user.username?.trim() ||
    'learner';
  const name = learnerDisplayName(rawName);
  // 00 §4: default male when unset.
  const gender = learnerGenderFromUser(input.user) === 'f' ? 'female' : 'male';
  const day = input.day ?? 1;
  const level = proficiencyLabel(input.user.proficiency, day);
  const words = (input.recentWords ?? []).slice(0, 20);
  const wordsPart =
    words.length > 0
      ? ` Recent words (hint only, not a rule): ${words.join(', ')}.`
      : '';
  return `Learner: ${name}, gender ${gender}, level ${level}.${wordsPart}`;
}

export async function buildLearnerLine(user: V2User): Promise<string> {
  const [day, recentWords] = await Promise.all([
    learnerCurrentDay(user.id),
    loadSuggestedSurfacesForUser(user.id, 20).catch(() => [] as string[]),
  ]);
  return formatLearnerLine({ user, day, recentWords });
}
