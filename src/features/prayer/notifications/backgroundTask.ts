import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { refreshIwkzLivePrayer } from '../iwkzPrayerApi';
import { syncPrayerNotifications } from './controller';
import { PRAYER_RESCHEDULE_TASK_NAME } from './types';

let taskDefined = false;

export function definePrayerRescheduleBackgroundTask(): void {
  if (taskDefined || TaskManager.isTaskDefined(PRAYER_RESCHEDULE_TASK_NAME)) return;

  // Expo's Android WorkManager task requires NetworkType.CONNECTED. Permanently offline
  // devices rely on the end-of-window safeguard trigger (iwkz-prayer:safeguard).
  TaskManager.defineTask(PRAYER_RESCHEDULE_TASK_NAME, async () => {
    try {
      await refreshIwkzLivePrayer().catch(() => {});
      const result = await syncPrayerNotifications();
      return result.error ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
  taskDefined = true;
}

export async function ensurePrayerBackgroundTaskRegistered(): Promise<boolean> {
  try {
    if (await BackgroundTask.getStatusAsync() !== BackgroundTask.BackgroundTaskStatus.Available) return false;
    if (!await TaskManager.isTaskRegisteredAsync(PRAYER_RESCHEDULE_TASK_NAME)) {
      await BackgroundTask.registerTaskAsync(PRAYER_RESCHEDULE_TASK_NAME, { minimumInterval: 720 });
    }
    return true;
  } catch {
    return false;
  }
}
