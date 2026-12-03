import { describe, expect, it } from 'vitest';
import { FOREST_SCENE } from '@boro/tokens';
import { HOME_CAMERA, clampY, layerShift, pinch, swim, type Camera } from '../camera';

/** The forest camera (`03 §7.7`, P94): swim without a side edge, pinch around the fingers. */

const H = 800;
const W = 400;

/** Where scene point `p` lands on screen. */
const onScreen = (cam: Camera, px: number, py: number) => ({
  x: cam.x + cam.scale * px,
  y: cam.y + cam.scale * py,
});

describe('swim', () => {
  it('follows the finger sideways with no edge, however far', () => {
    let cam = HOME_CAMERA;
    for (let i = 0; i < 1000; i++) cam = swim(cam, -W, 0, H);
    expect(cam.x).toBe(-1000 * W);
    cam = swim(cam, 1000 * W, 0, H);
    expect(cam).toEqual(HOME_CAMERA);
  });

  it('cannot leave the water up or down: no vertical travel at zoom 1', () => {
    expect(swim(HOME_CAMERA, 0, 300, H).y).toBe(0);
    expect(swim(HOME_CAMERA, 0, -300, H).y).toBe(0);
  });

  it('travels height · (scale − 1) vertically when zoomed, and no further', () => {
    const zoomed: Camera = { x: 0, y: 0, scale: 2 };
    expect(swim(zoomed, 0, -300, H).y).toBe(-300);
    expect(swim(zoomed, 0, -5000, H).y).toBe(-H);
    expect(swim(zoomed, 0, 5000, H).y).toBe(0);
  });
});

describe('pinch', () => {
  it('keeps the scene point under the fingers where it was', () => {
    const before = onScreen(HOME_CAMERA, 150, 500);
    const cam = pinch(HOME_CAMERA, before.x, before.y, 2, H);
    const after = onScreen(cam, 150, 500);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('stops at the zoom limits: 1 is the whole forest, zoomMax the closest', () => {
    expect(pinch(HOME_CAMERA, 200, 400, 0.2, H).scale).toBe(1);
    expect(pinch(HOME_CAMERA, 200, 400, 50, H).scale).toBe(FOREST_SCENE.zoomMax);
  });

  it('zooming back out to 1 leaves no vertical offset', () => {
    const zoomed = pinch(HOME_CAMERA, 200, 700, 3, H);
    expect(zoomed.y).toBeLessThan(0);
    expect(pinch(zoomed, 200, 100, 1 / 3, H).y).toBe(0);
  });

  it('keeps y inside the water whatever the focal point', () => {
    for (const fy of [-500, 0, 400, 800, 2000]) {
      const cam = pinch({ x: 0, y: -100, scale: 1.5 }, 100, fy, 1.4, H);
      expect(cam.y).toBe(clampY(cam.y, cam.scale, H));
    }
  });
});

describe('layerShift', () => {
  it('stays within one tile, so the fixed tiles always cover the screen', () => {
    for (const x of [-123456, -W * 3, -1, 0, 1, W * 2.5, 98765]) {
      for (const scale of [1, 1.7, 3]) {
        const t = layerShift(x, 0.65, scale, W);
        expect(t).toBeLessThanOrEqual(0);
        expect(t).toBeGreaterThan(-W * scale);
        // Tiles at -1 … layerTiles-2 tile widths cover [t − span, t + (tiles − 1)·span] ⊇ [0, W].
        expect(t + (FOREST_SCENE.layerTiles - 2) * W * scale).toBeGreaterThanOrEqual(W);
      }
    }
  });

  it('moves the far silt slower than the near plants: that is the depth', () => {
    const far = layerShift(-100, FOREST_SCENE.parallax.far, 1, W);
    const near = layerShift(-100, FOREST_SCENE.parallax.near, 1, W);
    expect(Math.abs(far)).toBeLessThan(Math.abs(near));
  });

  it('is seamless: one tile of travel looks the same as none', () => {
    const span = W * 2;
    expect(layerShift(-span / 0.65, 0.65, 2, W)).toBeCloseTo(layerShift(0, 0.65, 2, W));
  });
});
