import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import {
  DEFAULT_PRAYER_ALERTS,
  sanitizePersistedSettings,
  useSettingsStore,
} from '@/features/settings/store';
import i18n from '@/shared/i18n';

import SettingsScreen from '../../../../app/settings';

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
  useSettingsStore.getState().resetSettings();
  await i18n.changeLanguage('id');
});

it('switches language and theme', async () => {
  const view = await render(<SettingsScreen />);
  await fireEvent.press(view.getByText('Deutsch'));
  expect(view.getByText('Einstellungen')).toBeTruthy();
  expect(view.getByText('Nur Arabisch')).toBeTruthy();
  expect(useSettingsStore.getState().locale).toBe('de');

  await fireEvent.press(view.getByText('Dunkel'));
  expect(useSettingsStore.getState().themePreference).toBe('dark');

  await fireEvent.press(view.getByLabelText('Zurück'));
  expect(mockBack).toHaveBeenCalled();
});

it('applies the XL Arabic preset to the preview', async () => {
  const view = await render(<SettingsScreen />);
  await fireEvent.press(view.getByText('XL'));
  const style = StyleSheet.flatten(view.getByTestId('arabic-preview-text').props.style);
  expect(style).toMatchObject({ fontSize: 38, lineHeight: 80, includeFontPadding: true, paddingVertical: 8 });
});

it('renders the Impressum, full Tanzil copyright, pressable tanzil.net link, and disables Auto GPS', async () => {
  const view = await render(<SettingsScreen />);
  expect(view.getByText('Indonesischer Weisheits- & Kulturzentrum e.V.')).toBeTruthy();
  expect(view.getByText(/Copyright \(C\) 2007-2026 Tanzil Project.*CC BY 3\.0/)).toBeTruthy();
  expect(view.getByText('tanzil.net')).toBeTruthy();

  const autoGpsBtn = view.getByRole('radio', { name: 'Otomatis GPS' });
  expect(autoGpsBtn.props.accessibilityState?.disabled).toBe(true);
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
