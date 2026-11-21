import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ForestResponse, Tree } from '@boro/schemas';
import { C, VIGOUR_FLOOR, VIGOUR_FULL, treeScale } from '@boro/learning-engine';
import { FOREST_SCENE, PERF_BUDGET } from '@boro/tokens';
import {
  clampCameraX,
  clampZoom,
  createBubblePool,
  describeScene,
  drawCallsWithinBudget,
  estimateDrawCalls,
  hitTestTree,
  orderTreesForScene,
  screenToWorld,
  treeSpriteScale,
  vigourSaturation,
} from '../layout';

const UUID = '00000000-0000-4000-8000-0000000000';

function tree(partial: Partial<Tree> & Pick<Tree, 'id' | 'ordinal'>): Tree {
  return {
    species: 'hijol',
    gp: 0,
    stage: 0,
    within: 0,
    vigour: 100,
    startedAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    sealed: false,
    wordCount: 0,
    ...partial,
  };
}

function forest(trees: Tree[], activeTreeId: string | null = null): ForestResponse {
  return {
    forestScore: 0,
    trees,
    activeTreeId,
    totalMaturedWords: 0,
  };
}

describe('treeSpriteScale', () => {
  it('grows with stage and within, never with vigour', () => {
    const g = C.forest.growthScale;
    expect(treeSpriteScale(0, 0)).toBeCloseTo(g.base);
    expect(treeSpriteScale(5, 1)).toBeGreaterThan(treeSpriteScale(0, 0));
    expect(treeSpriteScale(2, 0.5)).toBeCloseTo(treeScale(2, 0.5));
  });
});

describe('vigourSaturation', () => {
  it('is full at 100 and most muted at the floor, never zero', () => {
    expect(vigourSaturation(VIGOUR_FULL)).toBe(1);
    expect(vigourSaturation(VIGOUR_FLOOR)).toBe(FOREST_SCENE.vigourSaturationAtFloor);
    expect(vigourSaturation(VIGOUR_FLOOR)).toBeGreaterThan(0);
  });
});

describe('describeScene', () => {
  it('places trees left→right by ordinal with the active tree rightmost and lit', () => {
    const a = tree({ id: `${UUID}01`, ordinal: 1, stage: 5, sealed: true });
    const b = tree({ id: `${UUID}02`, ordinal: 2, stage: 3 });
    const c = tree({ id: `${UUID}03`, ordinal: 3, stage: 1 });
    const scene = describeScene({
      forest: forest([c, a, b], c.id),
      viewportWidth: 360,
      viewportHeight: FOREST_SCENE.height,
      lite: false,
    });
    expect(scene.trees.map((t) => t.id)).toEqual([a.id, b.id, c.id]);
    expect(scene.trees.map((t) => t.x)).toEqual(
      [...scene.trees].sort((x, y) => x.x - y.x).map((t) => t.x),
    );
    const last = scene.trees[scene.trees.length - 1]!;
    expect(last.id).toBe(c.id);
    expect(last.lit).toBe(true);
    expect(last.x).toBe(Math.max(...scene.trees.map((t) => t.x)));
    expect(scene.layers).toHaveLength(FOREST_SCENE.layersFull);
    expect(scene.particleCount).toBe(FOREST_SCENE.particlesFull);
    expect(scene.swayEnabled).toBe(true);
  });

  it('uses 2 layers, ≤ 60 particles and no sway in lite', () => {
    const scene = describeScene({
      forest: forest([tree({ id: `${UUID}01`, ordinal: 1 })]),
      viewportWidth: 360,
      viewportHeight: FOREST_SCENE.height,
      lite: true,
    });
    expect(scene.layers).toHaveLength(FOREST_SCENE.layersLite);
    expect(scene.particleCount).toBe(FOREST_SCENE.particlesLite);
    expect(scene.swayEnabled).toBe(false);
  });

  it('fits the whole world at zoomMin and keeps zoomMax at 1', () => {
    const trees = Array.from({ length: 12 }, (_, i) =>
      tree({ id: `${UUID}${String(i).padStart(2, '0')}`, ordinal: i + 1 }),
    );
    const viewportWidth = 360;
    const scene = describeScene({
      forest: forest(trees, trees[trees.length - 1]!.id),
      viewportWidth,
      viewportHeight: FOREST_SCENE.height,
      lite: false,
    });
    expect(scene.zoomMax).toBe(1);
    expect(scene.zoomMin).toBeLessThanOrEqual(scene.zoomMax);
    expect(scene.worldWidth * scene.zoomMin).toBeLessThanOrEqual(viewportWidth + 1e-6);
  });

  it('marks an empty forest and still produces a world', () => {
    const scene = describeScene({
      forest: forest([]),
      viewportWidth: 360,
      viewportHeight: FOREST_SCENE.height,
      lite: false,
    });
    expect(scene.empty).toBe(true);
    expect(scene.trees).toHaveLength(0);
    expect(scene.worldWidth).toBeGreaterThan(0);
  });
});

describe('hitTestTree', () => {
  it('returns the tree under the point and null when missing', () => {
    const t = tree({ id: `${UUID}01`, ordinal: 1, stage: 2, within: 0.5 });
    const scene = describeScene({
      forest: forest([t], t.id),
      viewportWidth: 360,
      viewportHeight: FOREST_SCENE.height,
      lite: false,
    });
    const placed = scene.trees[0]!;
    expect(hitTestTree(scene, placed.x, placed.y)).toBe(t.id);
    expect(hitTestTree(scene, placed.x + placed.hitRadius * 3, placed.y)).toBeNull();
  });
});

describe('draw budget', () => {
  it('stays ≤ PERF_BUDGET.forestDrawCalls for 40 trees in full and lite', () => {
    const trees = Array.from({ length: 40 }, (_, i) =>
      tree({
        id: `${UUID}${String(i).padStart(2, '0')}`,
        ordinal: i + 1,
        stage: i % 6,
        within: (i % 10) / 10,
        vigour: 40 + (i % 61),
      }),
    );
    const activeId = trees[trees.length - 1]!.id;
    for (const lite of [false, true]) {
      const scene = describeScene({
        forest: forest(trees, activeId),
        viewportWidth: 360,
        viewportHeight: FOREST_SCENE.height,
        lite,
      });
      expect(estimateDrawCalls(scene)).toBeLessThanOrEqual(PERF_BUDGET.forestDrawCalls);
      expect(drawCallsWithinBudget(scene)).toBe(true);
    }
  });
});

describe('camera helpers', () => {
  it('clamps zoom and camera to the visible world', () => {
    expect(clampZoom(2, 0.3, 1)).toBe(1);
    expect(clampZoom(0.1, 0.3, 1)).toBe(0.3);
    const cam = clampCameraX(0, 800, 360, 1);
    expect(cam).toBeGreaterThan(0);
    const mid = screenToWorld(180, 120, 400, 1, 360, 240, 240);
    expect(mid.x).toBeCloseTo(400);
  });
});

describe('orderTreesForScene', () => {
  it('appends the active tree last even when its ordinal is low', () => {
    const a = tree({ id: `${UUID}01`, ordinal: 5 });
    const b = tree({ id: `${UUID}02`, ordinal: 1 });
    expect(orderTreesForScene([a, b], b.id).map((t) => t.id)).toEqual([a.id, b.id]);
  });
});

describe('createBubblePool', () => {
  it('allocates once at the requested size and never above the full cap', () => {
    const pool = createBubblePool(FOREST_SCENE.particlesLite, 400, 240);
    expect(pool).toHaveLength(FOREST_SCENE.particlesLite);
    expect(createBubblePool(10_000, 400, 240)).toHaveLength(FOREST_SCENE.particlesFull);
    for (const b of pool) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(400);
      expect(b.r).toBeGreaterThan(0);
      expect(b.speed).toBeGreaterThan(0);
    }
  });
});

describe('properties — vigour is visual only (I4)', () => {
  it('never lets vigour change size, visibility, stage or placement', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: VIGOUR_FLOOR, max: VIGOUR_FULL }),
        fc.integer({ min: VIGOUR_FLOOR, max: VIGOUR_FULL }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
        (v1, v2, stage, within) => {
          const base = {
            id: `${UUID}01`,
            ordinal: 1,
            stage,
            within,
          } as const;
          const a = describeScene({
            forest: forest([tree({ ...base, vigour: v1 })], `${UUID}01`),
            viewportWidth: 360,
            viewportHeight: FOREST_SCENE.height,
            lite: false,
          });
          const b = describeScene({
            forest: forest([tree({ ...base, vigour: v2 })], `${UUID}01`),
            viewportWidth: 360,
            viewportHeight: FOREST_SCENE.height,
            lite: false,
          });
          const ta = a.trees[0]!;
          const tb = b.trees[0]!;
          expect(ta.scale).toBe(tb.scale);
          expect(ta.size).toBe(tb.size);
          expect(ta.x).toBe(tb.x);
          expect(ta.y).toBe(tb.y);
          expect(ta.stage).toBe(tb.stage);
          expect(ta.hitRadius).toBe(tb.hitRadius);
          // Visibility: both always present — vigour never drops a tree.
          expect(a.trees).toHaveLength(1);
          expect(b.trees).toHaveLength(1);
        },
      ),
    );
  });

  it('keeps placements strictly increasing in x by scene order', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (n) => {
        const trees = Array.from({ length: n }, (_, i) =>
          tree({ id: `${UUID}${String(i).padStart(2, '0')}`, ordinal: i + 1 }),
        );
        const scene = describeScene({
          forest: forest(trees, trees[n - 1]!.id),
          viewportWidth: 360,
          viewportHeight: FOREST_SCENE.height,
          lite: false,
        });
        for (let i = 1; i < scene.trees.length; i++) {
          expect(scene.trees[i]!.x).toBeGreaterThan(scene.trees[i - 1]!.x);
        }
        if (scene.trees.length > 0) {
          const last = scene.trees[scene.trees.length - 1]!;
          expect(last.x).toBe(Math.max(...scene.trees.map((t) => t.x)));
          expect(last.lit).toBe(true);
        }
      }),
    );
  });

  it('uses 3 layers full and 2 in lite', () => {
    fc.assert(
      fc.property(fc.boolean(), (lite) => {
        const scene = describeScene({
          forest: forest([tree({ id: `${UUID}01`, ordinal: 1 })]),
          viewportWidth: 360,
          viewportHeight: FOREST_SCENE.height,
          lite,
        });
        expect(scene.layers.length).toBe(lite ? 2 : 3);
      }),
    );
  });
});
