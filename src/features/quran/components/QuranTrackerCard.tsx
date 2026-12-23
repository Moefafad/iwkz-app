import { Settings2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { ActionButton, AppText, Badge, Card, useAppTheme } from '@/shared/components';

import type { TrackerSummary } from '../trackerEngine';

export interface QuranTrackerCardProps {
  summary: TrackerSummary;
  onTogglePause: () => void;
  onPressShare: () => void;
  onPressSettings: () => void;
}

export function QuranTrackerCard({ summary, onTogglePause, onPressShare, onPressSettings }: QuranTrackerCardProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const { todayPagesCount, todayGoal, isPausedToday, currentStreak } = summary;
  const progress = Math.min(todayPagesCount / todayGoal, 1);
  const progressLabel = t('quran.tracker.progressPages', { pages: todayPagesCount, goal: todayGoal });
  const streakLabel = isPausedToday
    ? t('quran.tracker.pausedBadge')
    : currentStreak > 0
      ? t('quran.tracker.streakDays', { count: currentStreak })
      : t('quran.tracker.streakZero');

  return (
    <Card testID="quran-tracker-card" style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AppText accessibilityRole="header" font="lexendSemiBold" size={16} style={{ flex: 1 }}>
          {t('quran.tracker.title')}
        </AppText>
        <Pressable
          testID="tracker-settings-button"
          accessibilityRole="button"
          accessibilityLabel={t('quran.tracker.goalSettingsA11y')}
          onPress={onPressSettings}
          style={{
            width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
            borderRadius: 12, borderWidth: 1, borderColor: tokens.iconMuted,
          }}
        >
          <Settings2 size={20} color={tokens.iconMuted} strokeWidth={1.75} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <AppText font="sansSemiBold" style={{ flexGrow: 1 }}>{progressLabel}</AppText>
        <Badge variant={isPausedToday || !currentStreak ? 'neutral' : 'primary'} label={streakLabel} />
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: todayGoal, now: Math.min(todayPagesCount, todayGoal), text: progressLabel }}
        style={{ height: 8, borderRadius: 4, backgroundColor: tokens.border, overflow: 'hidden' }}
      >
        <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: tokens.success }} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ActionButton
          testID="tracker-pause-toggle"
          variant="primary"
          label={t(isPausedToday ? 'quran.tracker.resumeCta' : 'quran.tracker.pauseCta')}
          onPress={onTogglePause}
        />
        <ActionButton testID="tracker-share-button" variant="primary" label={t('quran.tracker.shareCta')} onPress={onPressShare} />
      </View>
    </Card>
  );
}
