import { createMMKV } from 'react-native-mmkv';
import { z } from 'zod';
import { create } from 'zustand';

import { ALL_PRAYER_KEYS } from './scheduleResolver';
import { HIJRI_MONTH_KEYS, type HijriDate, type HijriMonthKey, type RawPrayerDay } from './types';

export const LIVE_PRAYER_CACHE_KEY = 'iwkz-prayer-live-cache-v1';
export const LIVE_PRAYER_MAX_DAYS = 14;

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
  ['MUHARRAM', ['muharram', 'muharam', 'moharram']],
  ['SAFAR', ['safar', 'saffar']],
  ['RABI_AL_AWWAL', ['rabialawwal', 'rabiulawwal', 'rabiawwal', 'rabii', 'rabiulawal']],
  ['RABI_AL_THANI', ['rabialthani', 'rabiulthani', 'rabialthaani', 'rabiaththani', 'rabialakhir', 'rabiulakhir', 'rabiii']],
  ['JUMADA_AL_AWWAL', ['jumadaalawwal', 'jumadaaloula', 'jumadaalula', 'jumadaula', 'jumadalula', 'jumadai', 'jumadalawwal']],
  ['JUMADA_AL_THANI', ['jumadaalthani', 'jumadalthani', 'jumadaalakhir', 'jumadaalakhirah', 'jumadaakhirah', 'jumadalakhirah', 'jumadaii']],
  ['RAJAB', ['rajab', 'rajeb']],
  ['SHABAN', ['shaban', 'shaaban', 'shabaan']],
  ['RAMADAN', ['ramadan', 'ramadhan', 'ramazan']],
  ['SHAWWAL', ['shawwal', 'shawal', 'syawal']],
  ['DHU_AL_QADAH', ['dhualqadah', 'dhualqidah', 'dhulqadah', 'dhulqidah', 'zulqadah', 'zulqidah', 'zulkaidah']],
  ['DHU_AL_HIJJAH', ['dhualhijjah', 'dhulhijjah', 'dhualhijja', 'dhulhijja', 'zulhijjah', 'zulhijja']],
];
const hijriMonthsByName = new Map(
  hijriMonthAliases.flatMap(([month, names]) => names.map((name) => [name, month] as const)),
);

export function mapHijriMonthName(raw: string): HijriMonthKey | null {
  const name = raw.normalize('NFKD').toLowerCase().replace(/[\p{M}\s.'’‘ʻʼʿʾ\p{Dash_Punctuation}]/gu, '');
  return hijriMonthsByName.get(name) ?? null;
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
const payloadSchema = z.strictObject({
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
  return { dateKey, year, month, day, times, fetchedAtMs, ...(hijri.success ? { hijri: hijri.data } : {}) };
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
