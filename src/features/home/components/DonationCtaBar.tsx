import * as Linking from 'expo-linking';
import { ExternalLink, Heart } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { AppText, useAppTheme } from '@/shared/components';

const DONATION_URL = 'https://iwkz.de/donation';

export function DonationCtaBar() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      testID="home-donation-bar"
      accessibilityRole="link"
      accessibilityLabel={`${t('home.donation.title')}. ${t('home.donation.subtitle')}`}
      onPress={() => {
        Linking.openURL(DONATION_URL).catch(() => {});
      }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: tokens.primary,
        backgroundColor: pressed ? tokens.primarySubtle : tokens.surface,
      }}
    >
      <Heart size={20} color={tokens.primary} strokeWidth={1.75} />
      <View style={{ flex: 1, flexShrink: 1, gap: 2 }}>
        <AppText font="lexendSemiBold" size={15} lineHeight={20} color={tokens.textPrimary} style={{ flexShrink: 1 }}>
          {t('home.donation.title')}
        </AppText>
        <AppText size={12} lineHeight={16} color={tokens.textSecondary} style={{ flexShrink: 1 }}>
          {t('home.donation.subtitle')}
        </AppText>
      </View>
      <ExternalLink size={18} color={tokens.primary} strokeWidth={1.75} />
    </Pressable>
  );
}
