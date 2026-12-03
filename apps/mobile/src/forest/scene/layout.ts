/**
 * Pure Underwater Forest scene description — no React, no Skia.
 *
 * The scene fills the বন tab and every tree fits on screen (founder direction
 * 2026-11-26, P82): this is the whole-forest view the camera opens on and returns
 * to; swimming and zoom are `camera.ts` (P94). Trees stand in up to three rows; the
 * growing tree is front and centre under a shaft of light, the newest finished
 * trees beside it, older ones further back and smaller. The canvas paints; this
 * module decides.
 */
import { MAX_STAGE, VIGOUR_FLOOR, VIGOUR_FULL, treeScale } from '@boro/learning-engine';
import type { ForestResponse, Tree, TreeSpecies } from '@boro/schemas';
import { FOREST_SCENE, PERF_BUDGET, layout } from '@boro/tokens';

export type SceneLayerId = 'far' | 'mid' | 'near';

export interface TreePlacement {
  readonly id: string;
  readonly species: TreeSpecies;
  readonly stage: number;
  readonly within: number;
  readonly vigour: number;
  readonly ordinal: number;
  /** Row from the front: 0 is nearest. */
  readonly row: number;
  /** Screen X of the trunk centre. */
  readonly x: number;
  /** Screen Y of the trunk base. */
  readonly y: number;
  /** Draw scale of the sprite: growth × fit × depth. Never from vigour (I4). */
  readonly scale: number;
  /** Side length on screen after scaling. */
  readonly size: number;
  readonly lit: boolean;
}

export interface LightRay {
  /** Top-centre and foot-centre X, and the width, in screen px. */
  readonly topX: number;
  readonly footX: number;
  readonly width: number;
  /** Breathing phase offset, radians. */
  readonly phase: number;
}

export interface SceneDescription {
  readonly width: number;
  readonly height: number;
  /** Paint order: back row first, so a nearer tree covers a farther one. */
  readonly trees: readonly TreePlacement[];
  readonly layers: readonly SceneLayerId[];
  readonly rays: readonly LightRay[];
  readonly particleCount: number;
  /** No trees yet — the canvas shows a seed. */
  readonly empty: boolean;
  /** Where the seed sits in the empty forest (trunk-base convention). */
  readonly seed: { readonly x: number; readonly y: number; readonly size: number };
  readonly activeTreeId: string | null;
  readonly activeStage: number | null;
}

export interface DescribeSceneInput {
  readonly forest: ForestResponse;
  readonly width: number;
  readonly height: number;
  readonly lite: boolean;
}

const LAYERS_FULL: readonly SceneLayerId[] = ['far', 'mid', 'near'];
const LAYERS_LITE: readonly SceneLayerId[] = ['far', 'near'];

/** Continuous growth inside a stage — the engine's one curve. Vigour is not an input (I4). */
export function treeSpriteScale(stage: number, within: number): number {
  return treeScale(stage, within);
}

/** The largest growth scale: an Ancient tree at the top of its stage. */
const FULL_GROWTH = treeScale(MAX_STAGE, 1);

/**
 * Maps vigour → colour saturation. 100 = full colour; the floor is the most
 * muted. Never returns 0 — the tree stays visible (I4).
 */
export function vigourSaturation(vigour: number): number {
  const v = Number.isFinite(vigour) ? vigour : VIGOUR_FLOOR;
  const clamped = Math.max(VIGOUR_FLOOR, Math.min(VIGOUR_FULL, v));
  const t = (clamped - VIGOUR_FLOOR) / (VIGOUR_FULL - VIGOUR_FLOOR);
  return FOREST_SCENE.vigourSaturationAtFloor + t * (1 - FOREST_SCENE.vigourSaturationAtFloor);
}

function positive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Nearest first: the growing tree, then finished trees newest first (highest
 * ordinal). A tie keeps the input order.
 */
export function frontOrder(trees: readonly Tree[], activeTreeId: string | null): readonly Tree[] {
  const active = activeTreeId === null ? undefined : trees.find((t) => t.id === activeTreeId);
  const rest = trees
    .filter((t) => t !== active)
    .map((tree, index) => ({ tree, index }))
    .sort((a, b) => b.tree.ordinal - a.tree.ordinal || a.index - b.index)
    .map((row) => row.tree);
  return active === undefined ? rest : [active, ...rest];
}

/** How many rows `count` trees stand in (`FOREST_SCENE.rowBreaks`). */
export function rowCount(count: number): number {
  if (count <= 0) return 0;
  const breaks: readonly number[] = FOREST_SCENE.rowBreaks;
  const fits = breaks.findIndex((most) => count <= most);
  return fits === -1 ? breaks.length + 1 : fits + 1;
}

/**
 * Trees per row, front first. The front row takes the most, so the growing
 * tree always has neighbours before anything stands behind it.
 */
export function rowSizes(count: number): number[] {
  const rows = rowCount(count);
  const sizes: number[] = [];
  let left = count;
  for (let r = 0; r < rows; r++) {
    const take = Math.ceil(left / (rows - r));
    sizes.push(take);
    left -= take;
  }
  return sizes;
}

/**
 * Slot order inside a row of `k`: centre first, then right, left, right … so
 * the first (nearest, newest) tree takes the middle. Returns slot indexes 0..k-1.
 */
export function centreOutSlots(k: number): number[] {
  const mid = (k - 1) / 2;
  return Array.from({ length: k }, (_, i) => i).sort(
    (a, b) => Math.abs(a - mid) - Math.abs(b - mid) || b - a,
  );
}

export function describeScene(input: DescribeSceneInput): SceneDescription {
  const width = positive(input.width, layout.contentMaxWidth);
  const height = positive(input.height, width);
  const ordered = frontOrder(input.forest.trees, input.forest.activeTreeId);
  const sizes = rowSizes(ordered.length);
  const frontCount = sizes[0] ?? 1;

  // One fit scale for the whole forest: a full-grown front tree is
  // `frontTreeHeight` of the scene, unless the front row would then overflow
  // the width between the gutters.
  const fullSprite = FOREST_SCENE.treeBaseSize * FULL_GROWTH;
  const byHeight = (height * FOREST_SCENE.frontTreeHeight) / fullSprite;
  const usable = Math.max(1, width - layout.gutterMobile * 2);
  const rowSpan = 1 + (frontCount - 1) * FOREST_SCENE.treeSpacing;
  const byWidth = usable / (fullSprite * rowSpan);
  const fit = Math.min(byHeight, byWidth);

  const placed: TreePlacement[] = [];
  let next = 0;
  sizes.forEach((k, row) => {
    const depth = FOREST_SCENE.rowDepthScale ** row;
    const gap = fullSprite * fit * depth * FOREST_SCENE.treeSpacing;
    // A back row with as many trees as the row in front stands in the gaps.
    const stagger = row > 0 && k === sizes[row - 1] ? gap / 2 : 0;
    const y = height * (FOREST_SCENE.bedY - row * FOREST_SCENE.rowRise);
    const slots = centreOutSlots(k);
    for (let i = 0; i < k; i++) {
      const tree = ordered[next];
      next += 1;
      if (tree === undefined) continue;
      const slot = slots[i] ?? 0;
      const x = width / 2 + (slot - (k - 1) / 2) * gap + stagger;
      const scale = treeSpriteScale(tree.stage, tree.within) * fit * depth;
      placed.push({
        id: tree.id,
        species: tree.species,
        stage: tree.stage,
        within: tree.within,
        vigour: tree.vigour,
        ordinal: tree.ordinal,
        row,
        x: Math.min(width, Math.max(0, x)),
        y,
        scale,
        size: FOREST_SCENE.treeBaseSize * scale,
        lit: tree.id === input.forest.activeTreeId,
      });
    }
  });

  // Back to front, so the painter's order puts the nearest tree on top.
  const trees = [...placed].sort((a, b) => b.row - a.row);
  const active = trees.find((t) => t.lit);
  const lean = width * FOREST_SCENE.rayLean;

  return {
    width,
    height,
    trees,
    layers: input.lite ? LAYERS_LITE : LAYERS_FULL,
    rays: FOREST_SCENE.rays.map((ray, i) => ({
      topX: width * ray.x,
      footX: width * ray.x + lean,
      width: width * ray.width,
      phase: i * FOREST_SCENE.rayPhaseStep,
    })),
    particleCount: input.lite ? FOREST_SCENE.particlesLite : FOREST_SCENE.particlesFull,
    empty: trees.length === 0,
    seed: {
      x: width / 2,
      y: height * FOREST_SCENE.bedY,
      size: FOREST_SCENE.seedSize * FOREST_SCENE.seedScale,
    },
    activeTreeId: active?.id ?? null,
    activeStage: active?.stage ?? null,
  };
}

/**
 * The tap target over a tree, in screen px: the sprite's box, grown to the
 * platform minimum touch target when the tree is still small.
 */
export function treeHitBox(tree: TreePlacement): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  const side = Math.max(layout.minTouchTarget, tree.size);
  return { left: tree.x - side / 2, top: tree.y - side, width: side, height: side };
}

/**
 * Draw-call estimate for the budget gate: layers + rays + one sprite per tree
 * (or the seed) + the light shaft when lit + the pooled particles.
 */
export function estimateDrawCalls(scene: SceneDescription): number {
  const sprites = scene.empty ? 1 : scene.trees.length;
  const shaft = scene.trees.some((t) => t.lit) ? 1 : 0;
  return scene.layers.length + scene.rays.length + sprites + shaft + scene.particleCount;
}

/** Dev / test assertion against `PERF_BUDGET.forestDrawCalls`. */
export function drawCallsWithinBudget(scene: SceneDescription): boolean {
  return estimateDrawCalls(scene) <= PERF_BUDGET.forestDrawCalls;
}

/**
 * A ray's opacity at time `seconds`: it breathes slowly around its resting
 * value. A worklet, because the canvas reads it every frame on the UI thread.
 */
export function rayOpacity(seconds: number, phase: number): number {
  'worklet';
  return (
    FOREST_SCENE.rayOpacity +
    Math.sin(seconds * FOREST_SCENE.rayBreathRadPerSecond + phase) * FOREST_SCENE.rayOpacityPulse
  );
}

/** One ambient bubble. The pool is allocated once — never per frame (`04 §7.2`). */
export interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}

/** Stable pseudo-random fraction for slot `i` and channel `k`, so a remount looks the same. */
function hashFraction(i: number, k: number): number {
  const u = Math.abs(Math.sin((i + 1) * 12.9898 * k) * 43758.5453);
  return u - Math.floor(u);
}

export function createBubblePool(count: number, width: number, height: number): Bubble[] {
  const n = Math.max(0, Math.min(count, FOREST_SCENE.particlesFull));
  const pool: Bubble[] = [];
  for (let i = 0; i < n; i++) {
    const a = hashFraction(i, 1);
    const b = hashFraction(i, 1.3);
    const c = hashFraction(i, 0.7);
    pool.push({
      x: a * width,
      y: b * height,
      r: FOREST_SCENE.bubbleRadiusMin + c * FOREST_SCENE.bubbleRadiusRange,
      speed: FOREST_SCENE.bubbleSpeedMin + a * FOREST_SCENE.bubbleSpeedRange,
      phase: b * Math.PI * 2,
    });
  }
  return pool;
}
