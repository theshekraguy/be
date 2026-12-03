/**
 * The tree drawings, as plain shapes — no Skia. `sprites.ts` paints them once
 * per (species, stage) into a cached Picture; tests check every shape stays in
 * the sprite box.
 *
 * Four species (`03 §7.2`), six stages (`03 §7.4`), on a `FOREST_SCENE.treeBaseSize`
 * square with the riverbed near its foot. Each canopy is three tones of
 * overlapping blobs (shadow, body, light) so it reads as round; each species
 * adds its signature: হিজল red tassels, করচ a broad crown and silver bubbles,
 * সুন্দরী stilt roots and soft glow, বট aerial roots and gold light. This is
 * illustration in the deep zone (`04 §8`), not a UI colour: the tassel red
 * signals nothing. Real atlases may replace this module later (P77).
 */
import type { TreeSpecies } from '@boro/schemas';
import { FOREST_SCENE, palette } from '@boro/tokens';

const SIZE = FOREST_SCENE.treeBaseSize;
const CX = SIZE / 2;
/** Riverbed line inside the sprite. The scene puts the sprite's foot on its bed. */
export const TREE_GROUND = SIZE * 0.94;
/** Nothing is drawn closer than this to the sprite's edge. */
export const TREE_MARGIN = 1;

export type Shape =
  | {
      readonly kind: 'oval';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      /** Degrees, about the centre. */
      readonly rotate: number;
      readonly color: string;
      readonly alpha: number;
    }
  | {
      readonly kind: 'poly';
      readonly points: readonly (readonly [number, number])[];
      readonly color: string;
      readonly alpha: number;
    }
  | {
      readonly kind: 'curve';
      /** Start, quadratic control, end. A straight line has the control on it. */
      readonly from: readonly [number, number];
      readonly via: readonly [number, number];
      readonly to: readonly [number, number];
      readonly width: number;
      readonly color: string;
      readonly alpha: number;
    };

interface Tones {
  readonly shadow: string;
  readonly body: string;
  readonly light: string;
  readonly trunk: string;
}

const TONES: Record<TreeSpecies, Tones> = {
  hijol: {
    shadow: palette.kelp[700],
    body: palette.kelp[500],
    light: palette.kelp[300],
    trunk: palette.gold[800],
  },
  koroch: {
    shadow: palette.kelp[800],
    body: palette.kelp[600],
    light: palette.kelp[400],
    trunk: palette.gold[900],
  },
  sundari: {
    shadow: palette.teal[800],
    body: palette.teal[600],
    light: palette.teal[400],
    trunk: palette.gold[900],
  },
  bot: {
    shadow: palette.kelp[800],
    body: palette.kelp[700],
    light: palette.kelp[500],
    trunk: palette.gold[800],
  },
};

/** Crown proportions: wider for করচ and বট, taller and narrower for সুন্দরী. */
const CROWN: Record<
  TreeSpecies,
  { readonly sx: number; readonly sy: number; readonly trunk: number }
> = {
  hijol: { sx: 1, sy: 1, trunk: 1 },
  koroch: { sx: 1.25, sy: 0.8, trunk: 0.9 },
  sundari: { sx: 0.8, sy: 1.1, trunk: 1.2 },
  bot: { sx: 1.3, sy: 0.85, trunk: 0.95 },
};

/** Per stage 0..5: trunk height and base width, and the crown radius it would like. */
const TRUNK_HEIGHT = [9, 15, 20, 24, 26, 28] as const;
const TRUNK_WIDTH = [1.4, 2, 3.2, 4.6, 6, 7.5] as const;
const CROWN_RADIUS = [0, 0, 10, 14, 18, 22] as const;

/** Blob layouts on the unit crown: x, y, radius. Later stages use more of each list. */
const SHADOW_BLOBS = [
  [-0.55, 0.15, 0.55],
  [0.55, 0.15, 0.55],
  [0, -0.35, 0.6],
  [-0.3, -0.05, 0.55],
  [0.3, -0.05, 0.55],
] as const;
const BODY_BLOBS = [
  [-0.35, 0.2, 0.5],
  [0.35, 0.2, 0.5],
  [0, -0.2, 0.55],
  [0, 0.25, 0.48],
  [-0.5, -0.1, 0.4],
  [0.5, -0.1, 0.4],
] as const;
const LIGHT_BLOBS = [
  [-0.25, -0.35, 0.3],
  [0.12, -0.48, 0.24],
  [-0.48, 0.02, 0.2],
] as const;

/** How many of each blob list a stage draws (2 = sapling … 5 = ancient). */
const BLOBS_AT = [
  [0, 0, 0],
  [0, 0, 0],
  [3, 3, 1],
  [4, 4, 2],
  [5, 5, 2],
  [5, 6, 3],
] as const;

function clampStage(stage: number): 0 | 1 | 2 | 3 | 4 | 5 {
  return Math.max(0, Math.min(5, Math.trunc(Number.isFinite(stage) ? stage : 0))) as
    0 | 1 | 2 | 3 | 4 | 5;
}

function oval(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  alpha = 1,
  rotate = 0,
): Shape {
  return { kind: 'oval', cx, cy, rx, ry, rotate, color, alpha };
}

function curve(
  from: readonly [number, number],
  via: readonly [number, number],
  to: readonly [number, number],
  width: number,
  color: string,
  alpha = 1,
): Shape {
  return { kind: 'curve', from, via, to, width, color, alpha };
}

/** A stem with leaf pairs: the seedling stages, before there is a crown. */
function seedling(stage: 0 | 1, tones: Tones): Shape[] {
  const h = TRUNK_HEIGHT[stage];
  const top = TREE_GROUND - h;
  const shapes: Shape[] = [
    curve(
      [CX, TREE_GROUND],
      [CX - 2, TREE_GROUND - h / 2],
      [CX, top],
      TRUNK_WIDTH[stage],
      tones.body,
    ),
  ];
  const pairs = stage === 0 ? 1 : 2;
  for (let i = 0; i < pairs; i++) {
    const y = top + i * (h * 0.35);
    const leaf = 4.5 - i;
    shapes.push(oval(CX - leaf, y, leaf, leaf * 0.45, tones.body, 1, -30));
    shapes.push(oval(CX + leaf, y, leaf, leaf * 0.45, tones.light, 1, 30));
  }
  return shapes;
}

/** A tapering trunk as a polygon, with a slight flare at the foot. */
function trunk(stage: number, h: number, tones: Tones): Shape {
  const w = TRUNK_WIDTH[clampStage(stage)];
  const tw = w * 0.45;
  const top = TREE_GROUND - h;
  return {
    kind: 'poly',
    points: [
      [CX - w * 0.75, TREE_GROUND],
      [CX - w / 2, TREE_GROUND - h * 0.15],
      [CX - tw / 2, top],
      [CX + tw / 2, top],
      [CX + w / 2, TREE_GROUND - h * 0.15],
      [CX + w * 0.75, TREE_GROUND],
    ],
    color: tones.trunk,
    alpha: 1,
  };
}

/** The shapes of one tree, back to front. Same input, same shapes. */
export function treeShapes(species: TreeSpecies, stageIn: number): Shape[] {
  const stage = clampStage(stageIn);
  const tones = TONES[species];
  if (stage < 2) return seedling(stage as 0 | 1, tones);

  const crown = CROWN[species];
  const h = TRUNK_HEIGHT[stage] * crown.trunk;
  const trunkTop = TREE_GROUND - h;
  // The crown sits on the trunk top; shrink it if it would leave the box.
  const roomX = (CX - TREE_MARGIN) / (1.1 * crown.sx);
  const roomY = (trunkTop - TREE_MARGIN) / (1.2 * crown.sy);
  const r = Math.min(CROWN_RADIUS[stage], roomX, roomY);
  const cy = trunkTop - r * 0.25 * crown.sy;
  const [nShadow, nBody, nLight] = BLOBS_AT[stage];

  const shapes: Shape[] = [];
  // A soft shadow on the riverbed, so the tree stands rather than floats.
  shapes.push(oval(CX, TREE_GROUND, r * 0.8 * crown.sx, 1.6, palette.meghna[900], 0.5));

  if (species === 'sundari') {
    // Stilt roots: arches from the lower trunk out to the bed.
    const spread = r * 0.7;
    for (const side of [-1, 1]) {
      for (const k of [0.55, 1]) {
        shapes.push(
          curve(
            [CX + side * 1, TREE_GROUND - h * 0.3],
            [CX + side * spread * k * 0.6, TREE_GROUND - h * 0.3],
            [CX + side * spread * k, TREE_GROUND],
            1.2,
            tones.trunk,
          ),
        );
      }
    }
  }

  shapes.push(trunk(stage, h, tones));

  if (stage >= 3) {
    // Two branches into the crown.
    for (const side of [-1, 1]) {
      shapes.push(
        curve(
          [CX, trunkTop + h * 0.35],
          [CX + side * r * 0.2, trunkTop],
          [CX + side * r * 0.45 * crown.sx, cy],
          TRUNK_WIDTH[stage] * 0.35,
          tones.trunk,
        ),
      );
    }
  }

  const blob = (list: readonly (readonly [number, number, number])[], n: number, color: string) => {
    for (const [x, y, k] of list.slice(0, n)) {
      shapes.push(
        oval(
          CX + x * r * crown.sx,
          cy + y * r * crown.sy,
          k * r * crown.sx,
          k * r * crown.sy,
          color,
        ),
      );
    }
  };
  blob(SHADOW_BLOBS, nShadow, tones.shadow);
  blob(BODY_BLOBS, nBody, tones.body);
  blob(LIGHT_BLOBS, nLight, tones.light);

  const crownBottom = cy + r * 0.45 * crown.sy;
  const signature = stage - 2; // 1 at stage 3 … 3 at Ancient

  if (species === 'hijol' && stage >= 3) {
    // Red tassels hanging under the crown.
    const count = 1 + signature * 2;
    for (let i = 0; i < count; i++) {
      const x = CX + ((i + 0.5) / count - 0.5) * r * 1.4 * crown.sx;
      const len = 3 + ((i * 5) % 3);
      shapes.push(
        curve(
          [x, crownBottom - 1],
          [x + 0.5, crownBottom + len / 2],
          [x, crownBottom + len],
          0.8,
          palette.korai[300],
        ),
      );
      shapes.push(oval(x, crownBottom + len, 1.1, 1.4, palette.korai[300]));
    }
  }

  if (species === 'koroch' && stage >= 3) {
    // Silver bubbles resting on the broad crown.
    for (let i = 0; i < signature * 2; i++) {
      const x = CX + ((i + 0.5) / (signature * 2) - 0.5) * r * 1.3 * crown.sx;
      const y = cy - r * (0.35 + ((i * 3) % 4) * 0.08) * crown.sy;
      shapes.push(oval(x, y, 1.3, 1.3, palette.silver[100], 0.75));
    }
  }

  if (species === 'sundari' && stage >= 4) {
    // Bioluminescent specks in the crown.
    for (let i = 0; i < signature * 2; i++) {
      const x = CX + ((i + 0.5) / (signature * 2) - 0.5) * r * 1.1 * crown.sx;
      const y = cy + (((i * 7) % 5) / 5 - 0.5) * r * 0.8 * crown.sy;
      shapes.push(oval(x, y, 1, 1, palette.teal[200], 0.9));
    }
  }

  if (species === 'bot' && stage >= 3) {
    // Aerial roots from the crown down to the bed.
    const count = signature * 2;
    for (let i = 0; i < count; i++) {
      const x = CX + ((i + 0.5) / count - 0.5) * r * 1.5 * crown.sx;
      shapes.push(
        curve(
          [x, crownBottom - 1],
          [x + 0.6, (crownBottom + TREE_GROUND) / 2],
          [x, TREE_GROUND],
          0.7,
          tones.trunk,
          0.85,
        ),
      );
    }
    if (stage === 5) {
      for (const [x, y] of [
        [-0.3, -0.2],
        [0.35, -0.05],
        [0.05, 0.2],
      ] as const) {
        shapes.push(
          oval(CX + x * r * crown.sx, cy + y * r * crown.sy, 1.3, 1.3, palette.gold[300]),
        );
      }
    }
  }

  if (stage === 5 && species !== 'bot') {
    // Ancient: a few pale blossoms catching the light.
    for (const [x, y] of [
      [-0.35, -0.25],
      [0.3, -0.35],
      [0.45, 0.15],
    ] as const) {
      shapes.push(
        oval(CX + x * r * crown.sx, cy + y * r * crown.sy, 1.4, 1.4, palette.gold[200], 0.9),
      );
    }
  }

  return shapes;
}

/** Axis-aligned bounds of a shape, for the in-the-box test. */
export function shapeBounds(shape: Shape): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (shape.kind === 'oval') {
    const reach = shape.rotate === 0 ? null : Math.max(shape.rx, shape.ry);
    const rx = reach ?? shape.rx;
    const ry = reach ?? shape.ry;
    return { minX: shape.cx - rx, minY: shape.cy - ry, maxX: shape.cx + rx, maxY: shape.cy + ry };
  }
  const pts = shape.kind === 'poly' ? shape.points : [shape.from, shape.via, shape.to];
  const pad = shape.kind === 'curve' ? shape.width / 2 : 0;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return {
    minX: Math.min(...xs) - pad,
    minY: Math.min(...ys) - pad,
    maxX: Math.max(...xs) + pad,
    maxY: Math.max(...ys) + pad,
  };
}

/**
 * How tall the drawn tree is, from the riverbed to its highest shape, in sprite
 * units. A young tree uses little of its sprite box; a view that shows one tree
 * large (the lesson celebration) fits by this, not by the box.
 */
export function treeHeight(species: TreeSpecies, stage: number): number {
  const top = Math.min(...treeShapes(species, stage).map((shape) => shapeBounds(shape).minY));
  return Math.max(1, TREE_GROUND - top);
}
