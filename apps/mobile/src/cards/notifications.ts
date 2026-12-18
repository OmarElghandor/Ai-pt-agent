import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const EVENING_NOTIF_ID = 'az-evening-review';

/**
 * Reschedule the local «جلسة الليل جاهزة · N كارت» notification (20 §2.7).
 * Call when home loads or a session ends. No-ops if permission denied.
 */
export async function scheduleEveningReviewNotification(opts: {
  unlockHour: number;
  cardCount: number;
  title: string;
  body: string;
}): Promise<void> {
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== 'granted') {
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== 'granted') return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('review', {
        name: 'Review',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIF_ID).catch(
      () => undefined,
    );

    const hour = Math.max(0, Math.min(23, Math.floor(opts.unlockHour)));
    await Notifications.scheduleNotificationAsync({
      identifier: EVENING_NOTIF_ID,
      content: {
        title: opts.title,
        body: opts.body,
        data: { session: 'evening', count: opts.cardCount },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute: 0,
        channelId: Platform.OS === 'android' ? 'review' : undefined,
      },
    });
  } catch {
    // Notifications need a development build; Expo Go may limit triggers.
  }
}

export async function cancelEveningReviewNotification(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIF_ID);
  } catch {
    // ignore
  }
}
