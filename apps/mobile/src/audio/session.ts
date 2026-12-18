import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import { setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';

export type AudioSessionKind = 'playback' | 'recording' | 'ui' | 'library';

type InterruptListener = (reason: 'app_inactive' | 'app_background' | 'manual') => void;

let appSub: NativeEventSubscription | null = null;
const interruptListeners = new Set<InterruptListener>();
let currentKind: AudioSessionKind | null = null;

/**
 * Configure the global AV session for the current activity (§2.5):
 * - Tutor / lesson playback: duck others, play in silent mode.
 * - UI sounds: respect the iOS silent switch (playsInSilentMode false).
 * - Library: duck + background playback (lock-screen wired later in MB11).
 * - Recording: allowsRecording + playInSilent.
 */
export async function configureAudioSession(
  kind: AudioSessionKind,
): Promise<void> {
  currentKind = kind;
  switch (kind) {
    case 'playback':
      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'duckOthers',
        allowsRecording: false,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
      });
      break;
    case 'library':
      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        allowsRecording: false,
        shouldPlayInBackground: true,
        shouldRouteThroughEarpiece: false,
      });
      break;
    case 'recording':
      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        allowsRecording: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
      });
      break;
    case 'ui':
      await setAudioModeAsync({
        playsInSilentMode: false,
        interruptionMode: 'mixWithOthers',
        allowsRecording: false,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
      });
      break;
  }
  await setIsAudioActiveAsync(true);
}

export function getCurrentAudioSessionKind(): AudioSessionKind | null {
  return currentKind;
}

function onAppStateChange(next: AppStateStatus) {
  if (next === 'inactive') {
    for (const fn of interruptListeners) fn('app_inactive');
  } else if (next === 'background') {
    // Library may keep playing; lesson/tutor listeners should pause.
    if (currentKind !== 'library') {
      for (const fn of interruptListeners) fn('app_background');
    }
  }
}

/** Subscribe to phone-call / headphone / app interruptions that should pause tutor audio. */
export function onAudioInterrupt(
  listener: InterruptListener,
): () => void {
  interruptListeners.add(listener);
  if (!appSub) {
    appSub = AppState.addEventListener('change', onAppStateChange);
  }
  return () => {
    interruptListeners.delete(listener);
    if (interruptListeners.size === 0 && appSub) {
      appSub.remove();
      appSub = null;
    }
  };
}

export async function deactivateAudio(): Promise<void> {
  await setIsAudioActiveAsync(false);
}
