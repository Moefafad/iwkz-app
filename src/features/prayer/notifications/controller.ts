import { create } from 'zustand';

import datasetJson from '../../../../assets/data/iwkz-prayer-berlin.json';
import { useSettingsStore } from '@/features/settings/store';
import type { AppLocale } from '@/features/settings/types';
import i18n from '@/shared/i18n';

import { getDeviceTimeZone } from '../berlinTime';
import { useLivePrayerStore, type LivePrayerDay } from '../iwkzPrayerCache';
import { OBLIGATORY_PRAYER_KEYS } from '../scheduleResolver';
import type { IwkzPrayerDataset, PrayerKey } from '../types';
import { notifyKitNotificationScheduler } from './notifyKitScheduler';
import { buildTriggerWindowPlan } from './planner';
import {
  NOTIFICATION_CHANNELS, TEST_NOTIFICATION_ID, type NotificationCopyBuilder,
  type NotificationPermissionSnapshot, type NotificationScheduler, type TriggerWindowPlan,
} from './types';

type TestNotificationStatus = 'idle' | 'sent' | 'denied' | 'error';
type NotificationStatus = {
  permissions: NotificationPermissionSnapshot;
  hasLoadedPermissions: boolean;
  lastSyncAtMs: number | null;
  scheduledCount: number;
  degradedToInexact: boolean;
  lastSyncError: string | null;
  testNotificationStatus: TestNotificationStatus;
};

const initialStatus: NotificationStatus = {
  permissions: { notifications: 'not-determined', exactAlarm: 'not-applicable', batteryOptimizationEnabled: null },
  hasLoadedPermissions: false,
  lastSyncAtMs: null,
  scheduledCount: 0,
  degradedToInexact: false,
  lastSyncError: null,
  testNotificationStatus: 'idle',
};

export const useNotificationStatusStore = create<NotificationStatus & { reset: () => void }>((set) => ({
  ...initialStatus,
  reset: () => set(initialStatus),
}));

export function buildNotificationCopy(locale: AppLocale): NotificationCopyBuilder {
  const t = i18n.getFixedT(locale);
  const prayerName = (key: PrayerKey) => t(`prayer.names.${key}`, { defaultValue: key });
  return {
    prayerTitle: (key) => t('prayer.notifications.prayerTitle', { prayer: prayerName(key), defaultValue: '{{prayer}} prayer' }),
    prayerBody: (key, time) => t('prayer.notifications.prayerBody', { prayer: prayerName(key), time, defaultValue: '{{prayer}} begins at {{time}}.' }),
    preReminderTitle: (key, minutes) => t('prayer.notifications.preReminderTitle', { prayer: prayerName(key), minutes, defaultValue: '{{prayer}} in {{minutes}} minutes' }),
    preReminderBody: (key, time) => t('prayer.notifications.preReminderBody', { prayer: prayerName(key), time, defaultValue: '{{prayer}} begins at {{time}}.' }),
    safeguardTitle: () => t('prayer.notifications.safeguardTitle', { defaultValue: 'Refresh prayer alerts' }),
    safeguardBody: () => t('prayer.notifications.safeguardBody', { defaultValue: 'Open the app to schedule upcoming prayer alerts.' }),
    testTitle: () => t('prayer.notifications.testTitle', { defaultValue: 'Test prayer alert' }),
    testBody: () => t('prayer.notifications.testBody', { defaultValue: 'Prayer notifications are working.' }),
    channels: {
      adhan: t('prayer.notifications.channels.adhan', { defaultValue: 'Adhan' }),
      standard: t('prayer.notifications.channels.standard', { defaultValue: 'Prayer alerts' }),
      silent: t('prayer.notifications.channels.silent', { defaultValue: 'Silent prayer alerts' }),
      reminder: t('prayer.notifications.channels.reminder', { defaultValue: 'Prayer reminders' }),
    },
  };
}

type SyncOptions = {
  scheduler?: NotificationScheduler;
  nowMs?: number;
  dataset?: IwkzPrayerDataset;
  liveDays?: Record<string, LivePrayerDay>;
  timeZone?: string;
};
type SyncResult =
  | { scheduledCount: number; degradedToInexact: boolean; plan: TriggerWindowPlan; error?: undefined }
  | { scheduledCount: number; degradedToInexact: boolean; plan: TriggerWindowPlan | null; error: string };

function updatePermissions(permissions: NotificationPermissionSnapshot) {
  useNotificationStatusStore.setState({ permissions, hasLoadedPermissions: true });
  return permissions;
}

export async function refreshNotificationPermissions(scheduler = notifyKitNotificationScheduler) {
  try {
    return updatePermissions(await scheduler.getPermissionSnapshot());
  } catch {
    return useNotificationStatusStore.getState().permissions;
  }
}

export async function requestNotificationPermission(scheduler = notifyKitNotificationScheduler) {
  const permissions = await scheduler.requestPermission();
  useSettingsStore.getState().setNotificationPermissionPrompted(true);
  return updatePermissions(permissions);
}

function formatError(cause: unknown): string {
  return cause instanceof Error ? cause.message || cause.name : String(cause) || 'Notification sync failed';
}

async function runSync(options: SyncOptions): Promise<SyncResult> {
  const {
    scheduler = notifyKitNotificationScheduler,
    nowMs = Date.now(),
    dataset = datasetJson as IwkzPrayerDataset,
    timeZone = getDeviceTimeZone(),
  } = options;
  const isRealClock = options.nowMs === undefined;
  const settings = useSettingsStore.getState();
  let { scheduledCount, degradedToInexact } = useNotificationStatusStore.getState();
  let plan: TriggerWindowPlan | null = null;
  try {
    const copy = buildNotificationCopy(settings.locale);
    await scheduler.ensureChannels(copy.channels);
    const permissions = updatePermissions(await scheduler.getPermissionSnapshot());
    plan = buildTriggerWindowPlan({
      nowMs, dataset, timeZone, copy,
      liveDays: settings.homeLiveSyncEnabled ? options.liveDays ?? useLivePrayerStore.getState().days : undefined,
      effectiveSource: settings.locationMode === 'berlin' ? 'iwkz-berlin' : settings.effectivePrayerSource,
      lastKnownLocation: settings.lastKnownLocation,
      alerts: settings.prayerAlerts,
      preReminderMinutes: settings.preReminderMinutes,
    });
    const managedIds = await scheduler.getManagedTriggerIds();
    if (managedIds.length > 0) await scheduler.cancelTriggers(managedIds);
    scheduledCount = 0;
    degradedToInexact = false;

    let firstScheduleError: string | null = null;
    if (permissions.notifications === 'granted' && plan.triggers.length > 0) {
      const exact = permissions.exactAlarm !== 'denied';
      for (const trigger of plan.triggers) {
        if (isRealClock && trigger.timestampMs <= Date.now()) continue;
        try {
          await scheduler.scheduleTrigger(trigger, { exact });
          scheduledCount += 1;
          degradedToInexact = !exact;
        } catch (cause) {
          firstScheduleError ??= formatError(cause);
        }
      }
    }

    useNotificationStatusStore.setState({ scheduledCount, degradedToInexact, lastSyncAtMs: nowMs, lastSyncError: firstScheduleError });
    return { scheduledCount, degradedToInexact, plan, ...(firstScheduleError ? { error: firstScheduleError } : {}) };
  } catch (cause) {
    const error = formatError(cause);
    useNotificationStatusStore.setState({ scheduledCount, degradedToInexact, lastSyncError: error });
    return { scheduledCount, degradedToInexact, plan, error };
  }
}

let inFlight: Promise<SyncResult> | undefined;
let pendingOptions: SyncOptions | undefined;

export function syncPrayerNotifications(options: SyncOptions = {}): Promise<SyncResult> {
  if (inFlight) {
    pendingOptions = options;
    return inFlight;
  }

  inFlight = Promise.resolve().then(async () => {
    try {
      let result = await runSync(options);
      while (pendingOptions) {
        const nextOptions = pendingOptions;
        pendingOptions = undefined;
        result = await runSync(nextOptions);
      }
      return result;
    } finally {
      inFlight = undefined;
    }
  });
  return inFlight;
}

export async function handleAlertActivation(options: SyncOptions = {}) {
  const scheduler = options.scheduler ?? notifyKitNotificationScheduler;
  try {
    const snapshot = await scheduler.getPermissionSnapshot();
    if (!useSettingsStore.getState().notificationPermissionPrompted || snapshot.notifications === 'not-determined') {
      await requestNotificationPermission(scheduler);
    }
  } catch {
    // Sync still reads the current native permission state and reports scheduling errors.
  }
  return syncPrayerNotifications(options);
}

export async function sendTestNotification(scheduler = notifyKitNotificationScheduler): Promise<Exclude<TestNotificationStatus, 'idle'>> {
  let testNotificationStatus: Exclude<TestNotificationStatus, 'idle'>;
  try {
    const settings = useSettingsStore.getState();
    const copy = buildNotificationCopy(settings.locale);
    await scheduler.ensureChannels(copy.channels);
    let permissions = updatePermissions(await scheduler.getPermissionSnapshot());
    if (permissions.notifications === 'not-determined') permissions = await requestNotificationPermission(scheduler);

    if (permissions.notifications === 'granted') {
      const adhan = OBLIGATORY_PRAYER_KEYS.some((key) => settings.prayerAlerts[key] === 'adhan');
      await scheduler.displayImmediate({
        id: TEST_NOTIFICATION_ID,
        channelId: adhan ? NOTIFICATION_CHANNELS.adhan : NOTIFICATION_CHANNELS.standard,
        sound: adhan ? 'adhan_short' : 'default',
        title: copy.testTitle(), body: copy.testBody(),
      });
      testNotificationStatus = 'sent';
    } else {
      testNotificationStatus = 'denied';
    }
  } catch {
    testNotificationStatus = 'error';
  }

  useNotificationStatusStore.setState({ testNotificationStatus });
  return testNotificationStatus;
}

export const openNotificationSettings = (scheduler = notifyKitNotificationScheduler) => scheduler.openNotificationSettings();
export const openExactAlarmSettings = (scheduler = notifyKitNotificationScheduler) => scheduler.openExactAlarmSettings();
export const openBatteryOptimizationSettings = (scheduler = notifyKitNotificationScheduler) => scheduler.openBatteryOptimizationSettings();
