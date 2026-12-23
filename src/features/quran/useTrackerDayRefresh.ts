import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { berlinWallClockToEpochMs, getBerlinCalendarParts, getDeviceTimeZone } from '../prayer/berlinTime';
import { useSettingsStore } from '../settings/store';
import { usesDeviceTrackerDay } from './trackerEngine';
import { useQuranStore } from './useQuranStore';

function msUntilTrackerMidnight(nowMs: number): number {
  const { locationMode, effectivePrayerSource, lastKnownLocation } = useSettingsStore.getState();
  const useDeviceDay = usesDeviceTrackerDay({
    locationMode, effectivePrayerSource, hasLastKnownLocation: lastKnownLocation !== null,
  });
  if (useDeviceDay && getDeviceTimeZone() !== 'Europe/Berlin') {
    return new Date(nowMs).setHours(24, 0, 0, 0) - nowMs;
  }

  const { year, month, day } = getBerlinCalendarParts(nowMs);
  // Normalize tomorrow before resolving its offset, since a DST transition can fall between now and midnight.
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));
  return berlinWallClockToEpochMs(
    tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), 0, 0,
  ) - nowMs;
}

export function useTrackerDayRollover(enabled: boolean): () => void {
  const goal = useSettingsStore((s) => s.quranDailyPageGoal);
  const paused = useSettingsStore((s) => s.quranStreakPaused);
  const locationMode = useSettingsStore((s) => s.locationMode);
  const source = useSettingsStore((s) => s.effectivePrayerSource);
  const location = useSettingsStore((s) => s.lastKnownLocation);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const refresh = useCallback(function refresh() {
    clearTimeout(timer.current);
    const nowMs = Date.now();
    useQuranStore.getState().refreshTrackerSummary(nowMs);
    timer.current = setTimeout(refresh, msUntilTrackerMidnight(nowMs));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer.current);
      subscription.remove();
    };
  }, [enabled, goal, paused, locationMode, source, location, refresh]);

  return refresh;
}

export function useTrackerDayRefresh(): void {
  const refresh = useTrackerDayRollover(true);
  useFocusEffect(refresh);
}
