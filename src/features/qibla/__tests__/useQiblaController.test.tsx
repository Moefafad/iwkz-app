import { act, renderHook } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import * as Location from 'expo-location';
import * as Network from 'expo-network';
import { useIsFocused } from 'expo-router';
import { AccessibilityInfo, AppState, Platform } from 'react-native';

import { MASJID_AL_FALAH_COORDS } from '@/features/prayer/locationPolicy';
import i18n from '@/shared/i18n';

import {
  A11Y_ANNOUNCE_THROTTLE_MS,
  CALIBRATION_RECOVERY_MS,
  CHECKING_TIMEOUT_MS,
  LAST_KNOWN_LOCATION_MAX_AGE_MS,
  LOCATION_TIMEOUT_MS,
  SENSOR_STALE_TIMEOUT_MS,
} from '../constants';
import { computeQiblaBearing } from '../math';
import type { QiblaSensorAdapter, QiblaSensorReading } from '../sensorAdapter';
import { useQiblaController, type QiblaLocationProvider } from '../useQiblaController';

jest.mock('expo-router', () => ({ useIsFocused: jest.fn() }));

const originalAppState = AppState.currentState;
const NOW = Date.UTC(2026, 11, 22, 12);
const berlin = { coords: { ...MASJID_AL_FALAH_COORDS, altitude: 35 }, timestamp: NOW };
const bearing = computeQiblaBearing(berlin.coords);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => { resolve = settle; });
  return { promise, resolve };
}

function locationFixture() {
  const locationProvider = {
    getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    hasServicesEnabledAsync: jest.fn(async () => true),
    getLastKnownPositionAsync: jest.fn(async (): ReturnType<QiblaLocationProvider['getLastKnownPositionAsync']> => null),
    getCurrentPositionAsync: jest.fn(async () => berlin),
  };
  return locationProvider;
}

function sensorFixture() {
  let listener: ((reading: QiblaSensorReading) => void) | undefined;
  const remove = jest.fn(() => { listener = undefined; });
  const sensorAdapter = {
    getHardwareSupportAsync: jest.fn(async (): ReturnType<QiblaSensorAdapter['getHardwareSupportAsync']> => ({
      supported: true, hasRotationVector: true, hasMagnetometer: true, platform: 'android',
    })),
    start: jest.fn(),
    stop: jest.fn(),
    addHeadingListener: jest.fn((callback: (reading: QiblaSensorReading) => void) => {
      listener = callback;
      return { remove };
    }),
  };
  const emit = async (delta: number, changes: Partial<QiblaSensorReading> = {}) => {
    await act(async () => {
      if (!listener) throw new Error('No heading subscription');
      listener({
        magneticHeading: bearing - delta - 5,
        trueHeading: bearing - delta,
        declination: 5,
        headingAccuracy: 5,
        magAccuracy: 3,
        magneticFieldStrengthUt: 50,
        hasMagnetometerSample: true,
        tiltDegrees: 0,
        timestampMs: Date.now(),
        platform: 'android',
        ...changes,
      });
    });
  };
  return { sensorAdapter, emit, remove };
}

async function advance(ms: number) {
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  jest.mocked(useIsFocused).mockReturnValue(true);
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({ isConnected: true, isInternetReachable: true });
});

afterEach(() => {
  AppState.currentState = originalAppState;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('starts the checking deadline only after permission, services, and a fix are available', async () => {
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  locationProvider.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  const fix = deferred<typeof berlin>();
  locationProvider.getCurrentPositionAsync.mockReturnValue(fix.promise);

  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));
  await advance(CHECKING_TIMEOUT_MS);
  expect(result.current.state).toBe('NEEDS_PERMISSION');
  expect(locationProvider.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(sensorAdapter.start).not.toHaveBeenCalled();

  await act(async () => { await result.current.requestLocationPermission(); });
  await advance(CHECKING_TIMEOUT_MS);
  expect(result.current.state).toBe('ACQUIRING_LOCATION');
  expect(sensorAdapter.start).not.toHaveBeenCalled();

  await act(async () => { fix.resolve(berlin); });
  expect(sensorAdapter.start).toHaveBeenCalledTimes(1);
  expect(result.current.state).toBe('CHECKING');
  await advance(CHECKING_TIMEOUT_MS - 1);
  expect(result.current.state).toBe('CHECKING');
  await advance(1);
  expect(result.current).toMatchObject({ state: 'NEEDS_CALIBRATION', calibrationReason: 'timeout' });
});

it('uses a recent cached fix while a fresh fix updates the running sensor', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  locationProvider.getLastKnownPositionAsync.mockResolvedValue({
    ...berlin, timestamp: NOW - LAST_KNOWN_LOCATION_MAX_AGE_MS + 1,
  });
  const fresh = deferred<typeof berlin>();
  locationProvider.getCurrentPositionAsync.mockReturnValue(fresh.promise);

  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));
  expect(locationProvider.getLastKnownPositionAsync).toHaveBeenCalledWith({ maxAge: LAST_KNOWN_LOCATION_MAX_AGE_MS });
  expect(locationProvider.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false });
  expect(sensorAdapter.start).toHaveBeenCalledWith({ ...MASJID_AL_FALAH_COORDS, altitudeMeters: 35 });
  expect(result.current.cityName).toBe('Berlin');
  expect(result.current.state).toBe('CHECKING');

  await emit(24);
  expect(result.current.state).toBe('LIVE_TRACKING');
  expect(result.current.turnDeltaDeg).toBeCloseTo(24);
  const freshCoords = { latitude: 52.51, longitude: 13.41, altitude: 45 };
  await act(async () => { fresh.resolve({ coords: freshCoords, timestamp: Date.now() }); });
  expect(sensorAdapter.start).toHaveBeenLastCalledWith({ latitude: 52.51, longitude: 13.41, altitudeMeters: 45 });
  expect(sensorAdapter.addHeadingListener).toHaveBeenCalledTimes(1);
  expect(result.current.bearingDeg).toBeCloseTo(computeQiblaBearing(freshCoords));
  expect(result.current.state).toBe('LIVE_TRACKING');
});

it('accepts a late GPS fix after revealing the location retry', async () => {
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  locationProvider.getLastKnownPositionAsync.mockResolvedValue({
    ...berlin, timestamp: NOW - LAST_KNOWN_LOCATION_MAX_AGE_MS - 1,
  });
  const fresh = deferred<typeof berlin>();
  locationProvider.getCurrentPositionAsync.mockReturnValue(fresh.promise);
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await advance(LOCATION_TIMEOUT_MS - 1);
  expect(result.current).toMatchObject({ state: 'ACQUIRING_LOCATION', locationTimedOut: false });
  await advance(1 + CHECKING_TIMEOUT_MS);
  expect(result.current).toMatchObject({ state: 'ACQUIRING_LOCATION', locationTimedOut: true, calibrationReason: null });
  await act(async () => { fresh.resolve(berlin); });
  expect(sensorAdapter.start).toHaveBeenCalledTimes(1);
  expect(result.current).toMatchObject({ state: 'CHECKING', locationTimedOut: false });
});

it('stops on blur, background, and unmount and checks prerequisites again on resume', async () => {
  const stateListener = jest.spyOn(AppState, 'addEventListener');
  const { sensorAdapter, remove } = sensorFixture();
  const locationProvider = locationFixture();
  const { rerender, unmount } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));
  const changeAppState = stateListener.mock.calls.find(([event]) => event === 'change')?.[1];
  if (!changeAppState) throw new Error('Missing app state listener');

  jest.mocked(useIsFocused).mockReturnValue(false);
  await rerender(undefined);
  expect(sensorAdapter.stop).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledTimes(1);

  jest.mocked(useIsFocused).mockReturnValue(true);
  await rerender(undefined);
  expect(sensorAdapter.start).toHaveBeenCalledTimes(2);
  await act(async () => {
    changeAppState('background');
    expect(sensorAdapter.stop).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  await act(async () => { changeAppState('active'); });
  expect(locationProvider.getForegroundPermissionsAsync).toHaveBeenCalledTimes(3);
  expect(locationProvider.hasServicesEnabledAsync).toHaveBeenCalledTimes(3);
  expect(Network.getNetworkStateAsync).toHaveBeenCalledTimes(3);
  expect(sensorAdapter.start).toHaveBeenCalledTimes(3);
  await unmount();
  expect(sensorAdapter.stop).toHaveBeenCalledTimes(3);
  expect(remove).toHaveBeenCalledTimes(3);
});

it('tracks internet reachability without a supported sensor and blocks the online finder while offline', async () => {
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  sensorAdapter.getHardwareSupportAsync.mockResolvedValue({
    supported: false, hasRotationVector: true, hasMagnetometer: false, platform: 'android',
  });
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({
    isConnected: true, isInternetReachable: false,
  });

  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));
  expect(result.current).toMatchObject({ state: 'ERROR_NO_MAGNETOMETER', hardwareProbeError: false, isInternetReachable: false });
  expect(locationProvider.getForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(await result.current.openOnlineQiblaFinder()).toBe(false);
  expect(Linking.openURL).not.toHaveBeenCalled();

  const networkChange = jest.mocked(Network.addNetworkStateListener).mock.calls[0]?.[0];
  if (!networkChange) throw new Error('Missing network subscription');
  await act(async () => { networkChange({ isConnected: true, isInternetReachable: true }); });
  expect(result.current.isInternetReachable).toBe(true);
  expect(await result.current.openOnlineQiblaFinder()).toBe(true);
  expect(Linking.openURL).toHaveBeenCalledWith('https://qiblafinder.withgoogle.com');
});

it('counts calibration failures and resets retries when tracking resumes', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await advance(CHECKING_TIMEOUT_MS);
  await act(async () => { result.current.retryCalibration(); });
  expect(result.current).toMatchObject({ state: 'CHECKING', calibrationRetries: 1, showOnlineFallbackAfterRetries: false });
  await advance(CHECKING_TIMEOUT_MS);
  await act(async () => { result.current.retryCalibration(); });
  expect(result.current).toMatchObject({ state: 'CHECKING', calibrationRetries: 2, showOnlineFallbackAfterRetries: true });
  expect(sensorAdapter.start).toHaveBeenCalledTimes(3);
  expect(sensorAdapter.addHeadingListener).toHaveBeenCalledTimes(1);

  await emit(10);
  expect(result.current).toMatchObject({ state: 'LIVE_TRACKING', calibrationRetries: 0, showOnlineFallbackAfterRetries: false });
  await act(async () => { result.current.retryCalibration(); });
  expect(result.current).toMatchObject({ state: 'CHECKING', calibrationRetries: 0, showOnlineFallbackAfterRetries: false });
});

it('fires haptics only on alignment edges outside the cooldown', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await emit(2);
  expect(result.current.state).toBe('LIVE_ALIGNED');
  await emit(4.9);
  expect(result.current.state).toBe('LIVE_ALIGNED');
  await emit(6);
  expect(result.current.state).toBe('LIVE_TRACKING');
  await emit(0);
  expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);

  await advance(1_500);
  await emit(1);
  await advance(1_500);
  expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  await emit(6);
  await emit(0);
  expect(Haptics.notificationAsync).toHaveBeenCalledTimes(2);
  expect(Haptics.notificationAsync).toHaveBeenLastCalledWith(Haptics.NotificationFeedbackType.Success);
});

it('throttles turn announcements and announces alignment immediately', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const announce = jest.mocked(AccessibilityInfo.announceForAccessibility);
  await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await emit(24);
  expect(announce).toHaveBeenLastCalledWith(i18n.t('qibla.guidance.turnRight', { degrees: 24 }));
  await advance(1_999);
  await emit(20);
  expect(announce).toHaveBeenCalledTimes(1);
  await advance(1);
  await emit(-18);
  expect(announce).toHaveBeenCalledTimes(2);
  expect(announce).toHaveBeenLastCalledWith(i18n.t('qibla.guidance.turnLeft', { degrees: 18 }));

  await emit(0);
  expect(announce).toHaveBeenCalledTimes(3);
  expect(announce).toHaveBeenLastCalledWith(i18n.t('qibla.guidance.aligned'));
  await emit(10);
  await emit(0);
  expect(announce).toHaveBeenCalledTimes(3);

  await advance(A11Y_ANNOUNCE_THROTTLE_MS - 1);
  await emit(10);
  await emit(0);
  expect(announce).toHaveBeenCalledTimes(3);
  await advance(1);
  await emit(10);
  await emit(0);
  expect(announce.mock.calls.filter(([message]) => message === i18n.t('qibla.guidance.aligned'))).toHaveLength(2);
});

it('opens app settings only on the next tap after a denial that cannot be prompted again', async () => {
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  locationProvider.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  locationProvider.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await act(async () => { await result.current.requestLocationPermission(); });
  expect(result.current).toMatchObject({ state: 'NEEDS_PERMISSION', canAskAgain: false });
  expect(Linking.openSettings).not.toHaveBeenCalled();

  await act(async () => { await result.current.requestLocationPermission(); });
  expect(locationProvider.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(Linking.openSettings).toHaveBeenCalledTimes(1);
});

it('handles rejected permission prompts and settings launches', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  locationProvider.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  locationProvider.requestForegroundPermissionsAsync
    .mockRejectedValueOnce(new Error('Prompt failed'))
    .mockResolvedValueOnce({ granted: false, canAskAgain: false });
  jest.mocked(Linking.openSettings)
    .mockRejectedValueOnce(new Error('App settings failed'))
    .mockRejectedValueOnce(new Error('Location settings failed'));
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await act(async () => { await expect(result.current.requestLocationPermission()).resolves.toBeUndefined(); });
  expect(result.current).toMatchObject({ state: 'NEEDS_PERMISSION', canAskAgain: true });
  await act(async () => { await result.current.requestLocationPermission(); });
  expect(result.current.canAskAgain).toBe(false);
  await expect(result.current.requestLocationPermission()).resolves.toBeUndefined();
  await expect(result.current.openLocationSettingsAction()).resolves.toBeUndefined();
  expect(Linking.openSettings).toHaveBeenCalledTimes(2);
});

it('clears aligned state and published heading after 2.5 seconds of sensor silence', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));
  const listener = jest.fn();
  const subscription = result.current.subscribeHeading(listener);

  await emit(0);
  await advance(SENSOR_STALE_TIMEOUT_MS - 1);
  await emit(0);
  await advance(SENSOR_STALE_TIMEOUT_MS - 1);
  expect(result.current.state).toBe('LIVE_ALIGNED');
  await advance(1);
  expect(result.current).toMatchObject({
    state: 'NEEDS_CALIBRATION', calibrationReason: 'timeout', headingDeg: null, tiltDegrees: null,
  });
  expect(listener).toHaveBeenLastCalledWith(null);
  subscription.remove();
});

it('reacquires on Android focus only when location services change', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const appListener = jest.spyOn(AppState, 'addEventListener');
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  const { result, unmount } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));
  const focus = async () => {
    const listener = appListener.mock.calls.filter(([event]) => event === 'focus').at(-1)?.[1];
    if (!listener) throw new Error('Missing focus listener');
    await act(async () => { listener('active'); });
  };
  expect(result.current.state).toBe('CHECKING');

  await focus();
  expect(sensorAdapter.getHardwareSupportAsync).toHaveBeenCalledTimes(1);
  locationProvider.hasServicesEnabledAsync.mockResolvedValue(false);
  await focus();
  expect(result.current.state).toBe('LOCATION_OFF');
  expect(sensorAdapter.getHardwareSupportAsync).toHaveBeenCalledTimes(2);
  expect(sensorAdapter.start).toHaveBeenCalledTimes(1);

  await focus();
  expect(sensorAdapter.getHardwareSupportAsync).toHaveBeenCalledTimes(2);
  locationProvider.hasServicesEnabledAsync.mockResolvedValue(true);
  await focus();
  expect(result.current.state).toBe('CHECKING');
  expect(sensorAdapter.getHardwareSupportAsync).toHaveBeenCalledTimes(3);
  expect(sensorAdapter.start).toHaveBeenCalledTimes(2);
  const focusSubscription = appListener.mock.results.at(-1)?.value;
  const remove = jest.spyOn(focusSubscription, 'remove');
  await unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});

it('publishes every heading and commits changes to displayed degrees or heading availability', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const render = jest.fn();
  const { result } = await renderHook(() => {
    render();
    return useQiblaController({ sensorAdapter, locationProvider });
  });
  const subscribe = result.current.subscribeHeading;
  const listener = jest.fn();
  const subscription = subscribe(listener);

  await emit(24.1);
  expect(result.current.headingDeg).toBeCloseTo(bearing - 24.1);
  expect(listener).toHaveBeenLastCalledWith(expect.closeTo(bearing - 24.1));
  render.mockClear();

  await emit(24.2, { tiltDegrees: 1 });
  expect(listener).toHaveBeenLastCalledWith(expect.closeTo(bearing - 24.2));
  await emit(24.4, { tiltDegrees: 2 });
  expect(listener).toHaveBeenLastCalledWith(expect.closeTo(bearing - 24.4));
  expect(listener).toHaveBeenCalledTimes(3);
  expect(render).not.toHaveBeenCalled();
  expect(result.current.headingDeg).toBeCloseTo(bearing - 24.1);
  expect(result.current.subscribeHeading).toBe(subscribe);

  await emit(24.6, { tiltDegrees: 3, headingAccuracy: 6, magneticFieldStrengthUt: 45 });
  expect(result.current).toMatchObject({ tiltDegrees: 3, magAccuracy: 3, headingAccuracy: 6, magneticFieldStrengthUt: 45 });
  expect(result.current.headingDeg).toBeCloseTo(bearing - 24.6);
  await emit(0, { trueHeading: null, declination: null });
  expect(listener).toHaveBeenLastCalledWith(null);
  expect(result.current.headingDeg).toBeNull();

  subscription.remove();
  listener.mockClear();
  await emit(12);
  expect(result.current.headingDeg).toBeCloseTo(bearing - 12);
  expect(listener).not.toHaveBeenCalled();
});

it('drops alignment on tilt and holds the warning down to 23 degrees', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await emit(0);
  expect(result.current.state).toBe('LIVE_ALIGNED');
  await emit(0, { tiltDegrees: 25.1 });
  expect(result.current.state).toBe('TILT_WARNING');
  await emit(0, { tiltDegrees: 24 });
  expect(result.current.state).toBe('TILT_WARNING');
  await emit(0, { tiltDegrees: 23 });
  expect(result.current.state).toBe('LIVE_ALIGNED');
});

it('requires 400 continuous milliseconds of accurate readings after calibration fails', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await emit(0);
  expect(result.current.state).toBe('LIVE_ALIGNED');
  await emit(0, { magAccuracy: 1 });
  expect(result.current.state).toBe('NEEDS_CALIBRATION');
  await emit(0);
  await advance(CALIBRATION_RECOVERY_MS - 1);
  await emit(0, { magAccuracy: 1 });
  await advance(1);
  expect(result.current).toMatchObject({ state: 'NEEDS_CALIBRATION', calibrationReason: 'low-accuracy' });

  await emit(0);
  await advance(CALIBRATION_RECOVERY_MS - 1);
  await emit(1);
  expect(result.current.state).toBe('NEEDS_CALIBRATION');
  await advance(1);
  expect(result.current.state).toBe('LIVE_ALIGNED');
  expect(result.current.headingDeg).toBeCloseTo(bearing - 1);
});

it.each([null, NaN])('keeps an otherwise accurate reading with tilt %s out of live state', async (tiltDegrees) => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  await emit(0, { tiltDegrees });
  expect(result.current.state).toBe('CHECKING');
  await advance(CHECKING_TIMEOUT_MS);
  expect(result.current.state).toBe('NEEDS_CALIBRATION');
  await emit(0, { tiltDegrees });
  await advance(CALIBRATION_RECOVERY_MS);
  expect(result.current.state).toBe('NEEDS_CALIBRATION');
});

it('exposes a failed hardware probe and recovers on retry', async () => {
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  sensorAdapter.getHardwareSupportAsync.mockRejectedValueOnce(new Error('Probe failed'));
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));

  expect(result.current).toMatchObject({ state: 'ERROR_NO_MAGNETOMETER', hardwareProbeError: true });
  expect(locationProvider.getForegroundPermissionsAsync).not.toHaveBeenCalled();
  await act(async () => { result.current.retryHardwareProbe(); });
  expect(result.current).toMatchObject({ state: 'CHECKING', hardwareProbeError: false });
  expect(sensorAdapter.start).toHaveBeenCalledTimes(1);
});

it('announces tilt and calibration once on each entry', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const announce = jest.fn();
  await renderHook(() => useQiblaController({ sensorAdapter, locationProvider, announce }));

  await emit(0, { tiltDegrees: 26 });
  await emit(1, { tiltDegrees: 24 });
  await emit(0, { magAccuracy: 1 });
  await emit(1, { magAccuracy: 1 });

  expect(announce.mock.calls).toEqual([
    [i18n.t('qibla.states.tiltWarningBanner')],
    [i18n.t('qibla.states.needsCalibrationTitle')],
  ]);
});

it('suppresses turn, alignment, tilt, and calibration announcements', async () => {
  const { sensorAdapter, emit } = sensorFixture();
  const locationProvider = locationFixture();
  const announce = jest.fn();
  const { result } = await renderHook(() => useQiblaController({
    sensorAdapter, locationProvider, announce, suppressAnnouncements: true,
  }));

  await emit(24);
  expect(result.current.state).toBe('LIVE_TRACKING');
  await emit(0);
  expect(result.current.state).toBe('LIVE_ALIGNED');
  await emit(0, { tiltDegrees: 26 });
  expect(result.current.state).toBe('TILT_WARNING');
  await emit(0, { magAccuracy: 1 });
  expect(result.current.state).toBe('NEEDS_CALIBRATION');
  expect(announce).not.toHaveBeenCalled();
});

it('waits for inactive apps to resume and ignores fixes from sessions closed mid-request', async () => {
  AppState.currentState = 'inactive';
  const appListener = jest.spyOn(AppState, 'addEventListener');
  const { sensorAdapter } = sensorFixture();
  const locationProvider = locationFixture();
  const interrupted = deferred<typeof berlin>();
  locationProvider.getCurrentPositionAsync.mockReturnValueOnce(interrupted.promise);
  const { result } = await renderHook(() => useQiblaController({ sensorAdapter, locationProvider }));
  const change = appListener.mock.calls.find(([event]) => event === 'change')?.[1];
  if (!change) throw new Error('Missing app state listener');

  expect(sensorAdapter.getHardwareSupportAsync).not.toHaveBeenCalled();
  await act(async () => { change('active'); });
  expect(result.current.state).toBe('ACQUIRING_LOCATION');
  await act(async () => { change('background'); });
  await act(async () => { interrupted.resolve(berlin); });
  await advance(LOCATION_TIMEOUT_MS);
  expect(result.current).toMatchObject({ coords: null, locationTimedOut: false });
  expect(sensorAdapter.start).not.toHaveBeenCalled();

  await act(async () => { change('active'); });
  expect(result.current).toMatchObject({ state: 'CHECKING', locationTimedOut: false });
  expect(sensorAdapter.start).toHaveBeenCalledTimes(1);
});
