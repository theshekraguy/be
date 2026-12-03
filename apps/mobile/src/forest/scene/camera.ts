/**
 * The forest camera — swim, pinch, recentre (`03 §7.7`, founder 2026-12-03, P94).
 *
 * Pure worklets, so the gesture handlers run them on the UI thread and the tests run
 * them in Node. A camera maps a scene point `p` to the screen as `offset + scale · p`.
 *
 * - Sideways there is no edge: the riverbed repeats (`layerShift`), so a learner can
 *   swim as far as they like and swim back.
 * - Up and down stop at the surface and the riverbed: the scene is one screen tall at
 *   zoom 1, so at zoom `s` the camera can travel `height · (s − 1)` and no further.
 * - Zoom 1 is the whole-forest view (every tree fits, P82); a pinch goes up to
 *   `FOREST_SCENE.zoomMax` around the fingers.
 */
import { FOREST_SCENE } from '@boro/tokens';

export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export const HOME_CAMERA: Camera = { x: 0, y: 0, scale: 1 };

export function clampScale(scale: number): number {
  'worklet';
  return Math.min(FOREST_SCENE.zoomMax, Math.max(1, scale));
}

/** The vertical offset kept between the surface (0) and the riverbed. */
export function clampY(y: number, scale: number, height: number): number {
  'worklet';
  return Math.min(0, Math.max(height - height * scale, y));
}

/** One frame of a drag: the camera follows the finger. */
export function swim(cam: Camera, dx: number, dy: number, height: number): Camera {
  'worklet';
  return { x: cam.x + dx, y: clampY(cam.y + dy, cam.scale, height), scale: cam.scale };
}

/**
 * One frame of a pinch by `factor` around the focal point: the scene point under the
 * fingers stays under them, until the zoom limit stops the scale.
 */
export function pinch(
  cam: Camera,
  focalX: number,
  focalY: number,
  factor: number,
  height: number,
): Camera {
  'worklet';
  const scale = clampScale(cam.scale * factor);
  const k = scale / cam.scale;
  return {
    x: focalX - (focalX - cam.x) * k,
    y: clampY(focalY - (focalY - cam.y) * k, scale, height),
    scale,
  };
}

/**
 * Where to draw a riverbed layer's first tile for a camera at `x`. The layer moves
 * `parallax` as fast as the trees, and the shift is wrapped to one tile so the tiles
 * at `(i − 1) · width` for `i` in `0 … layerTiles − 1` always cover the screen.
 * Returns a value in (−span, 0], where span is one tile on screen.
 */
export function layerShift(x: number, parallax: number, scale: number, width: number): number {
  'worklet';
  const span = width * scale;
  if (!(span > 0)) return 0;
  const t = (x * parallax) % span;
  return t > 0 ? t - span : t;
}
