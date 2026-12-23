import { fireEvent, render, screen } from '@testing-library/react-native';
import { createElement } from 'react';
import { Linking } from 'react-native';
import { useReducedMotion, withTiming } from 'react-native-reanimated';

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
  it.each([12, 13])('suppresses day %i of Dhu al-Hijjah', (day) => {
    expect(resolve('DHU_AL_HIJJAH', day)).toBeNull();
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
  ] as const)('maps %s day %i to %s', (month, day, id) => {
    expect(resolve(month, day)?.id).toBe(id);
  });

  it('returns null on an ordinary day', () => {
    expect(resolve('SAFAR', 5)).toBeNull();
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
      year: 2026, month: 1, day, hijri: hijri('SHABAN', day - 4),
      hijriOverrides: { '2026-02-01': hijri('RAMADAN', 1) },
    })).toMatchObject({ id: 'ramadan_countdown', params: { daysRemaining } });
  });

  it.each([14, 15])('keeps countdown primary on Shaban day %i using the tabular fallback', (day) => {
    expect(resolveIslamicMoment({
      year: 2026, month: 2, day: 4, hijri: hijri('SHABAN', day),
    })).toMatchObject({
      id: 'ramadan_countdown',
      params: { daysRemaining: 14 },
      secondaryMoment: { id: 'ayyamul_bidh' },
    });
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
