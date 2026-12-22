import * as Location from 'expo-location';
import { create } from 'zustand';

import { useSettingsStore } from '@/features/settings/store';
import citiesDach from '@/lib/cities-dach.json';

import { resolveAdhanFallbackDay } from '../adhanFallback';
import { getDeviceTimeZone } from '../berlinTime';
import {
  MASJID_AL_FALAH_COORDS, haversineDistanceKm, resolveEffectivePrayerSource, roundCoordsForStorage,
} from '../locationPolicy';
import { findNearestOfflineCity, type OfflineCity } from '../offlineCity';

type AutoGpsStatus =
  | 'idle' | 'loading' | 'ready' | 'permission-denied' | 'services-disabled'
  | 'timeout' | 'polar-unavailable' | 'error';
type AutoGpsState = {
  status: AutoGpsStatus;
  canAskAgain: boolean;
  lastAttemptAtMs: number | null;
};

const initialState: AutoGpsState = { status: 'idle', canAskAgain: true, lastAttemptAtMs: null };
let currentAttempt = 0;

export const useAutoGpsStore = create<AutoGpsState & { reset: () => void }>((set) => ({
  ...initialState,
  reset: () => {
    currentAttempt += 1;
    set(initialState);
  },
}));

type ForegroundPermission = Pick<Location.LocationPermissionResponse, 'granted' | 'canAskAgain'>;

export interface LocationProvider {
  getForegroundPermissionsAsync(): Promise<ForegroundPermission>;
  requestForegroundPermissionsAsync(): Promise<ForegroundPermission>;
  hasServicesEnabledAsync(): Promise<boolean>;
  getCurrentPositionAsync(options: { accuracy: Location.LocationAccuracy }): Promise<{
    coords: Pick<Location.LocationObjectCoords, 'latitude' | 'longitude'>;
  }>;
}

const expoLocationProvider: LocationProvider = {
  getForegroundPermissionsAsync: Location.getForegroundPermissionsAsync,
  requestForegroundPermissionsAsync: Location.requestForegroundPermissionsAsync,
  hasServicesEnabledAsync: Location.hasServicesEnabledAsync,
  getCurrentPositionAsync: Location.getCurrentPositionAsync,
};

type RefreshOptions = {
  requestPermission?: boolean;
  timeoutMs?: number;
  nowMs?: number;
  provider?: LocationProvider;
  timeZone?: string;
};

const timeout = Symbol('GPS timeout');

export async function refreshAutoGpsLocation({
  requestPermission = false,
  timeoutMs = 10_000,
  nowMs = Date.now(),
  provider = expoLocationProvider,
  timeZone = getDeviceTimeZone(),
}: RefreshOptions = {}): Promise<void> {
  const attempt = ++currentAttempt;
  const stillCurrent = () => {
    if (attempt !== currentAttempt) return false;
    if (useSettingsStore.getState().locationMode === 'auto') return true;
    if (useAutoGpsStore.getState().status === 'loading') useAutoGpsStore.getState().reset();
    return false;
  };

  useAutoGpsStore.setState({ status: 'loading', lastAttemptAtMs: nowMs });
  try {
    let permission = await provider.getForegroundPermissionsAsync();
    if (!stillCurrent()) return;
    if (!permission.granted && requestPermission) {
      permission = await provider.requestForegroundPermissionsAsync();
      if (!stillCurrent()) return;
    }
    useAutoGpsStore.setState({ canAskAgain: Boolean(permission.canAskAgain) });
    if (!permission.granted) {
      useAutoGpsStore.setState({ status: 'permission-denied' });
      return;
    }

    const enabled = await provider.hasServicesEnabledAsync();
    if (!stillCurrent()) return;
    if (!enabled) {
      useAutoGpsStore.setState({ status: 'services-disabled' });
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<typeof timeout>((resolve) => {
        timer = setTimeout(() => resolve(timeout), timeoutMs);
      });
      const fix = await Promise.race([
        provider.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        deadline,
      ]);
      if (!stillCurrent()) return;
      if (fix === timeout) {
        useAutoGpsStore.setState({ status: 'timeout' });
        return;
      }

      const { latitude, longitude } = fix.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        useAutoGpsStore.setState({ status: 'error' });
        return;
      }
      const settings = useSettingsStore.getState();
      const distanceKm = haversineDistanceKm(MASJID_AL_FALAH_COORDS, { latitude, longitude });
      const nextSource = resolveEffectivePrayerSource({
        locationMode: 'auto', previousSource: settings.effectivePrayerSource, distanceKm,
      });
      const city = findNearestOfflineCity(latitude, longitude, citiesDach as readonly OfflineCity[]);
      const rounded = roundCoordsForStorage(latitude, longitude);
      settings.setLastKnownLocation({
        lat: rounded.latitude, lon: rounded.longitude, updatedAtMs: nowMs, cityName: city?.name ?? null,
      });
      settings.setEffectivePrayerSource(nextSource);

      const polarUnavailable = nextSource === 'adhan-fallback' &&
        resolveAdhanFallbackDay(nowMs, rounded, timeZone) === null;
      useAutoGpsStore.setState({ status: polarUnavailable ? 'polar-unavailable' : 'ready' });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    if (stillCurrent()) useAutoGpsStore.setState({ status: 'error' });
  }
}
