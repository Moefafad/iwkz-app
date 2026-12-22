import type { PrayerSource } from './types';

export type Coordinates = { latitude: number; longitude: number };
export const MASJID_AL_FALAH_COORDS = { latitude: 52.5256, longitude: 13.3563 };
export const HYSTERESIS_EXIT_BERLIN_KM = 30;
export const HYSTERESIS_ENTER_BERLIN_KM = 25;
export const STALE_LOCATION_MS = 24 * 60 * 60_000;

export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latDelta = radians(b.latitude - a.latitude);
  const lonDelta = radians(b.longitude - a.longitude);
  const halfChord = Math.sin(latDelta / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(lonDelta / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, halfChord)));
}

export function resolveEffectivePrayerSource({
  locationMode, previousSource, distanceKm,
}: {
  locationMode: 'berlin' | 'auto';
  previousSource?: PrayerSource | null;
  distanceKm: number;
}): PrayerSource {
  if (locationMode === 'berlin') return 'iwkz-berlin';
  if (previousSource === 'adhan-fallback') {
    return distanceKm < HYSTERESIS_ENTER_BERLIN_KM ? 'iwkz-berlin' : 'adhan-fallback';
  }
  return distanceKm > HYSTERESIS_EXIT_BERLIN_KM ? 'adhan-fallback' : 'iwkz-berlin';
}

export function roundCoordsForStorage(lat: number, lon: number): Coordinates {
  return { latitude: Number(lat.toFixed(2)), longitude: Number(lon.toFixed(2)) };
}

export function isLocationStale(updatedAtMs: number, nowMs: number): boolean {
  return nowMs - updatedAtMs > STALE_LOCATION_MS;
}
