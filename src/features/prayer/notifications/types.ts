import type { PrayerKey } from '../types';

export const NOTIFICATION_CHANNELS = {
  adhan: 'prayer-adhan-v1',
  standard: 'prayer-standard-v1',
  silent: 'prayer-silent-v1',
  reminder: 'prayer-reminder-v1',
} as const;
export const MAX_ACTIVE_TRIGGERS = 45;
export const MAX_PLANNING_DAYS = 14;
export const PRAYER_TRIGGER_ID_PREFIX = 'iwkz-prayer:';
export const SAFEGUARD_TRIGGER_ID = 'iwkz-prayer:safeguard';
export const TEST_NOTIFICATION_ID = 'iwkz-prayer:test';
export const PRAYER_RESCHEDULE_TASK_NAME = 'iwkz-prayer-reschedule-v1';

export type NotificationChannelId = (typeof NOTIFICATION_CHANNELS)[keyof typeof NOTIFICATION_CHANNELS];
export type NotificationAuthStatus = 'granted' | 'denied' | 'not-determined';
export type ExactAlarmStatus = 'granted' | 'denied' | 'not-applicable';
export type NotificationPermissionSnapshot = {
  notifications: NotificationAuthStatus;
  exactAlarm: ExactAlarmStatus;
  batteryOptimizationEnabled: boolean | null;
};

export type PlannedTriggerKind = 'prayer' | 'pre-reminder' | 'safeguard';
type NotificationContent = {
  id: string;
  channelId: NotificationChannelId;
  sound: 'adhan_short' | 'default' | 'none';
  title: string;
  body: string;
};
export type PlannedTriggerNotification = NotificationContent & {
  kind: PlannedTriggerKind;
  prayerKey?: PrayerKey;
  dateKey?: string;
  timestampMs: number;
};
export type TriggerWindowPlan = {
  triggers: PlannedTriggerNotification[];
  slotsPerDay: number;
  coveredDays: number;
  safeguardIncluded: boolean;
  usedFallbackUnavailable: boolean;
};

export type ChannelLabels = { adhan: string; standard: string; silent: string; reminder: string };
export type NotificationCopyBuilder = {
  prayerTitle: (key: PrayerKey) => string;
  prayerBody: (key: PrayerKey, displayTime: string) => string;
  preReminderTitle: (key: PrayerKey, minutes: number) => string;
  preReminderBody: (key: PrayerKey, displayTime: string) => string;
  safeguardTitle: () => string;
  safeguardBody: () => string;
  testTitle: () => string;
  testBody: () => string;
  channels: ChannelLabels;
};

export interface NotificationScheduler {
  ensureChannels(labels: ChannelLabels): Promise<void>;
  getPermissionSnapshot(): Promise<NotificationPermissionSnapshot>;
  requestPermission(): Promise<NotificationPermissionSnapshot>;
  getManagedTriggerIds(): Promise<string[]>;
  cancelTriggers(ids: readonly string[]): Promise<void>;
  scheduleTrigger(trigger: PlannedTriggerNotification, options: { exact: boolean }): Promise<void>;
  displayImmediate(notification: NotificationContent): Promise<void>;
  openNotificationSettings(): Promise<void>;
  openExactAlarmSettings(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
}
