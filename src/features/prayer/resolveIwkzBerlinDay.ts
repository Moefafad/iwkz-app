import {
  berlinWallClockToEpochMs, cetClockToEpochMs, formatEpochInOffset,
  getBerlinCalendarParts, getBerlinOffsetMinutes, getBerlinTimezoneAbbr, isLeapYear,
} from './berlinTime';
import { gregorianToHijri } from './hijri';
import { ALL_PRAYER_KEYS } from './scheduleResolver';
import type { IwkzPrayerDataset, ResolvedPrayerDay } from './types';

/**
 * Duration (minutes) after Jumu'ah start during which the Friday card remains highlighted
 * (per DESIGN §6.1: highlighted until Dzuhur/Jumu'ah finishes; configurable pending IWKZ sign-off).
 */
export const FRIDAY_SERVICE_DURATION_MINUTES = 45;

export function resolveIwkzBerlinDay(
  input: number | Date | { year: number; month: number; day: number },
  dataset: IwkzPrayerDataset,
): ResolvedPrayerDay {
  const epochMs = typeof input === 'number' || input instanceof Date
    ? Number(input)
    : berlinWallClockToEpochMs(input.year, input.month, input.day, 12, 0);
  const { year, month, day, dateKey, ddmm, weekday } = getBerlinCalendarParts(epochMs);
  const raw = dataset.tables[isLeapYear(year) ? 'leap' : 'normal'][ddmm];
  if (!raw) throw new RangeError(`Missing IWKZ Berlin prayer times for ${dateKey}`);

  const orderedPrayers = ALL_PRAYER_KEYS.map((key) => {
    const hour = Number(raw[key].slice(0, 2));
    const minute = Number(raw[key].slice(3));
    const prayerEpoch = cetClockToEpochMs(year, month, day, hour, minute);
    return { key, epochMs: prayerEpoch, displayTime: formatEpochInOffset(prayerEpoch, getBerlinOffsetMinutes(prayerEpoch)) };
  });
  const prayers = Object.fromEntries(orderedPrayers.map((prayer) => [prayer.key, prayer])) as ResolvedPrayerDay['prayers'];
  const timezoneAbbr = getBerlinTimezoneAbbr(berlinWallClockToEpochMs(year, month, day, 12, 0));
  const override = dataset.hijriOverrides[dateKey];
  let jumat: ResolvedPrayerDay['jumat'] = null;
  if (weekday === 5) {
    const displayTime = timezoneAbbr === 'CEST' ? dataset.mosque.jumat.cest : dataset.mosque.jumat.cet;
    const start = berlinWallClockToEpochMs(year, month, day, Number(displayTime.slice(0, 2)), Number(displayTime.slice(3)));
    jumat = {
      displayTime,
      epochMs: start,
      endEpochMs: start + FRIDAY_SERVICE_DURATION_MINUTES * 60_000,
      timezoneAbbr,
    };
  }
  return {
    year, month, day, dateKey, weekday, timezoneAbbr, source: 'iwkz-berlin', prayers, orderedPrayers, jumat,
    hijri: override ? { ...override, source: 'iwkz-override' } : gregorianToHijri(year, month, day),
  };
}
