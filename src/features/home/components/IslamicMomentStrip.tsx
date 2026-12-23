import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';

import { ActionButton, AppText, useAppTheme } from '@/shared/components';

import type { OfflineMomentBannerItem, UpcomingIslamicMilestone } from '../islamicMoments';

export interface IslamicMomentStripProps {
  item: OfflineMomentBannerItem | null;
  enabled: boolean;
}

export function IslamicMomentStrip({ item, enabled }: IslamicMomentStripProps) {
  if (!enabled || !item) return null;
  return <MomentContent key={item.id} item={item} />;
}

function MomentContent({ item }: { item: OfflineMomentBannerItem }) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const reducedMotion = useReducedMotion();
  const rotation = useSharedValue(0);
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.get()}deg` }],
  }));
  const { daysRemaining, daysToEid, date } = item.params ?? {};
  const { secondaryMoment, donationCtaUrl, upcomingMilestones } = item;
  // Only countdowns carry `daysRemaining`; everything else is active today.
  const isActiveToday = typeof daysRemaining !== 'number';
  const name = t(item.titleKey, {
    ...item.params,
    count: typeof daysRemaining === 'number' ? daysRemaining : undefined,
  });
  // An eve title already says "tomorrow" and carries tomorrow's date.
  const isEve = item.id === 'ayyamul_bidh_eve' || item.id === 'tasua_eve';
  let title = name;
  if (isEve) title = `${name} (${date})`;
  else if (isActiveToday) title = `${name} · ${t('home.moments.todayTag', { date })}`;
  const next = isActiveToday ? upcomingMilestones[0] : undefined;
  const preview = next && t('home.moments.nextPreview', {
    event: t(next.titleKey, {
      daysRemaining: next.daysRemaining, date: next.dateShort, count: next.daysRemaining,
    }),
  });

  function toggle() {
    const open = !expanded;
    const angle = open ? 180 : 0;
    rotation.set(reducedMotion ? angle : withTiming(angle, { duration: 160 }));
    setExpanded(open);
  }

  return (
    <View
      testID="islamic-moment-strip"
      style={[styles.strip, { backgroundColor: tokens.surface, borderColor: tokens.iconMuted }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={preview ? `${title}. ${preview}` : title}
        accessibilityState={{ expanded }}
        onPress={toggle}
        style={styles.header}
      >
        <View style={styles.titles}>
          <AppText font="sansSemiBold" numberOfLines={expanded ? undefined : 2}>
            {title}
          </AppText>
          {preview && (
            <AppText
              testID="islamic-moment-next-preview"
              size={12}
              color={tokens.textSecondary}
              numberOfLines={expanded ? undefined : 2}
            >
              {preview}
            </AppText>
          )}
        </View>
        <Animated.View style={chevronStyle}>
          <ChevronDown size={20} color={tokens.iconMuted} strokeWidth={1.75} />
        </Animated.View>
      </Pressable>
      {expanded && (
        <View style={styles.body} testID="islamic-moment-expanded-body">
          <AppText>
            {t(item.bodyKey, {
              ...item.params,
              count: typeof daysToEid === 'number' ? daysToEid : undefined,
            })}
          </AppText>
          {secondaryMoment && (
            <AppText font="sansSemiBold">{t(secondaryMoment.titleKey, { ...secondaryMoment.params })}</AppText>
          )}
          {upcomingMilestones.length > 0 && <UpcomingList milestones={upcomingMilestones} />}
          <AppText size={13} color={tokens.textSecondary}>{t('prayer.rukyatNote')}</AppText>
          {donationCtaUrl && (
            <ActionButton
              label={t('home.moments.donationCta')}
              onPress={() => { Linking.openURL(donationCtaUrl).catch(() => {}); }}
              strongBorder
            />
          )}
        </View>
      )}
    </View>
  );
}

function UpcomingList({ milestones }: { milestones: UpcomingIslamicMilestone[] }) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();

  return (
    <View testID="islamic-moment-upcoming-list" style={styles.upcoming}>
      <AppText font="sansSemiBold" size={13} color={tokens.textSecondary}>
        {t('home.moments.upcomingTitle')}
      </AppText>
      {milestones.map((milestone) => {
        const [year, month = 1, day] = milestone.targetDateKey.split('-').map(Number);
        const hijriMonth = t(`prayer.hijriMonths.${milestone.hijriMonth}`);
        return (
          <View key={`${milestone.id}-${milestone.targetDateKey}`}>
            <AppText>
              {t(milestone.titleKey, {
                daysRemaining: milestone.daysRemaining,
                date: milestone.dateShort,
                count: milestone.daysRemaining,
              })}
            </AppText>
            <AppText size={13} color={tokens.textSecondary}>
              {`${milestone.hijriDay} ${hijriMonth} ${milestone.hijriYear} · ${day} ${t(`prayer.monthsShort.${month - 1}`)} ${year}`}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { borderWidth: 1, borderRadius: 12 },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  titles: { flex: 1 },
  body: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  upcoming: { gap: 6 },
});
