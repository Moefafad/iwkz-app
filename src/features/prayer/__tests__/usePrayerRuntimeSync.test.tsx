import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as BackgroundTask from 'expo-background-task';
import { AppState, Platform } from 'react-native';
import notifee, { AndroidNotificationSetting } from 'react-native-notify-kit';

import { useSettingsStore } from '@/features/settings/store';

import { refreshAutoGpsLocation } from '../location';
import { PRAYER_RESCHEDULE_TASK_NAME, useNotificationStatusStore } from '../notifications';
import { usePrayerRuntimeSync } from '../usePrayerRuntimeSync';

jest.mock('../location', () => ({
  refreshAutoGpsLocation: jest.fn(async () => {}),
}));

const nowMs = Date.UTC(2026, 11, 22, 9);
const refreshGps = jest.mocked(refreshAutoGpsLocation);

beforeEach(() => {
  jest.requireMock('react-native-notify-kit').__resetNotifyKitMock();
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(nowMs);
  useSettingsStore.getState().resetSettings();
  useNotificationStatusStore.getState().reset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('refreshes GPS passively on auto-mode startup, registers the background task, and syncs alerts', async () => {
  useSettingsStore.getState().setLocationMode('auto');
  await renderHook(usePrayerRuntimeSync);

  expect(refreshGps).toHaveBeenCalledWith({ requestPermission: false });
  await waitFor(() => {
    expect(BackgroundTask.registerTaskAsync).toHaveBeenCalledWith(PRAYER_RESCHEDULE_TASK_NAME, { minimumInterval: 720 });
    expect(useNotificationStatusStore.getState().lastSyncAtMs).toBe(nowMs);
    expect(notifee.createTriggerNotification).toHaveBeenCalled();
  });
});

it('rechecks revoked exact alarms, refreshes GPS, and re-syncs when returning to the foreground', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const appStateListener = jest.spyOn(AppState, 'addEventListener');
  useSettingsStore.getState().setLocationMode('auto');
  await renderHook(usePrayerRuntimeSync);
  await waitFor(() => expect(useNotificationStatusStore.getState().lastSyncAtMs).toBe(nowMs));
  expect(useNotificationStatusStore.getState().permissions.exactAlarm).toBe('granted');

  const settings = await notifee.getNotificationSettings();
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({
    ...settings, android: { ...settings.android, alarm: AndroidNotificationSetting.DISABLED },
  });
  const [, changeState] = appStateListener.mock.calls[0]!;
  await act(async () => {
    await changeState('background');
    await changeState('active');
  });

  expect(refreshGps).toHaveBeenCalledTimes(2);
  expect(refreshGps).toHaveBeenLastCalledWith({ requestPermission: false });
  expect(notifee.createChannels).toHaveBeenCalledTimes(2);
  expect(useNotificationStatusStore.getState()).toMatchObject({
    permissions: { exactAlarm: 'denied' }, degradedToInexact: true,
  });
});

it('re-syncs after each watched settings change', async () => {
  await renderHook(usePrayerRuntimeSync);
  await waitFor(() => expect(useNotificationStatusStore.getState().lastSyncAtMs).toBe(nowMs));
  const settings = useSettingsStore.getState();
  const updates = [
    () => settings.setPrayerAlert('subuh', 'off'),
    () => settings.setPreReminderMinutes(15),
    () => settings.setLocale('de'),
    () => settings.setLocationMode('auto'),
    () => settings.setEffectivePrayerSource('adhan-fallback'),
    () => settings.setLastKnownLocation({ lat: 48.14, lon: 11.58, cityName: 'Munich', updatedAtMs: nowMs }),
  ];

  for (const [index, update] of updates.entries()) {
    await act(async () => { update(); });
    expect(notifee.createChannels).toHaveBeenCalledTimes(index + 2);
  }
});
