import {
  defaultPlayMode,
  NOUR_MUTE_KEY,
  PLAY_MODE_KEY,
  SKIP_WAITS_KEY,
  type PlayMode,
} from './modeMap';

function readBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = localStorage.getItem(key);
    if (v === null) return fallback;
    return v === '1' || v === 'true';
  } catch {
    return fallback;
  }
}

function writeBool(key: string, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function readPlayMode(): PlayMode {
  if (typeof window === 'undefined') return defaultPlayMode();
  try {
    const v = localStorage.getItem(PLAY_MODE_KEY);
    if (v === 'pages' || v === 'chat') return v;
  } catch {
    /* ignore */
  }
  return defaultPlayMode();
}

export function writePlayMode(mode: PlayMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PLAY_MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function readNourMute(): boolean {
  return readBool(NOUR_MUTE_KEY, false);
}

export function writeNourMute(muted: boolean): void {
  writeBool(NOUR_MUTE_KEY, muted);
}

export function readSkipWaits(): boolean {
  return readBool(SKIP_WAITS_KEY, false);
}

export function writeSkipWaits(skip: boolean): void {
  writeBool(SKIP_WAITS_KEY, skip);
}
