import { z } from 'zod';
import { ALL_PRAYER_KEYS } from './scheduleResolver';
import { HIJRI_MONTH_KEYS, type IwkzPrayerDataset } from './types';

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const daySchema = z.strictObject({
  subuh: clock, terbit: clock, dzuhur: clock, ashr: clock, maghrib: clock, isya: clock,
}).refine((day) => {
  const times = ALL_PRAYER_KEYS.map((key) => day[key]);
  return times.slice(1).every((time, index) => time > times[index]!);
}, 'Prayer times must be strictly increasing');

function perpetualTable(year: number, days: number) {
  const keys = new Set(Array.from({ length: days }, (_, index) => {
    const isoDate = new Date(Date.UTC(year, 0, index + 1)).toISOString();
    return isoDate.slice(8, 10) + '.' + isoDate.slice(5, 7);
  }));
  return z.record(z.string(), daySchema).superRefine((table, context) => {
    const dates = Object.keys(table);
    if (dates.length !== days) {
      context.addIssue({ code: 'custom', message: `Expected exactly ${days} dates` });
    }
    for (const date of dates) {
      if (!keys.has(date)) context.addIssue({ code: 'custom', path: [date], message: 'Invalid DD.MM date' });
    }
  });
}

export const iwkzPrayerDatasetSchema = z.strictObject({
  schemaVersion: z.literal(2),
  source: z.literal('iwkz.de'),
  timeBasis: z.literal('CET-perpetual'),
  dataStatus: z.enum(['official-nocodb', 'verified-sample-bootstrap']),
  mosque: z.strictObject({
    name: z.string().min(1),
    address: z.string().min(1),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    timezone: z.literal('Europe/Berlin'),
    jumat: z.strictObject({ cet: clock, cest: clock }),
  }),
  updatedAt: z.iso.date(),
  tables: z.strictObject({ normal: perpetualTable(2026, 365), leap: perpetualTable(2028, 366) }),
  hijriOverrides: z.record(z.string(), z.strictObject({
    day: z.int().min(1).max(30),
    month: z.enum(HIJRI_MONTH_KEYS),
    year: z.int().positive(),
  })).refine((overrides) => Object.keys(overrides).every((key) => z.iso.date().safeParse(key).success),
    'Hijri override keys must be valid Gregorian YYYY-MM-DD dates'),
}) satisfies z.ZodType<IwkzPrayerDataset>;
