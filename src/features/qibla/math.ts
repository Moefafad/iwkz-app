import { haversineDistanceKm, type Coordinates } from '@/features/prayer/locationPolicy';
import type { AppLocale } from '@/features/settings/types';

import type { QiblaSensorReading } from '../../../modules/qibla-sensor';
import { ALIGN_ENTER_THRESHOLD_DEG, ALIGN_EXIT_THRESHOLD_DEG, KAABA_COORDS } from './constants';

export function normalizeAngle(deg: number): number {
  const remainder = deg % 360;
  return remainder < 0 ? (remainder + 360) % 360 : remainder === 0 ? 0 : remainder;
}

export function shortestSignedAngleDiff(fromDeg: number, toDeg: number): number {
  const difference = normalizeAngle(normalizeAngle(toDeg) - normalizeAngle(fromDeg));
  return difference > 180 ? difference - 360 : difference;
}

export function unwrapAngle(previousUnwrappedDeg: number, nextNormalizedDeg: number): number {
  return previousUnwrappedDeg + shortestSignedAngleDiff(previousUnwrappedDeg, nextNormalizedDeg);
}

export function computeQiblaBearing(origin: Coordinates): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitude = radians(origin.latitude);
  const targetLatitude = radians(KAABA_COORDS.latitude);
  const longitudeDelta = radians(KAABA_COORDS.longitude - origin.longitude);
  const east = Math.sin(longitudeDelta) * Math.cos(targetLatitude);
  const north = Math.cos(latitude) * Math.sin(targetLatitude) -
    Math.sin(latitude) * Math.cos(targetLatitude) * Math.cos(longitudeDelta);
  return normalizeAngle(Math.atan2(east, north) * 180 / Math.PI);
}

export function computeDistanceToKaabaKm(origin: Coordinates): number {
  return haversineDistanceKm(origin, KAABA_COORDS);
}

export function applyDeclinationOnce(magneticHeadingDeg: number, declinationDeg: number): number {
  return normalizeAngle(normalizeAngle(magneticHeadingDeg) + normalizeAngle(declinationDeg));
}

export function resolveTrueHeadingFromSample(
  sample: Pick<QiblaSensorReading, 'magneticHeading' | 'trueHeading' | 'declination' | 'platform'>,
): number | null {
  const { trueHeading, magneticHeading, declination, platform } = sample;
  if (typeof trueHeading === 'number' && Number.isFinite(trueHeading) && trueHeading >= 0) {
    return normalizeAngle(trueHeading);
  }
  if (platform === 'android' && Number.isFinite(magneticHeading) &&
    typeof declination === 'number' && Number.isFinite(declination)) {
    return applyDeclinationOnce(magneticHeading, declination);
  }
  return null;
}

export function evaluateAlignmentHysteresis(absDiffDeg: number, wasAligned: boolean): boolean {
  return absDiffDeg <= (wasAligned ? ALIGN_EXIT_THRESHOLD_DEG : ALIGN_ENTER_THRESHOLD_DEG);
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const GERMAN_CARDINALS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];

export function getCardinalLabel(bearingDeg: number, locale: AppLocale): string {
  const cardinals = locale === 'de' ? GERMAN_CARDINALS : CARDINALS;
  return cardinals[Math.round(normalizeAngle(bearingDeg) / 45) % cardinals.length] ?? '';
}

export function formatBearing(bearingDeg: number, locale: AppLocale): string {
  const rounded = normalizeAngle(Math.round(normalizeAngle(bearingDeg) * 10) / 10);
  const formatted = rounded.toFixed(1);
  const degrees = locale === 'en' ? formatted : formatted.replace('.', ',');
  return `${degrees}° ${getCardinalLabel(bearingDeg, locale)}`;
}

export function formatDistanceKm(distanceKm: number, locale: AppLocale): string {
  return Math.round(distanceKm).toString().replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'en' ? ',' : '.');
}

const DIAL_CARDINALS = {
  id: { north: 'U', east: 'T', south: 'S', west: 'B' },
  en: { north: 'N', east: 'E', south: 'S', west: 'W' },
  de: { north: 'N', east: 'O', south: 'S', west: 'W' },
} as const;

export function getDialCardinals(locale: AppLocale): { north: string; east: string; south: string; west: string } {
  return DIAL_CARDINALS[locale];
}
