import {
  addNetworkStateListener,
  getNetworkStateAsync,
} from 'expo-network';

/**
 * Checks whether the device reports actual internet reachability.
 * Only strict `isInternetReachable === true` counts as online.
 */
export async function checkInternetReachable(): Promise<boolean> {
  try {
    const state = await getNetworkStateAsync();
    return state.isInternetReachable === true;
  } catch {
    return false;
  }
}

/**
 * Subscribes to network state changes and notifies with strict
 * `isInternetReachable === true` boolean values.
 */
export function subscribeInternetReachable(
  onChange: (reachable: boolean) => void,
): { remove: () => void } {
  return addNetworkStateListener((event) => {
    onChange(event.isInternetReachable === true);
  });
}
