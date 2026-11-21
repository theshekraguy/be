/**
 * Pure Underwater Forest scene description — no React, no Skia.
 *
 * Given a `ForestResponse` and a viewport width, returns tree placements (x in
 * world units by ordinal, active tree last and lit), world width, zoom range,
 * and parallax layers. The canvas paints; this module decides.
 */
import { VIGOUR_FLOOR, VIGOUR_FULL, treeScale } from '@boro/learning-engine';
import type { ForestResponse, Tree, TreeSpecies } from '@boro/schemas';
import { FOREST_SCENE, PERF_BUDGET, layout } from '@boro/tokens';

export type SceneLayerId = 'far' | 'mid' | 'near';

export interface SceneLayer {
  readonly id: SceneLayerId;
  /** 0..1 — how much of the camera pan this layer follows. */
  readonly parallax: number;
}

export interface TreePlacement {
  readonly id: string;
  readonly species: TreeSpecies;
  readonly stage: number;
  readonly within: number;
  readonly vigour: number;
  readonly ordinal: number;
  /** World X of the trunk centre. */
  readonly x: number;
  /** World Y of the trunk base. */
  readonly y: number;
  /** Continuous growth scale from stage + within — never from vigour (I4). */
  readonly scale: number;
  /** Side length in world units after growth. */
  readonly size: number;
  readonly hitRadius: number;
  readonly lit: boolean;
}

export interface SceneDescription {
  readonly trees: readonly TreePlacement[];
  readonly worldWidth: number;
  readonly worldHeight: number;
  /** Whole forest fits the viewport. Always ≤ `zoomMax`. */
  readonly zoomMin: number;
  readonly zoomMax: number;
  readonly layers: readonly SceneLayer[];
  readonly particleCount: number;
  readonly swayEnabled: boolean;
  /** No trees yet — the canvas shows a seed. */
  readonly empty: boolean;
  readonly activeTreeId: string | null;
  readonly activeStage: number | null;
}

export interface DescribeSceneInput {
  readonly forest: ForestResponse;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly lite: boolean;
}

const LAYERS_FULL: readonly SceneLayer[] = [
  { id: 'far', parallax: FOREST_SCENE.parallaxFar },
  { id: 'mid', parallax: FOREST_SCENE.parallaxMid },
  { id: 'near', parallax: FOREST_SCENE.parallaxNear },
];

const LAYERS_LITE: readonly SceneLayer[] = [
  { id: 'far', parallax: FOREST_SCENE.parallaxFar },
  { id: 'near', parallax: FOREST_SCENE.parallaxNear },
];

/** Continuous growth inside a stage — the engine's one curve. Vigour is not an input (I4). */
export function treeSpriteScale(stage: number, within: number): number {
  return treeScale(stage, within);
}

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

function safeViewport(width: number, height: number): { width: number; height: number } {
  return {
    width: Number.isFinite(width) && width > 0 ? width : 1,
    height: Number.isFinite(height) && height > 0 ? height : FOREST_SCENE.height,
  };
}

/**
 * Non-active trees in ascending ordinal; the active tree (when present) is
 * appended last so it is always rightmost and lit.
 */
export function orderTreesForScene(
  trees: readonly Tree[],
  activeTreeId: string | null,
): readonly Tree[] {
  const active = activeTreeId === null ? undefined : trees.find((t) => t.id === activeTreeId);
  const rest = trees
    .filter((t) => t.id !== activeTreeId)
    .map((tree, index) => ({ tree, index }))
    .sort((a, b) => a.tree.ordinal - b.tree.ordinal || a.index - b.index)
    .map((row) => row.tree);
  if (active === undefined) return rest;
  return [...rest, active];
}

function placeTree(
  tree: Tree,
  index: number,
  count: number,
  worldHeight: number,
  lit: boolean,
): TreePlacement {
  const scale = treeSpriteScale(tree.stage, tree.within);
  const size = FOREST_SCENE.treeBaseSize * scale;
  const span = Math.max(0, count - 1) * FOREST_SCENE.treeSpacing;
  const x =
    count <= 1
      ? FOREST_SCENE.edgePadding
      : FOREST_SCENE.edgePadding + (index / Math.max(1, count - 1)) * span;
  return {
    id: tree.id,
    species: tree.species,
    stage: tree.stage,
    within: tree.within,
    vigour: tree.vigour,
    ordinal: tree.ordinal,
    x,
    y: worldHeight * FOREST_SCENE.bedY,
    scale,
    size,
    hitRadius: Math.max(layoutMinHit(), size * FOREST_SCENE.hitRadiusFactor),
    lit,
  };
}

function layoutMinHit(): number {
  // Half of the platform minimum touch target, in world units at zoom 1.
  return layout.minTouchTarget / 2;
}

export function describeScene(input: DescribeSceneInput): SceneDescription {
  const { width: viewportWidth, height: viewportHeight } = safeViewport(
    input.viewportWidth,
    input.viewportHeight,
  );
  const ordered = orderTreesForScene(input.forest.trees, input.forest.activeTreeId);
  const empty = ordered.length === 0;
  const worldHeight = viewportHeight;
  const trees = ordered.map((tree, index) =>
    placeTree(
      tree,
      index,
      ordered.length,
      worldHeight,
      input.forest.activeTreeId !== null && tree.id === input.forest.activeTreeId,
    ),
  );

  const contentWidth = empty
    ? FOREST_SCENE.emptyWorldWidth
    : FOREST_SCENE.edgePadding * 2 + Math.max(0, trees.length - 1) * FOREST_SCENE.treeSpacing;
  const worldWidth = Math.max(contentWidth, viewportWidth);
  const zoomMax = FOREST_SCENE.zoomMax;
  const zoomMin = Math.min(zoomMax, viewportWidth / worldWidth);

  const active = trees.find((t) => t.lit);

  return {
    trees,
    worldWidth,
    worldHeight,
    zoomMin,
    zoomMax,
    layers: input.lite ? LAYERS_LITE : LAYERS_FULL,
    particleCount: input.lite ? FOREST_SCENE.particlesLite : FOREST_SCENE.particlesFull,
    swayEnabled: !input.lite,
    empty,
    activeTreeId: active?.id ?? null,
    activeStage: active?.stage ?? null,
  };
}

/**
 * World-space hit test. Returns the nearest tree id within its hit radius, or
 * null. Pure — the gesture handler converts screen → world first.
 */
export function hitTestTree(
  scene: SceneDescription,
  worldX: number,
  worldY: number,
): string | null {
  let best: { id: string; dist: number } | null = null;
  for (const tree of scene.trees) {
    const dx = worldX - tree.x;
    const dy = worldY - tree.y + tree.size * 0.35;
    const dist = Math.hypot(dx, dy);
    if (dist <= tree.hitRadius && (best === null || dist < best.dist)) {
      best = { id: tree.id, dist };
    }
  }
  return best?.id ?? null;
}

/**
 * Convert a screen point into world coordinates under the current camera.
 * `cameraX` is the world X under the viewport centre; `zoom` is the scale.
 */
export function screenToWorld(
  screenX: number,
  screenY: number,
  cameraX: number,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number,
  worldHeight: number,
): { x: number; y: number } {
  const z = zoom > 0 ? zoom : 1;
  return {
    x: cameraX + (screenX - viewportWidth / 2) / z,
    y: worldHeight / 2 + (screenY - viewportHeight / 2) / z,
  };
}

/**
 * Draw-call estimate for the budget gate: layers + one sprite per tree (or the
 * seed) + the light shaft when lit + the pooled particles.
 */
export function estimateDrawCalls(scene: SceneDescription): number {
  const sprites = scene.empty ? 1 : scene.trees.length;
  const shaft = scene.trees.some((t) => t.lit) ? 1 : 0;
  return scene.layers.length + sprites + shaft + scene.particleCount;
}

/** Dev / test assertion against `PERF_BUDGET.forestDrawCalls`. */
export function drawCallsWithinBudget(scene: SceneDescription): boolean {
  return estimateDrawCalls(scene) <= PERF_BUDGET.forestDrawCalls;
}

/** Clamp pan so the world edges stay covered at the current zoom. */
export function clampCameraX(
  cameraX: number,
  worldWidth: number,
  viewportWidth: number,
  zoom: number,
): number {
  'worklet';
  const z = zoom > 0 ? zoom : 1;
  const half = viewportWidth / (2 * z);
  const min = half;
  const max = Math.max(min, worldWidth - half);
  return Math.min(max, Math.max(min, cameraX));
}

export function clampZoom(zoom: number, zoomMin: number, zoomMax: number): number {
  'worklet';
  return Math.min(zoomMax, Math.max(zoomMin, zoom));
}

/** One ambient bubble. The pool is allocated once — never per frame (`04 §7.2`). */
export interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}

/** Deterministic-ish fill so two mounts of the same forest look stable. */
export function createBubblePool(count: number, worldWidth: number, worldHeight: number): Bubble[] {
  const n = Math.max(0, Math.min(count, FOREST_SCENE.particlesFull));
  const pool: Bubble[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 1) * 12.9898;
    const u = Math.abs(Math.sin(t) * 43758.5453);
    const frac = u - Math.floor(u);
    const u2 = Math.abs(Math.sin(t * 1.3) * 23758.5453);
    const frac2 = u2 - Math.floor(u2);
    const u3 = Math.abs(Math.sin(t * 0.7) * 13758.5453);
    const frac3 = u3 - Math.floor(u3);
    pool.push({
      x: frac * worldWidth,
      y: frac2 * worldHeight,
      r: 1.2 + frac3 * 2.4,
      speed: 8 + frac * 18,
      phase: frac2 * Math.PI * 2,
    });
  }
  return pool;
}
