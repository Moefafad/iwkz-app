import { AlertTriangle, CheckCircle2, Info, MapPin, Rotate3d, RotateCcw, RotateCw } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  formatBearing,
  formatDistanceKm,
  useQiblaController,
  type QiblaControllerResult,
} from '@/features/qibla';
import { CalibrationSheet } from '@/features/qibla/components/CalibrationSheet';
import { QiblaCompassDial } from '@/features/qibla/components/QiblaCompassDial';
import {
  BrowserErrorNotice,
  OnlineFinderButton,
  QiblaStatusView,
} from '@/features/qibla/components/QiblaStatusView';
import { useSettingsStore } from '@/features/settings/store';
import { ActionButton, AppText, Badge, useAppTheme } from '@/shared/components';

export default function QiblaScreen() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const locale = useSettingsStore((s) => s.locale);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The open sheet owns the screen reader; guidance behind it stays quiet.
  const qibla = useQiblaController({ suppressAnnouncements: sheetOpen });

  const { state, coords, bearingDeg, distanceKm } = qibla;
  const live = state === 'LIVE_ALIGNED' || state === 'LIVE_TRACKING';
  const showDialSection = live || state === 'TILT_WARNING' || state === 'NEEDS_CALIBRATION';
  // "Cek Lagi" restarts the sensor at the current fix, so it needs one.
  const canCalibrate = state !== 'ERROR_NO_MAGNETOMETER' && coords !== null;

  if (!canCalibrate && sheetOpen) setSheetOpen(false);

  let posture = qibla.isHighAccuracy ? 'qibla.readout.statusFlatHigh' : 'qibla.readout.statusFlatMedium';
  if (state === 'TILT_WARNING') posture = 'qibla.readout.statusTilted';
  if (state === 'NEEDS_CALIBRATION') posture = 'qibla.readout.statusCalibrationNeeded';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 16,
          gap: 16,
          width: '100%',
          maxWidth: 640,
          alignSelf: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <View style={{ flex: 1, gap: 8 }}>
            <AppText font="lexendSemiBold" size={22} lineHeight={28} accessibilityRole="header">
              {t('qibla.title')}
            </AppText>
            {coords ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {live ? (
                  <Badge
                    variant="primary"
                    label={t(
                      qibla.isHighAccuracy
                        ? 'qibla.badges.trueNorthHigh'
                        : 'qibla.badges.trueNorthMedium',
                    )}
                  />
                ) : null}
                <Badge icon={MapPin} label={qibla.cityName ?? t('qibla.badges.gpsLocation')} />
              </View>
            ) : null}
            {live ? null : <AppText color={tokens.textSecondary}>{t('qibla.subtitle')}</AppText>}
          </View>
          {canCalibrate ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('qibla.calibrateA11y')}
              onPress={() => setSheetOpen(true)}
              android_ripple={{ color: tokens.border }}
              style={{
                minHeight: 48,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderRadius: 9999,
                borderWidth: 1,
                borderColor: tokens.border,
                backgroundColor: tokens.surface,
                overflow: 'hidden',
              }}
            >
              <Rotate3d size={18} color={tokens.textPrimary} strokeWidth={1.75} />
              <AppText font="sansSemiBold" size={13}>
                {t('qibla.calibrateButton')}
              </AppText>
            </Pressable>
          ) : null}
        </View>

        {showDialSection ? (
          <>
            {qibla.browserError ? <BrowserErrorNotice onDismiss={qibla.clearBrowserError} /> : null}
            <Guidance qibla={qibla} />
            {qibla.headingDeg !== null ? (
              <QiblaCompassDial
                headingDeg={qibla.headingDeg}
                subscribeHeading={qibla.subscribeHeading}
                bearingDeg={bearingDeg}
                turnDeltaDeg={qibla.turnDeltaDeg}
                locale={locale}
                aligned={state === 'LIVE_ALIGNED'}
                dimmed={!live}
              />
            ) : null}
            {bearingDeg !== null ? (
              <View style={{ alignItems: 'center', gap: 4 }}>
                <AppText
                  font="lexendBold"
                  size={22}
                  lineHeight={28}
                  style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}
                >
                  {t('qibla.readout.bearingTitle', { bearing: formatBearing(bearingDeg, locale) })}
                </AppText>
                {distanceKm !== null ? (
                  <AppText color={tokens.textSecondary} style={{ textAlign: 'center' }}>
                    {t('qibla.readout.distance', { distance: formatDistanceKm(distanceKm, locale) })}
                  </AppText>
                ) : null}
                <AppText color={tokens.textSecondary} style={{ textAlign: 'center' }}>
                  {t(posture)}
                </AppText>
              </View>
            ) : null}
            {live ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  padding: 12,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: tokens.border,
                  backgroundColor: tokens.surfaceElevated,
                }}
              >
                <Info size={20} color={tokens.iconMuted} strokeWidth={1.75} />
                <AppText size={12} color={tokens.textSecondary} style={{ flex: 1 }}>
                  {t('qibla.footerInfo')}
                </AppText>
              </View>
            ) : null}
          </>
        ) : (
          <QiblaStatusView qibla={qibla} />
        )}
      </ScrollView>
      <CalibrationSheet
        visible={sheetOpen && canCalibrate}
        isInternetReachable={qibla.isInternetReachable}
        browserError={qibla.browserError}
        onClose={() => setSheetOpen(false)}
        onRetryCalibration={qibla.retryCalibration}
        onOpenOnlineFinder={qibla.openOnlineQiblaFinder}
        onDismissBrowserError={qibla.clearBrowserError}
      />
    </SafeAreaView>
  );
}

/** The one instruction above the dial: aligned, which way to turn, or why the dial is dimmed. */
function Guidance({ qibla }: { qibla: QiblaControllerResult }) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();

  if (qibla.state === 'TILT_WARNING') {
    return (
      <WarningBanner testID="qibla-tilt-banner">
        <View accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={20} color={tokens.accentText} strokeWidth={1.75} />
          <AppText font="sansSemiBold" color={tokens.accentText} style={{ flex: 1 }}>
            {t('qibla.states.tiltWarningBanner')}
          </AppText>
        </View>
      </WarningBanner>
    );
  }

  if (qibla.state === 'NEEDS_CALIBRATION') {
    const reason = {
      timeout: 'qibla.states.needsCalibrationTimeoutBanner',
      interference: 'qibla.states.needsCalibrationInterferenceBanner',
      'low-accuracy': 'qibla.states.needsCalibrationBanner',
    }[qibla.calibrationReason ?? 'low-accuracy'];
    return (
      <WarningBanner testID="qibla-calibration-banner">
        <View accessible style={{ flexDirection: 'row', gap: 8 }}>
          <Rotate3d size={20} color={tokens.accentText} strokeWidth={1.75} />
          <View style={{ flex: 1, gap: 4 }}>
            <AppText font="sansSemiBold" color={tokens.accentText}>
              {t('qibla.states.needsCalibrationTitle')}
            </AppText>
            <AppText color={tokens.accentText}>{t(reason)}</AppText>
            {qibla.showOnlineFallbackAfterRetries ? (
              <AppText color={tokens.accentText}>
                {t('qibla.states.needsCalibrationRetryExhaustedNote')}
              </AppText>
            ) : null}
          </View>
        </View>
        <ActionButton
          variant="primary"
          label={t('qibla.actions.checkAgain')}
          icon={RotateCw}
          onPress={qibla.retryCalibration}
        />
        <OnlineFinderButton online={qibla.isInternetReachable} onPress={qibla.openOnlineQiblaFinder} />
      </WarningBanner>
    );
  }

  const aligned = qibla.state === 'LIVE_ALIGNED';
  const delta = qibla.turnDeltaDeg ?? 0;
  const Icon = aligned ? CheckCircle2 : delta >= 0 ? RotateCw : RotateCcw;
  const color = aligned ? tokens.primaryTextOnSubtle : tokens.textPrimary;
  return (
    <View
      accessible
      testID={aligned ? 'qibla-aligned-pill' : undefined}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        maxWidth: '100%',
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: tokens.border,
        backgroundColor: aligned ? tokens.primarySubtle : tokens.surfaceElevated,
      }}
    >
      <Icon size={20} color={color} strokeWidth={1.75} />
      <AppText font="lexendSemiBold" color={color} style={{ flexShrink: 1, textAlign: 'center' }}>
        {aligned
          ? t('qibla.guidance.aligned')
          : t(delta >= 0 ? 'qibla.guidance.turnRight' : 'qibla.guidance.turnLeft', {
              degrees: Math.round(Math.abs(delta)),
            })}
      </AppText>
    </View>
  );
}

function WarningBanner({ testID, children }: { testID: string; children: ReactNode }) {
  const { tokens } = useAppTheme();
  return (
    <View
      testID={testID}
      style={{
        gap: 12,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: tokens.accentBorder,
        backgroundColor: tokens.accentSubtle,
      }}
    >
      {children}
    </View>
  );
}
