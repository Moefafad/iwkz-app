import type { LastKnownLocation, PrayerAlerts, PreReminderMinutes } from '@/features/settings/types';

import { resolveAdhanFallbackDay } from '../adhanFallback';
import { formatEpochInTimeZone, getBerlinCalendarParts } from '../berlinTime';
import type { LivePrayerDay } from '../iwkzPrayerCache';
import { resolveIwkzBerlinDay } from '../resolveIwkzBerlinDay';
import { ALL_PRAYER_KEYS, OBLIGATORY_PRAYER_KEYS } from '../scheduleResolver';
import type { IwkzPrayerDataset, PrayerSource, ResolvedPrayerDay } from '../types';
import {
  MAX_ACTIVE_TRIGGERS, MAX_PLANNING_DAYS, NOTIFICATION_CHANNELS, PRAYER_TRIGGER_ID_PREFIX,
  SAFEGUARD_TRIGGER_ID, type NotificationCopyBuilder, type PlannedTriggerNotification,
  type TriggerWindowPlan,
} from './types';

const MINUTE_MS = 60_000;

export function countDailyAlertSlots(alerts: PrayerAlerts, preReminderMinutes: PreReminderMinutes): number {
  const mainSlots = ALL_PRAYER_KEYS.filter((key) => alerts[key] !== 'off').length;
  const reminderSlots = preReminderMinutes > 0
    ? OBLIGATORY_PRAYER_KEYS.filter((key) => alerts[key] !== 'off').length
    : 0;
  return mainSlots + reminderSlots;
}

type PlanParams = {
  nowMs: number;
  dataset: IwkzPrayerDataset;
  liveDays?: Record<string, LivePrayerDay>;
  effectiveSource: PrayerSource;
  lastKnownLocation: LastKnownLocation | null;
  alerts: PrayerAlerts;
  preReminderMinutes: PreReminderMinutes;
  copy: NotificationCopyBuilder;
  timeZone?: string;
  maxTriggers?: number;
  maxDays?: number;
};

function resolvePlanningDays(params: PlanParams, maxDays: number) {
  const { nowMs, dataset, liveDays, effectiveSource, lastKnownLocation } = params;
  let usedFallbackUnavailable = false;
  if (effectiveSource === 'adhan-fallback' && lastKnownLocation) {
    const tz = params.timeZone || 'Europe/Berlin';
    const { dateKey } = formatEpochInTimeZone(nowMs, tz);
    const year = Number(dateKey.slice(0, 4));
    const month = Number(dateKey.slice(5, 7));
    const day = Number(dateKey.slice(8, 10));
    const coords = { latitude: lastKnownLocation.lat, longitude: lastKnownLocation.lon };
    const days: ResolvedPrayerDay[] = [];
    // Yesterday's Isya can still be upcoming just after midnight.
    for (let offset = -1; offset <= maxDays; offset += 1) {
      const utcNoon = Date.UTC(year, month - 1, day + offset, 12);
      const localNoon = utcNoon - formatEpochInTimeZone(utcNoon, tz).offsetMinutes * MINUTE_MS;
      const resolved = resolveAdhanFallbackDay(localNoon, coords, tz);
      if (!resolved) {
        usedFallbackUnavailable = true;
        break;
      }
      days.push(resolved);
    }
    if (!usedFallbackUnavailable || days.length >= 3) return { days, usedFallbackUnavailable: false };
  }

  const { year, month, day } = getBerlinCalendarParts(nowMs);
  const days = Array.from({ length: maxDays + 1 }, (_, offset) => {
    const date = new Date(Date.UTC(year, month - 1, day + offset));
    return resolveIwkzBerlinDay({
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
    }, dataset, liveDays);
  });
  return { days, usedFallbackUnavailable };
}

export function buildTriggerWindowPlan(params: PlanParams): TriggerWindowPlan {
  const { nowMs, alerts, preReminderMinutes, copy } = params;
  const slotsPerDay = countDailyAlertSlots(alerts, preReminderMinutes);
  const emptyPlan = { triggers: [], slotsPerDay, coveredDays: 0, safeguardIncluded: false, usedFallbackUnavailable: false };
  if (slotsPerDay === 0) return emptyPlan;

  const cap = Math.max(1, Math.min(params.maxTriggers ?? MAX_ACTIVE_TRIGGERS, MAX_ACTIVE_TRIGGERS));
  const contentBudget = cap - 1;
  if (contentBudget === 0) return emptyPlan;

  const maxDays = Math.max(0, Math.min(params.maxDays ?? MAX_PLANNING_DAYS, MAX_PLANNING_DAYS));
  const { days, usedFallbackUnavailable } = resolvePlanningDays(params, maxDays);
  const byId = new Map<string, PlannedTriggerNotification>();
  for (const { dateKey, orderedPrayers } of days) {
    for (const { key, epochMs, displayTime } of orderedPrayers) {
      const rawMode = alerts[key];
      if (rawMode === 'off') continue;

      const mode = key === 'terbit' && rawMode === 'adhan' ? 'standard' : rawMode;
      const idBase = `${PRAYER_TRIGGER_ID_PREFIX}${dateKey}:${key}`;
      if (epochMs > nowMs) {
        const id = `${idBase}:main`;
        byId.set(id, {
          id, kind: 'prayer', prayerKey: key, dateKey, timestampMs: epochMs,
          channelId: NOTIFICATION_CHANNELS[mode],
          sound: mode === 'adhan' ? 'adhan_short' : 'default',
          title: copy.prayerTitle(key),
          body: copy.prayerBody(key, displayTime),
        });
      }
      const reminderMs = epochMs - preReminderMinutes * MINUTE_MS;
      if (preReminderMinutes > 0 && key !== 'terbit' && reminderMs > nowMs) {
        const id = `${idBase}:pre`;
        byId.set(id, {
          id, kind: 'pre-reminder', prayerKey: key, dateKey, timestampMs: reminderMs,
          channelId: NOTIFICATION_CHANNELS.reminder, sound: 'default',
          title: copy.preReminderTitle(key, preReminderMinutes),
          body: copy.preReminderBody(key, displayTime),
        });
      }
    }
  }

  const triggers = [...byId.values()].sort((a, b) =>
    a.timestampMs - b.timestampMs || (a.id < b.id ? -1 : Number(a.id > b.id)),
  ).slice(0, contentBudget);
  while (triggers.at(-1)?.kind === 'pre-reminder') triggers.pop();
  const coveredDays = new Set(triggers.map(({ dateKey }) => dateKey)).size;
  const lastTrigger = triggers.at(-1);
  if (lastTrigger) {
    triggers.push({
      id: SAFEGUARD_TRIGGER_ID, kind: 'safeguard', timestampMs: lastTrigger.timestampMs + MINUTE_MS,
      channelId: NOTIFICATION_CHANNELS.reminder, sound: 'default',
      title: copy.safeguardTitle(), body: copy.safeguardBody(),
    });
  }
  return { triggers, slotsPerDay, coveredDays, safeguardIncluded: Boolean(lastTrigger), usedFallbackUnavailable };
}
