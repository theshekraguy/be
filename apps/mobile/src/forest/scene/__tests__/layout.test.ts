import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ForestResponse, Tree } from '@boro/schemas';
import { MAX_STAGE, VIGOUR_FLOOR, VIGOUR_FULL, treeScale } from '@boro/learning-engine';
import { FOREST_SCENE, PERF_BUDGET, layout } from '@boro/tokens';
import {
  centreOutSlots,
  createBubblePool,
  describeScene,
  drawCallsWithinBudget,
  estimateDrawCalls,
  frontOrder,
  rayOpacity,
  rowCount,
  rowSizes,
  treeHitBox,
  treeSpriteScale,
  vigourSaturation,
} from '../layout';

const UUID = '00000000-0000-4000-8000-0000000000';
const PHONE = { width: 360, height: 600 };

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
  return { forestScore: 0, trees, activeTreeId, totalMaturedWords: 0 };
}

function manyTrees(n: number): Tree[] {
  return Array.from({ length: n }, (_, i) =>
    tree({ id: `${UUID}${String(i).padStart(2, '0')}`, ordinal: i + 1, stage: i % 6 }),
  );
}

describe('treeSpriteScale', () => {
  it('grows with stage and within, never with vigour', () => {
    expect(treeSpriteScale(0, 0)).toBeLessThan(treeSpriteScale(0, 1));
    expect(treeSpriteScale(1, 0)).toBeGreaterThan(treeSpriteScale(0, 0.99));
    expect(treeSpriteScale(2, 0.5)).toBe(treeScale(2, 0.5));
  });
});

describe('vigourSaturation', () => {
  it('is full at 100 and most muted at the floor, never zero', () => {
    expect(vigourSaturation(VIGOUR_FULL)).toBe(1);
    expect(vigourSaturation(VIGOUR_FLOOR)).toBe(FOREST_SCENE.vigourSaturationAtFloor);
    expect(vigourSaturation(Number.NaN)).toBe(FOREST_SCENE.vigourSaturationAtFloor);
  });
});

describe('frontOrder', () => {
  it('puts the growing tree first, then finished trees newest first', () => {
    const order = frontOrder(
      [
        tree({ id: 'old', ordinal: 1 }),
        tree({ id: 'active', ordinal: 4 }),
        tree({ id: 'mid', ordinal: 2 }),
        tree({ id: 'new', ordinal: 3 }),
      ],
      'active',
    );
    expect(order.map((t) => t.id)).toEqual(['active', 'new', 'mid', 'old']);
  });

  it('works with no growing tree', () => {
    const order = frontOrder([tree({ id: 'a', ordinal: 1 }), tree({ id: 'b', ordinal: 2 })], null);
    expect(order.map((t) => t.id)).toEqual(['b', 'a']);
  });
});

describe('rows', () => {
  it('uses one row up to the first break, two up to the second, then three', () => {
    expect(rowCount(0)).toBe(0);
    expect(rowCount(1)).toBe(1);
    expect(rowCount(FOREST_SCENE.rowBreaks[0])).toBe(1);
    expect(rowCount(FOREST_SCENE.rowBreaks[0] + 1)).toBe(2);
    expect(rowCount(FOREST_SCENE.rowBreaks[1])).toBe(2);
    expect(rowCount(FOREST_SCENE.rowBreaks[1] + 1)).toBe(3);
    expect(rowCount(40)).toBe(3);
  });

  it('fills the front row first and never loses a tree', () => {
    expect(rowSizes(1)).toEqual([1]);
    expect(rowSizes(4)).toEqual([2, 2]);
    expect(rowSizes(5)).toEqual([3, 2]);
    expect(rowSizes(9)).toEqual([3, 3, 3]);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 60 }), (n) => {
        const sizes = rowSizes(n);
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(n);
        for (let i = 1; i < sizes.length; i++) {
          expect(sizes[i]!).toBeLessThanOrEqual(sizes[i - 1]!);
        }
      }),
    );
  });

  it('hands out the centre slot first', () => {
    expect(centreOutSlots(1)).toEqual([0]);
    expect(centreOutSlots(3)).toEqual([1, 2, 0]);
    expect(centreOutSlots(4)).toEqual([2, 1, 3, 0]);
  });
});

describe('describeScene', () => {
  it('stands one growing tree front and centre, lit', () => {
    const scene = describeScene({
      forest: forest([tree({ id: 'a', ordinal: 1, stage: 2 })], 'a'),
      ...PHONE,
      lite: false,
    });
    const [only] = scene.trees;
    expect(only).toMatchObject({ id: 'a', row: 0, x: PHONE.width / 2, lit: true });
    expect(only!.y).toBe(PHONE.height * FOREST_SCENE.bedY);
    expect(scene.activeTreeId).toBe('a');
    expect(scene.activeStage).toBe(2);
    expect(scene.empty).toBe(false);
  });

  it('makes a full-grown lone tree the token fraction of the scene height', () => {
    const scene = describeScene({
      forest: forest([tree({ id: 'a', ordinal: 1, stage: MAX_STAGE, within: 1 })], 'a'),
      width: 1000,
      height: 600,
      lite: false,
    });
    expect(scene.trees[0]!.size).toBeCloseTo(600 * FOREST_SCENE.frontTreeHeight, 6);
  });

  it('shrinks a crowded front row to fit between the gutters', () => {
    const scene = describeScene({ forest: forest(manyTrees(3)), ...PHONE, lite: false });
    const front = scene.trees.filter((t) => t.row === 0);
    const full = FOREST_SCENE.treeBaseSize * treeScale(MAX_STAGE, 1);
    const fit = front[0]!.scale / treeScale(front[0]!.stage, front[0]!.within);
    const span = full * fit * (1 + (front.length - 1) * FOREST_SCENE.treeSpacing);
    expect(span).toBeLessThanOrEqual(PHONE.width - layout.gutterMobile * 2 + 1e-6);
  });

  it('paints back rows first, smaller and higher', () => {
    const scene = describeScene({ forest: forest(manyTrees(9)), ...PHONE, lite: false });
    const rows = scene.trees.map((t) => t.row);
    expect(rows).toEqual([...rows].sort((a, b) => b - a));
    const back = scene.trees.filter((t) => t.row === 2);
    const front = scene.trees.filter((t) => t.row === 0);
    expect(Math.max(...back.map((t) => t.y))).toBeLessThan(Math.min(...front.map((t) => t.y)));
    expect(Math.max(...back.map((t) => t.scale))).toBeLessThan(
      Math.max(...front.map((t) => t.scale)),
    );
  });

  it('keeps every trunk on screen and every crown below the top, for any forest', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 280, max: 1200 }),
        fc.integer({ min: 300, max: 1400 }),
        (n, width, height) => {
          const scene = describeScene({ forest: forest(manyTrees(n)), width, height, lite: false });
          expect(scene.trees).toHaveLength(n);
          for (const t of scene.trees) {
            expect(t.x).toBeGreaterThanOrEqual(0);
            expect(t.x).toBeLessThanOrEqual(width);
            expect(t.y - t.size).toBeGreaterThanOrEqual(0);
            expect(t.y).toBeLessThanOrEqual(height);
          }
          for (const t of scene.trees.filter((p) => p.row === 0)) {
            expect(t.x - t.size / 2).toBeGreaterThanOrEqual(-1e-6);
            expect(t.x + t.size / 2).toBeLessThanOrEqual(width + 1e-6);
          }
        },
      ),
    );
  });

  it('uses 2 layers and the lite particle cap in lite', () => {
    const scene = describeScene({ forest: forest(manyTrees(2)), ...PHONE, lite: true });
    expect(scene.layers).toEqual(['far', 'near']);
    expect(scene.particleCount).toBe(FOREST_SCENE.particlesLite);
    const full = describeScene({ forest: forest(manyTrees(2)), ...PHONE, lite: false });
    expect(full.layers).toHaveLength(FOREST_SCENE.layersFull);
    expect(full.particleCount).toBe(FOREST_SCENE.particlesFull);
  });

  it('shows a centred seed for an empty forest', () => {
    const scene = describeScene({ forest: forest([]), ...PHONE, lite: false });
    expect(scene.empty).toBe(true);
    expect(scene.trees).toEqual([]);
    expect(scene.seed.x).toBe(PHONE.width / 2);
    expect(scene.activeTreeId).toBeNull();
  });

  it('survives a zero or broken size', () => {
    const scene = describeScene({
      forest: forest(manyTrees(2)),
      width: 0,
      height: Number.NaN,
      lite: false,
    });
    expect(scene.width).toBeGreaterThan(0);
    expect(scene.height).toBeGreaterThan(0);
  });
});

describe('treeHitBox', () => {
  it('covers the sprite and is never smaller than the touch target', () => {
    const scene = describeScene({
      forest: forest([tree({ id: 'a', ordinal: 1, stage: 0 })], 'a'),
      width: 2000,
      height: 120,
      lite: false,
    });
    const t = scene.trees[0]!;
    const box = treeHitBox(t);
    expect(box.width).toBeGreaterThanOrEqual(layout.minTouchTarget);
    expect(box.left + box.width / 2).toBeCloseTo(t.x, 6);
    expect(box.top + box.height).toBeCloseTo(t.y, 6);
  });
});

describe('draw budget', () => {
  it('stays ≤ PERF_BUDGET.forestDrawCalls for 40 trees in full and lite', () => {
    for (const lite of [false, true]) {
      const scene = describeScene({ forest: forest(manyTrees(40), `${UUID}00`), ...PHONE, lite });
      expect(estimateDrawCalls(scene)).toBeLessThanOrEqual(PERF_BUDGET.forestDrawCalls);
      expect(drawCallsWithinBudget(scene)).toBe(true);
    }
  });
});

describe('rayOpacity', () => {
  it('breathes around its resting value and never goes below zero', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        (s, phase) => {
          const o = rayOpacity(s, phase);
          expect(o).toBeGreaterThanOrEqual(0);
          expect(o).toBeLessThanOrEqual(
            FOREST_SCENE.rayOpacity + FOREST_SCENE.rayOpacityPulse + 1e-9,
          );
          expect(o).toBeGreaterThanOrEqual(
            FOREST_SCENE.rayOpacity - FOREST_SCENE.rayOpacityPulse - 1e-9,
          );
        },
      ),
    );
  });
});

describe('createBubblePool', () => {
  it('allocates once at the requested size, never above the full cap, inside the scene', () => {
    const pool = createBubblePool(FOREST_SCENE.particlesFull + 50, 360, 600);
    expect(pool).toHaveLength(FOREST_SCENE.particlesFull);
    for (const b of pool) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(360);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeLessThanOrEqual(600);
      expect(b.speed).toBeGreaterThanOrEqual(FOREST_SCENE.bubbleSpeedMin);
    }
    expect(createBubblePool(3, 360, 600)).toEqual(createBubblePool(3, 360, 600));
  });
});

describe('properties — vigour is visual only (I4)', () => {
  it('never lets vigour change size, stage or placement', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 1, maxLength: 12 }),
        fc.integer({ min: 0, max: 100 }),
        (vigours, other) => {
          const trees = vigours.map((v, i) =>
            tree({
              id: `${UUID}${String(i).padStart(2, '0')}`,
              ordinal: i + 1,
              vigour: v,
              stage: i % 6,
            }),
          );
          const a = describeScene({ forest: forest(trees), ...PHONE, lite: false });
          const b = describeScene({
            forest: forest(trees.map((t) => ({ ...t, vigour: other }))),
            ...PHONE,
            lite: false,
          });
          const strip = (s: typeof a) =>
            s.trees.map(({ id, x, y, size, scale, stage, row }) => ({
              id,
              x,
              y,
              size,
              scale,
              stage,
              row,
            }));
          expect(strip(a)).toEqual(strip(b));
        },
      ),
    );
  });
});
