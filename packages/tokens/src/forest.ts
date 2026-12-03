/**
 * Underwater Forest scene numbers — `03 §7.7`, `04 §7`. Feature code reads these;
 * it never invents a spacing, particle cap or vigour floor of its own (R5).
 *
 * The scene fills the বন tab and fits every tree on screen: no pan, no zoom
 * (founder direction 2026-11-26, `24 §5` P82). Sizes are fractions of the
 * measured scene so one layout works on every phone.
 */

export const FOREST_SCENE = {
  /** Sprite side length before any scale; the sprites are recorded at this size. */
  treeBaseSize: 64,
  /** A full-grown tree in the front row stands this fraction of the scene height. */
  frontTreeHeight: 0.5,
  /** Centre-to-centre gap in a row, as a fraction of a full-grown tree's width. */
  treeSpacing: 0.55,
  /** Each row further back is this much smaller … */
  rowDepthScale: 0.78,
  /** … and its riverbed sits this fraction of the scene height higher. */
  rowRise: 0.08,
  /** Tree counts that still fit in one row, then two. Past the last, three rows. */
  rowBreaks: [3, 8],
  /** Front-row riverbed, as a fraction of the scene height from the top. */
  bedY: 0.86,
  /** The soft shaft over the growing tree: its top width as a fraction of that tree's width (it fans to twice that). */
  lightShaftWidth: 0.6,
  lightShaftOpacity: 0.2,
  /** Light rays from the surface: centre x and width as fractions of the scene width. */
  rays: [
    { x: 0.18, width: 0.14 },
    { x: 0.52, width: 0.22 },
    { x: 0.84, width: 0.11 },
  ],
  /** How far a ray leans: its foot is this fraction of the scene width right of its top. */
  rayLean: 0.12,
  /** A ray's resting opacity and how far it breathes either side. */
  rayOpacity: 0.08,
  rayOpacityPulse: 0.05,
  /** Breathing speed (radians per second, ≈ 10 s a breath) and the phase step between rays. */
  rayBreathRadPerSecond: 0.6,
  rayPhaseStep: 2.1,
  /** Background layers: far silt and near plants in lite; mid rocks too in full (`04 §7.3`). */
  layersFull: 3,
  layersLite: 2,
  /** Ambient bubbles — pooled once, never per frame (`04 §7.2`). Few and slow: calm, not busy. */
  particlesFull: 70,
  particlesLite: 24,
  /** Rise speed in px per second: the minimum plus up to this range. */
  bubbleSpeedMin: 6,
  bubbleSpeedRange: 12,
  /** Bubble radius in px: the minimum plus up to this range. */
  bubbleRadiusMin: 1.2,
  bubbleRadiusRange: 2.4,
  /** Sideways wobble of a rising bubble, in px, and its opacity. */
  bubbleWobble: 6,
  bubbleOpacity: 0.22,
  /**
   * Vigour is visual only (I4): the engine's `VIGOUR_FULL` is full colour and its
   * `VIGOUR_FLOOR` keeps this much saturation (never 0 — the tree stays visible).
   */
  vigourSaturationAtFloor: 0.35,
  /** Seed sprite size and its scale in the empty forest. */
  seedSize: 36,
  seedScale: 2,
  /**
   * Swimming (founder, 2026-12-03, P94): the whole-forest view is zoom 1, and a pinch
   * goes in to this. Never below 1 — the whole forest already fits.
   */
  zoomMax: 3,
  /**
   * How far each riverbed layer moves for a pixel of swimming: the far silt least, the
   * near plants with the trees. That difference is the depth (`03 §7.7`).
   */
  parallax: { far: 0.35, mid: 0.65, near: 1 },
  /**
   * Copies of each riverbed layer side by side, so the bed never ends as you swim
   * sideways. One left of the screen (the far dunes spill over a tile's edge), and
   * enough to the right to cover the screen at zoom 1.
   */
  layerTiles: 4,
  /**
   * A finger lifted over a tree this soon after swimming or pinching ended a swim,
   * not a tap: the tree's sheet does not open.
   */
  tapAfterSwimMs: 250,
} as const;

export type ForestSceneToken = typeof FOREST_SCENE;
