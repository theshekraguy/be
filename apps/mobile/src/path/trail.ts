/**
 * The dotted water between two path nodes (P87). Pure geometry: the screen
 * draws dots where this says.
 *
 * Rows have one fixed height, and each node is centred in its row on its lane.
 * A link joins two node centres a row apart. Each row draws only the dots that
 * fall inside its own band: the lower half of the link into it, the upper half
 * of the link out of it. Both rows sample the same link from the same start,
 * so the halves meet with even spacing across the row boundary.
 */
import { space } from '@boro/tokens';

export interface TrailPoint {
  readonly x: number;
  readonly y: number;
}

/** Distance between dots along the link. */
export const TRAIL_STEP = space[4];
/** Dot diameter. */
export const TRAIL_DOT = space[3] - space[1];
/** Clear water kept between a node's edge and the nearest dot. */
export const TRAIL_CLEARANCE = space[2];

export interface Link {
  /** Lane offsets (px from the row's centre line) of the upper and lower node. */
  readonly fromX: number;
  readonly toX: number;
  /** Node radii at each end, so no dot lands on a disc. */
  readonly fromRadius: number;
  readonly toRadius: number;
}

/**
 * The dots of one link, in the coordinates of the row that holds its UPPER node
 * (that node's centre is at y = rowHeight / 2). Evenly spaced from the upper
 * node outward; none inside a disc plus its clearance.
 */
export function linkDots(link: Link, rowHeight: number): TrailPoint[] {
  const from = { x: link.fromX, y: rowHeight / 2 };
  const to = { x: link.toX, y: rowHeight * 1.5 };
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!Number.isFinite(length) || length <= 0) return [];
  const start = link.fromRadius + TRAIL_CLEARANCE + TRAIL_DOT / 2;
  const end = length - (link.toRadius + TRAIL_CLEARANCE + TRAIL_DOT / 2);
  const dots: TrailPoint[] = [];
  for (let d = start; d <= end; d += TRAIL_STEP) {
    const t = d / length;
    dots.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  }
  return dots;
}

/**
 * What one row draws: the lower part of the link from the node above (shifted
 * up a row) and the upper part of the link to the node below, each clipped to
 * this row's band `[0, rowHeight)`.
 */
export function rowTrail(
  incoming: Link | null,
  outgoing: Link | null,
  rowHeight: number,
): TrailPoint[] {
  const inBand = (p: TrailPoint): boolean => p.y >= 0 && p.y < rowHeight;
  const fromAbove =
    incoming === null
      ? []
      : linkDots(incoming, rowHeight)
          .map((p) => ({ x: p.x, y: p.y - rowHeight }))
          .filter(inBand);
  const toBelow = outgoing === null ? [] : linkDots(outgoing, rowHeight).filter(inBand);
  return [...fromAbove, ...toBelow];
}
