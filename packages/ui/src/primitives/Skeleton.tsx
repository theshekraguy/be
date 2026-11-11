import type { ReactNode } from 'react';
import { radius, type RadiusToken } from '@boro/tokens';
import { Box, spaceAt, type SpaceIndex } from './Box.js';

export interface SkeletonProps {
  readonly width: number | `${number}%`;
  readonly height: number;
  readonly borderRadius?: RadiusToken;
  readonly testID?: string;
}

/**
 * A skeleton shaped like the content that replaces it — never a spinner on a
 * learning screen (CLAUDE.md §5, `04 §6`).
 *
 * The shimmer is deliberately absent here. A looping gradient animation on the
 * floor device costs frames during the exact moment we are waiting on I/O, and
 * `lite` mode would strip it anyway. A flat sunken block reads as "loading" on its
 * own, and `TextSkeleton` matches the line height so nothing reflows on arrival.
 */
export function Skeleton({ width, height, borderRadius = 'sm', testID }: SkeletonProps): ReactNode {
  return (
    <Box
      background="bg/surface-sunken"
      style={{ width, height, borderRadius: radius[borderRadius] }}
      {...(testID !== undefined ? { testID } : {})}
    />
  );
}

export interface TextSkeletonProps {
  /** Line heights come from the type scale, so the swap does not reflow. */
  readonly lineHeight: number;
  readonly lines?: number;
  readonly gap?: SpaceIndex;
  readonly lastLineWidth?: `${number}%`;
}

export function TextSkeleton({
  lineHeight,
  lines = 1,
  gap = 2,
  lastLineWidth = '60%',
}: TextSkeletonProps): ReactNode {
  return (
    <Box>
      {Array.from({ length: lines }, (_, i) => (
        <Box key={i} style={i === 0 ? undefined : { marginTop: spaceAt(gap) }}>
          <Skeleton
            width={i === lines - 1 && lines > 1 ? lastLineWidth : '100%'}
            // Slightly shorter than the line box, so a block of skeleton lines does
            // not read as a solid slab.
            height={Math.round(lineHeight * 0.7)}
            borderRadius="xs"
          />
        </Box>
      ))}
    </Box>
  );
}
