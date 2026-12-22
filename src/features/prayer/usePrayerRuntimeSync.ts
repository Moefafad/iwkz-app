import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';

import { refreshAutoGpsLocation } from './location';
import {
  ensurePrayerBackgroundTaskRegistered, refreshNotificationPermissions, syncPrayerNotifications,
} from './notifications';

export function usePrayerRuntimeSync(): void {
  useEffect(() => {
    void ensurePrayerBackgroundTaskRegistered();
    void refreshNotificationPermissions();
    if (useSettingsStore.getState().locationMode === 'auto') {
      void refreshAutoGpsLocation({ requestPermission: false });
    }
    void syncPrayerNotifications();

    const unsubscribe = useSettingsStore.subscribe((current, previous) => {
      if (
        current.prayerAlerts !== previous.prayerAlerts ||
        current.preReminderMinutes !== previous.preReminderMinutes ||
        current.locationMode !== previous.locationMode ||
        current.effectivePrayerSource !== previous.effectivePrayerSource ||
        current.lastKnownLocation?.lat !== previous.lastKnownLocation?.lat ||
        current.lastKnownLocation?.lon !== previous.lastKnownLocation?.lon ||
        current.locale !== previous.locale
      ) {
        void syncPrayerNotifications();
      }
    });

    let mounted = true;
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', async (state) => {
      const becameActive = state === 'active' && previousState !== 'active';
      previousState = state;
      if (!becameActive) return;

      await refreshNotificationPermissions();
      if (mounted && useSettingsStore.getState().locationMode === 'auto') {
        await refreshAutoGpsLocation({ requestPermission: false });
      }
      if (mounted) await syncPrayerNotifications();
    });

    return () => {
      mounted = false;
      subscription.remove();
      unsubscribe();
    };
  }, []);
}
