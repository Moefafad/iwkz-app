import { Platform } from 'react-native';
import notifee, {
  AlarmType, AndroidImportance, AndroidNotificationSetting, AndroidVisibility,
  AuthorizationStatus, TriggerType, type NotificationSettings, type TimestampTrigger,
} from 'react-native-notify-kit';

import {
  NOTIFICATION_CHANNELS, PRAYER_TRIGGER_ID_PREFIX, type NotificationPermissionSnapshot,
  type NotificationScheduler,
} from './types';

async function permissionSnapshot(settings: NotificationSettings): Promise<NotificationPermissionSnapshot> {
  const { authorizationStatus, android } = settings;
  let notifications: NotificationPermissionSnapshot['notifications'] = 'not-determined';
  if (authorizationStatus === AuthorizationStatus.AUTHORIZED || authorizationStatus === AuthorizationStatus.PROVISIONAL) {
    notifications = 'granted';
  } else if (authorizationStatus === AuthorizationStatus.DENIED) {
    notifications = 'denied';
  }

  let exactAlarm: NotificationPermissionSnapshot['exactAlarm'] = 'not-applicable';
  let batteryOptimizationEnabled: boolean | null = null;
  if (Platform.OS === 'android') {
    if (android?.alarm === AndroidNotificationSetting.ENABLED) exactAlarm = 'granted';
    if (android?.alarm === AndroidNotificationSetting.DISABLED) exactAlarm = 'denied';

    try {
      batteryOptimizationEnabled = await notifee.isBatteryOptimizationEnabled();
    } catch {
      // The settings snapshot remains usable when battery optimization status is unavailable.
    }
  }
  return { notifications, exactAlarm, batteryOptimizationEnabled };
}

function nativeNotification(item: Parameters<NotificationScheduler['displayImmediate']>[0]) {
  return {
    id: item.id,
    title: item.title,
    body: item.body,
    android: {
      channelId: item.channelId,
      smallIcon: 'ic_notification',
      pressAction: { id: 'default' },
      ...(item.sound !== 'none' ? { sound: item.sound } : {}),
    },
    ios: item.sound === 'none' ? {} : { sound: 'default' },
  };
}

async function openSettings(open: () => Promise<void>) {
  try {
    await open();
  } catch {
    // The device may not provide the requested settings screen.
  }
}

let backgroundHandlerRegistered = false;

export function registerNotifyKitBackgroundEventHandler(): void {
  if (backgroundHandlerRegistered) return;
  notifee.onBackgroundEvent(async () => {});
  backgroundHandlerRegistered = true;
}

export const notifyKitNotificationScheduler: NotificationScheduler = {
  async ensureChannels(labels) {
    const common = { visibility: AndroidVisibility.PUBLIC, bypassDnd: false };
    await notifee.createChannels([
      { ...common, id: NOTIFICATION_CHANNELS.adhan, name: labels.adhan, importance: AndroidImportance.HIGH, sound: 'adhan_short', vibration: true },
      { ...common, id: NOTIFICATION_CHANNELS.standard, name: labels.standard, importance: AndroidImportance.HIGH, sound: 'default', vibration: true },
      { ...common, id: NOTIFICATION_CHANNELS.silent, name: labels.silent, importance: AndroidImportance.LOW, vibration: false },
      { ...common, id: NOTIFICATION_CHANNELS.reminder, name: labels.reminder, importance: AndroidImportance.DEFAULT, sound: 'default', vibration: true },
    ]);
  },
  async getPermissionSnapshot() {
    return permissionSnapshot(await notifee.getNotificationSettings());
  },
  async requestPermission() {
    return permissionSnapshot(await notifee.requestPermission());
  },
  async getManagedTriggerIds() {
    return (await notifee.getTriggerNotificationIds()).filter((id) => id.startsWith(PRAYER_TRIGGER_ID_PREFIX));
  },
  async cancelTriggers(ids) {
    if (ids.length > 0) await notifee.cancelTriggerNotifications([...ids]);
  },
  async scheduleTrigger(item, { exact }) {
    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: item.timestampMs,
      alarmManager: { type: exact ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE },
    };
    await notifee.createTriggerNotification(nativeNotification(item), trigger);
  },
  async displayImmediate(item) {
    await notifee.displayNotification(nativeNotification(item));
  },
  openNotificationSettings: () => openSettings(() => notifee.openNotificationSettings()),
  openExactAlarmSettings: () => openSettings(() => notifee.openAlarmPermissionSettings()),
  openBatteryOptimizationSettings: () => openSettings(() => notifee.openBatteryOptimizationSettings()),
};
