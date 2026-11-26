import { describe, expect, it } from 'vitest';
import { FOREST_SCENE } from '../forest.js';
import { PERF_BUDGET } from '../perf.js';

describe('FOREST_SCENE', () => {
  it('caps lite particles under the full pool and both under the draw budget', () => {
    expect(FOREST_SCENE.particlesLite).toBeLessThan(FOREST_SCENE.particlesFull);
    expect(FOREST_SCENE.particlesFull).toBeLessThanOrEqual(PERF_BUDGET.forestDrawCalls);
    expect(FOREST_SCENE.layersLite).toBe(2);
    expect(FOREST_SCENE.layersFull).toBe(3);
  });

  it('keeps every ray and fraction inside the scene', () => {
    for (const ray of FOREST_SCENE.rays) {
      expect(ray.x).toBeGreaterThan(0);
      expect(ray.x).toBeLessThan(1);
    }
    expect(FOREST_SCENE.rayOpacity - FOREST_SCENE.rayOpacityPulse).toBeGreaterThanOrEqual(0);
    expect(FOREST_SCENE.frontTreeHeight).toBeLessThan(FOREST_SCENE.bedY);
    expect(FOREST_SCENE.rowDepthScale).toBeLessThan(1);
  });

  it('keeps vigour visual: saturation at the floor above zero', () => {
    expect(FOREST_SCENE.vigourSaturationAtFloor).toBeGreaterThan(0);
    expect(FOREST_SCENE.vigourSaturationAtFloor).toBeLessThan(1);
  });
});
