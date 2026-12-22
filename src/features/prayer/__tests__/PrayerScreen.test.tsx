import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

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
  useSettingsStore.getState().resetSettings();
  await i18n.changeLanguage('id');
});

afterEach(() => {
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

it('does not highlight expired Subuh after Isya when tomorrow Subuh is next', async () => {
  jest.setSystemTime(new Date('2026-12-22T20:00:00Z'));
  const view = await render(<PrayerScreen />);
  expect(view.getByTestId('hero-prayer-name').props.children).toBe('Subuh');
  expect(view.getByText('Besok')).toBeTruthy();
  expect(StyleSheet.flatten(view.getByTestId('prayer-row-subuh').props.style).backgroundColor).not.toBe('#ECFDF5');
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
});
