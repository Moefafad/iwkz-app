import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { AlertTriangle, MapPin, RefreshCw, Settings } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Image, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DonationCtaBar,
  IslamicMomentStrip,
  IwkzPortalSection,
  resolveIslamicMoment,
} from '@/features/home';
import {
  berlinWallClockToEpochMs,
  formatEpochInTimeZone,
  getBerlinCalendarParts,
  getBerlinTimezoneAbbr,
  getDeviceTimeZone,
  isLocationStale,
  resolveAdhanFallbackDay,
  resolveIwkzBerlinDay,
  resolveScheduleSnapshot,
  useLivePrayerStore,
  type IwkzPrayerDataset,
  type PrayerKey,
} from '@/features/prayer';
import { FridayCard } from '@/features/prayer/components/FridayCard';
import { HeroCountdownCard } from '@/features/prayer/components/HeroCountdownCard';
import { PrayerAlertSheet } from '@/features/prayer/components/PrayerAlertSheet';
import { PrayerRow } from '@/features/prayer/components/PrayerRow';
import { computeLiveHijriDeltaDays } from '@/features/prayer/iwkzPrayerCache';
import { refreshAutoGpsLocation, useAutoGpsStore } from '@/features/prayer/location/autoGpsController';
import {
  handleAlertActivation,
  openExactAlarmSettings,
  openNotificationSettings,
  refreshNotificationPermissions,
  useNotificationStatusStore,
} from '@/features/prayer/notifications/controller';
import { useSettingsStore } from '@/features/settings/store';
import { ActionButton, AppText, Badge, Card, IconButton, useAppTheme } from '@/shared/components';

import bundledDataset from '../../assets/data/iwkz-prayer-berlin.json';

const iwkzPrayerDataset = bundledDataset as unknown as IwkzPrayerDataset;
const DAY_MS = 86_400_000;

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      subscription?.remove();
    };
  }, []);
  return now;
}

type WarningAction = { label: string; onPress: () => void };

function WarningBanner({
  testID,
  message,
  actions,
}: {
  testID?: string;
  message: string;
  actions: readonly WarningAction[];
}) {
  const { tokens } = useAppTheme();
  return (
    <View
      testID={testID}
      style={{
        gap: 8,
        padding: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: tokens.accentBorder,
        backgroundColor: tokens.accentSubtle,
      }}
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <AlertTriangle size={20} color={tokens.accentText} strokeWidth={1.75} />
        <AppText color={tokens.accentText} style={{ flex: 1 }}>
          {message}
        </AppText>
      </View>
      {actions.map((action) => (
        <ActionButton key={action.label} label={action.label} onPress={action.onPress} />
      ))}
    </View>
  );
}

export function PrayerScreenContent() {
  const { t } = useTranslation();
  const { scheme, tokens } = useAppTheme();
  const router = useRouter();
  const nowMs = useNow();
  const locationMode = useSettingsStore((s) => s.locationMode);
  const effectiveSource = useSettingsStore((s) => s.effectivePrayerSource);
  const location = useSettingsStore((s) => s.lastKnownLocation);
  const alerts = useSettingsStore((s) => s.prayerAlerts);
  const preReminderMinutes = useSettingsStore((s) => s.preReminderMinutes);
  const homeMomentsBannerEnabled = useSettingsStore((s) => s.homeMomentsBannerEnabled);
  const homeLiveSyncEnabled = useSettingsStore((s) => s.homeLiveSyncEnabled);
  const livePrayerDays = useLivePrayerStore((s) => s.days);
  const activeLiveDays = homeLiveSyncEnabled ? livePrayerDays : undefined;
  const [sheetKey, setSheetKey] = useState<PrayerKey | null>(null);
  const permissions = useNotificationStatusStore((s) => s.permissions);
  const hasLoadedPermissions = useNotificationStatusStore((s) => s.hasLoadedPermissions);
  const degradedToInexact = useNotificationStatusStore((s) => s.degradedToInexact);
  const gpsStatus = useAutoGpsStore((s) => s.status);
  const canAskAgain = useAutoGpsStore((s) => s.canAskAgain);

  useEffect(() => {
    if (!useNotificationStatusStore.getState().hasLoadedPermissions) void refreshNotificationPermissions();
  }, []);

  const wantsFallback =
    locationMode === 'auto' && effectiveSource === 'adhan-fallback' && location !== null;
  const fallbackTimeZone = wantsFallback ? getDeviceTimeZone() : 'Europe/Berlin';
  const berlinDateKey = getBerlinCalendarParts(nowMs).dateKey;
  const todayKey = wantsFallback ? formatEpochInTimeZone(nowMs, fallbackTimeZone).dateKey : berlinDateKey;

  const resolved = useMemo(() => {
    if (wantsFallback && location) {
      const [year = 0, month = 1, day = 1] = todayKey.split('-').map(Number);
      const utcNoon = Date.UTC(year, month - 1, day, 12);
      const localNoon = utcNoon - formatEpochInTimeZone(utcNoon, fallbackTimeZone).offsetMinutes * 60_000;
      const coords = { latitude: location.lat, longitude: location.lon };
      const yesterday = resolveAdhanFallbackDay(localNoon - DAY_MS, coords, fallbackTimeZone);
      const today = resolveAdhanFallbackDay(localNoon, coords, fallbackTimeZone);
      const tomorrow = resolveAdhanFallbackDay(localNoon + DAY_MS, coords, fallbackTimeZone);
      if (yesterday && today && tomorrow) {
        return { yesterday, today, tomorrow, fallbackUnavailable: false };
      }
    }

    const [year = 0, month = 1, day = 1] = berlinDateKey.split('-').map(Number);
    const berlinNoon = berlinWallClockToEpochMs(year, month, day, 12, 0);
    const resolveBerlin = (epochMs: number) => resolveIwkzBerlinDay(epochMs, iwkzPrayerDataset, activeLiveDays);
    return {
      yesterday: resolveBerlin(berlinNoon - DAY_MS),
      today: resolveBerlin(berlinNoon),
      tomorrow: resolveBerlin(berlinNoon + DAY_MS),
      fallbackUnavailable: wantsFallback,
    };
  }, [todayKey, berlinDateKey, wantsFallback, location, fallbackTimeZone, activeLiveDays]);

  const { yesterday, today, tomorrow, fallbackUnavailable } = resolved;
  const { dateKey, source, hijri: { year: hijriYear, month: hijriMonth, day: hijriDay } } = today;
  const { hijriDeltaDays, mergedHijriOverrides } = useMemo(() => {
    if (source !== 'iwkz-berlin') return { hijriDeltaDays: 0, mergedHijriOverrides: undefined };

    const overrides = { ...iwkzPrayerDataset.hijriOverrides };
    for (const entry of Object.values(activeLiveDays ?? {})) {
      if (entry.hijri) overrides[entry.dateKey] = entry.hijri;
    }
    return {
      hijriDeltaDays: computeLiveHijriDeltaDays(activeLiveDays, dateKey),
      mergedHijriOverrides: overrides,
    };
  }, [source, activeLiveDays, dateKey]);

  const islamicMoment = useMemo(() => {
    const [year = 0, month = 1, day = 1] = dateKey.split('-').map(Number);
    return resolveIslamicMoment({
      year, month, day,
      hijri: { year: hijriYear, month: hijriMonth, day: hijriDay },
      ...(source === 'iwkz-berlin' && { hijriOverrides: mergedHijriOverrides, hijriDeltaDays }),
    });
  }, [dateKey, hijriYear, hijriMonth, hijriDay, source, mergedHijriOverrides, hijriDeltaDays]);
  const snapshot = resolveScheduleSnapshot({ nowMs, yesterday, today, tomorrow });
  const nextPrayerDay = { yesterday, today, tomorrow }[snapshot.nextPrayerDayBucket];
  const nextTimezoneAbbr =
    today.source === 'iwkz-berlin'
      ? getBerlinTimezoneAbbr(snapshot.nextPrayer.epochMs)
      : formatEpochInTimeZone(snapshot.nextPrayer.epochMs, fallbackTimeZone).abbr;

  // Derive the displayed source badge strictly from the actually resolved schedule source.
  const sourceLabel =
    today.source === 'adhan-fallback'
      ? location?.cityName
        ? t('prayer.sourceAutoCity', { city: location.cityName })
        : t('prayer.sourceAutoGps')
      : t('prayer.sourceBerlin');

  const gregorian = `${t(`prayer.weekdays.${today.weekday}`)}, ${today.day} ${t(`prayer.monthsShort.${today.month - 1}`)} ${today.year}`;
  const hijri = `${today.hijri.day} ${t(`prayer.hijriMonths.${today.hijri.month}`)} ${today.hijri.year}`;
  const isStale =
    today.source === 'adhan-fallback' &&
    location !== null &&
    isLocationStale(location.updatedAtMs, nowMs);

  const switchToBerlin = () => {
    useSettingsStore.getState().setLocationMode('berlin');
    useSettingsStore.getState().setEffectivePrayerSource('iwkz-berlin');
    useAutoGpsStore.getState().reset();
  };

  const anyAlertActive = Object.values(alerts).some((mode) => mode !== 'off');
  const showNotifPermissionBanner =
    hasLoadedPermissions && anyAlertActive && permissions.notifications !== 'granted';
  const notificationPermissionUndetermined = permissions.notifications === 'not-determined';
  const showExactAlarmBanner =
    hasLoadedPermissions &&
    permissions.notifications === 'granted' &&
    (permissions.exactAlarm === 'denied' || degradedToInexact) &&
    (anyAlertActive || degradedToInexact);
  const showPolarBanner = fallbackUnavailable || (locationMode === 'auto' && gpsStatus === 'polar-unavailable');

  const backToBerlin: WarningAction = { label: t('prayer.switchBackToBerlin'), onPress: switchToBerlin };
  const refreshGps: WarningAction = {
    label: t('prayer.gpsRefreshAction'),
    onPress: () => {
      void refreshAutoGpsLocation({ requestPermission: true });
    },
  };

  let gpsWarning: { message: string; action: WarningAction } | null = null;
  if (locationMode === 'auto') {
    if (gpsStatus === 'permission-denied') {
      gpsWarning = {
        message: today.source === 'adhan-fallback'
          ? location?.cityName
            ? t('prayer.gpsDeniedBannerLastCity', { city: location.cityName })
            : t('prayer.gpsDeniedBannerLastGps')
          : t('prayer.gpsDeniedBanner'),
        action: canAskAgain
          ? { ...refreshGps, label: t('prayer.gpsGrantAction') }
          : {
              label: t('prayer.gpsOpenSettingsAction'),
              onPress: () => {
                Linking.openSettings().catch(() => {});
              },
            },
      };
    } else if (gpsStatus === 'services-disabled') {
      gpsWarning = { message: t('prayer.gpsServicesOffBanner'), action: refreshGps };
    } else if (gpsStatus === 'timeout' || gpsStatus === 'error') {
      gpsWarning = { message: t('prayer.gpsTimeoutBanner'), action: refreshGps };
    }
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 16 }}>
        <View style={{ alignSelf: 'center', width: '100%', maxWidth: 640, gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel="IWKZ"
              style={{
                backgroundColor: scheme === 'dark' ? '#FFFFFF' : 'transparent',
                borderRadius: 10,
                padding: scheme === 'dark' ? 3 : 0,
              }}
            >
              <Image
                testID="home-iwkz-logo"
                source={require('../../assets/splash-icon.png')}
                resizeMode="contain"
                style={{ width: 36, height: 36 }}
              />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                <Badge variant="primary" icon={MapPin} label={sourceLabel} />
              </View>
              <AppText color={tokens.textSecondary}>{`${gregorian} · ${hijri}`}</AppText>
            </View>
            <IconButton icon={Settings} accessibilityLabel={t('common.settings')} onPress={() => router.push('/settings')} />
          </View>

          {showNotifPermissionBanner ? (
            <WarningBanner
              testID="notif-permission-banner"
              message={notificationPermissionUndetermined
                ? t('prayer.notifPermissionBanner')
                : t('prayer.alerts.notifDisabledNote')}
              actions={[notificationPermissionUndetermined
                ? {
                    label: t('settings.permissions.requestPermissionCta'),
                    onPress: () => { void handleAlertActivation(); },
                  }
                : {
                    label: t('settings.permissions.openSettingsCta'),
                    onPress: () => { void openNotificationSettings(); },
                  }]}
            />
          ) : null}

          {showExactAlarmBanner ? (
            <WarningBanner
              testID="exact-alarm-denied-banner"
              message={t('prayer.exactAlarmDeniedBanner')}
              actions={[
                {
                  label: t('prayer.openExactAlarmSettings'),
                  onPress: () => {
                    void openExactAlarmSettings();
                  },
                },
              ]}
            />
          ) : null}

          {locationMode === 'auto' && gpsStatus === 'loading' ? (
            <View
              testID="auto-gps-loading-banner"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                padding: 12,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: tokens.border,
                backgroundColor: tokens.surfaceElevated,
              }}
            >
              <RefreshCw size={20} color={tokens.textSecondary} strokeWidth={1.75} />
              <AppText color={tokens.textSecondary} style={{ flex: 1 }}>
                {t('prayer.gpsLoading')}
              </AppText>
            </View>
          ) : null}

          {gpsWarning ? (
            <WarningBanner
              testID="auto-gps-status-banner"
              message={gpsWarning.message}
              actions={[gpsWarning.action, backToBerlin]}
            />
          ) : null}

          {showPolarBanner ? (
            <WarningBanner
              testID="polar-unavailable-banner"
              message={t('prayer.polarUnavailableBanner')}
              actions={[backToBerlin]}
            />
          ) : null}

          {isStale ? (
            <WarningBanner message={t('prayer.staleGpsBanner')} actions={[refreshGps, backToBerlin]} />
          ) : null}

          <IslamicMomentStrip item={islamicMoment} enabled={homeMomentsBannerEnabled} />

          <HeroCountdownCard
            snapshot={snapshot}
            source={today.source}
            isLiveOnline={nextPrayerDay.isLiveOnline}
            dataStatus={iwkzPrayerDataset.dataStatus}
            timezoneAbbr={nextTimezoneAbbr}
            preReminderMinutes={preReminderMinutes}
          />

          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {today.orderedPrayers.map((prayer, index) => (
              <View key={prayer.key} style={{ borderTopWidth: index === 0 ? 0 : 1, borderTopColor: tokens.border }}>
                <PrayerRow
                  prayerKey={prayer.key}
                  displayTime={prayer.displayTime}
                  alertMode={alerts[prayer.key]}
                  isNext={prayer.epochMs === snapshot.nextPrayer.epochMs}
                  onPressAlert={setSheetKey}
                />
              </View>
            ))}
          </Card>

          <DonationCtaBar />

          <FridayCard highlighted={snapshot.isFridayHighlighted} jumat={today.jumat} />

          <IwkzPortalSection />

          <View style={{ gap: 4 }}>
            <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
              {t('prayer.rukyatNote')}
            </AppText>
            {today.source === 'iwkz-berlin' && !today.isLiveOnline && iwkzPrayerDataset.dataStatus === 'verified-sample-bootstrap' ? (
              <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
                {t('prayer.bootstrapDataNote')}
              </AppText>
            ) : null}
          </View>
        </View>
      </ScrollView>
      <PrayerAlertSheet prayerKey={sheetKey} onClose={() => setSheetKey(null)} />
    </SafeAreaView>
  );
}

export default function PrayerScreen() {
  return <PrayerScreenContent />;
}
