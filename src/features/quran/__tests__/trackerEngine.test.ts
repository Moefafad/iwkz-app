import {
  computeTrackerSummary,
  isDatePaused,
  resolveTrackerDateKey,
  shiftDateKey,
} from '../trackerEngine';
import type { QuranDailyPageGoal } from '../../settings/types';
import type { QuranStreakPauseRecord } from '../types';

function pagesOn(...dateKeys: string[]) {
  return dateKeys.flatMap((dateKey) =>
    [1, 2].map((pageNumber) => ({ dateKey, pageNumber, loggedAt: 0 })),
  );
}

function goalsOn(pageGoal: QuranDailyPageGoal, ...dateKeys: string[]) {
  return dateKeys.map((dateKey) => ({ dateKey, pageGoal, updatedAt: 0 }));
}

const completedDates = ['2026-12-15', '2026-12-16', '2026-12-17'];
const openPause: QuranStreakPauseRecord = {
  id: 1,
  startDate: '2026-12-17',
  endDate: null,
  createdAt: 0,
};

function summarize(overrides: Partial<Parameters<typeof computeTrackerSummary>[0]> = {}) {
  return computeTrackerSummary({
    todayDateKey: '2026-12-17',
    logs: pagesOn(...completedDates),
    goals: [],
    pauses: [],
    fallbackGoal: 2,
    ...overrides,
  });
}

test('counts three consecutive completed days and returns unique sorted pages', () => {
  const logs = pagesOn(...completedDates).reverse();
  expect(summarize({ logs: [...logs, { dateKey: '2026-12-17', pageNumber: 2, loggedAt: 0 }] })).toMatchObject({
    todayPages: [1, 2],
    todayPagesCount: 2,
    todayGoal: 2,
    todayStatus: 'completed',
    currentStreak: 3,
  });
});

test('keeps yesterday’s streak while today is pending', () => {
  expect(summarize({ logs: pagesOn('2026-12-16') })).toMatchObject({
    currentStreak: 1,
    todayStatus: 'pending',
  });
});

test('excuses five unopened days during an open pause', () => {
  expect(summarize({
    todayDateKey: '2026-12-21',
    logs: pagesOn('2026-12-15', '2026-12-16'),
    pauses: [openPause],
  })).toMatchObject({
    currentStreak: 2,
    isPausedToday: true,
    todayStatus: 'paused',
    activePause: openPause,
  });
});

test('keeps yesterday’s streak after the same-day pause row is deleted', () => {
  const logs = pagesOn('2026-12-16');
  expect(summarize({ logs, pauses: [openPause] }).todayStatus).toBe('paused');
  expect(summarize({ logs })).toMatchObject({
    currentStreak: 1,
    isPausedToday: false,
    todayStatus: 'pending',
    activePause: null,
  });
});

test('preserves completed days when today’s goal rises from 2 to 10', () => {
  expect(summarize({
    todayDateKey: '2026-12-18',
    goals: [...goalsOn(2, ...completedDates), ...goalsOn(10, '2026-12-18')],
    fallbackGoal: 10,
  })).toMatchObject({ currentStreak: 3, todayGoal: 10, todayStatus: 'pending' });
});

test('preserves missed days when today’s goal drops from 10 to 2', () => {
  expect(summarize({
    todayDateKey: '2026-12-18',
    goals: [...goalsOn(10, ...completedDates), ...goalsOn(2, '2026-12-18')],
  }).currentStreak).toBe(0);
});

test('returns zero for empty logs even during an ancient open pause', () => {
  expect(summarize({
    logs: [],
    pauses: [{ ...openPause, startDate: '2020-01-01' }],
  }).currentStreak).toBe(0);
});

test('uses the Berlin date unless auto mode has a location and uses the fallback', () => {
  const params = {
    nowMs: Date.parse('2026-12-22T23:30:00Z'),
    effectivePrayerSource: 'adhan-fallback' as const,
    hasLastKnownLocation: true,
    deviceTimeZone: 'America/New_York',
  };
  expect(resolveTrackerDateKey({ ...params, locationMode: 'berlin' })).toBe('2026-12-23');
  expect(resolveTrackerDateKey({ ...params, locationMode: 'auto' })).toBe('2026-12-22');
  expect(resolveTrackerDateKey({
    ...params, locationMode: 'auto', hasLastKnownLocation: false,
  })).toBe('2026-12-23');
});

test('shifts across DST boundaries using calendar days', () => {
  expect(shiftDateKey('2026-03-29', 1)).toBe('2026-03-30');
  expect(shiftDateKey('2026-10-26', -1)).toBe('2026-10-25');
});

test('includes both boundaries of a closed pause', () => {
  const pauses = [{ ...openPause, endDate: '2026-12-19' }];
  expect(isDatePaused('2026-12-16', pauses)).toBe(false);
  expect(isDatePaused('2026-12-17', pauses)).toBe(true);
  expect(isDatePaused('2026-12-19', pauses)).toBe(true);
  expect(isDatePaused('2026-12-20', pauses)).toBe(false);
});

test('protects the resume day without reporting an active pause', () => {
  const inputs = {
    logs: pagesOn('2026-12-17'),
    pauses: [{ ...openPause, startDate: '2026-12-18', endDate: '2026-12-22' }],
  };
  expect(summarize({ ...inputs, todayDateKey: '2026-12-22' })).toMatchObject({
    activePause: null, isPausedToday: false, todayStatus: 'paused', currentStreak: 1,
  });
  expect(summarize({ ...inputs, todayDateKey: '2026-12-23' })).toMatchObject({
    todayStatus: 'pending', currentStreak: 1,
  });
});
