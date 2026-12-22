import { Bell, BellOff, CloudSun, Moon, Sun, SunMoon, Sunrise, Sunset, Volume2, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import type { ObligatoryAlertMode } from '@/features/settings/types';
import { AppText, IconButton, useAppTheme } from '@/shared/components';

import type { PrayerKey } from '../types';

const PRAYER_ICONS: Record<PrayerKey, LucideIcon> = {
  subuh: SunMoon,
  terbit: Sunrise,
  dzuhur: Sun,
  ashr: CloudSun,
  maghrib: Sunset,
  isya: Moon,
};

const ALERT_ICONS: Record<ObligatoryAlertMode, LucideIcon> = {
  adhan: Volume2,
  standard: Bell,
  off: BellOff,
};

export type PrayerRowProps = {
  prayerKey: PrayerKey;
  displayTime: string;
  alertMode: ObligatoryAlertMode;
  isNext: boolean;
  onPressAlert: (key: PrayerKey) => void;
};

export function PrayerRow({ prayerKey, displayTime, alertMode, isNext, onPressAlert }: PrayerRowProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const Icon = PRAYER_ICONS[prayerKey];
  const name = t(`prayer.names.${prayerKey}`);
  const subtitle = prayerKey === 'terbit' ? t('prayer.syuruqSub') : null;

  return (
    <View
      testID={`prayer-row-${prayerKey}`}
      style={{
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 4,
        backgroundColor: isNext ? tokens.primarySubtle : tokens.surface,
      }}
    >
      {isNext ? (
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: tokens.primary }} />
      ) : null}
      <Icon size={20} color={isNext ? tokens.primaryTextOnSubtle : tokens.iconMuted} strokeWidth={1.75} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText font="sansSemiBold" size={15} lineHeight={20}>{name}</AppText>
        {/* German already names Syuruq "Sonnenaufgang"; do not print it twice. */}
        {subtitle && subtitle !== name ? (
          <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <AppText font="lexendSemiBold" size={17} lineHeight={22} style={{ fontVariant: ['tabular-nums'] }}>
        {displayTime}
      </AppText>
      <IconButton
        testID={`alert-button-${prayerKey}`}
        icon={ALERT_ICONS[alertMode]}
        color={alertMode === 'off' ? tokens.iconMuted : tokens.primary}
        accessibilityLabel={t('prayer.alerts.a11yLabel', { prayer: name, mode: t(`prayer.alerts.${alertMode}`) })}
        onPress={() => onPressAlert(prayerKey)}
      />
    </View>
  );
}
