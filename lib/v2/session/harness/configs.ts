export type SessionConfigId = 'A' | 'B' | 'C' | 'D' | 'B-skip';

export type SessionConfig = {
  id: SessionConfigId;
  chat: string;
  teach: string;
  director: string;
  skip: boolean;
};

const B235 = 'Qwen/Qwen3-235B-A22B-Instruct-2507';
const MAX38 = 'Qwen/Qwen3.8-Max';
const MAX4 = 'Qwen/Qwen4-Max';

export const SESSION_CONFIGS: Record<SessionConfigId, SessionConfig> = {
  A: { id: 'A', chat: B235, teach: MAX38, director: MAX38, skip: false },
  B: { id: 'B', chat: B235, teach: B235, director: MAX38, skip: false },
  C: { id: 'C', chat: B235, teach: B235, director: B235, skip: false },
  D: { id: 'D', chat: B235, teach: B235, director: MAX4, skip: false },
  'B-skip': { id: 'B-skip', chat: B235, teach: B235, director: MAX38, skip: true },
};

export function parseConfigList(raw: string | undefined): SessionConfig[] {
  if (!raw || raw === 'all') return Object.values(SESSION_CONFIGS);
  return raw.split(',').map((id) => {
    const hit = SESSION_CONFIGS[id.trim() as SessionConfigId];
    if (!hit) throw new Error(`unknown config ${id}`);
    return hit;
  });
}
