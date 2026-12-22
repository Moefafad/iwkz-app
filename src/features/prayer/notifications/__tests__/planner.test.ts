import datasetJson from '../../../../../assets/data/iwkz-prayer-berlin.json';
import type { PrayerAlerts } from '@/features/settings/types';

import type { IwkzPrayerDataset } from '../../types';
import { buildTriggerWindowPlan, countDailyAlertSlots } from '../planner';
import { MAX_ACTIVE_TRIGGERS, MAX_PLANNING_DAYS, NOTIFICATION_CHANNELS, SAFEGUARD_TRIGGER_ID } from '../types';

const off: PrayerAlerts = {
  subuh: 'off', terbit: 'off', dzuhur: 'off', ashr: 'off', maghrib: 'off', isya: 'off',
};
const all: PrayerAlerts = {
  subuh: 'adhan', terbit: 'standard', dzuhur: 'adhan', ashr: 'standard', maghrib: 'adhan', isya: 'standard',
};
const copy = {
  prayerTitle: (key: string) => key,
  prayerBody: (_key: string, time: string) => time,
  preReminderTitle: (key: string, minutes: number) => `${key} in ${minutes}`,
  preReminderBody: (_key: string, time: string) => time,
  safeguardTitle: () => 'Refresh prayer alerts',
  safeguardBody: () => 'Open the app',
  testTitle: () => 'Test',
  testBody: () => 'Test alert',
  channels: { adhan: 'Adhan', standard: 'Standard', silent: 'Silent', reminder: 'Reminder' },
};

function plan(overrides: Partial<Parameters<typeof buildTriggerWindowPlan>[0]> = {}) {
  return buildTriggerWindowPlan({
    dataset: datasetJson as IwkzPrayerDataset,
    nowMs: Date.UTC(2026, 2, 28),
    effectiveSource: 'iwkz-berlin',
    lastKnownLocation: null,
    alerts: all,
    preReminderMinutes: 10,
    copy,
    ...overrides,
  });
}

it('reserves one of the 45 slots for the safeguard with all 11 daily alerts enabled', () => {
  const result = plan({ maxTriggers: 200 });
  expect(result.slotsPerDay).toBe(11);
  expect(result.triggers).toHaveLength(MAX_ACTIVE_TRIGGERS);
  expect(result.triggers.at(-1)).toMatchObject({
    id: SAFEGUARD_TRIGGER_ID,
    timestampMs: (result.triggers.at(-2)?.timestampMs ?? 0) + 60_000,
  });
  expect(new Set(result.triggers.map(({ id }) => id)).size).toBe(result.triggers.length);
  expect(result.safeguardIncluded).toBe(true);
});

it('extends low-volume coverage through the planning horizon', () => {
  const result = plan({ alerts: { ...off, subuh: 'standard' } });
  expect(result.slotsPerDay).toBe(2);
  expect(result.coveredDays).toBe(MAX_PLANNING_DAYS + 1);
  expect(result.triggers.length).toBeLessThanOrEqual(MAX_ACTIVE_TRIGGERS);
});

it('omits the safeguard with no content', () => {
  expect(plan({ alerts: off })).toEqual({
    triggers: [], slotsPerDay: 0, coveredDays: 0, safeguardIncluded: false, usedFallbackUnavailable: false,
  });
  expect(plan({ maxTriggers: 1 })).toMatchObject({ triggers: [], safeguardIncluded: false });
});

it('uses standard sound for Syuruq even with a malformed setting and skips its pre-reminder', () => {
  const alerts = { ...off, terbit: 'adhan' } as unknown as PrayerAlerts;
  expect(countDailyAlertSlots(alerts, 15)).toBe(1);
  const result = plan({ alerts, maxDays: 0 });
  expect(result.triggers).toHaveLength(2);
  expect(result.triggers[0]).toMatchObject({
    kind: 'prayer', prayerKey: 'terbit', channelId: NOTIFICATION_CHANNELS.standard, sound: 'default',
  });
});

it('schedules tomorrow Subuh first after Isya', () => {
  expect(plan({ nowMs: Date.UTC(2026, 2, 28, 22), preReminderMinutes: 0 }).triggers[0])
    .toMatchObject({ dateKey: '2026-03-29', prayerKey: 'subuh', timestampMs: Date.UTC(2026, 2, 29, 2, 49) });
});

it.each([
  ['spring', '2026-03-28', '2026-03-29', Date.UTC(2026, 2, 28, 2, 52), Date.UTC(2026, 2, 29, 2, 49)],
  ['autumn', '2026-10-24', '2026-10-25', Date.UTC(2026, 9, 24, 3, 53), Date.UTC(2026, 9, 25, 3, 55)],
])('steps across %s DST in exact Berlin instants', (_season, start, end, firstMs, secondMs) => {
  const result = plan({
    nowMs: Date.parse(`${start}T00:00:00Z`),
    alerts: { ...off, subuh: 'standard' },
    preReminderMinutes: 0,
    maxDays: 1,
  });
  expect(result.triggers.filter(({ kind }) => kind === 'prayer').map(({ dateKey, timestampMs }) => [dateKey, timestampMs]))
    .toEqual([[start, firstMs], [end, secondMs]]);
});

it('includes Trondheim Isya from the previous calculation day at 00:07', () => {
  const result = plan({
    nowMs: Date.UTC(2026, 5, 21, 22, 2),
    effectiveSource: 'adhan-fallback',
    lastKnownLocation: { lat: 63.43, lon: 10.39, cityName: null, updatedAtMs: 0 },
    timeZone: 'Europe/Oslo',
  });
  expect(result.usedFallbackUnavailable).toBe(false);
  expect(result.triggers[0]).toMatchObject({
    id: 'iwkz-prayer:2026-06-21:isya:main', timestampMs: Date.UTC(2026, 5, 21, 22, 7), body: '00:07',
  });
});

it('replaces unavailable Tromsø polar days with a complete Berlin plan', () => {
  const nowMs = Date.UTC(2026, 5, 21, 12);
  const result = plan({
    nowMs, effectiveSource: 'adhan-fallback', timeZone: 'Europe/Oslo',
    lastKnownLocation: { lat: 69.65, lon: 18.96, cityName: null, updatedAtMs: 0 },
  });
  expect(result).toEqual({ ...plan({ nowMs }), usedFallbackUnavailable: true });
});

it('drops trailing pre-reminders when the cap excludes their main triggers', () => {
  const result = plan({ alerts: { ...off, subuh: 'standard' }, maxTriggers: 4 });
  expect(result.triggers.map(({ kind }) => kind)).toEqual(['pre-reminder', 'prayer', 'safeguard']);
});

it('keeps the remaining local Tromso days before the May polar transition', () => {
  const result = plan({
    nowMs: Date.UTC(2026, 4, 15, 2),
    effectiveSource: 'adhan-fallback',
    timeZone: 'Europe/Oslo',
    lastKnownLocation: { lat: 69.65, lon: 18.96, cityName: null, updatedAtMs: 0 },
    alerts: { ...off, dzuhur: 'standard' },
    preReminderMinutes: 0,
  });

  expect(result).toMatchObject({ coveredDays: 3, safeguardIncluded: true, usedFallbackUnavailable: false });
  expect(result.triggers.slice(0, -1).map(({ dateKey, body }) => [dateKey, body])).toEqual([
    ['2026-05-15', '12:42'],
    ['2026-05-16', '12:42'],
    ['2026-05-17', '12:42'],
  ]);
  expect(result.triggers.at(-1)).toMatchObject({
    id: SAFEGUARD_TRIGGER_ID, timestampMs: Date.UTC(2026, 4, 17, 10, 43),
  });
});
