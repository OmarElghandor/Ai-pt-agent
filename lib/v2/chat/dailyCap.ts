/** UTC calendar day key for the free-chat message cap. */
export function chatDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function chatDailyCap(): number {
  const raw = process.env.V2_CHAT_DAILY_CAP?.trim();
  if (!raw) return 80;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 80;
  return Math.floor(n);
}

/**
 * Max free-talk explain turns on `V2_CHAT_TEACH_MODEL` per user per UTC day.
 * Above the cap, explain turns fall back to `V2_CHAT_MODEL` (no 429).
 */
export function chatTeachDailyCap(): number {
  const raw = process.env.V2_CHAT_TEACH_DAILY_CAP?.trim();
  if (!raw) return 20;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 20;
  return Math.floor(n);
}
