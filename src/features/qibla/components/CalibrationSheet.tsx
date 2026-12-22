import { Rotate3d, RotateCw } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ActionButton, AppText, BottomSheet, useAppTheme } from '@/shared/components';

import { BrowserErrorNotice, OnlineFinderButton } from './QiblaStatusView';

export type CalibrationSheetProps = {
  visible: boolean;
  isInternetReachable: boolean;
  browserError: boolean;
  onClose: () => void;
  onRetryCalibration: () => void;
  onOpenOnlineFinder: () => Promise<boolean>;
  onDismissBrowserError: () => void;
};

const STEPS = ['step1', 'step2', 'step3'] as const;

export function CalibrationSheet({
  visible,
  isInternetReachable,
  browserError,
  onClose,
  onRetryCalibration,
  onOpenOnlineFinder,
  onDismissBrowserError,
}: CalibrationSheetProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  return (
    <BottomSheet visible={visible} title={t('qibla.calibrationSheet.title')} onClose={onClose}>
      <View style={{ alignItems: 'center', paddingVertical: 8 }}>
        <Rotate3d size={48} color={tokens.accentText} strokeWidth={1.75} />
      </View>
      {STEPS.map((step, index) => (
        <View key={step} style={{ flexDirection: 'row', gap: 12 }}>
          <View
            style={{
              minWidth: 28,
              alignSelf: 'flex-start',
              alignItems: 'center',
              padding: 4,
              borderRadius: 9999,
              backgroundColor: tokens.surfaceElevated,
            }}
          >
            <AppText font="sansSemiBold" size={12}>
              {index + 1}
            </AppText>
          </View>
          <AppText style={{ flex: 1 }}>{t(`qibla.calibrationSheet.${step}`)}</AppText>
        </View>
      ))}
      {/* The sheet covers the screen, so a browser failure has to be reported here too. */}
      {browserError ? <BrowserErrorNotice onDismiss={onDismissBrowserError} /> : null}
      <View style={{ gap: 8, paddingTop: 8 }}>
        <ActionButton
          variant="primary"
          label={t('qibla.actions.checkAgain')}
          icon={RotateCw}
          onPress={() => {
            onRetryCalibration();
            onClose();
          }}
        />
        <OnlineFinderButton online={isInternetReachable} onPress={onOpenOnlineFinder} />
      </View>
    </BottomSheet>
  );
}
