import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';

import type { Coordinates } from '@/features/prayer/locationPolicy';
import { findNearestOfflineCity } from '@/features/prayer/offlineCity';
import citiesDach from '@/lib/cities-dach.json';
import { checkInternetReachable, subscribeInternetReachable } from '@/lib/network';
import i18n from '@/shared/i18n';

import {
  A11Y_ANNOUNCE_THROTTLE_MS,
  ALIGN_HAPTIC_COOLDOWN_MS,
  CALIBRATION_RECOVERY_MS,
  CHECKING_TIMEOUT_MS,
  LAST_KNOWN_LOCATION_MAX_AGE_MS,
  LOCATION_TIMEOUT_MS,
  MAX_CALIBRATION_RETRIES_BEFORE_ONLINE,
  SENSOR_STALE_TIMEOUT_MS,
} from './constants';
import { openAppPermissionSettings, openGoogleQiblaFinder, openLocationSettings } from './externalFallback';
import {
  computeDistanceToKaabaKm,
  computeQiblaBearing,
  evaluateAlignmentHysteresis,
  resolveTrueHeadingFromSample,
  shortestSignedAngleDiff,
} from './math';
import {
  defaultQiblaSensorAdapter,
  type QiblaSensorAdapter,
  type QiblaSensorReading,
  type QiblaSensorStartOptions,
} from './sensorAdapter';
import {
  deriveQiblaState,
  getCalibrationReason,
  isReadingTilted,
  isSensorReadingAccurate,
  type QiblaCalibrationReason,
  type QiblaState,
} from './stateMachine';

type ForegroundPermission = Pick<Location.LocationPermissionResponse, 'granted' | 'canAskAgain'>;
type LocationFix = {
  coords: Coordinates & { altitude?: number | null };
  timestamp: number;
};

export interface QiblaLocationProvider {
  getForegroundPermissionsAsync(): Promise<ForegroundPermission>;
  requestForegroundPermissionsAsync(): Promise<ForegroundPermission>;
  hasServicesEnabledAsync(): Promise<boolean>;
  getLastKnownPositionAsync(options: { maxAge: number }): Promise<LocationFix | null>;
  getCurrentPositionAsync(options: { accuracy: Location.LocationAccuracy; mayShowUserSettingsDialog?: boolean }): Promise<LocationFix>;
}

export interface QiblaNetworkProvider {
  checkInternetReachable(): Promise<boolean>;
  subscribeInternetReachable(onChange: (reachable: boolean) => void): { remove(): void };
}

export interface QiblaControllerOptions {
  sensorAdapter?: QiblaSensorAdapter;
  locationProvider?: QiblaLocationProvider;
  networkProvider?: QiblaNetworkProvider;
  haptics?: () => void | Promise<void>;
  announce?: (message: string) => void;
  suppressAnnouncements?: boolean;
}

export interface QiblaControllerResult {
  state: QiblaState;
  coords: Coordinates | null;
  calibrationReason: QiblaCalibrationReason;
  calibrationRetries: number;
  showOnlineFallbackAfterRetries: boolean;
  bearingDeg: number | null;
  distanceKm: number | null;
  headingDeg: number | null;
  turnDeltaDeg: number | null;
  tiltDegrees: number | null;
  magAccuracy: number | null;
  headingAccuracy: number | null;
  magneticFieldStrengthUt: number | null;
  cityName: string | null;
  isInternetReachable: boolean;
  canAskAgain: boolean;
  locationTimedOut: boolean;
  browserError: boolean;
  isHighAccuracy: boolean;
  hardwareProbeError: boolean;
  subscribeHeading(listener: (headingDeg: number | null) => void): { remove(): void };
  retryHardwareProbe(): void;
  requestLocationPermission(): Promise<void>;
  openLocationSettingsAction(): Promise<void>;
  retryLocation(): void;
  retryCalibration(): void;
  recheckNetwork(): Promise<void>;
  openOnlineQiblaFinder(): Promise<boolean>;
  clearBrowserError(): void;
}

type QiblaLocation = {
  coords: QiblaSensorStartOptions;
  bearingDeg: number;
  distanceKm: number;
  cityName: string | null;
};

type SessionState = {
  hardwareSupported: boolean | null;
  hardwareProbeError: boolean;
  permissionGranted: boolean | null;
  locationServicesEnabled: boolean | null;
  canAskAgain: boolean;
  isInternetReachable: boolean;
  place: QiblaLocation | null;
  locationTimedOut: boolean;
  isChecking: boolean;
  checkingTimedOut: boolean;
  reading: QiblaSensorReading | null;
  isAligned: boolean;
  wasTilted: boolean;
  calibrationRecoveryReason: QiblaCalibrationReason;
};

const INITIAL_SESSION: SessionState = {
  hardwareSupported: null,
  hardwareProbeError: false,
  permissionGranted: null,
  locationServicesEnabled: null,
  canAskAgain: true,
  isInternetReachable: false,
  place: null,
  locationTimedOut: false,
  isChecking: false,
  checkingTimedOut: false,
  reading: null,
  isAligned: false,
  wasTilted: false,
  calibrationRecoveryReason: null,
};

const expoNetwork: QiblaNetworkProvider = { checkInternetReachable, subscribeInternetReachable };
const successHaptic = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
const announceForAccessibility = (message: string) => AccessibilityInfo.announceForAccessibility(message);

function isValidFix(fix: LocationFix | null): fix is LocationFix {
  if (!fix) return false;
  const { latitude, longitude } = fix.coords;
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

function resolveLocation(fix: LocationFix): QiblaLocation {
  const { latitude, longitude, altitude } = fix.coords;
  const coords = { latitude, longitude };
  return {
    coords: {
      ...coords,
      altitudeMeters: typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : 0,
    },
    bearingDeg: computeQiblaBearing(coords),
    distanceKm: computeDistanceToKaabaKm(coords),
    cityName: findNearestOfflineCity(latitude, longitude, citiesDach)?.name ?? null,
  };
}

function getTurnDelta(headingDeg: number | null, bearingDeg: number | null) {
  return headingDeg === null || bearingDeg === null ? null : shortestSignedAngleDiff(headingDeg, bearingDeg);
}

function isLiveState(state: QiblaState): boolean {
  return state === 'LIVE_ALIGNED' || state === 'LIVE_TRACKING';
}

function getSensorView(snapshot: SessionState) {
  const { place, reading, calibrationRecoveryReason, checkingTimedOut } = snapshot;
  const headingDeg = reading && resolveTrueHeadingFromSample(reading);
  const turnDeltaDeg = getTurnDelta(headingDeg, place?.bearingDeg ?? null);
  const derivedState = deriveQiblaState({ ...snapshot, hasLocationFix: place !== null });
  const state = calibrationRecoveryReason && isLiveState(derivedState) ? 'NEEDS_CALIBRATION' : derivedState;
  const calibrationReason = state === 'NEEDS_CALIBRATION'
    ? calibrationRecoveryReason ?? getCalibrationReason(reading, checkingTimedOut)
    : null;
  const isHighAccuracy = isSensorReadingAccurate(reading) && reading !== null &&
    (reading.platform === 'android' ? reading.magAccuracy === 3 : (reading.headingAccuracy ?? Infinity) <= 5);
  return { state, headingDeg, turnDeltaDeg, calibrationReason, isHighAccuracy };
}

function getDisplayedTurn(delta: number | null): number | null {
  if (delta === null) return null;
  const degrees = Math.round(Math.abs(delta));
  return delta < 0 ? -degrees : degrees;
}

type ActiveSession = {
  close(): void;
  update(patch: Partial<SessionState>): void;
  retryCalibration(): void;
  refreshNetwork(): Promise<void>;
};

export function useQiblaController({
  sensorAdapter = defaultQiblaSensorAdapter,
  locationProvider = Location,
  networkProvider = expoNetwork,
  haptics = successHaptic,
  announce = announceForAccessibility,
  suppressAnnouncements = false,
}: QiblaControllerOptions = {}): QiblaControllerResult {
  const isFocused = useIsFocused();
  const [app, setApp] = useState(() => ({ active: AppState.currentState === 'active' }));
  const [attempt, setAttempt] = useState(0);
  const isActive = isFocused && app.active;
  const sessionKey = useMemo(
    () => ({ app, attempt, isActive, locationProvider, networkProvider, sensorAdapter }),
    [app, attempt, isActive, locationProvider, networkProvider, sensorAdapter],
  );
  const [sessionState, setSessionState] = useState<{ key: typeof sessionKey; snapshot: SessionState } | null>(null);
  const snapshot = sessionState?.key === sessionKey ? sessionState.snapshot : INITIAL_SESSION;
  const [calibrationRetries, setCalibrationRetries] = useState(0);
  const [browserError, setBrowserError] = useState(false);
  const sessionRef = useRef<ActiveSession | null>(null);
  const alignedRef = useRef(false);
  const wasTiltedRef = useRef(false);
  const headingListeners = useRef(new Set<(headingDeg: number | null) => void>());
  const subscribeHeading = useCallback<QiblaControllerResult['subscribeHeading']>((listener) => {
    headingListeners.current.add(listener);
    return { remove() { headingListeners.current.delete(listener); } };
  }, []);
  const permissionOverride = useRef<ForegroundPermission | null>(null);
  const requestingPermission = useRef(false);
  const mounted = useRef(false);
  const previousState = useRef<QiblaState | null>(null);
  const lastHapticAt = useRef(-Infinity);
  const lastAnnounceAt = useRef(-Infinity);
  const lastAlignedAnnounceAt = useRef(-Infinity);

  const restartAcquisition = useCallback((permission: ForegroundPermission | null = null) => {
    if (!sessionRef.current) return;
    permissionOverride.current = permission;
    sessionRef.current.close();
    setAttempt((previous) => previous + 1);
  }, []);

  useLayoutEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const active = nextState === 'active';
      if (!active) sessionRef.current?.close();
      setApp((previous) => previous.active === active ? previous : { active });
    });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
  }, []);

  useLayoutEffect(() => {
    const { isActive, locationProvider, networkProvider, sensorAdapter } = sessionKey;
    if (!isActive) return;

    alignedRef.current = false;
    wasTiltedRef.current = false;

    let closed = false;
    let committed = INITIAL_SESSION;
    let committedView = getSensorView(committed);
    let reading: QiblaSensorReading | null = null;
    let locationTimer: ReturnType<typeof setTimeout> | undefined;
    let checkingTimer: ReturnType<typeof setTimeout> | undefined;
    let staleTimer: ReturnType<typeof setTimeout> | undefined;
    let calibrationTimer: ReturnType<typeof setTimeout> | undefined;
    let headingSubscription: { remove(): void } | undefined;
    let networkSubscription: { remove(): void } | undefined;
    let focusSubscription: { remove(): void } | undefined;
    let networkRevision = 0;
    let focusRevision = 0;
    const grantedPermission = permissionOverride.current;
    permissionOverride.current = null;

    const update = (patch: Partial<SessionState>, sensorSample = false) => {
      if (closed) return;
      const next = { ...committed, ...patch };
      const view = getSensorView(next);
      if (sensorSample &&
        view.state === committedView.state &&
        (view.headingDeg === null) === (committedView.headingDeg === null) &&
        Object.is(getDisplayedTurn(view.turnDeltaDeg), getDisplayedTurn(committedView.turnDeltaDeg)) &&
        view.isHighAccuracy === committedView.isHighAccuracy &&
        view.calibrationReason === committedView.calibrationReason &&
        next.isChecking === committed.isChecking &&
        next.checkingTimedOut === committed.checkingTimedOut) return;

      const enteredLive = isLiveState(view.state) && !isLiveState(committedView.state);
      committed = next;
      committedView = view;
      setSessionState({ key: sessionKey, snapshot: next });
      if (enteredLive) setCalibrationRetries(0);
    };

    const emitHeading = (headingDeg: number | null) => {
      headingListeners.current.forEach((listener) => listener(headingDeg));
    };

    const syncAlignment = (bearingDeg: number | null, recoveryReason: QiblaCalibrationReason) => {
      const heading = reading && resolveTrueHeadingFromSample(reading);
      const delta = getTurnDelta(heading, bearingDeg);
      alignedRef.current = delta !== null && !wasTiltedRef.current && !recoveryReason &&
        isSensorReadingAccurate(reading) && evaluateAlignmentHysteresis(Math.abs(delta), alignedRef.current);
      return alignedRef.current;
    };

    const cancelCalibrationRecovery = () => {
      clearTimeout(calibrationTimer);
      calibrationTimer = undefined;
    };

    const clearReading = () => {
      clearTimeout(checkingTimer);
      clearTimeout(staleTimer);
      cancelCalibrationRecovery();
      reading = null;
      alignedRef.current = false;
      wasTiltedRef.current = false;
      if (headingSubscription) emitHeading(null);
    };

    const beginChecking = (place: QiblaLocation) => {
      clearReading();
      update({
        place, locationTimedOut: false, reading, isAligned: false, wasTilted: false,
        isChecking: true, checkingTimedOut: false, calibrationRecoveryReason: null,
      });
      checkingTimer = setTimeout(() => {
        update({ reading, wasTilted: wasTiltedRef.current, isChecking: false, checkingTimedOut: true });
      }, CHECKING_TIMEOUT_MS);
    };

    const receiveSample = (sample: QiblaSensorReading) => {
      if (closed) return;
      reading = sample;
      wasTiltedRef.current = isReadingTilted(sample.tiltDegrees, wasTiltedRef.current);
      const accurate = isSensorReadingAccurate(sample);
      const recoveryReason = accurate && !wasTiltedRef.current ? committedView.calibrationReason : null;

      if (accurate) clearTimeout(checkingTimer);
      if (recoveryReason) {
        calibrationTimer ??= setTimeout(() => {
          calibrationTimer = undefined;
          update({
            reading, calibrationRecoveryReason: null,
            isAligned: syncAlignment(committed.place?.bearingDeg ?? null, null),
          });
        }, CALIBRATION_RECOVERY_MS);
      } else {
        cancelCalibrationRecovery();
      }

      clearTimeout(staleTimer);
      staleTimer = setTimeout(() => {
        clearReading();
        update({
          reading, isAligned: false, wasTilted: false, calibrationRecoveryReason: null,
          isChecking: false, checkingTimedOut: true,
        });
      }, SENSOR_STALE_TIMEOUT_MS);

      emitHeading(resolveTrueHeadingFromSample(sample));
      if (reading !== sample) return;
      update({
        reading,
        wasTilted: wasTiltedRef.current,
        calibrationRecoveryReason: recoveryReason,
        isAligned: syncAlignment(committed.place?.bearingDeg ?? null, recoveryReason),
        isChecking: !accurate && committed.isChecking,
        checkingTimedOut: !accurate && committed.checkingTimedOut,
      }, true);
    };

    const startSensor = (coords: QiblaSensorStartOptions) => {
      try {
        headingSubscription ??= sensorAdapter.addHeadingListener(receiveSample);
        sensorAdapter.start(coords);
      } catch {
        // The checking deadline exposes a retry if the native sensor fails to start.
      }
    };

    const receiveFix = (fix: LocationFix) => {
      const place = resolveLocation(fix);
      if (committed.place) {
        update({
          place, reading, wasTilted: wasTiltedRef.current, locationTimedOut: false,
          isAligned: syncAlignment(place.bearingDeg, committed.calibrationRecoveryReason),
        });
      } else {
        beginChecking(place);
      }
      startSensor(place.coords);
    };

    const acquire = async () => {
      let supported: boolean;
      try {
        supported = (await sensorAdapter.getHardwareSupportAsync()).supported;
      } catch {
        update({ hardwareSupported: false, hardwareProbeError: true });
        return;
      }
      if (closed) return;
      if (!supported) {
        sensorAdapter.stop();
        update({ hardwareSupported: false, hardwareProbeError: false });
        return;
      }

      const permission = grantedPermission ?? await locationProvider.getForegroundPermissionsAsync()
        .catch(() => ({ granted: false, canAskAgain: true }));
      if (closed) return;
      if (!permission.granted) {
        update({ hardwareSupported: true, permissionGranted: false, canAskAgain: permission.canAskAgain });
        return;
      }

      const enabled = await locationProvider.hasServicesEnabledAsync().catch(() => false);
      if (closed) return;
      update({
        hardwareSupported: true,
        permissionGranted: true,
        locationServicesEnabled: enabled,
        canAskAgain: permission.canAskAgain,
      });
      if (!enabled) return;

      locationTimer = setTimeout(() => {
        if (!committed.place) update({ locationTimedOut: true });
      }, LOCATION_TIMEOUT_MS);

      void locationProvider.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_LOCATION_MAX_AGE_MS })
        .then((fix) => {
          if (closed || committed.locationTimedOut || committed.place || !isValidFix(fix)) return;
          const age = Date.now() - fix.timestamp;
          if (age >= 0 && age <= LAST_KNOWN_LOCATION_MAX_AGE_MS) receiveFix(fix);
        })
        .catch(() => { /* A fresh fix can still arrive. */ });

      const fresh = await locationProvider.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        mayShowUserSettingsDialog: false,
      }).catch(() => null);
      if (closed || !isValidFix(fresh)) return;
      clearTimeout(locationTimer);
      receiveFix(fresh);
    };

    const refreshNetwork = async () => {
      const revision = ++networkRevision;
      const reachable = await networkProvider.checkInternetReachable().catch(() => false);
      if (revision === networkRevision) update({ isInternetReachable: reachable === true });
    };

    const session: ActiveSession = {
      close() {
        if (closed) return;
        closed = true;
        sessionRef.current = null;
        clearTimeout(locationTimer);
        clearReading();
        sensorAdapter.stop();
        headingSubscription?.remove();
        networkSubscription?.remove();
        focusSubscription?.remove();
      },
      update,
      retryCalibration() {
        const { place, checkingTimedOut } = committed;
        if (closed || !place) return;
        if (committedView.state === 'NEEDS_CALIBRATION' || checkingTimedOut) {
          setCalibrationRetries((retries) => retries + 1);
        }
        beginChecking(place);
        startSensor(place.coords);
      },
      refreshNetwork,
    };

    sessionRef.current = session;
    void acquire();
    void refreshNetwork();
    networkSubscription = networkProvider.subscribeInternetReachable((reachable) => {
      if (closed) return;
      networkRevision += 1;
      update({ isInternetReachable: reachable === true });
    });

    if (Platform.OS === 'android') {
      focusSubscription = AppState.addEventListener('focus', () => {
        if (closed || !committed.hardwareSupported || !committed.permissionGranted) return;
        const revision = ++focusRevision;
        void locationProvider.hasServicesEnabledAsync().catch(() => false).then((enabled) => {
          if (!closed && revision === focusRevision && enabled !== committed.locationServicesEnabled) {
            restartAcquisition();
          }
        });
      });
    }

    return session.close;
  }, [restartAcquisition, sessionKey]);

  const { place, reading, isInternetReachable } = snapshot;
  const bearingDeg = place?.bearingDeg ?? null;
  const { state, headingDeg, turnDeltaDeg, calibrationReason, isHighAccuracy } = getSensorView(snapshot);

  useEffect(() => {
    if (!isActive) {
      previousState.current = null;
      return;
    }

    const stateChanged = state !== previousState.current;
    previousState.current = state;
    const now = Date.now();
    if (state === 'LIVE_ALIGNED' && stateChanged) {
      if (now - lastHapticAt.current >= ALIGN_HAPTIC_COOLDOWN_MS) {
        lastHapticAt.current = now;
        void Promise.resolve(haptics()).catch(() => { /* Haptics are optional feedback. */ });
      }
      if (!suppressAnnouncements && now - lastAlignedAnnounceAt.current >= A11Y_ANNOUNCE_THROTTLE_MS) {
        lastAlignedAnnounceAt.current = now;
        lastAnnounceAt.current = now;
        announce(i18n.t('qibla.guidance.aligned'));
      }
    } else if (suppressAnnouncements) {
      return;
    } else if (stateChanged && state === 'TILT_WARNING') {
      announce(i18n.t('qibla.states.tiltWarningBanner'));
    } else if (stateChanged && state === 'NEEDS_CALIBRATION') {
      announce(i18n.t('qibla.states.needsCalibrationTitle'));
    } else if (state === 'LIVE_TRACKING' && turnDeltaDeg !== null &&
      now - lastAnnounceAt.current >= A11Y_ANNOUNCE_THROTTLE_MS) {
      lastAnnounceAt.current = now;
      announce(i18n.t(turnDeltaDeg >= 0 ? 'qibla.guidance.turnRight' : 'qibla.guidance.turnLeft', {
        degrees: Math.round(Math.abs(turnDeltaDeg)),
      }));
    }
  }, [announce, haptics, isActive, state, suppressAnnouncements, turnDeltaDeg]);

  const requestLocationPermission = async () => {
    if (!sessionRef.current || requestingPermission.current) return;
    requestingPermission.current = true;
    try {
      if (!snapshot.canAskAgain) {
        await openAppPermissionSettings();
        return;
      }
      const permission = await locationProvider.requestForegroundPermissionsAsync();
      if (!mounted.current) return;
      if (permission.granted) {
        restartAcquisition(permission);
      } else {
        sessionRef.current?.update({ permissionGranted: false, canAskAgain: permission.canAskAgain });
      }
    } catch {
      // The permission action can be retried if the prompt fails.
    } finally {
      requestingPermission.current = false;
    }
  };

  const openOnlineQiblaFinder = async () => {
    const opened = await openGoogleQiblaFinder(isInternetReachable);
    if (!opened && isInternetReachable && mounted.current) setBrowserError(true);
    return opened;
  };

  return {
    state,
    coords: place?.coords ?? null,
    calibrationReason,
    calibrationRetries,
    showOnlineFallbackAfterRetries: calibrationRetries >= MAX_CALIBRATION_RETRIES_BEFORE_ONLINE,
    bearingDeg,
    distanceKm: place?.distanceKm ?? null,
    headingDeg,
    turnDeltaDeg,
    tiltDegrees: reading?.tiltDegrees ?? null,
    magAccuracy: reading?.magAccuracy ?? null,
    headingAccuracy: reading?.headingAccuracy ?? null,
    magneticFieldStrengthUt: reading?.magneticFieldStrengthUt ?? null,
    cityName: place?.cityName ?? null,
    isInternetReachable,
    canAskAgain: snapshot.canAskAgain,
    locationTimedOut: snapshot.locationTimedOut,
    browserError,
    isHighAccuracy,
    hardwareProbeError: snapshot.hardwareProbeError,
    subscribeHeading,
    retryHardwareProbe: () => restartAcquisition(),
    requestLocationPermission,
    openLocationSettingsAction: openLocationSettings,
    retryLocation: () => restartAcquisition(),
    retryCalibration: () => sessionRef.current?.retryCalibration(),
    recheckNetwork: async () => sessionRef.current?.refreshNetwork(),
    openOnlineQiblaFinder,
    clearBrowserError: () => setBrowserError(false),
  };
}
