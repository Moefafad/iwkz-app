import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { Check, ChevronLeft, ChevronRight, Circle, ExternalLink, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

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
import { handleQuranReminderToggle, syncQuranDailyReminder } from '@/features/quran/quranReminderController';
import { TANZIL_COPYRIGHT_NOTICE } from '@/features/quran/tanzilLicense';
import { useQuranStore } from '@/features/quran/useQuranStore';
import { useSettingsStore } from '@/features/settings/store';
import type {
  AppLocale,
  LocationMode,
  PreReminderMinutes,
  QuranDailyPageGoal,
  ThemePreference,
} from '@/features/settings/types';
import { ActionButton, AppText, Badge, Card, IconButton, useAppTheme } from '@/shared/components';
import { FONT_OFL_NOTICE } from '@/shared/theme';

const LOCALES: readonly AppLocale[] = ['id', 'en', 'de'];
const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const LOCATION_MODES: readonly LocationMode[] = ['berlin', 'auto'];
const PRE_REMINDERS = [
  { value: 0, key: 'off' },
  { value: 10, key: 'm10' },
  { value: 15, key: 'm15' },
] as const satisfies readonly { value: PreReminderMinutes; key: string }[];
const QURAN_GOALS: readonly QuranDailyPageGoal[] = [1, 2, 4, 10, 20];
const QURAN_REMINDER_PRESETS = ['18:00', '19:00', '20:00', '21:00', '21:30'];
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

function SettingsSwitch({ label, testID, checked, disabled = false, onPress }: {
  label: string;
  testID: string;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { tokens } = useAppTheme();
  const [pressed, setPressed] = useState(false);
  const color = disabled ? tokens.disabledText : checked ? tokens.onPrimary : tokens.textPrimary;
  let backgroundColor = checked ? tokens.primary : tokens.surface;
  if (pressed) backgroundColor = checked ? tokens.primaryPressed : tokens.surfaceElevated;
  if (disabled) backgroundColor = tokens.disabledBg;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{
        minHeight: 48, minWidth: 48, maxWidth: '100%', paddingHorizontal: 12, paddingVertical: 8,
        flexDirection: 'row', alignItems: 'center', gap: 8,
        justifyContent: 'center', borderRadius: 12, borderWidth: 1,
        borderColor: disabled ? tokens.disabledBg : checked ? tokens.primary : tokens.iconMuted,
        backgroundColor,
      }}
    >
      {checked ? <Check size={16} color={color} strokeWidth={1.75} /> : null}
      <AppText font="sansSemiBold" color={color} style={{ flexShrink: 1 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

function QuranTrackerSettings() {
  const { t } = useTranslation();
  const settings = useSettingsStore();
  const { quranTrackerEnabled, quranDailyPageGoal, quranStreakPaused, quranReminderEnabled, quranReminderTime } = settings;
  const notificationPermission = useNotificationStatusStore((s) => s.permissions.notifications);
  const permissionsLoaded = useNotificationStatusStore((s) => s.hasLoadedPermissions);
  const [trackerError, setTrackerError] = useState(false);
  const [togglePending, setTogglePending] = useState(false);
  const [reminderError, setReminderError] = useState(false);
  const permissionDenied = permissionsLoaded && notificationPermission !== 'granted';
  const toggling = useRef(false);

  async function toggleReminder() {
    if (toggling.current) return;
    toggling.current = true;
    setTogglePending(true);
    setReminderError(false);
    try {
      await handleQuranReminderToggle(!useSettingsStore.getState().quranReminderEnabled);
      await refreshNotificationPermissions();
    } catch {
      setReminderError(true);
    } finally {
      toggling.current = false;
      setTogglePending(false);
    }
  }

  function selectTime(time: string) {
    settings.setQuranReminderTime(time);
    setReminderError(false);
    void syncQuranDailyReminder().catch(() => setReminderError(true));
  }

  function stepTime(delta: number) {
    const time = useSettingsStore.getState().quranReminderTime;
    const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const next = (total + delta + 1440) % 1440;
    const hour = String(Math.floor(next / 60)).padStart(2, '0');
    const minute = String(next % 60).padStart(2, '0');
    selectTime(hour + ':' + minute);
  }

  return (
    <Section title={t('settings.sections.quranTracker')}>
      <SettingsSwitch
        testID="settings-tracker-toggle"
        label={t('settings.quranTracker.enabled')}
        checked={quranTrackerEnabled}
        onPress={() => settings.setQuranTrackerEnabled(!useSettingsStore.getState().quranTrackerEnabled)}
      />
      <AppText font="sansSemiBold">{t('settings.quranTracker.goalLabel')}</AppText>
      <Chips>
        {QURAN_GOALS.map((goal) => (
          <ActionButton
            key={goal}
            testID={'settings-quran-goal-' + goal}
            label={t('settings.quranTracker.goal' + goal)}
            selected={quranDailyPageGoal === goal}
            icon={Circle}
            onPress={() => {
              setTrackerError(false);
              void useQuranStore.getState().setDailyPageGoal(goal).catch(() => setTrackerError(true));
            }}
          />
        ))}
      </Chips>
      <SettingsSwitch
        testID="settings-tracker-pause-toggle"
        label={t('settings.quranTracker.pauseToggle')}
        checked={quranStreakPaused}
        onPress={() => {
          setTrackerError(false);
          const { quranStreakPaused: paused } = useSettingsStore.getState();
          void useQuranStore.getState().setStreakPaused(!paused).catch(() => setTrackerError(true));
        }}
      />
      {trackerError ? (
        <AppText accessibilityLiveRegion="polite">{t('quran.errors.saveFailed')}</AppText>
      ) : null}
      <SettingsSwitch
        testID="settings-quran-reminder-toggle"
        label={t('settings.quranTracker.reminderToggle')}
        checked={quranReminderEnabled}
        disabled={togglePending}
        onPress={() => { void toggleReminder(); }}
      />
      {quranReminderEnabled ? (
        <>
          {quranStreakPaused ? (
            <AppText testID="quran-reminder-paused-note" accessibilityLiveRegion="polite">
              {t('settings.quranTracker.reminderPausedNote')}
            </AppText>
          ) : null}
          <AppText font="sansSemiBold">
            {t('settings.quranTracker.timeLabel', { time: quranReminderTime })}
          </AppText>
          <Chips>
            {QURAN_REMINDER_PRESETS.map((time) => (
              <ActionButton
                key={time}
                label={time}
                selected={quranReminderTime === time}
                icon={Circle}
                onPress={() => selectTime(time)}
              />
            ))}
          </Chips>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <ActionButton variant="primary" testID="settings-quran-reminder-earlier" label={t('settings.quranTracker.earlier')} onPress={() => stepTime(-15)} />
            <ActionButton variant="primary" testID="settings-quran-reminder-later" label={t('settings.quranTracker.later')} onPress={() => stepTime(15)} />
          </View>
          {permissionDenied ? (
            <AppText testID="quran-reminder-denied-note" accessibilityLiveRegion="polite">
              {t('settings.quranTracker.deniedNote')}
            </AppText>
          ) : null}
        </>
      ) : null}
      {reminderError ? (
        <AppText accessibilityLiveRegion="polite">{t('settings.quranTracker.reminderError')}</AppText>
      ) : null}
    </Section>
  );
}

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const { tokens } = useAppTheme();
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
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: tokens.background }}>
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
          paddingBottom: 24,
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

          <View style={{ gap: 4 }}>
            <SettingsSwitch
              testID="settings-live-sync-toggle"
              label={t('settings.liveSync.toggle')}
              checked={settings.homeLiveSyncEnabled}
              onPress={() => {
                settings.setHomeLiveSyncEnabled(!useSettingsStore.getState().homeLiveSyncEnabled);
                void syncPrayerNotifications();
              }}
            />
            <AppText size={12} color={muted}>{t('settings.liveSync.desc')}</AppText>
          </View>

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

          <SettingsSwitch
            testID="settings-home-moments-toggle"
            label={t('settings.homeMoments.toggle')}
            checked={settings.homeMomentsBannerEnabled}
            onPress={() =>
              settings.setHomeMomentsBannerEnabled(!useSettingsStore.getState().homeMomentsBannerEnabled)
            }
          />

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

        <QuranTrackerSettings />

        <Section title={t('settings.sections.about')}>
          <Badge variant="primary" icon={ShieldCheck} label={t('settings.about.privacyBadge')} />
          <AppText color={muted}>{t('settings.about.privacyDesc')}</AppText>
          <LinkRow label={t('settings.about.privacyPolicyCta')} url="https://iwkz.de/app-privacy" />
          <View testID="topic-curation-disclosure" style={{ gap: 4 }}>
            <AppText font="sansSemiBold">{t('settings.about.topicCurationTitle')}</AppText>
            <AppText color={muted}>{t('settings.about.topicCurationNote')}</AppText>
          </View>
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
