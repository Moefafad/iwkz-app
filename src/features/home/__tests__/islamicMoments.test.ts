import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { createElement } from 'react';
import { Linking } from 'react-native';
import { useReducedMotion, withTiming } from 'react-native-reanimated';

import { resolveShiftedTabularHijri } from '@/features/prayer/hijri';
import { computeLiveHijriDeltaDays, parseIwkzLivePrayerPayload } from '@/features/prayer/iwkzPrayerCache';
import type { HijriDate, HijriMonthKey } from '@/features/prayer/types';
import i18n from '@/shared/i18n';

import { IslamicMomentStrip } from '../components/IslamicMomentStrip';
import { resolveIslamicMoment } from '../islamicMoments';

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

const donationUrl = 'https://iwkz.de/donation';
const expandedBody = 'islamic-moment-expanded-body';
const nextPreview = 'islamic-moment-next-preview';
const languages = ['id', 'en', 'de'] as const;
const fasting = /puasa|fast/i;

type Item = NonNullable<ReturnType<typeof resolveIslamicMoment>>;

function hijri(month: HijriMonthKey, day: number): HijriDate {
  return { month, day, year: 1447, source: 'iwkz-override' };
}

function resolve(month: HijriMonthKey, day: number) {
  return resolveIslamicMoment({ year: 2026, month: 8, day: 1, hijri: hijri(month, day) });
}

/** Calendar-consistent input: today's Hijri date and the future scan share one tabular shift. */
function at(dateKey: string, hijriDeltaDays = 0): Item {
  const [year = 0, month = 1, day = 1] = dateKey.split('-').map(Number);
  return resolveIslamicMoment({
    year, month, day, hijriDeltaDays,
    hijri: resolveShiftedTabularHijri(year, month, day, hijriDeltaDays),
  })!;
}

function copy(key: string, params: Item['params'], lng: string) {
  const count = params?.daysRemaining ?? params?.daysToEid;
  return i18n.t(key, { ...params, count: typeof count === 'number' ? count : undefined, lng });
}

function milestoneCopy(milestone: Item['upcomingMilestones'][number], lng: string) {
  const { titleKey, daysRemaining, dateShort } = milestone;
  return i18n.t(titleKey, { daysRemaining, date: dateShort, count: daysRemaining, lng });
}

describe('resolveIslamicMoment', () => {
  // 2026-05-28 to 2026-05-30 are tabular 11 to 13 Dhu al-Hijjah 1447.
  it.each([
    [11, 28, 20],
    [12, 29, 19],
    [13, 30, 18],
  ])('never advises fasting on %i Dhu al-Hijjah', (hijriDay, day, daysRemaining) => {
    const item = resolveIslamicMoment({
      year: 2026, month: 5, day, hijri: hijri('DHU_AL_HIJJAH', hijriDay),
    });

    expect(item).toMatchObject({
      id: 'islamic_new_year_countdown', params: { daysRemaining, date: '17/06' },
    });
    expect(item?.upcomingMilestones[0]).toMatchObject({
      id: 'islamic_new_year_countdown', dateShort: '17/06',
    });
    expect(item?.upcomingMilestones).not.toContainEqual(expect.objectContaining({ hijriMonth: 'DHU_AL_HIJJAH' }));
    for (const lng of languages) {
      expect(milestoneCopy(item!.upcomingMilestones[0]!, lng)).not.toMatch(/puasa|fast|Ayyamul|White Days|Weiße/i);
    }
    expect(item?.id).not.toBe('ayyamul_bidh_eve');
    expect(item?.id).not.toBe('ayyamul_bidh');
    expect(item?.secondaryMoment).toBeUndefined();
    for (const lng of ['id', 'en', 'de']) {
      for (const key of [item!.titleKey, item!.bodyKey]) {
        const copy = i18n.t(key, { ...item!.params, count: daysRemaining, lng });
        expect(copy).not.toBe(key);
        expect(copy).not.toMatch(/puasa|fast/i);
      }
    }
  });

  it('does not list this month’s White Days on 10 Dhu al-Hijjah', () => {
    const item = at('2026-05-27');
    expect(item.id).toBe('eid_al_adha');
    expect(item.upcomingMilestones).not.toContainEqual(expect.objectContaining({
      id: 'ayyamul_bidh_countdown', hijriMonth: 'DHU_AL_HIJJAH',
    }));
  });

  // 2027-02-08 is tabular 1 Ramadan 1448.
  it.each(Array.from({ length: 12 }, (_, index) => index + 1))(
    'never counts down to White Days inside Ramadan, on day %i', (hijriDay) => {
      const item = at(`2027-02-${String(7 + hijriDay).padStart(2, '0')}`);
      expect(item).toMatchObject({ id: 'ramadan_active', params: { day: hijriDay } });
      expect(item.upcomingMilestones).not.toContainEqual(expect.objectContaining({
        id: 'ayyamul_bidh_countdown', hijriMonth: 'RAMADAN',
      }));
      expect(item.upcomingMilestones[0]).toMatchObject({ id: 'nuzulul_quran_countdown' });
    },
  );

  it.each([
    ['2026-06-24', 'tasua_eve', '25/06'],
    ['2026-07-28', 'ayyamul_bidh_eve', '29/07'],
  ])('dates the eve on %s with tomorrow', (dateKey, id, date) => {
    expect(at(dateKey)).toMatchObject({ id, params: { date } });
  });

  it('dates a secondary eve with tomorrow and leaves the primary on today', () => {
    expect(resolve('RABI_AL_AWWAL', 12)).toMatchObject({
      params: { date: '01/08' },
      secondaryMoment: { id: 'ayyamul_bidh_eve', params: { date: '02/08' } },
    });
  });

  it.each([
    [2, 17, 'RAMADAN', 1, 1, 'ramadan_active', 'ramadan_countdown'],
    [3, 19, 'SHAWWAL', 1, 1, 'eid_al_fitr', 'eid_al_fitr_countdown'],
    [5, 25, 'DHU_AL_HIJJAH', 9, 1, 'arafah_day', 'arafah_countdown'],
    [5, 26, 'DHU_AL_HIJJAH', 10, 1, 'eid_al_adha', 'eid_al_adha_countdown'],
    [6, 16, 'MUHARRAM', 1, 1, 'islamic_new_year', 'islamic_new_year_countdown'],
    [6, 25, 'MUHARRAM', 10, 1, 'tasua_ashura', 'ashura_countdown'],
  ] as const)('does not repeat today’s major date for Gregorian %i/%i', (
    month, day, hijriMonth, hijriDay, hijriDeltaDays, activeId, duplicateId,
  ) => {
    const item = resolveIslamicMoment({ year: 2026, month, day, hijri: hijri(hijriMonth, hijriDay), hijriDeltaDays });
    expect(item?.id).toBe(activeId);
    expect(item?.upcomingMilestones).not.toContainEqual(expect.objectContaining({
      id: duplicateId, daysRemaining: 1,
    }));
  });

  it('skips tomorrow’s duplicate major date even when explicitly cached', () => {
    const eid = hijri('SHAWWAL', 1);
    const item = resolveIslamicMoment({
      year: 2026, month: 3, day: 20, hijri: eid,
      hijriOverrides: { '2026-03-21': eid },
    });

    expect(item?.id).toBe('eid_al_fitr');
    expect(item?.upcomingMilestones).not.toContainEqual(expect.objectContaining({ id: 'eid_al_fitr_countdown' }));
  });

  it.each([
    [2026, 2, 18, 'Syaban', 1447, 'ramadan_countdown', '2026-02-19'],
    [2027, 6, 6, 'Dzulhijjah', 1448, 'islamic_new_year_countdown', '2027-06-07'],
  ])('finds the next month tomorrow after live %i/%i/%i (30 %s)', (
    year, month, day, hijriahMonth, hijriahYear, id, targetDateKey,
  ) => {
    const entry = parseIwkzLivePrayerPayload({
      year, month, day, hijriahMonth, hijriahYear, hijriahDate: 30,
      subuh: '05:00', terbit: '06:00', dzuhur: '12:00', ashr: '15:00', maghrib: '18:00', isya: '20:00',
    }, Date.UTC(year, month - 1, day))!;
    const hijriDeltaDays = computeLiveHijriDeltaDays({ [entry.dateKey]: entry }, entry.dateKey);
    const item = resolveIslamicMoment({ year, month, day, hijri: entry.hijri!, hijriDeltaDays });
    const dateShort = `${targetDateKey.slice(8)}/${targetDateKey.slice(5, 7)}`;
    expect(item).toMatchObject({ id, params: { daysRemaining: 1, date: dateShort } });
    expect(item?.upcomingMilestones[0]).toMatchObject({ id, daysRemaining: 1, targetDateKey, dateShort });
  });

  it('finds Eid tomorrow when live Arafah is one day behind the tabular calendar', () => {
    const item = resolveIslamicMoment({
      year: 2026, month: 5, day: 27, hijri: hijri('DHU_AL_HIJJAH', 9), hijriDeltaDays: -1,
    });
    expect(item).toMatchObject({
      id: 'arafah_day',
    });
    expect(item?.upcomingMilestones[0]).toMatchObject({ id: 'eid_al_adha_countdown', daysRemaining: 1 });
  });

  it.each([[29, 1], [31, -1]])('uses the shifted New Year date and gives no fasting advice on Tashriq', (day, hijriDeltaDays) => {
    const item = resolveIslamicMoment({
      year: 2026, month: 5, day, hijri: hijri('DHU_AL_HIJJAH', 13), hijriDeltaDays,
    });

    expect(item).toMatchObject({ id: 'islamic_new_year_countdown', params: { daysRemaining: 18 } });
    expect(item?.secondaryMoment).toBeUndefined();
    for (const lng of ['id', 'en', 'de']) {
      expect(i18n.t(item!.bodyKey, { ...item!.params, count: 18, lng })).not.toMatch(/puasa|fast|fasten/i);
    }
  });

  it.each([14, 15])('uses the safe Dhu al-Hijjah copy on day %i', (day) => {
    expect(resolve('DHU_AL_HIJJAH', day)).toMatchObject({
      id: 'ayyamul_bidh',
      bodyKey: 'home.moments.ayyamul_bidh.dhulHijjahBody',
    });
  });

  it.each([
    ['RAJAB', 1, 'rajab_start'],
    ['RAJAB', 3, 'rajab_start'],
    ['RAJAB', 13, 'ayyamul_bidh'],
    ['DHU_AL_HIJJAH', 1, 'dhul_hijjah_first_nine'],
    ['DHU_AL_HIJJAH', 8, 'dhul_hijjah_first_nine'],
    ['DHU_AL_HIJJAH', 9, 'arafah_day'],
    ['MUHARRAM', 8, 'tasua_eve'],
    ['MUHARRAM', 9, 'tasua_ashura'],
    ['MUHARRAM', 10, 'tasua_ashura'],
    ['MUHARRAM', 1, 'islamic_new_year'],
    ['MUHARRAM', 13, 'ayyamul_bidh'],
    ['SHAWWAL', 1, 'eid_al_fitr'],
    ['SHAWWAL', 12, 'ayyamul_bidh_eve'],
    ['DHU_AL_HIJJAH', 10, 'eid_al_adha'],
    ['RAMADAN', 1, 'ramadan_active'],
  ] as const)('maps %s day %i to %s', (month, day, id) => {
    expect(resolve(month, day)?.id).toBe(id);
  });

  // 2026-07-26 is tabular 10 Safar 1448, three days before the White Days.
  it.each([
    [8, 24, 5],
    [10, 26, 3],
    [11, 27, 2],
  ])('counts down to Ayyamul Bidh from %i Safar', (hijriDay, day, daysRemaining) => {
    expect(resolveIslamicMoment({
      year: 2026, month: 7, day, hijri: hijri('SAFAR', hijriDay),
    })).toMatchObject({ id: 'ayyamul_bidh_countdown', params: { daysRemaining, date: '29/07' } });
  });

  it('treats the monthly White Days as the nearest event even six days away', () => {
    expect(at('2026-07-23')).toMatchObject({
      id: 'ayyamul_bidh_countdown', params: { daysRemaining: 6, date: '29/07' },
    });
  });

  it('lists 14 Dhu al-Hijjah without naming day 13', () => {
    const milestone = at('2026-05-25').upcomingMilestones
      .find(({ id }) => id === 'ayyamul_bidh_countdown')!;
    expect(milestone).toMatchObject({
      bodyKey: 'home.moments.ayyamul_bidh_countdown.dhulHijjahBody',
      daysRemaining: 6,
      dateShort: '31/05',
    });
    for (const lng of languages) {
      const body = copy(milestone.bodyKey!, { daysRemaining: 6, date: '31/05' }, lng);
      expect(body).not.toBe(milestone.bodyKey);
      expect(body).toMatch(/14/);
      expect(body).not.toMatch(/13/);
    }
  });

  it('ranks an overridden Ramadan chronologically among monthly events', () => {
    const item = resolveIslamicMoment({
      year: 2026, month: 8, day: 1, hijri: hijri('SAFAR', 16),
      hijriOverrides: { '2026-09-20': hijri('RAMADAN', 1) },
    });
    expect(item).toMatchObject({ id: 'maulid_nabi_countdown', params: { daysRemaining: 25, date: '26/08' } });
    expect(item?.upcomingMilestones.slice(0, 3)).toEqual([
      expect.objectContaining({ id: 'maulid_nabi_countdown', daysRemaining: 25 }),
      expect.objectContaining({ id: 'ayyamul_bidh_countdown', daysRemaining: 26 }),
      expect.objectContaining({ id: 'ramadan_countdown', daysRemaining: 50, dateShort: '20/09' }),
    ]);
  });

  it('lists the five nearest events in chronological order', () => {
    expect(at('2026-05-29').upcomingMilestones).toEqual([
      {
        id: 'islamic_new_year_countdown',
        titleKey: 'home.moments.islamic_new_year_countdown.title',
        daysRemaining: 19,
        targetDateKey: '2026-06-17',
        dateShort: '17/06',
        hijriDay: 1,
        hijriMonth: 'MUHARRAM',
        hijriYear: 1448,
      },
      expect.objectContaining({ id: 'ashura_countdown', daysRemaining: 28 }),
      expect.objectContaining({ id: 'ayyamul_bidh_countdown', daysRemaining: 31, hijriMonth: 'MUHARRAM' }),
      expect.objectContaining({ id: 'ayyamul_bidh_countdown', daysRemaining: 61, hijriMonth: 'SAFAR' }),
      expect.objectContaining({ id: 'maulid_nabi_countdown', daysRemaining: 89 }),
    ]);
  });

  it('lists Eid, White Days and the Dhu al-Hijjah dates after late Ramadan', () => {
    expect(at('2027-03-01').upcomingMilestones.map(({ id }) => id)).toEqual([
      'eid_al_fitr_countdown', 'ayyamul_bidh_countdown', 'ayyamul_bidh_countdown',
      'arafah_countdown', 'eid_al_adha_countdown',
    ]);
  });

  it.each([
    ['2026-12-23', 0, 'RAJAB'],
    ['2027-01-22', 0, 'SHABAN'],
  ])('omits this month’s White Days from the list on %s', (dateKey, delta, month) => {
    const item = at(dateKey, delta);
    expect(item.upcomingMilestones).not.toContainEqual(expect.objectContaining({
      id: 'ayyamul_bidh_countdown', hijriMonth: month,
    }));
  });

  it('maps Maulid on 12 Rabiul Awal and keeps the White Days eve secondary', () => {
    expect(resolve('RABI_AL_AWWAL', 12)).toMatchObject({
      id: 'maulid_nabi',
      params: { date: '01/08' },
      secondaryMoment: { id: 'ayyamul_bidh_eve' },
    });
  });

  it('maps Isra Miraj on 27 Rajab and counts down to it', () => {
    expect(resolve('RAJAB', 27)).toMatchObject({ id: 'isra_miraj', params: { date: '01/08' } });
    expect(at('2026-12-23', 1).upcomingMilestones[0]).toMatchObject({
      id: 'isra_miraj_countdown', daysRemaining: 13, dateShort: '05/01',
    });
    expect(at('2026-12-26', 1)).toMatchObject({
      id: 'isra_miraj_countdown', params: { daysRemaining: 10, date: '05/01' },
    });
  });

  it('counts down to Nuzulul Quran and keeps Ramadan primary on the day', () => {
    expect(at('2027-02-23').upcomingMilestones[0]).toMatchObject({
      id: 'nuzulul_quran_countdown', daysRemaining: 1, dateShort: '24/02', hijriDay: 17,
    });
    const onDay = at('2027-02-24');
    expect(onDay).toMatchObject({
      id: 'ramadan_active',
      params: { day: 17, date: '24/02' },
      secondaryMoment: { id: 'nuzulul_quran' },
    });
    expect(onDay.upcomingMilestones).not.toContainEqual(expect.objectContaining({
      id: 'nuzulul_quran_countdown',
    }));
  });

  it('stays dated, ordered and fiqh-safe on every day of a full year', () => {
    const whiteDayMonths = new Set<string>();
    for (let offset = 0; offset < 365; offset += 1) {
      const date = new Date(Date.UTC(2026, 11, 23 + offset));
      const dateKey = date.toISOString().slice(0, 10);
      const today = resolveShiftedTabularHijri(
        date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), 0,
      );
      const item = at(dateKey);
      expect(item).not.toBeNull();
      expect(item.params?.date).toMatch(/^\d{2}\/\d{2}$/);

      const list = item.upcomingMilestones;
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(5);
      expect(list.map((m) => m.daysRemaining)).toEqual(list.map((m) => m.daysRemaining).sort((a, b) => a - b));
      expect(new Set(list.map((m) => `${m.id}|${m.targetDateKey}`)).size).toBe(list.length);
      for (const milestone of list) {
        expect(milestone.dateShort).toMatch(/^\d{2}\/\d{2}$/);
        if (milestone.id !== 'ayyamul_bidh_countdown') continue;
        const isDhulHijjah = milestone.hijriMonth === 'DHU_AL_HIJJAH';
        whiteDayMonths.add(milestone.hijriMonth);
        expect(milestone.hijriDay).toBe(isDhulHijjah ? 14 : 13);
        expect(milestone.bodyKey?.endsWith('dhulHijjahBody') ?? false).toBe(isDhulHijjah);
      }

      const tashriq = today.month === 'DHU_AL_HIJJAH' && today.day >= 11 && today.day <= 13;
      const noFasting = tashriq || /^(rajab_start|isra_miraj|maulid_nabi)$/.test(item.id);
      if (tashriq) {
        expect(item.id).toBe('islamic_new_year_countdown');
        expect(item.secondaryMoment).toBeUndefined();
      }
      for (const lng of languages) {
        const shown = [copy(item.titleKey, item.params, lng), copy(item.bodyKey, item.params, lng)];
        for (const text of shown) expect(text).not.toMatch(/home\.moments|\{\{/);
        if (!noFasting) continue;
        if (item.secondaryMoment) shown.push(copy(item.secondaryMoment.titleKey, item.secondaryMoment.params, lng));
        if (tashriq) shown.push(milestoneCopy(list[0]!, lng));
        for (const text of shown) expect(text).not.toMatch(fasting);
      }
    }
    // Every Hijri month but Ramadan.
    expect(whiteDayMonths.size).toBe(11);
    expect(whiteDayMonths).not.toContain('RAMADAN');
  });

  it('honors Hijri overrides for upcoming milestones', () => {
    expect(resolveIslamicMoment({
      year: 2026, month: 5, day: 29, hijri: hijri('DHU_AL_HIJJAH', 12),
      hijriOverrides: { '2026-06-16': hijri('MUHARRAM', 1) },
    })).toMatchObject({ id: 'islamic_new_year_countdown', params: { daysRemaining: 18 } });
  });

  it.each([
    [12, 'ayyamul_bidh_eve'],
    [13, 'ayyamul_bidh'],
  ])('keeps Ramadan day %i primary', (day, secondaryId) => {
    expect(resolve('RAMADAN', day)).toMatchObject({
      id: 'ramadan_active',
      params: { day },
      secondaryMoment: { id: secondaryId },
    });
  });

  it.each([
    [18, 14],
    [31, 1],
  ])('counts down from January %i across a Gregorian month boundary', (day, daysRemaining) => {
    expect(resolveIslamicMoment({
      year: 2026, month: 1, day, hijri: hijri('SHABAN', day === 18 ? 16 : 29),
      hijriOverrides: { '2026-02-01': hijri('RAMADAN', 1) },
    })).toMatchObject({ id: 'ramadan_countdown', params: { daysRemaining } });
  });

  it.each([14, 15])('keeps White Days primary on Shaban day %i and lists Ramadan next', (day) => {
    const item = resolveIslamicMoment({
      year: 2026, month: 2, day: 4, hijri: hijri('SHABAN', day),
    });
    expect(item?.id).toBe('ayyamul_bidh');
    expect(item?.upcomingMilestones[0]).toMatchObject({ id: 'ramadan_countdown', daysRemaining: 14 });
  });

  it('honors an override that replaces tabular Ramadan 1', () => {
    expect(resolveIslamicMoment({
      year: 2026, month: 2, day: 17, hijri: hijri('SHABAN', 29),
      hijriOverrides: {
        '2026-02-18': hijri('SHABAN', 30),
        '2026-02-19': hijri('RAMADAN', 1),
      },
    })).toMatchObject({ id: 'ramadan_countdown', params: { daysRemaining: 2 } });
  });

  it('counts down to Eid and includes the donation link', () => {
    expect(resolveIslamicMoment({
      year: 2026, month: 3, day: 15, hijri: hijri('RAMADAN', 25),
      hijriOverrides: { '2026-03-20': hijri('SHAWWAL', 1) },
    })).toMatchObject({
      id: 'ramadan_last_ten',
      params: { daysToEid: 5 },
      donationCtaUrl: donationUrl,
    });
  });
});

describe('IslamicMomentStrip', () => {
  const title = 'Ramadan, hari ke-13 · Hari ini (20/02)';
  const preview = 'Berikutnya: Nuzulul Quran dalam 4 hari (24/02)';
  const label = `${title}. ${preview}`;
  const strip = (item: Item | null = at('2027-02-20'), enabled = true) =>
    createElement(IslamicMomentStrip, { item, enabled });

  beforeEach(async () => {
    await i18n.changeLanguage('id');
  });

  it('renders nothing when disabled or without a moment', async () => {
    const view = await render(strip(at('2027-02-20'), false));
    expect(screen.toJSON()).toBeNull();
    await view.rerender(strip(null));
    expect(screen.toJSON()).toBeNull();
  });

  it('toggles the header and shows the secondary moment and rukyat note', async () => {
    await render(strip());
    expect(screen.getByTestId('islamic-moment-strip')).toBeOnTheScreen();
    const header = screen.getByRole('button', { name: label, expanded: false });
    expect(screen.queryByTestId(expandedBody)).toBeNull();
    expect(screen.queryByText('Ayyamul Bidh')).toBeNull();
    expect(screen.getByText(title).props.numberOfLines).toBe(2);
    expect(screen.getByTestId(nextPreview).props.numberOfLines).toBe(2);

    await fireEvent.press(header);
    expect(screen.getByText(title).props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId(nextPreview).props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId(expandedBody)).toBeOnTheScreen();
    expect(screen.getByText('Ayyamul Bidh')).toBeOnTheScreen();
    expect(screen.getByText('Dapat berbeda ±1 hari dari hasil rukyat.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Donasi ke IWKZ' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: label, expanded: true }));
    expect(screen.queryByTestId(expandedBody)).toBeNull();
  });

  it.each([
    ['id', 'Ayyamul Bidh · Hari ini (23/12)', 'Berikutnya: Isra Mi\'raj dalam 13 hari (05/01)'],
    ['en', 'White Days · Today (23/12)', 'Next: Isra Mi\'raj in 13 days (05/01)'],
    ['de', 'Weiße Tage · Heute (23/12)', 'Als Nächstes: Isra und Miradsch in 13 Tagen (05/01)'],
  ])('dates the active %s moment and previews the next event', async (lng, first, second) => {
    await i18n.changeLanguage(lng);
    await render(strip(at('2026-12-23', 1)));
    expect(screen.getByText(first)).toBeOnTheScreen();
    expect(screen.getByTestId(nextPreview)).toHaveTextContent(second);
  });

  it.each([
    ['id', '2026-06-24', 'Besok Tasua (25/06)'],
    ['en', '2026-06-24', 'Tasua is tomorrow (25/06)'],
    ['de', '2026-06-24', 'Morgen ist Tasua (25/06)'],
    ['id', '2026-07-28', 'Besok Ayyamul Bidh (29/07)'],
    ['en', '2026-07-28', 'White Days Tomorrow (29/07)'],
    ['de', '2026-07-28', 'Morgen Weiße Tage (29/07)'],
  ])('dates the %s eve on %s with tomorrow and no today tag', async (lng, dateKey, line) => {
    await i18n.changeLanguage(lng);
    await render(strip(at(dateKey)));
    expect(screen.getByText(line)).toBeOnTheScreen();
    expect(screen.getByTestId(nextPreview)).toBeOnTheScreen();
    expect(screen.queryByText(/Hari ini|Today|Heute/)).toBeNull();
  });

  it('shows a single dated line on a countdown day', async () => {
    await render(strip(at('2026-12-26', 1)));
    const line = screen.getByText('Isra Mi\'raj dalam 10 hari (05/01)');
    expect(line.props.numberOfLines).toBe(2);
    expect(screen.queryByTestId(nextPreview)).toBeNull();
    expect(screen.queryByText(/Hari ini|Berikutnya:/)).toBeNull();
  });

  it('lists up to five dated events in order when expanded', async () => {
    await render(strip(at('2026-05-29')));
    expect(screen.queryByTestId('islamic-moment-upcoming-list')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Tahun Baru Hijriah dalam 19 hari (17/06)' }));
    const list = within(screen.getByTestId('islamic-moment-upcoming-list'));
    expect(list.getByText('Tanggal Penting Berikutnya')).toBeOnTheScreen();
    expect(list.getAllByText(/dalam \d+ hari \(\d{2}\/\d{2}\)/).map((node) => node.props.children)).toEqual([
      'Tahun Baru Hijriah dalam 19 hari (17/06)',
      'Asyura dalam 28 hari (26/06)',
      'Ayyamul Bidh dalam 31 hari (29/06)',
      'Ayyamul Bidh dalam 61 hari (29/07)',
      'Maulid Nabi dalam 89 hari (26/08)',
    ]);
    expect(list.getByText('1 Muharram 1448 · 17 Jun 2026')).toBeOnTheScreen();
  });

  it.each([
    ['id', 'Tahun Baru Hijriah dalam 19 hari (17/06)'],
    ['en', 'Hijri New Year in 19 days (17/06)'],
    ['de', 'Hidschra-Neujahr in 19 Tagen (17/06)'],
  ])('shows no fasting advice anywhere in the %s strip on 12 Dhu al-Hijjah', async (lng, name) => {
    await i18n.changeLanguage(lng);
    await render(strip(at('2026-05-29')));
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(screen.queryAllByText(fasting)).toEqual([]);
  });

  it('uses the singular English countdown on the day before Ramadan', async () => {
    await i18n.changeLanguage('en');
    await render(strip(at('2026-02-17')));
    expect(screen.getByRole('button', { name: 'Ramadan in 1 day (18/02)' })).toBeOnTheScreen();
  });

  it('opens the optional donation link with reduced motion and resets on a new moment', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    jest.mocked(useReducedMotion).mockReturnValue(true);
    jest.mocked(withTiming).mockClear();
    try {
      const view = await render(strip(resolve('RAMADAN', 25)));
      await fireEvent.press(screen.getByRole('button', { name: /^10 Hari Akhir Ramadan · Hari ini \(01\/08\)/ }));
      await fireEvent.press(screen.getByRole('button', { name: 'Donasi ke IWKZ' }));
      expect(openURL).toHaveBeenCalledWith(donationUrl);
      expect(withTiming).not.toHaveBeenCalled();

      await view.rerender(strip());
      expect(screen.queryByTestId(expandedBody)).toBeNull();
      expect(screen.getByRole('button', { name: label, expanded: false })).toBeOnTheScreen();
    } finally {
      jest.mocked(useReducedMotion).mockReturnValue(false);
      openURL.mockRestore();
    }
  });
});
