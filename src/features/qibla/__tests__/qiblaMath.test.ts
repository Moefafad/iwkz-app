import { model } from 'geomagnetism';

import { MASJID_AL_FALAH_COORDS } from '@/features/prayer/locationPolicy';

import {
  applyDeclinationOnce,
  computeDistanceToKaabaKm,
  computeQiblaBearing,
  evaluateAlignmentHysteresis,
  formatBearing,
  formatDistanceKm,
  getDialCardinals,
  normalizeAngle,
  resolveTrueHeadingFromSample,
  shortestSignedAngleDiff,
  unwrapAngle,
} from '../math';

it('calculates the Berlin Qibla bearing and distance', () => {
  expect(Math.abs(computeQiblaBearing(MASJID_AL_FALAH_COORDS) - 136.62)).toBeLessThanOrEqual(0.05);
  expect(Math.abs(computeDistanceToKaabaKm(MASJID_AL_FALAH_COORDS) - 4133)).toBeLessThanOrEqual(5);
});

it('applies WMM2025 declination once and accepts north at zero degrees', () => {
  const { latitude, longitude } = MASJID_AL_FALAH_COORDS;
  const declination = model(new Date('2026-12-22T12:00:00Z')).point([latitude, longitude]).decl;
  expect(Math.abs(declination - 5.2)).toBeLessThanOrEqual(0.3);
  const sample = { magneticHeading: 0, trueHeading: null, declination, platform: 'android' } as const;

  expect(applyDeclinationOnce(0, declination)).toBeCloseTo(declination);
  expect(resolveTrueHeadingFromSample(sample)).toBeCloseTo(declination);
  expect(resolveTrueHeadingFromSample({ ...sample, trueHeading: declination })).toBeCloseTo(declination);
  expect(resolveTrueHeadingFromSample({ ...sample, magneticHeading: 355, trueHeading: 0 })).toBe(0);
  expect(resolveTrueHeadingFromSample({ ...sample, platform: 'ios', trueHeading: 0 })).toBe(0);
  expect(resolveTrueHeadingFromSample({ ...sample, platform: 'ios' })).toBeNull();
  expect(resolveTrueHeadingFromSample({ ...sample, declination: NaN })).toBeNull();
  expect(resolveTrueHeadingFromSample({ ...sample, magneticHeading: Infinity })).toBeNull();
  expect(applyDeclinationOnce(3, -5)).toBe(358);
});

it('wraps and unwraps angles in either direction across north', () => {
  expect(normalizeAngle(-0)).toBe(0);
  expect(normalizeAngle(-361)).toBe(359);
  expect(normalizeAngle(721)).toBe(1);
  expect(shortestSignedAngleDiff(359, 1)).toBe(2);
  expect(shortestSignedAngleDiff(1, 359)).toBe(-2);
  expect(shortestSignedAngleDiff(180, 0)).toBe(180);
  expect(shortestSignedAngleDiff(-0, 0)).toBe(0);
  expect(unwrapAngle(359, 1)).toBe(361);
  expect(unwrapAngle(1, 359)).toBe(-1);
  expect(unwrapAngle(719, 1)).toBe(721);
});

it.each([
  [3, true, true],
  [3.1, false, true],
  [4.9, false, true],
  [5, false, true],
  [5.1, false, false],
])('applies alignment hysteresis at %s degrees', (angle, enter, stay) => {
  expect(evaluateAlignmentHysteresis(angle, false)).toBe(enter);
  expect(evaluateAlignmentHysteresis(angle, true)).toBe(stay);
});

it.each([
  ['id', '136,6° SE', '4.133', { north: 'U', east: 'T', south: 'S', west: 'B' }],
  ['en', '136.6° SE', '4,133', { north: 'N', east: 'E', south: 'S', west: 'W' }],
  ['de', '136,6° SO', '4.133', { north: 'N', east: 'O', south: 'S', west: 'W' }],
] as const)('formats the bearing, distance, and cardinals for %s', (locale, bearing, distance, dial) => {
  expect(formatBearing(136.62287, locale)).toBe(bearing);
  expect(formatDistanceKm(4132.91608, locale)).toBe(distance);
  expect(getDialCardinals(locale)).toEqual(dial);
});
