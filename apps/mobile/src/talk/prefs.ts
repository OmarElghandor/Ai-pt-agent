import * as SecureStore from 'expo-secure-store';

export type TalkModeId = 'practice' | 'free' | 'session' | 'custom' | 'roleplay';
export type ChatUiMode = 'voice' | 'chat';

const LAST_MODE_KEY = 'v2.talk.lastMode';
const UI_MODE_KEY = 'v2.chat.uiMode';
const NOUR_SESSION_KEY = 'v2.nour.session.id';

export async function readLastTalkMode(): Promise<TalkModeId | null> {
  try {
    const v = await SecureStore.getItemAsync(LAST_MODE_KEY);
    if (
      v === 'practice' ||
      v === 'free' ||
      v === 'session' ||
      v === 'custom' ||
      v === 'roleplay'
    ) {
      return v;
    }
    if (v === 'learn') return 'roleplay';
  } catch {
    /* ignore */
  }
  return null;
}

export async function writeLastTalkMode(mode: TalkModeId): Promise<void> {
  try {
    await SecureStore.setItemAsync(LAST_MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export async function readChatUiMode(): Promise<ChatUiMode> {
  try {
    const v = await SecureStore.getItemAsync(UI_MODE_KEY);
    if (v === 'chat' || v === 'voice') return v;
  } catch {
    /* ignore */
  }
  return 'voice';
}

export async function writeChatUiMode(mode: ChatUiMode): Promise<void> {
  try {
    await SecureStore.setItemAsync(UI_MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export async function readNourSessionId(): Promise<string | null> {
  try {
    const v = await SecureStore.getItemAsync(NOUR_SESSION_KEY);
    return v?.trim() || null;
  } catch {
    return null;
  }
}

export async function writeNourSessionId(id: string | null): Promise<void> {
  try {
    if (!id) {
      await SecureStore.deleteItemAsync(NOUR_SESSION_KEY);
    } else {
      await SecureStore.setItemAsync(NOUR_SESSION_KEY, id);
    }
  } catch {
    /* ignore */
  }
}
