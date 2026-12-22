import * as ExpoLinking from 'expo-linking';
import { Linking, Platform } from 'react-native';

import { GOOGLE_QIBLA_FINDER_URL } from './constants';

export async function openGoogleQiblaFinder(isInternetReachable: boolean): Promise<boolean> {
  if (isInternetReachable !== true) return false;

  try {
    await ExpoLinking.openURL(GOOGLE_QIBLA_FINDER_URL);
    return true;
  } catch {
    return false;
  }
}

export async function openLocationSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return;
    } catch {
      // App settings are available when the device cannot handle the intent.
    }
  }
  await openAppPermissionSettings();
}

export async function openAppPermissionSettings(): Promise<void> {
  try {
    await ExpoLinking.openSettings();
  } catch {
    // The device could not open app settings.
  }
}
