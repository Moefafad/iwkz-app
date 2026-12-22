export enum AuthorizationStatus {
  NOT_DETERMINED = -1,
  DENIED = 0,
  AUTHORIZED = 1,
  PROVISIONAL = 2,
}

export enum AndroidNotificationSetting {
  NOT_SUPPORTED = -1,
  DISABLED = 0,
  ENABLED = 1,
}

export enum AndroidImportance {
  NONE = 0,
  MIN = 1,
  LOW = 2,
  DEFAULT = 3,
  HIGH = 4,
}

export enum AndroidVisibility {
  SECRET = -1,
  PRIVATE = 0,
  PUBLIC = 1,
}

export enum AndroidCategory {
  ALARM = 'alarm',
  CALL = 'call',
  EMAIL = 'email',
  ERROR = 'error',
  EVENT = 'event',
  MESSAGE = 'msg',
  NAVIGATION = 'navigation',
  PROGRESS = 'progress',
  PROMO = 'promo',
  RECOMMENDATION = 'recommendation',
  REMINDER = 'reminder',
  SERVICE = 'service',
  SOCIAL = 'social',
  STATUS = 'status',
  SYSTEM = 'sys',
  TRANSPORT = 'transport',
}

export enum TriggerType {
  TIMESTAMP = 0,
  INTERVAL = 1,
}

export enum RepeatFrequency {
  NONE = -1,
  HOURLY = 0,
  DAILY = 1,
  WEEKLY = 2,
  MONTHLY = 3,
}

export enum AlarmType {
  SET = 0,
  SET_AND_ALLOW_WHILE_IDLE = 1,
  SET_EXACT = 2,
  SET_EXACT_AND_ALLOW_WHILE_IDLE = 3,
  SET_ALARM_CLOCK = 4,
}

const defaultSettings = () => ({
  authorizationStatus: AuthorizationStatus.AUTHORIZED,
  android: {
    alarm: AndroidNotificationSetting.ENABLED,
    fullScreenIntent: AndroidNotificationSetting.ENABLED,
  },
  ios: {
    alert: 1,
    badge: 1,
    sound: 1,
    carPlay: 1,
    criticalAlert: 1,
    provisional: 1,
    lockScreen: 1,
    notificationCenter: 1,
    showPreviews: 1,
    inAppNotificationSettings: 1,
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
  },
  web: {},
});

const notifyKitMock = {
  SDK_VERSION: '10.11.0',
  AuthorizationStatus,
  AndroidNotificationSetting,
  AndroidImportance,
  AndroidVisibility,
  AndroidCategory,
  TriggerType,
  RepeatFrequency,
  AlarmType,
  createChannels: jest.fn(async () => {}),
  createChannel: jest.fn(async (channel: { id?: string }) => channel?.id ?? 'default'),
  getNotificationSettings: jest.fn(async () => defaultSettings()),
  requestPermission: jest.fn(async () => defaultSettings()),
  openNotificationSettings: jest.fn(async () => {}),
  openAlarmPermissionSettings: jest.fn(async () => {}),
  isBatteryOptimizationEnabled: jest.fn(async () => false),
  openBatteryOptimizationSettings: jest.fn(async () => {}),
  getPowerManagerInfo: jest.fn(async () => ({
    activity: null,
    manufacturer: 'test',
    model: 'test',
    version: '1',
  })),
  openPowerManagerSettings: jest.fn(async () => {}),
  getTriggerNotificationIds: jest.fn(async (): Promise<string[]> => []),
  cancelTriggerNotifications: jest.fn(async () => {}),
  cancelNotification: jest.fn(async () => {}),
  createTriggerNotification: jest.fn(async (notification: { id?: string }) => notification?.id ?? 'mock-trigger'),
  displayNotification: jest.fn(async (notification: { id?: string }) => notification?.id ?? 'mock-display'),
  onBackgroundEvent: jest.fn(() => {}),
  onForegroundEvent: jest.fn(() => jest.fn()),
};

export function __resetNotifyKitMock() {
  notifyKitMock.createChannels.mockReset().mockResolvedValue(undefined);
  notifyKitMock.createChannel.mockReset().mockImplementation(async (channel: { id?: string }) => channel?.id ?? 'default');
  notifyKitMock.getNotificationSettings.mockReset().mockImplementation(async () => defaultSettings());
  notifyKitMock.requestPermission.mockReset().mockImplementation(async () => defaultSettings());
  notifyKitMock.openNotificationSettings.mockReset().mockResolvedValue(undefined);
  notifyKitMock.openAlarmPermissionSettings.mockReset().mockResolvedValue(undefined);
  notifyKitMock.isBatteryOptimizationEnabled.mockReset().mockResolvedValue(false);
  notifyKitMock.openBatteryOptimizationSettings.mockReset().mockResolvedValue(undefined);
  notifyKitMock.getPowerManagerInfo.mockReset().mockResolvedValue({
    activity: null,
    manufacturer: 'test',
    model: 'test',
    version: '1',
  });
  notifyKitMock.openPowerManagerSettings.mockReset().mockResolvedValue(undefined);
  notifyKitMock.getTriggerNotificationIds.mockReset().mockResolvedValue([]);
  notifyKitMock.cancelTriggerNotifications.mockReset().mockResolvedValue(undefined);
  notifyKitMock.cancelNotification.mockReset().mockResolvedValue(undefined);
  notifyKitMock.createTriggerNotification
    .mockReset()
    .mockImplementation(async (notification: { id?: string }) => notification?.id ?? 'mock-trigger');
  notifyKitMock.displayNotification
    .mockReset()
    .mockImplementation(async (notification: { id?: string }) => notification?.id ?? 'mock-display');
  notifyKitMock.onBackgroundEvent.mockReset().mockImplementation(() => {});
  notifyKitMock.onForegroundEvent.mockReset().mockImplementation(() => jest.fn());
}

export default notifyKitMock;
