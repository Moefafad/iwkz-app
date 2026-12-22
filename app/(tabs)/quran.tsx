import { BookOpen } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card, useAppTheme } from '@/shared/components';

export default function QuranScreen() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' }}
      >
        <View style={{ gap: 4 }}>
          <AppText font="lexendSemiBold" size={22} lineHeight={28} accessibilityRole="header">
            {t('quran.title')}
          </AppText>
          <AppText color={tokens.textSecondary}>{t('quran.subtitle')}</AppText>
        </View>
        <Card style={{ flexDirection: 'row', gap: 12 }}>
          <BookOpen size={20} color={tokens.primary} strokeWidth={1.75} />
          <AppText style={{ flex: 1 }}>{t('quran.milestoneNote')}</AppText>
        </Card>
        <AppText size={12} lineHeight={16} color={tokens.textSecondary} style={{ textAlign: 'center' }}>
          {t('quran.attributionShort')}
        </AppText>
      </ScrollView>
    </SafeAreaView>
  );
}
