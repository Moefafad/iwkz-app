import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { createElement } from 'react';
import { Linking } from 'react-native';
import { useReducedMotion, withTiming } from 'react-native-reanimated';

import { computeLiveHijriDeltaDays, parseIwkzLivePrayerPayload } from '@/features/prayer/iwkzPrayerCache';
import type { HijriDate, HijriMonthKey } from '@/features/prayer/types';
import i18n from '@/shared/i18n';

import { IslamicMomentStrip } from '../components/IslamicMomentStrip';
import { resolveIslamicMoment } from '../islamicMoments';

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

const donationUrl = 'https://iwkz.de/donation';
const expandedBody = 'islamic-moment-expanded-body';

function hijri(month: HijriMonthKey, day: number): HijriDate {
  return { month, day, year: 1447, source: 'iwkz-override' };
}

function resolve(month: HijriMonthKey, day: number) {
  return resolveIslamicMoment({ year: 2026, month: 8, day: 1, hijri: hijri(month, day) });
}

describe('resolveIslamicMoment', () => {
  // 2026-05-29 and 2026-05-30 are tabular 12 and 13 Dhu al-Hijjah 1447.
  it.each([
    [12, 29, 19],
    [13, 30, 18],
  ])('never advises fasting on %i Dhu al-Hijjah', (hijriDay, day, daysRemaining) => {
    const item = resolveIslamicMoment({
      year: 2026, month: 5, day, hijri: hijri('DHU_AL_HIJJAH', hijriDay),
    });

    expect(item).toMatchObject({ id: 'islamic_new_year_countdown', params: { daysRemaining } });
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
    expect(item).toMatchObject({ id, params: { daysRemaining: 1 } });
    expect(item?.upcomingMilestones[0]).toMatchObject({ id, daysRemaining: 1, targetDateKey });
  });

  it('finds Eid tomorrow when live Arafah is one day behind the tabular calendar', () => {
    const item = resolveIslamicMoment({
      year: 2026, month: 5, day: 27, hijri: hijri('DHU_AL_HIJJAH', 9), hijriDeltaDays: -1,
    });
    expect(item).toMatchObject({
      id: 'arafah_day',
      upcomingMilestones: [expect.objectContaining({ id: 'eid_al_adha_countdown', daysRemaining: 1 }), expect.anything(), expect.anything()],
    });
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
    })).toMatchObject({ id: 'ayyamul_bidh_countdown', params: { daysRemaining } });
  });

  it('keeps the nearest annual date while the White Days are six days away', () => {
    expect(resolveIslamicMoment({
      year: 2026, month: 7, day: 23, hijri: hijri('SAFAR', 7),
    })).toMatchObject({ id: 'ramadan_countdown', params: { daysRemaining: 200 } });
  });

  it('never counts down to White Days inside Dhu al-Hijjah', () => {
    expect(resolveIslamicMoment({
      year: 2026, month: 5, day: 28, hijri: hijri('DHU_AL_HIJJAH', 11),
    })?.id).toBe('islamic_new_year_countdown');
  });

  it('counts down to Ramadan in 50 days from an ordinary day', () => {
    const item = resolveIslamicMoment({
      year: 2026, month: 8, day: 1, hijri: hijri('SAFAR', 17),
      hijriOverrides: { '2026-09-20': hijri('RAMADAN', 1) },
    });
    expect(item).toMatchObject({ id: 'ramadan_countdown', params: { daysRemaining: 50 } });
    expect(i18n.t(item!.titleKey, { ...item!.params, count: 50, lng: 'en' })).toBe('Ramadan in 50 days');
  });

  it('lists the three nearest distinct annual milestones', () => {
    expect(resolveIslamicMoment({
      year: 2026, month: 5, day: 29, hijri: hijri('DHU_AL_HIJJAH', 12),
    })?.upcomingMilestones).toEqual([
      {
        id: 'islamic_new_year_countdown',
        titleKey: 'home.moments.islamic_new_year_countdown.title',
        daysRemaining: 19,
        targetDateKey: '2026-06-17',
        hijriDay: 1,
        hijriMonth: 'MUHARRAM',
        hijriYear: 1448,
      },
      expect.objectContaining({ id: 'ashura_countdown', daysRemaining: 28 }),
      expect.objectContaining({ id: 'ramadan_countdown', daysRemaining: 255 }),
    ]);
  });

  it('lists Eid and Arafah milestones across the year', () => {
    expect(resolve('RAMADAN', 25)?.upcomingMilestones.map(({ id }) => id)).toHaveLength(3);
    expect(resolveIslamicMoment({
      year: 2027, month: 3, day: 1, hijri: hijri('RAMADAN', 22),
    })?.upcomingMilestones.map(({ id }) => id)).toEqual([
      'eid_al_fitr_countdown', 'arafah_countdown', 'eid_al_adha_countdown',
    ]);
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
      year: 2026, month: 1, day, hijri: hijri('SHABAN', day + 2 > 30 ? 29 : day + 2),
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
  const title = 'Ramadan, hari ke-13';
  const strip = (item = resolve('RAMADAN', 13), enabled = true) =>
    createElement(IslamicMomentStrip, { item, enabled });

  beforeEach(async () => {
    await i18n.changeLanguage('id');
  });

  it('renders nothing when disabled or without a moment', async () => {
    const view = await render(strip(undefined, false));
    expect(screen.toJSON()).toBeNull();
    await view.rerender(strip(null));
    expect(screen.toJSON()).toBeNull();
  });

  it('toggles a one-row header and shows the secondary moment and rukyat note', async () => {
    await render(strip());
    expect(screen.getByTestId('islamic-moment-strip')).toBeOnTheScreen();
    const header = screen.getByRole('button', { name: title, expanded: false });
    expect(screen.queryByTestId(expandedBody)).toBeNull();
    expect(screen.queryByText('Ayyamul Bidh')).toBeNull();
    expect(screen.getByText(title).props.numberOfLines).toBe(1);

    await fireEvent.press(header);
    expect(screen.getByText(title).props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId(expandedBody)).toBeOnTheScreen();
    expect(screen.getByText('Ayyamul Bidh')).toBeOnTheScreen();
    expect(screen.getByText('Dapat berbeda ±1 hari dari hasil rukyat.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Donasi ke IWKZ' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: title, expanded: true }));
    expect(screen.queryByTestId(expandedBody)).toBeNull();
  });

  it('lists the upcoming important dates when expanded', async () => {
    await render(strip(resolveIslamicMoment({
      year: 2026, month: 5, day: 29, hijri: hijri('DHU_AL_HIJJAH', 12),
    })));
    expect(screen.queryByTestId('islamic-moment-upcoming-list')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Tahun Baru Hijriah H-19' }));
    const list = within(screen.getByTestId('islamic-moment-upcoming-list'));
    expect(list.getByText('Tanggal Penting Berikutnya')).toBeOnTheScreen();
    expect(list.getByText('Tahun Baru Hijriah H-19')).toBeOnTheScreen();
    expect(list.getByText('1 Muharram 1448 · 17 Jun 2026')).toBeOnTheScreen();
    expect(list.getByText('Asyura H-28')).toBeOnTheScreen();
    expect(list.getByText('Ramadan H-255')).toBeOnTheScreen();
  });

  it.each([
    ['id', 'Tahun Baru Hijriah H-19'],
    ['en', 'Hijri New Year in 19 days'],
    ['de', 'Hidschra-Neujahr in 19 Tagen'],
  ])('shows no fasting advice anywhere in the %s strip on 12 Dhu al-Hijjah', async (lng, name) => {
    await i18n.changeLanguage(lng);
    await render(strip(resolveIslamicMoment({
      year: 2026, month: 5, day: 29, hijri: hijri('DHU_AL_HIJJAH', 12),
    })));
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(screen.queryAllByText(/puasa|fast/i)).toEqual([]);
  });

  it('uses the singular English countdown on the day before Ramadan', async () => {
    await i18n.changeLanguage('en');
    await render(strip(resolveIslamicMoment({
      year: 2026, month: 2, day: 17, hijri: hijri('SHABAN', 29),
    })));
    expect(screen.getByRole('button', { name: 'Ramadan in 1 day' })).toBeOnTheScreen();
  });

  it('opens the optional donation link with reduced motion and resets on a new moment', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    jest.mocked(useReducedMotion).mockReturnValue(true);
    jest.mocked(withTiming).mockClear();
    try {
      const view = await render(strip(resolve('RAMADAN', 25)));
      await fireEvent.press(screen.getByRole('button', { name: '10 Hari Akhir Ramadan' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Donasi ke IWKZ' }));
      expect(openURL).toHaveBeenCalledWith(donationUrl);
      expect(withTiming).not.toHaveBeenCalled();

      await view.rerender(strip());
      expect(screen.queryByTestId(expandedBody)).toBeNull();
      expect(screen.getByRole('button', { name: title, expanded: false })).toBeOnTheScreen();
    } finally {
      jest.mocked(useReducedMotion).mockReturnValue(false);
      openURL.mockRestore();
    }
  });
});
