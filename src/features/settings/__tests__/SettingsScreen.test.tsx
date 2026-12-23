import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { Platform, StyleSheet } from 'react-native';
import notifee, { AuthorizationStatus } from 'react-native-notify-kit';

import { useAutoGpsStore } from '@/features/prayer/location/autoGpsController';
import { useNotificationStatusStore } from '@/features/prayer/notifications/controller';
import { useQuranStore } from '@/features/quran/useQuranStore';
import { TANZIL_COPYRIGHT_NOTICE } from '@/features/quran/tanzilLicense';
import { DARK_TOKENS, FONT_OFL_NOTICE, LIGHT_TOKENS } from '@/shared/theme';
import {
  DEFAULT_PRAYER_ALERTS,
  sanitizePersistedSettings,
  useSettingsStore,
} from '@/features/settings/store';
import i18n from '@/shared/i18n';

import SettingsScreen from '../../../../app/settings';

// The first render transforms React Native lazily, which exceeds 5 s on a cold cache.
jest.setTimeout(30_000);

jest.mock('react-native-notify-kit');

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
// Font loading is native-only and not under test.
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

beforeEach(async () => {
  jest.requireMock('react-native-notify-kit').__resetNotifyKitMock();
  jest.clearAllMocks();
  useQuranStore.getState().reset();
  useSettingsStore.getState().resetSettings();
  useNotificationStatusStore.getState().reset();
  useAutoGpsStore.getState().reset();
  await i18n.changeLanguage('id');
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('switches language and theme', async () => {
  const view = await render(<SettingsScreen />);
  await fireEvent.press(view.getByText('Deutsch'));
  expect(view.getByText('Einstellungen')).toBeTruthy();
  expect(view.queryByText('Nur Arabisch')).toBeNull();
  expect(view.queryByTestId('arabic-preview-text')).toBeNull();
  expect(useSettingsStore.getState().locale).toBe('de');

  await fireEvent.press(view.getByText('Dunkel'));
  expect(useSettingsStore.getState().themePreference).toBe('dark');

  await fireEvent.press(view.getByLabelText('Zurück'));
  expect(mockBack).toHaveBeenCalled();
});

it('discloses the AI-assisted topic index as navigation only in ID, EN, and DE', async () => {
  const view = await render(<SettingsScreen />);
  const disclosure = () => within(view.getByTestId('topic-curation-disclosure'));

  expect(view.queryByTestId('arabic-preview-text')).toBeNull();
  expect(disclosure().getByText(/bantuan AI.*navigasi, bukan fatwa/)).toBeTruthy();
  await fireEvent.press(view.getByText('English'));
  expect(disclosure().getByText(/AI assistance.*navigation aid, not a fatwa/)).toBeTruthy();
  await fireEvent.press(view.getByText('Deutsch'));
  expect(disclosure().getByText(/KI-Unterstützung.*Navigationshilfe, keine Fatwa/)).toBeTruthy();
});

it('renders the Impressum, full Tanzil copyright, pressable tanzil.net link, and enables Auto GPS', async () => {
  const view = await render(<SettingsScreen />);
  expect(view.getByText('Indonesischer Weisheits- & Kulturzentrum e.V.')).toBeTruthy();
  expect(view.getByTestId('tanzil-copyright-notice').props.children).toBe(TANZIL_COPYRIGHT_NOTICE);
  expect(view.getByTestId('font-ofl-license-notice').props.children).toBe(FONT_OFL_NOTICE);
  expect(view.getByText('tanzil.net')).toBeTruthy();

  const autoGpsBtn = view.getByRole('radio', { name: 'Otomatis GPS' });
  expect(autoGpsBtn.props.accessibilityState?.disabled).toBe(false);
});

it('sanitizes malformed Wave 2A fields and preserves valid defaults', () => {
  const hydrated = sanitizePersistedSettings(
    {
      quranReaderMode: 'invalid',
      quranDailyPageGoal: 7,
      quranReminderTime: '25:99',
      quranShareStyle: 'bad',
      homeMomentsBannerEnabled: false,
      quranStreakPaused: true,
    },
    useSettingsStore.getState(),
  );
  expect(hydrated).toMatchObject({
    quranReaderMode: 'cards',
    quranDailyPageGoal: 2,
    quranReminderTime: '20:00',
    quranShareStyle: 'progress',
    homeMomentsBannerEnabled: false,
    quranStreakPaused: true,
    quranTrackerEnabled: true,
    quranReminderEnabled: false,
  });
});

it('sanitizes malformed persisted Syuruq alert mode and fills missing keys on hydration', () => {
  const current = useSettingsStore.getState();
  const hydrated = sanitizePersistedSettings(
    {
      prayerAlerts: {
        terbit: 'adhan',
        subuh: 'off',
      },
      lastKnownLocation: {
        lat: 52.5256,
        lon: 13.3563,
        updatedAtMs: 123456,
        cityName: 'Berlin',
      },
    },
    current,
  );
  expect(hydrated.prayerAlerts).toEqual({
    ...DEFAULT_PRAYER_ALERTS,
    subuh: 'off',
    terbit: 'standard',
  });
  expect(hydrated.lastKnownLocation).toEqual({
    lat: 52.53,
    lon: 13.36,
    updatedAtMs: 123456,
    cityName: 'Berlin',
  });
});

it('acquires GPS for Auto mode and resets cleanly back to Berlin', async () => {
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
    coords: {
      latitude: 48.13743,
      longitude: 11.57549,
      altitude: null,
      accuracy: 25,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: Date.now(),
  });
  const view = await render(<SettingsScreen />);

  await fireEvent.press(view.getByRole('radio', { name: 'Otomatis GPS' }));
  await waitFor(() => expect(view.getByText('Aktif: Munich')).toBeTruthy());
  expect(useSettingsStore.getState().effectivePrayerSource).toBe('adhan-fallback');
  expect(useSettingsStore.getState().lastKnownLocation).toMatchObject({ lat: 48.14, lon: 11.58, cityName: 'Munich' });

  await fireEvent.press(view.getByRole('radio', { name: 'IWKZ Berlin' }));
  expect(useSettingsStore.getState().locationMode).toBe('berlin');
  expect(useSettingsStore.getState().effectivePrayerSource).toBe('iwkz-berlin');
  expect(useAutoGpsStore.getState().status).toBe('idle');
  expect(view.queryByTestId('settings-gps-status')).toBeNull();
});

it('shows live permission badges and opens the matching system settings', async () => {
  // Battery optimisation is only queried on Android.
  jest.replaceProperty(Platform, 'OS', 'android');
  const view = await render(<SettingsScreen />);

  await waitFor(() =>
    expect(within(view.getByTestId('permission-row-battery')).getByText('Tidak dibatasi')).toBeTruthy(),
  );
  expect(within(view.getByTestId('permission-row-notif')).getByText('Diizinkan')).toBeTruthy();
  expect(within(view.getByTestId('permission-row-exact-alarm')).getByText('Diizinkan')).toBeTruthy();
  expect(view.queryByText(/Milestone 2/)).toBeNull();

  await fireEvent.press(view.getByTestId('permission-row-exact-alarm'));
  expect(notifee.openAlarmPermissionSettings).toHaveBeenCalled();
  await fireEvent.press(view.getByTestId('permission-row-battery'));
  expect(notifee.openBatteryOptimizationSettings).toHaveBeenCalled();
});

it('sends a test notification and confirms it', async () => {
  const view = await render(<SettingsScreen />);
  const button = view.getByTestId('test-notification-button');
  expect(button.props.accessibilityState?.disabled).toBe(false);

  await fireEvent.press(button);
  await waitFor(() => expect(view.getByTestId('test-notification-feedback')).toBeTruthy());
  expect(notifee.displayNotification).toHaveBeenCalled();
  expect(view.getByText('Notifikasi tes terkirim.')).toBeTruthy();
});

it('reports a denied test notification without displaying one', async () => {
  const denied = {
    ...(await notifee.getNotificationSettings()),
    authorizationStatus: AuthorizationStatus.DENIED,
  };
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue(denied);
  const view = await render(<SettingsScreen />);

  await fireEvent.press(view.getByTestId('test-notification-button'));
  await waitFor(() => expect(view.getByText('Izin notifikasi belum aktif.')).toBeTruthy());
  expect(notifee.displayNotification).not.toHaveBeenCalled();
});

it('disables the exact alarm row on iOS', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const view = await render(<SettingsScreen />);

  const row = view.getByTestId('permission-row-exact-alarm');
  expect(row.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(row);
  expect(notifee.openAlarmPermissionSettings).not.toHaveBeenCalled();
});

it.each([
  { optimized: true, badge: 'Dioptimalkan', platform: 'android' },
  { optimized: null, badge: 'Tidak berlaku', platform: 'ios' },
  { optimized: false, badge: 'Tidak dibatasi', platform: 'android' },
] as const)('shows the battery guide when optimization is $optimized as applicable', async ({ optimized, badge, platform }) => {
  jest.replaceProperty(Platform, 'OS', platform);
  if (optimized !== null) jest.mocked(notifee.isBatteryOptimizationEnabled).mockResolvedValue(optimized);
  const view = await render(<SettingsScreen />);

  await waitFor(() => expect(useNotificationStatusStore.getState().hasLoadedPermissions).toBe(true));
  expect(within(view.getByTestId('permission-row-battery')).getByText(badge)).toBeTruthy();
  expect(Boolean(view.queryByTestId('battery-guide-note'))).toBe(optimized !== false);
});

it('renders tracker controls and applies a 10-page goal through the Quran store', async () => {
  const setDailyPageGoal = jest.spyOn(useQuranStore.getState(), 'setDailyPageGoal').mockResolvedValue();
  const view = await render(<SettingsScreen />);
  expect(view.getByText('Quran Tracker')).toBeTruthy();
  expect(view.getByText("Tampilkan kartu tracker di tab Al-Qur'an")).toBeTruthy();
  await fireEvent.press(view.getByTestId('settings-tracker-toggle'));
  expect(useSettingsStore.getState().quranTrackerEnabled).toBe(false);
  await fireEvent.press(view.getByTestId('settings-tracker-toggle'));
  await fireEvent.press(view.getByTestId('settings-quran-goal-10'));
  expect(setDailyPageGoal).toHaveBeenCalledWith(10);
});

it('pauses and resumes the streak in Settings and shows the reminder notice only during a pause', async () => {
  const setStreakPaused = jest.spyOn(useQuranStore.getState(), 'setStreakPaused').mockImplementation(async (paused) => {
    useSettingsStore.getState().setQuranStreakPaused(paused);
  });
  useSettingsStore.getState().setQuranReminderEnabled(true);
  const view = await render(<SettingsScreen />);
  expect(view.queryByTestId('quran-reminder-paused-note')).toBeNull();

  await fireEvent.press(view.getByTestId('settings-tracker-pause-toggle'));
  expect(setStreakPaused).toHaveBeenLastCalledWith(true);
  expect(view.getByTestId('settings-tracker-pause-toggle').props.accessibilityState.checked).toBe(true);
  expect(view.getByTestId('quran-reminder-paused-note')).toBeTruthy();

  await fireEvent.press(view.getByTestId('settings-tracker-pause-toggle'));
  expect(setStreakPaused).toHaveBeenLastCalledWith(false);
  expect(view.queryByTestId('quran-reminder-paused-note')).toBeNull();
});

it.each([['light', LIGHT_TOKENS], ['dark', DARK_TOKENS]] as const)(
  'uses the high-contrast outline for unselected tracker goal chips in %s', async (theme, tokens) => {
    useSettingsStore.getState().setThemePreference(theme);
    const view = await render(<SettingsScreen />);
    const goal = view.getByTestId('settings-quran-goal-10');
    expect(StyleSheet.flatten(goal.props.style).borderColor).toBe(tokens.iconMuted);
  },
);

it('opts into the daily reminder and adjusts the local time', async () => {
  const view = await render(<SettingsScreen />);
  await fireEvent.press(view.getByTestId('settings-quran-reminder-toggle'));
  await waitFor(() => expect(useSettingsStore.getState().quranReminderEnabled).toBe(true));
  await waitFor(() => expect(notifee.createTriggerNotification).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'iwkz-quran:daily' }),
    expect.anything(),
  ));
  await fireEvent.press(view.getByRole('radio', { name: '21:30' }));
  await fireEvent.press(view.getByTestId('settings-quran-reminder-later'));
  expect(useSettingsStore.getState().quranReminderTime).toBe('21:45');
});

it('shows Quran reminder permission denial independently of exact alarms', async () => {
  const granted = await notifee.getNotificationSettings();
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({
    ...granted, authorizationStatus: AuthorizationStatus.DENIED,
  });
  const view = await render(<SettingsScreen />);
  await fireEvent.press(view.getByTestId('settings-quran-reminder-toggle'));
  expect(await view.findByTestId('quran-reminder-denied-note')).toBeTruthy();
  expect(view.queryByTestId('exact-alarm-denied-banner')).toBeNull();
});

it('toggles live Berlin sync and explains the request and offline fallback in each language', async () => {
  const view = await render(<SettingsScreen />);
  const toggle = () => view.getByTestId('settings-live-sync-toggle');
  expect(toggle().props.accessibilityState.checked).toBe(true);
  expect(view.getByText("Tanpa Pelacakan · Tanpa Akun")).toBeTruthy();
  expect(view.getByText("Al-Qur'an, bookmark, dan pengaturan tersimpan lokal di perangkat tanpa iklan, pelacak, atau akun. Sinkronisasi jadwal sholat Berlin bersifat opsional dan dapat dimatikan.")).toBeTruthy();
  expect(view.getByText("Mengambil jadwal publik dari iwkz.de tanpa mengirim akun, lokasi, atau identitas perangkat. Alamat IP Anda secara teknis terlihat oleh server iwkz.de. Saat mati atau offline, jadwal lokal digunakan otomatis.")).toBeTruthy();
  await fireEvent.press(toggle());
  expect(useSettingsStore.getState().homeLiveSyncEnabled).toBe(false);
  expect(toggle().props.accessibilityState.checked).toBe(false);
  await fireEvent.press(view.getByText('English'));
  expect(view.getByText("Zero Telemetry · No Account")).toBeTruthy();
  expect(view.getByText("Qur'an data, bookmarks, and settings stay local with no ads, trackers, or accounts. Optional live Berlin prayer sync can be turned off anytime.")).toBeTruthy();
  expect(view.getByText("Fetches the public schedule from iwkz.de without sending any account, location, or device identifier. Your IP address is technically visible to iwkz.de. Falls back to the local schedule when off or offline.")).toBeTruthy();
  await fireEvent.press(view.getByText('Deutsch'));
  expect(view.getByText("Keine Telemetrie · Kein Konto")).toBeTruthy();
  expect(view.getByText("Koran, Lesezeichen und Einstellungen bleiben lokal ohne Werbung, Tracker oder Konto. Die optionale Live-Synchronisation der Berliner Gebetszeiten ist jederzeit abschaltbar.")).toBeTruthy();
  expect(view.getByText("Ruft den öffentlichen Gebetsplan von iwkz.de ab, ohne Konto, Standort oder Gerätekennung zu senden. Ihre IP-Adresse ist für iwkz.de technisch sichtbar. Ausgeschaltet oder offline wird automatisch der lokale Plan genutzt.")).toBeTruthy();
  await fireEvent.press(toggle());
  expect(useSettingsStore.getState().homeLiveSyncEnabled).toBe(true);
});

it('defaults to live sync for missing or invalid settings and preserves a saved opt-out', () => {
  const current = useSettingsStore.getState();
  expect(sanitizePersistedSettings({}, current).homeLiveSyncEnabled).toBe(true);
  expect(sanitizePersistedSettings({ homeLiveSyncEnabled: 'false' }, current).homeLiveSyncEnabled).toBe(true);
  expect(sanitizePersistedSettings({ homeLiveSyncEnabled: false }, current).homeLiveSyncEnabled).toBe(false);
});

it('toggles the Islamic moments strip setting', async () => {
  const view = await render(<SettingsScreen />);
  const toggle = view.getByTestId('settings-home-moments-toggle');
  expect(useSettingsStore.getState().homeMomentsBannerEnabled).toBe(true);
  expect(toggle.props.accessibilityState?.checked).toBe(true);

  await fireEvent.press(toggle);
  expect(useSettingsStore.getState().homeMomentsBannerEnabled).toBe(false);
  expect(view.getByTestId('settings-home-moments-toggle').props.accessibilityState?.checked).toBe(false);

  await fireEvent.press(view.getByTestId('settings-home-moments-toggle'));
  expect(useSettingsStore.getState().homeMomentsBannerEnabled).toBe(true);
});

it.each([
  ['en', 'Indonesia', 'id'],
  ['id', 'Deutsch', 'de'],
] as const)('syncs the Quran translation when switching %s to %s', async (from, label, expected) => {
  useSettingsStore.getState().setLocale(from);
  await i18n.changeLanguage(from);
  expect(useSettingsStore.getState().quranTranslation).toBe(from);
  const view = await render(<SettingsScreen />);

  await fireEvent.press(view.getByText(label));

  expect(useSettingsStore.getState().locale).toBe(expected);
  expect(useSettingsStore.getState().quranTranslation).toBe(expected);
});

it.each([
  { locale: 'id', persistedTranslation: 'en', expected: 'id' },
  { locale: 'id', persistedTranslation: 'none', expected: 'none' },
  { locale: 'de', persistedTranslation: 'invalid', expected: 'de' },
])('hydrates $persistedTranslation as $expected when the app locale is $locale', ({
  locale,
  persistedTranslation,
  expected,
}) => {
  useSettingsStore.getState().setLocale('id');
  const hydrated = sanitizePersistedSettings(
    { locale, quranTranslation: persistedTranslation },
    useSettingsStore.getState(),
  );

  expect(hydrated).toMatchObject({ locale, quranTranslation: expected });
});

it('enables Quran translation in the app locale when given a different language', () => {
  useSettingsStore.getState().setLocale('id');
  useSettingsStore.getState().setQuranTranslation('none');

  useSettingsStore.getState().setQuranTranslation('de');

  expect(useSettingsStore.getState()).toMatchObject({ locale: 'id', quranTranslation: 'id' });
});

it.each([
  { raw: { locale: 'invalid', quranTranslation: 'en' } },
  { raw: { quranTranslation: 'en' } },
])('falls back quranTranslation to current.locale when persisted locale is missing or invalid ($raw)', ({ raw }) => {
  useSettingsStore.getState().setLocale('id');
  const hydrated = sanitizePersistedSettings(raw, useSettingsStore.getState());

  expect(hydrated).toMatchObject({ locale: 'id', quranTranslation: 'id' });
});

it('repairs a stale Quran translation when reselecting the active language', async () => {
  useSettingsStore.setState({ locale: 'id', quranTranslation: 'en' });
  const view = await render(<SettingsScreen />);

  await fireEvent.press(view.getByText('Indonesia'));

  expect(useSettingsStore.getState()).toMatchObject({ locale: 'id', quranTranslation: 'id' });
});

it('keeps an explicit Arabic-only Quran choice when the app language changes', async () => {
  useSettingsStore.getState().setQuranTranslation('none');
  const view = await render(<SettingsScreen />);

  await fireEvent.press(view.getByText('Deutsch'));

  expect(useSettingsStore.getState().locale).toBe('de');
  expect(useSettingsStore.getState().quranTranslation).toBe('none');
});
