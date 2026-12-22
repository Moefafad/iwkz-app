import type { QiblaSensorReading } from '../sensorAdapter';
import {
  deriveQiblaState,
  getCalibrationReason,
  hasValidTilt,
  isMagneticFieldInRange,
  isReadingTilted,
  isSensorReadingAccurate,
  type QiblaState,
  type QiblaStateInput,
} from '../stateMachine';

const androidReading: QiblaSensorReading = {
  platform: 'android',
  magneticHeading: 0,
  trueHeading: null,
  declination: 5.2,
  headingAccuracy: null,
  magAccuracy: 3,
  magneticFieldStrengthUt: 50,
  hasMagnetometerSample: true,
  tiltDegrees: 0,
  timestampMs: 0,
};

const iosReading: QiblaSensorReading = {
  ...androidReading,
  platform: 'ios',
  trueHeading: 0,
  headingAccuracy: 5,
  magneticFieldStrengthUt: null,
};

const allReady: QiblaStateInput = {
  hardwareSupported: true,
  permissionGranted: true,
  locationServicesEnabled: true,
  hasLocationFix: true,
  reading: androidReading,
  checkingTimedOut: false,
  isAligned: false,
};

const tiltedLowAccuracy = { ...androidReading, tiltDegrees: 25.1, magAccuracy: 1 };

const states: [QiblaState, Partial<QiblaStateInput>][] = [
  ['ERROR_NO_MAGNETOMETER', { hardwareSupported: false, permissionGranted: false, locationServicesEnabled: false, hasLocationFix: false }],
  ['NEEDS_PERMISSION', { permissionGranted: false, locationServicesEnabled: false, hasLocationFix: false }],
  ['LOCATION_OFF', { locationServicesEnabled: false, hasLocationFix: false }],
  ['ACQUIRING_LOCATION', { hasLocationFix: false }],
  ['CHECKING', { reading: tiltedLowAccuracy }],
  ['TILT_WARNING', { reading: tiltedLowAccuracy, checkingTimedOut: true }],
  ['NEEDS_CALIBRATION', { reading: null, checkingTimedOut: true }],
  ['LIVE_ALIGNED', { isAligned: true }],
  ['LIVE_TRACKING', {}],
];

it.each(states)('derives %s with the specified state priority', (expected, overrides) => {
  expect(deriveQiblaState({ ...allReady, ...overrides })).toBe(expected);
});

it('shows checking while the hardware probe is pending', () => {
  expect(deriveQiblaState({ ...allReady, hardwareSupported: null, permissionGranted: null })).toBe('CHECKING');
});

it('exits checking early for accurate readings and detects degraded readings after checking', () => {
  expect(deriveQiblaState(allReady)).toBe('LIVE_TRACKING');
  expect(deriveQiblaState({ ...allReady, reading: { ...androidReading, tiltDegrees: 25 } })).toBe('LIVE_TRACKING');
  expect(deriveQiblaState({ ...allReady, reading: { ...androidReading, tiltDegrees: 25.1 } })).toBe('TILT_WARNING');
  expect(deriveQiblaState({ ...allReady, isChecking: false, reading: tiltedLowAccuracy })).toBe('TILT_WARNING');
  expect(deriveQiblaState({ ...allReady, isChecking: false, reading: { ...androidReading, magAccuracy: 1 } })).toBe('NEEDS_CALIBRATION');
});

it.each([[0, false], [1, false], [2, true], [3, true]])('evaluates Android accuracy level %s', (magAccuracy, expected) => {
  expect(isSensorReadingAccurate({ ...androidReading, magAccuracy })).toBe(expected);
});

it.each([[24.9, false], [25, true], [50, true], [75, true], [75.1, false], [NaN, false], [null, false]])(
  'evaluates magnetic field strength %s',
  (field, expected) => {
    expect(isMagneticFieldInRange(field)).toBe(expected);
    expect(isSensorReadingAccurate({ ...androidReading, magneticFieldStrengthUt: field })).toBe(expected);
  },
);

it('requires a magnetometer sample and true heading on Android', () => {
  expect(isSensorReadingAccurate({ ...androidReading, hasMagnetometerSample: false })).toBe(false);
  expect(isSensorReadingAccurate({ ...androidReading, declination: null })).toBe(false);
});

it.each([[null, false], [-1, false], [0, true], [Infinity, false]])('evaluates iOS true heading %s', (trueHeading, expected) => {
  expect(isSensorReadingAccurate({ ...iosReading, trueHeading })).toBe(expected);
});

it.each([[-1, false], [0, true], [15, true], [15.1, false], [NaN, false]])('evaluates iOS heading accuracy %s', (headingAccuracy, expected) => {
  expect(isSensorReadingAccurate({ ...iosReading, headingAccuracy })).toBe(expected);
});

it('distinguishes timeouts, interference, and low-accuracy readings', () => {
  expect(getCalibrationReason(null, false)).toBeNull();
  expect(getCalibrationReason(null, true)).toBe('timeout');
  expect(getCalibrationReason({ ...androidReading, magneticFieldStrengthUt: 75.1 }, true)).toBe('interference');
  expect(getCalibrationReason({ ...iosReading, headingAccuracy: 16 }, true)).toBe('low-accuracy');
  expect(getCalibrationReason(androidReading, true)).toBeNull();
});

it('uses separate tilt thresholds for entering and exiting the warning', () => {
  expect(isReadingTilted(25.1)).toBe(true);
  expect(isReadingTilted(24)).toBe(false);
  expect(isReadingTilted(24, true)).toBe(true);
  expect(isReadingTilted(23, true)).toBe(false);

  const deriveForTilt = (tiltDegrees: number, wasTilted: boolean) => deriveQiblaState({
    ...allReady, reading: { ...androidReading, tiltDegrees }, wasTilted,
  });
  expect(deriveForTilt(25.1, false)).toBe('TILT_WARNING');
  expect(deriveForTilt(24, true)).toBe('TILT_WARNING');
  expect(deriveForTilt(23, true)).toBe('LIVE_TRACKING');
});

it.each([null, NaN])('fails closed when tilt is %s', (tiltDegrees) => {
  for (const sample of [androidReading, iosReading]) {
    const reading = { ...sample, tiltDegrees };
    expect(hasValidTilt(reading)).toBe(false);
    expect(isReadingTilted(tiltDegrees, true)).toBe(false);
    expect(isSensorReadingAccurate(reading)).toBe(false);
    expect(deriveQiblaState({ ...allReady, reading, isAligned: true })).toBe('CHECKING');
    expect(deriveQiblaState({ ...allReady, reading, isAligned: true, isChecking: false })).toBe('NEEDS_CALIBRATION');
  }
});
