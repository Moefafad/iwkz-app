import { Accuracy } from 'expo-location';

import { useSettingsStore } from '@/features/settings/store';

import { MASJID_AL_FALAH_COORDS } from '../../locationPolicy';
import { refreshAutoGpsLocation, useAutoGpsStore, type LocationProvider } from '../autoGpsController';

const nowMs = Date.UTC(2026, 5, 21, 12);
const granted = { granted: true, canAskAgain: true };

function makeProvider(latitude = MASJID_AL_FALAH_COORDS.latitude, longitude = MASJID_AL_FALAH_COORDS.longitude) {
  return {
    getForegroundPermissionsAsync: jest.fn(async () => granted),
    requestForegroundPermissionsAsync: jest.fn(async () => granted),
    hasServicesEnabledAsync: jest.fn(async (): Promise<boolean> => true),
    getCurrentPositionAsync: jest.fn<ReturnType<LocationProvider['getCurrentPositionAsync']>, Parameters<LocationProvider['getCurrentPositionAsync']>>(
      async () => ({ coords: { latitude, longitude } }),
    ),
  } satisfies LocationProvider;
}

beforeEach(() => {
  useSettingsStore.getState().resetSettings();
  useSettingsStore.getState().setLocationMode('auto');
  useAutoGpsStore.getState().reset();
});

it.each([
  [24, 'adhan-fallback', 'iwkz-berlin'],
  [27, 'iwkz-berlin', 'iwkz-berlin'],
  [27, 'adhan-fallback', 'adhan-fallback'],
  [32, 'iwkz-berlin', 'adhan-fallback'],
] as const)('uses hysteresis at %d km from %s', async (distanceKm, previousSource, nextSource) => {
  useSettingsStore.getState().setEffectivePrayerSource(previousSource);
  const provider = makeProvider(MASJID_AL_FALAH_COORDS.latitude + (distanceKm / 6371) * (180 / Math.PI));
  await refreshAutoGpsLocation({ provider, nowMs });
  expect(useSettingsStore.getState().effectivePrayerSource).toBe(nextSource);
  expect(useAutoGpsStore.getState().status).toBe('ready');
  expect(provider.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: Accuracy.Balanced });
});

it.each([
  [48.1351, 11.582, 'Munich', 48.14, 11.58],
  [52.5256, 13.3563, 'Berlin', 52.53, 13.36],
  [40, -30, null, 40, -30],
] as const)('looks up the city offline and rounds %d, %d before storage', async (lat, lon, cityName, roundedLat, roundedLon) => {
  await refreshAutoGpsLocation({ provider: makeProvider(lat, lon), nowMs });
  expect(useSettingsStore.getState().lastKnownLocation).toEqual({ lat: roundedLat, lon: roundedLon, cityName, updatedAtMs: nowMs });
});

it.each([true, false])('records passive permission denial with canAskAgain=%s', async (canAskAgain) => {
  const provider = makeProvider();
  provider.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain });
  await refreshAutoGpsLocation({ provider, nowMs });
  expect(useAutoGpsStore.getState()).toMatchObject({ status: 'permission-denied', canAskAgain, lastAttemptAtMs: nowMs });
  expect(provider.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(provider.getCurrentPositionAsync).not.toHaveBeenCalled();
});

it('requests foreground permission in prompt mode and continues if granted', async () => {
  const provider = makeProvider();
  provider.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  await refreshAutoGpsLocation({ provider, requestPermission: true, nowMs });
  expect(provider.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(useAutoGpsStore.getState().status).toBe('ready');
});

it('checks system location services before requesting a fix', async () => {
  const provider = makeProvider();
  provider.hasServicesEnabledAsync.mockResolvedValue(false);
  await refreshAutoGpsLocation({ provider, nowMs });
  expect(useAutoGpsStore.getState().status).toBe('services-disabled');
  expect(provider.getCurrentPositionAsync).not.toHaveBeenCalled();
});

it('reports timeout and clears the deadline timer', async () => {
  jest.useFakeTimers();
  try {
    const provider = makeProvider();
    provider.getCurrentPositionAsync.mockImplementation(() => new Promise(() => {}));
    const refresh = refreshAutoGpsLocation({ provider, nowMs, timeoutMs: 200 });
    await jest.advanceTimersByTimeAsync(200);
    await refresh;
    expect(useAutoGpsStore.getState().status).toBe('timeout');
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

it('retains the rounded fix and reports polar-day unavailability', async () => {
  await refreshAutoGpsLocation({ provider: makeProvider(69.65, 18.96), nowMs, timeZone: 'Europe/Oslo' });
  expect(useAutoGpsStore.getState().status).toBe('polar-unavailable');
  expect(useSettingsStore.getState().effectivePrayerSource).toBe('adhan-fallback');
  expect(useSettingsStore.getState().lastKnownLocation).toMatchObject({ lat: 69.65, lon: 18.96 });
});

it('ignores a pending fix after switching to Berlin', async () => {
  const provider = makeProvider();
  let resolveFix!: (fix: { coords: { latitude: number; longitude: number } }) => void;
  let notifyStarted!: () => void;
  const fix = new Promise<Awaited<ReturnType<LocationProvider['getCurrentPositionAsync']>>>((resolve) => { resolveFix = resolve; });
  const started = new Promise<void>((resolve) => { notifyStarted = resolve; });
  provider.getCurrentPositionAsync.mockImplementation(() => {
    notifyStarted();
    return fix;
  });

  const refresh = refreshAutoGpsLocation({ provider, nowMs });
  await started;
  useSettingsStore.getState().setLocationMode('berlin');
  resolveFix({ coords: { latitude: 48.1351, longitude: 11.582 } });
  await refresh;

  expect(useSettingsStore.getState()).toMatchObject({ locationMode: 'berlin', effectivePrayerSource: 'iwkz-berlin', lastKnownLocation: null });
  expect(useAutoGpsStore.getState().status).toBe('idle');
});

it('rejects non-finite fixes without saving them', async () => {
  await refreshAutoGpsLocation({ provider: makeProvider(NaN, 13.36), nowMs });
  expect(useAutoGpsStore.getState().status).toBe('error');
  expect(useSettingsStore.getState().lastKnownLocation).toBeNull();
});
