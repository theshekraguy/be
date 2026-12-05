import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { space, typography } from '@boro/tokens';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

/**
 * Geometry, not a product duration. A radar is read from 12 o'clock, clockwise,
 * the same way `GoalRing` turns its arc off 3 o'clock. `GoalRing` records why
 * a turn like this is not a token.
 */
const TURN = Math.PI * 2;
const TOP = -Math.PI / 2;

/** Axis and rim. Thinner than the value stroke so the polygon stays the mark. */
const AXIS_STROKE = space[1];
const SHAPE_STROKE = space[2];
/**
 * A skill with no practice yet has a dashed spoke as well as a grey name, so "not
 * started" reads as a state, not as a faint line (founder's phone pass, 2026-12-05).
 */
const MUTED_DASH = `${space[1]} ${space[2]}`;

/** Skill names wrap. The label box is two lines of `label-m`, which has a Bangla line height. */
const LABEL_LINES = 2;
const LABEL_TOKEN = 'label-m' as const;

export interface SkillRadarAxis {
  readonly id: string;
  readonly label: string;
  /**
   * 0 at the centre, 1 at the rim. The screen normalises θ over the engine's
   * bounds (`skillRadius`). This package does not import the engine.
   */
  readonly radius: number;
  /** No observations: muted label, value at the centre. */
  readonly muted: boolean;
  readonly accessibilityLabel: string;
}

export interface SkillRadarProps {
  readonly axes: readonly SkillRadarAxis[];
  /**
   * Outer width, labels included. Omitted, the chart measures its parent so a
   * phone width does not scroll sideways.
   */
  readonly width?: number;
}

export interface RadarFrame {
  readonly size: number;
  readonly cx: number;
  readonly cy: number;
  readonly rim: number;
  readonly labelWidth: number;
}

/** 0..1. A non-finite or negative radius is the centre. Past the rim clamps. */
export function clampRadius(radius: number): number {
  if (!Number.isFinite(radius) || radius <= 0) return 0;
  if (radius >= 1) return 1;
  return radius;
}

/**
 * Square chart. Null when `width` cannot hold the labels and a readable rim —
 * the screen then draws nothing rather than a plot that spills past the phone.
 */
export function radarFrame(width: number): RadarFrame | null {
  if (!Number.isFinite(width) || width <= 0) return null;
  const labelWidth = space[13];
  const margin = labelWidth / 2 + space[4];
  const room = width / 2 - margin - SHAPE_STROKE;
  if (!(room >= space[4])) return null;
  return { size: width, cx: width / 2, cy: width / 2, rim: room, labelWidth };
}

export function radarPoint(
  index: number,
  radius: number,
  frame: RadarFrame,
  count: number,
): { readonly x: number; readonly y: number } {
  const angle = TOP + (index * TURN) / count;
  const reach = clampRadius(radius) * frame.rim;
  return {
    x: frame.cx + reach * Math.cos(angle),
    y: frame.cy + reach * Math.sin(angle),
  };
}

export function polygonPath(points: readonly { readonly x: number; readonly y: number }[]): string {
  const first = points[0];
  if (first === undefined) return '';
  const rest = points.slice(1).map((point) => `L ${point.x} ${point.y}`);
  return [`M ${first.x} ${first.y}`, ...rest, 'Z'].join(' ');
}

/** Top-left of the label box, centred on the spoke just outside the rim. */
export function labelOrigin(
  index: number,
  count: number,
  frame: RadarFrame,
): { readonly left: number; readonly top: number } {
  const line = typography[LABEL_TOKEN].lineHeightBn ?? typography[LABEL_TOKEN].lineHeight;
  const boxHeight = line * LABEL_LINES;
  const orbit = frame.rim + SHAPE_STROKE + space[2];
  const angle = TOP + (index * TURN) / count;
  const x = frame.cx + orbit * Math.cos(angle);
  const y = frame.cy + orbit * Math.sin(angle);
  return { left: x - frame.labelWidth / 2, top: y - boxHeight / 2 };
}

function labelBoxHeight(): number {
  const line = typography[LABEL_TOKEN].lineHeightBn ?? typography[LABEL_TOKEN].lineHeight;
  return line * LABEL_LINES;
}

/**
 * Six-skill θ chart (`03 AS-7`). Static.
 *
 * TODO(spec): animate on change (AS-7), respecting reduced motion and lite.
 */
export function SkillRadar({ axes, width: widthProp }: SkillRadarProps): ReactNode {
  const [measured, setMeasured] = useState(0);
  const width = widthProp !== undefined && widthProp > 0 ? widthProp : measured;
  const frame = radarFrame(width);

  return (
    <View
      style={{ width: widthProp ?? '100%', alignSelf: 'stretch' }}
      onLayout={(event) => {
        if (widthProp === undefined) setMeasured(event.nativeEvent.layout.width);
      }}
    >
      {frame === null || axes.length === 0 ? null : <Chart frame={frame} axes={axes} />}
    </View>
  );
}

function Chart({
  frame,
  axes,
}: {
  readonly frame: RadarFrame;
  readonly axes: readonly SkillRadarAxis[];
}): ReactNode {
  const theme = useTheme();
  const count = axes.length;
  const points = axes.map((axis, index) => radarPoint(index, axis.radius, frame, count));
  const boxHeight = labelBoxHeight();

  return (
    <View style={{ width: frame.size, height: frame.size }}>
      <Svg
        width={frame.size}
        height={frame.size}
        viewBox={`0 0 ${frame.size} ${frame.size}`}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Circle
          cx={frame.cx}
          cy={frame.cy}
          r={frame.rim}
          stroke={theme.colors['border/hairline']}
          strokeWidth={AXIS_STROKE}
          fill="none"
        />
        {axes.map((axis, index) => {
          const end = radarPoint(index, 1, frame, count);
          return (
            <Path
              key={axis.id}
              testID={`skill-radar-axis-${axis.id}`}
              d={`M ${frame.cx} ${frame.cy} L ${end.x} ${end.y}`}
              stroke={theme.colors[axis.muted ? 'text/tertiary' : 'border/strong']}
              strokeWidth={AXIS_STROKE}
              {...(axis.muted ? { strokeDasharray: MUTED_DASH } : {})}
              fill="none"
            />
          );
        })}
        {/* With nothing practised the shape is one point at the centre: draw none. */}
        {axes.every((axis) => axis.muted) ? null : (
          <Path
            testID="skill-radar-polygon"
            d={polygonPath(points)}
            fill={theme.colors['brand/tint']}
            stroke={theme.colors['brand/fill']}
            strokeWidth={SHAPE_STROKE}
            strokeLinejoin="round"
          />
        )}
      </Svg>
      {axes.map((axis, index) => {
        const origin = labelOrigin(index, count, frame);
        return (
          <View
            key={axis.id}
            accessibilityLabel={axis.accessibilityLabel}
            style={{
              position: 'absolute',
              left: origin.left,
              top: origin.top,
              width: frame.labelWidth,
              height: boxHeight,
              justifyContent: 'center',
            }}
          >
            <Text
              token={LABEL_TOKEN}
              align="center"
              color={axis.muted ? 'text/tertiary' : 'text/primary'}
              numberOfLines={LABEL_LINES}
            >
              {axis.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
