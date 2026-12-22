import { Tabs } from 'expo-router/js-tabs';
import { BookOpen, Clock, Compass, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, useAppTheme } from '@/shared/components';
import { MIN_FONT_SIZE } from '@/shared/theme';

const tabIcon = (Icon: LucideIcon) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Icon color={color as string} size={size} strokeWidth={1.75} />;
  };

const tabLabel = (label: string) =>
  function TabLabel({ color }: { color: ColorValue }) {
    return (
      <AppText font="sansSemiBold" size={MIN_FONT_SIZE} lineHeight={20} numberOfLines={1} color={color as string}>
        {label}
      </AppText>
    );
  };

export default function TabsLayout() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: tokens.primary,
        tabBarInactiveTintColor: tokens.iconMuted,
        tabBarStyle: {
          backgroundColor: tokens.surface,
          borderTopColor: tokens.border,
          borderTopWidth: 1,
          height: 64 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.prayer'),
          tabBarLabel: tabLabel(t('tabs.prayer')),
          tabBarIcon: tabIcon(Clock),
        }}
      />
      <Tabs.Screen
        name="qibla"
        options={{
          title: t('tabs.qibla'),
          tabBarLabel: tabLabel(t('tabs.qibla')),
          tabBarIcon: tabIcon(Compass),
        }}
      />
      <Tabs.Screen
        name="quran"
        options={{
          title: t('tabs.quran'),
          tabBarLabel: tabLabel(t('tabs.quran')),
          tabBarIcon: tabIcon(BookOpen),
        }}
      />
    </Tabs>
  );
}
