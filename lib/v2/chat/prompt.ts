import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { V2User } from '@/lib/v2/auth/types';
import { learnerCurrentDay } from '@/lib/v2/progress/learnerDay';
import { loadSuggestedSurfacesForUser } from '@/lib/v2/convo/session/suggestedWords';

const SYSTEM_PATH = join(
  process.cwd(),
  'content/v2/chat/nour.system.md',
);

let cachedSystem: string | null = null;

export function loadNourSystemPrompt(): string {
  if (cachedSystem != null) return cachedSystem;
  cachedSystem = readFileSync(SYSTEM_PATH, 'utf8').trim();
  return cachedSystem;
}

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

/** Short learner context line inserted below the system prompt. */
export function formatLearnerLine(input: LearnerLineInput): string {
  const name =
    input.user.name?.trim().split(/\s+/)[0] ||
    input.user.username?.trim() ||
    'learner';
  const gender =
    input.user.gender === 'f'
      ? 'female'
      : input.user.gender === 'm'
        ? 'male'
        : 'unspecified';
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
