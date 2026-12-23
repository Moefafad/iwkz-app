import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { Platform, StyleSheet } from 'react-native';
import notifee, { AndroidNotificationSetting, AuthorizationStatus } from 'react-native-notify-kit';

import * as islamicMoments from '@/features/home/islamicMoments';
import { parseIwkzLivePrayerPayload, useLivePrayerStore } from '@/features/prayer/iwkzPrayerApi';
import * as berlinPrayer from '@/features/prayer/resolveIwkzBerlinDay';
import { useAutoGpsStore } from '@/features/prayer/location/autoGpsController';
import { useNotificationStatusStore } from '@/features/prayer/notifications/controller';
import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';

import PrayerScreen from '../../../../app/(tabs)/index';

// The first render transforms React Native lazily, which exceeds 5 s on a cold cache.
jest.setTimeout(30_000);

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
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-22T09:28:00Z'));
  jest.requireMock('react-native-notify-kit').__resetNotifyKitMock();
  jest.clearAllMocks();
  useSettingsStore.getState().resetSettings();
  useLivePrayerStore.getState().reset();
  useNotificationStatusStore.getState().reset();
  useAutoGpsStore.getState().reset();
  await i18n.changeLanguage('id');
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('shows the six times, provisional bootstrap label, and Dzuhur as the next prayer', async () => {
  const view = await render(<PrayerScreen />);
  for (const name of ['Subuh', 'Syuruq', 'Dzuhur', 'Ashar', 'Maghrib', 'Isya']) {
    expect(view.getAllByText(name).length).toBeGreaterThan(0);
  }
  for (const time of ['06:07', '08:08', '12:10', '13:43', '16:01', '17:48']) {
    expect(view.getAllByText(time).length).toBeGreaterThan(0);
  }
  expect(view.getByTestId('hero-prayer-name').props.children).toBe('Dzuhur');
  expect(view.getByTestId('hero-source-meta').props.children).toContain('sementara');
  expect(view.getByText('01:42:00')).toBeTruthy();
  expect(StyleSheet.flatten(view.getByTestId('prayer-row-dzuhur').props.style).backgroundColor).toBe('#ECFDF5');

  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(view.getByText('01:41:59')).toBeTruthy();

  await fireEvent.press(view.getByLabelText('Pengaturan'));
  expect(mockPush).toHaveBeenCalledWith('/settings');
});

it('shows live Berlin times and restores bundled times and notes when live sync is disabled', async () => {
  const view = await render(<PrayerScreen />);
  const entry = parseIwkzLivePrayerPayload({
    date: '22.12', year: 2026, month: 12, day: 22,
    subuh: '6:12', terbit: '8:14', dzuhur: '12:19', ashr: '13:48', maghrib: '16:06', isya: '17:53',
    hijriahDate: 12, hijriahMonth: 'Rajab', hijriahYear: 1448,
  }, Date.now())!;
  const bootstrapNote = i18n.t('prayer.bootstrapDataNote');

  expect(view.getByText(bootstrapNote)).toBeTruthy();
  await act(async () => { useLivePrayerStore.getState().setLiveDay(entry); });
  for (const time of Object.values(entry.times)) {
    expect(view.getAllByText(time).length).toBeGreaterThan(0);
  }
  expect(view.getByTestId('hero-source-meta').props.children).toBe(i18n.t('prayer.sourceMeta', { tz: 'CET' }));
  expect(view.queryByText(bootstrapNote)).toBeNull();
  expect(view.getByText(/12 Rajab 1448/)).toBeTruthy();
  expect(within(view.getByTestId('islamic-moment-strip')).getByText('Besok Ayyamul Bidh · Hari ini (22/12)')).toBeTruthy();

  await act(async () => { useSettingsStore.getState().setHomeLiveSyncEnabled(false); });
  expect(view.getByText('06:07')).toBeTruthy();
  expect(view.queryByText('06:12')).toBeNull();
  expect(within(view.getByTestId('islamic-moment-strip')).getByText('Ayyamul Bidh · Hari ini (22/12)')).toBeTruthy();
  expect(view.getByTestId('hero-source-meta').props.children).toContain('sementara (bootstrap)');
  expect(view.getByText(bootstrapNote)).toBeTruthy();
});

it('does not highlight expired Subuh after Isya when tomorrow Subuh is next', async () => {
  jest.setSystemTime(new Date('2026-12-22T20:00:00Z'));
  const view = await render(<PrayerScreen />);
  expect(view.getByTestId('hero-prayer-name').props.children).toBe('Subuh');
  expect(view.getByText('Besok')).toBeTruthy();
  expect(StyleSheet.flatten(view.getByTestId('prayer-row-subuh').props.style).backgroundColor).not.toBe('#ECFDF5');
});

it('uses the provisional badge after Isya when only today is cached live', async () => {
  jest.setSystemTime(new Date('2026-12-22T19:00:00Z'));
  const entry = parseIwkzLivePrayerPayload({
    year: 2026, month: 12, day: 22,
    subuh: '6:12', terbit: '8:14', dzuhur: '12:19', ashr: '13:48', maghrib: '16:06', isya: '17:53',
  }, Date.now())!;
  useLivePrayerStore.getState().setLiveDay(entry);
  const view = await render(<PrayerScreen />);

  expect(view.getByText('06:12')).toBeTruthy();
  expect(view.queryByText(i18n.t('prayer.bootstrapDataNote'))).toBeNull();
  expect(view.getByTestId('hero-prayer-name').props.children).toBe('Subuh');
  expect(view.getByText('Besok')).toBeTruthy();
  expect(view.getByTestId('hero-source-meta').props.children).toContain('sementara (bootstrap)');
});

it('keeps the resolved schedule and Islamic moments stable during second ticks', async () => {
  const resolveDay = jest.spyOn(berlinPrayer, 'resolveIwkzBerlinDay');
  const resolveMoment = jest.spyOn(islamicMoments, 'resolveIslamicMoment');
  const view = await render(<PrayerScreen />);
  expect(resolveDay).toHaveBeenCalled();
  expect(resolveMoment).toHaveBeenCalled();
  resolveDay.mockClear();
  resolveMoment.mockClear();

  await act(async () => { jest.advanceTimersByTime(3_000); });

  expect(view.getByText('01:41:57')).toBeTruthy();
  expect(resolveDay).not.toHaveBeenCalled();
  expect(resolveMoment).not.toHaveBeenCalled();
});

it('uses every cached Hijri override when listing upcoming dates', async () => {
  jest.setSystemTime(new Date('2026-03-18T10:00:00Z'));
  for (const [day, hijriahDate] of [[19, 1], [20, 1]] as const) {
    const entry = parseIwkzLivePrayerPayload({
      year: 2026, month: 3, day,
      subuh: '5:00', terbit: '6:00', dzuhur: '12:00', ashr: '15:00', maghrib: '18:00', isya: '20:00',
      hijriahMonth: 'Syawal', hijriahDate, hijriahYear: 1447,
    }, Date.now())!;
    useLivePrayerStore.getState().setLiveDay(entry);
  }

  const view = await render(<PrayerScreen />);
  await fireEvent.press(within(view.getByTestId('islamic-moment-strip')).getByRole('button'));
  const list = within(view.getByTestId('islamic-moment-upcoming-list'));
  expect(list.getByText('1 Syawal 1447 · 19 Mar 2026')).toBeTruthy();
});

it('uses tomorrow CEST abbreviation for Subuh after 23:30 on spring-forward eve', async () => {
  jest.setSystemTime(new Date('2026-03-28T22:30:00Z'));
  const view = await render(<PrayerScreen />);
  expect(view.getByTestId('hero-prayer-name').props.children).toBe('Subuh');
  expect(view.getByText('04:49')).toBeTruthy();
  expect(view.getByTestId('hero-source-meta').props.children).toContain('CEST');
  expect(view.getByTestId('hero-source-meta').props.children).not.toContain('CET');
});

it('never offers adhan for Syuruq and stores the chosen mode', async () => {
  const view = await render(<PrayerScreen />);

  await fireEvent.press(view.getByTestId('alert-button-terbit'));
  expect(view.queryByText('Adzan')).toBeNull();
  expect(view.getByText('Standar')).toBeTruthy();
  expect(view.getByText('Mati')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('Tutup'));

  await fireEvent.press(view.getByTestId('alert-button-dzuhur'));
  expect(view.getByText('Adzan')).toBeTruthy();
  await fireEvent.press(view.getByText('Mati'));
  expect(useSettingsStore.getState().prayerAlerts.dzuhur).toBe('off');
  expect(view.queryByText('Adzan')).toBeNull();
});

it('renders German labels', async () => {
  const view = await render(<PrayerScreen />);
  await act(async () => {
    useSettingsStore.getState().setLocale('de');
    await i18n.changeLanguage('de');
  });
  expect(view.getAllByText('Fadschr').length).toBeGreaterThan(0);
  expect(view.getByText('Sonnenaufgang')).toBeTruthy();
  expect(view.getByText('Freitagsgebet Al-Falah')).toBeTruthy();
  expect(view.getByText('10 Min. vorher')).toBeTruthy();
  expect(view.getByText('Infaq & Zakat spenden')).toBeTruthy();
  expect(view.getByText('Gutes weitergeben über die Al-Falah-Moschee IWKZ Berlin')).toBeTruthy();
  expect(view.getByText('IWKZ-Portal')).toBeTruthy();
  expect(view.getByText('Veranstaltungen')).toBeTruthy();
  expect(view.getByText('Programme & Infos')).toBeTruthy();
});

it('warns when exact alarms are denied and opens the alarm settings', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const granted = await notifee.getNotificationSettings();
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({
    ...granted,
    android: { ...granted.android, alarm: AndroidNotificationSetting.DISABLED },
  });
  const view = await render(<PrayerScreen />);

  await waitFor(() => expect(view.getByTestId('exact-alarm-denied-banner')).toBeTruthy());
  await fireEvent.press(view.getByText('Buka Pengaturan Alarm'));
  expect(notifee.openAlarmPermissionSettings).toHaveBeenCalled();
});

it('requests notification permission on first activation and explains a denial in the sheet', async () => {
  const denied = {
    ...(await notifee.getNotificationSettings()),
    authorizationStatus: AuthorizationStatus.DENIED,
  };
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue(denied);
  jest.mocked(notifee.requestPermission).mockResolvedValue(denied);
  const view = await render(<PrayerScreen />);

  await fireEvent.press(view.getByTestId('alert-button-dzuhur'));
  await fireEvent.press(view.getByText('Standar'));
  await waitFor(() => expect(notifee.requestPermission).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(useNotificationStatusStore.getState().lastSyncAtMs).not.toBeNull());

  await fireEvent.press(view.getByTestId('alert-button-dzuhur'));
  const sheetNotice = view.getByTestId('alert-sheet-notif-denied');
  await fireEvent.press(within(sheetNotice).getByText('Buka Pengaturan'));
  expect(notifee.openNotificationSettings).toHaveBeenCalled();
});

it.each(['permission-denied', 'timeout'] as const)(
  'shows the GPS banner for %s and returns to IWKZ Berlin',
  async (status) => {
    useSettingsStore.getState().setLocationMode('auto');
    useSettingsStore.getState().setEffectivePrayerSource('adhan-fallback');
    useAutoGpsStore.setState({ status });
    const view = await render(<PrayerScreen />);

    expect(view.getByTestId('auto-gps-status-banner')).toBeTruthy();
    await fireEvent.press(view.getByText('Kembali ke IWKZ Berlin'));
    expect(useSettingsStore.getState().locationMode).toBe('berlin');
    expect(useSettingsStore.getState().effectivePrayerSource).toBe('iwkz-berlin');
    expect(useAutoGpsStore.getState().status).toBe('idle');
    expect(view.queryByTestId('auto-gps-status-banner')).toBeNull();
  },
);

it('offers a notification permission request on a fresh install with active alerts', async () => {
  const settings = await notifee.getNotificationSettings();
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({
    ...settings, authorizationStatus: AuthorizationStatus.NOT_DETERMINED,
  });
  const view = await render(<PrayerScreen />);

  const banner = await view.findByTestId('notif-permission-banner');
  expect(within(banner).getByText(/Notifikasi sholat belum aktif/)).toBeTruthy();
  await fireEvent.press(within(banner).getByText('Izinkan'));
  await waitFor(() => expect(notifee.requestPermission).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(useNotificationStatusStore.getState().lastSyncAtMs).not.toBeNull());
});

it('names the cached city when GPS permission is denied and the local schedule is available', async () => {
  const settings = useSettingsStore.getState();
  settings.setLocationMode('auto');
  settings.setEffectivePrayerSource('adhan-fallback');
  settings.setLastKnownLocation({ lat: 48.14, lon: 11.58, cityName: 'Munich', updatedAtMs: Date.now() });
  useAutoGpsStore.setState({ status: 'permission-denied' });

  const view = await render(<PrayerScreen />);

  const banner = within(view.getByTestId('auto-gps-status-banner'));
  expect(banner.getByText('Izin lokasi ditolak. Menggunakan lokasi terakhir: Munich.')).toBeTruthy();
  expect(banner.queryByText(/Menggunakan jadwal IWKZ Berlin/)).toBeNull();
});

it('shows the collapsed Ayyamul Bidh moment strip on 2026-12-22 and hides it when disabled', async () => {
  const view = await render(<PrayerScreen />);
  const strip = view.getByTestId('islamic-moment-strip');
  expect(within(strip).getByText('Ayyamul Bidh · Hari ini (22/12)')).toBeTruthy();
  expect(view.queryByTestId('islamic-moment-expanded-body')).toBeNull();

  await act(async () => {
    useSettingsStore.getState().setHomeMomentsBannerEnabled(false);
  });
  expect(view.queryByTestId('islamic-moment-strip')).toBeNull();
});

it('opens the static donation bar and IWKZ portal links externally', async () => {
  const view = await render(<PrayerScreen />);

  await fireEvent.press(view.getByTestId('home-donation-bar'));
  expect(Linking.openURL).toHaveBeenCalledWith('https://iwkz.de/donation');

  await fireEvent.press(view.getByTestId('portal-link-events'));
  expect(Linking.openURL).toHaveBeenCalledWith('https://iwkz.de/events-calendar');

  await fireEvent.press(view.getByTestId('portal-link-programs'));
  expect(Linking.openURL).toHaveBeenCalledWith('https://iwkz.de');
});

it.each([
  ['light', 'transparent', 0],
  ['dark', '#FFFFFF', 3],
] as const)('shows an accessible IWKZ emblem with %s theme contrast', async (theme, backgroundColor, padding) => {
  useSettingsStore.getState().setThemePreference(theme);
  const view = await render(<PrayerScreen />);
  const logo = view.getByRole('image', { name: 'IWKZ' });
  expect(StyleSheet.flatten(logo.props.style)).toMatchObject({ backgroundColor, padding, borderRadius: 10 });
  expect(view.getByTestId('home-iwkz-logo').props.resizeMode).toBe('contain');
});

it.each([
  ['id', 'Salurkan Infaq & Zakat', 'Tebar kebaikan bersama Masjid Al-Falah IWKZ Berlin'],
  ['en', 'Give Infaq & Zakat', 'Share goodness through Masjid Al-Falah IWKZ Berlin'],
] as const)('shows the %s Infaq and Zakat invitation', async (lng, title, subtitle) => {
  await i18n.changeLanguage(lng);
  const view = await render(<PrayerScreen />);
  expect(view.getByText(title)).toBeTruthy();
  expect(view.getByText(subtitle)).toBeTruthy();
});

it('expands the moment strip to the upcoming important dates', async () => {
  const view = await render(<PrayerScreen />);
  await fireEvent.press(within(view.getByTestId('islamic-moment-strip')).getByRole('button'));
  const list = within(view.getByTestId('islamic-moment-upcoming-list'));
  expect(list.getByText('Ramadan dalam 48 hari (08/02)')).toBeTruthy();
});
