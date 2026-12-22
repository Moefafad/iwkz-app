import {
  addQiblaHeadingListener,
  getHardwareSupportAsync,
  startQiblaSensor,
  stopQiblaSensor,
  type QiblaHardwareSupport,
  type QiblaSensorReading,
  type QiblaSensorStartOptions,
} from '../../../modules/qibla-sensor';

export interface QiblaSensorAdapter {
  getHardwareSupportAsync(): Promise<QiblaHardwareSupport>;
  start(options: QiblaSensorStartOptions): void;
  stop(): void;
  addHeadingListener(listener: (reading: QiblaSensorReading) => void): { remove(): void };
}

export const defaultQiblaSensorAdapter: QiblaSensorAdapter = {
  getHardwareSupportAsync,
  start: startQiblaSensor,
  stop: stopQiblaSensor,
  addHeadingListener: addQiblaHeadingListener,
};

export type { QiblaHardwareSupport, QiblaSensorReading, QiblaSensorStartOptions };
