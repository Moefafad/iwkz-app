import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getAyahTranslationText,
  getTopicAyahs,
  getTopicById,
  getTopicTitle,
  useQuranStore,
  type Ayah,
  type QuranTopic,
} from '@/features/quran';
import { useSettingsStore } from '@/features/settings/store';
import type { QuranTranslation } from '@/features/settings/types';
import { ActionButton, AppText, Badge, Card, IconButton, useAppTheme } from '@/shared/components';
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

interface LoadState {
  key: string;
  topic: QuranTopic | null;
  ayahs: Ayah[];
  failed: boolean;
}

export default function QuranTopicScreen() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ topicId?: string | string[] }>();
  const topicId = (Array.isArray(params.topicId) ? params.topicId[0] : params.topicId) ?? '';

  const locale = useSettingsStore((s) => s.locale);
  const quranTranslation = useSettingsStore((s) => s.quranTranslation);
  const effectiveTranslation: QuranTranslation = quranTranslation === 'none' ? 'none' : locale;
  const quranFontSize = useSettingsStore((s) => s.quranFontSize);
  const surahs = useQuranStore((s) => s.surahs);
  const hydrate = useQuranStore((s) => s.hydrate);

  const [retryNonce, setRetryNonce] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const requestKey = `${topicId}|${retryNonce}`;

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getTopicById(topicId), getTopicAyahs(topicId)])
      .then(([topic, ayahs]) => {
        if (!cancelled) setLoaded({ key: requestKey, topic, ayahs, failed: false });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key: requestKey, topic: null, ayahs: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [topicId, requestKey]);

  const surahNames = useMemo(() => new Map(surahs.map((s) => [s.id, s.nameLatin])), [surahs]);

  const current = loaded?.key === requestKey ? loaded : null;
  const topic = current?.topic ?? null;
  const preset = ARABIC_PRESETS[quranFontSize];

  const header = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: tokens.border,
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
      }}
    >
      <IconButton
        icon={ChevronLeft}
        accessibilityLabel={t('common.back')}
        onPress={() => router.back()}
      />
      <AppText
        font="lexendSemiBold"
        size={16}
        lineHeight={22}
        numberOfLines={2}
        accessibilityRole="header"
        style={{ flex: 1 }}
      >
        {topic ? getTopicTitle(topic, locale) : t('quran.title')}
      </AppText>
    </View>
  );

  if (!topic) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: tokens.background }}>
        {header}
        <View
          style={{
            flex: 1,
            padding: 16,
            gap: 12,
            justifyContent: 'center',
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
          }}
        >
          {!current ? (
            <>
              <ActivityIndicator size="large" color={tokens.primary} />
              <AppText color={tokens.textSecondary} style={{ textAlign: 'center' }}>
                {t('quran.topics.loading')}
              </AppText>
            </>
          ) : (
            <Card style={{ gap: 12 }}>
              <AppText font="lexendSemiBold" size={16} lineHeight={22}>
                {current.failed ? t('quran.loadError') : t('quran.topics.notFound')}
              </AppText>
              {current.failed ? (
                <ActionButton
                  testID="topic-retry-button"
                  variant="primary"
                  label={t('common.retry')}
                  onPress={() => setRetryNonce((n) => n + 1)}
                />
              ) : null}
              <ActionButton label={t('common.back')} onPress={() => router.back()} />
            </Card>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const ayahs = current?.ayahs ?? [];

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: tokens.background }}>
      {header}
      <View style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <FlashList<Ayah>
          data={ayahs}
          keyExtractor={(item) => `${item.surahId}:${item.ayahNumber}`}
          extraData={{ effectiveTranslation, locale, quranFontSize, surahNames, tokens }}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 }}
          ListHeaderComponent={
            <View style={{ gap: 8, paddingBottom: 12 }}>
              <Badge variant="primary" label={t(`quran.topics.categories.${topic.category}`)} />
              <AppText size={13} lineHeight={18} color={tokens.textSecondary}>
                {t('quran.topics.ayahCount', { count: ayahs.length })}
              </AppText>
              {topic.reviewStatus === 'ai-draft' ? (
                <AppText testID="topic-ai-note" size={12} lineHeight={16} color={tokens.textSecondary}>
                  {t('quran.topics.aiNote')}
                </AppText>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              testID={`topic-ayah-${item.surahId}-${item.ayahNumber}`}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/quran/[surahId]',
                  params: { surahId: String(item.surahId), ayah: String(item.ayahNumber) },
                })
              }
              android_ripple={{ color: tokens.border }}
              style={{
                minHeight: 48,
                padding: 16,
                gap: 8,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: tokens.iconMuted,
                backgroundColor: tokens.surface,
              }}
            >
              <Badge
                variant="primary"
                label={`${surahNames.get(item.surahId) ?? ''} · ${item.surahId}:${item.ayahNumber}`}
              />
              <Text
                allowFontScaling={false}
                style={[ARABIC_TEXT_BASE_STYLE, preset, { color: tokens.textPrimary }]}
              >
                {item.textUthmani}
              </Text>
              {effectiveTranslation !== 'none' ? (
                <AppText color={tokens.textSecondary}>
                  {getAyahTranslationText(item, effectiveTranslation)}
                </AppText>
              ) : null}
            </Pressable>
          )}
        />
      </View>
    </SafeAreaView>
  );
}
