import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import notifee, {
  AlarmType, AndroidImportance, AndroidNotificationSetting, AndroidVisibility,
  AuthorizationStatus, RepeatFrequency, TriggerType,
} from 'react-native-notify-kit';

import { syncPrayerNotifications, useNotificationStatusStore } from '@/features/prayer/notifications/controller';
import { useSettingsStore } from '@/features/settings/store';

import {
  computeNextLocalReminderMs, handleQuranReminderToggle, syncQuranDailyReminder, useQuranReminderSync,
} from '../quranReminderController';

jest.mock('react-native-notify-kit');

beforeEach(() => {
  jest.requireMock('react-native-notify-kit').__resetNotifyKitMock();
  useSettingsStore.getState().resetSettings();
  useNotificationStatusStore.getState().reset();
  useSettingsStore.getState().setQuranReminderEnabled(true);
});

it('rolls forward one local calendar day when the reminder time has passed', () => {
  expect(computeNextLocalReminderMs('20:00', new Date(2026, 11, 23, 21).getTime()))
    .toBe(new Date(2026, 11, 24, 20).getTime());
});

it('schedules the daily reminder without exact alarm access or changing prayer degradation', async () => {
  const granted = await notifee.getNotificationSettings();
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({
    ...granted, android: { ...granted.android, alarm: AndroidNotificationSetting.DISABLED },
  });
  const nowMs = new Date(2026, 11, 23, 19).getTime();
  const { degradedToInexact } = useNotificationStatusStore.getState();

  await expect(syncQuranDailyReminder({ nowMs })).resolves.toEqual({ scheduled: true, permissionDenied: false });
  expect(notifee.createChannel).toHaveBeenCalledWith(expect.objectContaining({
    id: 'quran-reminder-v1', bypassDnd: false, sound: 'default',
    importance: AndroidImportance.DEFAULT, visibility: AndroidVisibility.PUBLIC,
  }));
  expect(notifee.createTriggerNotification).toHaveBeenCalledWith(expect.objectContaining({
    id: 'iwkz-quran:daily',
    android: {
      channelId: 'quran-reminder-v1', smallIcon: 'ic_notification', pressAction: { id: 'default' }, sound: 'default',
    },
    ios: { sound: 'default' },
  }), {
    type: TriggerType.TIMESTAMP, timestamp: new Date(2026, 11, 23, 20).getTime(),
    repeatFrequency: RepeatFrequency.DAILY, alarmManager: { type: AlarmType.SET_AND_ALLOW_WHILE_IDLE },
  });
  expect(useNotificationStatusStore.getState().degradedToInexact).toBe(degradedToInexact);
});

it('isolates Quran and prayer trigger management across both syncs', async () => {
  const create = jest.mocked(notifee.createTriggerNotification);
  const cancel = jest.mocked(notifee.cancelTriggerNotifications);
  const ids = new Set(['iwkz-prayer:old']);
  create.mockImplementation(async ({ id }) => {
    ids.add(id!);
    return id!;
  });
  cancel.mockImplementation(async (triggerIds) => {
    for (const id of triggerIds ?? []) ids.delete(id);
  });
  jest.mocked(notifee.getTriggerNotificationIds).mockImplementation(async () => [...ids]);

  await syncQuranDailyReminder();
  await syncPrayerNotifications({ nowMs: Date.UTC(2026, 2, 28) });
  expect(cancel.mock.calls).toEqual([[['iwkz-prayer:old']]]);
  expect(ids.size).toBe(46);
  expect(ids.has('iwkz-quran:daily')).toBe(true);

  useSettingsStore.getState().setQuranStreakPaused(true);
  await expect(syncQuranDailyReminder()).resolves.toEqual({ scheduled: false, permissionDenied: false });
  expect(cancel).toHaveBeenLastCalledWith(['iwkz-quran:daily']);
  expect(ids.size).toBe(45);
  useSettingsStore.getState().setQuranStreakPaused(false);
  await syncQuranDailyReminder();
  expect(ids.size).toBe(46);
});

it('cancels the Quran reminder when notifications are denied', async () => {
  const granted = await notifee.getNotificationSettings();
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({
    ...granted, authorizationStatus: AuthorizationStatus.DENIED,
  });
  await expect(syncQuranDailyReminder()).resolves.toEqual({ scheduled: false, permissionDenied: true });
  expect(notifee.cancelTriggerNotifications).toHaveBeenCalledWith(['iwkz-quran:daily']);
  expect(notifee.createTriggerNotification).not.toHaveBeenCalled();
});

it('requests undetermined permission on opt-in', async () => {
  const granted = await notifee.getNotificationSettings();
  useSettingsStore.getState().setQuranReminderEnabled(false);
  jest.mocked(notifee.getNotificationSettings).mockResolvedValueOnce({
    ...granted, authorizationStatus: AuthorizationStatus.NOT_DETERMINED,
  });
  await expect(handleQuranReminderToggle(true)).resolves.toEqual({ scheduled: true, permissionDenied: false });
  expect(notifee.requestPermission).toHaveBeenCalledTimes(1);
});

it('coalesces overlapping syncs and applies the latest pause after an in-flight schedule', async () => {
  let release!: () => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  jest.mocked(notifee.createTriggerNotification).mockImplementationOnce(async () => {
    entered();
    await new Promise<void>((resolve) => { release = resolve; });
    return 'iwkz-quran:daily';
  });
  const first = syncQuranDailyReminder();
  await started;
  useSettingsStore.getState().setQuranStreakPaused(true);
  const second = syncQuranDailyReminder();
  const third = syncQuranDailyReminder();
  expect(second).toBe(first);
  expect(third).toBe(first);
  expect(notifee.cancelTriggerNotifications).not.toHaveBeenCalled();
  release();
  await expect(third).resolves.toEqual({ scheduled: false, permissionDenied: false });
  expect(notifee.cancelTriggerNotifications).toHaveBeenCalledTimes(1);
});

it('keeps an overdue alarm on foreground and reschedules when settings or trigger availability change', async () => {
  const dateNow = jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 23, 19, 59).getTime());
  const triggerId = 'iwkz-quran:daily';
  let onStateChange!: (state: AppStateStatus) => void;
  const remove = jest.fn();
  const subscribe = jest.spyOn(AppState, 'addEventListener').mockImplementation((_, onChange) => {
    onStateChange = onChange;
    return { remove };
  });
  const create = jest.mocked(notifee.createTriggerNotification);
  const ids = jest.mocked(notifee.getTriggerNotificationIds);

  try {
    const view = await renderHook(useQuranReminderSync);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[1]).toMatchObject({ timestamp: new Date(2026, 11, 23, 20).getTime() });

    ids.mockResolvedValue([triggerId]);
    dateNow.mockReturnValue(new Date(2026, 11, 23, 20, 5).getTime());
    await act(async () => onStateChange('active'));
    expect(create).toHaveBeenCalledTimes(1);

    await act(async () => useSettingsStore.getState().setQuranReminderTime('21:00'));
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]?.[1]).toMatchObject({ timestamp: new Date(2026, 11, 23, 21).getTime() });

    await act(async () => useSettingsStore.getState().setQuranStreakPaused(true));
    expect(notifee.cancelTriggerNotifications).toHaveBeenLastCalledWith([triggerId]);
    expect(create).toHaveBeenCalledTimes(2);
    await act(async () => useSettingsStore.getState().setQuranStreakPaused(false));
    expect(create).toHaveBeenCalledTimes(3);

    ids.mockResolvedValue([]);
    await act(async () => onStateChange('active'));
    expect(create).toHaveBeenCalledTimes(4);
    await view.unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  } finally {
    subscribe.mockRestore();
    dateNow.mockRestore();
  }
});
