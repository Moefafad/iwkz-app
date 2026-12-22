import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, ExternalLink, ShieldCheck } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { refreshAutoGpsLocation, useAutoGpsStore } from '@/features/prayer/location/autoGpsController';
import {
  handleAlertActivation,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  openNotificationSettings,
  refreshNotificationPermissions,
  requestNotificationPermission,
  sendTestNotification,
  syncPrayerNotifications,
  useNotificationStatusStore,
} from '@/features/prayer/notifications/controller';
import { TANZIL_COPYRIGHT_NOTICE } from '@/features/quran/tanzilLicense';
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
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE, FONT_OFL_NOTICE } from '@/shared/theme';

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

function PermissionRow({
  testID,
  label,
  status,
  granted,
  actionable = true,
  onPress,
}: {
  testID: string;
  label: string;
  status: string;
  granted: boolean;
  actionable?: boolean;
  onPress: () => void;
}) {
  const { tokens } = useAppTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={!actionable}
      accessibilityState={{ disabled: !actionable }}
      onPress={actionable ? onPress : undefined}
      android_ripple={actionable ? { color: tokens.border } : undefined}
      style={{
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 8,
        borderTopWidth: 1,
        borderTopColor: tokens.border,
      }}
    >
      <AppText font="sansSemiBold" style={{ flex: 1, marginRight: 8 }}>
        {label}
      </AppText>
      <View style={{ flexShrink: 0, maxWidth: '55%' }}>
        <Badge variant={granted ? 'primary' : 'neutral'} label={status} />
      </View>
      {actionable ? <ChevronRight size={16} color={tokens.iconMuted} strokeWidth={1.75} /> : null}
    </Pressable>
  );
}

function GpsStatusLine() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const status = useAutoGpsStore((s) => s.status);
  const canAskAgain = useAutoGpsStore((s) => s.canAskAgain);
  const effectiveSource = useSettingsStore((s) => s.effectivePrayerSource);
  const location = useSettingsStore((s) => s.lastKnownLocation);

  const refresh = () => {
    void refreshAutoGpsLocation({ requestPermission: true }).then(() => syncPrayerNotifications());
  };
  const retry = { label: t('prayer.gpsRefreshAction'), onPress: refresh };

  let message: string;
  let action: { label: string; onPress: () => void } | null = null;
  if (status === 'loading') {
    message = t('settings.locationMode.statusLoading');
  } else if (status === 'permission-denied') {
    message = t('settings.locationMode.statusDenied');
    action = canAskAgain
      ? { label: t('prayer.gpsGrantAction'), onPress: refresh }
      : {
          label: t('prayer.gpsOpenSettingsAction'),
          onPress: () => {
            Linking.openSettings().catch(() => {});
          },
        };
  } else if (status === 'services-disabled') {
    message = t('settings.locationMode.statusServicesOff');
    action = retry;
  } else if (status === 'timeout' || status === 'error') {
    message = t('settings.locationMode.statusTimeout');
    action = retry;
  } else if (status === 'polar-unavailable') {
    message = t('settings.locationMode.statusPolar');
  } else if (effectiveSource === 'adhan-fallback') {
    message = location?.cityName
      ? t('settings.locationMode.statusActiveCity', { city: location.cityName })
      : t('settings.locationMode.statusActiveGps');
  } else {
    message = t('settings.locationMode.statusActiveBerlin');
  }

  return (
    <View testID="settings-gps-status" style={{ gap: 8 }}>
      <AppText font="sansSemiBold" color={tokens.textSecondary}>
        {message}
      </AppText>
      {action ? <ActionButton label={action.label} onPress={action.onPress} /> : null}
    </View>
  );
}

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const { tokens } = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const settings = useSettingsStore();
  const muted = tokens.textSecondary;
  const permissions = useNotificationStatusStore((s) => s.permissions);
  const testStatus = useNotificationStatusStore((s) => s.testNotificationStatus);

  useEffect(() => {
    void refreshNotificationPermissions();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshNotificationPermissions();
    });
    return () => subscription?.remove();
  }, []);

  const selectLocale = (locale: AppLocale) => {
    settings.setLocale(locale);
    void i18n.changeLanguage(locale);
  };
  const selectLocationMode = (mode: LocationMode) => {
    settings.setLocationMode(mode);
    if (mode === 'berlin') {
      settings.setEffectivePrayerSource('iwkz-berlin');
      useAutoGpsStore.getState().reset();
      void syncPrayerNotifications();
    } else {
      void refreshAutoGpsLocation({ requestPermission: true }).then(() => syncPrayerNotifications());
    }
  };
  const selectPreReminder = (value: PreReminderMinutes) => {
    settings.setPreReminderMinutes(value);
    if (value > 0) void handleAlertActivation();
    else void syncPrayerNotifications();
  };
  const notificationStatusKey = {
    granted: 'statusGranted',
    denied: 'statusDenied',
    'not-determined': 'statusNotDetermined',
  }[permissions.notifications];
  const exactAlarmStatusKey = {
    granted: 'statusGranted',
    denied: 'statusDenied',
    'not-applicable': 'statusNotApplicable',
  }[permissions.exactAlarm];
  const batteryStatusKey =
    permissions.batteryOptimizationEnabled === null
      ? 'statusNotApplicable'
      : permissions.batteryOptimizationEnabled
        ? 'batteryOptimized'
        : 'batteryUnrestricted';
  const testStatusKey = { idle: null, sent: 'testSent', denied: 'testDenied', error: 'testError' }[testStatus];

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
                onPress={() => selectLocationMode(mode)}
              />
            ))}
          </Chips>
          <AppText color={muted}>{t(`settings.locationMode.${settings.locationMode}Desc`)}</AppText>
          {settings.locationMode === 'auto' ? <GpsStatusLine /> : null}

          <AppText font="sansSemiBold">{t('settings.preReminder.label')}</AppText>
          <Chips>
            {PRE_REMINDERS.map(({ value, key }) => (
              <ActionButton
                key={key}
                label={t(`settings.preReminder.${key}`)}
                selected={settings.preReminderMinutes === value}
                onPress={() => selectPreReminder(value)}
              />
            ))}
          </Chips>

          <View>
            <PermissionRow
              testID="permission-row-notif"
              label={t('settings.permissions.notifLabel')}
              status={t(`settings.permissions.${notificationStatusKey}`)}
              granted={permissions.notifications === 'granted'}
              onPress={() => {
                if (permissions.notifications === 'not-determined') {
                  void requestNotificationPermission()
                    .then(() => syncPrayerNotifications())
                    .catch(() => {});
                } else {
                  void openNotificationSettings();
                }
              }}
            />
            <PermissionRow
              testID="permission-row-exact-alarm"
              label={t('settings.permissions.exactAlarmLabel')}
              status={t(`settings.permissions.${exactAlarmStatusKey}`)}
              granted={permissions.exactAlarm === 'granted'}
              actionable={permissions.exactAlarm !== 'not-applicable'}
              onPress={() => {
                void openExactAlarmSettings();
              }}
            />
            <PermissionRow
              testID="permission-row-battery"
              label={t('settings.permissions.batteryLabel')}
              status={t(`settings.permissions.${batteryStatusKey}`)}
              granted={permissions.batteryOptimizationEnabled === false}
              onPress={() => {
                void openBatteryOptimizationSettings();
              }}
            />
            {permissions.batteryOptimizationEnabled !== false ? (
              <AppText testID="battery-guide-note" size={12} lineHeight={16} color={muted} style={{ paddingBottom: 8 }}>
                {t('settings.permissions.batteryGuide')}
              </AppText>
            ) : null}
          </View>
          <ActionButton
            testID="test-notification-button"
            label={t('settings.permissions.testNotifLabel')}
            onPress={() => {
              void sendTestNotification();
            }}
          />
          {testStatusKey ? (
            <AppText
              testID="test-notification-feedback"
              accessibilityLiveRegion="polite"
              color={testStatus === 'sent' ? tokens.success : tokens.errorText}
            >
              {t(`settings.permissions.${testStatusKey}`)}
            </AppText>
          ) : null}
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
          <AppText testID="tanzil-copyright-notice" size={12} lineHeight={18} color={muted}>
            {TANZIL_COPYRIGHT_NOTICE}
          </AppText>
          <LinkRow label={t('settings.about.tanzilLinkLabel')} url="https://tanzil.net" />
          <AppText color={muted}>{t('settings.about.translationNote')}</AppText>
          <AppText color={muted}>{t('settings.about.fontCredits')}</AppText>
          <AppText testID="font-ofl-license-notice" size={12} lineHeight={18} color={muted}>
            {FONT_OFL_NOTICE}
          </AppText>
          <AppText color={muted}>{t('settings.about.audioCredits')}</AppText>
          <AppText font="sansSemiBold">{`${t('settings.about.appVersionLabel')} 1.0.0`}</AppText>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
