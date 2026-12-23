import { createMMKV } from 'react-native-mmkv';
import { z } from 'zod';
import { create } from 'zustand';

import { computeHijriDeltaDays, findHijriDeltaDays } from './hijri';
import { ALL_PRAYER_KEYS } from './scheduleResolver';
import { HIJRI_MONTH_KEYS, type HijriDate, type HijriMonthKey, type RawPrayerDay } from './types';

export const LIVE_PRAYER_CACHE_KEY = 'iwkz-prayer-live-cache-v1';
export const LIVE_PRAYER_MAX_DAYS = 14;
export const LIVE_HIJRI_DELTA_MAX_AGE_DAYS = 30;

export type LivePrayerDay = {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  times: RawPrayerDay;
  hijri?: Omit<HijriDate, 'source'>;
  fetchedAtMs: number;
};

const hijriMonthAliases: [HijriMonthKey, string[]][] = [
  ['MUHARRAM', ['muharram', 'muharam', 'moharram', 'محرم']],
  ['SAFAR', ['safar', 'saffar', 'صفر']],
  ['RABI_AL_AWWAL', ['rabialawwal', 'rabiulawwal', 'rabiawwal', 'rabii', 'rabiulawal', 'ربيعالاول']],
  ['RABI_AL_THANI', [
    'rabialthani', 'rabiulthani', 'rabialthaani', 'rabiaththani', 'rabialakhir', 'rabiulakhir', 'rabiii',
    'ربيعالاخر', 'ربيعالثاني',
  ]],
  ['JUMADA_AL_AWWAL', [
    'jumadaalawwal', 'jumadaaloula', 'jumadaalula', 'jumadaula', 'jumadalula', 'jumadai', 'jumadalawwal',
    'jumadilawal', 'dschumadaalula', 'dschumadalula', 'dschumadaula', 'جماديالاولي', 'جماديالاول',
  ]],
  ['JUMADA_AL_THANI', [
    'jumadaalthani', 'jumadalthani', 'jumadaalakhir', 'jumadaalakhirah', 'jumadaakhirah', 'jumadalakhirah', 'jumadaii',
    'jumadilakhir', 'dschumadaalakhira', 'dschumadalakhira', 'dschumadaakhira',
    'dschumadaalachira', 'dschumadalachira', 'dschumadaachira', 'جماديالاخره', 'جماديالثاني',
  ]],
  ['RAJAB', ['rajab', 'rajeb', 'radschab', 'رجب']],
  ['SHABAN', ['shaban', 'shaaban', 'shabaan', 'syaban', 'schaban', 'شعبان']],
  ['RAMADAN', ['ramadan', 'ramadhan', 'ramazan', 'رمضان']],
  ['SHAWWAL', ['shawwal', 'shawal', 'syawal', 'schawwal', 'شوال']],
  ['DHU_AL_QADAH', [
    'dhualqadah', 'dhualqidah', 'dhulqadah', 'dhulqidah', 'zulqadah', 'zulqidah', 'zulkaidah',
    'dzulqadah', 'dzulkaidah', 'dzulqaidah', 'dhulqada', 'dhualqada', 'dhuqada', 'ذوالقعده',
  ]],
  ['DHU_AL_HIJJAH', [
    'dhualhijjah', 'dhulhijjah', 'dhualhijja', 'dhulhijja', 'zulhijjah', 'zulhijja',
    'dzulhijjah', 'zulhijah', 'dhulhiddscha', 'dhualhiddscha', 'dhuhiddscha', 'ذوالحجه',
  ]],
];
const hijriMonthsByName = new Map(
  hijriMonthAliases.flatMap(([month, names]) => names.map((name) => [name, month] as const)),
);

export function mapHijriMonthName(raw: string): HijriMonthKey | null {
  const name = raw.normalize('NFKD').toLowerCase()
    .replace(/[\p{M}\s.'`’‘ʻʼʿʾـ\p{Dash_Punctuation}]/gu, '')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
  return hijriMonthsByName.get(name) ?? null;
}

export function computeLiveHijriDeltaDays(
  liveDays: Record<string, LivePrayerDay> | undefined,
  referenceDateKey: string,
): number {
  const referenceUtcMs = Date.parse(referenceDateKey);
  const maxAgeMs = LIVE_HIJRI_DELTA_MAX_AGE_DAYS * 86_400_000;
  let newest: LivePrayerDay | undefined;
  for (const entry of Object.values(liveDays ?? {})) {
    const { dateKey, hijri } = entry;
    if (
      hijri && (!newest || dateKey > newest.dateKey) &&
      Math.abs(Date.parse(dateKey) - referenceUtcMs) <= maxAgeMs
    ) {
      newest = entry;
    }
  }
  if (!newest?.hijri) return 0;
  const { year, month, day, hijri } = newest;
  return computeHijriDeltaDays({ year, month, day, hijri });
}

const calendarShape = {
  year: z.int().min(2020).max(2100),
  month: z.int().min(1).max(12),
  day: z.int().min(1).max(31),
};
const prayerTime = z.string().regex(/^(?:[01]?\d|2[0-3]):[0-5]\d$/).transform((time) => time.padStart(5, '0'));
const prayerTimesShape = {
  subuh: prayerTime, terbit: prayerTime, dzuhur: prayerTime,
  ashr: prayerTime, maghrib: prayerTime, isya: prayerTime,
};
const payloadSchema = z.object({
  ...calendarShape,
  ...prayerTimesShape,
  date: z.string().optional(),
  hijriahDate: z.unknown().optional(),
  hijriahMonth: z.unknown().optional(),
  hijriahYear: z.unknown().optional(),
});
const hijriSchema = z.strictObject({
  day: z.int().min(1).max(30),
  month: z.enum(HIJRI_MONTH_KEYS),
  year: z.int().min(1400).max(1600),
});
const cacheEntrySchema = z.strictObject({
  ...calendarShape,
  dateKey: z.string(),
  times: z.strictObject(prayerTimesShape),
  hijri: hijriSchema.optional(),
  fetchedAtMs: z.number().nonnegative(),
});
const cacheSchema = z.record(z.string(), z.unknown());

function calendarDateKey(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

function hasChronologicalTimes(times: RawPrayerDay): boolean {
  // The validated, zero-padded HH:mm strings sort in the same order as minutes.
  return ALL_PRAYER_KEYS.every((key, index) => index === 0 || times[ALL_PRAYER_KEYS[index - 1]!] < times[key]);
}

export function parseIwkzLivePrayerPayload(raw: unknown, fetchedAtMs: number): LivePrayerDay | null {
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success || !Number.isFinite(fetchedAtMs) || fetchedAtMs < 0) return null;
  const { year, month, day, subuh, terbit, dzuhur, ashr, maghrib, isya, hijriahDate, hijriahMonth, hijriahYear } = parsed.data;
  const dateKey = calendarDateKey(year, month, day);
  const times = { subuh, terbit, dzuhur, ashr, maghrib, isya };
  if (!dateKey || !hasChronologicalTimes(times)) return null;

  const hijri = hijriSchema.safeParse({
    day: hijriahDate,
    month: typeof hijriahMonth === 'string' ? mapHijriMonthName(hijriahMonth) : null,
    year: hijriahYear,
  });
  const hasPlausibleHijri = hijri.success && findHijriDeltaDays({ year, month, day, hijri: hijri.data }) !== null;
  return { dateKey, year, month, day, times, fetchedAtMs, ...(hasPlausibleHijri ? { hijri: hijri.data } : {}) };
}

function openCacheStorage() {
  try {
    return createMMKV({ id: 'iwkz-public-cache' });
  } catch {
    return undefined;
  }
}

const cacheStorage = openCacheStorage();

function pruneDays(days: Record<string, LivePrayerDay>): Record<string, LivePrayerDay> {
  const newest = Object.keys(days).sort().slice(-LIVE_PRAYER_MAX_DAYS);
  return Object.fromEntries(newest.map((dateKey) => [dateKey, days[dateKey]!]));
}

function readCachedDays(): Record<string, LivePrayerDay> {
  try {
    const raw = cacheStorage?.getString(LIVE_PRAYER_CACHE_KEY);
    if (!raw) return {};
    const parsed = cacheSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return {};
    const days: Record<string, LivePrayerDay> = {};
    for (const [key, value] of Object.entries(parsed.data)) {
      const entry = cacheEntrySchema.safeParse(value);
      if (!entry.success) continue;
      const { dateKey, year, month, day, times } = entry.data;
      if (key === dateKey && dateKey === calendarDateKey(year, month, day) && hasChronologicalTimes(times)) {
        days[key] = entry.data;
      }
    }
    return pruneDays(days);
  } catch {
    return {};
  }
}

type LivePrayerStore = {
  days: Record<string, LivePrayerDay>;
  lastAttemptAtMs: number | null;
  hydrate: () => void;
  setLiveDay: (entry: LivePrayerDay) => void;
  reset: () => void;
};

export const useLivePrayerStore = create<LivePrayerStore>((set, get) => ({
  days: readCachedDays(),
  lastAttemptAtMs: null,
  hydrate: () => set({ days: readCachedDays() }),
  setLiveDay: (entry) => {
    const days = pruneDays({ ...get().days, [entry.dateKey]: entry });
    try {
      cacheStorage?.set(LIVE_PRAYER_CACHE_KEY, JSON.stringify(days));
    } catch {
      // The current session can still use the in-memory cache.
    }
    set({ days });
  },
  reset: () => {
    try {
      cacheStorage?.remove(LIVE_PRAYER_CACHE_KEY);
    } catch {
      // Reset the in-memory cache even if storage is unavailable.
    }
    set({ days: {}, lastAttemptAtMs: null });
  },
}));
