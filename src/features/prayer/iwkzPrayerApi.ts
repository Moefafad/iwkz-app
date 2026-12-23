import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import type { SettingsState } from '@/features/settings/types';
import { checkInternetReachable } from '@/lib/network';

import { getBerlinCalendarParts } from './berlinTime';
import { parseIwkzLivePrayerPayload, useLivePrayerStore } from './iwkzPrayerCache';
import { syncPrayerNotifications } from './notifications/controller';

export {
  LIVE_PRAYER_CACHE_KEY, LIVE_PRAYER_MAX_DAYS, mapHijriMonthName, parseIwkzLivePrayerPayload, useLivePrayerStore,
} from './iwkzPrayerCache';
export type { LivePrayerDay } from './iwkzPrayerCache';

export const IWKZ_PRAYER_TIME_URL = 'https://www.iwkz.de/api/prayer-time';
export const LIVE_PRAYER_TTL_MS = 6 * 60 * 60 * 1000;
export const LIVE_PRAYER_TIMEOUT_MS = 5_000;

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

async function fetchLivePrayer(clockOverride?: number): Promise<RefreshResult> {
  if (await checkInternetReachable() !== true) return { updated: false, reason: 'offline' };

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
    const entry = parseIwkzLivePrayerPayload(raw, clockOverride ?? Date.now());
    if (!entry) return { updated: false, reason: 'invalid-payload' };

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
