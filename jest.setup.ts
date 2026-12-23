/// <reference types="jest" />

import '@testing-library/react-native';

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [
    { languageCode: 'id', languageTag: 'id-ID', regionCode: 'ID' },
  ]),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('expo-linking', () => ({
  openURL: jest.fn(() => Promise.resolve()),
  canOpenURL: jest.fn(() => Promise.resolve(true)),
  openSettings: jest.fn(() => Promise.resolve()),
}));

jest.mock('expo-system-ui', () => ({
  setBackgroundColorAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock('expo-background-task', () => ({
  BackgroundTaskStatus: { Restricted: 1, Available: 2 },
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  getStatusAsync: jest.fn(async () => 2),
  registerTaskAsync: jest.fn(async () => {}),
  unregisterTaskAsync: jest.fn(async () => {}),
  triggerTaskWorkerForTestingAsync: jest.fn(async () => true),
  addExpirationListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
  isTaskDefined: jest.fn(() => false),
  isTaskRegisteredAsync: jest.fn(async () => false),
  unregisterTaskAsync: jest.fn(async () => {}),
  unregisterAllTasksAsync: jest.fn(async () => {}),
  getRegisteredTasksAsync: jest.fn(async () => []),
  isAvailableAsync: jest.fn(async () => true),
}));

jest.mock('expo-location', () => ({
  Accuracy: {
    Lowest: 1,
    Low: 2,
    Balanced: 3,
    High: 4,
    Highest: 5,
    BestForNavigation: 6,
  },
  PermissionStatus: {
    UNDETERMINED: 'undetermined',
    GRANTED: 'granted',
    DENIED: 'denied',
  },
  getForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    granted: true,
    canAskAgain: true,
    expires: 'never',
  })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    granted: true,
    canAskAgain: true,
    expires: 'never',
  })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: {
      latitude: 52.5256,
      longitude: 13.3563,
      altitude: null,
      accuracy: 25,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: Date.now(),
  })),
  getLastKnownPositionAsync: jest.fn(async () => null),
}));

jest.mock('expo-network', () => ({
  NetworkStateType: {
    NONE: 'NONE',
    UNKNOWN: 'UNKNOWN',
    CELLULAR: 'CELLULAR',
    WIFI: 'WIFI',
    OTHER: 'OTHER',
  },
  getNetworkStateAsync: jest.fn(async () => ({
    isConnected: true,
    isInternetReachable: true,
    type: 'WIFI',
  })),
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
  getStringAsync: jest.fn(async () => ''),
}));

// Keeps the pan callbacks reachable: tests call them from the detected view's
// `gesture` prop, since there is no native recogniser under Jest.
jest.mock('react-native-gesture-handler', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  const createPan = () => {
    const config: Record<string, unknown> = {};
    const handlers: Record<string, unknown> = {};
    const pan: Record<string, unknown> = { config, handlers };
    for (const name of ['runOnJS', 'enabled', 'activeOffsetX', 'failOffsetY']) {
      pan[name] = (value: unknown) => {
        config[name] = value;
        return pan;
      };
    }
    for (const name of ['onBegin', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']) {
      pan[name] = (callback: unknown) => {
        handlers[name] = callback;
        return pan;
      };
    }
    return pan;
  };
  return {
    __esModule: true,
    GestureHandlerRootView: View,
    GestureDetector: ({ children, gesture }: { children: unknown; gesture: unknown }) =>
      React.cloneElement(children, { gesture }),
    Gesture: { Pan: createPan },
  };
});

jest.mock('react-native-reanimated', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (initial: number) => {
      const valueRef = React.useRef(initial);
      const handleRef = React.useRef(null) as {
        current: {
          value: number;
          get: () => number;
          set: (next: number) => void;
        } | null;
      };
      if (!handleRef.current) {
        handleRef.current = {
          get value() {
            return valueRef.current;
          },
          set value(next: number) {
            valueRef.current = next;
          },
          get: () => valueRef.current,
          set: (next: number) => {
            valueRef.current = next;
          },
        };
      }
      return handleRef.current;
    },
    useAnimatedStyle: (style: () => object) => style(),
    useReducedMotion: jest.fn(() => false),
    withTiming: jest.fn((target: number) => target),
    Easing: {
      linear: (value: number) => value,
      out: (fn: (value: number) => number) => fn,
      quad: (value: number) => value,
    },
  };
});

jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/mock/sqlite',
  importDatabaseFromAssetAsync: jest.fn(async () => {}),
  openDatabaseAsync: jest.fn(async () => ({
    execAsync: jest.fn(async () => {}),
    getAllAsync: jest.fn(async () => []),
    getFirstAsync: jest.fn(async () => null),
    runAsync: jest.fn(async () => ({ changes: 0, lastInsertRowId: 0 })),
    closeAsync: jest.fn(async () => {}),
  })),
  deleteDatabaseAsync: jest.fn(async () => {}),
}));

// `mockCapture` is exported so tests can assert on and override the capture call.
jest.mock('react-native-view-shot', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  // Aliased: NativeWind's babel plugin rewrites `React.createElement` out of mock scope.
  const { createElement: h } = React;
  const mockCapture = jest.fn(async () => 'file:///tmp/iwkz-streak.png');
  const ViewShot = React.forwardRef(
    ({ children, ...props }: { children?: unknown }, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({ capture: mockCapture }));
      return h(View, props, children);
    },
  );
  ViewShot.displayName = 'ViewShot';
  return { __esModule: true, default: ViewShot, mockCapture };
});

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));

jest.mock('lottie-react-native', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createElement: h } = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return { __esModule: true, default: (props: object) => h(View, props) };
});
