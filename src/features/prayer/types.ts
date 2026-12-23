export type PrayerKey = 'subuh' | 'terbit' | 'dzuhur' | 'ashr' | 'maghrib' | 'isya';
export type ObligatoryPrayerKey = Exclude<PrayerKey, 'terbit'>;

export const HIJRI_MONTH_KEYS = [
  'MUHARRAM', 'SAFAR', 'RABI_AL_AWWAL', 'RABI_AL_THANI', 'JUMADA_AL_AWWAL',
  'JUMADA_AL_THANI', 'RAJAB', 'SHABAN', 'RAMADAN', 'SHAWWAL', 'DHU_AL_QADAH',
  'DHU_AL_HIJJAH',
] as const;

export type HijriMonthKey = (typeof HIJRI_MONTH_KEYS)[number];
export type HijriDate = {
  day: number;
  month: HijriMonthKey;
  year: number;
  source: 'iwkz-override' | 'tabular-offline';
};

export type RawPrayerDay = Record<PrayerKey, string>;
export type ResolvedPrayerEntry = {
  key: PrayerKey;
  displayTime: string;
  epochMs: number;
  isNextDay?: boolean;
};
export type PrayerSource = 'iwkz-berlin' | 'adhan-fallback';
export type ResolvedPrayerDay = {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  weekday: number;
  timezoneAbbr: string;
  source: PrayerSource;
  isLiveOnline?: boolean;
  prayers: Record<PrayerKey, ResolvedPrayerEntry>;
  orderedPrayers: ResolvedPrayerEntry[];
  hijri: HijriDate;
  jumat: {
    displayTime: string;
    epochMs: number;
    endEpochMs: number;
    timezoneAbbr: 'CET' | 'CEST';
  } | null;
};

export type IwkzPrayerDataset = {
  schemaVersion: 2;
  source: 'iwkz.de';
  timeBasis: 'CET-perpetual';
  dataStatus: 'official-nocodb' | 'verified-sample-bootstrap';
  mosque: {
    name: string;
    address: string;
    latitude: number;
    longitude: number;
    timezone: 'Europe/Berlin';
    jumat: { cet: string; cest: string };
  };
  updatedAt: string;
  tables: { normal: Record<string, RawPrayerDay>; leap: Record<string, RawPrayerDay> };
  hijriOverrides: Record<string, Omit<HijriDate, 'source'>>;
};
