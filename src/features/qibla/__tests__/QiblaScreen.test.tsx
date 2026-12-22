import { act, fireEvent, render } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';
import * as Reanimated from 'react-native-reanimated';
import { AccessibilityInfo, AppState, StyleSheet } from 'react-native';

import { MASJID_AL_FALAH_COORDS } from '@/features/prayer/locationPolicy';
import { useSettingsStore } from '@/features/settings/store';
import type { AppLocale } from '@/features/settings/types';
import i18n from '@/shared/i18n';

import QiblaScreen from '../../../../app/(tabs)/qibla';
import type { QiblaSensorAdapter } from '../sensorAdapter';
import { useQiblaController, type QiblaControllerResult, type QiblaLocationProvider } from '../useQiblaController';

// The first render transforms React Native lazily, which exceeds 5 s on a cold cache.
jest.setTimeout(30_000);

jest.mock('expo-router', () => ({ useIsFocused: jest.fn(() => true) }));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
// Font loading is native-only and not under test.
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('../useQiblaController', () => ({
  ...jest.requireActual('../useQiblaController'),
  useQiblaController: jest.fn(),
}));

const controllerMock = jest.mocked(useQiblaController);
const originalAppState = AppState.currentState;

function controller(overrides: Partial<QiblaControllerResult> = {}): QiblaControllerResult {
  return {
    state: 'LIVE_TRACKING',
    coords: MASJID_AL_FALAH_COORDS,
    calibrationReason: null,
    calibrationRetries: 0,
    showOnlineFallbackAfterRetries: false,
    bearingDeg: 136.6,
    distanceKm: 4133,
    headingDeg: 112.6,
    turnDeltaDeg: 24,
    tiltDegrees: 0,
    magAccuracy: 3,
    headingAccuracy: 5,
    magneticFieldStrengthUt: 50,
    cityName: 'Berlin',
    isInternetReachable: true,
    canAskAgain: true,
    locationTimedOut: false,
    browserError: false,
    isHighAccuracy: true,
    hardwareProbeError: false,
    subscribeHeading: jest.fn(() => ({ remove: jest.fn() })),
    retryHardwareProbe: jest.fn(),
    requestLocationPermission: jest.fn(async () => {}),
    openLocationSettingsAction: jest.fn(async () => {}),
    retryLocation: jest.fn(),
    retryCalibration: jest.fn(),
    recheckNetwork: jest.fn(async () => {}),
    openOnlineQiblaFinder: jest.fn(async () => true),
    clearBrowserError: jest.fn(),
    ...overrides,
  };
}

/** State without a location fix or sensor reading. */
function noFix(overrides: Partial<QiblaControllerResult>): QiblaControllerResult {
  return controller({
    coords: null,
    cityName: null,
    bearingDeg: null,
    distanceKm: null,
    headingDeg: null,
    turnDeltaDeg: null,
    tiltDegrees: null,
    isHighAccuracy: false,
    ...overrides,
  });
}

async function renderScreen(qibla: QiblaControllerResult) {
  controllerMock.mockReturnValue(qibla);
  return render(<QiblaScreen />);
}

function rotationOf(view: Awaited<ReturnType<typeof renderScreen>>, testID: string) {
  return StyleSheet.flatten(view.getByTestId(testID).props.style).transform;
}

async function useLocale(locale: AppLocale) {
  useSettingsStore.getState().setLocale(locale);
  await i18n.changeLanguage(locale);
}

const FINDER = 'Buka Google Qibla Finder (Online)';
const OFFLINE_NOTE = 'Memerlukan koneksi internet';

beforeEach(async () => {
  jest.clearAllMocks();
  useSettingsStore.getState().resetSettings();
  await useLocale('id');
});

afterEach(() => {
  AppState.currentState = originalAppState;
  jest.restoreAllMocks();
});

describe('states without a dial', () => {
  it('explains a missing magnetometer online and opens the online finder', async () => {
    const qibla = noFix({ state: 'ERROR_NO_MAGNETOMETER' });
    const view = await renderScreen(qibla);

    expect(view.getByText('Kiblat Tidak Dapat Ditemukan')).toBeTruthy();
    expect(view.getByText(i18n.t('qibla.states.noMagnetometerDescOnline'))).toBeTruthy();
    expect(view.getByText('Tidak tersedia')).toBeTruthy();
    expect(view.getByText('Online')).toBeTruthy();
    expect(view.queryByTestId('qibla-compass-dial')).toBeNull();
    expect(view.queryByLabelText('Buka panduan kalibrasi kompas')).toBeNull();
    expect(view.queryByText('Cek Ulang Jaringan')).toBeNull();
    expect(view.queryByText(OFFLINE_NOTE)).toBeNull();

    await fireEvent.press(view.getByRole('button', { name: FINDER }));
    expect(qibla.openOnlineQiblaFinder).toHaveBeenCalledTimes(1);
  });

  it('disables the finder offline, says why, and offers a network recheck', async () => {
    const qibla = noFix({ state: 'ERROR_NO_MAGNETOMETER', isInternetReachable: false });
    const view = await renderScreen(qibla);

    expect(view.getByText(i18n.t('qibla.states.noMagnetometerDescOffline'))).toBeTruthy();
    expect(view.getByText('Offline')).toBeTruthy();
    expect(view.getByText(OFFLINE_NOTE)).toBeTruthy();
    const finder = view.getByRole('button', { name: FINDER });
    expect(finder).toBeDisabled();
    await fireEvent.press(finder);
    expect(qibla.openOnlineQiblaFinder).not.toHaveBeenCalled();

    await fireEvent.press(view.getByRole('button', { name: 'Cek Ulang Jaringan' }));
    expect(qibla.recheckNetwork).toHaveBeenCalledTimes(1);
  });

  it('shows a dismissible notice when the browser cannot open', async () => {
    const qibla = noFix({ state: 'ERROR_NO_MAGNETOMETER', browserError: true });
    const view = await renderScreen(qibla);

    expect(view.getByText(i18n.t('qibla.actions.browserOpenError'))).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Tutup'));
    expect(qibla.clearBrowserError).toHaveBeenCalledTimes(1);
  });

  it('offers a retry only when the hardware probe itself failed', async () => {
    const qibla = noFix({ state: 'ERROR_NO_MAGNETOMETER', hardwareProbeError: true });
    const view = await renderScreen(qibla);

    await fireEvent.press(view.getByRole('button', { name: 'Coba Lagi' }));
    expect(qibla.retryHardwareProbe).toHaveBeenCalledTimes(1);

    controllerMock.mockReturnValue(noFix({ state: 'ERROR_NO_MAGNETOMETER' }));
    await view.rerender(<QiblaScreen />);
    expect(view.queryByRole('button', { name: 'Coba Lagi' })).toBeNull();
  });

  it.each(['NEEDS_PERMISSION', 'ACQUIRING_LOCATION'] as const)(
    'hides calibration without a location fix (%s)',
    async (state) => {
      const view = await renderScreen(noFix({ state }));
      expect(view.queryByLabelText('Buka panduan kalibrasi kompas')).toBeNull();
    },
  );

  it.each([
    [true, 'Izinkan Lokasi'],
    [false, 'Buka Pengaturan Izin'],
  ])('asks for location permission (canAskAgain=%s)', async (canAskAgain, cta) => {
    const qibla = noFix({ state: 'NEEDS_PERMISSION', canAskAgain });
    const view = await renderScreen(qibla);

    expect(view.getByText('Izin Lokasi Dibutuhkan')).toBeTruthy();
    expect(view.getByText('Izin Lokasi (True North)')).toBeTruthy();
    expect(view.getByRole('button', { name: FINDER })).toBeTruthy();
    expect(view.queryByTestId('qibla-compass-dial')).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: cta }));
    expect(qibla.requestLocationPermission).toHaveBeenCalledTimes(1);
  });

  it('hides the online finder on the permission screen while offline', async () => {
    const view = await renderScreen(noFix({ state: 'NEEDS_PERMISSION', isInternetReachable: false }));
    expect(view.queryByText(FINDER)).toBeNull();
  });

  it('offers to enable location services', async () => {
    const qibla = noFix({ state: 'LOCATION_OFF' });
    const view = await renderScreen(qibla);

    expect(view.getByText('GPS / Lokasi Nonaktif')).toBeTruthy();
    expect(view.getByRole('button', { name: FINDER })).toBeTruthy();
    expect(view.queryByTestId('qibla-compass-dial')).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: 'Aktifkan Lokasi' }));
    expect(qibla.openLocationSettingsAction).toHaveBeenCalledTimes(1);
  });

  it('shows a spinner while acquiring the location', async () => {
    const view = await renderScreen(noFix({ state: 'ACQUIRING_LOCATION' }));

    expect(view.getByTestId('qibla-loading')).toBeTruthy();
    expect(view.getByText('Menentukan Posisi Akurat...')).toBeTruthy();
    expect(view.queryByText('Coba Lagi')).toBeNull();
    expect(view.queryByText(FINDER)).toBeNull();
    expect(view.queryByTestId('qibla-compass-dial')).toBeNull();
  });

  it('offers a retry after the location times out', async () => {
    const qibla = noFix({ state: 'ACQUIRING_LOCATION', locationTimedOut: true });
    const view = await renderScreen(qibla);

    expect(view.queryByTestId('qibla-loading')).toBeNull();
    expect(view.getByText(i18n.t('qibla.states.acquiringLocationTimeoutDesc'))).toBeTruthy();
    expect(view.getByRole('button', { name: FINDER })).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'Coba Lagi' }));
    expect(qibla.retryLocation).toHaveBeenCalledTimes(1);
  });

  it('shows no dial and no accuracy badge while checking the sensor', async () => {
    const view = await renderScreen(controller({ state: 'CHECKING' }));

    expect(view.getByText('Memeriksa Sensor Kompas...')).toBeTruthy();
    expect(view.getByTestId('qibla-loading')).toBeTruthy();
    expect(view.getByText('Berlin')).toBeTruthy();
    expect(view.queryByText('True North · Tinggi')).toBeNull();
    expect(view.queryByTestId('qibla-compass-dial')).toBeNull();
    expect(view.queryByTestId('qibla-aligned-pill')).toBeNull();
  });
});

describe('dial states', () => {
  it.each([
    [24, 'Putar ke kanan 24°', 'Putar ke kanan 24 derajat menuju bearing 136,6° SE'],
    [-12.4, 'Putar ke kiri 12°', 'Putar ke kiri 12 derajat menuju bearing 136,6° SE'],
  ])('guides the turn for delta %s', async (turnDeltaDeg, pill, dialLabel) => {
    const view = await renderScreen(controller({ turnDeltaDeg }));

    expect(view.getByText(pill)).toBeTruthy();
    expect(view.getByLabelText(dialLabel)).toBe(view.getByTestId('qibla-compass-dial'));
    expect(view.getByText('True North · Tinggi')).toBeTruthy();
    expect(view.getByText('Berlin')).toBeTruthy();
    expect(view.getByText('Bearing Kiblat: 136,6° SE')).toBeTruthy();
    expect(view.getByText("4.133 km ke Ka'bah")).toBeTruthy();
    expect(view.getByText('Ponsel mendatar · Akurasi tinggi')).toBeTruthy();
    expect(view.getByText(i18n.t('qibla.footerInfo'))).toBeTruthy();
    expect(view.queryByText(i18n.t('qibla.subtitle'))).toBeNull();
    expect(view.queryByTestId('qibla-aligned-ring')).toBeNull();
  });

  it('confirms alignment with the pill, ring, and medium accuracy copy', async () => {
    const view = await renderScreen(controller({ state: 'LIVE_ALIGNED', turnDeltaDeg: 1, isHighAccuracy: false }));

    expect(view.getByTestId('qibla-aligned-pill')).toBeTruthy();
    expect(view.getByText('Arah Kiblat Tepat')).toBeTruthy();
    expect(view.getByTestId('qibla-aligned-ring')).toBeTruthy();
    expect(view.getByLabelText('Kompas Kiblat sejajar menuju bearing 136,6° SE')).toBeTruthy();
    expect(view.getByText('True North · Sedang')).toBeTruthy();
    expect(view.getByText('Ponsel mendatar · Akurasi sedang')).toBeTruthy();
  });

  it('anchors the Kaaba marker on the dial at the Qibla bearing', async () => {
    const view = await renderScreen(controller());
    const [cos = 0, sin = 0] = view.getByTestId('qibla-kaaba-marker').props.matrix as number[];
    expect((Math.atan2(sin, cos) * 180) / Math.PI).toBeCloseTo(136.6);
  });

  it('dims the dial and warns when the phone is tilted', async () => {
    const view = await renderScreen(controller({ state: 'TILT_WARNING', tiltDegrees: 40, turnDeltaDeg: 0 }));

    expect(view.getByTestId('qibla-tilt-banner')).toBeTruthy();
    expect(view.getByText('Letakkan ponsel mendatar untuk akurasi kompas.')).toBeTruthy();
    expect(view.getByText('Ponsel terlalu miring')).toBeTruthy();
    expect(StyleSheet.flatten(view.getByTestId('qibla-dial-layer').props.style).opacity).toBe(0.45);
    expect(view.getByLabelText('Kompas Kiblat tidak aktif sementara. Bearing target 136,6° SE')).toBeTruthy();
    expect(view.queryByTestId('qibla-aligned-ring')).toBeNull();
    expect(view.queryByTestId('qibla-aligned-pill')).toBeNull();
    expect(view.queryByText(i18n.t('qibla.footerInfo'))).toBeNull();
    expect(view.queryByText('True North · Tinggi')).toBeNull();
  });

  it('keeps the calibration guidance but draws no dial without a heading', async () => {
    const qibla = controller({
      state: 'NEEDS_CALIBRATION',
      calibrationReason: 'timeout',
      isHighAccuracy: false,
      headingDeg: null,
      turnDeltaDeg: null,
    });
    const view = await renderScreen(qibla);

    expect(view.queryByTestId('qibla-compass-dial')).toBeNull();
    expect(view.queryByTestId('qibla-kaaba-marker')).toBeNull();
    expect(view.getByTestId('qibla-calibration-banner')).toBeTruthy();
    expect(view.getByText(i18n.t('qibla.states.needsCalibrationTimeoutBanner'))).toBeTruthy();
    expect(view.getByText('Bearing Kiblat: 136,6° SE')).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'Cek Lagi' }));
    expect(qibla.retryCalibration).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByRole('button', { name: FINDER }));
    expect(qibla.openOnlineQiblaFinder).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['interference', 'needsCalibrationInterferenceBanner'],
    ['low-accuracy', 'needsCalibrationBanner'],
  ] as const)('explains a %s calibration problem and rechecks', async (calibrationReason, key) => {
    const qibla = controller({ state: 'NEEDS_CALIBRATION', calibrationReason, isHighAccuracy: false });
    const view = await renderScreen(qibla);

    expect(view.getByTestId('qibla-calibration-banner')).toBeTruthy();
    expect(view.getByText(i18n.t(`qibla.states.${key}`))).toBeTruthy();
    expect(view.getByText('Perlu kalibrasi kompas')).toBeTruthy();
    expect(view.queryByText(i18n.t('qibla.states.needsCalibrationRetryExhaustedNote'))).toBeNull();
    expect(StyleSheet.flatten(view.getByTestId('qibla-dial-layer').props.style).opacity).toBe(0.45);
    await fireEvent.press(view.getByRole('button', { name: 'Cek Lagi' }));
    expect(qibla.retryCalibration).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByRole('button', { name: FINDER }));
    expect(qibla.openOnlineQiblaFinder).toHaveBeenCalledTimes(1);
  });

  it('notes exhausted retries and disables the finder offline during calibration', async () => {
    const view = await renderScreen(controller({
      state: 'NEEDS_CALIBRATION',
      calibrationReason: 'low-accuracy',
      showOnlineFallbackAfterRetries: true,
      isInternetReachable: false,
    }));

    expect(view.getByText(i18n.t('qibla.states.needsCalibrationRetryExhaustedNote'))).toBeTruthy();
    expect(view.getByRole('button', { name: FINDER })).toBeDisabled();
    expect(view.getByText(OFFLINE_NOTE)).toBeTruthy();
  });

  it('shows the browser notice alongside the dial', async () => {
    const view = await renderScreen(controller({ browserError: true }));
    expect(view.getByText(i18n.t('qibla.actions.browserOpenError'))).toBeTruthy();
  });

  it.each([
    [112.6, '-112.6deg', '112.6deg'],
    [136.6, '-136.6deg', '136.6deg'],
  ])('mounts at heading %s without sweeping and keeps emblems upright', async (headingDeg, dial, upright) => {
    const view = await renderScreen(controller({ headingDeg }));

    expect(rotationOf(view, 'qibla-dial-layer')).toEqual([{ rotate: dial }]);
    for (const testID of ['north', 'east', 'south', 'west'].map((key) => `qibla-cardinal-${key}`)) {
      expect(rotationOf(view, testID)).toEqual([{ rotate: upright }]);
    }
    expect(rotationOf(view, 'qibla-kaaba-emblem')).toEqual([{ rotate: upright }]);
  });

  it('turns the dial the short way across north and treats a zero heading as valid', async () => {
    const withTiming = jest.spyOn(Reanimated, 'withTiming');
    const view = await renderScreen(controller({ headingDeg: 359 }));

    controllerMock.mockReturnValue(controller({ headingDeg: 1 }));
    await view.rerender(<QiblaScreen />);
    expect(withTiming).toHaveBeenLastCalledWith(-361, { duration: 90 });

    controllerMock.mockReturnValue(controller({ headingDeg: 0 }));
    await view.rerender(<QiblaScreen />);
    expect(withTiming).toHaveBeenLastCalledWith(-360, { duration: 90 });
  });

  it('follows the heading stream without a screen re-render and unsubscribes', async () => {
    const remove = jest.fn();
    let listener: (headingDeg: number | null) => void = () => {};
    const subscribeHeading = jest.fn((next: typeof listener) => {
      listener = next;
      return { remove };
    });
    const withTiming = jest.spyOn(Reanimated, 'withTiming');
    const view = await renderScreen(controller({ headingDeg: 359, subscribeHeading }));
    const renders = controllerMock.mock.calls.length;

    await act(async () => listener(1));
    expect(withTiming).toHaveBeenLastCalledWith(-361, { duration: 90 });
    await act(async () => listener(null));
    expect(controllerMock.mock.calls.length).toBe(renders);

    await view.unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('does not animate the dial with reduced motion', async () => {
    jest.mocked(Reanimated.useReducedMotion).mockReturnValue(true);
    const withTiming = jest.spyOn(Reanimated, 'withTiming');
    await renderScreen(controller());
    expect(withTiming).not.toHaveBeenCalled();
    jest.mocked(Reanimated.useReducedMotion).mockReturnValue(false);
  });
});

describe('calibration sheet', () => {
  const openSheet = async (qibla: QiblaControllerResult) => {
    const view = await renderScreen(qibla);
    expect(view.queryByText('Kalibrasi Kompas')).toBeNull();
    await fireEvent.press(view.getByLabelText('Buka panduan kalibrasi kompas'));
    return view;
  };

  it('lists the three steps, rechecks, and closes', async () => {
    const qibla = controller();
    const view = await openSheet(qibla);

    expect(view.getByText('Kalibrasi Kompas')).toBeTruthy();
    for (const step of ['step1', 'step2', 'step3'] as const) {
      expect(view.getByText(i18n.t(`qibla.calibrationSheet.${step}`))).toBeTruthy();
    }
    await fireEvent.press(view.getByRole('button', { name: FINDER }));
    expect(qibla.openOnlineQiblaFinder).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByRole('button', { name: 'Cek Lagi' }));
    expect(qibla.retryCalibration).toHaveBeenCalledTimes(1);
    expect(view.queryByText('Kalibrasi Kompas')).toBeNull();
  });

  it('silences controller announcements while open', async () => {
    await openSheet(controller());
    expect(controllerMock).toHaveBeenLastCalledWith({ suppressAnnouncements: true });
  });

  it('disables the finder offline and explains why', async () => {
    const view = await openSheet(controller({ isInternetReachable: false }));

    expect(view.getByRole('button', { name: FINDER })).toBeDisabled();
    expect(view.getByText(OFFLINE_NOTE)).toBeTruthy();
  });
});

it('renders German formatting, labels, and dial cardinals', async () => {
  await useLocale('de');
  const view = await renderScreen(controller());

  expect(view.getByText('Qibla-Peilung: 136,6° SO')).toBeTruthy();
  expect(view.getByText('4.133 km zur Kaaba')).toBeTruthy();
  expect(view.getByText('Kalibrieren')).toBeTruthy();
  expect(view.getByText('Geografisch Nord · Hoch')).toBeTruthy();
  for (const [key, letter] of [['north', 'N'], ['east', 'O'], ['south', 'S'], ['west', 'W']]) {
    expect(view.getByTestId(`qibla-cardinal-${key}`)).toHaveTextContent(letter!);
  }
});

it('stops the real sensor session on tab blur and app background', async () => {
  const actual = jest.requireActual<typeof import('../useQiblaController')>('../useQiblaController');
  const sensorAdapter: QiblaSensorAdapter = {
    getHardwareSupportAsync: jest.fn(async () => ({
      supported: true, hasRotationVector: true, hasMagnetometer: true, platform: 'android' as const,
    })),
    start: jest.fn(),
    stop: jest.fn(),
    addHeadingListener: jest.fn(() => ({ remove: jest.fn() })),
  };
  const locationProvider: QiblaLocationProvider = {
    getForegroundPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
    requestForegroundPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
    hasServicesEnabledAsync: async () => true,
    getLastKnownPositionAsync: async () => null,
    getCurrentPositionAsync: async () => ({ coords: MASJID_AL_FALAH_COORDS, timestamp: Date.now() }),
  };
  jest.useFakeTimers();
  AppState.currentState = 'active';
  const appState = jest.spyOn(AppState, 'addEventListener');
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  controllerMock.mockImplementation(() => actual.useQiblaController({ sensorAdapter, locationProvider }));

  const view = await render(<QiblaScreen />);
  expect(sensorAdapter.start).toHaveBeenCalledTimes(1);

  jest.mocked(useIsFocused).mockReturnValue(false);
  await view.rerender(<QiblaScreen />);
  expect(sensorAdapter.stop).toHaveBeenCalledTimes(1);

  jest.mocked(useIsFocused).mockReturnValue(true);
  await view.rerender(<QiblaScreen />);
  const change = appState.mock.calls.find(([event]) => event === 'change')?.[1];
  await act(async () => { change?.('background'); });
  expect(sensorAdapter.stop).toHaveBeenCalledTimes(2);

  await view.unmount();
  jest.useRealTimers();
});
