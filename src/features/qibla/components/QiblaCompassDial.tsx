import { memo, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import type { AppLocale } from '@/features/settings/types';
import { AppText, useAppTheme } from '@/shared/components';

import { formatBearing, getDialCardinals, unwrapAngle } from '../math';

export type QiblaCompassDialProps = {
  headingDeg: number | null;
  /** Per-sample heading stream; drives the rotation without re-rendering the screen. */
  subscribeHeading?: (listener: (headingDeg: number | null) => void) => { remove(): void };
  bearingDeg: number | null;
  turnDeltaDeg: number | null;
  locale: AppLocale;
  aligned: boolean;
  dimmed: boolean;
};

const SIZE = 280;
const CENTER = SIZE / 2;
const DIAL_RADIUS = 96;
const CARDINAL_RADIUS = 70;
const MARKER_RADIUS = 110;
const CARDINAL_BOX = 32;
const EMBLEM_BOX = 18;
const VIEW_BOX = `0 0 ${SIZE} ${SIZE}`;
const TICKS = Array.from({ length: 12 }, (_, index) => index * 30);

function pointOnDial(angleDeg: number, radius: number) {
  const radians = (angleDeg * Math.PI) / 180;
  return { x: CENTER + radius * Math.sin(radians), y: CENTER - radius * Math.cos(radians) };
}

/**
 * One rotating dial under a fixed phone index at 12 o'clock. The Kaaba marker is part of the
 * dial, so turning the phone brings it under the index. Nothing is drawn without a heading.
 */
export function QiblaCompassDial({
  headingDeg,
  subscribeHeading,
  bearingDeg,
  turnDeltaDeg,
  locale,
  aligned,
  dimmed,
}: QiblaCompassDialProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const heading = typeof headingDeg === 'number' && Number.isFinite(headingDeg) ? headingDeg : null;
  // Seeded from the first heading so mounting never sweeps in from north.
  const rotation = useSharedValue(heading === null ? 0 : -heading);
  // Accumulated, never normalised: crossing north must turn 2 degrees, not 358.
  const unwrappedRef = useRef(heading === null ? 0 : -heading);
  const hadHeadingRef = useRef(heading !== null);

  const applyHeading = useCallback(
    (next: number | null) => {
      if (next === null || !Number.isFinite(next)) {
        hadHeadingRef.current = false;
        return;
      }
      const target = unwrapAngle(unwrappedRef.current, -next);
      unwrappedRef.current = target;
      rotation.set(
        reducedMotion || !hadHeadingRef.current ? target : withTiming(target, { duration: 90 }),
      );
      hadHeadingRef.current = true;
    },
    [reducedMotion, rotation],
  );

  useEffect(() => {
    applyHeading(heading);
  }, [applyHeading, heading]);

  useEffect(() => {
    const subscription = subscribeHeading?.(applyHeading);
    return () => subscription?.remove();
  }, [applyHeading, subscribeHeading]);

  const rotationStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));

  if (heading === null) return null;

  const highlighted = aligned && !dimmed;
  const cardinals = getDialCardinals(locale);
  const letters = [
    { key: 'north', angle: 0, label: cardinals.north },
    { key: 'east', angle: 90, label: cardinals.east },
    { key: 'south', angle: 180, label: cardinals.south },
    { key: 'west', angle: 270, label: cardinals.west },
  ];

  const bearing = bearingDeg === null ? '—' : formatBearing(bearingDeg, locale);
  let label = t('qibla.guidance.dialA11yDimmed', { bearing });
  if (!dimmed && aligned) {
    label = t('qibla.guidance.dialA11yAligned', { bearing });
  } else if (!dimmed && turnDeltaDeg !== null) {
    label = t(turnDeltaDeg >= 0 ? 'qibla.guidance.dialA11yTurnRight' : 'qibla.guidance.dialA11yTurnLeft', {
      degrees: Math.round(Math.abs(turnDeltaDeg)),
      bearing,
    });
  }

  return (
    <View
      testID="qibla-compass-dial"
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: SIZE, height: SIZE, alignSelf: 'center' }}
    >
      <Animated.View
        testID="qibla-dial-layer"
        style={[{ width: SIZE, height: SIZE, opacity: dimmed ? 0.45 : 1 }, rotationStyle]}
      >
        <DialFace bearingDeg={bearingDeg} dimmed={dimmed} />
        {letters.map(({ key, angle, label: letter }) => (
          <Upright
            key={key}
            testID={`qibla-cardinal-${key}`}
            {...pointOnDial(angle, CARDINAL_RADIUS)}
            size={CARDINAL_BOX}
            rotation={rotation}
          >
            {/* Unscaled: the letters sit in fixed dial geometry; the dial label carries the text. */}
            <AppText
              allowFontScaling={false}
              font="lexendSemiBold"
              size={14}
              color={angle === 0 ? tokens.errorText : tokens.textSecondary}
            >
              {letter}
            </AppText>
          </Upright>
        ))}
        {bearingDeg !== null ? (
          <Upright
            testID="qibla-kaaba-emblem"
            {...pointOnDial(bearingDeg, MARKER_RADIUS)}
            size={EMBLEM_BOX}
            rotation={rotation}
          >
            <Svg width={EMBLEM_BOX} height={EMBLEM_BOX}>
              <Rect
                x={2}
                y={2}
                width={14}
                height={14}
                rx={2}
                fill={tokens.surface}
                stroke={tokens.textPrimary}
                strokeWidth={1.5}
              />
              <Line x1={2} y1={7} x2={16} y2={7} stroke={tokens.accentBorder} strokeWidth={2} />
            </Svg>
          </Upright>
        ) : null}
      </Animated.View>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={SIZE} height={SIZE} viewBox={VIEW_BOX}>
          {highlighted ? (
            <Circle
              testID="qibla-aligned-ring"
              cx={CENTER}
              cy={CENTER}
              r={132}
              fill="none"
              stroke={tokens.primary}
              strokeWidth={4}
            />
          ) : null}
          <Path
            d={`M${CENTER} 2 L${CENTER + 9} 17 L${CENTER - 9} 17 Z`}
            fill={highlighted ? tokens.primary : tokens.textPrimary}
          />
          <Circle
            cx={CENTER}
            cy={CENTER}
            r={6}
            fill={tokens.surface}
            stroke={tokens.textSecondary}
            strokeWidth={2}
          />
        </Svg>
      </View>
    </View>
  );
}

/** Static part of the dial. It takes no heading, so sensor ticks never redraw the SVG. */
const DialFace = memo(function DialFace({
  bearingDeg,
  dimmed,
}: {
  bearingDeg: number | null;
  dimmed: boolean;
}) {
  const { tokens } = useAppTheme();
  const markerColor = dimmed ? tokens.textSecondary : tokens.primary;
  return (
    <Svg width={SIZE} height={SIZE} viewBox={VIEW_BOX}>
      <Circle
        cx={CENTER}
        cy={CENTER}
        r={DIAL_RADIUS}
        fill={tokens.surface}
        stroke={tokens.border}
        strokeWidth={2}
      />
      {TICKS.map((angle) => {
        const major = angle % 90 === 0;
        return (
          <Line
            key={angle}
            x1={CENTER}
            y1={CENTER - DIAL_RADIUS}
            x2={CENTER}
            y2={CENTER - DIAL_RADIUS + (major ? 12 : 7)}
            stroke={angle === 0 ? tokens.errorText : tokens.iconMuted}
            strokeWidth={major ? 2.5 : 1.5}
            transform={`rotate(${angle} ${CENTER} ${CENTER})`}
          />
        );
      })}
      {bearingDeg !== null ? (
        <G testID="qibla-kaaba-marker" transform={`rotate(${bearingDeg} ${CENTER} ${CENTER})`}>
          <Line
            x1={CENTER}
            y1={CENTER}
            x2={CENTER}
            y2={CENTER - MARKER_RADIUS + 14}
            stroke={markerColor}
            strokeWidth={2}
            strokeDasharray="4 4"
          />
          <Circle
            cx={CENTER}
            cy={CENTER - MARKER_RADIUS}
            r={14}
            fill={dimmed ? tokens.surfaceElevated : tokens.primarySubtle}
            stroke={markerColor}
            strokeWidth={2.5}
          />
        </G>
      ) : null}
    </Svg>
  );
});

/**
 * Sits at a point of the rotating dial and counter-rotates on the same shared value, so its
 * content stays upright without lagging a frame behind the dial.
 */
function Upright({
  testID,
  x,
  y,
  size,
  rotation,
  children,
}: {
  testID: string;
  x: number;
  y: number;
  size: number;
  rotation: SharedValue<number>;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${-rotation.get()}deg` }] }));
  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}
