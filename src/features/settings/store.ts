import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/lib/storage';
import { detectInitialLocale } from '@/shared/i18n';

import type {
  AppLocale,
  EffectivePrayerSource,
  LastKnownLocation,
  LocationMode,
  ObligatoryAlertMode,
  PrayerAlertKey,
  PrayerAlerts,
  PreReminderMinutes,
  QuranDailyPageGoal,
  QuranFontSize,
  QuranReaderMode,
  QuranShareStyle,
  QuranTranslation,
  SettingsActions,
  SettingsState,
  TerbitAlertMode,
  ThemePreference,
} from './types';

export const DEFAULT_PRAYER_ALERTS: PrayerAlerts = {
  subuh: 'adhan',
  terbit: 'off',
  dzuhur: 'adhan',
  ashr: 'standard',
  maghrib: 'adhan',
  isya: 'standard',
};

const VALID_OBLIGATORY_MODES = new Set<ObligatoryAlertMode>(['adhan', 'standard', 'off']);
const VALID_TERBIT_MODES = new Set<TerbitAlertMode>(['standard', 'off']);
const VALID_LOCALES = new Set<AppLocale>(['id', 'en', 'de']);
const VALID_THEMES = new Set<ThemePreference>(['system', 'light', 'dark']);
const VALID_PRE_REMINDERS = new Set<PreReminderMinutes>([0, 10, 15]);
const VALID_TRANSLATIONS = new Set<QuranTranslation>(['id', 'en', 'de', 'none']);
const VALID_FONT_SIZES = new Set<QuranFontSize>(['S', 'M', 'L', 'XL']);

const VALID_READER_MODES = new Set<unknown>(['cards', 'mushaf']);
const VALID_PAGE_GOALS = new Set<unknown>([1, 2, 4, 10, 20]);
const VALID_SHARE_STYLES = new Set<unknown>(['progress', 'invite']);
const REMINDER_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function roundCoordToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sanitizePrayerAlerts(raw: unknown): PrayerAlerts {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const obligatory = (
    key: Exclude<PrayerAlertKey, 'terbit'>,
    fallback: ObligatoryAlertMode,
  ): ObligatoryAlertMode => {
    const val = obj[key];
    return typeof val === 'string' && VALID_OBLIGATORY_MODES.has(val as ObligatoryAlertMode)
      ? (val as ObligatoryAlertMode)
      : fallback;
  };
  const rawTerbit = obj.terbit;
  const safeTerbit: TerbitAlertMode =
    typeof rawTerbit === 'string' && VALID_TERBIT_MODES.has(rawTerbit as TerbitAlertMode)
      ? (rawTerbit as TerbitAlertMode)
      : rawTerbit === 'adhan'
        ? 'standard'
        : DEFAULT_PRAYER_ALERTS.terbit;

  return {
    subuh: obligatory('subuh', DEFAULT_PRAYER_ALERTS.subuh),
    terbit: safeTerbit,
    dzuhur: obligatory('dzuhur', DEFAULT_PRAYER_ALERTS.dzuhur),
    ashr: obligatory('ashr', DEFAULT_PRAYER_ALERTS.ashr),
    maghrib: obligatory('maghrib', DEFAULT_PRAYER_ALERTS.maghrib),
    isya: obligatory('isya', DEFAULT_PRAYER_ALERTS.isya),
  };
}

export function sanitizePersistedSettings(
  persisted: unknown,
  current: SettingsStore,
): SettingsStore {
  if (!persisted || typeof persisted !== 'object') return current;
  const raw = persisted as Partial<Record<keyof SettingsState, unknown>>;
  const locationRaw = raw.lastKnownLocation as Partial<LastKnownLocation> | null | undefined;
  const safeLocation: LastKnownLocation | null =
    locationRaw &&
    typeof locationRaw === 'object' &&
    typeof locationRaw.lat === 'number' &&
    Number.isFinite(locationRaw.lat) &&
    typeof locationRaw.lon === 'number' &&
    Number.isFinite(locationRaw.lon) &&
    typeof locationRaw.updatedAtMs === 'number' &&
    Number.isFinite(locationRaw.updatedAtMs)
      ? {
          lat: roundCoordToTwoDecimals(locationRaw.lat),
          lon: roundCoordToTwoDecimals(locationRaw.lon),
          updatedAtMs: locationRaw.updatedAtMs,
          cityName: typeof locationRaw.cityName === 'string' ? locationRaw.cityName : null,
        }
      : current.lastKnownLocation;

  return {
    ...current,
    locale:
      typeof raw.locale === 'string' && VALID_LOCALES.has(raw.locale as AppLocale)
        ? (raw.locale as AppLocale)
        : current.locale,
    themePreference:
      typeof raw.themePreference === 'string' && VALID_THEMES.has(raw.themePreference as ThemePreference)
        ? (raw.themePreference as ThemePreference)
        : current.themePreference,
    locationMode:
      raw.locationMode === 'berlin' || raw.locationMode === 'auto'
        ? raw.locationMode
        : current.locationMode,
    effectivePrayerSource:
      raw.effectivePrayerSource === 'iwkz-berlin' || raw.effectivePrayerSource === 'adhan-fallback'
        ? raw.effectivePrayerSource
        : current.effectivePrayerSource,
    lastKnownLocation: safeLocation,
    prayerAlerts: sanitizePrayerAlerts(raw.prayerAlerts),
    preReminderMinutes:
      typeof raw.preReminderMinutes === 'number' &&
      VALID_PRE_REMINDERS.has(raw.preReminderMinutes as PreReminderMinutes)
        ? (raw.preReminderMinutes as PreReminderMinutes)
        : current.preReminderMinutes,
    notificationPermissionPrompted:
      typeof raw.notificationPermissionPrompted === 'boolean'
        ? raw.notificationPermissionPrompted
        : current.notificationPermissionPrompted,
    quranTranslation:
      typeof raw.quranTranslation === 'string' &&
      VALID_TRANSLATIONS.has(raw.quranTranslation as QuranTranslation)
        ? (raw.quranTranslation as QuranTranslation)
        : current.quranTranslation,
    quranFontSize:
      typeof raw.quranFontSize === 'string' && VALID_FONT_SIZES.has(raw.quranFontSize as QuranFontSize)
        ? (raw.quranFontSize as QuranFontSize)
        : current.quranFontSize,
    homeMomentsBannerEnabled:
      typeof raw.homeMomentsBannerEnabled === 'boolean'
        ? raw.homeMomentsBannerEnabled
        : current.homeMomentsBannerEnabled,
    homeLiveSyncEnabled:
      typeof raw.homeLiveSyncEnabled === 'boolean'
        ? raw.homeLiveSyncEnabled
        : current.homeLiveSyncEnabled,
    quranReaderMode:
      VALID_READER_MODES.has(raw.quranReaderMode)
        ? (raw.quranReaderMode as QuranReaderMode)
        : current.quranReaderMode,
    quranTrackerEnabled:
      typeof raw.quranTrackerEnabled === 'boolean'
        ? raw.quranTrackerEnabled
        : current.quranTrackerEnabled,
    quranDailyPageGoal:
      VALID_PAGE_GOALS.has(raw.quranDailyPageGoal)
        ? (raw.quranDailyPageGoal as QuranDailyPageGoal)
        : current.quranDailyPageGoal,
    quranStreakPaused:
      typeof raw.quranStreakPaused === 'boolean'
        ? raw.quranStreakPaused
        : current.quranStreakPaused,
    quranReminderEnabled:
      typeof raw.quranReminderEnabled === 'boolean'
        ? raw.quranReminderEnabled
        : current.quranReminderEnabled,
    quranReminderTime:
      typeof raw.quranReminderTime === 'string' && REMINDER_TIME_RE.test(raw.quranReminderTime)
        ? raw.quranReminderTime
        : current.quranReminderTime,
    quranShareStyle:
      VALID_SHARE_STYLES.has(raw.quranShareStyle)
        ? (raw.quranShareStyle as QuranShareStyle)
        : current.quranShareStyle,
  };
}

export function createInitialSettings(): SettingsState {
  const initialLocale = detectInitialLocale();
  return {
    locale: initialLocale,
    themePreference: 'system',
    locationMode: 'berlin',
    effectivePrayerSource: 'iwkz-berlin',
    lastKnownLocation: null,
    prayerAlerts: { ...DEFAULT_PRAYER_ALERTS },
    preReminderMinutes: 10,
    notificationPermissionPrompted: false,
    quranTranslation: initialLocale,
    quranFontSize: 'M',
    homeMomentsBannerEnabled: true,
    homeLiveSyncEnabled: true,
    quranReaderMode: 'cards',
    quranTrackerEnabled: true,
    quranDailyPageGoal: 2,
    quranStreakPaused: false,
    quranReminderEnabled: false,
    quranReminderTime: '20:00',
    quranShareStyle: 'progress',
  };
}

export type SettingsStore = SettingsState & SettingsActions;

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      ...createInitialSettings(),

      setLocale: (locale: AppLocale) =>
        set((state) => locale === state.locale ? state : {
          locale,
          quranTranslation: state.quranTranslation === 'none' ? 'none' : locale,
        }),

      setThemePreference: (themePreference: ThemePreference) =>
        set({ themePreference }),

      setLocationMode: (locationMode: LocationMode) => set({ locationMode }),

      setEffectivePrayerSource: (effectivePrayerSource: EffectivePrayerSource) =>
        set({ effectivePrayerSource }),

      setLastKnownLocation: (location: LastKnownLocation | null) =>
        set({
          lastKnownLocation: location
            ? {
                lat: roundCoordToTwoDecimals(location.lat),
                lon: roundCoordToTwoDecimals(location.lon),
                updatedAtMs: location.updatedAtMs,
                cityName: location.cityName,
              }
            : null,
        }),

      setPrayerAlert: (
        key: PrayerAlertKey,
        mode: ObligatoryAlertMode | TerbitAlertMode,
      ) =>
        set((state) => {
          if (key === 'terbit') {
            const safeMode: TerbitAlertMode =
              mode === 'off' ? 'off' : 'standard';
            return {
              prayerAlerts: {
                ...state.prayerAlerts,
                terbit: safeMode,
              },
            };
          }
          return {
            prayerAlerts: {
              ...state.prayerAlerts,
              [key]: mode,
            },
          };
        }),

      setPreReminderMinutes: (preReminderMinutes: PreReminderMinutes) =>
        set({ preReminderMinutes }),

      setNotificationPermissionPrompted: (notificationPermissionPrompted: boolean) =>
        set({ notificationPermissionPrompted }),

      setQuranTranslation: (quranTranslation: QuranTranslation) =>
        set({ quranTranslation }),

      setQuranFontSize: (quranFontSize: QuranFontSize) => set({ quranFontSize }),

      setHomeMomentsBannerEnabled: (homeMomentsBannerEnabled) => set({ homeMomentsBannerEnabled }),
      setHomeLiveSyncEnabled: (homeLiveSyncEnabled) => set({ homeLiveSyncEnabled }),
      setQuranReaderMode: (quranReaderMode) => set({ quranReaderMode }),
      setQuranTrackerEnabled: (quranTrackerEnabled) => set({ quranTrackerEnabled }),
      setQuranDailyPageGoal: (quranDailyPageGoal) => set({ quranDailyPageGoal }),
      setQuranStreakPaused: (quranStreakPaused) => set({ quranStreakPaused }),
      setQuranReminderEnabled: (quranReminderEnabled) => set({ quranReminderEnabled }),
      setQuranReminderTime: (quranReminderTime) => {
        if (REMINDER_TIME_RE.test(quranReminderTime)) set({ quranReminderTime });
      },
      setQuranShareStyle: (quranShareStyle) => set({ quranShareStyle }),

      resetSettings: () => set(createInitialSettings()),
    }),
    {
      name: 'iwkz-settings-v1',
      storage: createJSONStorage(() => mmkvStateStorage),
      merge: (persistedState, currentState) =>
        sanitizePersistedSettings(persistedState, currentState),
    },
  ),
);
