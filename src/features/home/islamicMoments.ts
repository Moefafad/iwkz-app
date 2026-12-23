import { gregorianToHijri } from '../prayer/hijri';
import type { HijriDate, HijriMonthKey, IwkzPrayerDataset } from '../prayer/types';

export type OfflineMomentId =
  | 'ayyamul_bidh_eve'
  | 'ayyamul_bidh'
  | 'rajab_start'
  | 'ramadan_countdown'
  | 'ramadan_active'
  | 'ramadan_last_ten'
  | 'dhul_hijjah_first_nine'
  | 'arafah_day'
  | 'tasua_eve'
  | 'tasua_ashura';

interface MomentDetails {
  id: OfflineMomentId;
  titleKey: string;
  bodyKey: string;
  params?: Record<string, string | number>;
}

export interface OfflineMomentBannerItem extends MomentDetails {
  kind: 'offline-moment';
  secondaryMoment?: MomentDetails;
  donationCtaUrl?: string;
}

export interface IwkzAnnouncementBannerItem {
  kind: 'iwkz-announcement';
  id: string;
  title: string;
  body: string;
  url?: string;
}

export type HomeBannerItem = OfflineMomentBannerItem | IwkzAnnouncementBannerItem;

interface MomentInput {
  year: number;
  month: number;
  day: number;
  hijri: HijriDate;
  hijriOverrides?: IwkzPrayerDataset['hijriOverrides'];
}

function moment(id: OfflineMomentId, params?: MomentDetails['params'], body = 'body'): MomentDetails {
  const key = `home.moments.${id}`;
  return { id, titleKey: `${key}.title`, bodyKey: `${key}.${body}`, ...(params && { params }) };
}

function daysUntilMonthStart(input: MomentInput, targetMonth: HijriMonthKey, limit: number) {
  for (let offset = 1; offset <= limit; offset += 1) {
    const date = new Date(Date.UTC(input.year, input.month - 1, input.day + offset));
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const key = date.toISOString().slice(0, 10);
    const hijri = input.hijriOverrides?.[key] ?? gregorianToHijri(year, month, day);
    if (hijri.month === targetMonth && hijri.day === 1) return offset;
  }
  return null;
}

function resolveAyyamulBidh({ month, day }: HijriDate): MomentDetails | null {
  if (day === 12) return moment('ayyamul_bidh_eve');
  if (day < 13 || day > 15) return null;
  if (month === 'DHU_AL_HIJJAH') {
    return moment('ayyamul_bidh', undefined, 'dhulHijjahBody');
  }
  return moment('ayyamul_bidh');
}

export function resolveIslamicMoment(input: MomentInput): OfflineMomentBannerItem | null {
  const { month, day } = input.hijri;
  if (month === 'DHU_AL_HIJJAH' && (day === 12 || day === 13)) return null;

  const ayyamulBidh = resolveAyyamulBidh(input.hijri);
  let primary: MomentDetails | null = null;
  let donationCtaUrl: string | undefined;

  if (month === 'RAMADAN') {
    if (day <= 20) {
      primary = moment('ramadan_active', { day });
    } else {
      const daysToEid = daysUntilMonthStart(input, 'SHAWWAL', 11);
      primary = daysToEid === null
        ? moment('ramadan_last_ten', undefined, 'bodyWithoutEidDate')
        : moment('ramadan_last_ten', { daysToEid });
      donationCtaUrl = 'https://iwkz.de/donation';
    }
  } else if (month === 'DHU_AL_HIJJAH' && day <= 9) {
    primary = moment(day === 9 ? 'arafah_day' : 'dhul_hijjah_first_nine');
  } else if (month === 'MUHARRAM' && day >= 8 && day <= 10) {
    primary = moment(day === 8 ? 'tasua_eve' : 'tasua_ashura');
  } else if (month === 'RAJAB' && day <= 3) {
    primary = moment('rajab_start');
  } else {
    const daysRemaining = daysUntilMonthStart(input, 'RAMADAN', 14);
    if (daysRemaining !== null) primary = moment('ramadan_countdown', { daysRemaining });
  }

  if (!primary) return ayyamulBidh && { kind: 'offline-moment', ...ayyamulBidh };
  return {
    kind: 'offline-moment',
    ...primary,
    ...(ayyamulBidh && { secondaryMoment: ayyamulBidh }),
    ...(donationCtaUrl && { donationCtaUrl }),
  };
}
