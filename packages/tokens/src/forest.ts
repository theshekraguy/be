/**
 * Underwater Forest scene numbers — `03 §7.7`, `04 §7`. Feature code reads these;
 * it never invents a spacing, particle cap or vigour floor of its own (R5).
 */

export const FOREST_SCENE = {
  /**
   * Fixed height of the Skia block on the বন tab. Composed from the space scale
   * so a literal px never lands in the screen.
   */
  height: 240,
  /** Horizontal gap between tree centres, in world units (= px at zoom 1). */
  treeSpacing: 120,
  /** World padding before the first tree and after the last. */
  edgePadding: 80,
  /** Empty-forest world width so a lone seed still has room to pan a little. */
  emptyWorldWidth: 320,
  /** Sprite side length at stage 0 / within 0, before the growth scale. */
  treeBaseSize: 64,
  /** Hit circle radius as a fraction of the scaled sprite side. */
  hitRadiusFactor: 0.55,
  /** Baseline of the riverbed as a fraction of the scene height (from the top). */
  bedY: 0.78,
  /** Soft shaft over the active tree. */
  lightShaftWidth: 72,
  lightShaftOpacity: 0.28,
  /** Parallax factors: far silt / mid rocks / near plants (`04 §7.3`). */
  parallaxFar: 0.25,
  parallaxMid: 0.55,
  parallaxNear: 1,
  layersFull: 3,
  layersLite: 2,
  /** Ambient bubbles — pooled once, never per frame (`04 §7.2`). */
  particlesFull: 220,
  particlesLite: 60,
  /**
   * Vigour is visual only (I4): the engine's `VIGOUR_FULL` is full colour and its
   * `VIGOUR_FLOOR` keeps this much saturation (never 0 — the tree stays visible).
   */
  vigourSaturationAtFloor: 0.35,
  /** Pinch range: 1 = normal; min is whole-forest fit (computed). */
  zoomMax: 1,
  /** Tree sway amplitude in world units; off in lite / reduced motion. */
  swayAmplitude: 2.5,
  /** Sway angular speed (radians per second) and per-world-unit phase, so trees do not sway in step. */
  swayRadPerSecond: 1.1,
  swayPhasePerUnit: 0.01,
  /** Sideways wobble of a rising bubble, in world units, and its opacity. */
  bubbleWobble: 6,
  bubbleOpacity: 0.28,
  /** Seed sprite size in the empty state. */
  seedSize: 36,
} as const;

export type ForestSceneToken = typeof FOREST_SCENE;
