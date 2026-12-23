import { resolveShiftedTabularHijri } from '../prayer/hijri';
import type { HijriDate, HijriMonthKey, IwkzPrayerDataset } from '../prayer/types';

export type IslamicMilestoneId =
  | 'ramadan_countdown'
  | 'eid_al_fitr_countdown'
  | 'arafah_countdown'
  | 'eid_al_adha_countdown'
  | 'islamic_new_year_countdown'
  | 'ashura_countdown';

export type OfflineMomentId =
  | IslamicMilestoneId
  | 'ayyamul_bidh_countdown'
  | 'ayyamul_bidh_eve'
  | 'ayyamul_bidh'
  | 'rajab_start'
  | 'ramadan_active'
  | 'ramadan_last_ten'
  | 'eid_al_fitr'
  | 'dhul_hijjah_first_nine'
  | 'arafah_day'
  | 'eid_al_adha'
  | 'islamic_new_year'
  | 'tasua_eve'
  | 'tasua_ashura';

interface MomentDetails {
  id: OfflineMomentId;
  titleKey: string;
  bodyKey: string;
  params?: Record<string, string | number>;
}

export interface UpcomingIslamicMilestone {
  id: IslamicMilestoneId;
  titleKey: string;
  daysRemaining: number;
  targetDateKey: string;
  hijriDay: number;
  hijriMonth: HijriMonthKey;
  hijriYear: number;
}

interface ActiveMoment extends MomentDetails {
  secondaryMoment?: MomentDetails;
  donationCtaUrl?: string;
}

export interface OfflineMomentBannerItem extends ActiveMoment {
  kind: 'offline-moment';
  upcomingMilestones: UpcomingIslamicMilestone[];
}

export interface IwkzAnnouncementBannerItem {
  kind: 'iwkz-announcement';
  id: string;
  title: string;
  body: string;
  url?: string;
}

export type HomeBannerItem = OfflineMomentBannerItem | IwkzAnnouncementBannerItem;

type HijriCalendarDate = Omit<HijriDate, 'source'>;

interface MomentInput {
  year: number;
  month: number;
  day: number;
  hijri: HijriCalendarDate;
  hijriOverrides?: IwkzPrayerDataset['hijriOverrides'];
  hijriDeltaDays?: number;
}

function moment(id: OfflineMomentId, params?: MomentDetails['params'], body = 'body'): MomentDetails {
  const key = `home.moments.${id}`;
  return { id, titleKey: `${key}.title`, bodyKey: `${key}.${body}`, ...(params && { params }) };
}

const MAJOR_DATES: readonly { id: IslamicMilestoneId; month: HijriMonthKey; day: number }[] = [
  { id: 'ramadan_countdown', month: 'RAMADAN', day: 1 },
  { id: 'eid_al_fitr_countdown', month: 'SHAWWAL', day: 1 },
  { id: 'arafah_countdown', month: 'DHU_AL_HIJJAH', day: 9 },
  { id: 'eid_al_adha_countdown', month: 'DHU_AL_HIJJAH', day: 10 },
  { id: 'islamic_new_year_countdown', month: 'MUHARRAM', day: 1 },
  { id: 'ashura_countdown', month: 'MUHARRAM', day: 10 },
];

/** Hijri date `offset` days after the input date (pure UTC arithmetic, overrides first). */
function hijriAfter(input: MomentInput, offset: number) {
  const date = new Date(Date.UTC(input.year, input.month - 1, input.day + offset));
  const dateKey = date.toISOString().slice(0, 10);
  const hijri = input.hijriOverrides?.[dateKey]
    ?? resolveShiftedTabularHijri(
      date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), input.hijriDeltaDays ?? 0,
    );
  return { dateKey, hijri };
}

function daysUntilMonthStart(input: MomentInput, targetMonth: HijriMonthKey, limit: number) {
  for (let offset = 1; offset <= limit; offset += 1) {
    const { hijri } = hijriAfter(input, offset);
    if (hijri.month === targetMonth && hijri.day === 1) return offset;
  }
  return null;
}

function findUpcomingMilestones(input: MomentInput): UpcomingIslamicMilestone[] {
  const found: UpcomingIslamicMilestone[] = [];
  for (let offset = 1; offset <= 365 && found.length < 3; offset += 1) {
    const { dateKey, hijri } = hijriAfter(input, offset);
    const major = MAJOR_DATES.find((entry) => entry.month === hijri.month && entry.day === hijri.day);
    if (!major || found.some((milestone) => milestone.id === major.id)) continue;
    if (offset < 300 && major.month === input.hijri.month && major.day === input.hijri.day) continue;
    found.push({
      id: major.id,
      titleKey: moment(major.id).titleKey,
      daysRemaining: offset,
      targetDateKey: dateKey,
      hijriDay: hijri.day,
      hijriMonth: hijri.month,
      hijriYear: hijri.year,
    });
  }
  return found;
}

function resolveAyyamulBidh({ month, day }: HijriCalendarDate): MomentDetails | null {
  if (day < 12 || day > 15) return null;
  if (month === 'DHU_AL_HIJJAH') {
    // 12 and 13 Dhu al-Hijjah are days of Tashriq: fasting must never be suggested.
    return day >= 14 ? moment('ayyamul_bidh', undefined, 'dhulHijjahBody') : null;
  }
  return moment(day === 12 ? 'ayyamul_bidh_eve' : 'ayyamul_bidh');
}

function resolveAyyamulBidhCountdown(input: MomentInput): MomentDetails | null {
  for (let daysRemaining = 2; daysRemaining <= 5; daysRemaining += 1) {
    const { hijri } = hijriAfter(input, daysRemaining);
    if (hijri.day === 13 && hijri.month !== 'DHU_AL_HIJJAH') {
      return moment('ayyamul_bidh_countdown', { daysRemaining });
    }
  }
  return null;
}

function resolveSpecialDay({ month, day }: HijriCalendarDate): MomentDetails | null {
  if (month === 'SHAWWAL' && day === 1) return moment('eid_al_fitr');
  if (month === 'DHU_AL_HIJJAH' && day <= 10) {
    if (day === 10) return moment('eid_al_adha');
    return moment(day === 9 ? 'arafah_day' : 'dhul_hijjah_first_nine');
  }
  if (month === 'MUHARRAM') {
    if (day === 1) return moment('islamic_new_year');
    if (day >= 8 && day <= 10) return moment(day === 8 ? 'tasua_eve' : 'tasua_ashura');
  }
  if (month === 'RAJAB' && day <= 3) return moment('rajab_start');
  return null;
}

function resolveActiveMoment(input: MomentInput): ActiveMoment | null {
  const { month, day } = input.hijri;
  const ayyamulBidh = resolveAyyamulBidh(input.hijri);
  if (month !== 'RAMADAN') return resolveSpecialDay(input.hijri) ?? ayyamulBidh;

  if (day <= 20) {
    return {
      ...moment('ramadan_active', { day }),
      ...(ayyamulBidh && { secondaryMoment: ayyamulBidh }),
    };
  }
  const daysToEid = daysUntilMonthStart(input, 'SHAWWAL', 11);
  return {
    ...(daysToEid === null
      ? moment('ramadan_last_ten', undefined, 'bodyWithoutEidDate')
      : moment('ramadan_last_ten', { daysToEid })),
    donationCtaUrl: 'https://iwkz.de/donation',
  };
}

export function resolveIslamicMoment(input: MomentInput): OfflineMomentBannerItem | null {
  const upcomingMilestones = findUpcomingMilestones(input);
  const nearest = upcomingMilestones[0];
  const primary = resolveActiveMoment(input)
    ?? resolveAyyamulBidhCountdown(input)
    ?? (nearest ? moment(nearest.id, { daysRemaining: nearest.daysRemaining }) : null);

  return primary && { kind: 'offline-moment', ...primary, upcomingMilestones };
}
