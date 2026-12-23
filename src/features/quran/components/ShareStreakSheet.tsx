import * as Sharing from 'expo-sharing';
import { BookOpen, Share2 } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, View } from 'react-native';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';

import { useSettingsStore } from '@/features/settings/store';
import type { QuranShareStyle } from '@/features/settings/types';
import { ActionButton, AppText, BottomSheet, useAppTheme, type AppTextProps } from '@/shared/components';

import { useTrackerDayRollover } from '../useTrackerDayRefresh';
import { useQuranStore } from '../useQuranStore';

export interface ShareStreakSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Fixed emerald palette: the exported image must not follow the app theme. */
const CARD_BG = '#052E1F';
const CARD_ACCENT = '#007956';
const CARD_TEXT = '#FFFFFF';
const CARD_TEXT_SOFT = '#D1FAE5';

const STYLES: readonly { style: QuranShareStyle; labelKey: string }[] = [
  { style: 'progress', labelKey: 'quran.share.styleProgress' },
  { style: 'invite', labelKey: 'quran.share.styleInvite' },
];

/** Card text ignores Dynamic Type so the content always fits the fixed 4:5 image. */
function CardText({ color = CARD_TEXT, ...rest }: AppTextProps) {
  return <AppText allowFontScaling={false} color={color} {...rest} style={[{ textAlign: 'center' }, rest.style]} />;
}

function ShareCard({ testID, children }: { testID: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View
      testID={testID}
      style={{
        width: '100%',
        aspectRatio: 4 / 5,
        padding: 20,
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        backgroundColor: CARD_BG,
        borderWidth: 6,
        borderColor: CARD_ACCENT,
      }}
    >
      <Image
        source={require('../../../../assets/android-icon-monochrome.png')}
        accessible={false}
        style={{ width: 64, height: 64 }}
      />
      <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 8 }}>{children}</View>
      <CardText font="sansSemiBold" size={12} color={CARD_TEXT_SOFT}>
        {t('quran.share.brandFooter')}
      </CardText>
    </View>
  );
}

export function ShareStreakSheet({ visible, onClose }: ShareStreakSheetProps) {
  useTrackerDayRollover(visible);
  const summary = useQuranStore((s) => s.trackerSummary);
  const { t, i18n } = useTranslation();
  const { tokens } = useAppTheme();
  const shareStyle = useSettingsStore((s) => s.quranShareStyle);
  const setShareStyle = useSettingsStore((s) => s.setQuranShareStyle);
  const shotRef = useRef<ViewShotRef>(null);
  const sharingRef = useRef(false);
  const sessionRef = useRef(0);
  const [isSharing, setIsSharing] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  // Busy and error state belong to one open sheet showing one style.
  const viewKey = `${visible}:${shareStyle}`;
  const [errorViewKey, setErrorViewKey] = useState(viewKey);
  if (errorViewKey !== viewKey) {
    setErrorViewKey(viewKey);
    setErrorKey(null);
    setIsSharing(false);
  }

  // Close, style change and unmount all abandon a capture that is still running.
  useEffect(
    () => () => {
      sessionRef.current += 1;
      sharingRef.current = false;
    },
    [viewKey],
  );

  const share = async () => {
    if (sharingRef.current) return;
    sharingRef.current = true;
    setIsSharing(true);
    setErrorKey(null);
    const session = sessionRef.current;
    const isStale = () => session !== sessionRef.current;
    try {
      const uri = await shotRef.current!.capture();
      if (isStale()) return;
      const available = await Sharing.isAvailableAsync();
      if (isStale()) return;
      if (!available) {
        setErrorKey('quran.share.unavailableError');
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('quran.share.dialogTitle') });
    } catch {
      if (!isStale()) setErrorKey('quran.share.captureError');
    } finally {
      // An abandoned share must not release a newer one.
      if (!isStale()) {
        sharingRef.current = false;
        setIsSharing(false);
      }
    }
  };

  const dateLabel = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${summary.todayDateKey}T00:00:00Z`));

  return (
    <BottomSheet visible={visible} title={t('quran.share.title')} onClose={onClose}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {STYLES.map(({ style, labelKey }) => (
          <ActionButton
            key={style}
            testID={`share-style-${style}`}
            label={t(labelKey)}
            selected={shareStyle === style}
            onPress={() => setShareStyle(style)}
          />
        ))}
      </View>

      <View style={{ width: '100%', maxWidth: 360, alignSelf: 'center' }}>
        <ViewShot ref={shotRef} options={{ format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1350 }}>
          {shareStyle === 'invite' ? (
            <ShareCard testID="share-card-invite">
              <CardText font="lexendSemiBold" size={18} lineHeight={26}>
                {t('quran.share.inviteMessage')}
              </CardText>
              <CardText size={14} color={CARD_TEXT_SOFT}>
                {t('quran.share.inviteVerseQuote')}
              </CardText>
              <CardText font="sansSemiBold" size={12} color={CARD_TEXT_SOFT}>
                {t('quran.share.inviteVerseRef')}
              </CardText>
            </ShareCard>
          ) : (
            <ShareCard testID="share-card-progress">
              <BookOpen size={32} color={CARD_TEXT_SOFT} strokeWidth={1.75} />
              <CardText font="lexendSemiBold" size={24} lineHeight={32}>
                {t('quran.share.progressStreakLine', { count: summary.currentStreak })}
              </CardText>
              <CardText font="sansSemiBold" size={16}>
                {t('quran.share.progressPagesLine', { count: summary.todayPagesCount })}
              </CardText>
              <CardText size={13} color={CARD_TEXT_SOFT}>
                {dateLabel}
              </CardText>
            </ShareCard>
          )}
        </ViewShot>
      </View>

      {errorKey ? (
        <AppText testID="share-error-message" accessibilityRole="alert" color={tokens.errorText}>
          {t(errorKey)}
        </AppText>
      ) : null}

      <ActionButton
        testID="share-streak-submit"
        variant="primary"
        icon={Share2}
        label={t(isSharing ? 'quran.share.sharing' : 'quran.share.shareCta')}
        disabled={isSharing}
        onPress={() => {
          void share();
        }}
      />
    </BottomSheet>
  );
}
