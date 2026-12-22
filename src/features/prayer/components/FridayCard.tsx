import * as Linking from 'expo-linking';
import { CalendarDays } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { AppText, useAppTheme } from '@/shared/components';

import type { ResolvedPrayerDay } from '../types';

export type FridayCardProps = {
  highlighted: boolean;
  jumat: ResolvedPrayerDay['jumat'];
};

export function FridayCard({ highlighted, jumat }: FridayCardProps) {
  const { t, i18n } = useTranslation();
  const { tokens } = useAppTheme();
  let subtitle = t('prayer.friday.subtitleNeutral');
  if (highlighted && jumat) {
    const abbr = jumat.timezoneAbbr;
    const tz = i18n.language === 'de' ? (abbr === 'CET' ? 'MEZ' : 'MESZ') : abbr;
    subtitle = t('prayer.friday.subtitle', { time: jumat.displayTime, tz });
  }
  const iconColor = highlighted ? tokens.accentText : tokens.iconMuted;

  return (
    <Pressable
      testID="friday-card"
      accessibilityRole="link"
      onPress={() => {
        Linking.openURL('https://iwkz.de').catch(() => {});
      }}
      style={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 14,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: highlighted ? tokens.accentBorder : tokens.border,
        backgroundColor: highlighted ? tokens.accentSubtle : tokens.surface,
      }}
    >
      <CalendarDays size={20} color={iconColor} strokeWidth={1.75} />
      <View style={{ flex: 1 }}>
        <AppText font="lexendSemiBold" size={16} lineHeight={22}>
          {t('prayer.friday.title')}
        </AppText>
        <AppText size={12} lineHeight={16} color={highlighted ? tokens.accentText : tokens.textSecondary}>
          {subtitle}
        </AppText>
      </View>
    </Pressable>
  );
}
