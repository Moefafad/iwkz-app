import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { calculateAdhanPrayerTimes } from '../src/features/prayer/adhanFallback';
import { formatEpochInOffset } from '../src/features/prayer/berlinTime';
import { MASJID_AL_FALAH_COORDS } from '../src/features/prayer/locationPolicy';
import { resolveIwkzBerlinDay } from '../src/features/prayer/resolveIwkzBerlinDay';
import { ALL_PRAYER_KEYS } from '../src/features/prayer/scheduleResolver';
import { iwkzPrayerDatasetSchema } from '../src/features/prayer/schema';
import type { IwkzPrayerDataset, PrayerKey, RawPrayerDay } from '../src/features/prayer/types';

const mosque: IwkzPrayerDataset['mosque'] = {
  name: 'Masjid Al-Falah IWKZ Berlin',
  address: 'Feldzeugmeisterstr. 1, 10557 Berlin',
  ...MASJID_AL_FALAH_COORDS,
  timezone: 'Europe/Berlin',
  jumat: { cet: '12:30', cest: '13:30' },
};

const anchors: Record<string, Partial<RawPrayerDay>> = {
  '22.12': { subuh: '06:07', terbit: '08:08', dzuhur: '12:10', ashr: '13:43', maghrib: '16:01', isya: '17:48' },
  '29.02': { subuh: '05:09', terbit: '06:55', dzuhur: '12:20', ashr: '15:11', maghrib: '17:44', isya: '19:22' },
  '28.03': { subuh: '03:52' },
  '29.03': { subuh: '03:49' },
  '21.06': { subuh: '02:15', isya: '21:52' },
};
const bootstrapHijri: IwkzPrayerDataset['hijriOverrides'] = {
  '2026-12-22': { day: 13, month: 'RAJAB', year: 1448 },
};

function bootstrapTable(year: number): Record<string, RawPrayerDay> {
  const table: Record<string, RawPrayerDay> = {};
  for (let date = new Date(Date.UTC(year, 0, 1)); date.getUTCFullYear() === year; date.setUTCDate(date.getUTCDate() + 1)) {
    const isoDate = date.toISOString();
    const key = isoDate.slice(8, 10) + '.' + isoDate.slice(5, 7);
    const times = calculateAdhanPrayerTimes(year, date.getUTCMonth() + 1, date.getUTCDate(), mosque);
    table[key] = {
      subuh: formatEpochInOffset(times.fajr.getTime(), 60),
      terbit: formatEpochInOffset(times.sunrise.getTime(), 60),
      dzuhur: formatEpochInOffset(times.dhuhr.getTime(), 60),
      ashr: formatEpochInOffset(times.asr.getTime(), 60),
      maghrib: formatEpochInOffset(times.maghrib.getTime(), 60),
      isya: formatEpochInOffset(times.isha.getTime(), 60),
      ...anchors[key],
    };
  }
  return table;
}

const normalizeHeader = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, '');

function parseCsv(input: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const delimiter = input.split(/\r?\n/, 1)[0]?.includes(',') ? ',' : ';';

  function finishRow() {
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    row = [];
    cell = '';
  }

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char === '"') {
      if (inQuotes && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && char === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (!inQuotes && (char === '\r' || char === '\n')) {
      finishRow();
      if (char === '\r' && input[index + 1] === '\n') index += 1;
    } else {
      cell += char;
    }
  }
  if (inQuotes) throw new Error('Unclosed quote in CSV');
  finishRow();
  const [headers, ...data] = rows;
  if (!headers || !data.length) throw new Error('Expected CSV headers and data rows');
  return data.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`Invalid CSV column count on data row ${index + 1}`);
    return Object.fromEntries(headers.map((key, column) => [key, values[column]!]));
  });
}

function asRow(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an export row object');
  return Object.fromEntries(Object.entries(value).map(([key, field]) => [normalizeHeader(key), field]));
}

function readRows(path: string): [string | undefined, Record<string, unknown>][] {
  const input = readFileSync(path, 'utf8').replace(/^\uFEFF/, '').trim();
  const data: unknown = /^[\[{]/.test(input) ? JSON.parse(input) : parseCsv(input);
  if (Array.isArray(data)) return data.map((row) => [undefined, asRow(row)]);
  if (data && typeof data === 'object') {
    for (const key of ['list', 'records', 'rows', 'data'] as const) {
      const rows = (data as Record<string, unknown>)[key];
      if (Array.isArray(rows)) return rows.map((row) => [undefined, asRow(row)]);
    }
    return Object.entries(data).map(([date, row]) => [date, asRow(row)]);
  }
  throw new Error(`Expected an export array or date map in ${path}`);
}

const prayerAliases: Record<PrayerKey, string[]> = {
  subuh: ['subuh', 'fajr', 'fajrsubuh'],
  terbit: ['terbit', 'sunrise', 'syuruq', 'shuruq', 'sunriseterbitsyuruq'],
  dzuhur: ['dzuhur', 'dhuhr', 'zuhr', 'dhuhrdzuhur'],
  ashr: ['ashr', 'asr', 'ashar', 'asrasharashr'],
  maghrib: ['maghrib'],
  isya: ['isya', 'isha', 'ishaisya'],
};

function field(row: Record<string, unknown>, aliases: readonly string[]): string {
  for (const alias of aliases) {
    const value = row[alias];
    if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  }
  return '';
}

function readPrayerTable(path: string): Record<string, RawPrayerDay> {
  const table: Record<string, RawPrayerDay> = {};
  for (const [mapDate, row] of readRows(path)) {
    const value = mapDate ?? field(row, ['ddmm', 'date', 'tanggal']);
    const date = value.replace(/^(\d{1,2})\.(\d{1,2})$/, (_, day: string, month: string) =>
      day.padStart(2, '0') + '.' + month.padStart(2, '0'));
    if (!/^\d{2}\.\d{2}$/.test(date)) throw new Error(`Invalid perpetual date "${value}" in ${path}`);
    if (Object.hasOwn(table, date)) throw new Error(`Duplicate date ${date} in ${path}`);
    table[date] = Object.fromEntries(ALL_PRAYER_KEYS.map((key) => [
      key, field(row, prayerAliases[key]).replace(/^(\d):/, '0$1:'),
    ])) as RawPrayerDay;
  }
  return table;
}

function readHijriOverrides(path: string) {
  const overrides = new Map<string, { day: number; month: string; year: number }>();
  for (const [mapDate, row] of readRows(path)) {
    const date = mapDate ?? field(row, ['date', 'datekey', 'gregoriandate', 'tanggal']);
    if (overrides.has(date)) throw new Error(`Duplicate Hijri override date ${date} in ${path}`);
    overrides.set(date, {
      day: Number(field(row, ['day', 'hijriday', 'hijriahdate'])),
      month: field(row, ['month', 'hijrimonth', 'hijriahmonth']).toUpperCase().replace(/[\s-]+/g, '_'),
      year: Number(field(row, ['year', 'hijriyear', 'hijriahyear'])),
    });
  }
  return Object.fromEntries(overrides);
}

function checkGoldens(dataset: IwkzPrayerDataset) {
  for (const table of Object.values(dataset.tables)) {
    for (const [date, expected] of Object.entries(anchors)) {
      if (date === '29.02' && !Object.hasOwn(table, date)) continue;
      for (const key of ALL_PRAYER_KEYS) {
        if (expected[key]) assert.equal(table[date]?.[key], expected[key], `${date} ${key} in perpetual CET`);
      }
    }
  }
  const resolveDate = (month: number, day: number) => resolveIwkzBerlinDay({ year: 2026, month, day }, dataset);
  assert.equal(resolveDate(3, 28).prayers.subuh.displayTime, '03:52');
  assert.equal(resolveDate(3, 29).prayers.subuh.displayTime, '04:49');
  assert.equal(resolveDate(6, 21).prayers.subuh.displayTime, '03:15');
  assert.equal(resolveDate(6, 21).prayers.isya.displayTime, '22:52');
  const before = resolveDate(10, 24);
  const after = resolveDate(10, 25);
  assert.equal(before.timezoneAbbr, 'CEST');
  assert.equal(after.timezoneAbbr, 'CET');
  // TODO(IWKZ-Dev export): add independent official iwkz.de PDF times for 24.10 and 25.10 to `anchors`
  // once the NocoDB/PDF export arrives; until then, guard DST transition and smooth UTC intervals.
  for (const key of ALL_PRAYER_KEYS) {
    const interval = after.prayers[key].epochMs - before.prayers[key].epochMs;
    assert.ok(Math.abs(interval - 86_400_000) <= 15 * 60_000, `October transition for ${key}`);
  }
}

const { values } = parseArgs({
  options: {
    bootstrap: { type: 'boolean' },
    normal: { type: 'string' },
    leap: { type: 'string' },
    hijri: { type: 'string' },
    out: { type: 'string', default: 'assets/data/iwkz-prayer-berlin.json' },
  },
});

if (values.bootstrap ? values.normal || values.leap || values.hijri : !values.normal || !values.leap) {
  throw new Error('Use --bootstrap or --normal <file> --leap <file> [--hijri <file>], optionally with --out <path>');
}

const dataset = iwkzPrayerDatasetSchema.parse({
  schemaVersion: 2,
  source: 'iwkz.de',
  timeBasis: 'CET-perpetual',
  dataStatus: values.bootstrap ? 'verified-sample-bootstrap' : 'official-nocodb',
  mosque,
  updatedAt: values.bootstrap ? '2026-12-22' : new Date().toISOString().slice(0, 10),
  tables: values.bootstrap
    ? { normal: bootstrapTable(2026), leap: bootstrapTable(2028) }
    : { normal: readPrayerTable(values.normal!), leap: readPrayerTable(values.leap!) },
  hijriOverrides: values.bootstrap ? bootstrapHijri : values.hijri ? readHijriOverrides(values.hijri) : {},
});
checkGoldens(dataset);
mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, JSON.stringify(dataset, null, 2) + '\n');
console.log(`Wrote ${values.out} (${dataset.dataStatus})`);

