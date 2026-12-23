import { useEffect } from 'react';
import { AppState } from 'react-native';

import bundledDataset from '../../../assets/data/iwkz-prayer-berlin.json';
import { useSettingsStore } from '@/features/settings/store';
import type { SettingsState } from '@/features/settings/types';
import { checkInternetReachable } from '@/lib/network';

import { getBerlinCalendarParts } from './berlinTime';
import { parseIwkzLivePrayerPayload, useLivePrayerStore, type LivePrayerDay } from './iwkzPrayerCache';
import { syncPrayerNotifications } from './notifications/controller';
import { resolveIwkzBerlinDay } from './resolveIwkzBerlinDay';
import { ALL_PRAYER_KEYS } from './scheduleResolver';
import type { IwkzPrayerDataset } from './types';

export {
  LIVE_PRAYER_CACHE_KEY, LIVE_PRAYER_MAX_DAYS, mapHijriMonthName, parseIwkzLivePrayerPayload, useLivePrayerStore,
} from './iwkzPrayerCache';
export type { LivePrayerDay } from './iwkzPrayerCache';

export const IWKZ_PRAYER_TIME_URL = 'https://www.iwkz.de/api/prayer-time';
export const LIVE_PRAYER_TTL_MS = 6 * 60 * 60 * 1000;
export const LIVE_PRAYER_TIMEOUT_MS = 5_000;
export const MAX_LIVE_DRIFT_MINUTES = 35;
export const MAX_LIVE_DATE_OFFSET_DAYS = 1;

const LIVE_PRAYER_REACHABILITY_TIMEOUT_MS = 3_000;
const iwkzPrayerDataset = bundledDataset as unknown as IwkzPrayerDataset;

type RefreshOptions = { nowMs?: number; force?: boolean };
type RefreshFailureReason =
  | 'disabled' | 'non-berlin' | 'fresh-cache' | 'offline'
  | 'http-error' | 'invalid-payload' | 'timeout-or-network';
type RefreshResult = { updated: true; reason: 'updated' } | { updated: false; reason: RefreshFailureReason };

function usesBerlinSource(settings: SettingsState): boolean {
  return settings.locationMode === 'berlin' || settings.effectivePrayerSource === 'iwkz-berlin';
}

function getRefreshBlocker() {
  const settings = useSettingsStore.getState();
  if (settings.homeLiveSyncEnabled !== true) return 'disabled';
  return usesBerlinSource(settings) ? null : 'non-berlin';
}

async function checkInternetWithTimeout(): Promise<boolean> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      checkInternetReachable(),
      new Promise<false>((resolve) => {
        timeout = setTimeout(() => resolve(false), LIVE_PRAYER_REACHABILITY_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function isPlausibleLiveSchedule(entry: LivePrayerDay, nowMs: number): boolean {
  const { year, month, day } = entry;
  const berlin = getBerlinCalendarParts(nowMs);
  const dateOffsetMs = Date.UTC(year, month - 1, day) - Date.UTC(berlin.year, berlin.month - 1, berlin.day);
  if (Math.abs(dateOffsetMs) > MAX_LIVE_DATE_OFFSET_DAYS * 86_400_000) return false;

  const live = resolveIwkzBerlinDay(entry, iwkzPrayerDataset, { [entry.dateKey]: entry });
  const bundled = resolveIwkzBerlinDay(entry, iwkzPrayerDataset);
  return ALL_PRAYER_KEYS.every((key) =>
    Math.abs(live.prayers[key].epochMs - bundled.prayers[key].epochMs) <= MAX_LIVE_DRIFT_MINUTES * 60_000,
  );
}

async function fetchLivePrayer(clockOverride?: number): Promise<RefreshResult> {
  if (await checkInternetWithTimeout() !== true) return { updated: false, reason: 'offline' };

  const blocker = getRefreshBlocker();
  if (blocker) return { updated: false, reason: blocker };

  useLivePrayerStore.setState({ lastAttemptAtMs: clockOverride ?? Date.now() });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LIVE_PRAYER_TIMEOUT_MS);
  try {
    const response = await fetch(IWKZ_PRAYER_TIME_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    });
    if (controller.signal.aborted) return { updated: false, reason: 'timeout-or-network' };
    if (!response.ok) return { updated: false, reason: 'http-error' };
    const raw: unknown = await response.json();
    if (controller.signal.aborted) return { updated: false, reason: 'timeout-or-network' };
    const fetchedAtMs = clockOverride ?? Date.now();
    const entry = parseIwkzLivePrayerPayload(raw, fetchedAtMs);
    if (!entry || !isPlausibleLiveSchedule(entry, fetchedAtMs)) {
      return { updated: false, reason: 'invalid-payload' };
    }

    const latestBlocker = getRefreshBlocker();
    if (latestBlocker) return { updated: false, reason: latestBlocker };
    useLivePrayerStore.getState().setLiveDay(entry);
    return { updated: true, reason: 'updated' };
  } catch (error) {
    const malformedJson = typeof error === 'object' && error !== null && 'name' in error && error.name === 'SyntaxError';
    return {
      updated: false,
      reason: malformedJson && !controller.signal.aborted ? 'invalid-payload' : 'timeout-or-network',
    };
  } finally {
    clearTimeout(timeout);
  }
}

let inFlight: Promise<RefreshResult> | undefined;

export function refreshIwkzLivePrayer(options: RefreshOptions = {}): Promise<RefreshResult> {
  const blocker = getRefreshBlocker();
  if (blocker) return Promise.resolve({ updated: false, reason: blocker });

  const nowMs = options.nowMs ?? Date.now();
  const { dateKey } = getBerlinCalendarParts(nowMs);
  const entry = useLivePrayerStore.getState().days[dateKey];
  if (!options.force && entry) {
    const ageMs = nowMs - entry.fetchedAtMs;
    if (ageMs >= 0 && ageMs < LIVE_PRAYER_TTL_MS) {
      return Promise.resolve({ updated: false, reason: 'fresh-cache' });
    }
  }

  inFlight ??= fetchLivePrayer(options.nowMs).finally(() => { inFlight = undefined; });
  return inFlight;
}

export function useIwkzLivePrayerSync(): void {
  useEffect(() => {
    let mounted = true;
    const observed = new WeakSet<ReturnType<typeof refreshIwkzLivePrayer>>();
    const refresh = () => {
      const attempt = refreshIwkzLivePrayer();
      if (observed.has(attempt)) return;
      observed.add(attempt);
      void attempt.then((result) => {
        if (result.updated && mounted) void syncPrayerNotifications();
      });
    };

    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (state) => {
      const becameActive = state === 'active' && previousState !== 'active';
      previousState = state;
      if (becameActive) refresh();
    });
    const unsubscribe = useSettingsStore.subscribe((current, previous) => {
      const enabled = current.homeLiveSyncEnabled && !previous.homeLiveSyncEnabled;
      const returnedToBerlin = usesBerlinSource(current) && !usesBerlinSource(previous);
      if (enabled || returnedToBerlin) refresh();
    });
    refresh();

    return () => {
      mounted = false;
      subscription.remove();
      unsubscribe();
    };
  }, []);
}
