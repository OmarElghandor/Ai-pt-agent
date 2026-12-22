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
const DAILY_NOTIF_ID = 'az-daily-study';
const TRIAL_REMINDER_NOTIF_ID = 'az-trial-ending';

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
    const { status } = await Notifications.getPermissionsAsync();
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

export async function scheduleDailyStudyReminder(opts: {
  hour: number;
  title: string;
  body: string;
}): Promise<void> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('study', {
        name: 'Study',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    await Notifications.cancelScheduledNotificationAsync(DAILY_NOTIF_ID).catch(
      () => undefined,
    );
    const hour = Math.max(0, Math.min(23, Math.floor(opts.hour)));
    await Notifications.scheduleNotificationAsync({
      identifier: DAILY_NOTIF_ID,
      content: {
        title: opts.title,
        body: opts.body,
        data: { session: 'daily' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute: 0,
        channelId: Platform.OS === 'android' ? 'study' : undefined,
      },
    });
  } catch {
    // Notifications need a development build.
  }
}

export async function cancelEveningReviewNotification(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIF_ID);
  } catch {
    // ignore
  }
}

/**
 * Schedule a local reminder 2 days before a store trial converts (26-paywall O6).
 * No-ops if fewer than 2 days remain or notification permission is denied.
 */
export async function scheduleTrialEndingReminder(opts: {
  trialEndDate: Date;
  title: string;
  body: string;
}): Promise<void> {
  try {
    const fireAt = new Date(opts.trialEndDate.getTime() - 2 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(fireAt.getTime()) || fireAt.getTime() <= Date.now()) return;

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== 'granted') return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('billing', {
        name: 'Subscription',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    await Notifications.cancelScheduledNotificationAsync(
      TRIAL_REMINDER_NOTIF_ID,
    ).catch(() => undefined);

    await Notifications.scheduleNotificationAsync({
      identifier: TRIAL_REMINDER_NOTIF_ID,
      content: {
        title: opts.title,
        body: opts.body,
        data: { kind: 'trial_ending' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        channelId: Platform.OS === 'android' ? 'billing' : undefined,
      },
    });
  } catch {
    // Notifications need a development build.
  }
}

export async function cancelTrialEndingReminder(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(TRIAL_REMINDER_NOTIF_ID);
  } catch {
    // ignore
  }
}
