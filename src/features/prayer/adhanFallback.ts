import { CalculationMethod, Coordinates as AdhanCoordinates, HighLatitudeRule, Madhab, PrayerTimes, Rounding } from 'adhan';
import { formatEpochInTimeZone } from './berlinTime';
import { gregorianToHijri } from './hijri';
import type { Coordinates } from './locationPolicy';
import { ALL_PRAYER_KEYS } from './scheduleResolver';
import type { PrayerKey, ResolvedPrayerDay } from './types';

const adhanKeys = {
  subuh: 'fajr', terbit: 'sunrise', dzuhur: 'dhuhr', ashr: 'asr', maghrib: 'maghrib', isya: 'isha',
} as const satisfies Record<PrayerKey, keyof PrayerTimes>;

export function calculateAdhanPrayerTimes(year: number, month: number, day: number, coords: Coordinates) {
  const parameters = CalculationMethod.MuslimWorldLeague();
  parameters.madhab = Madhab.Shafi;
  parameters.highLatitudeRule = HighLatitudeRule.SeventhOfTheNight;
  parameters.rounding = Rounding.Nearest;
  // Adhan reads the host-local calendar fields. Construct noon with the target date's fields.
  const calculationDate = new Date(year, month - 1, day, 12);
  return new PrayerTimes(new AdhanCoordinates(coords.latitude, coords.longitude), calculationDate, parameters);
}

function normalizeToMinuteEpoch(rawEpochMs: number): number {
  return Math.round(rawEpochMs / 60_000) * 60_000;
}

/**
 * Resolves offline fallback prayer times via `adhan` (MWL + Shafi'i + SeventhOfTheNight).
 * Returns `null` when extreme polar latitudes produce non-finite solar times (e.g. midnight sun).
 */
export function resolveAdhanFallbackDay(
  epochOrDate: number | Date,
  coords: Coordinates,
  timeZone = 'Europe/Berlin',
): ResolvedPrayerDay | null {
  const { dateKey, abbr } = formatEpochInTimeZone(Number(epochOrDate), timeZone);
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  const times = calculateAdhanPrayerTimes(year, month, day, coords);

  const entries: ResolvedPrayerDay['orderedPrayers'] = [];
  for (const key of ALL_PRAYER_KEYS) {
    const rawEpochMs = times[adhanKeys[key]].getTime();
    if (!Number.isFinite(rawEpochMs)) {
      return null;
    }
    const epochMs = normalizeToMinuteEpoch(rawEpochMs);
    const local = formatEpochInTimeZone(epochMs, timeZone);
    const isNextDay = (key === 'maghrib' || key === 'isya') && local.dateKey > dateKey;
    entries.push({ key, epochMs, displayTime: local.time, ...(isNextDay ? { isNextDay: true } : {}) });
  }

  const orderedPrayers = entries.sort((a, b) => a.epochMs - b.epochMs);
  const prayers = Object.fromEntries(orderedPrayers.map((prayer) => [prayer.key, prayer])) as ResolvedPrayerDay['prayers'];

  return {
    year, month, day, dateKey, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    timezoneAbbr: abbr, source: 'adhan-fallback', prayers, orderedPrayers,
    hijri: gregorianToHijri(year, month, day), jumat: null,
  };
}
