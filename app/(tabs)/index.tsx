import { useRouter } from 'expo-router';
import { AlertTriangle, MapPin, Settings } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  berlinWallClockToEpochMs,
  formatEpochInTimeZone,
  getBerlinCalendarParts,
  getBerlinTimezoneAbbr,
  isLocationStale,
  resolveAdhanFallbackDay,
  resolveIwkzBerlinDay,
  resolveScheduleSnapshot,
  type IwkzPrayerDataset,
  type PrayerKey,
} from '@/features/prayer';
import { FridayCard } from '@/features/prayer/components/FridayCard';
import { HeroCountdownCard } from '@/features/prayer/components/HeroCountdownCard';
import { PrayerAlertSheet } from '@/features/prayer/components/PrayerAlertSheet';
import { PrayerRow } from '@/features/prayer/components/PrayerRow';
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

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
}

export function PrayerScreenContent() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const router = useRouter();
  const nowMs = useNow();
  const locationMode = useSettingsStore((s) => s.locationMode);
  const effectiveSource = useSettingsStore((s) => s.effectivePrayerSource);
  const location = useSettingsStore((s) => s.lastKnownLocation);
  const alerts = useSettingsStore((s) => s.prayerAlerts);
  const preReminderMinutes = useSettingsStore((s) => s.preReminderMinutes);
  const [sheetKey, setSheetKey] = useState<PrayerKey | null>(null);

  const wantsFallback =
    locationMode === 'auto' && effectiveSource === 'adhan-fallback' && location !== null;
  const fallbackTimeZone = wantsFallback ? deviceTimeZone() : 'Europe/Berlin';
  const todayKey = wantsFallback
    ? formatEpochInTimeZone(nowMs, fallbackTimeZone).dateKey
    : getBerlinCalendarParts(nowMs).dateKey;

  // Recomputed only when the local date or source changes, not on every tick.
  const resolved = useMemo(() => {
    const [year = 0, month = 1, day = 1] = todayKey.split('-').map(Number);
    const resolveBerlin = (epochMs: number) => resolveIwkzBerlinDay(epochMs, iwkzPrayerDataset);

    if (wantsFallback && location) {
      const utcNoon = Date.UTC(year, month - 1, day, 12);
      const localNoon = utcNoon - formatEpochInTimeZone(utcNoon, fallbackTimeZone).offsetMinutes * 60_000;
      const coords = { latitude: location.lat, longitude: location.lon };
      const yesterday = resolveAdhanFallbackDay(localNoon - DAY_MS, coords, fallbackTimeZone);
      const today = resolveAdhanFallbackDay(localNoon, coords, fallbackTimeZone);
      const tomorrow = resolveAdhanFallbackDay(localNoon + DAY_MS, coords, fallbackTimeZone);
      if (yesterday && today && tomorrow) {
        return { yesterday, today, tomorrow, fallbackUnavailable: false };
      }
      const berlinParts = getBerlinCalendarParts(nowMs);
      const berlinNoon = berlinWallClockToEpochMs(berlinParts.year, berlinParts.month, berlinParts.day, 12, 0);
      return {
        yesterday: resolveBerlin(berlinNoon - DAY_MS),
        today: resolveBerlin(berlinNoon),
        tomorrow: resolveBerlin(berlinNoon + DAY_MS),
        fallbackUnavailable: true,
      };
    }

    const berlinNoon = berlinWallClockToEpochMs(year, month, day, 12, 0);
    return {
      yesterday: resolveBerlin(berlinNoon - DAY_MS),
      today: resolveBerlin(berlinNoon),
      tomorrow: resolveBerlin(berlinNoon + DAY_MS),
      fallbackUnavailable: false,
    };
  }, [todayKey, wantsFallback, location, fallbackTimeZone, nowMs]);

  const { yesterday, today, tomorrow, fallbackUnavailable } = resolved;
  const snapshot = resolveScheduleSnapshot({ nowMs, yesterday, today, tomorrow });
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
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 16 }}>
        <View style={{ alignSelf: 'center', width: '100%', maxWidth: 640, gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                <Badge variant="primary" icon={MapPin} label={sourceLabel} />
              </View>
              <AppText color={tokens.textSecondary}>{`${gregorian} · ${hijri}`}</AppText>
            </View>
            <IconButton icon={Settings} accessibilityLabel={t('common.settings')} onPress={() => router.push('/settings')} />
          </View>

          {fallbackUnavailable ? (
            <View
              testID="polar-unavailable-banner"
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
                  {t('prayer.polarUnavailableBanner')}
                </AppText>
              </View>
              <ActionButton label={t('prayer.switchBackToBerlin')} onPress={switchToBerlin} />
            </View>
          ) : null}

          {isStale ? (
            <View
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
                  {t('prayer.staleGpsBanner')}
                </AppText>
              </View>
              <ActionButton label={t('prayer.switchBackToBerlin')} onPress={switchToBerlin} />
            </View>
          ) : null}

          <HeroCountdownCard
            snapshot={snapshot}
            source={today.source}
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

          <FridayCard highlighted={snapshot.isFridayHighlighted} jumat={today.jumat} />

          <View style={{ gap: 4 }}>
            <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
              {t('prayer.rukyatNote')}
            </AppText>
            {today.source === 'iwkz-berlin' && iwkzPrayerDataset.dataStatus === 'verified-sample-bootstrap' ? (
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
