import {
  formatEpochInTimeZone,
  getBerlinCalendarParts,
  getDeviceTimeZone,
} from '../prayer/berlinTime';
import type { EffectivePrayerSource, LocationMode, QuranDailyPageGoal } from '../settings/types';
import type { QuranDailyGoalRecord, QuranReadingLogRecord, QuranStreakPauseRecord } from './types';

export type TrackerDayStatus = 'completed' | 'paused' | 'pending' | 'missed';

export interface TrackerSummary {
  todayDateKey: string;
  todayPages: number[];
  todayPagesCount: number;
  todayGoal: QuranDailyPageGoal;
  todayStatus: 'completed' | 'paused' | 'pending';
  currentStreak: number;
  isPausedToday: boolean;
  activePause: QuranStreakPauseRecord | null;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const utcDate = new Date(`${dateKey}T00:00:00Z`);
  utcDate.setUTCDate(utcDate.getUTCDate() + deltaDays);
  return utcDate.toISOString().slice(0, 10);
}

export function resolveTrackerDateKey({
  nowMs,
  locationMode,
  effectivePrayerSource,
  hasLastKnownLocation,
  deviceTimeZone,
}: {
  nowMs: number;
  locationMode: LocationMode;
  effectivePrayerSource: EffectivePrayerSource;
  hasLastKnownLocation: boolean;
  deviceTimeZone?: string;
}): string {
  if (locationMode === 'auto' && effectivePrayerSource === 'adhan-fallback' && hasLastKnownLocation) {
    return formatEpochInTimeZone(nowMs, deviceTimeZone ?? getDeviceTimeZone()).dateKey;
  }
  return getBerlinCalendarParts(nowMs).dateKey;
}

function coversDate(dateKey: string, { startDate, endDate }: QuranStreakPauseRecord): boolean {
  return startDate <= dateKey && (endDate === null || dateKey <= endDate);
}

export function isDatePaused(dateKey: string, pauses: readonly QuranStreakPauseRecord[]): boolean {
  return pauses.some((pause) => coversDate(dateKey, pause));
}

export function computeTrackerSummary({
  todayDateKey,
  logs,
  goals,
  pauses,
  fallbackGoal,
}: {
  todayDateKey: string;
  logs: readonly QuranReadingLogRecord[];
  goals: readonly QuranDailyGoalRecord[];
  pauses: readonly QuranStreakPauseRecord[];
  fallbackGoal: QuranDailyPageGoal;
}): TrackerSummary {
  const pagesByDate = new Map<string, Set<number>>();
  let earliestLogDate = logs[0]?.dateKey;
  for (const { dateKey, pageNumber } of logs) {
    if (earliestLogDate === undefined || dateKey < earliestLogDate) earliestLogDate = dateKey;
    let pages = pagesByDate.get(dateKey);
    if (!pages) {
      pages = new Set<number>();
      pagesByDate.set(dateKey, pages);
    }
    pages.add(pageNumber);
  }

  const goalByDate = new Map(goals.map(({ dateKey, pageGoal }) => [dateKey, pageGoal]));
  const todayPages = [...(pagesByDate.get(todayDateKey) ?? [])].sort((a, b) => a - b);
  const todayGoal = goalByDate.get(todayDateKey) ?? fallbackGoal;
  const activePause = pauses.find((pause) => coversDate(todayDateKey, pause)) ?? null;
  const isPausedToday = activePause !== null;
  const todayStatus = todayPages.length >= todayGoal ? 'completed' : isPausedToday ? 'paused' : 'pending';

  const summary: TrackerSummary = {
    todayDateKey,
    todayPages,
    todayPagesCount: todayPages.length,
    todayGoal,
    todayStatus,
    currentStreak: 0,
    isPausedToday,
    activePause,
  };
  if (earliestLogDate === undefined) return summary;

  let currentStreak = todayStatus === 'completed' ? 1 : 0;
  for (let cursor = shiftDateKey(todayDateKey, -1); cursor >= earliestLogDate; cursor = shiftDateKey(cursor, -1)) {
    const goal = goalByDate.get(cursor) ?? fallbackGoal;
    if ((pagesByDate.get(cursor)?.size ?? 0) >= goal) {
      currentStreak += 1;
    } else if (!isDatePaused(cursor, pauses)) {
      break;
    }
  }
  return { ...summary, currentStreak };
}
