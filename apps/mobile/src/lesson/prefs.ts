import * as SecureStore from 'expo-secure-store';
import {
  NOUR_MUTE_KEY,
  PLAY_MODE_KEY,
  defaultPlayMode,
  type PlayMode,
} from '@a-z-talkie/shared/lessonChat';

export async function readPlayMode(): Promise<PlayMode> {
  try {
    const v = await SecureStore.getItemAsync(PLAY_MODE_KEY);
    if (v === 'pages' || v === 'chat') return v;
  } catch {
    // ignore
  }
  return defaultPlayMode();
}

export async function writePlayMode(mode: PlayMode): Promise<void> {
  try {
    await SecureStore.setItemAsync(PLAY_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export async function readNourMute(): Promise<boolean> {
  try {
    const v = await SecureStore.getItemAsync(NOUR_MUTE_KEY);
    return v === '1';
  } catch {
    return false;
  }
}

export async function writeNourMute(muted: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(NOUR_MUTE_KEY, muted ? '1' : '0');
  } catch {
    // ignore
  }
}
