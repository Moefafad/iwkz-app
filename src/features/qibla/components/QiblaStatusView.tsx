import {
  AlertTriangle,
  ExternalLink,
  MapPin,
  MapPinOff,
  RotateCw,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { ActionButton, AppText, Card, IconButton, useAppTheme } from '@/shared/components';

import type { QiblaControllerResult } from '../useQiblaController';

export function BrowserErrorNotice({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 12,
        borderRadius: 12,
        backgroundColor: tokens.errorSubtle,
      }}
    >
      <AlertTriangle size={20} color={tokens.errorText} strokeWidth={1.75} />
      <AppText color={tokens.errorText} accessibilityRole="alert" style={{ flex: 1 }}>
        {t('qibla.actions.browserOpenError')}
      </AppText>
      <IconButton icon={X} accessibilityLabel={t('common.close')} onPress={onDismiss} />
    </View>
  );
}

/** Online fallback. While offline it stays visible but disabled, with the reason outside the button. */
export function OnlineFinderButton({ online, onPress }: { online: boolean; onPress: () => unknown }) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  return (
    <View style={{ gap: 8 }}>
      <ActionButton
        label={t('qibla.actions.openGoogleQibla')}
        icon={ExternalLink}
        disabled={!online}
        onPress={() => void onPress()}
      />
      {online ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <WifiOff size={16} color={tokens.textSecondary} strokeWidth={1.75} />
          <AppText size={12} color={tokens.textSecondary} style={{ flex: 1 }}>
            {t('qibla.actions.offlineRequiresInternet')}
          </AppText>
        </View>
      )}
    </View>
  );
}

function DiagnosticRow({ label, value, color }: { label: string; value: string; color?: string }) {
  const { tokens } = useAppTheme();
  return (
    <View accessible style={{ flexDirection: 'row', alignItems: 'center' }}>
      <AppText color={tokens.textSecondary} style={{ flex: 1, marginRight: 8 }}>
        {label}
      </AppText>
      <AppText font="sansSemiBold" color={color} style={{ flexShrink: 0 }}>
        {value}
      </AppText>
    </View>
  );
}

function MessageCard({
  icon: Icon,
  title,
  description,
  error = false,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  error?: boolean;
}) {
  const { tokens } = useAppTheme();
  const accent = error ? tokens.errorText : tokens.textPrimary;
  return (
    <Card style={[{ alignItems: 'center', gap: 8 }, error && { backgroundColor: tokens.errorSubtle }]}>
      {Icon ? (
        <Icon size={32} color={accent} strokeWidth={1.75} />
      ) : (
        <ActivityIndicator testID="qibla-loading" size="large" color={tokens.textSecondary} />
      )}
      <AppText
        font="lexendSemiBold"
        size={17}
        lineHeight={24}
        color={accent}
        accessibilityRole="header"
        style={{ textAlign: 'center' }}
      >
        {title}
      </AppText>
      <AppText color={tokens.textSecondary} style={{ textAlign: 'center' }}>
        {description}
      </AppText>
    </Card>
  );
}

/** Every state without a trustworthy direction. No dial or arrow is ever drawn here. */
export function QiblaStatusView({ qibla }: { qibla: QiblaControllerResult }) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const online = qibla.isInternetReachable;
  const finder = <OnlineFinderButton online={online} onPress={qibla.openOnlineQiblaFinder} />;
  const onlineOnlyFinder = online ? finder : null;

  let content;
  switch (qibla.state) {
    case 'ERROR_NO_MAGNETOMETER':
      content = (
        <>
          <MessageCard
            error
            icon={AlertTriangle}
            title={t('qibla.states.noMagnetometerTitle')}
            description={t(
              online ? 'qibla.states.noMagnetometerDescOnline' : 'qibla.states.noMagnetometerDescOffline',
            )}
          />
          <Card style={{ gap: 12 }}>
            <DiagnosticRow
              label={t('qibla.diagnostics.magnetometerLabel')}
              value={t('qibla.diagnostics.magnetometerUnavailable')}
              color={tokens.errorText}
            />
            <DiagnosticRow
              label={t('qibla.diagnostics.internetLabel')}
              value={t(online ? 'qibla.diagnostics.online' : 'qibla.diagnostics.offline')}
              color={online ? tokens.success : tokens.accentText}
            />
          </Card>
          {finder}
          {online ? null : (
            <ActionButton
              label={t('qibla.actions.recheckNetwork')}
              icon={RotateCw}
              onPress={() => void qibla.recheckNetwork()}
            />
          )}
          {/* Only a failed probe can be retried; a device without the sensor cannot. */}
          {qibla.hardwareProbeError ? (
            <ActionButton label={t('common.retry')} icon={RotateCw} onPress={qibla.retryHardwareProbe} />
          ) : null}
        </>
      );
      break;
    case 'NEEDS_PERMISSION':
      content = (
        <>
          <MessageCard
            icon={MapPin}
            title={t('qibla.states.needsPermissionTitle')}
            description={t('qibla.states.needsPermissionDesc')}
          />
          <Card>
            <DiagnosticRow
              label={t('qibla.diagnostics.locationPermissionLabel')}
              value={t('common.inactive')}
              color={tokens.accentText}
            />
          </Card>
          <ActionButton
            variant="primary"
            label={t(
              qibla.canAskAgain ? 'qibla.actions.allowLocation' : 'qibla.actions.openPermissionSettings',
            )}
            onPress={() => void qibla.requestLocationPermission()}
          />
          {onlineOnlyFinder}
        </>
      );
      break;
    case 'LOCATION_OFF':
      content = (
        <>
          <MessageCard
            icon={MapPinOff}
            title={t('qibla.states.locationOffTitle')}
            description={t('qibla.states.locationOffDesc')}
          />
          <Card>
            <DiagnosticRow
              label={t('qibla.diagnostics.locationServicesLabel')}
              value={t('common.inactive')}
              color={tokens.accentText}
            />
          </Card>
          <ActionButton
            variant="primary"
            label={t('qibla.actions.enableLocation')}
            onPress={() => void qibla.openLocationSettingsAction()}
          />
          {onlineOnlyFinder}
        </>
      );
      break;
    case 'ACQUIRING_LOCATION':
      content = qibla.locationTimedOut ? (
        <>
          <MessageCard
            icon={MapPin}
            title={t('qibla.states.acquiringLocationTitle')}
            description={t('qibla.states.acquiringLocationTimeoutDesc')}
          />
          <ActionButton variant="primary" label={t('common.retry')} icon={RotateCw} onPress={qibla.retryLocation} />
          {onlineOnlyFinder}
        </>
      ) : (
        <MessageCard
          title={t('qibla.states.acquiringLocationTitle')}
          description={t('qibla.states.acquiringLocationDesc')}
        />
      );
      break;
    default:
      content = (
        <MessageCard title={t('qibla.states.checkingTitle')} description={t('qibla.states.checkingDesc')} />
      );
  }

  return (
    <View style={{ gap: 16 }}>
      {qibla.browserError ? <BrowserErrorNotice onDismiss={qibla.clearBrowserError} /> : null}
      {content}
    </View>
  );
}
