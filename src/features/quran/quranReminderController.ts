import { useEffect } from 'react';
import { AppState } from 'react-native';
import notifee, {
  AlarmType, AndroidImportance, AndroidVisibility, AuthorizationStatus, RepeatFrequency, TriggerType,
} from 'react-native-notify-kit';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';

export const QURAN_REMINDER_CHANNEL_ID = 'quran-reminder-v1';
export const QURAN_DAILY_TRIGGER_ID = 'iwkz-quran:daily';

interface SyncOptions {
  nowMs?: number;
  preserveIfUnchanged?: boolean;
}

interface SyncResult {
  scheduled: boolean;
  permissionDenied: boolean;
}

export function computeNextLocalReminderMs(timeHHmm: string, nowMs = Date.now()): number {
  const hour = Number(timeHHmm.slice(0, 2));
  const minute = Number(timeHHmm.slice(3));
  const reminder = new Date(nowMs);
  reminder.setHours(hour, minute, 0, 0);
  if (reminder.getTime() <= nowMs) reminder.setDate(reminder.getDate() + 1);
  return reminder.getTime();
}

let scheduledSignature: string | undefined;

async function cancelDailyReminder(): Promise<void> {
  await notifee.cancelTriggerNotifications([QURAN_DAILY_TRIGGER_ID]);
  scheduledSignature = undefined;
}

async function applyReminder({ nowMs, preserveIfUnchanged }: SyncOptions): Promise<SyncResult> {
  const { locale, quranReminderEnabled, quranReminderTime, quranStreakPaused } = useSettingsStore.getState();
  if (!quranReminderEnabled || quranStreakPaused) {
    await cancelDailyReminder();
    return { scheduled: false, permissionDenied: false };
  }

  const { authorizationStatus } = await notifee.getNotificationSettings();
  if (authorizationStatus !== AuthorizationStatus.AUTHORIZED && authorizationStatus !== AuthorizationStatus.PROVISIONAL) {
    await cancelDailyReminder();
    return { scheduled: false, permissionDenied: true };
  }

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || new Date(nowMs ?? Date.now()).getTimezoneOffset();
  const signature = JSON.stringify([quranReminderTime, locale, timeZone]);
  if (preserveIfUnchanged && scheduledSignature === signature) {
    const triggerIds = await notifee.getTriggerNotificationIds();
    if (triggerIds.includes(QURAN_DAILY_TRIGGER_ID)) {
      return { scheduled: true, permissionDenied: false };
    }
  }

  const t = i18n.getFixedT(locale);
  await notifee.createChannel({
    id: QURAN_REMINDER_CHANNEL_ID,
    name: t('quran.tracker.reminderChannelName'),
    importance: AndroidImportance.DEFAULT,
    visibility: AndroidVisibility.PUBLIC,
    bypassDnd: false,
    sound: 'default',
  });

  await notifee.createTriggerNotification({
    id: QURAN_DAILY_TRIGGER_ID,
    title: t('quran.tracker.reminderTitle'),
    body: t('quran.tracker.reminderBody'),
    android: {
      channelId: QURAN_REMINDER_CHANNEL_ID,
      smallIcon: 'ic_notification',
      pressAction: { id: 'default' },
      sound: 'default',
    },
    ios: { sound: 'default' },
  }, {
    type: TriggerType.TIMESTAMP,
    timestamp: computeNextLocalReminderMs(quranReminderTime, nowMs),
    repeatFrequency: RepeatFrequency.DAILY,
    alarmManager: { type: AlarmType.SET_AND_ALLOW_WHILE_IDLE },
  });
  scheduledSignature = signature;
  return { scheduled: true, permissionDenied: false };
}

let inFlight: Promise<SyncResult> | undefined;
let pendingOptions: SyncOptions | undefined;

export function syncQuranDailyReminder(options: SyncOptions = {}): Promise<SyncResult> {
  pendingOptions = options;
  inFlight ??= Promise.resolve().then(async () => {
    try {
      let result: SyncResult = { scheduled: false, permissionDenied: false };
      while (pendingOptions) {
        const next = pendingOptions;
        pendingOptions = undefined;
        try {
          result = await applyReminder(next);
        } catch (error) {
          if (!pendingOptions) throw error;
        }
      }
      return result;
    } finally {
      inFlight = undefined;
    }
  });
  return inFlight;
}

export async function handleQuranReminderToggle(enabled: boolean): Promise<SyncResult> {
  if (enabled) {
    const { authorizationStatus } = await notifee.getNotificationSettings();
    if (authorizationStatus === AuthorizationStatus.NOT_DETERMINED) await notifee.requestPermission();
  }
  useSettingsStore.getState().setQuranReminderEnabled(enabled);
  return syncQuranDailyReminder();
}

export function useQuranReminderSync(): void {
  const enabled = useSettingsStore((s) => s.quranReminderEnabled);
  const time = useSettingsStore((s) => s.quranReminderTime);
  const paused = useSettingsStore((s) => s.quranStreakPaused);
  const locale = useSettingsStore((s) => s.locale);

  useEffect(() => {
    void syncQuranDailyReminder().catch(() => {});
  }, [enabled, time, paused, locale]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncQuranDailyReminder({ preserveIfUnchanged: true }).catch(() => {});
    });
    return () => subscription.remove();
  }, []);
}
