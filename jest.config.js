module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^lucide-react-native$':
      '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|lucide-react-native|nativewind|react-native-css-interop|react-native-reanimated|react-native-worklets|react-native-safe-area-context|react-native-screens|react-native-gesture-handler|react-native-svg|react-native-mmkv|react-native-nitro-modules|react-native-notify-kit|react-native-view-shot|expo-background-task|expo-task-manager|expo-location|expo-network|expo-sqlite|@shopify/flash-list|expo-modules-core|zustand|adhan)',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/.expo/', '/dist/', '/docs/', '\\.d\\.ts$'],
};
