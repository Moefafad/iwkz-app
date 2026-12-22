import type { QiblaSensorReading } from '../../../modules/qibla-sensor';
import {
  ANDROID_MAX_FIELD_UT,
  ANDROID_MIN_FIELD_UT,
  ANDROID_MIN_MAG_ACCURACY,
  IOS_MAX_HEADING_ACCURACY_DEG,
  MAX_TILT_DEGREES,
  TILT_EXIT_THRESHOLD_DEG,
} from './constants';
import { resolveTrueHeadingFromSample } from './math';

export type QiblaState =
  | 'ERROR_NO_MAGNETOMETER'
  | 'NEEDS_PERMISSION'
  | 'LOCATION_OFF'
  | 'ACQUIRING_LOCATION'
  | 'CHECKING'
  | 'TILT_WARNING'
  | 'NEEDS_CALIBRATION'
  | 'LIVE_ALIGNED'
  | 'LIVE_TRACKING';

export type QiblaCalibrationReason = 'timeout' | 'low-accuracy' | 'interference' | null;

export interface QiblaStateInput {
  hardwareSupported: boolean | null;
  permissionGranted: boolean | null;
  locationServicesEnabled: boolean | null;
  hasLocationFix: boolean;
  reading: QiblaSensorReading | null;
  checkingTimedOut: boolean;
  isChecking?: boolean;
  isAligned: boolean;
  wasTilted?: boolean;
}

export function isMagneticFieldInRange(fieldUt: number | null): boolean {
  return typeof fieldUt === 'number' && Number.isFinite(fieldUt) &&
    fieldUt >= ANDROID_MIN_FIELD_UT && fieldUt <= ANDROID_MAX_FIELD_UT;
}

export function isReadingTilted(tiltDegrees: number | null, wasTilted?: boolean): boolean {
  if (typeof tiltDegrees !== 'number' || !Number.isFinite(tiltDegrees)) return false;
  return tiltDegrees > (wasTilted ? TILT_EXIT_THRESHOLD_DEG : MAX_TILT_DEGREES);
}

export function hasValidTilt(reading: QiblaSensorReading | null): boolean {
  return reading !== null && typeof reading.tiltDegrees === 'number' && Number.isFinite(reading.tiltDegrees);
}

export function isSensorReadingAccurate(reading: QiblaSensorReading | null): boolean {
  if (reading === null || !hasValidTilt(reading)) return false;

  if (reading.platform === 'android') {
    return reading.hasMagnetometerSample && Number.isFinite(reading.magAccuracy) &&
      reading.magAccuracy >= ANDROID_MIN_MAG_ACCURACY &&
      isMagneticFieldInRange(reading.magneticFieldStrengthUt) &&
      resolveTrueHeadingFromSample(reading) !== null;
  }

  return resolveTrueHeadingFromSample(reading) !== null &&
    typeof reading.headingAccuracy === 'number' && Number.isFinite(reading.headingAccuracy) &&
    reading.headingAccuracy >= 0 && reading.headingAccuracy <= IOS_MAX_HEADING_ACCURACY_DEG;
}

export function getCalibrationReason(
  reading: QiblaSensorReading | null,
  checkingTimedOut: boolean,
): QiblaCalibrationReason {
  if (!reading) return checkingTimedOut ? 'timeout' : null;
  if (isSensorReadingAccurate(reading)) return null;
  if (reading.platform === 'android' && reading.hasMagnetometerSample &&
    typeof reading.magneticFieldStrengthUt === 'number' && Number.isFinite(reading.magneticFieldStrengthUt) &&
    !isMagneticFieldInRange(reading.magneticFieldStrengthUt)) {
    return 'interference';
  }
  return 'low-accuracy';
}

/** An unresolved hardware probe shows CHECKING while the controller establishes availability. */
export function deriveQiblaState({
  hardwareSupported,
  permissionGranted,
  locationServicesEnabled,
  hasLocationFix,
  reading,
  checkingTimedOut,
  isChecking = true,
  isAligned,
  wasTilted,
}: QiblaStateInput): QiblaState {
  if (hardwareSupported === false) return 'ERROR_NO_MAGNETOMETER';
  if (hardwareSupported === null) return 'CHECKING';
  if (permissionGranted !== true) return 'NEEDS_PERMISSION';
  if (locationServicesEnabled !== true) return 'LOCATION_OFF';
  if (!hasLocationFix) return 'ACQUIRING_LOCATION';

  const accurate = isSensorReadingAccurate(reading);
  if (isChecking && !accurate && !checkingTimedOut) return 'CHECKING';
  if (reading && isReadingTilted(reading.tiltDegrees, wasTilted)) {
    return 'TILT_WARNING';
  }
  if (!accurate) return 'NEEDS_CALIBRATION';
  return isAligned ? 'LIVE_ALIGNED' : 'LIVE_TRACKING';
}
