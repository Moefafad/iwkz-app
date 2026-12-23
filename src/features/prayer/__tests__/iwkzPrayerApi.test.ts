import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

import datasetJson from '../../../../assets/data/iwkz-prayer-berlin.json';
import { DEFAULT_PRAYER_ALERTS, useSettingsStore } from '@/features/settings/store';
import { checkInternetReachable } from '@/lib/network';

import { berlinWallClockToEpochMs } from '../berlinTime';
import { gregorianToHijri, resolveShiftedTabularHijri } from '../hijri';
import { computeLiveHijriDeltaDays, LIVE_HIJRI_DELTA_MAX_AGE_DAYS } from '../iwkzPrayerCache';
import {
  IWKZ_PRAYER_TIME_URL, LIVE_PRAYER_MAX_DAYS, LIVE_PRAYER_TIMEOUT_MS, LIVE_PRAYER_TTL_MS,
  mapHijriMonthName, parseIwkzLivePrayerPayload, refreshIwkzLivePrayer,
  useIwkzLivePrayerSync, useLivePrayerStore,
} from '../iwkzPrayerApi';
import * as notifications from '../notifications/controller';
import { buildTriggerWindowPlan } from '../notifications/planner';
import { resolveIwkzBerlinDay } from '../resolveIwkzBerlinDay';
import type { IwkzPrayerDataset } from '../types';

jest.mock('@/lib/network', () => ({ checkInternetReachable: jest.fn() }));

const nowMs = Date.UTC(2026, 11, 23);
const dataset = datasetJson as IwkzPrayerDataset;
const dateKey = '2026-12-23';
const payload = {
  date: '23.12', year: 2026, month: 12, day: 23,
  subuh: '6:08', terbit: '8:09', dzuhur: '12:10', ashr: '13:43', maghrib: '16:02', isya: '17:49',
  hijriahDate: 14, hijriahMonth: 'Rajab', hijriahYear: 1448,
};
const summerPayload = {
  ...payload,
  date: '21.06', month: 6, day: 21,
  hijriahDate: 5, hijriahMonth: 'Muharram',
  subuh: '3:15', terbit: '4:43', dzuhur: '13:09', ashr: '17:29', maghrib: '21:34', isya: '23:03',
};
const internet = jest.mocked(checkInternetReachable);
const fetchPrayer = () => jest.mocked(globalThis.fetch);
const response = (raw: unknown = payload) => new Response(JSON.stringify(raw));

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(nowMs);
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => response());
  useSettingsStore.getState().resetSettings();
  useLivePrayerStore.getState().reset();
  internet.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.each([
  [summerPayload, '03:15', Date.UTC(2026, 5, 21, 1, 15), 'CEST', 'MUHARRAM'],
  [payload, '06:08', Date.UTC(2026, 11, 23, 5, 8), 'CET', 'RAJAB'],
])('resolves %p as Berlin wall-clock times', (raw, displayTime, epochMs, timezoneAbbr, hijriMonth) => {
  const entry = parseIwkzLivePrayerPayload(raw, nowMs)!;
  const live = resolveIwkzBerlinDay(entry, dataset, { [entry.dateKey]: entry });
  expect(live).toMatchObject({
    timezoneAbbr, isLiveOnline: true,
    prayers: { subuh: { displayTime, epochMs } },
    hijri: { day: raw.hijriahDate, month: hijriMonth, year: 1448, source: 'iwkz-override' },
  });
  const hour = Number(displayTime.slice(0, 2));
  expect(berlinWallClockToEpochMs(raw.year, raw.month, raw.day, hour, Number(displayTime.slice(3)))).toBe(epochMs);
});

it('keeps the mosque Friday service time when the six prayers come from the API', () => {
  const input = { ...summerPayload, date: '19.06', day: 19 };
  const entry = parseIwkzLivePrayerPayload(input, nowMs)!;
  const live = resolveIwkzBerlinDay(entry, dataset, { [entry.dateKey]: entry });
  expect(live.jumat).toMatchObject({ displayTime: '13:30', epochMs: Date.UTC(2026, 5, 19, 11, 30) });
  expect(live.jumat).toEqual(resolveIwkzBerlinDay(entry, dataset).jumat);
});

it.each([
  ['Muḥarram', 'MUHARRAM'], ['Safar', 'SAFAR'], ["Rabi' al-Awwal", 'RABI_AL_AWWAL'],
  ['Rabi al-Thani', 'RABI_AL_THANI'], ['Jumada al-Awwal', 'JUMADA_AL_AWWAL'],
  ['Jumada al-Thani', 'JUMADA_AL_THANI'], ['Rajab', 'RAJAB'], ['  Sha’ban ', 'SHABAN'],
  ['Ramadan', 'RAMADAN'], ['Shawwal', 'SHAWWAL'], ["Dhu al-Qi'dah", 'DHU_AL_QADAH'],
  ['Dhu al-Hijjah', 'DHU_AL_HIJJAH'], ['Dhul Qaʿdah', 'DHU_AL_QADAH'],
  ['Rabi ul Akhir', 'RABI_AL_THANI'], ['Jumada Al-Akhirah', 'JUMADA_AL_THANI'],
  ['Zul Hijjah', 'DHU_AL_HIJJAH'], ['Sha`ban', 'SHABAN'],
  ['Muharam', 'MUHARRAM'], ['Rabiulawal', 'RABI_AL_AWWAL'], ['Rabiulakhir', 'RABI_AL_THANI'],
  ['Jumadil Awal', 'JUMADA_AL_AWWAL'], ['Jumadil Akhir', 'JUMADA_AL_THANI'],
  ['Syaban', 'SHABAN'], ['Syawal', 'SHAWWAL'], ['Dzulqadah', 'DHU_AL_QADAH'],
  ['Dzulkaidah', 'DHU_AL_QADAH'], ['Dzulqaidah', 'DHU_AL_QADAH'],
  ['Dzulhijjah', 'DHU_AL_HIJJAH'], ['Zulhijah', 'DHU_AL_HIJJAH'],
  ['Schaban', 'SHABAN'], ['Schawwal', 'SHAWWAL'], ['Radschab', 'RAJAB'],
  ['Dhul-Hiddscha', 'DHU_AL_HIJJAH'], ['Dhu al-Hiddscha', 'DHU_AL_HIJJAH'],
  ['Dhul-Qaʿda', 'DHU_AL_QADAH'], ['Dhu al-Qada', 'DHU_AL_QADAH'],
  ['Dschumada al-Ula', 'JUMADA_AL_AWWAL'], ['Dschumada l-Ula', 'JUMADA_AL_AWWAL'],
  ['Dschumada al-Akhira', 'JUMADA_AL_THANI'], ['Dschumada l-Achira', 'JUMADA_AL_THANI'],
  ['مُحَرَّم', 'MUHARRAM'], ['صَفَر', 'SAFAR'], ['ربيع الأوّل', 'RABI_AL_AWWAL'],
  ['ربيع الآخِر', 'RABI_AL_THANI'], ['ربيع الثاني', 'RABI_AL_THANI'],
  ['جُمَادَى الأُولَى', 'JUMADA_AL_AWWAL'], ['جمادى الأول', 'JUMADA_AL_AWWAL'],
  ['جُمَادَى الآخِرَة', 'JUMADA_AL_THANI'], ['جمادى الثاني', 'JUMADA_AL_THANI'],
  ['رَجَب', 'RAJAB'], ['شَعْبَان', 'SHABAN'], ['رَمَضَان', 'RAMADAN'],
  ['شَوَّال', 'SHAWWAL'], ['ذُو الْقَـعْدَة', 'DHU_AL_QADAH'], ['ذو الحجه', 'DHU_AL_HIJJAH'],
])('maps Hijri month %s to %s', (name, key) => {
  expect(mapHijriMonthName(name)).toBe(key);
});

it('drops an implausible Hijri date and keeps all six live prayer times', () => {
  const entry = parseIwkzLivePrayerPayload({ ...payload, hijriahDate: 28 }, nowMs);
  expect(entry).toMatchObject({
    dateKey,
    times: { subuh: '06:08', terbit: '08:09', dzuhur: '12:10', ashr: '13:43', maghrib: '16:02', isya: '17:49' },
  });
  expect(entry).not.toHaveProperty('hijri');
});

it.each([
  [2026, 12, 23, 'Rajab', 11, 1448, 'RAJAB'],
  [2026, 12, 23, 'Rajab', 15, 1448, 'RAJAB'],
  [2026, 2, 18, 'Syaban', 30, 1447, 'SHABAN'],
  [2027, 6, 6, 'Dzulhijjah', 30, 1448, 'DHU_AL_HIJJAH'],
])('keeps plausible live Hijri dates on %i/%i/%i (%s %i)', (
  year, month, day, hijriahMonth, hijriahDate, hijriahYear, hijriMonth,
) => {
  const entry = parseIwkzLivePrayerPayload({
    ...payload, year, month, day, hijriahMonth, hijriahDate, hijriahYear,
  }, nowMs);
  expect(entry?.hijri).toEqual({ day: hijriahDate, month: hijriMonth, year: hijriahYear });
});

it.each([
  { hijriahMonth: 'unknown' }, { hijriahMonth: undefined }, { hijriahDate: 31 },
  { hijriahDate: '14' }, { hijriahYear: 1399 },
])('falls back to dataset and tabular Hijri when the live fields are invalid (%p)', (overrides) => {
  const entry = parseIwkzLivePrayerPayload({ ...payload, ...overrides }, nowMs)!;
  expect(entry.hijri).toBeUndefined();
  const liveDays = { [dateKey]: entry };
  expect(resolveIwkzBerlinDay(nowMs, { ...dataset, hijriOverrides: {} }, liveDays).hijri)
    .toEqual(gregorianToHijri(2026, 12, 23));
  const bundledHijri = { day: 10, month: 'RAJAB', year: 1448 } as const;
  expect(resolveIwkzBerlinDay(nowMs, { ...dataset, hijriOverrides: { [dateKey]: bundledHijri } }, liveDays).hijri)
    .toEqual({ ...bundledHijri, source: 'iwkz-override' });
});

it.each([
  null, { ...payload, isya: undefined }, { ...payload, subuh: '24:00' },
  { ...payload, subuh: '6:60' }, { ...payload, subuh: '6:8' }, { ...payload, subuh: '8:09' },
  { ...payload, month: 2, day: 29 },
])('rejects invalid data and preserves the existing cache (%p)', async (raw) => {
  const entry = parseIwkzLivePrayerPayload(payload, nowMs)!;
  useLivePrayerStore.getState().setLiveDay(entry);
  fetchPrayer().mockResolvedValueOnce(response(raw));

  await expect(refreshIwkzLivePrayer({ force: true, nowMs })).resolves.toEqual({
    updated: false, reason: 'invalid-payload',
  });
  expect(useLivePrayerStore.getState().days).toEqual({ [dateKey]: entry });
});

it('accepts and strips additional public API fields', async () => {
  const raw = { ...payload, updatedAt: '2026-12-23T00:00:00Z', unexpected: true };
  fetchPrayer().mockResolvedValueOnce(response(raw));

  await expect(refreshIwkzLivePrayer({ nowMs })).resolves.toEqual({ updated: true, reason: 'updated' });
  expect(useLivePrayerStore.getState().days[dateKey]).toEqual(parseIwkzLivePrayerPayload(payload, nowMs));
});

it.each([
  [
    'a summer schedule shifted an extra hour for DST',
    { ...summerPayload, subuh: '4:15', terbit: '5:43', dzuhur: '14:09', ashr: '18:33', maghrib: '22:34', isya: '23:52' },
    Date.UTC(2026, 5, 21),
  ],
  ['a schedule from the far future', { ...payload, year: 2099 }, nowMs],
  ['a schedule 36 minutes off even for sunrise alone', { ...payload, terbit: '8:52', dzuhur: '12:22' }, nowMs],
] as const)('rejects %s without caching it', async (_label, raw, currentTime) => {
  fetchPrayer().mockResolvedValueOnce(response(raw));

  await expect(refreshIwkzLivePrayer({ nowMs: currentTime })).resolves.toEqual({ updated: false, reason: 'invalid-payload' });
  expect(useLivePrayerStore.getState().days).toEqual({});
});

it('accepts a realistic summer drift on the next Berlin calendar date', async () => {
  fetchPrayer().mockResolvedValueOnce(response({
    ...summerPayload, subuh: '3:22', terbit: '4:51', dzuhur: '13:18', ashr: '17:43', maghrib: '21:46', isya: '23:07',
  }));

  // Although UTC is still June 19, Berlin is already June 20.
  await expect(refreshIwkzLivePrayer({ nowMs: Date.UTC(2026, 5, 19, 22, 30) }))
    .resolves.toEqual({ updated: true, reason: 'updated' });
  expect(useLivePrayerStore.getState().days['2026-06-21']?.times.isya).toBe('23:07');
});

it('bounds a live Hijri offset to the 30-day calendar window on either side', () => {
  const entry = parseIwkzLivePrayerPayload({
    ...payload, month: 2, day: 17, hijriahMonth: 'Ramadan', hijriahDate: 1, hijriahYear: 1447,
  }, nowMs)!;
  const liveDays = { [entry.dateKey]: entry };

  expect(LIVE_HIJRI_DELTA_MAX_AGE_DAYS).toBe(30);
  expect(computeLiveHijriDeltaDays(liveDays, '2026-01-18')).toBe(1);
  expect(computeLiveHijriDeltaDays(liveDays, '2026-03-19')).toBe(1);
  expect(computeLiveHijriDeltaDays(liveDays, '2026-01-17')).toBe(0);
  expect(computeLiveHijriDeltaDays(liveDays, '2026-03-20')).toBe(0);
  expect(computeLiveHijriDeltaDays(undefined, entry.dateKey)).toBe(0);
});

it('uses the newest cached Hijri date rather than the most recently fetched entry', () => {
  const older = parseIwkzLivePrayerPayload({
    ...payload, month: 2, day: 17, hijriahMonth: 'Ramadan', hijriahDate: 1, hijriahYear: 1447,
  }, nowMs)!;
  const newer = parseIwkzLivePrayerPayload({
    ...payload, month: 2, day: 18, hijriahMonth: 'Syaban', hijriahDate: 29, hijriahYear: 1447,
  }, nowMs - 1)!;
  const withoutHijri = { ...newer, dateKey: '2026-02-19', day: 19, hijri: undefined };

  expect(computeLiveHijriDeltaDays({
    [newer.dateKey]: newer, [older.dateKey]: older, [withoutHijri.dateKey]: withoutHijri,
  }, newer.dateKey)).toBe(-1);
});

it.each([
  [100, 1, 'RAMADAN'], [-100, 26, 'SHABAN'], [1.9, 29, 'SHABAN'], [-1.9, 27, 'SHABAN'],
] as const)('clamps and truncates a %s-day tabular shift', (delta, day, month) => {
  expect(resolveShiftedTabularHijri(2026, 2, 16, delta)).toMatchObject({ day, month, year: 1447 });
});

it.each([
  [2, 17, 'Ramadan', 1, 'RAMADAN', 2, 1],
  [2, 17, 'Syaban', 30, 'RAMADAN', 1, 0],
  [2, 18, 'Syaban', 30, 'RAMADAN', 1, -1],
  [2, 19, 'Syaban', 30, 'RAMADAN', 1, -2],
  [3, 21, 'Syawal', 1, 'SHAWWAL', 2, -1],
  [5, 27, 'Dzulhijjah', 9, 'DHU_AL_HIJJAH', 10, -1],
  [5, 26, 'Dzulhijjah', 10, 'DHU_AL_HIJJAH', 11, 1],
  [5, 29, 'Dzulhijjah', 13, 'DHU_AL_HIJJAH', 14, 1],
  [5, 28, 'Dzulhijjah', 13, 'DHU_AL_HIJJAH', 14, 2],
  [5, 31, 'Dzulhijjah', 12, 'DHU_AL_HIJJAH', 13, -2],
] as const)('keeps the calendar consecutive after live Gregorian %i/%i (%s %i)', (
  month, day, hijriahMonth, hijriahDate, nextMonth, nextDay, delta,
) => {
  const entry = parseIwkzLivePrayerPayload({
    ...payload, month, day, hijriahMonth, hijriahDate, hijriahYear: 1447,
  }, nowMs)!;
  const days = { [entry.dateKey]: entry };
  expect(resolveIwkzBerlinDay(entry, dataset, days).hijri).toEqual({ ...entry.hijri, source: 'iwkz-override' });
  expect(computeLiveHijriDeltaDays(days, entry.dateKey)).toBe(delta);
  expect(resolveIwkzBerlinDay(Date.UTC(entry.year, month - 1, day + 1), dataset, days).hijri)
    .toMatchObject({ month: nextMonth, day: nextDay, year: 1447, source: 'tabular-offline' });
});

it('keeps the calendar consecutive after an observed 30 Dzulhijjah in a tabular non-leap year', () => {
  expect(gregorianToHijri(2027, 6, 6)).toMatchObject({ day: 1, month: 'MUHARRAM', year: 1449 });
  const entry = parseIwkzLivePrayerPayload({
    ...payload, year: 2027, month: 6, day: 6, hijriahMonth: 'Dzulhijjah', hijriahDate: 30, hijriahYear: 1448,
  }, nowMs)!;
  const days = { [entry.dateKey]: entry };
  expect(resolveIwkzBerlinDay(entry, dataset, days).hijri)
    .toEqual({ day: 30, month: 'DHU_AL_HIJJAH', year: 1448, source: 'iwkz-override' });
  expect(computeLiveHijriDeltaDays(days, entry.dateKey)).toBe(-1);
  expect(resolveIwkzBerlinDay(Date.UTC(2027, 5, 7), dataset, days).hijri)
    .toEqual({ day: 1, month: 'MUHARRAM', year: 1449, source: 'tabular-offline' });
});

it('uses bundled times for an uncached Berlin date while offline', async () => {
  const past = parseIwkzLivePrayerPayload(summerPayload, Date.UTC(2026, 5, 21))!;
  useLivePrayerStore.getState().setLiveDay(past);
  internet.mockResolvedValue(false);
  await expect(refreshIwkzLivePrayer({ nowMs })).resolves.toEqual({ updated: false, reason: 'offline' });

  const day = resolveIwkzBerlinDay(nowMs, dataset, useLivePrayerStore.getState().days);
  expect(day.isLiveOnline).toBeFalsy();
  expect(day.prayers).toEqual(resolveIwkzBerlinDay(nowMs, dataset).prayers);
});

it('preserves the cache after HTTP errors, malformed JSON, and network failures', async () => {
  const entry = parseIwkzLivePrayerPayload(payload, nowMs)!;
  useLivePrayerStore.getState().setLiveDay(entry);
  fetchPrayer()
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(new Response('{'))
    .mockRejectedValueOnce(new TypeError('Network request failed'));

  for (const reason of ['http-error', 'invalid-payload', 'timeout-or-network']) {
    await expect(refreshIwkzLivePrayer({ force: true, nowMs })).resolves.toEqual({ updated: false, reason });
    expect(useLivePrayerStore.getState().days).toEqual({ [dateKey]: entry });
  }
});

it('aborts a timed-out request and keeps the cache available offline', async () => {
  jest.useFakeTimers();
  const entry = parseIwkzLivePrayerPayload(payload, nowMs)!;
  useLivePrayerStore.getState().setLiveDay(entry);
  let signal: AbortSignal | null | undefined;
  fetchPrayer().mockImplementationOnce((_url, options) => {
    signal = options?.signal;
    return new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new Error('Aborted')));
    });
  });
  const pending = refreshIwkzLivePrayer({ force: true, nowMs });
  await jest.advanceTimersByTimeAsync(LIVE_PRAYER_TIMEOUT_MS);
  await expect(pending).resolves.toEqual({ updated: false, reason: 'timeout-or-network' });
  expect(signal?.aborted).toBe(true);
  expect(useLivePrayerStore.getState().days).toEqual({ [dateKey]: entry });
  expect(jest.getTimerCount()).toBe(0);
});

it('skips a fresh cache, refetches stale or future timestamps, and supports forcing a refresh', async () => {
  await expect(refreshIwkzLivePrayer({ nowMs })).resolves.toEqual({ updated: true, reason: 'updated' });
  expect(fetchPrayer()).toHaveBeenLastCalledWith(IWKZ_PRAYER_TIME_URL, {
    method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit', signal: expect.anything(),
  });
  await expect(refreshIwkzLivePrayer({ nowMs: nowMs + LIVE_PRAYER_TTL_MS - 1 })).resolves.toEqual({
    updated: false, reason: 'fresh-cache',
  });
  expect(fetchPrayer()).toHaveBeenCalledTimes(1);
  expect(internet).toHaveBeenCalledTimes(1);
  await expect(refreshIwkzLivePrayer({ nowMs: nowMs + LIVE_PRAYER_TTL_MS + 1 })).resolves.toMatchObject({ updated: true });
  await expect(refreshIwkzLivePrayer({ nowMs })).resolves.toMatchObject({ updated: true });
  await expect(refreshIwkzLivePrayer({ nowMs, force: true })).resolves.toMatchObject({ updated: true });
  expect(fetchPrayer()).toHaveBeenCalledTimes(4);
});

it('deduplicates concurrent refreshes before checking internet reachability', async () => {
  const first = refreshIwkzLivePrayer({ nowMs });
  const second = refreshIwkzLivePrayer({ nowMs, force: true });
  const third = refreshIwkzLivePrayer({ nowMs });
  await expect(Promise.all([first, second, third])).resolves.toEqual(Array(3).fill({ updated: true, reason: 'updated' }));
  expect(internet).toHaveBeenCalledTimes(1);
  expect(fetchPrayer()).toHaveBeenCalledTimes(1);
});

it('prunes to the newest 14 calendar dates and restores them on hydration', () => {
  const { setLiveDay, hydrate } = useLivePrayerStore.getState();
  for (let day = 17; day >= 1; day -= 1) {
    setLiveDay(parseIwkzLivePrayerPayload({ ...payload, date: undefined, day }, nowMs + (17 - day))!);
  }
  useLivePrayerStore.setState({ days: {} });
  hydrate();
  const keys = Object.keys(useLivePrayerStore.getState().days).sort();
  expect(keys).toHaveLength(LIVE_PRAYER_MAX_DAYS);
  expect(keys.at(0)).toBe('2026-12-04');
  expect(keys.at(-1)).toBe('2026-12-17');
});

it('only fetches while enabled, in Berlin, and strictly reachable', async () => {
  const settings = useSettingsStore.getState();
  settings.setHomeLiveSyncEnabled(false);
  await expect(refreshIwkzLivePrayer({ force: true, nowMs })).resolves.toMatchObject({ reason: 'disabled' });
  settings.setHomeLiveSyncEnabled(true);
  settings.setLocationMode('auto');
  settings.setEffectivePrayerSource('adhan-fallback');
  await expect(refreshIwkzLivePrayer({ nowMs })).resolves.toMatchObject({ reason: 'non-berlin' });
  expect(internet).not.toHaveBeenCalled();
  settings.setEffectivePrayerSource('iwkz-berlin');
  internet.mockResolvedValue(false);
  await expect(refreshIwkzLivePrayer({ nowMs })).resolves.toMatchObject({ reason: 'offline' });
  expect(fetchPrayer()).not.toHaveBeenCalled();
});

it('returns offline after a hung connectivity probe and allows the next refresh', async () => {
  jest.useFakeTimers();
  let resolveProbe!: (value: boolean) => void;
  internet.mockReturnValueOnce(new Promise((resolve) => { resolveProbe = resolve; }));
  const pending = refreshIwkzLivePrayer({ nowMs });
  const result = jest.fn();
  void pending.then(result);
  try {
    await jest.advanceTimersByTimeAsync(2_999);
    expect(result).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(result).toHaveBeenCalledWith({ updated: false, reason: 'offline' });
    expect(fetchPrayer()).not.toHaveBeenCalled();
    await expect(refreshIwkzLivePrayer({ nowMs })).resolves.toEqual({ updated: true, reason: 'updated' });
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    resolveProbe(false);
    await pending;
  }
});

it('honors an opt-out while checking reachability before sending the request', async () => {
  let reachable!: (online: boolean) => void;
  internet.mockReturnValueOnce(new Promise((resolve) => { reachable = resolve; }));
  const pending = refreshIwkzLivePrayer({ nowMs });
  useSettingsStore.getState().setHomeLiveSyncEnabled(false);
  reachable(true);

  await expect(pending).resolves.toEqual({ updated: false, reason: 'disabled' });
  expect(fetchPrayer()).not.toHaveBeenCalled();
});

it('refreshes on mount, foreground, re-enable, and return to Berlin, and syncs notifications only on success', async () => {
  const remove = jest.fn();
  const listener = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove });
  const sync = jest.spyOn(notifications, 'syncPrayerNotifications').mockResolvedValue({
    scheduledCount: 0, degradedToInexact: false, plan: null, error: 'Test scheduler',
  });
  const view = await renderHook(useIwkzLivePrayerSync);
  await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
  const [, changeState] = listener.mock.calls[0]!;
  await act(async () => {
    changeState('background');
    changeState('active');
  });
  expect(fetchPrayer()).toHaveBeenCalledTimes(1);
  expect(sync).toHaveBeenCalledTimes(1);

  useLivePrayerStore.getState().reset();
  fetchPrayer().mockResolvedValueOnce(new Response(null, { status: 500 }));
  await act(async () => {
    changeState('background');
    changeState('active');
  });
  expect(fetchPrayer()).toHaveBeenCalledTimes(2);
  expect(sync).toHaveBeenCalledTimes(1);

  const settings = useSettingsStore.getState();
  await act(async () => { settings.setHomeLiveSyncEnabled(false); });
  expect(sync).toHaveBeenCalledTimes(1);
  await act(async () => { settings.setHomeLiveSyncEnabled(true); });
  expect(sync).toHaveBeenCalledTimes(2);

  useLivePrayerStore.getState().reset();
  await act(async () => {
    settings.setLocationMode('auto');
    settings.setEffectivePrayerSource('adhan-fallback');
  });
  expect(fetchPrayer()).toHaveBeenCalledTimes(3);
  await act(async () => { settings.setLocationMode('berlin'); });
  expect(sync).toHaveBeenCalledTimes(3);

  useLivePrayerStore.getState().reset();
  await view.unmount();
  expect(remove).toHaveBeenCalledTimes(1);
  settings.setHomeLiveSyncEnabled(false);
  settings.setHomeLiveSyncEnabled(true);
  expect(fetchPrayer()).toHaveBeenCalledTimes(4);
});

it('plans Berlin alerts from live times when supplied and uses bundled times otherwise', () => {
  const entry = parseIwkzLivePrayerPayload(summerPayload, Date.UTC(2026, 5, 21))!;
  const params = {
    nowMs: entry.fetchedAtMs, dataset, effectiveSource: 'iwkz-berlin' as const,
    lastKnownLocation: null, alerts: DEFAULT_PRAYER_ALERTS, preReminderMinutes: 0 as const,
    copy: notifications.buildNotificationCopy('en'),
  };
  const alert = (plan: ReturnType<typeof buildTriggerWindowPlan>) =>
    plan.triggers.find(({ prayerKey, dateKey }) => prayerKey === 'subuh' && dateKey === entry.dateKey);
  expect(alert(buildTriggerWindowPlan({ ...params, liveDays: { [entry.dateKey]: entry } }))).toMatchObject({
    timestampMs: Date.UTC(2026, 5, 21, 1, 15), body: expect.stringContaining('03:15'),
  });
  expect(alert(buildTriggerWindowPlan(params))?.timestampMs)
    .toBe(resolveIwkzBerlinDay(entry, dataset).prayers.subuh.epochMs);
});

it('uses the controller cache or supplied live days only when live sync is enabled', async () => {
  const entry = parseIwkzLivePrayerPayload(summerPayload, Date.UTC(2026, 5, 21))!;
  useLivePrayerStore.getState().setLiveDay(entry);
  const options = { nowMs: entry.fetchedAtMs };
  const subuh = (result: Awaited<ReturnType<typeof notifications.syncPrayerNotifications>>) =>
    result.plan?.triggers.find(({ kind, prayerKey, dateKey }) =>
      kind === 'prayer' && prayerKey === 'subuh' && dateKey === entry.dateKey)?.timestampMs;

  expect(subuh(await notifications.syncPrayerNotifications(options))).toBe(Date.UTC(2026, 5, 21, 1, 15));
  useLivePrayerStore.getState().reset();
  const withLive = { ...options, liveDays: { [entry.dateKey]: entry } };
  expect(subuh(await notifications.syncPrayerNotifications(withLive))).toBe(Date.UTC(2026, 5, 21, 1, 15));
  useSettingsStore.getState().setHomeLiveSyncEnabled(false);
  expect(subuh(await notifications.syncPrayerNotifications(withLive)))
    .toBe(resolveIwkzBerlinDay(entry, dataset).prayers.subuh.epochMs);
});
