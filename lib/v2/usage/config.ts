/**
 * Daily usage limits (00 §0e / 20r §H).
 * All free and subscriber numbers live in this one file.
 * Lessons, cards, SRS, and micro clips are not listed — they stay unlimited.
 */

export const USAGE_KINDS = [
  'chat_turns',
  'roleplay_calls',
  'review_turns',
  'mic_answers',
  'explain_answers',
] as const;

export type UsageKind = (typeof USAGE_KINDS)[number];

export type UsageTier = 'free' | 'subscriber';

export type UsageLimitsByKind = Record<UsageKind, number>;

/** Provisional launch numbers — change here only. */
export const USAGE_LIMITS: Record<UsageTier, UsageLimitsByKind> = {
  free: {
    chat_turns: 40,
    roleplay_calls: 3,
    review_turns: 20,
    mic_answers: 30,
    explain_answers: 20,
  },
  subscriber: {
    chat_turns: 200,
    roleplay_calls: 20,
    review_turns: 80,
    mic_answers: 120,
    explain_answers: 80,
  },
};

export function isUsageKind(value: string): value is UsageKind {
  return (USAGE_KINDS as readonly string[]).includes(value);
}

export function limitFor(tier: UsageTier, kind: UsageKind): number {
  return USAGE_LIMITS[tier][kind];
}
