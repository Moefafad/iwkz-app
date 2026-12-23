import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import notifee, { AlarmType, AndroidNotificationSetting, AuthorizationStatus } from 'react-native-notify-kit';

import { useSettingsStore } from '@/features/settings/store';

import * as livePrayer from '../../iwkzPrayerApi';
import { definePrayerRescheduleBackgroundTask, ensurePrayerBackgroundTaskRegistered } from '../backgroundTask';
import {
  handleAlertActivation, sendTestNotification, syncPrayerNotifications, useNotificationStatusStore,
} from '../controller';
import { notifyKitNotificationScheduler } from '../notifyKitScheduler';
import { PRAYER_RESCHEDULE_TASK_NAME, SAFEGUARD_TRIGGER_ID, TEST_NOTIFICATION_ID } from '../types';

jest.mock('react-native-notify-kit');

const getSettings = jest.mocked(notifee.getNotificationSettings);
const requestPermission = jest.mocked(notifee.requestPermission);
const createTrigger = jest.mocked(notifee.createTriggerNotification);
const getTriggerIds = jest.mocked(notifee.getTriggerNotificationIds);
const cancelTriggers = jest.mocked(notifee.cancelTriggerNotifications);
const display = jest.mocked(notifee.displayNotification);
const nowMs = Date.UTC(2026, 2, 28);

beforeEach(() => {
  jest.requireMock('react-native-notify-kit').__resetNotifyKitMock();
  jest.clearAllMocks();
  useSettingsStore.getState().resetSettings();
  useNotificationStatusStore.getState().reset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('creates all versioned channels with Do Not Disturb bypass disabled', async () => {
  await syncPrayerNotifications({ nowMs });
  expect(notifee.createChannels).toHaveBeenCalledWith([
    expect.objectContaining({ id: 'prayer-adhan-v1', bypassDnd: false, sound: 'adhan_short', importance: 4, vibration: true }),
    expect.objectContaining({ id: 'prayer-standard-v1', bypassDnd: false, sound: 'default', importance: 4, vibration: true }),
    expect.objectContaining({ id: 'prayer-silent-v1', bypassDnd: false, importance: 2, vibration: false }),
    expect.objectContaining({ id: 'prayer-reminder-v1', bypassDnd: false, sound: 'default', importance: 3, vibration: true }),
  ]);
  expect(jest.mocked(notifee.createChannels).mock.calls[0]?.[0][2]).not.toHaveProperty('sound');
});

it('prompts on first activation and does not prompt again after denial', async () => {
  const denied = { ...await notifee.getNotificationSettings(), authorizationStatus: AuthorizationStatus.DENIED };
  getSettings.mockResolvedValue(denied);
  requestPermission.mockResolvedValue(denied);
  getTriggerIds.mockResolvedValue(['iwkz-prayer:old', 'unrelated']);

  const result = await handleAlertActivation({ nowMs });
  expect(requestPermission).toHaveBeenCalledTimes(1);
  expect(useSettingsStore.getState().notificationPermissionPrompted).toBe(true);
  expect(result.scheduledCount).toBe(0);
  expect(cancelTriggers).toHaveBeenCalledWith(['iwkz-prayer:old']);
  await handleAlertActivation({ nowMs });
  expect(requestPermission).toHaveBeenCalledTimes(1);
  expect(createTrigger).not.toHaveBeenCalled();
});

it('cancels managed IDs before scheduling and uses inexact alarms when required', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const granted = await notifee.getNotificationSettings();
  getSettings.mockResolvedValue({ ...granted, android: { ...granted.android, alarm: AndroidNotificationSetting.DISABLED } });
  getTriggerIds.mockResolvedValue(['another-feature:1', 'iwkz-prayer:old', 'iwkz-prayer:safeguard']);
  const result = await syncPrayerNotifications({ nowMs });

  expect(cancelTriggers).toHaveBeenCalledTimes(1);
  expect(cancelTriggers).toHaveBeenCalledWith(['iwkz-prayer:old', 'iwkz-prayer:safeguard']);
  expect(createTrigger).toHaveBeenCalledTimes(45);
  expect(cancelTriggers.mock.invocationCallOrder[0]).toBeLessThan(createTrigger.mock.invocationCallOrder[0]!);
  for (const [, trigger] of createTrigger.mock.calls) {
    expect(trigger).toMatchObject({ alarmManager: { type: AlarmType.SET_AND_ALLOW_WHILE_IDLE } });
  }
  expect(result).toMatchObject({ scheduledCount: 45, degradedToInexact: true });
  expect(useNotificationStatusStore.getState()).toMatchObject({
    degradedToInexact: true, permissions: { exactAlarm: 'denied' },
  });
  expect(createTrigger.mock.calls[0]?.[0].android?.smallIcon).toBe('ic_notification');
});

it('coalesces overlapping requests and uses the latest options after the current sync', async () => {
  let release!: () => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const scheduleTrigger = jest.fn(notifyKitNotificationScheduler.scheduleTrigger);
  const scheduler = {
    ...notifyKitNotificationScheduler,
    scheduleTrigger,
    async ensureChannels() {
      entered();
      await blocked;
    },
  };
  const first = syncPrayerNotifications({ scheduler, nowMs });
  await started;
  const second = syncPrayerNotifications({ scheduler, nowMs: nowMs + 86_400_000 });
  const third = syncPrayerNotifications({ scheduler, nowMs: nowMs + 2 * 86_400_000 });
  expect(second).toBe(first);
  expect(third).toBe(first);
  expect(scheduleTrigger).not.toHaveBeenCalled();
  release();
  await third;
  expect(scheduleTrigger).toHaveBeenCalledTimes(90);
  expect(useNotificationStatusStore.getState().lastSyncAtMs).toBe(nowMs + 2 * 86_400_000);
});

it('sends a test alert with adhan sound when an obligatory adhan is enabled', async () => {
  expect(await sendTestNotification()).toBe('sent');
  expect(display).toHaveBeenCalledWith(expect.objectContaining({
    id: TEST_NOTIFICATION_ID, android: { channelId: 'prayer-adhan-v1', smallIcon: 'ic_notification', pressAction: { id: 'default' }, sound: 'adhan_short' },
  }));
});

it('sends a standard test alert when no obligatory adhan is enabled', async () => {
  const { setPrayerAlert } = useSettingsStore.getState();
  setPrayerAlert('subuh', 'off');
  setPrayerAlert('dzuhur', 'off');
  setPrayerAlert('maghrib', 'off');
  expect(await sendTestNotification()).toBe('sent');
  expect(display).toHaveBeenCalledWith(expect.objectContaining({
    android: { channelId: 'prayer-standard-v1', smallIcon: 'ic_notification', pressAction: { id: 'default' }, sound: 'default' },
  }));
});

it('requests test permission when undetermined and handles denial', async () => {
  const settings = await notifee.getNotificationSettings();
  getSettings.mockResolvedValue({ ...settings, authorizationStatus: AuthorizationStatus.NOT_DETERMINED });
  requestPermission.mockResolvedValue({ ...settings, authorizationStatus: AuthorizationStatus.DENIED });
  expect(await sendTestNotification()).toBe('denied');
  expect(requestPermission).toHaveBeenCalledTimes(1);
  expect(display).not.toHaveBeenCalled();
  expect(useNotificationStatusStore.getState().testNotificationStatus).toBe('denied');
});

it('records a test notification error', async () => {
  display.mockRejectedValueOnce(new Error('Native display failed'));
  expect(await sendTestNotification()).toBe('error');
  expect(useNotificationStatusStore.getState().testNotificationStatus).toBe('error');
});

it('registers the task at 720 minutes when available and unregistered', async () => {
  expect(await ensurePrayerBackgroundTaskRegistered()).toBe(true);
  expect(BackgroundTask.registerTaskAsync).toHaveBeenCalledWith(PRAYER_RESCHEDULE_TASK_NAME, { minimumInterval: 720 });
});

it('skips registration when restricted or already registered', async () => {
  jest.mocked(BackgroundTask.getStatusAsync).mockResolvedValueOnce(BackgroundTask.BackgroundTaskStatus.Restricted);
  expect(await ensurePrayerBackgroundTaskRegistered()).toBe(false);
  expect(TaskManager.isTaskRegisteredAsync).not.toHaveBeenCalled();

  jest.mocked(TaskManager.isTaskRegisteredAsync).mockResolvedValueOnce(true);
  expect(await ensurePrayerBackgroundTaskRegistered()).toBe(true);
  expect(BackgroundTask.registerTaskAsync).not.toHaveBeenCalled();
});

it('defines one executor and maps notification sync success and failure', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(nowMs);
  definePrayerRescheduleBackgroundTask();
  definePrayerRescheduleBackgroundTask();
  expect(TaskManager.defineTask).toHaveBeenCalledTimes(1);
  const [name, execute] = jest.mocked(TaskManager.defineTask).mock.calls[0]!;
  expect(name).toBe(PRAYER_RESCHEDULE_TASK_NAME);
  const payload = { data: {}, error: null, executionInfo: { eventId: 'test', taskName: name } };
  let reportOffline!: () => void;
  const refresh = jest.spyOn(livePrayer, 'refreshIwkzLivePrayer')
    .mockReturnValueOnce(new Promise((resolve) => {
      reportOffline = () => resolve({ updated: false, reason: 'offline' });
    }))
    .mockRejectedValueOnce(new Error('Refresh failed'))
    .mockResolvedValue({ updated: true, reason: 'updated' });

  const pending = execute(payload);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(notifee.createChannels).not.toHaveBeenCalled();
  reportOffline();
  expect(await pending).toBe(BackgroundTask.BackgroundTaskResult.Success);
  expect(notifee.createChannels).toHaveBeenCalledTimes(1);

  expect(await execute(payload)).toBe(BackgroundTask.BackgroundTaskResult.Success);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(notifee.createChannels).toHaveBeenCalledTimes(2);

  createTrigger.mockRejectedValueOnce(new Error('Native schedule failed'));
  expect(await execute(payload)).toBe(BackgroundTask.BackgroundTaskResult.Failed);
  expect(useNotificationStatusStore.getState().lastSyncError).toBe('Native schedule failed');
});

it('uses the device timezone for fallback copy and Berlin time for Berlin copy', async () => {
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...resolvedOptions.call(this), timeZone: 'Europe/London' };
  });
  const settings = useSettingsStore.getState();
  settings.setLocale('en');
  settings.setLocationMode('auto');
  settings.setEffectivePrayerSource('adhan-fallback');
  settings.setLastKnownLocation({ lat: 51.51, lon: -0.13, cityName: 'London', updatedAtMs: nowMs });
  const date = Date.UTC(2026, 11, 22, 9);
  const dzuhurId = 'iwkz-prayer:2026-12-22:dzuhur:main';

  const fallback = await syncPrayerNotifications({ nowMs: date });
  expect(fallback.plan?.triggers.find(({ id }) => id === dzuhurId)?.body).toContain('12:00');

  settings.setLocationMode('berlin');
  const berlin = await syncPrayerNotifications({ nowMs: date, timeZone: 'Asia/Jakarta' });
  expect(berlin.plan?.triggers.find(({ id }) => id === dzuhurId)?.body).toContain('12:10');
});

it('records the first trigger error and schedules remaining triggers including the safeguard', async () => {
  createTrigger.mockRejectedValueOnce(new Error('Native schedule failed'));
  const result = await syncPrayerNotifications({ nowMs });

  expect(result).toMatchObject({ scheduledCount: 44, degradedToInexact: false, error: 'Native schedule failed' });
  expect(createTrigger).toHaveBeenCalledTimes(45);
  expect(createTrigger).toHaveBeenLastCalledWith(expect.objectContaining({ id: SAFEGUARD_TRIGGER_ID }), expect.anything());
  expect(useNotificationStatusStore.getState()).toMatchObject({
    scheduledCount: 44, lastSyncAtMs: nowMs, lastSyncError: 'Native schedule failed',
  });
});

it('silently skips a trigger that elapses during native setup on the real clock', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(nowMs);
  const scheduler = {
    ...notifyKitNotificationScheduler,
    async ensureChannels() {
      clock.mockReturnValue(Date.UTC(2026, 2, 28, 2, 42));
    },
  };
  const result = await syncPrayerNotifications({ scheduler });

  expect(result.scheduledCount).toBe(44);
  expect(result.error).toBeUndefined();
  expect(createTrigger.mock.calls[0]?.[0].id).toBe('iwkz-prayer:2026-03-28:subuh:main');
  expect(useNotificationStatusStore.getState().lastSyncError).toBeNull();
});

it('reports no exact alarm permission on iOS and attaches the default sound', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const result = await syncPrayerNotifications({ nowMs });

  expect(result.degradedToInexact).toBe(false);
  expect(useNotificationStatusStore.getState().permissions.exactAlarm).toBe('not-applicable');
  expect(createTrigger).toHaveBeenCalledWith(
    expect.objectContaining({ ios: { sound: 'default' } }),
    expect.anything(),
  );
});
