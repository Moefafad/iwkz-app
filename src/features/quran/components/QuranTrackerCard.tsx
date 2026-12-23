import LottieView from 'lottie-react-native';
import { Settings2, Share2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { AppText, Badge, Card, useAppTheme } from '@/shared/components';

import STREAK_FLAME_ANIMATION from '../../../../assets/animations/streak-flame.json';
import type { TrackerSummary } from '../trackerEngine';

// Lottie forwards this prop to its native view, but omits it from its public type.
const decorativeFlameProps = { accessible: false };

export interface QuranTrackerCardProps {
  summary: TrackerSummary;
  onPressShare: () => void;
  onPressSettings: () => void;
}

export function QuranTrackerCard({ summary, onPressShare, onPressSettings }: QuranTrackerCardProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const { todayPagesCount, todayGoal, isPausedToday, currentStreak } = summary;
  const progress = Math.min(todayPagesCount / todayGoal, 1);
  const progressLabel = t('quran.tracker.progressPages', { pages: todayPagesCount, goal: todayGoal });
  const iconButtonStyle = [styles.iconButton, { borderColor: tokens.iconMuted }];

  return (
    <Card testID="quran-tracker-card" style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AppText accessibilityRole="header" font="lexendSemiBold" size={16} style={{ flex: 1 }}>
          {t('quran.tracker.title')}
        </AppText>
        <Pressable
          testID="tracker-share-button"
          accessibilityRole="button"
          accessibilityLabel={t('quran.tracker.shareCta')}
          onPress={onPressShare}
          style={iconButtonStyle}
        >
          <Share2 size={20} color={tokens.primary} strokeWidth={1.75} />
        </Pressable>
        <Pressable
          testID="tracker-settings-button"
          accessibilityRole="button"
          accessibilityLabel={t('quran.tracker.goalSettingsA11y')}
          onPress={onPressSettings}
          style={iconButtonStyle}
        >
          <Settings2 size={20} color={tokens.iconMuted} strokeWidth={1.75} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <AppText font="sansSemiBold" style={{ flexGrow: 1 }}>{progressLabel}</AppText>
        {isPausedToday ? (
          <Pressable
            testID="tracker-paused-badge"
            accessibilityRole="button"
            accessibilityHint={t('quran.tracker.pausedHint')}
            onPress={onPressSettings}
            style={[
              styles.streakPill,
              {
                minHeight: 48,
                backgroundColor: tokens.surfaceElevated,
                borderColor: tokens.iconMuted,
              },
            ]}
          >
            <AppText font="sansSemiBold" size={12} lineHeight={16} color={tokens.textSecondary} style={styles.pillLabel}>
              {t('quran.tracker.pausedBadge')}
            </AppText>
          </Pressable>
        ) : currentStreak > 0 ? (
          <View style={[styles.streakPill, { backgroundColor: tokens.primarySubtle, borderColor: tokens.border }]}>
            <LottieView
              testID="tracker-streak-flame"
              source={STREAK_FLAME_ANIMATION}
              autoPlay={!reducedMotion}
              loop={!reducedMotion}
              progress={reducedMotion ? 0.5 : undefined}
              style={{ width: 20, height: 20 }}
              {...decorativeFlameProps}
            />
            <AppText font="sansSemiBold" size={12} lineHeight={16} color={tokens.primaryTextOnSubtle} style={styles.pillLabel}>
              {t('quran.tracker.streakDays', { count: currentStreak })}
            </AppText>
          </View>
        ) : (
          <Badge label={t('quran.tracker.streakZero')} />
        )}
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: todayGoal, now: Math.min(todayPagesCount, todayGoal), text: progressLabel }}
        style={{ height: 8, borderRadius: 4, backgroundColor: tokens.border, overflow: 'hidden' }}
      >
        <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: tokens.success }} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    marginLeft: 'auto',
    maxWidth: '100%',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    borderWidth: 1,
  },
  pillLabel: { flexShrink: 1 },
});
