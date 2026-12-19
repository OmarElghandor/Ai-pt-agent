const DEFAULT_CHAT = 'Qwen/Qwen3-235B-A22B-Instruct-2507';
const DEFAULT_MAX = 'Qwen/Qwen3.8-Max';

function envStr(name: string, fallback: string): string {
  const raw = process.env[name]?.trim();
  return raw || fallback;
}

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]?.trim());
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
}

export function sessionChatModelId(override?: string | null): string {
  return override?.trim() || envStr('V2_SESSION_CHAT_MODEL', DEFAULT_CHAT);
}

export function sessionTeachModelId(override?: string | null): string {
  return override?.trim() || envStr('V2_SESSION_TEACH_MODEL', DEFAULT_MAX);
}

export function sessionDirectorModelId(override?: string | null): string {
  return override?.trim() || envStr('V2_SESSION_DIRECTOR_MODEL', DEFAULT_MAX);
}

export function sessionCorrectModelId(override?: string | null): string {
  const session = override?.trim() || process.env.V2_SESSION_CORRECT_MODEL?.trim();
  if (session) return session;
  return envStr('V2_CHAT_CORRECT_MODEL', DEFAULT_CHAT);
}

export function sessionDirectorEvery(): number {
  return envInt('V2_SESSION_DIRECTOR_EVERY', 6);
}

export function sessionDirectorSkipOn(): boolean {
  const raw = process.env.V2_SESSION_DIRECTOR_SKIP?.trim().toLowerCase() ?? '';
  return raw === 'on' || raw === 'true' || raw === '1' || raw === 'yes';
}

export function sessionRecentMessages(): number {
  return envInt('V2_SESSION_RECENT_MESSAGES', 12);
}

export function sessionMaxTurns(): number {
  return envInt('V2_SESSION_MAX_TURNS', 45);
}
