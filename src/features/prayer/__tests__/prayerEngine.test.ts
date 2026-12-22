import bundled from '../../../../assets/data/iwkz-prayer-berlin.json';
import {
  ALL_PRAYER_KEYS, MASJID_AL_FALAH_COORDS, STALE_LOCATION_MS, berlinWallClockToEpochMs,
  findNearestOfflineCity, formatCountdown, formatEpochInTimeZone, getBerlinCalendarParts,
  getBerlinDstBoundsUtc, gregorianToHijri, isLocationStale, iwkzPrayerDatasetSchema,
  resolveAdhanFallbackDay, resolveEffectivePrayerSource, resolveIwkzBerlinDay,
  resolveScheduleSnapshot, roundCoordsForStorage,
} from '..';

const dataset = iwkzPrayerDatasetSchema.parse(bundled);
const berlin = (year: number, month: number, day: number) => resolveIwkzBerlinDay({ year, month, day }, dataset);

it('validates full perpetual calendars and rejects invalid dates and times', () => {
  expect(Object.keys(dataset.tables.normal)).toHaveLength(365);
  expect(Object.keys(dataset.tables.leap)).toHaveLength(366);
  expect(dataset.tables.normal['29.02']).toBeUndefined();
  expect(dataset.tables.leap['29.02']).toBeDefined();
  const { ['22.12']: reference, ...remainingDays } = dataset.tables.normal;
  for (const patch of [
    { '31.02': reference },
    { '22.12': { ...reference, subuh: '6:07' } },
    { '22.12': { ...reference, subuh: '08:08' } },
  ]) {
    expect(iwkzPrayerDatasetSchema.safeParse({
      ...dataset, tables: { ...dataset.tables, normal: { ...remainingDays, ...patch } },
    }).success).toBe(false);
  }
});

it('applies the Berlin spring DST offset once', () => {
  const before = berlin(2026, 3, 28);
  const after = berlin(2026, 3, 29);
  expect(before.timezoneAbbr).toBe('CET');
  expect(before.prayers.subuh).toMatchObject({ displayTime: '03:52', epochMs: Date.UTC(2026, 2, 28, 2, 52) });
  expect(after.timezoneAbbr).toBe('CEST');
  expect(after.prayers.subuh).toMatchObject({ displayTime: '04:49', epochMs: Date.UTC(2026, 2, 29, 2, 49) });
});

it('keeps the October UTC prayer intervals smooth as Berlin moves back one hour', () => {
  const before = berlin(2026, 10, 24);
  const after = berlin(2026, 10, 25);
  expect(before.timezoneAbbr).toBe('CEST');
  expect(after.timezoneAbbr).toBe('CET');
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  for (const key of ALL_PRAYER_KEYS) {
    const utcDelta = (after.prayers[key].epochMs - before.prayers[key].epochMs) / 60_000 - 1440;
    expect(Math.abs(utcDelta)).toBeLessThan(10);
    expect(minutes(after.prayers[key].displayTime) - minutes(before.prayers[key].displayTime)).toBe(utcDelta - 60);
    expect(after.prayers[key].displayTime).toBe(dataset.tables.normal['25.10']?.[key]);
  }
});

it('uses Berlin midnight, including when the device calendar day differs', () => {
  const beforeMidnight = Date.UTC(2026, 11, 21, 22, 59);
  expect(resolveIwkzBerlinDay(beforeMidnight, dataset).dateKey).toBe('2026-12-21');
  expect(resolveIwkzBerlinDay(new Date(beforeMidnight + 60_000), dataset).dateKey).toBe('2026-12-22');
});

it('resolves leap day, the December reference times, and the Hijri override', () => {
  const times = (day: ReturnType<typeof berlin>) => day.orderedPrayers.map((prayer) => prayer.displayTime);
  expect(times(berlin(2028, 2, 29))).toEqual(['05:09', '06:55', '12:20', '15:11', '17:44', '19:22']);
  const reference = berlin(2026, 12, 22);
  expect(reference.timezoneAbbr).toBe('CET');
  expect(times(reference)).toEqual(['06:07', '08:08', '12:10', '13:43', '16:01', '17:48']);
  expect(reference.hijri).toEqual({ day: 13, month: 'RAJAB', year: 1448, source: 'iwkz-override' });
  const tabular = gregorianToHijri(2026, 12, 22);
  expect(tabular).toMatchObject({ month: 'RAJAB', year: 1448, source: 'tabular-offline' });
  expect(Math.abs(tabular.day - 13)).toBeLessThanOrEqual(1);
});

it('resolves the solstice anchors in CEST', () => {
  const summer = berlin(2026, 6, 21);
  expect(summer.timezoneAbbr).toBe('CEST');
  expect(summer.prayers.subuh.displayTime).toBe('03:15');
  expect(summer.prayers.isya.displayTime).toBe('22:52');
});

it('handles the skipped and repeated Berlin wall-clock hour deterministically', () => {
  const { startUtc, endUtc } = getBerlinDstBoundsUtc(2026);
  expect(startUtc).toBe(Date.UTC(2026, 2, 29, 1));
  expect(endUtc).toBe(Date.UTC(2026, 9, 25, 1));
  expect(berlinWallClockToEpochMs(2026, 3, 29, 2, 30)).toBe(startUtc + 30 * 60_000);
  expect(berlinWallClockToEpochMs(2026, 10, 25, 2, 30)).toBe(endUtc - 30 * 60_000);
  expect(getBerlinCalendarParts(startUtc).hour).toBe(3);
  expect(getBerlinCalendarParts(endUtc).hour).toBe(2);
});

it('skips Syuruq and rolls between days at Isya and Subuh', () => {
  const yesterday = berlin(2026, 12, 21);
  const today = berlin(2026, 12, 22);
  const tomorrow = berlin(2026, 12, 23);
  const snapshot = (nowMs: number) => resolveScheduleSnapshot({ nowMs, yesterday, today, tomorrow });
  expect(snapshot(today.prayers.subuh.epochMs + 1)).toMatchObject({
    nextPrayer: today.prayers.dzuhur, activePrayerKey: 'subuh', isNextTomorrow: false,
  });
  expect(snapshot(today.prayers.terbit.epochMs + 1).activePrayerKey).toBe('subuh');
  expect(snapshot(today.prayers.isya.epochMs + 1)).toMatchObject({
    nextPrayer: tomorrow.prayers.subuh, previousPrayer: today.prayers.isya,
    activePrayerKey: 'isya', isNextTomorrow: true,
  });
  expect(snapshot(today.prayers.subuh.epochMs - 1)).toMatchObject({
    nextPrayer: today.prayers.subuh, previousPrayer: yesterday.prayers.isya, isNextTomorrow: false,
  });
  expect(snapshot(today.prayers.subuh.epochMs).progress).toBe(0);
  expect(snapshot(today.prayers.subuh.epochMs - 1).progress).toBeLessThanOrEqual(1);
  expect(formatCountdown(3_600_001)).toBe('01:00:01');
  expect(formatCountdown(-1000)).toBe('00:00:00');
});

it.each([[1, 9, '12:30', 'CET'], [6, 19, '13:30', 'CEST']] as const)(
  'highlights Friday in month %i until the end of the service',
  (month, day, displayTime, timezoneAbbr) => {
    const yesterday = berlin(2026, month, day - 1);
    const today = berlin(2026, month, day);
    const tomorrow = berlin(2026, month, day + 1);
    expect(today.jumat).toMatchObject({ displayTime, timezoneAbbr });
    const end = today.jumat!.endEpochMs;
    expect(end - today.jumat!.epochMs).toBe(45 * 60_000);
    const times = { yesterday, today, tomorrow };
    expect(resolveScheduleSnapshot({ ...times, nowMs: today.prayers.subuh.epochMs }).isFridayHighlighted).toBe(true);
    expect(resolveScheduleSnapshot({ ...times, nowMs: end }).isFridayHighlighted).toBe(false);
    expect(resolveScheduleSnapshot({
      yesterday: berlin(2026, month, day - 2), today: yesterday, tomorrow: today,
      nowMs: yesterday.prayers.subuh.epochMs,
    }).isFridayHighlighted).toBe(false);
  },
);

it.each([
  [24, 'iwkz-berlin', 'iwkz-berlin'],
  [24.9, 'iwkz-berlin', 'iwkz-berlin'],
  [25, 'iwkz-berlin', 'adhan-fallback'],
  [27, 'iwkz-berlin', 'adhan-fallback'],
  [29.9, 'iwkz-berlin', 'adhan-fallback'],
  [30, 'iwkz-berlin', 'adhan-fallback'],
  [30.1, 'adhan-fallback', 'adhan-fallback'],
] as const)('applies location hysteresis at %s km', (distanceKm, fromBerlin, fromFallback) => {
  expect(resolveEffectivePrayerSource({ locationMode: 'auto', previousSource: 'iwkz-berlin', distanceKm })).toBe(fromBerlin);
  expect(resolveEffectivePrayerSource({ locationMode: 'auto', previousSource: 'adhan-fallback', distanceKm })).toBe(fromFallback);
  expect(resolveEffectivePrayerSource({ locationMode: 'berlin', previousSource: 'adhan-fallback', distanceKm })).toBe('iwkz-berlin');
});

const munich = { name: 'Munich', country: 'DE', lat: 48.1374, lon: 11.5755 };
const solstice = Date.UTC(2026, 5, 21, 12);

it('finds a nearby city from caller-supplied fixtures and handles unlisted areas', () => {
  const cities = [{ name: 'Berlin', country: 'DE', lat: 52.52, lon: 13.405 }, munich];
  expect(findNearestOfflineCity(48.15, 11.6, cities)).toBe(munich);
  expect(findNearestOfflineCity(0, -40, cities)).toBeNull();
  expect(findNearestOfflineCity(48.15, 11.6, cities, 1)).toBeNull();
});

it('rounds stored coordinates and flags timestamps older than 24 hours', () => {
  expect(roundCoordsForStorage(52.5256, -13.3563)).toEqual({ latitude: 52.53, longitude: -13.36 });
  expect(isLocationStale(1000, 1000 + STALE_LOCATION_MS)).toBe(false);
  expect(isLocationStale(1000, 1001 + STALE_LOCATION_MS)).toBe(true);
});

it('computes the expected Berlin and Munich fallback solstice times with minute-rounded epochs', () => {
  const berlinFallback = resolveAdhanFallbackDay(new Date(solstice), MASJID_AL_FALAH_COORDS);
  expect(berlinFallback).not.toBeNull();
  expect(berlinFallback!).toMatchObject({ source: 'adhan-fallback', timezoneAbbr: 'CEST', jumat: null });
  expect(berlinFallback!.prayers.subuh.displayTime).toMatch(/^03:4[0-5]$/);
  expect(berlinFallback!.prayers.isya.displayTime).toMatch(/^22:3[2-8]$/);
  const munichFallback = resolveAdhanFallbackDay(solstice, { latitude: munich.lat, longitude: munich.lon });
  expect(munichFallback).not.toBeNull();
  expect(munichFallback!.prayers.subuh.displayTime).toBe('04:05');
  expect(munichFallback!.prayers.isya.displayTime).toBe('22:26');
  for (const prayer of munichFallback!.orderedPrayers) {
    expect(prayer.epochMs % 60_000).toBe(0);
  }
});

it('orders post-midnight Trondheim and Reykjavik prayers without skipping or zeroing progress', () => {
  const trondheim = { latitude: 63.43, longitude: 10.39 };
  const osloTz = 'Europe/Oslo';
  const yesterday = resolveAdhanFallbackDay(solstice, trondheim, osloTz)!;
  const today = resolveAdhanFallbackDay(solstice + 86_400_000, trondheim, osloTz)!;
  const tomorrow = resolveAdhanFallbackDay(solstice + 2 * 86_400_000, trondheim, osloTz)!;
  expect(yesterday.dateKey).toBe('2026-06-21');
  expect(yesterday.prayers.isya).toMatchObject({ displayTime: '00:07', isNextDay: true });
  expect(yesterday.orderedPrayers.map((prayer) => prayer.key)).toEqual(ALL_PRAYER_KEYS);
  expect(formatEpochInTimeZone(yesterday.prayers.isya.epochMs, osloTz)).toMatchObject({
    dateKey: '2026-06-22', offsetMinutes: 120,
  });
  const trondheimAfterMidnight = resolveScheduleSnapshot({
    nowMs: Date.UTC(2026, 5, 21, 22, 2), // 2026-06-22 00:02 CEST
    yesterday, today, tomorrow,
  });
  expect(trondheimAfterMidnight.previousPrayer.key).toBe('maghrib');
  expect(trondheimAfterMidnight.nextPrayer).toMatchObject(yesterday.prayers.isya);
  expect(trondheimAfterMidnight.isNextTomorrow).toBe(false);
  expect(trondheimAfterMidnight.progress).toBeGreaterThan(0);
  expect(trondheimAfterMidnight.progress).toBeLessThan(1);

  const reykjavik = { latitude: 64.15, longitude: -21.94 };
  const rYesterday = resolveAdhanFallbackDay(solstice, reykjavik, 'Atlantic/Reykjavik')!;
  const rToday = resolveAdhanFallbackDay(solstice + 86_400_000, reykjavik, 'Atlantic/Reykjavik')!;
  const rTomorrow = resolveAdhanFallbackDay(solstice + 2 * 86_400_000, reykjavik, 'Atlantic/Reykjavik')!;
  const reykjavikAfterMidnight = resolveScheduleSnapshot({
    nowMs: Date.UTC(2026, 5, 22, 0, 2), // 2026-06-22 00:02 UTC
    yesterday: rYesterday, today: rToday, tomorrow: rTomorrow,
  });
  expect(reykjavikAfterMidnight.nextPrayer.key).toBe('maghrib');
  expect(reykjavikAfterMidnight.nextPrayer.epochMs).toBe(rYesterday.prayers.maghrib.epochMs);
  expect(reykjavikAfterMidnight.isNextTomorrow).toBe(false);
});

it('returns null instead of throwing for polar-day latitudes', () => {
  expect(resolveAdhanFallbackDay(solstice, { latitude: 69.65, longitude: 18.96 }, 'Europe/Oslo')).toBeNull();
});
