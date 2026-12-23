import type { ObligatoryPrayerKey, ResolvedPrayerDay, ResolvedPrayerEntry } from './types';

export const ALL_PRAYER_KEYS = ['subuh', 'terbit', 'dzuhur', 'ashr', 'maghrib', 'isya'] as const;
export const OBLIGATORY_PRAYER_KEYS = ALL_PRAYER_KEYS.filter((key) => key !== 'terbit');

type ObligatoryPrayerEntry = ResolvedPrayerEntry & { key: ObligatoryPrayerKey };
type DayBucket = 'yesterday' | 'today' | 'tomorrow';
type TaggedEntry = { entry: ObligatoryPrayerEntry; dayBucket: DayBucket };

export type ScheduleSnapshot = {
  nextPrayer: ObligatoryPrayerEntry;
  previousPrayer: ObligatoryPrayerEntry;
  activePrayerKey: ObligatoryPrayerKey;
  nextPrayerDayBucket: DayBucket;
  isNextTomorrow: boolean;
  remainingMs: number;
  progress: number;
  isFridayHighlighted: boolean;
};

function obligatoryEntry(day: ResolvedPrayerDay, key: ObligatoryPrayerKey): ObligatoryPrayerEntry {
  return { ...day.prayers[key], key };
}

function collectDayEntries(day: ResolvedPrayerDay, dayBucket: DayBucket): TaggedEntry[] {
  return OBLIGATORY_PRAYER_KEYS.map((key) => ({
    entry: obligatoryEntry(day, key),
    dayBucket,
  }));
}

export function resolveScheduleSnapshot({
  nowMs, today, tomorrow, yesterday,
}: {
  nowMs: number;
  today: ResolvedPrayerDay;
  tomorrow: ResolvedPrayerDay;
  yesterday: ResolvedPrayerDay;
}): ScheduleSnapshot {
  // Include all obligatory prayers from yesterday, today, and tomorrow so high-latitude
  // post-midnight Maghrib/Isya instants from yesterday remain adjacent on the rolled-over day.
  const timeline = [
    ...collectDayEntries(yesterday, 'yesterday'),
    ...collectDayEntries(today, 'today'),
    ...collectDayEntries(tomorrow, 'tomorrow'),
  ].sort((a, b) => a.entry.epochMs - b.entry.epochMs);

  const nextIndex = timeline.findIndex((item) => item.entry.epochMs > nowMs);
  const fallbackLast = timeline[timeline.length - 1]!;
  const fallbackFirst = timeline[0]!;
  const nextItem = nextIndex === -1 ? fallbackLast : (timeline[nextIndex] ?? fallbackLast);
  const previousItem =
    nextIndex === -1
      ? (timeline[timeline.length - 2] ?? fallbackLast)
      : (timeline[nextIndex - 1] ?? fallbackFirst);

  const durationMs = nextItem.entry.epochMs - previousItem.entry.epochMs;

  return {
    nextPrayer: nextItem.entry,
    previousPrayer: previousItem.entry,
    activePrayerKey: previousItem.entry.key,
    nextPrayerDayBucket: nextItem.dayBucket,
    isNextTomorrow: nextItem.dayBucket === 'tomorrow',
    remainingMs: Math.max(0, nextItem.entry.epochMs - nowMs),
    progress: durationMs > 0 ? Math.max(0, Math.min(1, (nowMs - previousItem.entry.epochMs) / durationMs)) : 0,
    isFridayHighlighted: today.weekday === 5 && today.jumat !== null && nowMs < today.jumat.endEpochMs,
  };
}
