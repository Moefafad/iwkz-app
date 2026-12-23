import { resolveShiftedTabularHijri } from '../prayer/hijri';
import type { HijriDate, HijriMonthKey, IwkzPrayerDataset } from '../prayer/types';

export type IslamicMilestoneId =
  | 'ramadan_countdown'
  | 'eid_al_fitr_countdown'
  | 'arafah_countdown'
  | 'eid_al_adha_countdown'
  | 'islamic_new_year_countdown'
  | 'ashura_countdown'
  | 'maulid_nabi_countdown'
  | 'isra_miraj_countdown'
  | 'nuzulul_quran_countdown'
  | 'ayyamul_bidh_countdown';

export type OfflineMomentId =
  | IslamicMilestoneId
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
  | 'tasua_ashura'
  | 'maulid_nabi'
  | 'isra_miraj'
  | 'nuzulul_quran';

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
  /** Gregorian `DD/MM` of `targetDateKey`. */
  dateShort: string;
  /** Set only when the event needs other than its default body copy. */
  bodyKey?: string;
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
  { id: 'maulid_nabi_countdown', month: 'RABI_AL_AWWAL', day: 12 },
  { id: 'isra_miraj_countdown', month: 'RAJAB', day: 27 },
  { id: 'nuzulul_quran_countdown', month: 'RAMADAN', day: 17 },
];

const MAX_UPCOMING = 5;

/** Zero-padded Gregorian `DD/MM` of a `YYYY-MM-DD` key. */
function formatDayMonth(dateKey: string) {
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
}

/** The dated Hijri event falling on `month`/`day`, including the monthly White Days. */
function milestoneOn({ month, day }: HijriCalendarDate) {
  const major = MAJOR_DATES.find((entry) => entry.month === month && entry.day === day);
  if (major) return { id: major.id };
  // Ramadan is fasted in full, so it has no White Days to count down to.
  if (month === 'RAMADAN') return null;
  // 13 Dhu al-Hijjah is a day of Tashriq, so that month's White Days start on the 14th.
  if (month === 'DHU_AL_HIJJAH') {
    return day === 14 ? { id: 'ayyamul_bidh_countdown' as const, body: 'dhulHijjahBody' } : null;
  }
  return day === 13 ? { id: 'ayyamul_bidh_countdown' as const } : null;
}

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
  const today = input.hijri;
  const inWhiteDays = today.day >= 12 && today.day <= 15;
  // From Eid al-Adha through Tashriq (10 to 13 Dhu al-Hijjah) no fasting may be previewed.
  const hideWhiteDays = inWhiteDays
    || (today.month === 'DHU_AL_HIJJAH' && today.day >= 10 && today.day <= 15);
  for (let offset = 1; offset <= 365 && found.length < MAX_UPCOMING; offset += 1) {
    const { dateKey, hijri } = hijriAfter(input, offset);
    const event = milestoneOn(hijri);
    if (!event || found.some((milestone) => milestone.id === event.id
      && milestone.hijriMonth === hijri.month && milestone.hijriYear === hijri.year)) continue;
    // Never repeat today's own date, nor this month's White Days once they are hidden.
    if (offset < 300 && hijri.month === today.month
      && (hijri.day === today.day || (hideWhiteDays && event.id === 'ayyamul_bidh_countdown'))) continue;
    const { titleKey, bodyKey } = moment(event.id, undefined, event.body);
    found.push({
      id: event.id,
      titleKey,
      ...(event.body && { bodyKey }),
      daysRemaining: offset,
      targetDateKey: dateKey,
      dateShort: formatDayMonth(dateKey),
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
  if (month === 'RAJAB') {
    if (day <= 3) return moment('rajab_start');
    if (day === 27) return moment('isra_miraj');
  }
  if (month === 'RABI_AL_AWWAL' && day === 12) return moment('maulid_nabi');
  return null;
}

function resolveActiveMoment(input: MomentInput): ActiveMoment | null {
  const { month, day } = input.hijri;
  const ayyamulBidh = resolveAyyamulBidh(input.hijri);
  if (month !== 'RAMADAN') {
    const special = resolveSpecialDay(input.hijri);
    if (!special) return ayyamulBidh;
    // Maulid shares 12 Rabiul Awal with the White Days eve.
    return { ...special, ...(ayyamulBidh && { secondaryMoment: ayyamulBidh }) };
  }

  if (day <= 20) {
    const secondary = day === 17 ? moment('nuzulul_quran') : ayyamulBidh;
    return {
      ...moment('ramadan_active', { day }),
      ...(secondary && { secondaryMoment: secondary }),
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

function countdownTo(milestone: UpcomingIslamicMilestone): MomentDetails {
  const { id, bodyKey, daysRemaining, dateShort } = milestone;
  return { ...moment(id, { daysRemaining, date: dateShort }), ...(bodyKey && { bodyKey }) };
}

/** Eve titles announce tomorrow, so they carry tomorrow's date; everything else today's. */
function dated(input: MomentInput, details: MomentDetails): MomentDetails {
  const isEve = details.id === 'ayyamul_bidh_eve' || details.id === 'tasua_eve';
  const date = formatDayMonth(hijriAfter(input, isEve ? 1 : 0).dateKey);
  return { ...details, params: { ...details.params, date } };
}

export function resolveIslamicMoment(input: MomentInput): OfflineMomentBannerItem | null {
  const upcomingMilestones = findUpcomingMilestones(input);
  const nearest = upcomingMilestones[0];
  const active = resolveActiveMoment(input);
  if (!active) {
    return nearest ? { kind: 'offline-moment', ...countdownTo(nearest), upcomingMilestones } : null;
  }

  const { secondaryMoment } = active;
  return {
    kind: 'offline-moment',
    ...active,
    ...dated(input, active),
    ...(secondaryMoment && { secondaryMoment: dated(input, secondaryMoment) }),
    upcomingMilestones,
  };
}
