import { Bell } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AppText, useAppTheme } from '@/shared/components';
import { HERO_TOKENS } from '@/shared/theme';

import { formatCountdown } from '../berlinTime';
import type { ScheduleSnapshot } from '../scheduleResolver';
import type { IwkzPrayerDataset, PrayerSource } from '../types';

export type HeroCountdownCardProps = {
  snapshot: ScheduleSnapshot;
  source: PrayerSource;
  isLiveOnline?: boolean;
  dataStatus: IwkzPrayerDataset['dataStatus'];
  timezoneAbbr: string;
  preReminderMinutes: number;
};

export function HeroCountdownCard({
  snapshot,
  source,
  isLiveOnline,
  dataStatus,
  timezoneAbbr,
  preReminderMinutes,
}: HeroCountdownCardProps) {
  const { t, i18n } = useTranslation();
  const { scheme } = useAppTheme();
  const hero = HERO_TOKENS[scheme];
  const { nextPrayer, isNextTomorrow, remainingMs, progress } = snapshot;
  const percent = Math.round(progress * 100);
  const tz =
    i18n.language === 'de' ? timezoneAbbr.replace('CEST', 'MESZ').replace('CET', 'MEZ') : timezoneAbbr;

  const sourceMetaText =
    source === 'iwkz-berlin'
      ? isLiveOnline || dataStatus === 'official-nocodb'
        ? t('prayer.sourceMeta', { tz })
        : t('prayer.sourceMetaBootstrap', { tz })
      : t('prayer.fallbackNotice');

  const pill = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: hero.meta,
  } as const;

  return (
    <View
      testID="hero-card"
      style={{
        backgroundColor: hero.bgStart,
        borderColor: hero.border,
        borderWidth: 1,
        borderRadius: 20,
        padding: 16,
        gap: 8,
        overflow: 'hidden',
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -64,
          right: -48,
          width: 180,
          height: 180,
          borderRadius: 90,
          backgroundColor: hero.bgEnd,
        }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <AppText font="sansSemiBold" size={12} lineHeight={16} color={hero.eyebrow}>
          {t('prayer.nextPrayer')}
        </AppText>
        {isNextTomorrow ? (
          <View style={pill}>
            <AppText font="sansSemiBold" size={12} lineHeight={16} color={hero.eyebrow}>
              {t('prayer.tomorrow')}
            </AppText>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12 }}>
        <AppText testID="hero-prayer-name" font="lexendSemiBold" size={22} lineHeight={28} color={hero.title}>
          {t(`prayer.names.${nextPrayer.key}`)}
        </AppText>
        <AppText font="lexendSemiBold" size={18} lineHeight={22} color={hero.time} style={{ fontVariant: ['tabular-nums'] }}>
          {nextPrayer.displayTime}
        </AppText>
      </View>
      <AppText
        font="lexendBold"
        size={36}
        lineHeight={42}
        color={hero.countdown}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {formatCountdown(remainingMs)}
      </AppText>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={{ height: 6, borderRadius: 3, backgroundColor: hero.track, overflow: 'hidden' }}
      >
        <View style={{ height: 6, width: `${percent}%`, backgroundColor: hero.fill }} />
      </View>
      <AppText testID="hero-source-meta" size={12} lineHeight={16} color={hero.meta}>
        {sourceMetaText}
      </AppText>
      {preReminderMinutes > 0 ? (
        <View style={[pill, { alignSelf: 'flex-start' }]}>
          <Bell size={14} color={hero.meta} strokeWidth={1.75} />
          <AppText font="sansSemiBold" size={12} lineHeight={16} color={hero.meta}>
            {t('prayer.preReminderActive', { minutes: preReminderMinutes })}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
