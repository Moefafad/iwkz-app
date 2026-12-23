/// <reference types="expo/types" />
import '../global.css';
// Importing the instance also initialises i18n before any screen renders.
import i18n from '@/shared/i18n';

import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useColorScheme } from 'nativewind';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useIwkzLivePrayerSync } from '@/features/prayer/iwkzPrayerApi';
import { usePrayerRuntimeSync } from '@/features/prayer/usePrayerRuntimeSync';
import { useQuranReminderSync } from '@/features/quran/quranReminderController';
import { useSettingsStore } from '@/features/settings/store';
import { useAppTheme } from '@/shared/components';
import { FONT_ASSETS } from '@/shared/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
// Headless launches need both registered before any component mounts.
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const locale = useSettingsStore((s) => s.locale);
  const themePreference = useSettingsStore((s) => s.themePreference);
  const { scheme, tokens } = useAppTheme();
  const { setColorScheme } = useColorScheme();
  const ready = fontsLoaded || Boolean(fontError);
  usePrayerRuntimeSync();
  useIwkzLivePrayerSync();
  useQuranReminderSync();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  useEffect(() => {
    if (i18n.language !== locale) void i18n.changeLanguage(locale);
  }, [locale]);

  // Pass the preference, not the resolved value: 'system' must keep following the OS.
  useEffect(() => {
    setColorScheme(themePreference);
  }, [themePreference, setColorScheme]);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(tokens.background).catch(() => {});
  }, [tokens.background]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <View className={scheme === 'dark' ? 'dark flex-1' : 'flex-1'}>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <Stack
            screenOptions={{ headerShown: false, contentStyle: { backgroundColor: tokens.background } }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="quran/[surahId]" />
            <Stack.Screen name="quran/topic/[topicId]" />
            <Stack.Screen name="settings" />
          </Stack>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
