import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { ChevronLeft, ExternalLink, ShieldCheck } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSettingsStore } from '@/features/settings/store';
import type {
  AppLocale,
  LocationMode,
  PreReminderMinutes,
  QuranFontSize,
  QuranTranslation,
  ThemePreference,
} from '@/features/settings/types';
import { ActionButton, AppText, Badge, Card, IconButton, useAppTheme } from '@/shared/components';
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

const LOCALES: readonly AppLocale[] = ['id', 'en', 'de'];
const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const LOCATION_MODES: readonly LocationMode[] = ['berlin', 'auto'];
const PRE_REMINDERS = [
  { value: 0, key: 'off' },
  { value: 10, key: 'm10' },
  { value: 15, key: 'm15' },
] as const satisfies readonly { value: PreReminderMinutes; key: string }[];
const TRANSLATIONS: readonly QuranTranslation[] = ['id', 'en', 'de', 'none'];
const FONT_SIZES: readonly QuranFontSize[] = ['S', 'M', 'L', 'XL'];
const PERMISSION_ROWS = ['notifLabel', 'exactAlarmLabel', 'batteryLabel'] as const;
const IMPRESSUM_FIELDS = ['vorstand', 'registerCourt', 'vrNumber'] as const;

function Heading({ children }: { children: string }) {
  return (
    <AppText font="lexendSemiBold" size={16} lineHeight={22} accessibilityRole="header">
      {children}
    </AppText>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Heading>{title}</Heading>
      <Card style={{ gap: 12 }}>{children}</Card>
    </View>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {children}
    </View>
  );
}

function LinkRow({ label, url }: { label: string; url: string }) {
  const { tokens } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => {
        Linking.openURL(url).catch(() => {});
      }}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <AppText font="sansSemiBold" color={tokens.primary} style={{ flex: 1 }}>
        {label}
      </AppText>
      <ExternalLink size={16} color={tokens.primary} strokeWidth={1.75} />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const { tokens } = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const settings = useSettingsStore();
  const muted = tokens.textSecondary;

  const selectLocale = (locale: AppLocale) => {
    settings.setLocale(locale);
    void i18n.changeLanguage(locale);
  };
  const selectLocationMode = (mode: LocationMode) => {
    settings.setLocationMode(mode);
    if (mode === 'berlin') settings.setEffectivePrayerSource('iwkz-berlin');
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 8,
          width: '100%',
          maxWidth: 640,
          alignSelf: 'center',
        }}
      >
        <IconButton icon={ChevronLeft} accessibilityLabel={t('common.back')} onPress={() => router.back()} />
        <AppText font="lexendSemiBold" size={22} lineHeight={28} accessibilityRole="header" style={{ flex: 1 }}>
          {t('settings.title')}
        </AppText>
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 24,
          gap: 24,
          width: '100%',
          maxWidth: 640,
          alignSelf: 'center',
        }}
      >
        <Section title={t('settings.sections.language')}>
          <Chips>
            {LOCALES.map((locale) => (
              <ActionButton
                key={locale}
                label={t(`settings.languageOptions.${locale}`)}
                selected={settings.locale === locale}
                onPress={() => selectLocale(locale)}
              />
            ))}
          </Chips>
        </Section>

        <Section title={t('settings.sections.appearance')}>
          <Chips>
            {THEMES.map((theme) => (
              <ActionButton
                key={theme}
                label={t(`settings.themeOptions.${theme}`)}
                selected={settings.themePreference === theme}
                onPress={() => settings.setThemePreference(theme)}
              />
            ))}
          </Chips>
        </Section>

        <Section title={t('settings.sections.prayer')}>
          <AppText font="sansSemiBold">{t('settings.locationMode.label')}</AppText>
          <Chips>
            {LOCATION_MODES.map((mode) => (
              <ActionButton
                key={mode}
                label={t(`settings.locationMode.${mode}`)}
                selected={settings.locationMode === mode}
                disabled={mode === 'auto'}
                onPress={() => selectLocationMode(mode)}
              />
            ))}
          </Chips>
          <AppText color={muted}>{t(`settings.locationMode.${settings.locationMode}Desc`)}</AppText>
          <AppText color={muted}>{t('settings.locationMode.autoPendingNote')}</AppText>

          <AppText font="sansSemiBold">{t('settings.preReminder.label')}</AppText>
          <Chips>
            {PRE_REMINDERS.map(({ value, key }) => (
              <ActionButton
                key={key}
                label={t(`settings.preReminder.${key}`)}
                selected={settings.preReminderMinutes === value}
                onPress={() => settings.setPreReminderMinutes(value)}
              />
            ))}
          </Chips>

          {PERMISSION_ROWS.map((row) => (
            <View
              key={row}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                borderTopWidth: 1,
                borderTopColor: tokens.border,
              }}
            >
              <AppText font="sansSemiBold" style={{ flex: 1, marginRight: 8 }}>
                {t(`settings.permissions.${row}`)}
              </AppText>
              <View style={{ flexShrink: 0 }}>
                <Badge label={t('settings.permissions.milestone2Badge')} />
              </View>
            </View>
          ))}
          <ActionButton label={t('settings.permissions.testNotifLabel')} disabled />
          <AppText size={12} lineHeight={16} color={muted}>
            {t('settings.permissions.pendingMilestone2')}
          </AppText>
        </Section>

        <Section title={t('settings.sections.quran')}>
          <AppText font="sansSemiBold">{t('settings.quranTranslation.label')}</AppText>
          <Chips>
            {TRANSLATIONS.map((translation) => (
              <ActionButton
                key={translation}
                label={t(`settings.quranTranslation.${translation}`)}
                selected={settings.quranTranslation === translation}
                onPress={() => settings.setQuranTranslation(translation)}
              />
            ))}
          </Chips>
          <AppText font="sansSemiBold">{t('settings.quranFontSize.label')}</AppText>
          <Chips>
            {FONT_SIZES.map((size) => (
              <ActionButton
                key={size}
                label={t(`settings.quranFontSize.${size}`)}
                selected={settings.quranFontSize === size}
                onPress={() => settings.setQuranFontSize(size)}
              />
            ))}
          </Chips>
          <View style={{ padding: 12, borderRadius: 12, backgroundColor: tokens.surfaceElevated, gap: 4 }}>
            <AppText size={12} lineHeight={16} color={muted}>
              {t('settings.quranFontSize.previewLabel')}
            </AppText>
            <Text
              testID="arabic-preview-text"
              allowFontScaling={false}
              style={[ARABIC_TEXT_BASE_STYLE, ARABIC_PRESETS[settings.quranFontSize], { color: tokens.textPrimary }]}
            >
              {t('settings.quranFontSize.previewSample')}
            </Text>
          </View>
        </Section>

        <Section title={t('settings.sections.about')}>
          <Badge variant="primary" icon={ShieldCheck} label={t('settings.about.privacyBadge')} />
          <AppText color={muted}>{t('settings.about.privacyDesc')}</AppText>
          <LinkRow label={t('settings.about.privacyPolicyCta')} url="https://iwkz.de/app-privacy" />
        </Section>

        <Card style={{ gap: 8 }}>
          <Heading>{t('settings.about.impressumTitle')}</Heading>
          <AppText font="sansSemiBold">{t('settings.about.orgName')}</AppText>
          <AppText color={muted}>{t('settings.about.orgAddress')}</AppText>
          <LinkRow label={t('settings.about.orgEmail')} url="mailto:info@iwkz.de" />
          {IMPRESSUM_FIELDS.map((field) => (
            <View key={field}>
              <AppText size={12} lineHeight={16} color={muted}>
                {t(`settings.about.${field}Label`)}
              </AppText>
              <AppText>{t(`settings.about.${field}Value`)}</AppText>
            </View>
          ))}
        </Card>

        <Card style={{ gap: 8 }}>
          <Heading>{t('settings.about.creditsTitle')}</Heading>
          <AppText font="sansSemiBold">{t('settings.about.tanzilHeading')}</AppText>
          <AppText color={muted}>{t('settings.about.tanzilCopyright')}</AppText>
          <LinkRow label={t('settings.about.tanzilLinkLabel')} url="https://tanzil.net" />
          <AppText color={muted}>{t('settings.about.translationNote')}</AppText>
          <AppText color={muted}>{t('settings.about.fontCredits')}</AppText>
          <AppText font="sansSemiBold">{`${t('settings.about.appVersionLabel')} 1.0.0`}</AppText>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
