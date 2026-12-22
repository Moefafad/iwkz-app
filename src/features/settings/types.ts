export type AppLocale = 'id' | 'en' | 'de';

export type ThemePreference = 'system' | 'light' | 'dark';

export type LocationMode = 'berlin' | 'auto';

export type EffectivePrayerSource = 'iwkz-berlin' | 'adhan-fallback';

export type PrayerAlertKey =
  | 'subuh'
  | 'terbit'
  | 'dzuhur'
  | 'ashr'
  | 'maghrib'
  | 'isya';

export type ObligatoryAlertMode = 'adhan' | 'standard' | 'off';

export type TerbitAlertMode = 'standard' | 'off';

export type PreReminderMinutes = 0 | 10 | 15;

export type QuranTranslation = 'id' | 'en' | 'de' | 'none';

export type QuranFontSize = 'S' | 'M' | 'L' | 'XL';

export interface LastKnownLocation {
  lat: number;
  lon: number;
  updatedAtMs: number;
  cityName: string | null;
}

export interface PrayerAlerts {
  subuh: ObligatoryAlertMode;
  terbit: TerbitAlertMode;
  dzuhur: ObligatoryAlertMode;
  ashr: ObligatoryAlertMode;
  maghrib: ObligatoryAlertMode;
  isya: ObligatoryAlertMode;
}

export interface SettingsState {
  locale: AppLocale;
  themePreference: ThemePreference;
  locationMode: LocationMode;
  effectivePrayerSource: EffectivePrayerSource;
  lastKnownLocation: LastKnownLocation | null;
  prayerAlerts: PrayerAlerts;
  preReminderMinutes: PreReminderMinutes;
  notificationPermissionPrompted: boolean;
  quranTranslation: QuranTranslation;
  quranFontSize: QuranFontSize;
}

export interface SettingsActions {
  setLocale: (locale: AppLocale) => void;
  setThemePreference: (themePreference: ThemePreference) => void;
  setLocationMode: (locationMode: LocationMode) => void;
  setEffectivePrayerSource: (effectivePrayerSource: EffectivePrayerSource) => void;
  setLastKnownLocation: (location: LastKnownLocation | null) => void;
  setPrayerAlert: (
    key: PrayerAlertKey,
    mode: ObligatoryAlertMode | TerbitAlertMode,
  ) => void;
  setPreReminderMinutes: (minutes: PreReminderMinutes) => void;
  setNotificationPermissionPrompted: (prompted: boolean) => void;
  setQuranTranslation: (translation: QuranTranslation) => void;
  setQuranFontSize: (fontSize: QuranFontSize) => void;
  resetSettings: () => void;
}
