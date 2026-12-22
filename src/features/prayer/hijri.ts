import { HIJRI_MONTH_KEYS, type HijriDate } from './types';

const HIJRI_EPOCH_JULIAN_DAY = 1_948_440;
const DAYS_PER_HIJRI_CYCLE = 10_631;

export function gregorianToHijri(year: number, month: number, day: number): HijriDate {
  const julianDay = Date.UTC(year, month - 1, day) / 86_400_000 + 2_440_588;
  const daysSinceEpoch = julianDay - HIJRI_EPOCH_JULIAN_DAY;
  const hijriYear = Math.floor((30 * daysSinceEpoch + 10_646) / DAYS_PER_HIJRI_CYCLE);
  const yearStart = (hijriYear - 1) * 354 + Math.floor((3 + 11 * hijriYear) / 30);
  const dayOfYear = daysSinceEpoch - yearStart;
  // The civil tabular calendar alternates 30- and 29-day months.
  const monthIndex = Math.min(11, Math.floor(2 * dayOfYear / 59));
  const monthKey = HIJRI_MONTH_KEYS[monthIndex];
  if (!monthKey) throw new RangeError('Invalid Gregorian date');
  return {
    year: hijriYear,
    month: monthKey,
    day: dayOfYear - Math.ceil(monthIndex * 29.5) + 1,
    source: 'tabular-offline',
  };
}
