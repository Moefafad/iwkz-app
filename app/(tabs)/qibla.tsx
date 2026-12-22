import { Info } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card, useAppTheme } from '@/shared/components';

export default function QiblaScreen() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' }}
      >
        <View style={{ gap: 4 }}>
          <AppText font="lexendSemiBold" size={22} lineHeight={28} accessibilityRole="header">
            {t('qibla.title')}
          </AppText>
          <AppText color={tokens.textSecondary}>{t('qibla.subtitle')}</AppText>
        </View>
        <Card style={{ gap: 4 }}>
          <AppText font="lexendBold" size={36} lineHeight={42}>
            {t('qibla.bearingLabel')}
          </AppText>
          <AppText color={tokens.textSecondary}>{t('qibla.distanceLabel')}</AppText>
        </Card>
        <Card style={{ flexDirection: 'row', gap: 12 }}>
          <Info size={20} color={tokens.iconMuted} strokeWidth={1.75} />
          <View style={{ flex: 1, gap: 8 }}>
            <AppText font="sansSemiBold">{t('qibla.milestoneNote')}</AppText>
            <AppText color={tokens.textSecondary}>{t('qibla.noStaticCompassNote')}</AppText>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
