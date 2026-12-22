import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type {
  QiblaHardwareSupport,
  QiblaSensorReading,
  QiblaSensorStartOptions,
} from './src/QiblaSensor.types';

type HeadingListener = (reading: QiblaSensorReading) => void;

interface NativeQiblaSensor {
  getHardwareSupportAsync(): Promise<QiblaHardwareSupport>;
  start(latitude: number, longitude: number, altitudeMeters: number): void;
  stop(): void;
  addListener(event: 'onHeadingUpdate', listener: HeadingListener): { remove(): void };
}

const nativeSensor = requireOptionalNativeModule<NativeQiblaSensor>('QiblaSensor');

export async function getHardwareSupportAsync(): Promise<QiblaHardwareSupport> {
  return nativeSensor?.getHardwareSupportAsync() ?? {
    supported: false,
    hasRotationVector: false,
    hasMagnetometer: false,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  };
}

export function startQiblaSensor(options: QiblaSensorStartOptions): void {
  nativeSensor?.start(options.latitude, options.longitude, options.altitudeMeters ?? 0);
}

export function stopQiblaSensor(): void {
  nativeSensor?.stop();
}

export function addQiblaHeadingListener(listener: HeadingListener): { remove(): void } {
  return nativeSensor?.addListener('onHeadingUpdate', listener) ?? { remove() {} };
}

export type * from './src/QiblaSensor.types';
