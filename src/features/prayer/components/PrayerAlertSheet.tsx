import * as Haptics from 'expo-haptics';
import { Circle, CircleDot } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import type { ObligatoryAlertMode } from '@/features/settings/types';
import { AppText, BottomSheet, useAppTheme } from '@/shared/components';

import type { PrayerKey } from '../types';

const OBLIGATORY_MODES: readonly ObligatoryAlertMode[] = ['adhan', 'standard', 'off'];
const SYURUQ_MODES: readonly ObligatoryAlertMode[] = ['standard', 'off'];

export type PrayerAlertSheetProps = {
  prayerKey: PrayerKey | null;
  onClose: () => void;
};

export function PrayerAlertSheet({ prayerKey, onClose }: PrayerAlertSheetProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const alerts = useSettingsStore((s) => s.prayerAlerts);
  if (!prayerKey) return null;

  const prayer = t(`prayer.names.${prayerKey}`);
  const modes = prayerKey === 'terbit' ? SYURUQ_MODES : OBLIGATORY_MODES;

  const select = (mode: ObligatoryAlertMode) => {
    useSettingsStore.getState().setPrayerAlert(prayerKey, mode);
    Haptics.selectionAsync().catch(() => {});
    onClose();
  };

  return (
    <BottomSheet visible title={t('prayer.alerts.sheetTitle', { prayer })} onClose={onClose}>
      <AppText color={tokens.textSecondary}>{t('prayer.alerts.sheetDesc', { prayer })}</AppText>
      {modes.map((mode) => {
        const checked = alerts[prayerKey] === mode;
        const Radio = checked ? CircleDot : Circle;
        return (
          <Pressable
            key={mode}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            onPress={() => select(mode)}
            android_ripple={{ color: tokens.border }}
            style={{
              minHeight: 48,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: checked ? tokens.primary : tokens.border,
              backgroundColor: checked ? tokens.primarySubtle : tokens.surface,
            }}
          >
            <Radio size={20} color={checked ? tokens.primary : tokens.iconMuted} strokeWidth={1.75} />
            <AppText font="sansSemiBold" style={{ flex: 1 }}>
              {t(`prayer.alerts.${mode}`)}
            </AppText>
          </Pressable>
        );
      })}
      {prayerKey === 'terbit' ? (
        <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
          {t('prayer.alerts.syuruqHint')}
        </AppText>
      ) : null}
    </BottomSheet>
  );
}
