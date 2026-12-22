import { definePrayerRescheduleBackgroundTask } from './backgroundTask';
import { registerNotifyKitBackgroundEventHandler } from './notifyKitScheduler';

registerNotifyKitBackgroundEventHandler();
definePrayerRescheduleBackgroundTask();
