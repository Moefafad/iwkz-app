import { HIJRI_MONTH_KEYS, type HijriDate } from './types';

const HIJRI_EPOCH_JULIAN_DAY = 1_948_440;
const DAYS_PER_HIJRI_CYCLE = 10_631;

export function resolveShiftedTabularHijri(year: number, month: number, day: number, deltaDays: number): HijriDate {
  const clamped = Math.max(-2, Math.min(2, Math.trunc(deltaDays)));
  const date = new Date(Date.UTC(year, month - 1, day + clamped));
  return gregorianToHijri(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

type HijriDeltaEntry = {
  year: number;
  month: number;
  day: number;
  hijri: Omit<HijriDate, 'source'>;
};

export function findHijriDeltaDays(entry: HijriDeltaEntry): number | null {
  for (const delta of [0, 1, -1, 2, -2]) {
    const candidate = resolveShiftedTabularHijri(entry.year, entry.month, entry.day, delta);
    if (candidate.year === entry.hijri.year && candidate.month === entry.hijri.month && candidate.day === entry.hijri.day) {
      return delta;
    }
  }
  // Align an observed 30th with the end of a 29-day tabular month.
  if (entry.hijri.day === 30) {
    for (const delta of [0, -1, 1, -2, 2]) {
      const candidate = resolveShiftedTabularHijri(entry.year, entry.month, entry.day, delta);
      if (candidate.year === entry.hijri.year && candidate.month === entry.hijri.month && candidate.day === 29) {
        return delta;
      }
    }
  }
  return null;
}

export function computeHijriDeltaDays(entry: HijriDeltaEntry): number {
  return findHijriDeltaDays(entry) ?? 0;
}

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
