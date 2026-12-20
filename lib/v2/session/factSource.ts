import type { LearnerFact, NourSession } from './types';

export function factSourceId(sessionId: string, index: number): string {
  return `${sessionId}:${index}`;
}

export function parseFactSource(
  raw: unknown,
): { sessionId: string | null; index: number } | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return { sessionId: null, index: raw };
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const namespaced = trimmed.match(/^(.*):(\d+)$/);
  if (namespaced) {
    return { sessionId: namespaced[1] || null, index: Number(namespaced[2]) };
  }
  const numeric = Number(trimmed);
  if (Number.isInteger(numeric)) return { sessionId: null, index: numeric };
  return null;
}

export function coerceFactSource(
  raw: unknown,
  fallbackSessionId: string,
): string {
  const parsed = parseFactSource(raw);
  if (!parsed) return `${fallbackSessionId}:invalid`;
  return factSourceId(parsed.sessionId || fallbackSessionId, parsed.index);
}

export function coerceLearnerFacts(
  facts: Array<{ text?: unknown; source_index?: unknown }> | LearnerFact[] | undefined,
  fallbackSessionId: string,
): LearnerFact[] {
  if (!Array.isArray(facts)) return [];
  const out: LearnerFact[] = [];
  for (const fact of facts) {
    const text = typeof fact?.text === 'string' ? fact.text.trim() : '';
    if (!text) continue;
    out.push({
      text,
      source_index: coerceFactSource(fact.source_index, fallbackSessionId),
    });
  }
  return out;
}

/** Resolve a namespaced source id against the session that owns that id. */
export function resolveFactSource(
  source: string,
  sessions: Record<string, Pick<NourSession, 'id' | 'messages'>>,
): { sessionId: string; index: number; role: 'user' | 'assistant' | null } | null {
  const parsed = parseFactSource(source);
  if (!parsed?.sessionId) return null;
  const session = sessions[parsed.sessionId];
  if (!session) return null;
  const message = session.messages[parsed.index];
  return {
    sessionId: parsed.sessionId,
    index: parsed.index,
    role: message?.role ?? null,
  };
}
