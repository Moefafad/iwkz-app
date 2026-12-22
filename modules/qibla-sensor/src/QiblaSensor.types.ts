export type QiblaHardwareSupport = {
  supported: boolean;
  hasRotationVector: boolean;
  hasMagnetometer: boolean;
  platform: 'android' | 'ios';
};

export type QiblaSensorReading = {
  magneticHeading: number;
  trueHeading: number | null;
  declination: number | null;
  headingAccuracy: number | null;
  magAccuracy: number;
  magneticFieldStrengthUt: number | null;
  hasMagnetometerSample: boolean;
  tiltDegrees: number | null;
  timestampMs: number;
  platform: 'android' | 'ios';
};

export type QiblaSensorStartOptions = {
  latitude: number;
  longitude: number;
  altitudeMeters?: number;
};
