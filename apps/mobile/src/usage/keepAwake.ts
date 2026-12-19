import { useKeepAwake } from 'expo-keep-awake';

/** Keep the screen on during voice chat and role-play. */
export function useTalkKeepAwake(): void {
  useKeepAwake();
}
