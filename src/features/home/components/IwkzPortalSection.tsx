import * as Linking from 'expo-linking';
import { CalendarDays, ExternalLink, Globe, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { AppText, useAppTheme } from '@/shared/components';

const PORTAL_EVENTS_URL = 'https://iwkz.de/events-calendar';
const PORTAL_PROGRAMS_URL = 'https://iwkz.de';

interface PortalCardProps {
  testID: string;
  icon: LucideIcon;
  title: string;
  subtitle: string;
  url: string;
}

function PortalCard({ testID, icon: Icon, title, subtitle, url }: PortalCardProps) {
  const { tokens } = useAppTheme();
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${title}. ${subtitle}`}
      onPress={() => {
        Linking.openURL(url).catch(() => {});
      }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 150,
        minHeight: 56,
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 8,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: tokens.iconMuted,
        backgroundColor: pressed ? tokens.surfaceElevated : tokens.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Icon size={20} color={tokens.primary} strokeWidth={1.75} />
        <ExternalLink size={16} color={tokens.iconMuted} strokeWidth={1.75} />
      </View>
      <View style={{ gap: 2 }}>
        <AppText font="sansSemiBold" size={14} lineHeight={20} color={tokens.textPrimary} style={{ flexShrink: 1 }}>
          {title}
        </AppText>
        <AppText size={12} lineHeight={16} color={tokens.textSecondary} style={{ flexShrink: 1 }}>
          {subtitle}
        </AppText>
      </View>
    </Pressable>
  );
}

export function IwkzPortalSection() {
  const { t } = useTranslation();

  return (
    <View testID="home-portal-section" style={{ gap: 10 }}>
      <AppText font="lexendSemiBold" size={16} lineHeight={22} accessibilityRole="header">
        {t('home.portal.title')}
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <PortalCard
          testID="portal-link-events"
          icon={CalendarDays}
          title={t('home.portal.events.title')}
          subtitle={t('home.portal.events.subtitle')}
          url={PORTAL_EVENTS_URL}
        />
        <PortalCard
          testID="portal-link-programs"
          icon={Globe}
          title={t('home.portal.programs.title')}
          subtitle={t('home.portal.programs.subtitle')}
          url={PORTAL_PROGRAMS_URL}
        />
      </View>
    </View>
  );
}
